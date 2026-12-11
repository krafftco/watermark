// A first visitor's walk (7 Dec, #357): things that did not work as pressed.
//   The switch at the bottom left reads Wander | License (Watermark, where nothing is licensed): the half you are on does
//   nothing; the other opens the License sheet, and the record from there.
// (The work page's part of the walk is held in test/workorder.js.)
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { chromium } = require('playwright'); const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-first-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'first', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  let ck = ''; await fetch(base + '/studio/login', { method: 'POST', redirect: 'manual', headers: { origin: base, 'content-type': 'application/x-www-form-urlencoded' }, body: 'password=pw' }).then(r => { ck = r.headers.getSetCookie().map(c => c.split(';')[0]).join('; '); });
  await fetch(base + '/studio/accounts', { method: 'POST', redirect: 'manual', headers: { origin: base, cookie: ck, 'content-type': 'application/x-www-form-urlencoded' }, body: 'name=Mira+Kell&email=mira%40example.com' });
  const mk = db.prepare("SELECT * FROM makers WHERE email='mira@example.com'").get(); assert(mk);
  for (let i = 0; i < 4; i++) { const f = path.join(dir, `a${i}.jpg`); await sharp({ create: { width: 1500, height: 1000, channels: 3, background: { r: 60 + i * 40, g: 110, b: 150 } } }).jpeg().toFile(f); const w = await app.locals.registerWork({ file: f, title: 'Low Water ' + i, originalName: `a${i}.jpg`, makerId: mk.id }); db.prepare("UPDATE works SET status='held' WHERE slug=?").run(w.slug); }
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {}); const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  // the switch: Wander (where you are) does nothing; Watermark opens the record
  await p.goto(base + '/wander', { waitUntil: 'load' }); await p.waitForSelector('.st-i .st-tog'); await p.waitForTimeout(600);
  await p.click('.st-i .st-tog b'); await p.waitForTimeout(700); assert.strictEqual(new URL(p.url()).pathname, '/wander', 'the half you are on stays put');
  // (11 Dec) The other half reads License and opens the sheet over the picture; the record is one press further, in the sheet.
  assert.strictEqual((await p.textContent('.st-i .st-tog span')).trim(), 'License');
  await p.click('.st-i .st-tog span'); await p.waitForSelector('.lcs-w a.lcs-r'); assert.strictEqual(new URL(p.url()).pathname, '/wander', 'the sheet opens over the picture');
  await p.click('.lcs-o a[href^="/m/mira-kell/"]'); await p.waitForURL(u => /^\/m\/mira-kell\//.test(u.pathname), { timeout: 8000 });
  await b.close(); srv.close(); console.log('first visit: holds'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
