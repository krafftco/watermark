// The Library's order (Will, 29 Nov: seventy-three photographs made a year ago, sent from Lightroom, "went to the bottom,
// because it was older work"). In a real browser: the Library opens by the day made, as it always has; "Just in" puts
// what came into the vault last, first; the choice is kept on that device; "Date made" puts it back.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { chromium } = require('playwright');
const { createApp } = require('../src/app');
let dir;
(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-libsort-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'libsort', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  db.prepare("INSERT INTO makers (handle, name, email, kind, joined_at, door) VALUES ('mk','Mira Kell','mk@example.com','maker',datetime('now'),'house')").run();
  const mk = db.prepare("SELECT * FROM makers WHERE handle='mk'").get();
  // Three works, taken in this order: made last year (in first), made last month, made two years ago (in last).
  const made = ['2025-12-06 09:00:00', '2026-10-30 12:00:00', '2024-06-01 08:00:00']; const slugs = [];
  for (let i = 0; i < 3; i++) {
    const f = path.join(dir, `i${i}.jpg`);
    await sharp({ create: { width: 1200, height: 800, channels: 3, background: { r: 60 + i * 60, g: 120, b: 180 - i * 50 } } }).jpeg().toFile(f);
    const w = await app.locals.registerWork({ file: f, title: `Frame ${i}`, place: 'Paris', originalName: `i${i}.jpg`, makerId: mk.id });
    db.prepare("UPDATE works SET status='hidden', taken_at=? WHERE slug=?").run(made[i], w.slug); slugs.push(w.slug);
  }
  const byMade = [slugs[1], slugs[0], slugs[2]], byIn = [slugs[2], slugs[1], slugs[0]];
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block', extraHTTPHeaders: { origin: base } });
  const p = await ctx.newPage();
  await ctx.request.post(base + '/studio/login', { form: { password: 'pw' } });
  await p.goto(base + '/account?maker=mk', { waitUntil: 'load' });
  await p.goto(base + '/account/table', { waitUntil: 'load' }); await p.waitForSelector('.lib-t');
  const order = () => p.evaluate(() => [...document.querySelectorAll('.lib-grid .lib-t')].map(t => t.getAttribute('data-slug')));
  const pressed = () => p.evaluate(() => [...document.querySelectorAll('[data-lib-sort] button')].map(b => b.textContent.trim() + ':' + b.getAttribute('aria-pressed')).join(' '));
  assert.deepStrictEqual(await order(), byMade, 'the Library opens by the day made, newest first');
  assert.strictEqual(await pressed(), 'Date made:true Date in:false');
  await p.click('[data-lib-sort] [data-o="in"]');
  assert.deepStrictEqual(await order(), byIn, 'Just in: what came into the vault last is first');
  assert.strictEqual(await pressed(), 'Date made:false Date in:true');
  await p.reload({ waitUntil: 'load' }); await p.waitForSelector('.lib-t');
  assert.deepStrictEqual(await order(), byIn, 'the choice is kept on this device'); assert.strictEqual(await pressed(), 'Date made:false Date in:true');
  // A filter keeps the order.
  await p.click('[data-lib-pub] [data-p="private"]'); assert.deepStrictEqual(await order(), byIn, 'a filter keeps the order');
  await p.click('[data-lib-sort] [data-o="made"]'); assert.deepStrictEqual(await order(), byMade, 'Date made puts it back');
  // Each of the two is a target a finger can press.
  const sz = await p.evaluate(() => [...document.querySelectorAll('[data-lib-sort] button')].map(b => { const r = b.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }));
  assert.ok(sz.every(([w, h]) => w >= 24 && h >= 24), `pressable (${JSON.stringify(sz)})`);
  await browser.close(); srv.close();
  console.log('ok: the Library can be put in the order things came in, and remembers it');
})().catch(e => { console.error(e); process.exitCode = 1; })
  .finally(() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* */ } setTimeout(() => process.exit(), 50); });
