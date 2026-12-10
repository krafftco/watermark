'use strict';
// The upload load test (10 Dec; Will: "what needs to be adjusted so that this can grow… people are going to start putting
// their work on it"). scripts/load.js walks the house as visitors. Nothing had measured the other side: many makers
// sending their work in the same minutes. A house is started in this process; UP_MAKERS (10) makers each send UP_FILES
// (6) real JPEGs of several sizes (one in six is 6,000 px wide) with UP_FLIGHT (3) in flight each, all at once, while
// UP_VISITORS (8) people walk the public doors. The vault is the local disk here, so the file passes THROUGH the house
// (PUT …/body): harder on the website than production, where the browser puts the parts straight into the vault.
// What is measured, and where it fails:
//   - every file ends as one work of the maker who sent it: none lost, none crossed (UP_DRAIN_S, 600, to finish);
//   - the doors the upload uses (start, body, done, state): errors, p95 (UP_P95_MS, 1500, for start/done/state);
//   - the public doors during the uploads: errors, p95 (UP_P95_MS);
//   - the house's own memory growth (UP_GROW_MB, 400) and the longest the house's loop was held;
//   - the queue's pace (files a minute), printed: it is one at a time by design, so this is how long a crowd waits.
// The people (the uploads and the visitors) run in a process of their own, so the house's memory and its clock are the
// house's alone and a slow answer is the house's, not a sender waiting on itself (the first cut ran both in one process
// and could not tell them apart at thirty makers).
//   node scripts/upload-load.js     (exit 1 on a fault; each fault is one ::error line on CI)
process.env.NODE_ENV = process.env.NODE_ENV || 'test';
const fs = require('fs'), os = require('os'), path = require('path'); const sharp = require('sharp');
const MAKERS = +process.env.UP_MAKERS || 10, FILES = +process.env.UP_FILES || 6, FLIGHT = +process.env.UP_FLIGHT || 3, VISITORS = +process.env.UP_VISITORS || 8;
const P95 = +process.env.UP_P95_MS || 1500, GROW = +process.env.UP_GROW_MB || 400, DRAIN = +process.env.UP_DRAIN_S || 600;
const { createApp } = require('../src/app');
const p = (a, q) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
const mb = () => Math.round(process.memoryUsage().rss / 1048576);
if (process.argv[2] === 'people') { // the other process: makers sending, visitors walking, until the house says the queue is empty
  const spec = JSON.parse(fs.readFileSync(process.argv[3], 'utf8')); const { base } = spec; const T = { start: [], body: [], done: [], pub: [] }, errs = [], sent = []; let stop = false;
  const timed = async (k, fn, what) => { const t = Date.now(); try { const r = await fn(); T[k].push(Date.now() - t); if (r.status >= 400) errs.push(`${what}: ${r.status}`); return r; } catch (e) { errs.push(`${what}: ${e.message}`); return null; } };
  const visit = async i => { for (let k = 0; !stop; k++) { const d = spec.doors[(i + k) % spec.doors.length]; const r = await timed('pub', () => fetch(base + d, { redirect: 'manual' }), 'visitor ' + d); if (r) await r.arrayBuffer().catch(() => {}); await new Promise(r2 => setTimeout(r2, 150)); } };
  const send = async (mk, pic) => { const h = { origin: base, cookie: mk.ck };
    let r = await timed('start', () => fetch(base + '/account/arrivals/start', { method: 'POST', headers: { ...h, 'content-type': 'application/json' }, body: JSON.stringify({ name: pic.name, size: pic.size, type: 'image/jpeg' }) }), 'start'); const j = r ? await r.json().catch(() => ({})) : {}; if (!j.id) { errs.push('start gave no id: ' + JSON.stringify(j).slice(0, 120)); return; }
    const bytes = await fs.promises.readFile(pic.f);
    r = await timed('body', () => fetch(base + `/account/arrivals/${j.id}/body`, { method: 'PUT', headers: { ...h, 'content-type': 'application/octet-stream' }, body: bytes }), 'body'); if (r) await r.arrayBuffer().catch(() => {});
    r = await timed('done', () => fetch(base + `/account/arrivals/${j.id}/done`, { method: 'POST', headers: { ...h, 'content-type': 'application/json' }, body: '{}' }), 'done'); if (r) await r.arrayBuffer().catch(() => {});
    sent.push({ id: j.id, maker: mk.id, name: pic.name }); };
  (async () => {
    const visitors = Array.from({ length: spec.visitors }, (_, i) => visit(i)); const t0 = Date.now();
    await Promise.all(spec.makers.map(async mk => { let at = 0; await Promise.all(Array.from({ length: spec.flight }, async () => { while (at < mk.files.length) await send(mk, mk.files[at++]); })); }));
    const sentIn = (Date.now() - t0) / 1000; process.send({ sent: sent.length, sentIn });
    process.on('message', async m => { if (m !== 'empty') return; stop = true; await Promise.all(visitors); process.send({ T, errs, sent, sentIn }); setTimeout(() => process.exit(0), 50); });
  })();
} else
(async () => {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'wm-upload-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'upload-load', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  // the pictures: distinct, so no two look alike to the house (a look-alike is a match, not a new work)
  const SIZES = [[1600, 1067], [2400, 1600], [3000, 2000], [4000, 2667], [2000, 3000], [6000, 4000]]; const pics = [];
  for (let i = 0; i < MAKERS * FILES; i++) { const [w, h] = SIZES[i % SIZES.length]; const f = path.join(dir, `src-${i}.jpg`);
    // a broad shape (so each looks like nothing else) under fine grain at half size (so the file weighs what a camera's does: megabytes, not kilobytes)
    const shape = await sharp(await sharp({ create: { width: 48, height: 32, channels: 3, noise: { type: 'gaussian', mean: 60 + (i * 37) % 140, sigma: 55 } } }).png().toBuffer()).resize(w, h, { kernel: 'cubic' }).modulate({ hue: (i * 47) % 360 }).toBuffer();
    const grain = await sharp({ create: { width: w >> 1, height: h >> 1, channels: 3, noise: { type: 'gaussian', mean: 128, sigma: 26 } } }).resize(w, h, { kernel: 'nearest' }).png({ compressionLevel: 1 }).toBuffer();
    await sharp(shape).composite([{ input: grain, blend: 'soft-light' }]).jpeg({ quality: 92 }).toFile(f); pics.push({ f, size: fs.statSync(f).size, name: `m${Math.floor(i / FILES)}-f${i % FILES}.jpg` }); }
  const total = pics.reduce((a, x) => a + x.size, 0);
  // the makers, each with a sign-in of their own
  // The Studio signs in once (its door counts tries) and opens each maker's studio; each maker then carries a jar of their own.
  const take = (jar, r) => { for (const c of (r.headers.getSetCookie ? r.headers.getSetCookie() : [])) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); } return r; };
  const ckOf = jar => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
  const form = (jar, o) => ({ method: 'POST', redirect: 'manual', headers: { origin: base, 'content-type': 'application/x-www-form-urlencoded', cookie: ckOf(jar) }, body: new URLSearchParams(o).toString() });
  const studio = {}; take(studio, await fetch(base + '/studio/login', form(studio, { password: 'pw' })));
  const makers = []; for (let i = 0; i < MAKERS; i++) { const email = `maker${i}@example.com`; await fetch(base + '/studio/accounts', form(studio, { name: `Maker ${i}`, email })); const m = db.prepare('SELECT * FROM makers WHERE email=?').get(email); if (!m) throw new Error('the Studio could not open a studio for maker ' + i);
    const jar = { ...studio }; take(jar, await fetch(base + '/account?maker=' + m.handle, { redirect: 'manual', headers: { cookie: ckOf(jar) } })); makers.push({ m, ck: () => ckOf(jar) }); }
  const before = db.prepare('SELECT COUNT(*) n FROM works').get().n;
  const T = { start: [], body: [], done: [], state: [], pub: [] }, errs = []; let lag = 0, stop = false;
  const timed = async (k, fn, what) => { const t = Date.now(); try { const r = await fn(); T[k].push(Date.now() - t); if (r.status >= 400) errs.push(`${what}: ${r.status}`); return r; } catch (e) { errs.push(`${what}: ${e.message}`); return null; } };
  (function beat(last) { if (stop) return; setTimeout(() => { lag = Math.max(lag, Date.now() - last - 100); beat(Date.now()); }, 100); })(Date.now());
  if (global.gc) global.gc(); const rss0 = mb(); let peak = rss0; const watch = setInterval(() => { peak = Math.max(peak, mb()); }, 500);
  const slug0 = (db.prepare("SELECT slug FROM works WHERE status='held' ORDER BY id LIMIT 1").get() || {}).slug; const doors = ['/', '/wander', '/api/stroll?n=8', '/collection', '/find?q=light', ...(slug0 ? [`/w/${slug0}`] : [])];
  const specFile = path.join(dir, 'people.json'); fs.writeFileSync(specFile, JSON.stringify({ base, doors, visitors: VISITORS, flight: FLIGHT, makers: makers.map((mk, mi) => ({ id: mk.m.id, ck: mk.ck(), files: pics.slice(mi * FILES, mi * FILES + FILES) })) }));
  const t0 = Date.now(); let sentIn = 0, sent = []; const people = require('child_process').fork(__filename, ['people', specFile], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
  const told = new Promise((res, rej) => { people.on('message', m => { if (m.T) res(m); else sentIn = m.sentIn; }); people.on('exit', c => { if (c) rej(new Error('the people process ended ' + c)); }); });
  // the queue drains while visitors keep walking and makers watch their own desk
  let left = 1; const dl = Date.now() + DRAIN * 1000;
  while (Date.now() < dl) { if (sentIn) { const rows = db.prepare("SELECT status, COUNT(*) n FROM arrivals GROUP BY status").all(); left = rows.filter(x => !['done', 'failed'].includes(x.status)).reduce((a, x) => a + x.n, 0); if (!left) break; }
    const mk = makers[Math.floor(Math.random() * makers.length)]; const r = await timed('state', () => fetch(base + '/account/arrivals/state', { headers: { cookie: mk.ck() } }), 'state'); if (r) await r.arrayBuffer().catch(() => {}); await new Promise(r2 => setTimeout(r2, 400)); }
  const drained = (Date.now() - t0) / 1000; people.send('empty'); const got = await told; stop = true; clearInterval(watch);
  Object.assign(T, { start: got.T.start, body: got.T.body, done: got.T.done, pub: got.T.pub }); errs.push(...got.errs); sent = got.sent; sentIn = got.sentIn;
  // what became of them
  const arr = db.prepare('SELECT id, status, outcome, slug, maker_id, error, name FROM arrivals').all(); const faults = [];
  const bad = arr.filter(a => a.status !== 'done'); if (bad.length) faults.push(`${bad.length} of ${sent.length} files did not finish in ${DRAIN} s: ${bad.slice(0, 3).map(a => `${a.name} ${a.status} ${a.error || ''}`).join('; ')}`);
  if (arr.length !== MAKERS * FILES) faults.push(`sent ${MAKERS * FILES}, the house has ${arr.length} arrivals`);
  const works = db.prepare('SELECT COUNT(*) n FROM works').get().n - before; const crossed = arr.filter(a => a.slug).filter(a => { const w = db.prepare('SELECT maker_id FROM works WHERE slug=?').get(a.slug); return !w || w.maker_id !== a.maker_id; });
  if (crossed.length) faults.push(`${crossed.length} works landed with the wrong maker`);
  const made = arr.filter(a => a.status === 'done' && a.slug).length; if (made !== arr.filter(a => a.status === 'done').length) faults.push(`${arr.filter(a => a.status === 'done' && !a.slug).length} finished without a work`);
  if (errs.length) faults.push(`${errs.length} errors: ${[...new Set(errs)].slice(0, 4).join('; ')}`);
  for (const k of ['start', 'done', 'state', 'pub']) if (p(T[k], 0.95) > P95) faults.push(`${k === 'pub' ? 'the public doors' : k} p95 ${p(T[k], 0.95)} ms over ${P95} (n ${T[k].length}); the house's loop was held ${lag} ms at most`);
  if (peak - rss0 > GROW) faults.push(`memory grew ${peak - rss0} MB over ${GROW} (from ${rss0} to a peak of ${peak})`);
  const line = k => `${k.padEnd(6)} n ${String(T[k].length).padStart(4)}  p50 ${String(p(T[k], 0.5)).padStart(5)} ms  p95 ${String(p(T[k], 0.95)).padStart(5)} ms  max ${String(Math.max(0, ...T[k])).padStart(5)} ms`;
  console.log(`upload load: ${MAKERS} makers × ${FILES} files (${(total / 1048576).toFixed(0)} MB), ${FLIGHT} in flight each, ${VISITORS} visitors walking`);
  console.log(['start', 'body', 'done', 'state', 'pub'].map(line).join('\n'));
  console.log(`sent in ${sentIn.toFixed(1)} s; all taken in after ${drained.toFixed(1)} s (${(sent.length / (drained / 60)).toFixed(1)} files a minute); ${works} new works; memory ${rss0} → peak ${peak} MB; loop held ${lag} ms at most`);
  for (const f of faults) console.log(`::error title=upload load::${f}`);
  console.log(faults.length ? `upload load: ${faults.length} fault(s)` : 'upload load: holds');
  srv.close(); process.exit(faults.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
