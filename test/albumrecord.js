// The Watermark side of a photograph in an album (Will, 2 Dec: "in delivery we should be able to access the Watermark
// side… right now it goes to another photo"). In a real browser: Wander on an album of photographs that are not on
// view; the plate's toggle leads to the album's own record of that photograph (its maker, the day made, its number,
// its fingerprint, the register, what the album allows), never to another work; the way back lands on the same
// photograph in the album's Wander; the public Wander's toggle is as it was.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { chromium } = require('playwright');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-arec-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'arec', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  db.prepare("INSERT INTO makers (handle, name, email, kind, joined_at, door) VALUES ('mk','Mira Kell','mk@example.com','maker',datetime('now'),'house')").run();
  const m = db.prepare("SELECT * FROM makers WHERE handle='mk'").get(); const slugs = [];
  for (let i = 0; i < 3; i++) {
    const f = path.join(dir, `i${i}.jpg`); await sharp({ create: { width: 1800, height: 1200, channels: 3, background: { r: 50 + i * 70, g: 110, b: 170 - i * 40 } } }).jpeg().toFile(f);
    const w = await app.locals.registerWork({ file: f, title: `Frame ${i}`, place: 'Paris', originalName: `i${i}.jpg`, makerId: m.id });
    db.prepare("UPDATE works SET status=?, taken_at=? WHERE slug=?").run(i === 2 ? 'held' : 'hidden', `2026-03-0${i + 1}T10:00:00.000Z`, w.slug); slugs.push(w.slug);
  }
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block', extraHTTPHeaders: { origin: base } });
  const p = await ctx.newPage();
  await ctx.request.post(base + '/studio/login', { form: { password: 'pw' } }); await p.goto(base + '/account?maker=mk', { waitUntil: 'load' });
  db.prepare("INSERT OR IGNORE INTO uses (maker_id,key,name,description,term_months,kind,sort,price_cents) VALUES (?,'delivery','Delivered','Delivered by the maker to their own client.',NULL,'delivery',9,NULL)").run(m.id);
  const body = new URLSearchParams({ title: 'The Kell wedding', client: 'Sarah', door: 'link', days: '30', size: 'original' }); slugs.slice(0, 2).forEach(s => body.append('works', s));
  const made = await ctx.request.post(base + '/account/deliveries', { headers: { 'content-type': 'application/x-www-form-urlencoded' }, data: body.toString(), maxRedirects: 0 }); assert.strictEqual(made.status(), 302);
  const d = db.prepare('SELECT * FROM deliveries WHERE maker_id=? ORDER BY id DESC LIMIT 1').get(m.id);
  // A guest with the client's link, in a clean browser.
  const g = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' })).newPage();
  await g.goto(`${base}/wander?in=delivery:${d.token}&at=${slugs[1]}`, { waitUntil: 'load' }); await g.waitForSelector('.st-tog');
  const hrefs = await g.evaluate(() => [...document.querySelectorAll('.st-tog')].map(a => a.getAttribute('href')));
  assert.ok(hrefs.length >= 2 && hrefs.every(h => /^\/deliver\/[^/]+\/[^/]+\/record$/.test(h)), 'every toggle in the album leads to the album\'s record: ' + JSON.stringify(hrefs));
  const mine = hrefs.find(h => h.includes(`/${slugs[1]}/record`)); assert.ok(mine, 'and to this photograph\'s');
  await g.goto(base + mine, { waitUntil: 'load' });
  assert.ok(!/\/wander(\?|$)/.test(new URL(g.url()).pathname + '?'), 'it does not lead on to another work: ' + g.url());
  const t = await g.evaluate(() => ({ h1: document.querySelector('h1').textContent, facts: [...document.querySelectorAll('.arec-f dt')].map(x => x.textContent), dd: document.querySelector('.arec-f').innerText, lede: document.querySelector('.dv-lede').textContent, may: document.querySelector('.arec-may').textContent, img: document.querySelector('.dv-big').getAttribute('src'), back: document.querySelector('.arec-a .buy-btn').getAttribute('href'), pub: !![...document.querySelectorAll('.arec-a a')].find(a => /public record/.test(a.textContent)), money: /\$\d/.test(document.body.innerText) }));
  assert.strictEqual(t.h1, 'Frame 1'); assert.ok(/Mira Kell/.test(t.lede) && /The Kell wedding/.test(t.lede));
  for (const k of ['Made', 'Place', 'Size', 'Number', 'Fingerprint', 'On the register', 'The original']) assert.ok(t.facts.includes(k), `the record says ${k}: ${t.facts}`);
  assert.ok(/2 March 2026/.test(t.dd), 'the day it was made, not the day it came in: ' + t.dd); assert.ok(/download it/.test(t.may), t.may);
  assert.ok(!t.pub, 'a photograph not on view has no public record to offer'); assert.ok(!t.money, 'nothing of the market');
  assert.ok(/token=/.test(t.img), 'the picture is shown by the album\'s own leave');
  const ok = await g.evaluate(async src => { const r = await fetch(src); return r.status; }, t.img); assert.strictEqual(ok, 200, 'and it is there');
  if (process.env.SHOTS) { await g.screenshot({ path: path.join(process.env.SHOTS, 'albumrecord-desk.png'), fullPage: true }); await g.setViewportSize({ width: 390, height: 844 }); await g.screenshot({ path: path.join(process.env.SHOTS, 'albumrecord-phone.png'), fullPage: true }); await g.setViewportSize({ width: 1280, height: 900 }); }
  await g.click('.arec-a .buy-btn'); await g.waitForSelector('.st-tog');
  assert.ok(new URL(g.url()).search.includes(`at=${slugs[1]}`) && /in=delivery/.test(g.url()), 'back in the album\'s Wander at the same photograph: ' + g.url());
  // One that is not in the album, or an album that is not there: nothing.
  assert.strictEqual((await g.request.get(`${base}/deliver/${d.token}/${slugs[2]}/record`)).status(), 404);
  assert.strictEqual((await g.request.get(`${base}/deliver/nope/${slugs[1]}/record`)).status(), 404);
  // The open Wander is as it was.
  await g.goto(`${base}/wander?at=${slugs[2]}`, { waitUntil: 'load' }); await g.waitForSelector('.st-tog');
  const open = await g.evaluate(() => document.querySelector('.st-tog').getAttribute('href')); assert.ok(/^\/m\/mira-kell\/.+\?from=wander$/.test(open), open);
  await browser.close(); srv.close(); console.log('ok: in an album the Watermark side is that photograph\'s own record, and the way back is to the same photograph'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
