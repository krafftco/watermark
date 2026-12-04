// Fit this screen (4 Dec): the installed app's reach below a short window is found by the person holding the phone,
// kept on the device, and applied only at the window it was found at. With nothing kept, nothing is moved.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { chromium, devices } = require('playwright');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-fit-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'fit', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  db.prepare("INSERT INTO makers (handle, name, email, kind, joined_at, door) VALUES ('mk','Mira Kell','mk@example.com','maker',datetime('now'),'house')").run();
  const mk = db.prepare("SELECT * FROM makers WHERE handle='mk'").get();
  for (let i = 0; i < 3; i++) { const f = path.join(dir, `i${i}.jpg`); await sharp({ create: { width: 1600, height: 1000, channels: 3, background: { r: 40 + i * 30, g: 110, b: 190 - i * 25 } } }).jpeg().toFile(f); const w = await app.locals.registerWork({ file: f, title: `Frame ${i}`, place: 'Paris', originalName: `i${i}.jpg`, makerId: mk.id }); db.prepare("UPDATE works SET status='held', stars=5, curated=1 WHERE slug=?").run(w.slug); }
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const dev = devices['iPhone 13']; const H = dev.viewport.height, W = dev.viewport.width;
  // In a browser's tab: the page says so and sets only the window's own bar (no control lies out of reach).
  { const c0 = await browser.newContext({ ...dev, serviceWorkers: 'block' }); const p0 = await c0.newPage(); await p0.goto(base + '/screen', { waitUntil: 'load' }); await p0.waitForSelector('.scf-bar'); assert.strictEqual(await p0.locator('.scf-bar').count(), 1, 'a tab gets bar A alone'); assert(/browser’s tab/.test(await p0.locator('#scf-now').innerText())); await c0.close(); }
  const INSTALLED = () => { try { Object.defineProperty(navigator, 'standalone', { get: () => true }); } catch (e) { /* */ } const mm = window.matchMedia.bind(window); window.matchMedia = q => /display-mode:\s*standalone/.test(q) ? { matches: true, media: q, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} } : mm(q); };
  const ctx = await browser.newContext({ ...dev, serviceWorkers: 'block' }); await ctx.addInitScript(INSTALLED); const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const feet = () => p.evaluate(() => { const b = q => { const e = document.querySelector(q); return e ? Math.round(e.getBoundingClientRect().bottom) : null; }; return { foot: document.documentElement.classList.contains('foot'), v: getComputedStyle(document.documentElement).getPropertyValue('--foot').trim(), room: b('main.st'), tb: b('.tb'), screen: b('.st-i') }; });

  // Nothing kept: nothing moved.
  await p.goto(base + '/wander', { waitUntil: 'load' }); await p.waitForTimeout(400); let r = await feet();
  assert.ok(!r.foot && r.room === H && r.tb === H, `plain: Wander and the bar end at the window's foot (${JSON.stringify(r)})`);

  // The page: reachable by Find's word, bars at the depths the device's numbers give, A at the window's foot.
  const html = await (await fetch(base + '/screen')).text(); assert(/Fit this screen/.test(html) && /no-store/.test((await fetch(base + '/screen')).headers.get('cache-control')));
  assert(require('../src/views').DOORS.some(([, l]) => l.some(d => d[0] === '/screen')), 'the page is a door, so Find and Every room lead to it');
  await p.goto(base + '/screen', { waitUntil: 'load' }); await p.waitForSelector('.scf-bar');
  const bars = await p.evaluate(() => [...document.querySelectorAll('.scf-bar')].map(b => ({ gap: +b.dataset.gap, bottom: Math.round(b.getBoundingClientRect().bottom), t: b.textContent })));
  assert.strictEqual(bars[0].gap, 0); assert.strictEqual(bars[0].bottom, H, 'A is the window’s foot'); assert(bars.length >= 2, 'the device’s numbers give at least one depth: ' + JSON.stringify(bars));
  for (const b of bars) assert.strictEqual(b.bottom, H + b.gap, 'each bar ends at its depth');
  assert(/window inner/.test(await p.locator('#scf-t').innerText()) && /100lvh/.test(await p.locator('#scf-t').innerText()), 'the numbers are printed');
  const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); assert(over <= 1, 'no sideways scroll');

  // A tap keeps the depth on the device and says so; Wander and the bar then reach it, and each screen is as tall.
  const pick = bars[1].gap; await p.evaluate(g => document.querySelector(`.scf-bar[data-gap="${g}"]`).click(), pick);
  const kept = await p.evaluate(() => JSON.parse(localStorage.getItem('wm-foot'))); assert(kept && kept.gap === pick && kept.w === W && kept.h === H, JSON.stringify(kept));
  assert(new RegExp(`reaches ${pick} points`).test(await p.locator('#scf-now').innerText()));
  await p.goto(base + '/wander', { waitUntil: 'load' }); await p.waitForTimeout(400); r = await feet();
  assert.ok(r.foot && r.v === pick + 'px' && r.room === H + pick && r.tb === H + pick && r.screen === H + pick, `fitted: ${JSON.stringify(r)} for ${H}+${pick}`);

  // The window changes (a fold, a turn): the fit is for another window, and nothing is moved.
  await p.setViewportSize({ width: W + 300, height: H - 100 }); await p.waitForTimeout(300); r = await feet();
  assert.ok(!r.foot && r.room === H - 100, `another window: plain (${JSON.stringify(r)})`);
  await p.setViewportSize({ width: W, height: H }); await p.waitForTimeout(300); r = await feet(); assert.ok(r.foot && r.room === H + pick, 'back at its window: fitted again');

  // Undo, from the top of the page where a finger always reaches.
  await p.goto(base + '/screen', { waitUntil: 'load' }); await p.waitForSelector('.scf-bar'); await p.click('#scf-undo');
  assert.strictEqual(await p.evaluate(() => localStorage.getItem('wm-foot')), null); assert(/Nothing is moved/.test(await p.locator('#scf-now').innerText()));
  await p.goto(base + '/wander', { waitUntil: 'load' }); await p.waitForTimeout(300); r = await feet(); assert.ok(!r.foot && r.room === H && r.tb === H, 'undone: plain');
  if (process.env.SHOTS) { await p.goto(base + '/screen'); await p.waitForSelector('.scf-bar'); await p.screenshot({ path: path.join(process.env.SHOTS, 'screenfit.png') }); }
  assert.deepStrictEqual(errs, [], errs.join('; '));
  await browser.close(); srv.close(); console.log('ok: the fit is found by a tap, kept on the device, applied at its own window only, and undone from the top'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
