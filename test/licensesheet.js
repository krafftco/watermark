// The License button and its sheet (11 Dec 2026). Will: "most people don't know to hit Watermark to toggle… tap a button
// and be able to see the different usage." In Wander the plate's second half reads License and opens a sheet over the
// picture: each use in plain words with its fee, one press on to the license page with that use chosen. No price is shown
// on or over the picture (22 Nov, #208): the figures are in the sheet. A work that is not licensed keeps "Watermark".
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { chromium, devices } = require('playwright'); const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-lcs-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'lcs', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  let ck = ''; await fetch(base + '/studio/login', { method: 'POST', redirect: 'manual', headers: { origin: base, 'content-type': 'application/x-www-form-urlencoded' }, body: 'password=pw' }).then(r => { ck = r.headers.getSetCookie().map(c => c.split(';')[0]).join('; '); });
  await fetch(base + '/studio/accounts', { method: 'POST', redirect: 'manual', headers: { origin: base, cookie: ck, 'content-type': 'application/x-www-form-urlencoded' }, body: 'name=Mira+Kell&email=mira%40example.com' });
  const mk = db.prepare("SELECT * FROM makers WHERE email='mira@example.com'").get(); assert(mk); const slugs = [];
  for (let i = 0; i < 3; i++) { const f = path.join(dir, `a${i}.jpg`); await sharp({ create: { width: 6100, height: 4070, channels: 3, background: { r: 60 + i * 40, g: 110, b: 150 } } }).jpeg().toFile(f); const w = await app.locals.registerWork({ file: f, title: 'Low Water ' + i, originalName: `a${i}.jpg`, makerId: mk.id }); db.prepare("UPDATE works SET status='held' WHERE slug=?").run(w.slug); slugs.push(w.slug); }
  // 1. The fragment: the uses the license page would offer, each with its fee; a work unknown or not hung is refused.
  let r = await fetch(`${base}/use/${slugs[0]}`); assert.strictEqual(r.status, 200); let t = await r.text();
  const uses = db.prepare("SELECT key, name, price_cents FROM uses WHERE maker_id=? AND key IN ('editorial','commercial','campaign')").all(mk.id); assert.strictEqual(uses.length, 3);
  for (const u of uses) assert(t.includes(`/license/${slugs[0]}?use=${u.key}`) && t.includes(`<b>${u.name}</b>`) && t.includes('$' + (u.price_cents / 100).toLocaleString('en-US')), 'the use, its fee, its way on: ' + u.key);
  assert(!/\bfrom \$/i.test(t), 'never "from"'); assert(/Its record: the number, the terms, the papers/.test(t) && /Something else\? Ask Mira/.test(t)); assert(!/<html|<body/i.test(t), 'a fragment, not a page');
  r = await fetch(`${base}/use/no-such-work`); assert.strictEqual(r.status, 404); db.prepare("UPDATE works SET status='hidden' WHERE slug=?").run(slugs[2]); r = await fetch(`${base}/use/${slugs[2]}`); assert.strictEqual(r.status, 404, 'a work not hung is not offered');
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  for (const [name, opt] of [['desk', { viewport: { width: 1280, height: 800 } }], ['phone', { ...devices['iPhone 13'] }]]) {
    const cx = await b.newContext(opt); const p = await cx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e)));
    // 2. In Wander: the plate reads License, with no figure on it; pressing it opens the sheet over the picture.
    await p.goto(`${base}/wander?at=${slugs[0]}`, { waitUntil: 'load' }); await p.waitForSelector('.st-i .st-tog'); await p.waitForTimeout(500);
    const plate = await p.evaluate(() => { const i = document.querySelector('.st-i'); return { word: i.querySelector('.st-tog span').textContent.trim(), use: i.querySelector('.st-tog').getAttribute('data-use'), href: i.querySelector('.st-tog').getAttribute('href'), text: i.querySelector('.st-plate').textContent }; });
    assert.strictEqual(plate.word, 'License', name); assert.strictEqual(plate.use, slugs[0]); assert(/^\/m\/mira-kell\//.test(plate.href), 'without a script it is still the record'); assert(!/\$|\d{2,}/.test(plate.text.replace(/\b(19|20)\d\d\b/g, '')), name + ': no price on the picture: ' + plate.text);
    // (11 Dec, "yes, cut") Four on the picture: Hat, Save, Send, More. Bravo and Study are behind More; the note, the second
    // way to the record and the thank-you card with its price are not on the picture at all.
    const rail = await p.evaluate(() => { const i = document.querySelector('.st-i'), box = i.querySelector('[data-st-morebox]'); const txt = e => e.textContent.replace(/\s+/g, ' ').trim(); return { out: [...i.querySelectorAll('.st-rail .st-b')].filter(b => !box.contains(b) && !b.classList.contains('st-buy') && !b.classList.contains('st-held')).map(txt), more: [...box.querySelectorAll('.st-b')].map(txt), gone: i.querySelectorAll('[data-st-card],[data-st-record],[data-note]').length }; });
    assert.deepStrictEqual(rail.out, ['Hat', 'Save', 'Send', 'More'], name + ': the rail: ' + rail.out.join(' | ')); assert(rail.more.includes('Bravo') && rail.more.includes('Study') && rail.more.includes('Sit'), name + ': behind More: ' + rail.more.join(' | ')); assert(!rail.more.some(x => /Thank|Note|Watermark/.test(x)) && rail.gone === 0, name + ': off the picture');
    await p.evaluate(() => { const e = document.querySelector('.st-i .st-tog span'); e.click(); }); await p.waitForSelector('.lcs-w a.lcs-r');
    assert.strictEqual(new URL(p.url()).pathname, '/wander', name + ': it opens over the picture');
    await p.waitForTimeout(400); // the sheet has risen
    const sh = await p.evaluate(() => { const c = document.querySelector('.lcs-c'), r = c.getBoundingClientRect(); const rows = [...document.querySelectorAll('.lcs-r')]; return { rows: rows.length, text: c.innerText, over: document.documentElement.scrollWidth - innerWidth, inView: r.left >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, small: rows.filter(a => a.getBoundingClientRect().height < 44).length, close: document.querySelector('.lcs-x').getBoundingClientRect().width, role: document.querySelector('.lcs-w').getAttribute('role'), focus: document.activeElement && document.activeElement.className }; });
    assert(sh.rows >= 3, name + ': the uses: ' + sh.text); for (const u of uses) assert(sh.text.includes(u.name) && sh.text.includes('$' + (u.price_cents / 100).toLocaleString('en-US')), name + ': ' + u.key);
    assert.strictEqual(sh.over, 0, name + ': nothing wider than the window'); assert(sh.inView, name + ': the sheet is within the window'); assert.strictEqual(sh.small, 0, name + ': each row a full control'); assert(sh.close >= 44); assert.strictEqual(sh.role, 'dialog'); assert(/lcs-/.test(sh.focus), 'the focus is in the sheet');
    // 3. Esc puts it away and Wander has not moved; a press outside does the same.
    await p.keyboard.press('Escape'); await p.waitForTimeout(200); assert.strictEqual(await p.locator('.lcs-w').count(), 0, name + ': Esc closes it'); assert(new URL(p.url()).searchParams.get('at') === slugs[0] || new URL(p.url()).pathname === '/wander');
    await p.evaluate(() => document.querySelector('.st-i .st-tog span').click()); await p.waitForSelector('.lcs-w a.lcs-r'); await p.mouse.click(8, 8); await p.waitForTimeout(200); assert.strictEqual(await p.locator('.lcs-w').count(), 0, name + ': a press outside closes it');
    // The keys are the sheet's while it is open: an arrow does not move Wander underneath.
    await p.evaluate(() => document.querySelector('.st-i .st-tog span').click()); await p.waitForSelector('.lcs-w a.lcs-r'); const at0 = p.url(); await p.keyboard.press('ArrowDown'); await p.waitForTimeout(500); assert.strictEqual(p.url(), at0, name + ': Wander waits');
    // 4. A row goes on to the license page with that use chosen.
    await p.click(`.lcs-r[href$="use=commercial"]`); await p.waitForURL(u => u.pathname === `/license/${slugs[0]}`); assert(await p.evaluate(() => document.querySelector('input[name=use][value=commercial]').checked), name + ': that use is chosen');
    assert.deepStrictEqual(errs, [], name + ': no script errors');
    await cx.close(); }
  // 5. A work with nothing to license keeps "Watermark" and opens its record as before.
  db.prepare('UPDATE works SET open=1 WHERE slug=?').run(slugs[1]); if (app.locals.wanderBaseDirty) app.locals.wanderBaseDirty();
  { const cx = await b.newContext({ viewport: { width: 1280, height: 800 } }); const p = await cx.newPage(); await p.goto(`${base}/wander?at=${slugs[1]}`, { waitUntil: 'load' }); await p.waitForSelector('.st-i .st-tog');
    const x = await p.evaluate(() => { const a = document.querySelector('.st-i .st-tog'); return { word: a.querySelector('span').textContent.trim(), use: a.getAttribute('data-use') }; }); assert.strictEqual(x.word, 'Watermark'); assert.strictEqual(x.use, null); await cx.close(); }
  await b.close(); srv.close(); console.log('the License sheet: ok'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
