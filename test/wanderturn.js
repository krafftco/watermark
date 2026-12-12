// (12 Dec, Will: "when we turn the screen… make sure it doesn't go to the next work") Turning a phone in Wander keeps
// the picture a person was on. The window changes shape before the script hears of it, and the pictures move under
// the reader; the script holds the one it was on by the window's shape, not by the order events arrive in.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'), os = require('os'), path = require('path'); const sharp = require('sharp');
const { chromium } = require('playwright'); const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-trn-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'trn', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  const slugs = [];
  for (let i = 0; i < 7; i++) { const f = path.join(dir, `a${i}.jpg`); await sharp({ create: { width: 1800, height: 1200, channels: 3, background: { r: 40 + i * 30, g: 110, b: 150 } } }).jpeg().toFile(f); const w = await app.locals.registerWork({ file: f, title: 'Turn ' + i, originalName: `a${i}.jpg` }); db.prepare("UPDATE works SET status='held' WHERE slug=?").run(w.slug); slugs.push(w.slug); }
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const cx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); const p = await cx.newPage();
  await p.goto(`${base}/wander?at=${slugs[0]}`, { waitUntil: 'load' }); await p.waitForSelector('.st-i'); await p.waitForFunction(() => document.querySelectorAll('.st-i').length >= 4); await p.waitForTimeout(400);
  const at = () => p.evaluate(() => { const sc = document.querySelector('.st-scroll'); let best = null, d = 1e9; document.querySelectorAll('.st-i').forEach(e => { const x = Math.abs(e.offsetTop - sc.scrollTop); if (x < d) { d = x; best = e; } }); return { slug: best.getAttribute('data-slug'), off: Math.round(d) }; });
  await p.evaluate(() => { const sc = document.querySelector('.st-scroll'); sc.scrollTop = document.querySelectorAll('.st-i')[2].offsetTop; }); await p.waitForTimeout(700);
  const was = await at(); assert.strictEqual(was.off, 0, 'standing on a picture'); assert.notStrictEqual(was.slug, slugs[0]);
  const turn = async (w, h, say) => { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(1100); const now = await at(); assert.strictEqual(now.slug, was.slug, say + ': still the picture it was on'); assert(now.off <= 1, say + ': and squarely on it, off by ' + now.off); };
  await turn(844, 390, 'turned on its side'); await turn(390, 844, 'turned back'); await turn(844, 390, 'and again'); await turn(390, 844, 'and back');
  // The window changes shape and the pictures are seen to move before any event says so: the script does not take the
  // neighbour for a picture the person walked to.
  const moved = await p.evaluate(async () => { const sc = document.querySelector('.st-scroll'); const els = [...document.querySelectorAll('.st-i')]; const i = els.findIndex(e => Math.abs(e.offsetTop - sc.scrollTop) < 2);
    const stop = e => e.stopImmediatePropagation(); ['resize', 'orientationchange'].forEach(t => addEventListener(t, stop, true)); return i; });
  await p.setViewportSize({ width: 844, height: 390 }); await p.evaluate(i => { const sc = document.querySelector('.st-scroll'); sc.style.scrollSnapType = 'none'; sc.scrollTop = document.querySelectorAll('.st-i')[i + 1].offsetTop; sc.style.scrollSnapType = ''; }, moved); await p.waitForTimeout(1300);
  const late = await at(); assert.strictEqual(late.slug, was.slug, 'the shape changed and the next picture slid under the reader with no event heard: back on the one it was on');
  await b.close(); srv.close(); console.log('turning the screen keeps the picture: ok'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
