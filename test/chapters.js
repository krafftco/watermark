// Chapters (6 Dec): an album is added to over time, each addition dated with a line, the newest at the top; the people
// it was sent to are told once; the new-album page offers the albums already shared.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-chap-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'chap', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  const log = () => app.locals.mailLog || []; let mark = 0; const sent = { get list() { return log().slice(mark); } }; const clear = () => { mark = log().length; };
  const jar = {}; const go = (p, o = {}) => fetch(base + p, { redirect: 'manual', ...o, headers: { origin: base, accept: 'text/html', cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(o.headers || {}) } }).then(r => { for (const c of (r.headers.getSetCookie ? r.headers.getSetCookie() : [])) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); } return r; });
  const form = o => { const b = new URLSearchParams(); for (const [k, v] of Object.entries(o)) [].concat(v).forEach(x => b.append(k, x)); return { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: b.toString() }; };
  await go('/studio/login', form({ password: 'pw' })); await go('/studio/accounts', form({ name: 'Mira Kell', email: 'mira@example.com' })); const mk = db.prepare("SELECT * FROM makers WHERE email='mira@example.com'").get(); await go('/account?maker=' + mk.handle);
  const slugs = []; for (let i = 0; i < 6; i++) { const f = path.join(dir, `a${i}.jpg`); await sharp({ create: { width: 900, height: 600, channels: 3, background: { r: 30 + i * 30, g: 110, b: 180 } } }).jpeg().toFile(f); const w = await app.locals.registerWork({ file: f, title: `Frame ${i}`, originalName: `a${i}.jpg`, makerId: mk.id }); db.prepare("UPDATE works SET status='held' WHERE slug=?").run(w.slug); slugs.push(w.slug); }

  // The album, sent to Ansley with two photographs: one chapter, no chapters shown.
  let r = await go('/account/deliveries', form({ title: 'Mira & Ansley', client: 'Ansley', email: 'ansley@example.com', days: '0', size: 'large', works: slugs.slice(0, 2) })); assert([302, 303].includes(r.status));
  const d = db.prepare("SELECT * FROM deliveries WHERE title='Mira & Ansley'").get(); let t = await (await fetch(`${base}/deliver/${d.token}`)).text();
  assert(!/chapters, the newest first/.test(t) && !t.includes('aria-label="Chapters"'), 'one sending: no chapters');

  // Friday night: two more, with a line. Ansley is told once; the maker is not.
  clear(); r = await go(`/account/deliveries/${d.id}/add`, form({ works: slugs.slice(2, 4), line: 'Friday night' })); assert([302, 303].includes(r.status)); assert(/2%20added%2C%20at%20the%20top/.test(r.headers.get('location')), 'the maker is told where they went: ' + r.headers.get('location'));
  const toA = sent.list.filter(x => x.to === 'ansley@example.com'); assert.strictEqual(toA.length, 1, 'Ansley is told once'); assert(/Mira Kell added 2 photographs to "Mira & Ansley": Friday night\./.test(toA[0].text) && toA[0].text.includes(`/deliver/${d.token}`), 'with the line and her link'); assert(!sent.list.some(x => x.to === 'mira@example.com'), 'the maker is not written to');
  // The next Friday: one more, no line. (The album is a fortnight old by now, Friday night a week.)
  db.prepare("UPDATE deliveries SET created_at=datetime('now','-14 days') WHERE id=?").run(d.id); db.prepare("UPDATE delivery_chapters SET at=datetime('now','-7 days') WHERE delivery_id=?").run(d.id);
  clear(); await go(`/account/deliveries/${d.id}/add`, form({ works: [slugs[4]] }));
  t = await (await fetch(`${base}/deliver/${d.token}`)).text();
  assert(t.includes('in 3 chapters, the newest first') && t.includes('aria-label="Chapters"'), 'three chapters, said');
  const at = x => { const i = t.indexOf(x); assert(i >= 0, 'the page has ' + x); return i; };
  const ch = [...t.matchAll(/<section class="dvs" id="(ch-[\d]+)"><h2>([^<]*)/g)].map(m => [m[1], m[2].trim()]);
  assert.strictEqual(ch.length, 3, 'three sections: ' + JSON.stringify(ch)); assert(/^[A-Z][a-z]+day, [A-Z][a-z]+ \d+$/.test(ch[0][1]), 'the newest first, named by its day: ' + ch[0][1]); assert.strictEqual(ch[1][1], 'Friday night', 'then Friday night, by its line'); assert.strictEqual(ch[2][0], 'ch-0', 'the first sending last');
  assert(at(`id="p-${slugs[4]}"`) < at(`id="p-${slugs[2]}"`) && at(`id="p-${slugs[2]}"`) < at(`id="p-${slugs[0]}"`), 'each photograph in its own chapter, newest first');
  // A photograph already in it is not added twice, and nothing makes no chapter.
  const before = db.prepare('SELECT COUNT(*) AS n FROM delivery_chapters').get().n; r = await go(`/account/deliveries/${d.id}/add`, form({ works: [slugs[0]], line: 'again' })); assert(/Select%20at%20least/.test(r.headers.get('location'))); assert.strictEqual(db.prepare('SELECT COUNT(*) AS n FROM delivery_chapters').get().n, before, 'no empty chapter');
  // Another maker cannot add to it.
  await go('/studio/accounts', form({ name: 'Teo Marsh', email: 'teo@example.com' })); const tm = db.prepare("SELECT * FROM makers WHERE email='teo@example.com'").get(); await go('/account?maker=' + tm.handle);
  r = await go(`/account/deliveries/${d.id}/add`, form({ works: [slugs[5]] })); assert(r.status >= 400 || !db.prepare('SELECT 1 FROM delivery_works dw JOIN works w ON w.id=dw.work_id WHERE dw.delivery_id=? AND w.slug=?').get(d.id, slugs[5]), 'not another maker');
  await go('/account?maker=' + mk.handle);
  // After an upload, the new-album page offers the albums already shared.
  const imp = Number(db.prepare("INSERT INTO imports (by, purpose, maker_id, label, manifest, n, finished_at) VALUES (?,?,?,?,?,?,datetime('now'))").run('m:' + mk.id, 'work', mk.id, 'Saturday', '[]', 1).lastInsertRowid); db.prepare("INSERT INTO arrivals (key, name, size, parts, status, outcome, slug, purpose, maker_id, import_id, by) VALUES (?,?,?,?,?,?,?,?,?,?,?)").run('k' + imp, slugs[5] + '.jpg', 900, 1, 'done', 'work', slugs[5], 'work', mk.id, imp, 'm:' + mk.id);
  t = await (await go(`/account/deliveries/new?batch=${imp}`)).text();
  assert(t.includes('Add them to one already shared') && t.includes(`action="/account/deliveries/${d.id}/add"`) && t.includes(`name="works" value="${slugs[5]}"`) && t.includes('<b>Mira &amp; Ansley</b>') && t.indexOf('Add them to one already shared') < t.indexOf('action="/account/deliveries" class="dv-f'), 'the albums already shared come first, with the new photographs');

  // (10 Dec) An album put together in three goes on one day is not three chapters of today: it is one album, in the
  // order it was shot, by the file's own clock. Shot yesterday, uploaded and made today.
  const more = []; for (let i = 0; i < 9; i++) { const f = path.join(dir, `n${i}.jpg`); await sharp({ create: { width: 900, height: 600, channels: 3, background: { r: 200, g: 20 + i * 25, b: 90 } } }).jpeg().toFile(f); const w = await app.locals.registerWork({ file: f, title: `Natora ${i}`, originalName: `n${i}.jpg`, makerId: mk.id, kind: 'photograph' }); const sl = db.prepare('SELECT slug FROM works WHERE id=?').get(w.id).slug; more.push(sl); db.prepare("UPDATE works SET status='held', taken_at=? WHERE id=?").run(`2026-12-09T${String(9 + (i < 5 ? 0 : 6)).padStart(2, '0')}:${String(10 + i).padStart(2, '0')}:00`, w.id); }
  r = await go('/account/deliveries', form({ title: 'The office', client: 'Glenn', email: 'glenn@example.com', days: '0', size: 'large', works: [more[8], more[3]] })); assert([302, 303].includes(r.status));
  const d2 = db.prepare("SELECT * FROM deliveries WHERE title='The office'").get();
  await go(`/account/deliveries/${d2.id}/add`, form({ works: [more[0], more[6], more[7]] })); await go(`/account/deliveries/${d2.id}/add`, form({ works: [more[1], more[2], more[4], more[5]] }));
  assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM delivery_chapters WHERE delivery_id=?').get(d2.id).n, 2, 'two additions were recorded');
  t = await (await fetch(`${base}/deliver/${d2.token}`)).text();
  assert(!t.includes('aria-label="Chapters"') && !/chapters, the newest first/.test(t), 'one day of additions is not chapters');
  const today = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'America/New_York' }); assert(!t.includes(`<h2>${today}`), 'nothing is headed by the day it was made');
  const order = more.map(sl => t.indexOf(`id="p-${sl}"`)); assert(order.every(i => i >= 0) && order.every((v, i) => i === 0 || v > order[i - 1]), 'in the order they were shot: ' + order);
  const sc = [...t.matchAll(/<section class="dvs" id="(s\d+)"><h2>([^<]*)/g)].map(m => m[2].trim()); assert.deepStrictEqual(sc, ['Morning', 'Afternoon'], 'cut by when it was shot: ' + JSON.stringify(sc));
  // A later day's addition is a chapter, named by the day it was shot, not the day it went in.
  db.prepare("UPDATE deliveries SET created_at=datetime('now','-3 days') WHERE id=?").run(d2.id); db.prepare("UPDATE delivery_chapters SET at=datetime('now','-3 days') WHERE delivery_id=?").run(d2.id);
  db.prepare("UPDATE works SET status='held', taken_at='2026-12-02T15:00:00' WHERE slug=?").run(slugs[5]); await go(`/account/deliveries/${d2.id}/add`, form({ works: [slugs[5]] }));
  t = await (await fetch(`${base}/deliver/${d2.token}`)).text(); const ch2 = [...t.matchAll(/<section class="dvs" id="(ch-[\d]+)"><h2>([^<]*)/g)].map(m => m[2].trim().replace(/, \d{4}$/, ''));
  assert.deepStrictEqual(ch2, ['Wednesday, December 2', 'Wednesday, December 9'], 'chapters are named by the day shot: ' + JSON.stringify(ch2));
  srv.close(); console.log('chapters: holds'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
