// The coverage check (Studios, 8 Dec: "today I only learn a picture lacks the mark after it's live"; "an address
// Studios can give a post or draft to, answering for each picture: held or not, and if not, why").
//   1. The house answers for each address: held, or not and why (held privately, kept back, showing off, no such
//      work, not on Watermark). A work that is not on view is never named.
//   2. The house's own copy is known by its name the moment it is on a page: wm-<slug>.jpg carries the mark without
//      waiting for the six-hour run, and a draft can be checked.
//   3. On the page, ?wm=check lists what is not held, by file name, with the reason, and outlines those pictures;
//      it runs under data-preview too, and a reader without ?wm=check sees nothing of it.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const http = require('http'); const net = require('net'); const sharp = require('sharp');
const { chromium } = require('playwright'); const { createApp } = require('../src/app');
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-coverage-')); const port = await freePort(); const base = `http://127.0.0.1:${port}`;
  const app = createApp({ dataDir: dir, base, adminPassword: 'pw', secret: 'coverage', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(port);
  let ck = ''; await fetch(base + '/studio/login', { method: 'POST', redirect: 'manual', headers: { origin: base, 'content-type': 'application/x-www-form-urlencoded' }, body: 'password=pw' }).then(r => { ck = r.headers.getSetCookie().map(c => c.split(';')[0]).join('; '); });
  await fetch(base + '/studio/accounts', { method: 'POST', redirect: 'manual', headers: { origin: base, cookie: ck, 'content-type': 'application/x-www-form-urlencoded' }, body: 'name=Mira+Kell&email=mira%40example.com' });
  const mk = db.prepare("SELECT * FROM makers WHERE email='mira@example.com'").get(); assert(mk);
  const jpg = n => sharp({ create: { width: 1500, height: 1000, channels: 3, background: { r: 40 + n * 30, g: 110, b: 150 } } }).jpeg().toBuffer();
  const mkWork = async (n, t, st = 'held') => { const f = path.join(dir, `${n}.jpg`); fs.writeFileSync(f, await jpg(n)); const w = await app.locals.registerWork({ file: f, title: t, originalName: `${n}.jpg`, makerId: mk.id }); db.prepare('UPDATE works SET status=? WHERE slug=?').run(st, w.slug); return db.prepare('SELECT * FROM works WHERE slug=?').get(w.slug); };
  const a = await mkWork(1, 'Low Water'), h = await mkWork(2, 'Hidden Water', 'hidden'), kb = await mkWork(3, 'Kept Water'), off = await mkWork(4, 'Quiet Water'), imp = await mkWork(5, 'Old Water');
  db.prepare('UPDATE works SET keep_back=1 WHERE id=?').run(kb.id); db.prepare('UPDATE works SET rules=? WHERE id=?').run(JSON.stringify({ embed: false }), off.id);
  db.prepare('INSERT INTO studios_imports (src, work_id, post_slug, outcome) VALUES (?,?,?,?)').run('https://studios.example/content/images/2026/10/old.jpg', imp.id, 'old', 'public'); app.locals.hostedForget();
  const P = '/content/images/2026/12/'; const names = { held: `wm-${a.slug}.jpg`, again: `wm-${a.slug}-1.jpg`, priv: `wm-${h.slug}.jpg`, kept: `wm-${kb.slug}.jpg`, off: `wm-${off.slug}.jpg`, none: 'wm-no-such-work.jpg', raw: 'IMG_4410.jpg' };
  // 1. the answer
  const ask = ps => fetch(`${base}/api/host/check?${ps.map(p => 'p=' + encodeURIComponent(p)).join('&')}`).then(async r => ({ cors: r.headers.get('access-control-allow-origin'), j: await r.json() }));
  let r = await ask([...Object.values(names).map(n => P + n), '/content/images/size/w1000/2026/10/old.jpg']); assert.strictEqual(r.cors, '*');
  const by = Object.fromEntries(r.j.pictures.map(x => [x.path.split('/').pop(), x]));
  assert(by[names.held].held && by[names.held].slug === a.slug && by[names.again].held, 'the house’s copy is held by its name, with a site’s -1 too');
  assert(by['old.jpg'].held && by['old.jpg'].slug === imp.slug, 'and one that came in with a story is held by its address');
  assert.deepStrictEqual([by[names.priv].why, by[names.kept].why, by[names.off].why, by[names.none].why, by[names.raw].why], ['private', 'kept-back', 'embed-off', 'no-such-work', 'unknown'], 'each reason: ' + JSON.stringify(r.j.pictures.map(x => x.why)));
  assert(r.j.held === 3 && r.j.n === 8 && r.j.pictures.every(x => x.held || (x.say && !x.slug && !x.title)), 'counted; a work not on view is never named');
  assert(!JSON.stringify(r.j).includes('Hidden Water') && !JSON.stringify(r.j).includes('Kept Water'));
  // 2. the mark, by name, at once
  let m = await (await fetch(`${base}/api/host/match?p=${encodeURIComponent(P + names.held)}&p=${encodeURIComponent(P + names.priv)}&p=${encodeURIComponent(P + names.kept)}&p=${encodeURIComponent(P + names.off)}`)).json();
  assert.deepStrictEqual(Object.keys(m.works), [P + names.held], 'only the work on view carries the mark: ' + Object.keys(m.works));
  // 3. the page
  const img = Buffer.from(await jpg(9));
  const page = attrs => `<!doctype html><body style="margin:0;font:16px sans-serif"><article>${Object.values(names).map((n, i) => `<img id="i${i}" src="${P}${n}" style="display:block;width:300px;height:200px" alt="">`).join('')}<img src="${P}tiny.jpg" style="width:60px;height:60px" alt=""></article><script src="${base}/host.js" defer${attrs}></script></body>`;
  const host = http.createServer((q, s) => { const u = q.url.split('?')[0]; if (/^\/content\/images\//.test(u)) { s.writeHead(200, { 'content-type': 'image/jpeg' }); return s.end(img); } s.writeHead(200, { 'content-type': 'text/html' }); s.end(page(' data-preview')); }).listen(0); const H = `http://localhost:${host.address().port}`;
  const br = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  try {
    const p = await br.newPage({ viewport: { width: 390, height: 900 } });
    await p.goto(H + '/a-draft/?wm=check', { waitUntil: 'load' }); await p.waitForFunction(() => window.__wmCheck, null, { timeout: 15000 });
    const c = await p.evaluate(() => { const b = document.querySelector('[data-wm-check]'); return { text: b.innerText, sum: window.__wmCheck, red: [...document.querySelectorAll('article img')].filter(i => /solid/.test(i.style.outline)).map(i => i.getAttribute('src').split('/').pop()), over: document.documentElement.scrollWidth - innerWidth }; });
    assert(/2 of 7 pictures are held/.test(c.text), 'the count, the thumbnail left out: ' + c.text);
    for (const n of [names.priv, names.kept, names.off, names.none, names.raw]) assert(c.text.includes(n), `named by its file: ${n}`);
    assert(/Held privately/.test(c.text) && /Kept back/.test(c.text) && /turned off/.test(c.text) && /Download the copy again/.test(c.text) && /not the house’s copy/.test(c.text), 'each with its reason');
    assert.deepStrictEqual(c.red.sort(), [names.priv, names.kept, names.off, names.none, names.raw].sort(), 'and outlined on the page'); assert(c.over <= 0, 'no sideways scroll');
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
    await p.goto(H + '/a-draft/', { waitUntil: 'load' }); await p.waitForTimeout(1200);
    assert.strictEqual(await p.evaluate(() => document.querySelectorAll('[data-wm-check], watermark-image').length), 0, 'a reader sees nothing of the check, nor of the preview');
  } finally { await br.close(); host.close(); srv.close(); }
  console.log('coverage: holds');
})().catch(e => { console.error(e); process.exit(1); });
