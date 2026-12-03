// The walk through one send (#272; Will, 1 Dec: "lets do it"). In a real browser: a send in the Library offers "Go through
// it"; the send is first seen whole, one photograph after another in the order it was made, with no choice on the screen;
// then each photograph is chosen (on view, the archive, later); it ends on a wall of what went on view. Putting on view
// here is the same act as anywhere: the maker's word is asked once. Another maker's send is not walked.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { chromium } = require('playwright');
const { createApp } = require('../src/app');
let dir;
(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-batchwalk-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'batchwalk', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  const mk = n => { db.prepare("INSERT INTO makers (handle, name, email, kind, joined_at, door) VALUES (?,?,?,'maker',datetime('now'),'house')").run(n, n === 'mk' ? 'Mira Kell' : 'Otto Reh', n + '@example.com'); return db.prepare('SELECT * FROM makers WHERE handle=?').get(n); };
  const m = mk('mk'), o = mk('ot');
  let k = 0; const work = async (maker, title, taken) => { const f = path.join(dir, `i${++k}.jpg`); await sharp({ create: { width: 1200, height: 800, channels: 3, background: { r: (k * 47) % 255, g: 110, b: (k * 71) % 255 } } }).jpeg().toFile(f); const w = await app.locals.registerWork({ file: f, title, place: 'Philadelphia', originalName: `i${k}.jpg`, makerId: maker.id }); db.prepare("UPDATE works SET status='hidden', taken_at=? WHERE slug=?").run(taken, w.slug); return w.slug; };
  const batch = (maker, label, slugs) => { const id = db.prepare("INSERT INTO imports (by, purpose, maker_id, label, manifest, n, finished_at) VALUES (?,?,?,?,?,?,datetime('now'))").run('m:' + maker.id, 'work', maker.id, label, '[]', slugs.length).lastInsertRowid; slugs.forEach((s, i) => db.prepare("INSERT INTO arrivals (key, name, size, parts, status, outcome, slug, purpose, maker_id, import_id, by) VALUES (?,?,?,?,?,?,?,?,?,?,?)").run('k' + id + i, s + '.jpg', 1000 + i, 1, 'done', 'work', s, 'work', maker.id, id, 'm:' + maker.id)); return Number(id); };
  // Sent out of order; made in this order: noon, morning, evening.
  const noon = await work(m, 'Noon', '2025-12-19 12:00:00'), morning = await work(m, 'Morning', '2025-12-19 08:00:00'), evening = await work(m, 'Evening', '2025-12-19 19:00:00');
  const other = await work(m, 'Not in the send', '2025-12-20 10:00:00');
  const b = batch(m, 'JOE_PHILLY', [noon, morning, evening]); const theirs = batch(o, 'Not yours', [await work(o, 'Theirs', '2025-12-19 09:00:00')]);
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block', extraHTTPHeaders: { origin: base } });
  const p = await ctx.newPage();
  await ctx.request.post(base + '/studio/login', { form: { password: 'pw' } });
  await p.goto(base + '/account?maker=mk', { waitUntil: 'load' });
  await p.goto(base + `/account/table?batch=${b}`, { waitUntil: 'load' }); await p.waitForSelector('.lib-t');
  await p.click('.lib-b-go'); await p.waitForSelector('[data-cll-see]:not([hidden])');
  // Seen whole first: its name, a count, the first made; nothing to choose.
  const seen = () => p.evaluate(() => ({ n: document.querySelector('[data-cll-see-n]').textContent, alt: (document.querySelector('[data-cll-see-s] img') || {}).alt, acts: !document.querySelector('[data-cll-acts]').hidden, name: document.querySelector('.cll-see-l b').textContent }));
  await p.waitForFunction(() => { const i = document.querySelector('[data-cll-see-s] img'); return i && i.complete && i.naturalWidth > 0; });
  let s = await seen(); assert.deepStrictEqual(s, { n: '1 of 3', alt: 'Morning', acts: false, name: 'JOE_PHILLY' }, 'the send opens on the first photograph made, with nothing to choose');
  await p.keyboard.press('ArrowLeft'); // a key that would decide in the walk decides nothing here
  assert.strictEqual(db.prepare("SELECT COUNT(*) n FROM works WHERE maker_id=? AND cull_at IS NOT NULL").get(m.id).n, 0, 'no key decides anything while it is being seen');
  await p.keyboard.press('ArrowRight'); s = await seen(); assert.ok(s.n === '2 of 3' && s.alt === 'Noon', `the next, in the order made (${JSON.stringify(s)})`);
  await p.waitForFunction(() => document.querySelector('[data-cll-see-n]').textContent === '3 of 3', null, { timeout: 8000 }); // and it moves on by itself
  await p.click('[data-cll-see-go]'); await p.waitForSelector('.cll-card');
  // Then chosen, one at a time, in the same order; the other work of this maker is not in it.
  const st = () => p.evaluate(() => window.__WM_CULL.state());
  assert.deepStrictEqual({ n: (await st()).n, slug: (await st()).slug }, { n: 3, slug: morning });
  assert.strictEqual(await p.textContent('[data-cll-do="hide"] span'), 'The archive'); assert.ok(await p.isHidden('.cll-decks'), 'the sets of the whole cull are not offered inside a send');
  await p.keyboard.press('ArrowRight'); await p.waitForSelector('[data-cll-attest]:not([hidden])'); // the maker's word, asked once
  await p.check('[data-cll-attest-cb]'); await p.click('[data-cll-attest-go]');
  await p.waitForFunction(s2 => window.__WM_CULL.state().slug === s2, noon); await p.keyboard.press('ArrowLeft');
  await p.waitForFunction(s2 => window.__WM_CULL.state().slug === s2, evening); await p.keyboard.press('ArrowUp');
  await p.waitForSelector('[data-cll-end]:not([hidden])');
  assert.strictEqual(await p.textContent('[data-cll-end-h]'), 'That is the send.'); assert.strictEqual(await p.textContent('[data-cll-end-l]'), '1 on view, 1 in the archive, 1 left for later.');
  await p.waitForSelector('[data-cll-wall]:not([hidden]) img'); assert.deepStrictEqual(await p.evaluate(() => [...document.querySelectorAll('[data-cll-wall] img')].map(i => i.alt)), ['Morning'], 'it ends on a wall of what went on view');
  const row = sl => db.prepare('SELECT status, cull_at FROM works WHERE slug=?').get(sl);
  assert.ok(row(morning).status === 'held' && row(noon).status === 'hidden' && row(noon).cull_at && row(evening).status === 'hidden' && !row(evening).cull_at && !row(other).cull_at, 'the house holds each answer; later is no answer; the work outside the send was not touched');
  assert.ok(db.prepare("SELECT 1 FROM ledger WHERE type='work.published' AND subject=?").get(morning), 'putting on view is said on the register');
  assert.ok(await p.isVisible('[data-cll-end-b] a[href="/account/table?at=in"]') && await p.isHidden('.cll-end-a:not([data-cll-end-b])'), 'the way back to Just in');
  // Coming back, only what has no answer is left; and it does not play again unless asked.
  await p.goto(base + `/account/cull?batch=${b}`, { waitUntil: 'load' }); await p.waitForSelector('.cll-card');
  assert.deepStrictEqual({ n: (await st()).n, slug: (await st()).slug }, { n: 1, slug: evening }); assert.ok(await p.isHidden('[data-cll-see]'));
  // Another maker's send is not a send here: the cull as it always was.
  await p.goto(base + `/account/cull?batch=${theirs}&see=1`, { waitUntil: 'load' }); await p.waitForSelector('.cll-card');
  assert.ok(!(await p.content()).includes('Not yours') && await p.isVisible('.cll-decks'), 'another maker’s send is not walked');
  // On a phone the play-through fits and its one button can be pressed.
  await p.setViewportSize({ width: 390, height: 844 }); await p.goto(base + `/account/cull?batch=${b}&see=1`, { waitUntil: 'load' }); await p.waitForSelector('[data-cll-see]:not([hidden])');
  const fit = await p.evaluate(() => { const r = document.querySelector('[data-cll-see-go]').getBoundingClientRect(); return { over: document.documentElement.scrollWidth - innerWidth, w: Math.round(r.width), h: Math.round(r.height), in: r.bottom <= innerHeight }; });
  assert.ok(fit.over <= 0 && fit.w >= 44 && fit.h >= 40 && fit.in, `on a phone it fits and can be pressed (${JSON.stringify(fit)})`);
  await browser.close(); srv.close();
  console.log('ok: a send is seen whole, then chosen one at a time, and ends on a wall');
})().catch(e => { console.error(e); process.exitCode = 1; })
  .finally(() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* */ } setTimeout(() => process.exit(), 50); });
