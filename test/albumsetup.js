// Setting up an album on a phone (10 Dec, Will: "sticky, and won't scroll unless you really swipe hard"): the photographs
// were a box that scrolled inside the page. On a phone the page is the one thing that scrolls and the button stays in reach.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'), os = require('os'), path = require('path'), sharp = require('sharp');
const { createApp } = require('../src/app'); const { chromium, devices } = require('playwright');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-su-')); const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'su', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {}); const ctx = await b.newContext({ ...devices['iPhone 13'] }); const p = await ctx.newPage();
  await p.goto(base + '/studio/login'); await p.fill('input[name=password]', 'pw'); await Promise.all([p.waitForNavigation(), p.press('input[name=password]', 'Enter')]);
  await p.request.post(base + '/studio/accounts', { form: { name: 'Mira Kell', email: 'mira@example.com' }, headers: { origin: base } }); const mk = db.prepare("SELECT * FROM makers WHERE email='mira@example.com'").get(); await p.goto(base + '/account?maker=' + mk.handle);
  for (let i = 0; i < 40; i++) { const f = path.join(dir, `a${i}.jpg`); await sharp({ create: { width: 600, height: 400, channels: 3, background: { r: 30 + i * 5, g: 110, b: 180 } } }).jpeg().toFile(f); const w = await app.locals.registerWork({ file: f, title: 'P' + i, originalName: `a${i}.jpg`, makerId: mk.id, kind: 'photograph' }); db.prepare("UPDATE works SET status='held' WHERE id=?").run(w.id); }
  await p.goto(base + '/account/deliveries/new'); await p.waitForTimeout(800);
  const st = await p.evaluate(() => { const k = document.querySelector('.dv-pick'), g = document.querySelector('.dvd-go'), cs = getComputedStyle(k); const inner = [...document.querySelectorAll('*')].filter(e => { const c = getComputedStyle(e); return /(auto|scroll)/.test(c.overflowY) && e.scrollHeight > e.clientHeight + 4 && e !== document.documentElement && e !== document.body; }).map(e => e.className || e.tagName); return { mh: cs.maxHeight, ov: cs.overflowY, cols: cs.gridTemplateColumns.split(' ').length, inner, go: getComputedStyle(g).position, docH: document.documentElement.scrollHeight, wide: document.documentElement.scrollWidth, vw: innerWidth }; });
  assert(st.mh === 'none' && st.ov === 'visible' && st.inner.length === 0, 'on a phone nothing scrolls inside the page: ' + JSON.stringify(st));
  assert(st.cols === 3 && st.wide <= st.vw, 'three across, no wider than the screen: ' + JSON.stringify(st)); assert(st.docH > 1500, 'the page itself is what scrolls');
  await p.evaluate(() => scrollTo(0, 900)); await p.waitForTimeout(300); const r = await p.evaluate(() => { const g = document.querySelector('.dvd-go').getBoundingClientRect(); return { y: scrollY, top: Math.round(g.top), bottom: Math.round(g.bottom), vh: innerHeight }; });
  assert(r.y === 900 && r.bottom <= r.vh + 1 && r.top > r.vh - 140, 'the page scrolled, and the button stayed at the foot: ' + JSON.stringify(r));
  await p.tap('.dv-pick .dv-w >> nth=4'); await p.tap('.dv-pick .dv-w >> nth=7'); assert.strictEqual(await p.locator('[data-dv-count2]').innerText(), '2 selected', 'the count is beside the button');
  // On a computer the box is as it was: a tall list does not push the button a mile down.
  const desk = await b.newContext({ viewport: { width: 1300, height: 900 } }); await desk.addCookies(await ctx.cookies()); const q = await desk.newPage(); await q.goto(base + '/account/deliveries/new');
  const dk = await q.evaluate(() => { const cs = getComputedStyle(document.querySelector('.dv-pick')); return { mh: cs.maxHeight, ov: cs.overflowY, go: getComputedStyle(document.querySelector('.dvd-go')).position }; }); assert(dk.mh === '420px' && dk.ov === 'auto' && dk.go !== 'sticky', 'a computer keeps the box: ' + JSON.stringify(dk));
  if (process.argv[2]) await p.screenshot({ path: process.argv[2] });
  await b.close(); srv.close(); console.log('album setup: holds'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
