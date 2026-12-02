// The house's own menu on a right click (Will, 2 Dec: "what can be done with right click on desktop? We want super users
// to be able to do what is necessary with the computer"), and an album's name changed where it is read. In a real
// browser at desk width, as a maker: a right click on a photograph in the Library opens the menu for it; the keys work
// (arrows, a letter, Escape gives the focus back); an item does what the room's own key does; with several selected it
// speaks for all of them; Shift + right click leaves the browser's menu alone; a send in Just in and a photograph in an
// album have their menus; the album's name is renamed from under its title, and its note is kept.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { chromium } = require('playwright');
const { createApp } = require('../src/app');
let dir;
(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-rclick-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'rclick', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  db.prepare("INSERT INTO makers (handle, name, email, kind, joined_at, door) VALUES ('mk','Mira Kell','mk@example.com','maker',datetime('now'),'house')").run();
  const m = db.prepare("SELECT * FROM makers WHERE handle='mk'").get();
  const slugs = []; for (let k = 1; k <= 3; k++) { const f = path.join(dir, `i${k}.jpg`); await sharp({ create: { width: 1200, height: 800, channels: 3, background: { r: k * 70, g: 110, b: 200 - k * 50 } } }).jpeg().toFile(f); const w = await app.locals.registerWork({ file: f, title: `Frame ${k}`, place: 'Paris', originalName: `i${k}.jpg`, makerId: m.id }); db.prepare("UPDATE works SET status='hidden', taken_at=? WHERE slug=?").run(`2026-0${k}-01 10:00:00`, w.slug); slugs.push(w.slug); }
  const imp = Number(db.prepare("INSERT INTO imports (by, purpose, maker_id, label, manifest, n, finished_at) VALUES (?,?,?,?,?,?,datetime('now'))").run('m:' + m.id, 'work', m.id, 'JOE_TEST', '[]', 3).lastInsertRowid);
  slugs.forEach((s, i) => db.prepare("INSERT INTO arrivals (key, name, size, parts, status, outcome, slug, purpose, maker_id, import_id, by) VALUES (?,?,?,?,?,?,?,?,?,?,?)").run('k' + i, s + '.jpg', 1000 + i, 1, 'done', 'work', s, 'work', m.id, imp, 'm:' + m.id));
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block', extraHTTPHeaders: { origin: base } });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await ctx.request.post(base + '/studio/login', { form: { password: 'pw' } });
  await p.goto(base + '/account?maker=mk', { waitUntil: 'load' });
  await p.goto(base + '/account/table', { waitUntil: 'load' }); await p.waitForSelector('.lib-t');
  const items = () => p.evaluate(() => [...document.querySelectorAll('.cmn [role="menuitem"]')].map(b => b.querySelector('span').textContent));
  const row = s => db.prepare('SELECT status, stars, flag FROM works WHERE slug=?').get(s);
  // A right click on a photograph: the menu, for that photograph, with the focus in it.
  await p.click(`.lib-t[data-slug="${slugs[0]}"] .lib-im`, { button: 'right' }); await p.waitForSelector('.cmn');
  let its = await items(); assert.ok(its.includes('Look at it large') && its.includes('Open its record') && its.includes('Put it on view') && its.includes('Pick') && its.includes('★★★★★') && its.includes('Select nothing'), `the menu says what can be done (${its.join(' | ')})`);
  assert.ok(!its.includes('See it as a visitor does'), 'a private photograph is not offered a visitor’s view');
  assert.strictEqual(await p.evaluate(() => document.activeElement.textContent.replace(/E$/, '')), 'Look at it large', 'the focus is on the first item');
  assert.ok(await p.evaluate(s => document.querySelector(`.lib-t[data-slug="${s}"]`).classList.contains('is-sel'), slugs[0]), 'the photograph under the pointer is the one selected');
  const box = await p.evaluate(() => { const r = document.querySelector('.cmn').getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }); assert.ok(box, 'the menu is whole on the screen');
  // Keys: a letter jumps, Enter does it; the room's own keys rest while the menu is open.
  await p.keyboard.press('x'); assert.strictEqual(row(slugs[0]).flag, null, 'a room key does nothing while the menu is open');
  await p.keyboard.press('p'); await p.keyboard.press('p'); assert.ok(/^Pick/.test(await p.evaluate(() => document.activeElement.textContent)), 'a letter steps through the items that begin with it'); await p.keyboard.press('Enter'); await p.waitForFunction(() => !document.querySelector('.cmn'));
  await p.waitForTimeout(300); assert.strictEqual(row(slugs[0]).flag, 'pick', 'Pick from the menu is the room’s P');
  // Escape closes it and gives the focus back.
  await p.click(`.lib-t[data-slug="${slugs[1]}"] .lib-im`, { button: 'right' }); await p.waitForSelector('.cmn'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Escape');
  assert.ok(!(await p.$('.cmn')), 'Escape closes it'); assert.strictEqual(await p.evaluate(() => document.activeElement.getAttribute('data-slug')), slugs[1], 'and the focus is back on the photograph');
  // Several selected: the menu speaks for all of them, and stars go to each.
  await p.keyboard.press('Escape'); await p.click(`.lib-t[data-slug="${slugs[0]}"] [data-lib-tk]`, { force: true }); await p.click(`.lib-t[data-slug="${slugs[2]}"] [data-lib-tk]`, { force: true });
  assert.strictEqual(await p.evaluate(() => document.querySelectorAll('.lib-t.is-sel').length), 2, 'two are selected');
  await p.click(`.lib-t[data-slug="${slugs[2]}"] .lib-im`, { button: 'right' }); await p.waitForSelector('.cmn'); its = await items();
  assert.ok(its.includes('Put these 2 on view') && !its.includes('Open its record'), `two selected, the menu is for both (${its.join(' | ')})`);
  await p.click('.cmn [role="menuitem"]:has-text("★★★★")'); await p.waitForTimeout(400);
  assert.ok(row(slugs[0]).stars >= 4 && row(slugs[2]).stars >= 4 && !row(slugs[1]).stars, 'the stars went to both and not the third');
  // A click elsewhere closes it; Shift + right click leaves the browser's own menu.
  await p.click(`.lib-t[data-slug="${slugs[1]}"] .lib-im`, { button: 'right' }); await p.waitForSelector('.cmn'); await p.mouse.click(5, 400); assert.ok(!(await p.$('.cmn')), 'a click elsewhere closes it');
  await p.click(`.lib-t[data-slug="${slugs[1]}"] .lib-im`, { button: 'right', modifiers: ['Shift'] }); await p.waitForTimeout(150); assert.ok(!(await p.$('.cmn')), 'Shift + right click is the browser’s');
  // A send in Just in.
  await p.goto(base + '/account/table?at=in', { waitUntil: 'load' }); await p.waitForSelector('.lib-b'); await p.click('.lib-b .lib-b-t b', { button: 'right' }); await p.waitForSelector('.cmn');
  assert.deepStrictEqual(await items(), ['Open this send', 'Go through it', 'The receipt']); await p.click('.cmn [role="menuitem"]:has-text("Go through it")'); await p.waitForURL(u => /\/account\/cull\?batch=/.test(String(u)));
  // An album: renamed from under its title (the note kept), and a photograph's menu makes it the cover.
  db.prepare("INSERT OR IGNORE INTO uses (maker_id,key,name,description,term_months,kind,sort,price_cents) VALUES (?,'delivery','Delivered','Delivered by the maker to their own client.',NULL,'delivery',9,NULL)").run(m.id);
  const body = new URLSearchParams({ title: 'First name', client: 'Sarah', door: 'link', days: '30', size: 'original', note: 'Thank you for the day.' }); slugs.slice(0, 2).forEach(s => body.append('works', s));
  const made = await ctx.request.post(base + '/account/deliveries', { headers: { 'content-type': 'application/x-www-form-urlencoded' }, data: body.toString(), maxRedirects: 0 }); assert.strictEqual(made.status(), 302, 'the album is made: ' + made.status());
  const d = db.prepare('SELECT * FROM deliveries WHERE maker_id=? ORDER BY id DESC LIMIT 1').get(m.id);
  await p.goto(base + `/account/deliveries/${d.id}`, { waitUntil: 'load' }); await p.click('.dvd-rn summary'); await p.fill('.dvd-rn input[name="title"]', 'The Robinson baptism'); await p.click('.dvd-rn button'); await p.waitForLoadState('load');
  const after = db.prepare('SELECT title, note FROM deliveries WHERE id=?').get(d.id); assert.deepStrictEqual(after, { title: 'The Robinson baptism', note: 'Thank you for the day.' }, 'the name is changed and the note kept');
  assert.strictEqual((await p.textContent('.dvd-ah h1')).trim(), 'The Robinson baptism');
  const second = await p.evaluate(() => [...document.querySelectorAll('.dvd-w')].length); assert.strictEqual(second, 2);
  await p.click('.dvd-w:not(.dvd-cov) img', { button: 'right' }); await p.waitForSelector('.cmn'); its = await items(); assert.deepStrictEqual(its, ['Open its record', 'Make it the cover', 'Take it out of the album']);
  const target = await p.evaluate(() => JSON.parse(document.querySelector('.dvd-w:not(.dvd-cov)').getAttribute('data-cm')).find(i => i.post && /cover$/.test(i.post.url)).post.body.slug);
  await p.click('.cmn [role="menuitem"]:has-text("Make it the cover")'); await p.waitForLoadState('load'); await p.waitForSelector('.dvd-cov');
  assert.strictEqual(db.prepare('SELECT cover_slug FROM deliveries WHERE id=?').get(d.id).cover_slug, target, 'the cover is the one asked for');
  assert.deepStrictEqual(errs, [], 'no script error: ' + errs.join('; '));
  await browser.close(); srv.close();
  console.log('ok: a right click opens the house’s menu in the Library, Just in and an album; an album is renamed under its title');
})().catch(e => { console.error(e); process.exitCode = 1; })
  .finally(() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* */ } setTimeout(() => process.exit(), 50); });
