// Keep it (6 Dec): a guest's first download offers an account: an email, a code, and the album and what they download
// are theirs in one place. "Just download" is always there. In a real browser.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp'); const crypto = require('crypto');
const { chromium } = require('playwright'); const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-keepit-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'keepit', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  // The maker and an album of two.
  const st = await browser.newContext(); const sp = await st.newPage(); const post = (p, form) => sp.request.post(base + p, { form, headers: { origin: base }, maxRedirects: 0 }).catch(e => e);
  await post('/studio/login', { password: 'pw' }); await post('/studio/accounts', { name: 'Mira Kell', email: 'mira@example.com' }); const mk = db.prepare("SELECT * FROM makers WHERE email='mira@example.com'").get(); await sp.goto(base + '/account?maker=' + mk.handle);
  const slugs = []; for (let i = 0; i < 2; i++) { const f = path.join(dir, `a${i}.jpg`); await sharp({ create: { width: 900, height: 600, channels: 3, background: { r: 40 + i * 90, g: 110, b: 180 } } }).jpeg().toFile(f); const w = await app.locals.registerWork({ file: f, title: `Frame ${i}`, originalName: `a${i}.jpg`, makerId: mk.id }); db.prepare("UPDATE works SET status='held' WHERE slug=?").run(w.slug); slugs.push(w.slug); }
  const body = new URLSearchParams({ title: 'A portrait', client: 'Ansley', days: '0', size: 'large' }); slugs.forEach(s => body.append('works', s));
  await sp.request.post(base + '/account/deliveries', { data: body.toString(), headers: { origin: base, 'content-type': 'application/x-www-form-urlencoded' }, maxRedirects: 0 }).catch(() => {});
  const d = db.prepare("SELECT * FROM deliveries WHERE title='A portrait'").get(); assert(d, 'the album is made');

  // A guest on a phone presses Download: the file comes at once, and the sheet rises beside it.
  const g = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true }); const p = await g.newPage();
  await p.goto(`${base}/deliver/${d.token}`); const dlLink = p.locator(`a[href*="/${slugs[0]}/file"]`).first(); assert(await dlLink.count(), 'a download is offered');
  const [file] = await Promise.all([p.waitForEvent('download'), dlLink.evaluate(a => a.click())]); assert(/\.jpe?g$/i.test(file.suggestedFilename()), 'the download is never held: ' + file.suggestedFilename());
  await p.waitForSelector('.dvj[role="dialog"]'); assert.strictEqual(await p.locator('#dvj-h').textContent(), 'Keep it in your Watermark.'); assert(/Your download has started/.test(await p.locator('.dvj-p').textContent()) && await p.locator('.dvj-skip').isVisible(), 'the offer, and Not now');
  assert.strictEqual(await p.evaluate(() => document.activeElement && document.activeElement.name), 'email', 'the email field has the focus');
  if (process.env.SHOT) await p.screenshot({ path: path.join(process.env.SHOT, 'keepit-1.png') });

  // Her email, then the six digits: she is signed in, the album is hers, and what she just took is listed.
  await p.fill('.dvj-f input', 'ansley@example.com'); await p.click('.dvj-go'); await p.waitForFunction(() => document.querySelector('.dvj-f input') && document.querySelector('.dvj-f input').name === 'code');
  const row = db.prepare("SELECT * FROM signins WHERE email='ansley@example.com' ORDER BY id DESC LIMIT 1").get(); db.prepare('UPDATE signins SET code_hash=? WHERE id=?').run(crypto.createHash('sha256').update(`${row.salt}:246810`).digest('hex'), row.id);
  await p.fill('.dvj-f input', '000000'); await p.click('.dvj-go'); await p.waitForFunction(() => /Not that one/.test(document.querySelector('.dvj-say').textContent)); // a wrong code is said, and she can try again
  await p.fill('.dvj-f input', '246 810'); await p.click('.dvj-go'); await p.waitForFunction(() => document.getElementById('dvj-h').textContent === 'It is yours.');
  if (process.env.SHOT) await p.screenshot({ path: path.join(process.env.SHOT, 'keepit-2.png') });
  const b = db.prepare("SELECT * FROM buyers WHERE email='ansley@example.com'").get(); assert(b, 'her account exists');
  assert.strictEqual(db.prepare('SELECT COUNT(*) AS n FROM album_opens WHERE buyer_id=? AND delivery_id=?').get(b.id, d.id).n, 1, 'the album is on her account');
  await p.waitForFunction(() => true); for (let i = 0; i < 20 && !db.prepare('SELECT COUNT(*) AS n FROM album_saves WHERE buyer_id=?').get(b.id).n; i++) await p.waitForTimeout(100);
  assert.strictEqual(db.prepare('SELECT COUNT(*) AS n FROM album_saves WHERE buyer_id=?').get(b.id).n, 1, 'and the photograph she took just before is listed');
  await p.click('.dvj-go'); assert.strictEqual(await p.locator('.dvj').count(), 0, 'Done closes the sheet');
  // The next download asks nothing.
  const [file2] = await Promise.all([p.waitForEvent('download'), p.locator(`a[href*="/${slugs[1]}/file"]`).first().evaluate(a => a.click())]); assert(file2, 'signed in: the file'); await p.waitForTimeout(1000); assert.strictEqual(await p.locator('.dvj').count(), 0, 'and no sheet');
  await p.goto(base + '/yours/albums'); const t = await p.content();
  assert(t.includes('<b>A portrait</b>') && t.includes('<h2 class="gpl-h">Downloaded</h2>') && t.includes(`/img/${slugs[0]}/thumb`) && t.includes(`/img/${slugs[1]}/thumb`) && t.includes(`/deliver/${d.token}#p-${slugs[0]}`), 'Your albums: the album, and both downloads leading back to it');

  // Another guest says "Not now": nothing is made, and the house does not ask again.
  const g2 = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true }); const q = await g2.newPage(); const before = db.prepare('SELECT COUNT(*) AS n FROM buyers').get().n;
  await q.goto(`${base}/deliver/${d.token}`); const [file3] = await Promise.all([q.waitForEvent('download'), q.locator(`a[href*="/${slugs[0]}/file"]`).first().evaluate(a => a.click())]); assert(file3, 'the file comes first'); await q.waitForSelector('.dvj'); await q.click('.dvj-skip'); assert.strictEqual(await q.locator('.dvj').count(), 0);
  const [file4] = await Promise.all([q.waitForEvent('download'), q.locator(`a[href*="/${slugs[1]}/file"]`).first().evaluate(a => a.click())]); await q.waitForTimeout(1000); assert(file4 && !(await q.locator('.dvj').count()), 'and is not asked again');
  assert.strictEqual(db.prepare('SELECT COUNT(*) AS n FROM buyers').get().n, before, 'no account was made'); assert.strictEqual(db.prepare('SELECT COUNT(*) AS n FROM album_saves').get().n, 2, 'nothing listed for a stranger');
  // A stranger cannot have a photograph listed for anyone.
  const sv = await q.request.post(`${base}/deliver/${d.token}/${slugs[0]}/saved`, { headers: { origin: base } }); assert(sv.ok(), 'the door answers'); assert.strictEqual(db.prepare('SELECT COUNT(*) AS n FROM album_saves').get().n, 2, 'and lists nothing for someone not signed in');
  // Escape closes the sheet.
  const g3 = await browser.newContext({ viewport: { width: 1200, height: 800 }, acceptDownloads: true }); const z = await g3.newPage(); await z.goto(`${base}/deliver/${d.token}`); await z.locator(`a[href*="/${slugs[0]}/file"]`).first().evaluate(a => a.click()); await z.waitForSelector('.dvj'); await z.keyboard.press('Escape'); assert.strictEqual(await z.locator('.dvj').count(), 0, 'Escape closes it');
  await browser.close(); srv.close(); console.log('keep it: holds'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
