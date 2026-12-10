// An album's files go to Photos on a phone and to Downloads on a computer (Will, 9 Dec).
//   1. On a phone, Download in the album people are sent (/a/…) goes to the share sheet, as /deliver/… always did.
//   2. Download all says what it does, and hands the photographs over in groups of ten, a tap to a group; never the .zip.
//   3. A sheet closed without saving keeps the same group waiting; nothing is skipped.
//   4. Favorites are only the hearted. The full files are still the .zip. The .zip stays one press away.
//   5. On a Mac nothing is taken over: the links are plain downloads, to Downloads.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const http = require('http'); const fs = require('fs'); const path = require('path');
const { chromium, devices } = require('playwright');
(async () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'save.js')); const hits = {}; const N = 23;
  const fig = i => `<figure class="dv-w" data-dv-slug="w${i}"${i === 2 || i === 5 ? ' data-hearted' : ''}><figcaption><span class="dvx"><a class="dvx-b" id="d${i}" href="/a/SH/w${i}/file" download><span>Download</span></a></span></figcaption></figure>`;
  const srv = http.createServer((req, res) => {
    const u = req.url.split('?')[0]; hits[req.url] = (hits[req.url] || 0) + 1;
    if (u === '/a/SH') { res.setHeader('content-type', 'text/html'); return res.end(`<!doctype html><title>Friday · Watermark</title><div class="dvt-sheet"><a id="all" href="/a/SH/all.zip"><b>Download all (${N})</b><i>2,400 pixels</i></a><a id="fav" href="/a/SH/all.zip?fav=1"><b>Download your favorites</b><i>Only the ones with a heart</i></a><a id="full" href="/a/SH/all.zip?full=1"><b>The full files</b><i>for printing</i></a></div>${Array.from({ length: N }, (_, i) => fig(i + 1)).join('')}<script src="/save.js"></script>`); }
    if (u === '/save.js') { res.setHeader('content-type', 'text/javascript'); return res.end(js); }
    const m = u.match(/^\/a\/SH\/(w\d+)\/file$/); if (m) { res.setHeader('content-type', 'image/jpeg'); res.setHeader('content-disposition', `attachment; filename="${m[1]}.jpg"`); return res.end(Buffer.from([255, 216, 255, 217])); }
    if (u === '/a/SH/all.zip') { res.setHeader('content-type', 'application/zip'); res.setHeader('content-disposition', 'attachment; filename="Friday.zip"'); return res.end(Buffer.from('PK')); }
    res.statusCode = 404; res.end();
  }).listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const zips = () => Object.keys(hits).filter(k => /all\.zip/.test(k));
  // ---- a phone ----
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  await ctx.addInitScript(() => { window.__shared = []; window.__refuse = 0; navigator.canShare = () => true; navigator.share = d => { if (window.__refuse) { window.__refuse--; const e = new Error('closed'); e.name = 'AbortError'; return Promise.reject(e); } window.__shared.push(d.files.map(f => f.name)); return Promise.resolve(); }; });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); await p.goto(base + '/a/SH');
  const shared = () => p.evaluate(() => window.__shared); const ready = re => p.waitForFunction(s => [...document.querySelectorAll('.sv button')].some(b => new RegExp(s).test(b.textContent) && !b.disabled), re, { timeout: 8000 });
  // 1
  await p.tap('#d3'); await p.waitForFunction(() => window.__shared.length === 1, null, { timeout: 8000 }); assert.deepStrictEqual(await shared(), [['w3.jpg']], 'one photograph of a shared album goes to the share sheet');
  await p.evaluate(() => { window.__shared = []; });
  // 2
  assert.strictEqual(await p.locator('#all b').innerText(), `Save all (${N}) to Photos`); assert.strictEqual(await p.locator('#fav b').innerText(), 'Save your favorites to Photos'); assert.strictEqual(await p.locator('#full b').innerText(), 'The full files');
  await p.tap('#all'); await ready('Save 1–10 to Photos'); assert(/photographs 1 to 10 of 23/.test(await p.locator('.sv').innerText()));
  assert.deepStrictEqual(await shared(), [], 'nothing is handed over before the tap');
  await p.getByRole('button', { name: 'Save 1–10 to Photos' }).tap(); await ready('Save 11–20 to Photos');
  // 3
  await p.evaluate(() => { window.__refuse = 1; }); await p.getByRole('button', { name: 'Save 11–20 to Photos' }).tap(); await p.waitForTimeout(300); await ready('Save 11–20 to Photos');
  assert.strictEqual((await shared()).length, 1, 'a closed sheet saves nothing and skips nothing');
  await p.getByRole('button', { name: 'Save 11–20 to Photos' }).tap(); await ready('Save 21–23 to Photos');
  await p.getByRole('button', { name: 'Save 21–23 to Photos' }).tap(); await ready('Done');
  const got = await shared(); assert.deepStrictEqual(got.map(g => g.length), [10, 10, 3]); assert.deepStrictEqual(got.flat(), Array.from({ length: N }, (_, i) => `w${i + 1}.jpg`), 'every photograph once, in the album’s order');
  assert(/All 23 have been handed to Photos/.test(await p.locator('.sv').innerText())); assert.deepStrictEqual(zips(), [], 'the .zip was never asked for');
  await p.getByRole('button', { name: 'Done' }).tap(); assert(await p.locator('.sv').isHidden());
  // 4
  await p.evaluate(() => { window.__shared = []; }); await p.tap('#fav'); await ready('Save to Photos'); assert(/All 2 are ready/.test(await p.locator('.sv').innerText()));
  await p.locator('.sv [data-sv-b]').tap(); await ready('Done'); assert.deepStrictEqual(await shared(), [['w2.jpg', 'w5.jpg']], 'favorites are only the hearted');
  await p.getByRole('button', { name: 'Done' }).tap();
  await p.tap('#all'); await ready('Save 1–10 to Photos'); 
  assert(/all\.zip$/.test(await p.locator('.sv [data-sv-zip]').getAttribute('href')));
  await p.getByRole('button', { name: 'Not now' }).tap();
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 8000 }), p.tap('#full')]); assert.strictEqual(dl.suggestedFilename(), 'Friday.zip', 'the full files are the .zip');
  assert.deepStrictEqual(errs, [], 'no script error on the phone: ' + errs.join('; ')); await ctx.close();
  // ---- a Mac ----
  const mac = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true }); const q = await mac.newPage(); await q.goto(base + '/a/SH');
  assert.strictEqual(await q.locator('#all b').innerText(), `Download all (${N})`, 'on a computer the words are as they were');
  const [one] = await Promise.all([q.waitForEvent('download', { timeout: 8000 }), q.click('#d4')]); assert.strictEqual(one.suggestedFilename(), 'w4.jpg', 'a photograph downloads');
  const [zip] = await Promise.all([q.waitForEvent('download', { timeout: 8000 }), q.click('#all')]); assert.strictEqual(zip.suggestedFilename(), 'Friday.zip', 'the album downloads as one file');
  assert.strictEqual(await q.locator('.sv').count(), 0, 'no sheet on a computer');
  await browser.close(); srv.close(); console.log('save album: ok'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
