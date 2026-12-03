// Wander's right side reads to its end (Will, 2 Dec: "when I open the right tab in Wander I can't scroll down"). The
// side is the scroller; a block inside it had been made a scroller that kept the scroll to itself, and newer browsers
// then passed nothing on. In a real browser, at a desk (the wheel) and at a phone's size (a finger): About opens, is
// taller than the window, and scrolls.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { chromium, devices } = require('playwright'); const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-side-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'side', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  for (let i = 0; i < 6; i++) { const f = path.join(dir, `a${i}.jpg`); await sharp({ create: { width: 4000, height: 2700, channels: 3, background: { r: 40 + i * 30, g: 120, b: 150 } } }).jpeg().toFile(f); const w = await app.locals.registerWork({ file: f, title: `Frame ${i}`, place: 'Paris', caption: 'A long caption. '.repeat(40), originalName: `a${i}.jpg` }); db.prepare("UPDATE works SET status='held', curated=1, stars=5 WHERE slug=?").run(w.slug); }
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  for (const [name, opts] of [['desk', { viewport: { width: 1280, height: 700 } }], ['phone', { ...devices['iPhone 13'] }]]) {
    const ctx = await browser.newContext({ ...opts, serviceWorkers: 'block' }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(base + '/wander', { waitUntil: 'load' }); await p.waitForSelector('.st-tog'); await p.waitForTimeout(400);
    await p.evaluate(() => { const k = document.querySelector('[data-st-doors="keys"]'); if (k) k.click(); }); await p.waitForTimeout(900);
    const st = await p.evaluate(() => { const el = document.querySelector('.st-side-r'), r = el.getBoundingClientRect(); return { on: el.classList.contains('on'), sh: el.scrollHeight, ch: el.clientHeight, x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; });
    assert.ok(st.on, `${name}: About is open`); assert.ok(st.sh > st.ch + 100, `${name}: it is longer than the window (${st.sh} in ${st.ch})`);
    if (name === 'desk') { await p.mouse.move(st.x, st.y); await p.mouse.wheel(0, 400); await p.waitForTimeout(400); }
    else { const c = await ctx.newCDPSession(p); let Y = st.y + 150; await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: st.x, y: Y }] }); for (let i = 0; i < 15; i++) { Y -= 20; await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: st.x, y: Y }] }); await p.waitForTimeout(16); } await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.waitForTimeout(600); }
    const after = await p.evaluate(() => { const el = document.querySelector('.st-side-r'); return { top: el.scrollTop, on: el.classList.contains('on') }; });
    assert.ok(after.top > 100, `${name}: it scrolls (${after.top})`); assert.ok(after.on, `${name}: and stays open`); assert.deepStrictEqual(errs, [], `${name}: no script errors`);
    await ctx.close();
  }
  await browser.close(); srv.close(); console.log('ok: Wander\'s right side scrolls to its end, by the wheel and by a finger'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
