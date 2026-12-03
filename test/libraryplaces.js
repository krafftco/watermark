// The Library's three places (#272; Will, 29 Nov: "like a museum, what you display publicly, what you hold back"). In a
// real browser: the Library names Just in, The archive and On view; Just in lists each send as a row with its name, its
// count, its day and its frames; a row opens the Library on exactly those works, in the order they came in, with the way
// back; On view opens on what is public; another maker's batch number shows nothing of theirs.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { chromium } = require('playwright');
const { createApp } = require('../src/app');
let dir;
(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-libplaces-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'libplaces', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  const mk = n => { db.prepare("INSERT INTO makers (handle, name, email, kind, joined_at, door) VALUES (?,?,?,'maker',datetime('now'),'house')").run(n, n === 'mk' ? 'Mira Kell' : 'Otto Reh', n + '@example.com'); return db.prepare('SELECT * FROM makers WHERE handle=?').get(n); };
  const m = mk('mk'), o = mk('ot');
  let k = 0; const work = async (maker, title, status) => { const f = path.join(dir, `i${++k}.jpg`); await sharp({ create: { width: 1200, height: 800, channels: 3, background: { r: (k * 37) % 255, g: 120, b: (k * 61) % 255 } } }).jpeg().toFile(f); const w = await app.locals.registerWork({ file: f, title, place: 'Paris', originalName: `i${k}.jpg`, makerId: maker.id }); db.prepare('UPDATE works SET status=? WHERE slug=?').run(status, w.slug); return w.slug; };
  const batch = (maker, label, slugs, extra = 0) => { const id = db.prepare("INSERT INTO imports (by, purpose, maker_id, label, manifest, n, finished_at) VALUES (?,?,?,?,?,?,datetime('now'))").run('m:' + maker.id, 'work', maker.id, label, '[]', slugs.length + extra).lastInsertRowid; slugs.forEach((s, i) => db.prepare("INSERT INTO arrivals (key, name, size, parts, status, outcome, slug, purpose, maker_id, import_id, by) VALUES (?,?,?,?,?,?,?,?,?,?,?)").run('k' + id + i, s + '.jpg', 1000 + i, 1, 'done', 'work', s, 'work', maker.id, id, 'm:' + maker.id)); return Number(id); };
  const old = [await work(m, 'Old one', 'held'), await work(m, 'Old two', 'hidden')];
  const pro = [await work(m, 'Prologue one', 'hidden'), await work(m, 'Prologue two', 'hidden'), await work(m, 'Prologue three', 'held')];
  const b1 = batch(m, 'First upload', old), b2 = batch(m, 'JOE_PROLOGUE', pro, 1);
  // The same frame sent twice (a new master) is one photograph in its batch, not two.
  db.prepare("INSERT INTO arrivals (key, name, size, parts, status, outcome, slug, purpose, maker_id, import_id, by) VALUES ('again','x.jpg',5,1,'done','master',?,'work',?,?,?)").run(pro[0], m.id, b2, 'm:' + m.id);
  const theirs = batch(o, 'Not yours', [await work(o, 'Theirs', 'hidden')]);
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block', extraHTTPHeaders: { origin: base } });
  const p = await ctx.newPage();
  await ctx.request.post(base + '/studio/login', { form: { password: 'pw' } });
  await p.goto(base + '/account?maker=mk', { waitUntil: 'load' });
  const order = () => p.evaluate(() => [...document.querySelectorAll('.lib-grid .lib-t')].map(t => t.getAttribute('data-slug')));
  const here = () => p.evaluate(() => { const a = document.querySelector('.lib-pl a[aria-current="page"]'); return a ? a.textContent.trim() : null; });
  // The archive is the Library as it was, with the three places named above it.
  await p.goto(base + '/account/table', { waitUntil: 'load' }); await p.waitForSelector('.lib-t');
  assert.deepStrictEqual(await p.evaluate(() => [...document.querySelectorAll('.lib-pl a')].map(a => a.textContent.trim())), ['Just in', 'The archive', 'On view', 'Series']);
  assert.strictEqual(await here(), 'The archive'); assert.strictEqual((await order()).length, 5, 'the archive holds everything');
  // Just in: the sends, newest first.
  await p.click('.lib-pl a[href="/account/table?at=in"]'); await p.waitForSelector('.lib-b');
  assert.strictEqual(await here(), 'Just in');
  const rows = await p.evaluate(() => [...document.querySelectorAll('.lib-b')].map(li => ({ name: li.querySelector('b').textContent, said: li.querySelector('.lib-b-t span').textContent, n: li.querySelectorAll('.lib-b-s img').length, href: li.querySelector('.lib-b-a').getAttribute('href') })));
  assert.deepStrictEqual(rows.map(r => r.name), ['JOE_PROLOGUE', 'First upload'], 'each send by its name, the newest first; no one else’s');
  assert.strictEqual(rows[0].said, '3 photographs of 4 sent', `the count says what is held and what was sent (${rows[0].said})`);
  assert.strictEqual(rows[1].said, '2 photographs'); assert.strictEqual(rows[0].n, 3, 'its frames');
  await p.waitForFunction(() => [...document.querySelectorAll('.lib-b-s img')].every(i => i.complete && i.naturalWidth > 0), null, { timeout: 20000 }); // the frames are drawn
  // A row opens the Library on exactly those works, in the order they came in.
  await p.click(`.lib-b-a[href="/account/table?batch=${b2}"]`); await p.waitForSelector('.lib-t');
  assert.deepStrictEqual(await order(), [pro[2], pro[1], pro[0]], 'only that send, what came in last first');
  assert.strictEqual(await here(), 'Just in'); assert.ok(/JOE_PROLOGUE/.test(await p.textContent('.lib-b-here')), 'the batch says its name');
  await p.click('[data-lib-pub] [data-p="public"]'); assert.deepStrictEqual(await order(), [pro[2]], 'a filter works inside the batch');
  await p.click('.lib-b-here a[href="/account/table?at=in"]'); await p.waitForSelector('.lib-b'); assert.strictEqual(await here(), 'Just in', 'and the way back');
  // On view opens on what is public.
  await p.click('.lib-pl a[href="/account/table?at=view"]'); await p.waitForSelector('.lib-t');
  assert.strictEqual(await here(), 'On view'); assert.deepStrictEqual((await order()).sort(), [old[0], pro[2]].sort(), 'On view shows what is public');
  assert.strictEqual(await p.getAttribute('[data-lib-pub] [data-p="public"]', 'aria-pressed'), 'true');
  // Another maker's batch number: the archive as it is, nothing of theirs.
  await p.goto(base + `/account/table?batch=${theirs}`, { waitUntil: 'load' }); await p.waitForSelector('[data-lib-grid]', { state: 'attached' }); await p.waitForTimeout(400);
  assert.ok(!(await p.content()).includes('Not yours'), 'no one else’s send is named');
  assert.strictEqual((await order()).length, 5, 'a number that is not yours is no batch: the archive as it is, nothing of theirs'); assert.ok((await order()).every(s => old.concat(pro).includes(s)));
  // On a phone the three places and a row fit, and each can be pressed.
  await p.setViewportSize({ width: 390, height: 844 }); await p.goto(base + '/account/table?at=in', { waitUntil: 'load' }); await p.waitForSelector('.lib-b');
  const fit = await p.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, tabs: [...document.querySelectorAll('.lib-pl a')].map(a => { const r = a.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }) }));
  assert.ok(fit.over <= 0, `no sideways scroll on a phone (${fit.over})`); assert.ok(fit.tabs.every(([w, h]) => w >= 24 && h >= 24), `the places can be pressed (${JSON.stringify(fit.tabs)})`);
  await browser.close(); srv.close();
  console.log('ok: the Library has its three places; a send is a row, and opens on exactly its works');
})().catch(e => { console.error(e); process.exitCode = 1; })
  .finally(() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* */ } setTimeout(() => process.exit(), 50); });
