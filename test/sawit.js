// Seen (8 Dec): a person's own record of the originals they have stood in front of.
//   1. One press on a work's page marks it, for a stranger too (a row of their own, by a cookie); twice is once.
//   2. Under You it is grouped as visits: the collection that keeps the original, and the day; a visit's day can be moved.
//   3. It is theirs alone: another person sees none of it, and cannot take from it.
//   4. It comes with a stranger into their account; You shows a tile for each visit.
//   5. No door answers a bare status.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http'); const sharp = require('sharp');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-saw-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'saw', noTimers: true, vaultNow: true });
  const { db } = app.locals; const F = app.locals.facets; const srv = http.createServer(app); await new Promise(r => srv.listen(0, r)); const B = `http://127.0.0.1:${srv.address().port}`;
  const jar = () => { const c = new Map(); const hdr = () => [...c].map(([k, v]) => `${k}=${v}`).join('; ');
    const take = r => { for (const s of (r.headers.getSetCookie ? r.headers.getSetCookie() : [])) { const [kv] = s.split(';'); const i = kv.indexOf('='); c.set(kv.slice(0, i), kv.slice(i + 1)); } };
    return { get: async u => { const r = await fetch(B + u, { redirect: 'manual', headers: { cookie: hdr() } }); take(r); return { status: r.status, loc: r.headers.get('location'), body: await r.text() }; },
      post: async (u, o) => { const r = await fetch(B + u, { method: 'POST', redirect: 'manual', headers: { cookie: hdr(), 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o).toString() }); take(r); return { status: r.status, loc: r.headers.get('location'), body: await r.text() }; } }; };
  const house = db.prepare('SELECT id FROM makers ORDER BY id LIMIT 1').get().id;
  let k = 0; const mk = async t => { const f = path.join(dir, `${++k}.jpg`); fs.writeFileSync(f, await sharp({ create: { width: 900 + k * 9, height: 600, channels: 3, noise: { type: 'gaussian', mean: 30 + k * 7, sigma: 40 } } }).jpeg().toBuffer()); const w = await app.locals.registerWork({ file: f, title: t, originalName: `${k}.jpg`, makerId: house, kind: 'painting' }); db.prepare("UPDATE works SET status='held' WHERE slug=?").run(w.slug); return db.prepare('SELECT * FROM works WHERE slug=?').get(w.slug); };
  const artist = db.prepare("INSERT INTO artists (slug, name, sort_name, born, died) VALUES ('georges-seurat','Georges Seurat','Seurat, Georges',1859,1891)").run().lastInsertRowid;
  const a = await mk('La Grande Jatte'), b = await mk('Bathers'), c = await mk('No Place Known');
  db.prepare("INSERT INTO keepers (qid, name, city, country) VALUES ('Q239303','Art Institute of Chicago','Chicago','United States')").run();
  const cat = db.prepare('INSERT INTO catalogue (artist_id, qid, title, year, image, collection, collection_qid) VALUES (?,?,?,?,?,?,?)'); cat.run(artist, 'Q1', 'A', 1884, 'A one.jpg', 'Art Institute of Chicago', 'Q239303'); cat.run(artist, 'Q2', 'B', 1884, 'B two.jpg', 'Art Institute of Chicago', 'Q239303');
  db.prepare('UPDATE works SET artist_id=?, source_url=?, facet_at=NULL, keeper_at=NULL WHERE id=?').run(artist, 'https://commons.wikimedia.org/wiki/File:A_one.jpg', a.id); db.prepare('UPDATE works SET artist_id=?, source_url=?, facet_at=NULL, keeper_at=NULL WHERE id=?').run(artist, 'https://commons.wikimedia.org/wiki/File:B_two.jpg', b.id); while (F.tend(10));
  // 1. the press
  const me = jar(), other = jar();
  let r = await me.get(`/w/${a.slug}`); assert(r.status === 200 && r.body.includes('action="/yours/saw"') && /I have seen it/.test(r.body), 'the work whose original hangs somewhere offers the press');
  r = await me.get(`/w/${c.slug}`); assert(!r.body.includes('action="/yours/saw"'), 'a work the catalogue does not place makes no claim about seeing an original');
  r = await me.post('/yours/saw', { work: a.slug }); assert(r.status === 302 && r.loc === `/yours/seen#w-${a.slug}`, 'pressed, it leads to the record: ' + r.status + ' ' + r.loc);
  await me.post('/yours/saw', { work: a.slug }); await me.post('/yours/saw', { work: b.slug }); await me.post('/yours/saw', { work: c.slug, on: '2026-11-02' });
  const n = () => db.prepare('SELECT COUNT(*) AS n FROM saw').get().n; assert.strictEqual(n(), 3, 'twice is once');
  // 2. the visits
  r = await me.get('/yours/seen'); assert.strictEqual(r.status, 200); assert(/3 works in 1 collection/.test(r.body) && r.body.includes('<a href="/art/kept/Q239303">Art Institute of Chicago</a>') && /Chicago · [A-Z][a-z]+ \d+, \d{4} · 2 works/.test(r.body), 'a visit: the collection, the day, the works');
  assert(/November 2, 2026 · 1 work/.test(r.body) && /private to you/.test(r.body) && /no collection named here has any part in it/.test(r.body), 'a work with no collection known is under its day; the page says whose it is');
  const today = new Date().toISOString().slice(0, 10);
  r = await me.post('/yours/seen/day', { from: today, to: '2026-10-04', at: 'Q239303' }); assert.strictEqual(r.loc, '/yours/seen'); r = await me.get('/yours/seen'); assert(/Chicago · October 4, 2026 · 2 works/.test(r.body), 'the visit moved to the day it was');
  r = await me.post('/yours/seen/day', { from: '2026-10-04', to: '2999-01-01', at: 'Q239303' }); r = await me.get('/yours/seen'); assert(/October 4, 2026 · 2 works/.test(r.body), 'a day that has not come is not a day');
  // 3. theirs alone
  r = await other.get('/yours/seen'); assert(r.status === 200 && /Nothing here yet/.test(r.body) && !r.body.includes(a.slug), 'another person sees none of it');
  r = await other.post('/yours/saw', { work: a.slug, undo: '1' }); assert.strictEqual(n(), 3, 'and cannot take from it');
  r = await other.post('/yours/seen/day', { from: '2026-10-04', to: '2026-10-05', at: 'Q239303' }); r = await me.get('/yours/seen'); assert(/October 4, 2026 · 2 works/.test(r.body));
  r = await me.post('/yours/saw', { work: c.slug, undo: '1' }); assert.strictEqual(n(), 2, 'one’s own is taken off');
  // 4. carried, and on You
  const from = db.prepare('SELECT DISTINCT buyer_id FROM saw').get().buyer_id; const to = db.prepare("INSERT INTO buyers (code, email, customer) VALUES ('carried', 'a@example.com', 'A')").run().lastInsertRowid;
  db.prepare("INSERT INTO saw (buyer_id, work_id, on_day) VALUES (?,?,'2026-01-01')").run(to, a.id); app.locals.sawit.carry(from, to);
  assert.deepStrictEqual(db.prepare('SELECT buyer_id, work_id, on_day FROM saw ORDER BY work_id').all().map(x => [Number(x.buyer_id), Number(x.work_id), x.on_day]), [[Number(to), a.id, '2026-01-01'], [Number(to), b.id, '2026-10-04']], 'the record comes with them; what the account already had stays');
  const tiles = app.locals.sawit.tiles({ id: to }); assert(tiles.length === 2 && tiles.every(t => t.href === '/yours/seen' && /1 work · /.test(t.line)) && tiles.some(t => t.title === 'Art Institute of Chicago'), JSON.stringify(tiles));
  // 5. no bare status
  r = await me.post('/yours/saw', { work: 'no-such-work' }); assert(r.status === 302 && r.loc === '/yours/seen', 'an unknown work leads back to the record');
  r = await jar().post('/yours/seen/day', { from: 'x', to: 'y' }); assert(r.status === 302 && /^\/signin\?next=/.test(r.loc), 'a stranger with no record is shown the door');
  srv.close(); console.log('sawit: holds');
})().catch(e => { console.error(e); process.exit(1); });
