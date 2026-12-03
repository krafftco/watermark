// The Library's "Date made" across the whole archive (Will, 2 Dec: "the date made is filtering on not capture date but
// export date"). The page was the 200 that came in last, laid out by day made; so a send of old work filled the first
// page whatever its dates. Now the house answers the order itself: the first page is the 200 most recently made, Older
// and Newer walk by the day made, and "Date in" (o=in) is still what came in last.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { request } = require('playwright');
const { createApp } = require('../src/app');
let dir;
(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-libmade-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'libmade', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  db.prepare("INSERT INTO makers (handle, name, email, kind, joined_at, door) VALUES ('mk','Mira Kell','mk@example.com','maker',datetime('now'),'house')").run();
  const mk = db.prepare("SELECT * FROM makers WHERE handle='mk'").get();
  const f = path.join(dir, 'a.jpg'); await sharp({ create: { width: 1200, height: 800, channels: 3, background: { r: 90, g: 120, b: 150 } } }).jpeg().toFile(f);
  const w0 = await app.locals.registerWork({ file: f, title: 'Seed', place: 'Paris', originalName: 'a.jpg', makerId: mk.id });
  const cols = db.prepare('PRAGMA table_info(works)').all().map(c => c.name).filter(c => !['id', 'slug', 'title', 'taken_at', 'sha256', 'accession', 'status'].includes(c));
  const clone = db.prepare(`INSERT INTO works (slug, title, taken_at, sha256, accession, status, ${cols.join(',')}) SELECT ?, ?, ?, ?, ?, 'hidden', ${cols.join(',')} FROM works WHERE slug=?`);
  db.prepare("UPDATE works SET status='hidden', taken_at='2019-01-01T00:00:00.000Z' WHERE slug=?").run(w0.slug);
  // Five made this autumn come in first; then 205 made years ago come in after them (a send of old work from Lightroom).
  const recent = []; for (let i = 0; i < 5; i++) { const s = `new-${i}`; clone.run(s, `New ${i}`, `2026-11-0${i + 1}T10:00:00.000Z`, `r${i}`.padEnd(64, '0'), `T-R${i}`, w0.slug); recent.push(s); }
  for (let i = 0; i < 205; i++) clone.run(`old-${i}`, `Old ${i}`, `2021-03-${String(1 + (i % 28)).padStart(2, '0')}T08:00:${String(i % 60).padStart(2, '0')}.000Z`, `o${i}`.padEnd(64, '0'), `T-O${i}`, w0.slug);
  const ctx = await request.newContext({ extraHTTPHeaders: { origin: base } });
  await ctx.post(base + '/studio/login', { form: { password: 'pw' } }); await ctx.get(base + '/account?maker=mk');
  const get = async qs => (await ctx.get(base + '/account/table.json' + qs)).json();
  const key = w => db.prepare('SELECT COALESCE(taken_at, created_at) k FROM works WHERE slug=?').get(w.slug).k;
  const sorted = ws => ws.every((w, i) => !i || key(ws[i - 1]) > key(w) || (key(ws[i - 1]) === key(w) && ws[i - 1].id > w.id));

  const p1 = await get('');
  assert.strictEqual(p1.total, 211); assert.strictEqual(p1.works.length, 200);
  assert.deepStrictEqual(p1.works.slice(0, 5).map(w => w.slug), recent.slice().reverse(), 'the most recently made lead the first page, though they came in first');
  assert.ok(sorted(p1.works), 'the page is in the order made'); assert.ok(p1.older && !p1.newer);
  const p2 = await get('?before=' + encodeURIComponent(p1.older));
  assert.strictEqual(p2.works.length, 11); assert.ok(sorted(p2.works)); assert.strictEqual(p2.works[p2.works.length - 1].slug, w0.slug, 'the oldest made is last of all');
  assert.ok(key(p1.works[199]) >= key(p2.works[0]), 'Older carries on where the page ended'); assert.ok(!p2.older && p2.newer);
  const seen = new Set([...p1.works, ...p2.works].map(w => w.slug)); assert.strictEqual(seen.size, 211, 'every work once across the pages');
  const back = await get('?after=' + encodeURIComponent(p2.newer));
  assert.deepStrictEqual(back.works.map(w => w.slug), p1.works.map(w => w.slug), 'Newer returns to the same page');
  // Date in: the 200 that came in last; the five made this autumn (in first) are not among them.
  const pin = await get('?o=in');
  assert.strictEqual(pin.works.length, 200); assert.ok(!pin.works.some(w => recent.includes(w.slug)), 'Date in is what came in last'); assert.strictEqual(typeof pin.older, 'number');
  // A word still finds across the archive, in the order made.
  const q = await get('?q=new'); assert.deepStrictEqual(q.works.map(w => w.slug), recent.slice().reverse());
  // A cursor that is not one is ignored, not obeyed.
  const bad = await get('?before=' + encodeURIComponent("x' OR 1=1~3")); assert.strictEqual(bad.works.length, 200);
  // The order is read from its index, not sorted from every row of the maker.
  const plan = db.prepare("EXPLAIN QUERY PLAN SELECT w.id FROM works w WHERE w.maker_id=? AND w.status IN ('held','hidden','restoring') ORDER BY COALESCE(w.taken_at, w.created_at) DESC, w.id DESC LIMIT 201").all(mk.id).map(r => r.detail).join(' | ');
  assert.ok(/works_maker_made/.test(plan) && !/TEMP B-TREE/.test(plan), 'by the index: ' + plan);
  await ctx.dispose(); srv.close(); console.log('ok: Date made is the whole archive in the order made; Older and Newer walk by the day made; Date in is what came in last');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
