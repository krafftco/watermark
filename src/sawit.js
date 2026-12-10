'use strict';
// Seen (Will, 8 Dec: "they go to a museum, watermark is their best aid"). A person's own record of the originals
// they have stood in front of: one press on a work's page ("I have seen it"), kept under You, grouped as visits:
// the collection that keeps the original and the day. It is theirs alone: never public, never counted anywhere,
// no line on the register. It belongs to one person (buyers.id, as a wall and a folder do: a stranger has one by a
// cookie from their first press, carried into their account when they sign in, `carry` below).
// Where the original is kept is the work's own `keeper_qid` (facets.js), read when the press is made and kept with
// it, so a visit stays where it was if the work later moves. A work the catalogue does not place can be marked too:
// it is listed under the day alone.
// Not built: matching a photograph taken in a gallery to a work here. That is a later job.
const I = require('./icons');

const MAX = 5000; // what one person may mark; the LIMITs below say the same number
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function mountSawIt(app, { db, V, buyerOf }) {
  const { esc } = V;
  db.exec(`CREATE TABLE IF NOT EXISTS saw (buyer_id INTEGER NOT NULL, work_id INTEGER NOT NULL, on_day TEXT NOT NULL, keeper_qid TEXT, at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (buyer_id, work_id));
    CREATE INDEX IF NOT EXISTS saw_buyer ON saw (buyer_id, on_day)`);

  // Who is asking, without making anyone (as folders.js): the person's own row, or a signed-in maker's.
  const me = req => {
    const b = buyerOf(req); if (b) return b;
    const m = app.locals.accounts && app.locals.accounts.makerOf ? app.locals.accounts.makerOf(req) : null; if (!m) return null;
    return (m.buyer_id && db.prepare('SELECT * FROM buyers WHERE id=?').get(m.buyer_id)) || (m.email && db.prepare('SELECT * FROM buyers WHERE email=?').get(m.email)) || null;
  };
  const today = () => new Date().toISOString().slice(0, 10);
  const day = s => { const d = String(s || '').slice(0, 10); if (!DAY.test(d)) return null; const t = Date.parse(d + 'T00:00:00Z'); if (isNaN(t) || t > Date.now() + 86400e3 || d < '1900-01-01') return null; return d; };
  const said = d => { const t = new Date(d + 'T12:00:00Z'); return isNaN(t) ? d : t.toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }); };
  const count = n => `${n} work${n === 1 ? '' : 's'}`;
  const rowsOf = b => db.prepare("SELECT s.work_id, s.on_day, s.keeper_qid, w.slug, w.title, a.name AS artist FROM saw s JOIN works w ON w.id=s.work_id LEFT JOIN artists a ON a.id=w.artist_id WHERE s.buyer_id=? AND w.status='held' ORDER BY s.on_day DESC, s.keeper_qid, s.at DESC, w.id DESC LIMIT 5000").all(b.id);
  const keeperName = qid => { try { const k = qid ? db.prepare('SELECT name, city FROM keepers WHERE qid=?').get(qid) : null; return k || null; } catch (e) { return null; } };

  // The visits: one for each collection and day, the latest first; works no collection is known for, under the day.
  function visits(b) {
    const out = []; const by = new Map(); const names = new Map();
    for (const r of (b ? rowsOf(b) : [])) {
      const key = `${r.on_day}|${r.keeper_qid || ''}`;
      if (!by.has(key)) {
        if (r.keeper_qid && !names.has(r.keeper_qid)) names.set(r.keeper_qid, keeperName(r.keeper_qid));
        const k = r.keeper_qid ? names.get(r.keeper_qid) : null;
        const v = { key, day: r.on_day, qid: k ? r.keeper_qid : null, name: k ? k.name : null, city: k ? k.city || null : null, works: [] }; by.set(key, v); out.push(v);
      }
      by.get(key).works.push({ slug: r.slug, title: r.title || 'Untitled', artist: r.artist || null });
    }
    return out;
  }
  const tally = b => { const r = b ? db.prepare("SELECT COUNT(*) AS n FROM saw s JOIN works w ON w.id=s.work_id WHERE s.buyer_id=? AND w.status='held'").get(b.id) : null; return r ? Number(r.n) || 0 : 0; };

  const noStore = res => res.set('Cache-Control', 'private, no-store').set('X-Robots-Tag', 'noindex');
  const wantsJSON = req => !!((req.body || {}).json) || /json/.test(String(req.get('accept') || ''));

  // The press. A stranger is given a row of their own, as Save does. Pressed twice it stays one; the day can be given.
  app.post('/yours/saw', (req, res) => {
    const x = req.body || {}; const json = wantsJSON(req); noStore(res);
    const w = db.prepare("SELECT id, slug, keeper_qid FROM works WHERE slug=? AND status='held'").get(String(x.work || '').slice(0, 200));
    if (!w) return json ? res.status(404).json({ ok: false, why: 'work' }) : res.redirect('/yours/seen');
    if (x.undo) { const mb = me(req); if (mb) db.prepare('DELETE FROM saw WHERE buyer_id=? AND work_id=?').run(mb.id, w.id); return json ? res.json({ ok: true, seen: false }) : res.redirect('/yours/seen'); }
    const b = app.locals.hangs.ensure(req, res);
    const d = day(x.on) || today();
    const has = db.prepare('SELECT on_day FROM saw WHERE buyer_id=? AND work_id=?').get(b.id, w.id);
    if (has) { if (day(x.on)) db.prepare('UPDATE saw SET on_day=? WHERE buyer_id=? AND work_id=?').run(d, b.id, w.id); }
    else {
      if (tally(b) >= MAX) return json ? res.status(400).json({ ok: false, why: 'many' }) : res.redirect('/yours/seen');
      db.prepare('INSERT INTO saw (buyer_id, work_id, on_day, keeper_qid) VALUES (?,?,?,?)').run(b.id, w.id, d, w.keeper_qid || null);
    }
    if (json) return res.json({ ok: true, seen: true, on: has && !day(x.on) ? has.on_day : d });
    res.redirect(`/yours/seen#w-${encodeURIComponent(w.slug)}`);
  });
  // A whole visit moved to the day it was (the press says today; the visit may have been last week).
  app.post('/yours/seen/day', (req, res) => {
    const x = req.body || {}; noStore(res); const b = me(req); if (!b) return res.redirect('/signin?next=' + encodeURIComponent('/yours/seen'));
    const from = day(x.from), to = day(x.to), qid = /^Q\d{1,12}$/.test(String(x.at || '')) ? String(x.at) : null;
    if (from && to && from !== to) {
      if (qid) db.prepare('UPDATE saw SET on_day=? WHERE buyer_id=? AND on_day=? AND keeper_qid=?').run(to, b.id, from, qid);
      else db.prepare('UPDATE saw SET on_day=? WHERE buyer_id=? AND on_day=? AND keeper_qid IS NULL').run(to, b.id, from);
    }
    res.redirect('/yours/seen');
  });

  app.get('/yours/seen', (req, res) => {
    noStore(res); const b = me(req);
    const vs = visits(b); const n = vs.reduce((t, v) => t + v.works.length, 0); const places = new Set(vs.filter(v => v.qid).map(v => v.qid)).size;
    const visit = v => `<section class="saw-v"><header class="saw-vh"><h2>${v.qid ? `<a href="/art/kept/${esc(v.qid)}">${esc(v.name)}</a>` : 'Seen'}</h2><p>${v.city ? `${esc(v.city)} · ` : ''}${esc(said(v.day))} · ${count(v.works.length)}</p>
<details class="saw-d"><summary>Change the day</summary><form method="post" action="/yours/seen/day" class="saw-df"><input type="hidden" name="from" value="${esc(v.day)}">${v.qid ? `<input type="hidden" name="at" value="${esc(v.qid)}">` : ''}<label>The day you were there<input type="date" name="to" value="${esc(v.day)}" max="${today()}" required></label><button>Save the day</button></form></details></header>
<ul class="fld-grid">${v.works.map(w => `<li id="w-${esc(w.slug)}"><a href="/w/${esc(w.slug)}"><img src="/img/${esc(w.slug)}/thumb" alt="${esc(w.title)}${w.artist ? `, ${esc(w.artist)}` : ''}" loading="lazy" draggable="false"></a><form method="post" action="/yours/saw"><input type="hidden" name="work" value="${esc(w.slug)}"><input type="hidden" name="undo" value="1"><button aria-label="Take ${esc(w.title)} off what you have seen">Remove</button></form></li>`).join('')}</ul></section>`;
    const body = `<section class="fld saw">
<p class="fld-back"><a href="/yours">${I.back || ''}<span>You</span></a></p>
<header class="fld-h"><p class="k">Seen · private to you</p><h1>What you have seen</h1><p class="fld-n">${n ? `${count(n)}${places ? ` in ${places} collection${places === 1 ? '' : 's'}` : ''}. The originals you have stood in front of.` : 'The originals you have stood in front of.'}</p></header>
${vs.length ? vs.map(visit).join('') : `<p class="fld-none">Nothing here yet. On a work whose original hangs somewhere, press “I have seen it”. <a href="/art/visit">Where the originals are kept</a>.</p>`}
<p class="saw-n">Only you see this page. Where an original is kept is read from the public record; no collection named here has any part in it.</p>
</section>`;
    res.send(V.layout({ title: 'Seen · You · Watermark', path: '/yours', body }));
  });

  // The door on a work's page: one plain form, the same for everyone (the page is kept for strangers).
  const door = w => (w && w.slug ? `<form method="post" action="/yours/saw" class="saw-f"><input type="hidden" name="work" value="${esc(w.slug)}"><button>I have seen it</button><a href="/yours/seen">What you have seen</a></form>` : '');

  // A stranger who marked works and then signs in to an account they already had: their record comes with them.
  function carry(fromId, toId) {
    if (!fromId || !toId || fromId === toId) return;
    for (const r of db.prepare('SELECT work_id, on_day, keeper_qid, at FROM saw WHERE buyer_id=? ORDER BY at LIMIT 5000').all(fromId)) {
      if (!db.prepare('SELECT 1 AS x FROM saw WHERE buyer_id=? AND work_id=?').get(toId, r.work_id)) db.prepare('INSERT INTO saw (buyer_id, work_id, on_day, keeper_qid, at) VALUES (?,?,?,?,?)').run(toId, r.work_id, r.on_day, r.keeper_qid, r.at);
    }
    db.prepare('DELETE FROM saw WHERE buyer_id=?').run(fromId);
  }
  // For You: one tile for each visit.
  const tiles = b => visits(b).slice(0, 60).map(v => ({ href: '/yours/seen', img: `/img/${v.works[0].slug}/screen`, title: v.name || 'Seen', line: `${count(v.works.length)} · ${said(v.day)}` }));

  app.locals.sawit = { me, visits, tally, door, carry, tiles, MAX };
  return app.locals.sawit;
}

module.exports = { mountSawIt };
