// An album scrolls without waiting (6 Dec, Will: "the album page gets stuck… with scrolling it isn't responsive until
// you scroll a lot and then it catches up"). In the installed app on a phone, nothing on the window or the document
// listens to touches or the wheel in a way that can hold a scroll; and the root is not restyled while it scrolls.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { chromium, devices } = require('playwright'); const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-ascr-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'ascr', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const st = await browser.newContext(); const sp = await st.newPage(); const post = (p, form) => sp.request.post(base + p, { form, headers: { origin: base }, maxRedirects: 0 }).catch(e => e);
  await post('/studio/login', { password: 'pw' }); await post('/studio/accounts', { name: 'Mira Kell', email: 'mira@example.com' }); const mk = db.prepare("SELECT * FROM makers WHERE email='mira@example.com'").get(); await sp.goto(base + '/account?maker=' + mk.handle);
  const slugs = []; for (let i = 0; i < 24; i++) { const f = path.join(dir, `a${i}.jpg`); await sharp({ create: { width: 900, height: 600, channels: 3, background: { r: 20 + i * 8, g: 110, b: 180 } } }).jpeg().toFile(f); const w = await app.locals.registerWork({ file: f, title: `Frame ${i}`, originalName: `a${i}.jpg`, makerId: mk.id }); db.prepare("UPDATE works SET status='held' WHERE slug=?").run(w.slug); slugs.push(w.slug); }
  const body = new URLSearchParams({ title: 'Night', client: 'A', days: '0', size: 'large' }); slugs.forEach(s => body.append('works', s));
  await sp.request.post(base + '/account/deliveries', { data: body.toString(), headers: { origin: base, 'content-type': 'application/x-www-form-urlencoded' }, maxRedirects: 0 }).catch(() => {});
  const d = db.prepare("SELECT * FROM deliveries WHERE title='Night'").get();

  const g = await browser.newContext({ ...devices['iPhone 13'] }); await g.addInitScript(() => { window.__WM_APP = true; }); const p = await g.newPage(); const cdp = await g.newCDPSession(p);
  await p.goto(`${base}/deliver/${d.token}`, { waitUntil: 'load' }); await p.waitForTimeout(600);
  assert(await p.evaluate(() => document.documentElement.classList.contains('wm-app')), 'the installed app, as the page sees it');
  // Every touch and wheel listener on the window and the document is passive.
  for (const expr of ['window', 'document']) {
    const { result } = await cdp.send('Runtime.evaluate', { expression: expr }); const { listeners } = await cdp.send('DOMDebugger.getEventListeners', { objectId: result.objectId });
    const holding = listeners.filter(l => /^(touchstart|touchmove|wheel|mousewheel)$/.test(l.type) && !l.passive).map(l => `${l.type} ${l.scriptId}:${l.lineNumber}`);
    assert.deepStrictEqual(holding, [], `nothing on the ${expr} can hold a scroll: ${holding.join(', ')}`);
  }
  // Scrolling the album does not restyle the root (there are no marks on an album to hide).
  await p.evaluate(() => { window.__flips = 0; new MutationObserver(m => { window.__flips += m.length; }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] }); });
  for (let i = 0; i < 6; i++) { await p.mouse.wheel(0, 600); await p.waitForTimeout(120); }
  await p.waitForTimeout(900); assert(await p.evaluate(() => scrollY) > 1000, 'it scrolled'); assert.strictEqual(await p.evaluate(() => window.__flips), 0, 'the root is left alone while the album scrolls');
  await browser.close(); srv.close(); console.log('album scroll: holds'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
