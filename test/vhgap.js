// The installed app on an iPhone that is told its window is shorter than the screen (Will, 28 Nov, the iPhone Duo: the bar
// and Wander stopped short of the foot, the page showing through below). Installed on iOS only, the head measures the gap
// (screen against window) and the full-screen rooms and the bar reach down over it; in a browser, or with no gap, nothing moves.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { chromium, devices } = require('playwright');
const { createApp } = require('../src/app');
let dir;
(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-vhgap-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'vhgap', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  db.prepare("INSERT INTO makers (handle, name, email, kind, joined_at, door) VALUES ('mk','Mira Kell','mk@example.com','maker',datetime('now'),'house')").run();
  const mk = db.prepare("SELECT * FROM makers WHERE handle='mk'").get(); let slug = '';
  for (let i = 0; i < 4; i++) {
    const f = path.join(dir, `i${i}.jpg`);
    await sharp({ create: { width: 1600, height: 1000, channels: 3, background: { r: 40 + i * 30, g: 110, b: 190 - i * 25 } } }).jpeg().toFile(f);
    const w = await app.locals.registerWork({ file: f, title: `Frame ${i}`, place: 'Paris', originalName: `i${i}.jpg`, makerId: mk.id });
    db.prepare("UPDATE works SET status='held', stars=5, curated=1 WHERE slug=?").run(w.slug); slug = slug || w.slug;
  }
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const dev = devices['iPhone 13']; const H = dev.viewport.height, S = dev.screen.height; // 664 and 844: a gap of 180
  const INSTALLED = () => { try { Object.defineProperty(navigator, 'standalone', { get: () => true }); } catch (e) { /* */ } const mm = window.matchMedia.bind(window); window.matchMedia = q => /display-mode:\s*standalone/.test(q) ? { matches: true, media: q, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} } : mm(q); };
  const look = async (init, url) => { const ctx = await browser.newContext({ ...dev, serviceWorkers: 'block' }); if (init) await ctx.addInitScript(init); const p = await ctx.newPage(); await p.goto(base + url, { waitUntil: 'load' }); await p.waitForTimeout(500);
    const r = await p.evaluate(() => { const b = q => { const e = document.querySelector(q); return e ? Math.round(e.getBoundingClientRect().bottom) : null; }; return { gap: document.documentElement.classList.contains('vh-gap'), v: getComputedStyle(document.documentElement).getPropertyValue('--vh-gap').trim(), room: b('main.st') || b('.ez'), tb: b('.tb') }; }); await ctx.close(); return r; };
  let r = await look(INSTALLED, '/wander');
  assert.ok(r.gap && r.v === `${S - H}px`, `installed, the gap is measured (${JSON.stringify(r)})`);
  assert.strictEqual(r.room, S, `Wander reaches the screen's foot (${r.room} of ${S})`);
  assert.strictEqual(r.tb, S, `the bar sits on the screen's foot (${r.tb} of ${S})`);
  r = await look(INSTALLED, `/easel/${slug}`); assert.strictEqual(r.room, S, `Study reaches the screen's foot (${r.room})`);
  r = await look(null, '/wander'); assert.ok(!r.gap && r.room === H && r.tb === H, `in a browser nothing moves (${JSON.stringify(r)})`);
  // The pictures are as tall as the room.
  { const ctx = await browser.newContext({ ...dev, serviceWorkers: 'block' }); await ctx.addInitScript(INSTALLED); const p = await ctx.newPage(); await p.goto(base + '/wander', { waitUntil: 'load' }); await p.waitForTimeout(400); const h = await p.evaluate(() => Math.round(document.querySelector('.st-i').getBoundingClientRect().height)); assert.strictEqual(h, S, `each picture's screen is the room's height (${h})`); await ctx.close(); }
  { const t = await (await fetch(base + '/static/screen.html')).text(); assert.ok(t.includes('This screen') && t.includes('100lvh'), 'the screen page answers'); }
  await browser.close(); srv.close();
  console.log('ok: installed on an iPhone told a short window, Wander, Study and the bar reach the foot of the screen');
})().catch(e => { console.error(e); process.exitCode = 1; })
  .finally(() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* */ } setTimeout(() => process.exit(), 50); });
