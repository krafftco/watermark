// The embed on a host site (#354; first host: Krafft Studios). One line in a site's pages, nothing per picture:
// every picture the house holds and may show is shown from the house, over the site's own picture.
//   1. The house answers for a page of addresses at once; what it does not hold, or may not show, is absent.
//   2. On a host page: held pictures get the house's copy over them, in the same box; the site's own <img> stays;
//      a thumbnail, an unknown picture and one whose maker said no are left alone; a click on the picture is still
//      the site's click (its link, its viewer) and only the mark opens the card; a picture added later is found;
//      with data-preview the script runs only on ?wm=1.
//   3. The house's own copy (wm-<slug>.jpg) found on the site by the sync is that work, by its name, unfetched.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const http = require('http'); const net = require('net'); const sharp = require('sharp');
const { chromium } = require('playwright'); const { createApp } = require('../src/app');
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-host-')); const port = await freePort(); const base = `http://127.0.0.1:${port}`;
  const app = createApp({ dataDir: dir, base, adminPassword: 'pw', secret: 'host', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(port);
  let ck = ''; await fetch(base + '/studio/login', { method: 'POST', redirect: 'manual', headers: { origin: base, 'content-type': 'application/x-www-form-urlencoded' }, body: 'password=pw' }).then(r => { ck = r.headers.getSetCookie().map(c => c.split(';')[0]).join('; '); });
  await fetch(base + '/studio/accounts', { method: 'POST', redirect: 'manual', headers: { origin: base, cookie: ck, 'content-type': 'application/x-www-form-urlencoded' }, body: 'name=Mira+Kell&email=mira%40example.com' });
  const mk = db.prepare("SELECT * FROM makers WHERE email='mira@example.com'").get(); assert(mk);
  const jpg = n => sharp({ create: { width: 1500, height: 1000, channels: 3, background: { r: 40 + n * 40, g: 110, b: 150 } } }).jpeg().toBuffer();
  const mkWork = async (n, t) => { const f = path.join(dir, `${n}.jpg`); fs.writeFileSync(f, await jpg(n)); const w = await app.locals.registerWork({ file: f, title: t, originalName: `${n}.jpg`, makerId: mk.id }); db.prepare("UPDATE works SET status='held' WHERE slug=?").run(w.slug); return db.prepare('SELECT * FROM works WHERE slug=?').get(w.slug); };
  const a = await mkWork(1, 'Low Water'), b = await mkWork(2, 'High Water'), c = await mkWork(3, 'Slack Water'), d = await mkWork(4, 'Still Water');
  db.prepare('UPDATE works SET rules=? WHERE id=?').run(JSON.stringify({ embed: false }), c.id);
  const G = 'https://studios.example/content/images/2026/12/';
  const imp = (src, w) => db.prepare('INSERT INTO studios_imports (src, work_id, post_slug, outcome) VALUES (?,?,?,?)').run(src, w.id, 'a-story', 'public');
  imp(G + 'a.jpg', a); imp(G + 'b.jpg', b); imp(G + 'c.jpg', c); imp(G + 'd.jpg', d); app.locals.hostedForget();

  // 1. one answer for a page
  const qs = ['/content/images/2026/12/a.jpg', '/content/images/size/w600/2026/12/b.jpg', '/content/images/2026/12/c.jpg', '/content/images/2026/12/unknown.jpg'].map(p => 'p=' + encodeURIComponent(p)).join('&');
  let r = await fetch(`${base}/api/host/match?${qs}`); assert.strictEqual(r.headers.get('access-control-allow-origin'), '*'); let j = await r.json();
  assert.deepStrictEqual(Object.keys(j.works).sort(), ['/content/images/2026/12/a.jpg', '/content/images/2026/12/b.jpg'], 'held and allowed are named, by the original address: ' + Object.keys(j.works));
  const A = j.works['/content/images/2026/12/a.jpg']; assert(A.slug === a.slug && A.maker === 'Mira Kell' && /\/img\/low-water\/screen$/.test(A.image) && A.width === 1500 && A.page && A.license, 'what the card needs');
  r = await fetch(`${base}/host.js`); const js = await r.text(); assert(r.headers.get('content-type').includes('javascript') && js.includes(`var BASE = '${base}'`) && !js.includes('{{HOUSE}}'), 'the script is served with the house\'s address in it');

  // 2. a host page
  const img = Buffer.from(await jpg(9));
  const page = attrs => `<!doctype html><body style="margin:0;font:16px sans-serif">
<figure style="margin:0"><img id="ia" src="/content/images/2026/12/a.jpg" style="display:block;width:600px;height:400px;object-fit:cover" alt="A picture of low water" onclick="window.opened=(window.opened||0)+1"></figure>
<a id="card" href="#story" style="display:block;width:400px"><img id="ib" src="/content/images/size/w600/2026/12/b.jpg" style="display:block;width:400px;height:300px;object-fit:cover" alt="b"></a>
<img id="ic" src="/content/images/2026/12/c.jpg" style="display:block;width:400px;height:300px" alt="c">
<img id="iu" src="/content/images/2026/12/unknown.jpg" style="display:block;width:400px;height:300px" alt="u">
<img id="it" src="/content/images/2026/12/a.jpg" style="display:block;width:80px;height:80px" alt="thumb">
<div id="later"></div><script src="${base}/host.js" defer${attrs || ''}></script></body>`;
  const host = http.createServer((q, s) => { const u = q.url.split('?')[0]; if (/^\/content\/images\//.test(u)) { s.writeHead(200, { 'content-type': 'image/jpeg' }); return s.end(img); } s.writeHead(200, { 'content-type': 'text/html' }); s.end(page(u === '/preview' ? ' data-preview' : '')); }).listen(0); const hbase = `http://localhost:${host.address().port}`;
  const br = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {}); const p = await (await br.newContext({ viewport: { width: 900, height: 1400 } })).newPage();
  const state = () => p.evaluate(() => [...document.querySelectorAll('img')].filter(i => !i.closest('watermark-image')).map(i => { const o = i.nextElementSibling && i.nextElementSibling.matches('watermark-image[over]') ? i.nextElementSibling : null; const a = i.getBoundingClientRect(), b = o && o.getBoundingClientRect(); return { id: i.id, src: i.getAttribute('src'), over: !!o, same: !!b && Math.abs(a.left - b.left) < 1 && Math.abs(a.top - b.top) < 1 && Math.abs(a.width - b.width) < 1 && Math.abs(a.height - b.height) < 1, open: !!o && o.hasAttribute('open'), work: o && o.getAttribute('work') }; }));
  await p.goto(hbase + '/', { waitUntil: 'load' }); await p.waitForFunction(() => document.querySelectorAll('watermark-image[over]').length >= 2, null, { timeout: 15000 }); await p.waitForTimeout(800);
  let st = await state(); const by = id => st.find(x => x.id === id);
  assert(by('ia').over && by('ia').same && by('ia').work === a.slug, 'a held picture has the house\'s copy over it, in the same box: ' + JSON.stringify(by('ia')));
  assert(by('ib').over && by('ib').same && by('ib').work === b.slug, 'a resized address is the same picture');
  assert(!by('ic').over && !by('iu').over && !by('it').over, 'not for embedding, not held, and a thumbnail are left alone: ' + JSON.stringify(st.map(x => [x.id, x.over])));
  assert(st.every(x => x.src && /^\/content\/images\//.test(x.src)) && (await p.evaluate(() => document.getElementById('ia').alt)) === 'A picture of low water', 'the site\'s own pictures stay as they were');
  const took = await p.evaluate(() => performance.getEntriesByType('resource').map(e => e.name).filter(n => /\/img\/[a-z0-9-]+\//.test(n))); assert(took.length >= 2 && took.every(n => /\/(thumb|screen)(\?|$)/.test(n)), 'the house serves display copies: ' + took);
  // the picture's click is the site's; the mark's is ours
  await p.mouse.click(200, 150); await p.waitForTimeout(300); assert.strictEqual(await p.evaluate(() => window.opened), 1, 'a click on the picture reaches the site\'s own picture'); st = await state(); assert(!by('ia').open, 'and does not open the card');
  await p.mouse.click(600 - 12 - 22, 400 - 12 - 13); await p.waitForTimeout(300); st = await state(); assert(by('ia').open, 'the mark opens the card'); assert.strictEqual(await p.evaluate(() => window.opened), 1, 'and is not the site\'s click');
  await p.mouse.click(400 - 12 - 22, 400 + 300 - 12 - 13); await p.waitForTimeout(300); st = await state(); assert(by('ib').open && !/#story/.test(p.url()), 'in a link card the mark opens the card and the page stays');
  await p.mouse.click(400 - 12 - 22, 400 + 300 - 12 - 13); await p.waitForTimeout(200); await p.mouse.click(120, 400 + 60); await p.waitForTimeout(300); assert(/#story$/.test(p.url()), 'in a link card the picture follows the link');
  // a picture that arrives later (a viewer, a gallery)
  await p.evaluate(() => { const i = new Image(); i.id = 'il'; i.src = '/content/images/2026/12/d.jpg'; i.style.cssText = 'display:block;width:500px;height:300px'; document.getElementById('later').appendChild(i); });
  await p.waitForFunction(() => { const i = document.getElementById('il'); return i && i.nextElementSibling && i.nextElementSibling.matches('watermark-image[over]'); }, null, { timeout: 15000 });
  await p.waitForTimeout(1500); { const v = db.prepare("SELECT host, kind, SUM(count) n FROM views GROUP BY host, kind").all(); assert((v.find(x => x.kind === 'embed' && /^localhost/.test(x.host || '')) || {}).n >= 3, 'each placement is counted for the maker: ' + JSON.stringify(v)); }
  // preview: only on ?wm=1
  await p.goto(hbase + '/preview', { waitUntil: 'load' }); await p.waitForTimeout(1500); assert.strictEqual(await p.evaluate(() => document.querySelectorAll('watermark-image').length), 0, 'with data-preview, readers see nothing new');
  await p.goto(hbase + '/preview?wm=1', { waitUntil: 'load' }); await p.waitForFunction(() => document.querySelectorAll('watermark-image[over]').length >= 2, null, { timeout: 15000 });
  if (process.env.SHOT) { await p.mouse.click(600 - 12 - 22, 400 - 12 - 13); await p.waitForTimeout(400); await p.screenshot({ path: process.env.SHOT, clip: { x: 0, y: 0, width: 700, height: 720 } }); }
  await br.close(); host.close();

  // 3. the house's own copy, known by its name
  const fetched = []; const posts = [{ slug: 'a-story', title: 'A Story', url: 'https://studios.example/a-story/', tags: [{ slug: 'travel', name: 'Travel' }], html: `<figure><img src="${G}wm-${d.slug}.jpg" alt="x"></figure><figure><img src="${G}wm-${a.slug}-1.jpg" alt="y"></figure>` }];
  const sync = require('../src/studios-sync').createSync({ db, registerWork: app.locals.registerWork, slugify: s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-'), log: () => {}, stageDir: dir, fetchImpl: async u => { fetched.push(String(u)); if (/\/posts\//.test(u)) return new Response(JSON.stringify({ posts }), { status: 200 }); return new Response('', { status: 404 }); } });
  const n0 = db.prepare('SELECT COUNT(*) n FROM works').get().n; const done = await sync.run();
  assert(done.known === 2 && done.added === 0 && done.failed === 0, 'both are known: ' + JSON.stringify(done)); assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM works').get().n, n0, 'no second record of the same work');
  assert(fetched.length === 1, 'and the picture was not fetched: ' + fetched);
  const rows = db.prepare("SELECT src, work_id FROM studios_imports WHERE outcome='own copy' ORDER BY src").all(); assert(rows.length === 2 && rows.some(x => x.work_id === d.id) && rows.some(x => x.work_id === a.id), 'each address is tied to its work, a site\'s -1 and all');
  app.locals.hostedForget(); j = await (await fetch(`${base}/api/host/match?p=${encodeURIComponent(`/content/images/2026/12/wm-${d.slug}.jpg`)}`)).json(); assert(Object.values(j.works)[0] && Object.values(j.works)[0].slug === d.slug, 'and the host script will find it');
  // the copy a maker takes for their site carries that name
  r = await fetch(`${base}/studio/works/${a.slug}/site.jpg`, { headers: { cookie: ck } }); assert(r.status === 200 && /filename="wm-low-water\.jpg"/.test(r.headers.get('content-disposition')) && r.headers.get('content-type') === 'image/jpeg', 'the house\'s copy for a site: ' + r.status + ' ' + r.headers.get('content-disposition'));
  const md = await sharp(Buffer.from(await r.arrayBuffer())).metadata(); assert(Math.max(md.width, md.height) <= 1600, 'screen size, never the master');
  assert.strictEqual((await fetch(`${base}/account/works/${a.slug}/site.jpg`, { redirect: 'manual' })).status, 302, 'not for a stranger');
  srv.close(); console.log('host: holds'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
