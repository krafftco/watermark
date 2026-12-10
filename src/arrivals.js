const ROLE = require('./role');
// Arrivals (Will, 20 Oct: "we have to learn how to deal with large uploads"; "the most efficient best app that we
// can, to replace Dropbox Transfer and ShootProof for creatives"). The way those two do it, and now the house: the
// browser puts the file straight into the vault in parts (PART_MB each, four in flight, each part resumable) by
// addresses the house signs; the house's server never carries the bytes. When the last part lands the house is
// told, and a queue takes the arrivals in one at a time in the background (match by look, swap the master in, or
// register a new frame privately), so nothing decodes inside a request and a small server never runs out of room.
//   Table `arrivals`: id, key, name, size, type, folder, upload_id, parts, status (uploading | arrived | working |
//   done | failed), outcome (master | archive | known | smaller), slug, title, error, by.
//   Routes (the Studio; makers next): POST /studio/arrivals/start {name,size,type,folder} → {id, key, partSize,
//   parts, direct:true|false}; POST /studio/arrivals/:id/urls {parts:[n…]} → {urls:{n:url}}; POST
//   /studio/arrivals/:id/done {parts:[{n,etag}]} → completes the upload and queues it; PUT /studio/arrivals/:id/body
//   (the whole file, when the vault is the local disk: development, the test house); GET /studio/arrivals/state;
//   POST /studio/arrivals/:id/abort. Stale uploading rows (a day old) are aborted and dropped.
//   The browser side is `public/arrivals.js` (the Masters desk).
//   The bucket needs a CORS rule for direct puts (docs/ARRIVALS.md): AllowedOrigins [the house's address],
//   AllowedMethods [PUT, GET], AllowedHeaders [*], ExposeHeaders [ETag].
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const PART_MB = Number(process.env.ARRIVAL_PART_MB || 8);
const MAX_GB = Number(process.env.ARRIVAL_MAX_GB || 2);

function mountArrivals(app, { db, C, store, studioOnly, incoming, makerOf, takeWork }) {
  // Two doors, one set of handlers: the Studio's masters desk (/studio/arrivals, purpose 'master') and every maker's
  // own vault (/account/arrivals, purpose 'work': the file becomes the maker's work, held privately, with its title,
  // place and kind). `who(req)` says which; a maker sees and touches only their own arrivals.
  db.exec(`CREATE TABLE IF NOT EXISTS arrivals (id INTEGER PRIMARY KEY, key TEXT NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL, type TEXT, folder TEXT, upload_id TEXT, parts INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'uploading', outcome TEXT, slug TEXT, title TEXT, error TEXT, by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), arrived_at TEXT, done_at TEXT,
    purpose TEXT NOT NULL DEFAULT 'master', place TEXT, kind TEXT, maker_id INTEGER, result TEXT)`);
  for (const [c, t] of [['purpose', "TEXT NOT NULL DEFAULT 'master'"], ['place', 'TEXT'], ['kind', 'TEXT'], ['artist', 'TEXT'], ['maker_id', 'INTEGER'], ['result', 'TEXT'], ['via', 'TEXT'], ['sha256', 'TEXT'], ['verified', 'INTEGER'], ['import_id', 'INTEGER'], ['replaces', 'TEXT'], ['host', 'TEXT']]) if (!db.prepare("SELECT 1 FROM pragma_table_info('arrivals') WHERE name=?").get(c)) db.exec(`ALTER TABLE arrivals ADD COLUMN ${c} ${t}`);
  db.exec('CREATE INDEX IF NOT EXISTS arrivals_status ON arrivals (status, id)');
  db.exec('CREATE INDEX IF NOT EXISTS arrivals_twin ON arrivals (by, name, size)'); // (10 Dec) every start asks whether this file is already on its way; it read the whole table to answer
  db.exec('CREATE INDEX IF NOT EXISTS arrivals_import ON arrivals (import_id)'); // (#272) a batch's works, asked by the Library
  fs.mkdirSync(incoming, { recursive: true });
  const direct = !!(store.kind === 's3' && store.multipart);
  const partSize = PART_MB * 1024 * 1024;
  const row = id => db.prepare('SELECT * FROM arrivals WHERE id=?').get(+id);
  const safe = n => String(n || 'file').replace(/[^\w.\-]+/g, '_').slice(0, 120);
  const localFile = a => path.join(incoming, `arrival-${a.id}-${safe(a.name)}`);
  // (#123) Several copies of the website: `arrivals.host` is the copy that took the arrival in hand (or holds the file a
  // person sent through it, via 'house'). The pump claims a row before it works on it, so two copies never take one file.
  const IN = () => app.locals.instances;
  const ME = () => (IN() ? IN().ME : 'one');
  const inHand = new Set(); // the arrivals this copy is working on now

  const maker = req => (makerOf ? makerOf(req) : null);
  // Imports: the batch a person sends, with its receipt (src/imports.js).
  require('./imports').mountImports(app, { db, studioOnly, makerOf });
  const IM = app.locals.imports;
  const shaFile = f => new Promise((res, rej) => { const h = crypto.createHash('sha256'); fs.createReadStream(f).on('data', d => h.update(d)).on('end', () => res(h.digest('hex'))).on('error', rej); });
  const guardFor = base => (base === '/studio' ? studioOnly : (req, res, next) => (maker(req) ? next() : res.status(401).json({ ok: false, error: 'Sign in.' })));
  const mine = (req, base) => (base === '/studio' ? row(req.params.id) : (() => { const a = row(req.params.id); const m = maker(req); return a && m && a.maker_id === m.id ? a : null; })());
  for (const base of ['/studio', '/account']) {
  const guard = guardFor(base), purpose = base === '/studio' ? 'master' : 'work';
  app.post(`${base}/arrivals/start`, guard, async (req, res) => {
    const name = String(req.body.name || '').slice(0, 200), size = Math.floor(+req.body.size || 0), type = String(req.body.type || 'image/jpeg').slice(0, 60), folder = String(req.body.folder || '').slice(0, 300);
    if (!name || !size || size > MAX_GB * 1e9) return res.status(400).json({ ok: false, error: 'A name and a size under the limit, please.' });
    if (!/^image\//.test(type)) return res.status(400).json({ ok: false, error: 'Images only.' });
    const parts = Math.max(1, Math.ceil(size / partSize));
    // Once, never twice (29 Oct, Will: "we do not want you to be able to hit put in vault twice"): the same file (name and
    // size, by the same hand, for the same purpose) already on its way in or taken in the last day is not sent again.
    // Still uploading: its arrival is handed back and the parts go to the same upload. Arrived, being read or held:
    // the sender is told so and sends nothing; the page follows that arrival to its end.
    const who = purpose === 'work' ? (maker(req) ? `m:${maker(req).id}` : null) : 'studio';
    // The fingerprint taken on the computer (29 Oct): kept with the arrival and checked against the bytes that land.
    const sha = /^[0-9a-f]{64}$/.test(String(req.body.sha256 || '')) ? String(req.body.sha256) : null;
    let imp = +req.body.import_id || null; if (imp) { const I = IM.byId(imp); if (!I || I.by !== who) imp = null; }
    if (imp && IM.add) IM.add(imp, name, size); // an open import (a send from Lightroom) learns its files as they start
    // Ask before sending: bytes the house already holds are not sent again, at any scale. The answer is recorded as an
    // arrival, so the import that asked counts it.
    if (sha) {
      const held = purpose === 'work' ? db.prepare('SELECT slug, title FROM works WHERE sha256=? AND maker_id=? LIMIT 1').get(sha, maker(req) ? maker(req).id : -1) : db.prepare('SELECT slug, title FROM works WHERE sha256=? LIMIT 1').get(sha);
      if (held) {
        const m0 = purpose === 'work' ? maker(req) : null;
        const r0 = db.prepare("INSERT INTO arrivals (key, name, size, type, folder, parts, by, purpose, maker_id, status, outcome, slug, title, sha256, verified, import_id, result, arrived_at, done_at) VALUES (?,?,?,?,?,0,?,?,?,'done','held',?,?,?,1,?,?,datetime('now'),datetime('now'))")
          .run('none', name, size, type, folder, who, purpose, m0 ? m0.id : null, held.slug, held.title, sha, imp, JSON.stringify({ ok: true, outcome: 'held', slug: held.slug, title: held.title, verified: true, note: 'Already in the vault, byte for byte: nothing was sent.' }));
        if (imp) IM.soon(imp);
        return res.json({ ok: true, id: r0.lastInsertRowid, already: 'held', slug: held.slug });
      }
    }
    let twin = who && !(req.body.replaces && !sha) && db.prepare("SELECT * FROM arrivals WHERE by=? AND purpose=? AND name=? AND size=? AND status IN ('uploading','arrived','working','done') AND created_at > datetime('now','-1 day') ORDER BY id DESC LIMIT 1").get(who, purpose, name, size);
    if (twin && req.body.replaces && twin.sha256 !== sha) twin = null; // a new edit of the same name and size is a new file
    if (twin && (imp || sha)) db.prepare('UPDATE arrivals SET import_id=COALESCE(?, import_id), sha256=COALESCE(sha256, ?) WHERE id=?').run(imp, sha, twin.id);
    if (twin && twin.status === 'uploading') return res.json({ ok: true, id: twin.id, key: twin.key, partSize, parts: twin.parts, direct: direct && !!twin.upload_id, again: 'uploading' });
    if (twin) return res.json({ ok: true, id: twin.id, already: twin.status });
    const key = `arrivals/${Date.now()}-${crypto.randomBytes(6).toString('hex')}-${safe(name)}`;
    let uploadId = null;
    if (direct) { try { uploadId = await store.multipart.start(key, type); } catch (e) { console.error('[arrivals] start', e.message); return res.status(502).json({ ok: false, error: 'The vault did not answer: ' + e.message.slice(0, 80) }); } }
    const m = purpose === 'work' ? maker(req) : null;
    const r = db.prepare('INSERT INTO arrivals (key, name, size, type, folder, upload_id, parts, by, purpose, title, place, kind, artist, maker_id, sha256, import_id, replaces) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(key, name, size, type, folder, uploadId, parts, m ? `m:${m.id}` : 'studio', purpose,
      String(req.body.title || '').trim().slice(0, 200) || null, String(req.body.place || '').trim().slice(0, 120) || null, String(req.body.kind || '').trim().slice(0, 30) || null, String(req.body.artist || '').trim().slice(0, 120) || null, m ? m.id : null, sha, imp, purpose === 'work' && /^[a-z0-9-]{1,120}$/.test(String(req.body.replaces || '')) ? String(req.body.replaces) : null);
    res.json({ ok: true, id: r.lastInsertRowid, key, partSize, parts, direct });
  });
  app.post(`${base}/arrivals/:id/urls`, guard, async (req, res) => {
    const a = mine(req, base); if (!a || a.status !== 'uploading') return res.status(404).json({ ok: false });
    if (!direct) return res.json({ ok: true, urls: {} });
    const ns = (Array.isArray(req.body.parts) ? req.body.parts : String(req.body.parts || '').split(',')).map(Number).filter(n => n >= 1 && n <= a.parts).slice(0, 16);
    const urls = {}; for (const n of ns) urls[n] = await store.multipart.partUrl(a.key, a.upload_id, n);
    res.json({ ok: true, urls });
  });
  // The whole file in one put, through the house: the local vault's only way (development, the test house), and every
  // vault's fallback when the bucket will not let the browser in (21 Oct): streamed to disk, taken in from there.
  app.put(`${base}/arrivals/:id/body`, guard, (req, res) => {
    const a = mine(req, base); if (!a || a.status !== 'uploading') return res.status(404).json({ ok: false });
    const f = localFile(a); const w = fs.createWriteStream(f); let n = 0;
    req.on('data', d => { n += d.length; if (n > a.size + 1024) req.destroy(); }); req.pipe(w);
    w.on('finish', () => { if (n < a.size) { try { fs.unlinkSync(f); } catch (e) { /* */ } return res.status(400).json({ ok: false, error: 'The file arrived short; send it again.' }); } if (direct && a.upload_id) store.multipart.abort(a.key, a.upload_id).catch(() => {}); db.prepare("UPDATE arrivals SET status='arrived', via='house', host=?, arrived_at=datetime('now') WHERE id=?").run(ME(), a.id); res.json({ ok: true }); setImmediate(pump); });
    w.on('error', e => { res.status(500).json({ ok: false, error: e.message }); });
  });
  app.post(`${base}/arrivals/:id/done`, guard, async (req, res) => {
    const a = mine(req, base); if (!a) return res.status(404).json({ ok: false });
    if (a.status !== 'uploading') return res.json({ ok: true, status: a.status });
    if (direct) {
      let parts = []; try { parts = (typeof req.body.parts === 'string' ? JSON.parse(req.body.parts) : req.body.parts) || []; } catch (e) { parts = []; }
      parts = parts.map(p => ({ n: +p.n, etag: String(p.etag || '').replace(/"/g, '') })).filter(p => p.n >= 1 && p.etag).sort((x, y) => x.n - y.n);
      if (parts.length !== a.parts) return res.status(400).json({ ok: false, error: `Expected ${a.parts} parts, got ${parts.length}.` });
      try { await store.multipart.complete(a.key, a.upload_id, parts.map(p => ({ n: p.n, etag: `"${p.etag}"` }))); }
      catch (e) { console.error('[arrivals] complete', e.message); return res.status(502).json({ ok: false, error: 'The vault refused the parts: ' + e.message.slice(0, 100) }); }
    }
    db.prepare("UPDATE arrivals SET status='arrived', arrived_at=datetime('now') WHERE id=?").run(a.id);
    res.json({ ok: true, status: 'arrived' }); setImmediate(pump);
  });
  app.post(`${base}/arrivals/:id/abort`, guard, async (req, res) => {
    const a = mine(req, base); if (!a) return res.status(404).json({ ok: false });
    if (a.status === 'uploading') { if (direct && a.upload_id) await store.multipart.abort(a.key, a.upload_id); try { fs.unlinkSync(localFile(a)); } catch (e) { /* none */ } db.prepare('DELETE FROM arrivals WHERE id=?').run(a.id); }
    res.json({ ok: true });
  });
  app.get(`${base}/arrivals/state`, guard, (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const m = base === '/account' ? maker(req) : null; const scope = m ? 'maker_id=? AND' : "purpose='master' AND"; const args = m ? [m.id] : [];
    const ids = String(req.query.ids || '').split(',').map(Number).filter(Boolean).slice(0, 200);
    const waiting = db.prepare(`SELECT id, name, size, status FROM arrivals WHERE ${scope} status IN ('arrived','working') ORDER BY id`).all(...args);
    const recent = db.prepare(`SELECT id, name, size, status, outcome, slug, title, error, done_at, result FROM arrivals WHERE ${scope} status IN ('done','failed') ORDER BY done_at DESC, id DESC LIMIT 40`).all(...args).map(r => ({ ...r, result: r.result ? JSON.parse(r.result) : null }));
    const asked = ids.length ? db.prepare(`SELECT id, status, outcome, slug, title, error, result FROM arrivals WHERE ${scope} id IN (${ids.map(() => '?').join(',')})`).all(...args, ...ids).map(r => ({ ...r, result: r.result ? JSON.parse(r.result) : null })) : [];
    const counts = {}; for (const r of db.prepare(`SELECT outcome, COUNT(*) n FROM arrivals WHERE ${scope} status='done' GROUP BY outcome`).all(...args)) counts[r.outcome] = r.n;
    res.json({ ok: true, direct, partSize, waiting, working: waiting.find(w => w.status === 'working') || null, recent, asked, counts, failed: db.prepare(`SELECT COUNT(*) n FROM arrivals WHERE ${scope} status='failed'`).get(...args).n });
  });
  app.post(`${base}/arrivals/:id/retry`, guard, (req, res) => { const a = mine(req, base); if (!a || a.status !== 'failed' || !direct) return res.status(404).json({ ok: false }); db.prepare("UPDATE arrivals SET status='arrived', error=NULL WHERE id=?").run(a.id); res.json({ ok: true }); setImmediate(pump); });
  }

  // The queue: one arrival at a time, fetched from the vault to the incoming folder and taken in.
  let pumping = false;
  // Two at a time (21 Oct, Will: "it's so slow"): one file's decode overlaps another's download; ARRIVALS_PARALLEL sets it.
  const PARALLEL = Math.max(1, Number(process.env.ARRIVALS_PARALLEL || 2));
  let running = 0;
  async function takeOne(a) {
    const f = localFile(a);
    try {
      if (direct && a.via !== 'house') { await store.download(a.key, f); }
      // The proof (29 Oct): the bytes that landed must be the bytes that left the computer, fingerprint for fingerprint,
      // before anything is kept. A mismatch keeps nothing and says so; the person sends that file again.
      if (a.sha256) {
        const got = await shaFile(f);
        if (got !== a.sha256) {
          db.prepare("UPDATE arrivals SET status='failed', verified=0, error=?, done_at=datetime('now') WHERE id=?").run('The bytes that arrived are not the bytes that left your computer (the fingerprints differ). Nothing was kept: send this file again.', a.id);
          console.error('[arrivals] fingerprint differs', a.id, a.name);
          if (direct && a.via !== 'house') { try { await store.del(a.key); } catch (e) { /* later */ } }
          return;
        }
        db.prepare('UPDATE arrivals SET verified=1 WHERE id=?').run(a.id);
      }
      const r = a.purpose === 'work' && a.replaces && app.locals.newEdit ? await app.locals.newEdit(f, a.name, a.replaces, a.maker_id) : a.purpose === 'work' ? await takeWork(f, a) : await app.locals.takeMaster(f, a.name, a.folder);
      if (r && a.sha256) r.verified = true;
      if (r.ok) db.prepare("UPDATE arrivals SET status='done', outcome=?, slug=?, title=?, result=?, done_at=datetime('now') WHERE id=?").run(r.outcome, r.slug || null, r.title || null, JSON.stringify(r), a.id);
      else if (NOROOM.test(r.error || '') && direct && a.via !== 'house') { wait(a); return; }
      else db.prepare("UPDATE arrivals SET status='failed', error=?, done_at=datetime('now') WHERE id=?").run(String(r.error || 'could not be taken in').slice(0, 300), a.id);
      if (direct && a.via !== 'house') { try { await store.del(a.key); } catch (e) { /* later */ } }
    } catch (e) {
      console.error('[arrivals]', a.name, e.message);
      if (NOROOM.test(String(e.code || '') + ' ' + String(e.message || '')) && direct && a.via !== 'house') { wait(a); return; }
      db.prepare("UPDATE arrivals SET status='failed', error=?, done_at=datetime('now') WHERE id=?").run(String(e.message || e).slice(0, 300), a.id);
    } finally { try { fs.unlinkSync(f); } catch (e) { /* consumed */ } if (a.import_id) IM.soon(a.import_id); }
  }
  // No room is never a failure (29 Oct, Milan: 'ENOSPC: no space left on device'): the file is still whole in the
  // bucket, so the arrival goes back to the queue and the pump waits for the disk to be cleared. Arrivals that failed
  // for want of room before this (and are still in the bucket) are put back in the queue at start.
  const NOROOM = /ENOSPC|no space left/i;
  let held = 0;
  function wait(a) { db.prepare("UPDATE arrivals SET status='arrived', error=? WHERE id=?").run('Waiting for room on the house’s disk; it will be taken in by itself.', a.id); held = Date.now() + 60e3; try { if (app.locals.clearDisk) app.locals.clearDisk(); } catch (e) { /* */ } setTimeout(pump, 61e3).unref(); }
  const roomy = () => !(app.locals.diskLow && app.locals.diskLow());
  async function pump() {
    if (pumping) return;
    if (Date.now() < held || !roomy()) { if (!roomy() && app.locals.clearDisk) app.locals.clearDisk(); if (!roomy()) { held = Date.now() + 60e3; setTimeout(pump, 61e3).unref(); return; } }
    pumping = true;
    try {
      for (;;) {
        let tries = 0;
        while (running < PARALLEL && tries++ < 8) {
          // A file sent through a copy (via 'house') is on that copy's disk: only it takes it in.
          const a = db.prepare("SELECT * FROM arrivals WHERE status='arrived' AND (COALESCE(via,'')<>'house' OR host=?) ORDER BY id LIMIT 1").get(ME()); if (!a) break;
          if (!db.prepare("UPDATE arrivals SET status='working', host=? WHERE id=? AND status='arrived'").run(ME(), a.id).changes) continue; // another copy took it first
          running++; inHand.add(a.id); takeOne(a).finally(() => { running--; inHand.delete(a.id); setImmediate(pump); });
        }
        break;
      }
    } finally { pumping = false; }
  }
  // Stale uploads are aborted after a day; a failed arrival can be retried from the desk.
  const sweep = async () => { for (const a of db.prepare("SELECT * FROM arrivals WHERE status='uploading' AND created_at < datetime('now','-1 day')").all()) { if (direct && a.upload_id) await store.multipart.abort(a.key, a.upload_id); try { fs.unlinkSync(localFile(a)); } catch (e) { /* none */ } db.prepare('DELETE FROM arrivals WHERE id=?').run(a.id); }
    // a server that restarted mid-work: those go back to the queue. (#123) Only those whose copy is gone, or this copy's
    // own that it is not working on: another live copy's work is its own. A file sent through a copy that is gone (via
    // 'house') went with that copy's disk: it is said, and sent again.
    const I = IN();
    for (const a of db.prepare("SELECT id, host, via FROM arrivals WHERE status IN ('working','arrived') AND (status='working' OR COALESCE(via,'')='house') ORDER BY id LIMIT 500").all()) {
      const mine = !a.host || a.host === ME(); const gone = !mine && !(I && I.alive(a.host));
      if (a.via === 'house' && gone) { db.prepare("UPDATE arrivals SET status='failed', error=?, done_at=datetime('now') WHERE id=? AND host=?").run('The copy of the house that received this file restarted before taking it in. Nothing was kept: send this file again.', a.id, a.host); continue; }
      if ((mine && !inHand.has(a.id)) || gone) db.prepare("UPDATE arrivals SET status='arrived' WHERE id=? AND status='working' AND COALESCE(host,'')=?").run(a.id, a.host || '');
    }
    if (direct) db.prepare("UPDATE arrivals SET status='arrived', error=NULL, done_at=NULL WHERE status='failed' AND (error LIKE '%ENOSPC%' OR error LIKE '%no space left%') AND COALESCE(via,'')<>'house' AND created_at > datetime('now','-3 days')").run();
    pump(); };
  if (process.env.NODE_ENV !== 'test' && ROLE.web) { setTimeout(() => sweep().catch(e => console.error('[arrivals] sweep', e.message)), 30000).unref(); setInterval(() => sweep().catch(() => {}), 3600000).unref(); }
  app.locals.arrivals = { pump, direct, partSize, sweep };
  return { pump, direct };
}
module.exports = { mountArrivals, PART_MB };
