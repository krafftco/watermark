// A maker's series (3 Dec): works put into a named series from the Library, set into chapters, looked through in
// Wander in the series' order, off-view works and all; the maker's alone; nothing moves in the archive.
process.env.NODE_ENV = 'test';
const assert = require('assert');
const fs = require('fs'); const path = require('path'); const os = require('os');
const sharp = require('sharp');
const { chromium } = require('playwright');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-series-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'series', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  db.prepare("INSERT INTO makers (handle, name, email, kind, joined_at, door) VALUES ('mk','Mira Kell','mk@example.com','maker',datetime('now'),'house')").run();
  db.prepare("INSERT INTO makers (handle, name, email, kind, joined_at, door) VALUES ('ot','Otto Tan','ot@example.com','maker',datetime('now'),'house')").run();
  const m = db.prepare("SELECT * FROM makers WHERE handle='mk'").get(), o = db.prepare("SELECT * FROM makers WHERE handle='ot'").get(); const slugs = [];
  for (let i = 0; i < 5; i++) {
    const f = path.join(dir, `i${i}.jpg`); await sharp({ create: { width: 1800, height: 1200, channels: 3, background: { r: 40 + i * 45, g: 110, b: 190 - i * 30 } } }).jpeg().toFile(f);
    const w = await app.locals.registerWork({ file: f, title: `Frame ${i}`, place: 'Kyoto', originalName: `i${i}.jpg`, makerId: i === 4 ? o.id : m.id });
    db.prepare('UPDATE works SET status=?, taken_at=? WHERE slug=?').run(i === 1 ? 'held' : 'hidden', `2026-03-0${5 - i}T10:00:00.000Z`, w.slug); slugs.push(w.slug);
  }
  const statusBefore = db.prepare('SELECT slug, status FROM works ORDER BY id').all();
  const mkJar = () => { const jar = {}; const go = (p, o2 = {}) => fetch(base + p, { redirect: 'manual', ...o2, headers: { origin: base, accept: 'text/html', cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(o2.body ? { 'content-type': 'application/x-www-form-urlencoded' } : {}), ...(o2.headers || {}) } }).then(r => { for (const c of (r.headers.getSetCookie ? r.headers.getSetCookie() : [])) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); } return r; }); go.jar = jar; return go; };
  const post = (go, p, body) => go(p, { method: 'POST', body: new URLSearchParams(body).toString() });
  const me = mkJar(); await post(me, '/studio/login', { password: 'pw' }); await me('/account?maker=mk');
  const stranger = mkJar();

  // A stranger has no series room.
  let r = await stranger('/account/series'); assert.strictEqual(r.status, 302); assert(/signin/.test(r.headers.get('location')));
  r = await post(stranger, '/account/series', { title: 'Mine' }); assert.strictEqual(r.status, 401);

  // The Library names Series among its places; the room opens empty.
  r = await me('/account/table'); let html = await r.text(); assert(/href="\/account\/series">Series<\/a>/.test(html), 'the Library leads to Series');
  r = await me('/account/series'); html = await r.text(); assert.strictEqual(r.status, 200); assert(/No series yet/.test(html));

  // A selection from the Library: the choice, then a new series begun with it. Another maker's work is left out.
  r = await post(me, '/account/series/pick', { slugs: slugs.join(',') }); html = await r.text(); assert.strictEqual(r.status, 200); assert(/4 photographs selected/.test(html), 'only the maker’s own are carried');
  r = await post(me, '/account/series/add', { slugs: slugs.join(','), to: 'new', title: 'Journey Out East' }); assert.strictEqual(r.status, 303);
  const loc = r.headers.get('location'); assert(/^\/account\/series\/journey-out-east\?ok=/.test(loc), loc);
  const s = db.prepare("SELECT * FROM maker_series WHERE slug='journey-out-east'").get(); assert(s && s.maker_id === m.id);
  assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM maker_series_works WHERE series_id=?').get(s.id).n, 4);
  // Added in order of the day made: Frame 3 was made first.
  const firstIn = db.prepare('SELECT w.slug FROM maker_series_works x JOIN works w ON w.id=x.work_id WHERE x.series_id=? ORDER BY x.pos LIMIT 1').get(s.id).slug; assert.strictEqual(firstIn, slugs[3]);
  r = await post(me, '/account/series/add', { slugs: slugs[0], to: String(s.id) }); assert(/already/.test(decodeURIComponent(r.headers.get('location'))), 'a work is in a series once');

  // Chapters: two, the second moved first; two photographs moved into one; a chapter taken away leaves its photographs.
  const act = '/account/series/journey-out-east';
  await post(me, act, { do: 'chapter-new', title: 'Tokyo' }); await post(me, act, { do: 'chapter-new', title: 'Kyoto' });
  const [tokyo, kyoto] = db.prepare('SELECT id, title FROM maker_series_chapters WHERE series_id=? ORDER BY pos').all(s.id); assert.strictEqual(kyoto.title, 'Kyoto');
  await post(me, act, { do: 'chapter-up', chapter: String(kyoto.id) });
  assert.deepStrictEqual(db.prepare('SELECT title FROM maker_series_chapters WHERE series_id=? ORDER BY pos').all(s.id).map(c => c.title), ['Kyoto', 'Tokyo']);
  const idOf = sl => db.prepare('SELECT id FROM works WHERE slug=?').get(sl).id;
  r = await me(act, { method: 'POST', body: `do=move&chapter=${tokyo.id}&w=${idOf(slugs[0])}&w=${idOf(slugs[1])}` }); assert(/2 photographs moved/.test(decodeURIComponent(r.headers.get('location'))));
  r = await me(act, { method: 'POST', body: `do=move&chapter=${kyoto.id}&w=${idOf(slugs[2])}` });
  await post(me, act, { do: 'chapter-save', chapter: String(kyoto.id), title: 'Kyoto', note: 'The temples before the crowds.' });
  r = await me(act); html = await r.text(); assert.strictEqual(r.status, 200);
  assert(html.indexOf('>Kyoto <span>') < html.indexOf('>Tokyo <span>') && html.indexOf('>Tokyo <span>') < html.indexOf('Not yet in a chapter'), 'chapters in their order, then the rest');
  assert(/The temples before the crowds\./.test(html) && /Look through it/.test(html) && /In the archive/.test(html) && /On view/.test(html));
  assert(/no-store/.test(r.headers.get('cache-control') || ''));

  // Wander over the series: its order (Kyoto's, then Tokyo's, then the rest), works in the archive too, for its maker alone.
  const want = [slugs[2], slugs[1], slugs[0], slugs[3]]; // within Tokyo, in the order they were in: the earlier made first
  assert.deepStrictEqual(app.locals.makerSeries.inOrder(s).chs.flatMap(c => c.works).concat(app.locals.makerSeries.inOrder(s).loose).map(w => w.slug), want);
  r = await me('/wander?in=' + encodeURIComponent('myseries:journey-out-east') + '&at=' + slugs[2]); html = await r.text(); assert.strictEqual(r.status, 200);
  assert(html.includes(`/img/${slugs[2]}/`) && html.includes(`/img/${slugs[0]}/`), 'the archive’s works are in the walk');
  assert(html.includes(`/account/works/${slugs[2]}`), 'the Watermark side of a work in my series is my own page for it');
  r = await stranger('/wander?in=' + encodeURIComponent('myseries:journey-out-east') + '&at=' + slugs[0]); html = await r.text(); assert(!html.includes(`/img/${slugs[0]}/`), 'a stranger is shown nothing of it');
  const other = mkJar(); await post(other, '/studio/login', { password: 'pw' }); // the Studio may look; another maker's own room has none of it
  r = await stranger('/account/series/journey-out-east'); assert.strictEqual(r.status, 302);

  // Taken out; a chapter taken away; the series taken apart. The archive is as it was throughout.
  r = await me(act, { method: 'POST', body: `do=remove&w=${idOf(slugs[3])}` }); assert(/1 photograph taken out/.test(decodeURIComponent(r.headers.get('location'))));
  await post(me, act, { do: 'chapter-drop', chapter: String(tokyo.id) });
  assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM maker_series_works WHERE series_id=? AND chapter_id IS NULL').get(s.id).n, 2, 'a chapter’s photographs stay in the series');
  await post(me, act, { do: 'byday' }); assert.strictEqual(db.prepare('SELECT w.slug FROM maker_series_works x JOIN works w ON w.id=x.work_id WHERE x.series_id=? ORDER BY x.pos LIMIT 1').get(s.id).slug, slugs[2]);
  r = await post(me, act, { do: 'drop' }); assert(db.prepare('SELECT 1 FROM maker_series WHERE id=?').get(s.id), 'not taken apart without the tick');

  // The page, seen: a browser ticks two photographs and moves them; the Library's menu offers the series.
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block', extraHTTPHeaders: { origin: base } });
  await ctx.addCookies(Object.entries(me.jar).map(([name, value]) => ({ name, value, url: base })));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(base + act); await p.locator('.msr-grid input').first().check(); await p.selectOption('.msr-acts select', { label: 'Kyoto' }); await p.click('.msr-acts button[value=move]'); await p.waitForURL(/ok=/);
  assert(/moved to “Kyoto”/.test(await p.locator('.dvd-ok').innerText()));
  if (process.env.SHOTS) { await p.screenshot({ path: path.join(process.env.SHOTS, 'series-desk.png'), fullPage: true }); await p.setViewportSize({ width: 390, height: 844 }); await p.screenshot({ path: path.join(process.env.SHOTS, 'series-phone.png'), fullPage: true }); await p.goto(base + '/account/series'); await p.screenshot({ path: path.join(process.env.SHOTS, 'series-list-phone.png'), fullPage: true }); await p.setViewportSize({ width: 1280, height: 900 }); }
  const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); assert(over <= 1, 'no sideways scroll: ' + over);
  await p.goto(base + '/account/table'); await p.locator('[data-slug]').first().click({ button: 'right' });
  await p.getByText(/to a series/).first().click(); await p.waitForURL(/\/account\/series\/pick/); assert(/Into a series/.test(await p.locator('h1').innerText()));
  assert.deepStrictEqual(errs, [], errs.join('; '));
  await browser.close();

  r = await post(me, act, { do: 'drop', sure: '1' }); assert(!db.prepare('SELECT 1 FROM maker_series WHERE id=?').get(s.id) && !db.prepare('SELECT 1 FROM maker_series_works WHERE series_id=?').get(s.id));
  assert.deepStrictEqual(db.prepare('SELECT slug, status FROM works ORDER BY id').all(), statusBefore, 'nothing in the archive moved or changed');
  srv.close(); console.log('ok: a maker’s series holds works in chapters, in an order; is looked through in Wander; and is the maker’s alone'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
