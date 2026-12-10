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
  // In a browser's tab: the page says there is nothing to fit, and sets no strip (no control lies out of reach).
  { const c0 = await browser.newContext({ ...dev, serviceWorkers: 'block' }); const p0 = await c0.newPage(); await p0.goto(base + '/screen', { waitUntil: 'load' }); await p0.waitForFunction(() => /browser’s tab/.test(document.getElementById('scf-now').textContent)); assert.strictEqual(await p0.locator('.scf-strip').count(), 0); await c0.close(); }
  // The Duo as it reported itself on 4 Dec: installed, the window the whole screen, the frame for fixed things shorter by the status bar.
  const SHORT = 82;
  const DUO = short => { try { Object.defineProperty(navigator, 'standalone', { get: () => true }); } catch (e) { /* */ } const mm = window.matchMedia.bind(window); window.matchMedia = q => /display-mode:\s*standalone/.test(q) ? { matches: true, media: q, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} } : mm(q); const d = Object.getOwnPropertyDescriptor(Element.prototype, 'clientHeight'); Object.defineProperty(Element.prototype, 'clientHeight', { get() { const v = d.get.call(this); return this === document.documentElement ? v - short : v; } }); };
  const ctx = await browser.newContext({ ...dev, serviceWorkers: 'block' }); await ctx.addInitScript(DUO, SHORT); const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const feet = () => p.evaluate(() => { const q = s => document.querySelector(s); const b = s => { const e = q(s); return e ? Math.round(e.getBoundingClientRect().bottom) : null; }; const pos = s => { const e = q(s); return e ? getComputedStyle(e).position : null; }; return { foot: document.documentElement.classList.contains('foot'), room: b('main.st'), tb: b('.tb'), screen: b('.st-i'), roomPos: pos('main.st'), tbPos: pos('.tb'), scroll: (scrollTo(0, 200), Math.round(scrollY)) }; });

  // Nothing kept: nothing changed. The room and the bar are fixed, as they have been.
  await p.goto(base + '/wander', { waitUntil: 'load' }); await p.waitForTimeout(400); let r = await feet();
  assert.ok(!r.foot && r.roomPos === 'fixed' && r.tbPos === 'fixed' && r.room === H && r.tb === H, `plain: ${JSON.stringify(r)}`);

  // The page: a door (Find's word, Every room); one gold strip laid in the document over the band; the numbers printed.
  const res = await fetch(base + '/screen'); assert(/Fit this screen/.test(await res.text()) && /no-store/.test(res.headers.get('cache-control')));
  assert(require('../src/views').DOORS.some(([, l]) => l.some(d => d[0] === '/screen')), 'the page is a door');
  await p.goto(base + '/screen', { waitUntil: 'load' }); await p.waitForSelector('.scf-strip');
  const strip = await p.evaluate(() => { const e = document.querySelector('.scf-strip'), b = e.getBoundingClientRect(); return { n: document.querySelectorAll('.scf-strip').length, pos: getComputedStyle(e).position, top: Math.round(b.top + scrollY), h: Math.round(b.height), w: Math.round(b.width), gap: +e.dataset.gap }; });
  assert.deepStrictEqual(strip, { n: 1, pos: 'absolute', top: H - SHORT, h: SHORT, w: W, gap: SHORT }, 'the strip covers the band, in the document: ' + JSON.stringify(strip));
  const tbl = await p.locator('#scf-t').innerText(); assert(/window inner/.test(tbl) && /document client/.test(tbl) && /window past its frame\s+82/.test(tbl), 'the numbers are printed');
  assert(/Not fitted yet/.test(await p.locator('#scf-now').innerText()));

  // A tap keeps the fit on the device; Wander's room and the bar are then laid in the document, the window's height tall, and the page does not scroll.
  await p.tap('.scf-strip'); const kept = await p.evaluate(() => JSON.parse(localStorage.getItem('wm-foot'))); assert(kept && kept.gap === SHORT && kept.w === W && kept.h === H, JSON.stringify(kept));
  assert(/Fitted on this device/.test(await p.locator('#scf-now').innerText()));
  await p.goto(base + '/wander', { waitUntil: 'load' }); await p.waitForTimeout(400); r = await feet();
  assert.ok(r.foot && r.roomPos === 'absolute' && r.tbPos === 'absolute' && r.room === H && r.tb === H && r.screen === H && r.scroll === 0, `fitted: ${JSON.stringify(r)}`);
  // The bar still answers a finger, and Wander still turns.
  assert.strictEqual(await p.evaluate(() => Math.round(document.querySelector('.st-scroll').getBoundingClientRect().height)), H, 'Wander’s own scroller is the window’s height');
  assert(await p.evaluate(() => { const t = document.querySelector('.tb'), b = t.getBoundingClientRect(); const e = document.elementFromPoint(b.left + b.width * .3, b.top + b.height / 2); return !!(e && e.closest('.tb')); }), 'the bar is on top, where a finger lands');
  await p.tap('.tb a[href="/look"]'); await p.waitForURL(/\/look/);

  // The window changes (a fold, a turn): the fit is for another window, and all is as it was.
  await p.goto(base + '/wander', { waitUntil: 'load' }); await p.setViewportSize({ width: W + 300, height: H - 100 }); await p.waitForTimeout(300); r = await feet();
  assert.ok(!r.foot && r.roomPos === 'fixed', `another window: plain (${JSON.stringify(r)})`);
  await p.setViewportSize({ width: W, height: H }); await p.waitForTimeout(300); r = await feet(); assert.ok(r.foot && r.roomPos === 'absolute', 'back at its window: fitted again');

  // Undo, from the top of the page.
  await p.goto(base + '/screen', { waitUntil: 'load' }); await p.waitForSelector('.scf-strip'); await p.tap('#scf-undo');
  assert.strictEqual(await p.evaluate(() => localStorage.getItem('wm-foot')), null);
  await p.goto(base + '/wander', { waitUntil: 'load' }); await p.waitForTimeout(300); r = await feet(); assert.ok(!r.foot && r.roomPos === 'fixed' && r.tbPos === 'fixed', 'undone: plain');
  if (process.env.SHOTS) { await p.goto(base + '/screen'); await p.waitForSelector('.scf-strip'); await p.screenshot({ path: path.join(process.env.SHOTS, 'screenfit.png') }); }
  assert.deepStrictEqual(errs, [], errs.join('; '));
  await browser.close(); srv.close(); console.log('ok: the fit is found by a tap, kept on the device, applied at its own window only, and undone from the top'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
