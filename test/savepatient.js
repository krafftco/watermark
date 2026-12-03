// The save sheet in a phone's browser is patient (3 Dec): "one moment" from a busy house is waited out and asked
// again; a failure leaves a button that asks again; a shut door says so. The numbers' round paces itself.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const http = require('http'); const fs = require('fs'); const path = require('path');
const { chromium, devices } = require('playwright');
(async () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'save.js'));
  const hits = {}; let mend = false;
  const srv = http.createServer((req, res) => {
    const u = req.url.split('?')[0]; hits[u] = (hits[u] || 0) + 1;
    if (u === '/') { res.setHeader('content-type', 'text/html'); return res.end('<!doctype html><title>Frame · Watermark</title><a id="busy" href="/d/busy" download="frame.jpg">Download</a> <a id="down" href="/d/down" download="frame.jpg">Download</a> <a id="shut" href="/d/shut" download="frame.jpg">Download</a><script src="/save.js"></script>'); }
    if (u === '/save.js') { res.setHeader('content-type', 'text/javascript'); return res.end(js); }
    const jpg = () => { res.setHeader('content-type', 'image/jpeg'); res.setHeader('content-disposition', 'attachment; filename="frame.jpg"'); res.end(Buffer.from([255, 216, 255, 217])); };
    if (u === '/d/busy') { if (hits[u] <= 2) { res.statusCode = 503; res.setHeader('retry-after', '1'); return res.end('One moment'); } return jpg(); }
    if (u === '/d/down') { if (!mend) { res.statusCode = 500; return res.end('no'); } return jpg(); }
    if (u === '/d/shut') { res.statusCode = 403; return res.end('no'); }
    res.statusCode = 404; res.end();
  }).listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  await ctx.addInitScript(() => { window.__shared = []; navigator.canShare = () => true; navigator.share = d => { window.__shared.push(d.files[0].name + ':' + d.files[0].size); return Promise.resolve(); }; });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(base + '/');
  // A busy house: asked three times, then saved, with the quiet line between.
  await p.tap('#busy'); await p.waitForFunction(() => /busy/.test((document.querySelector('.sv') || {}).textContent || ''), null, { timeout: 5000 });
  await p.waitForFunction(() => window.__shared.length === 1, null, { timeout: 10000 }); assert.strictEqual(hits['/d/busy'], 3); assert.deepStrictEqual(await p.evaluate(() => window.__shared), ['frame.jpg:4']);
  // A failure: the button asks again on a tap, and the second asking saves.
  await p.tap('#down'); const btn = p.locator('.sv button').first(); await p.waitForFunction(() => [...document.querySelectorAll('.sv button')].some(b => /Try again/.test(b.textContent) && !b.disabled), null, { timeout: 8000 });
  assert(/did not send the file/.test(await p.locator('.sv').innerText())); mend = true;
  await p.getByRole('button', { name: 'Try again' }).tap(); await p.waitForFunction(() => window.__shared.length === 2, null, { timeout: 8000 });
  // A shut door says so, and offers nothing to press.
  await p.tap('#shut'); await p.waitForFunction(() => /not open to you here/.test((document.querySelector('.sv') || {}).textContent || ''), null, { timeout: 8000 }); assert.strictEqual(hits['/d/shut'], 1);
  assert.deepStrictEqual(errs, [], errs.join('; ')); await browser.close(); srv.close();

  // The numbers' round: its gap is twenty times what the last round took, and never under EVERY.
  const os = require('os'); const { createApp } = require('../src/app');
  const app = createApp({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'wm-pace-')), base: 'http://localhost', adminPassword: 'pw', secret: 'pace', noTimers: true, vaultNow: true });
  const N = app.locals.numbers; assert.strictEqual(N.gap(), N.EVERY, 'before any round: the plain interval');
  const was = process.env.ROLE; delete process.env.ROLE; N.makeAll(); if (was !== undefined) process.env.ROLE = was;
  const last = N.last(); assert(last && last.ms >= 0); assert.strictEqual(N.gap(), Math.max(N.EVERY, 20 * last.ms));
  console.log('ok: the save sheet waits out a busy house, asks again on a tap, says when a door is shut; the numbers pace themselves'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
