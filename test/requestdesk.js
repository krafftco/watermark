// One request, answered on a phone (11 Dec, the desk walk, #417). It scrolled sideways (the page was wider than the phone),
// showed keyboard keys beside its buttons, and its "Decline" was an 18 px underlined word. On a phone: nothing wider than
// the window, no keys, every control a full 44 px, the file box named, and the day is the maker's day.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'), os = require('os'), path = require('path'), sharp = require('sharp');
const { createApp } = require('../src/app'); const { chromium, devices } = require('playwright');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-rd-')); const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'rd', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {}); const ctx = await b.newContext({ ...devices['iPhone 13'] }); const p = await ctx.newPage();
  await p.goto(base + '/studio/login'); await p.fill('input[name=password]', 'pw'); await Promise.all([p.waitForNavigation(), p.press('input[name=password]', 'Enter')]);
  await p.request.post(base + '/studio/accounts', { form: { name: 'Mira Kell', email: 'mira@example.com' }, headers: { origin: base } }); const mk = db.prepare("SELECT * FROM makers WHERE email='mira@example.com'").get(); await p.goto(base + '/account?maker=' + mk.handle);
  const f = path.join(dir, 'a.jpg'); await sharp({ create: { width: 900, height: 600, channels: 3, background: { r: 30, g: 110, b: 180 } } }).jpeg().toFile(f); const w = await app.locals.registerWork({ file: f, title: 'Frame 0', maker: mk }); db.prepare("UPDATE works SET status='held' WHERE id=?").run(w.id);
  const u = db.prepare("SELECT * FROM uses WHERE maker_id=? AND key='commercial'").get(mk.id);
  // Asked late on 10 Dec in New York: after midnight by the server's clock.
  db.prepare("INSERT INTO licenses (ref,work_id,use_id,licensee_name,licensee_email,licensee_company,intended_use,status,created_at) VALUES ('WM-2026-900001',?,?,?,?,?,?,'requested','2026-12-11 03:30:00')").run(w.id, u.id, 'Glenn Lo', 'glenn@example.com', 'Natora', 'The home page of natoragroup.com and the investor letter, for one year from January.');
  await p.goto(base + '/account/requests/WM-2026-900001'); await p.waitForTimeout(400);
  const r = await p.evaluate(() => { const box = e => e.getBoundingClientRect(); const vis = e => box(e).width > 0 && box(e).height > 0; const q = s => document.querySelector(s);
    return { over: document.documentElement.scrollWidth - innerWidth, wide: [...document.querySelectorAll('main *')].filter(e => box(e).right > innerWidth + 1).length,
      keys: [...document.querySelectorAll('.rq-one kbd, .rq-one .rq-keys')].filter(vis).length, decline: Math.round(box(q('.rq-decline button')).height), free: Math.round(box(q('.rq-free')).height), accept: Math.round(box(q('#rq-go')).height), master: Math.round(box(q('.rq-need button')).height),
      file: q('.rq-need input[type=file]').getAttribute('aria-label'), why: (q('.rq-why') || {}).textContent || '', asked: [...document.querySelectorAll('.rq-facts div')].map(d => d.textContent).find(t => /^Asked(?! by)/.test(t)) || '', disabled: q('#rq-go').disabled }; });
  assert.strictEqual(r.over, 0, 'the page is no wider than the phone'); assert.strictEqual(r.wide, 0, 'nothing reaches past its right edge');
  assert.strictEqual(r.keys, 0, 'no keyboard keys on a phone'); for (const k of ['decline', 'free', 'accept', 'master']) assert(r[k] >= 44, `${k} is a full control: ${r[k]}`);
  assert(r.file, 'the file box has a name'); assert(r.disabled && /Add the master above first/.test(r.why), 'a button that cannot be pressed says why');
  assert(/Thu, December 10, 2026/.test(r.asked), 'the maker’s day, not the server’s: ' + r.asked);
  // On a desk with a keyboard the keys are still there.
  const wide = await b.newContext({ viewport: { width: 1280, height: 900 } }); await wide.addCookies(await ctx.cookies()); const p2 = await wide.newPage(); await p2.goto(base + '/account/requests/WM-2026-900001'); await p2.waitForTimeout(300);
  assert(await p2.evaluate(() => [...document.querySelectorAll('.rq-one kbd')].some(e => e.getBoundingClientRect().width > 0)), 'the keys stay on a wide screen'); assert.strictEqual(await p2.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  await b.close(); srv.close(); console.log('one request on a phone: ok'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
