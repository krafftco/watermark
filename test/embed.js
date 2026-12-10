// The embed (#353; Will, 7 Dec: "the vessel or the unit that can live in websites all around the world... they could
// either insert into their site or get a license"). One line on another site shows a held work from the house.
//   1. The line: offered on the work's page, with the picture's proportions and a plain credited link inside.
//   2. The maker's say: a switch on the work's terms; off, there is no line, no picture from the API, and an embed
//      already placed shows the plain link.
//   3. On a host page: the place is held before the picture arrives (no jump); the picture comes in two sizes; the mark
//      opens the card; inside a link the picture follows the link and only the mark opens the card; with no script,
//      the plain link is what a reader sees; each placement is counted.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const http = require('http'); const net = require('net'); const sharp = require('sharp');
const { chromium } = require('playwright'); const { createApp } = require('../src/app');
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-embed-')); const port = await freePort(); const base = `http://127.0.0.1:${port}`;
  const app = createApp({ dataDir: dir, base, adminPassword: 'pw', secret: 'embed', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(port);
  let ck = ''; await fetch(base + '/studio/login', { method: 'POST', redirect: 'manual', headers: { origin: base, 'content-type': 'application/x-www-form-urlencoded' }, body: 'password=pw' }).then(r => { ck = r.headers.getSetCookie().map(c => c.split(';')[0]).join('; '); });
  await fetch(base + '/studio/accounts', { method: 'POST', redirect: 'manual', headers: { origin: base, cookie: ck, 'content-type': 'application/x-www-form-urlencoded' }, body: 'name=Mira+Kell&email=mira%40example.com' });
  const mk = db.prepare("SELECT * FROM makers WHERE email='mira@example.com'").get(); assert(mk);
  const mkWork = async (n, t) => { const f = path.join(dir, `${n}.jpg`); await sharp({ create: { width: 1500, height: 1000, channels: 3, background: { r: 60, g: 110 + n * 30, b: 150 } } }).jpeg().toFile(f); const w = await app.locals.registerWork({ file: f, title: t, originalName: `${n}.jpg`, makerId: mk.id }); db.prepare("UPDATE works SET status='held' WHERE slug=?").run(w.slug); return db.prepare('SELECT * FROM works WHERE slug=?').get(w.slug); };
  const a = await mkWork(1, 'Low Water'), b = await mkWork(2, 'High Water');
  const terms = (slug, embed) => fetch(`${base}/studio/works/${slug}`, { method: 'POST', redirect: 'manual', headers: { origin: base, cookie: ck, 'content-type': 'application/x-www-form-urlencoded' }, body: 'uses=social&uses=editorial&never=ai&credit=1' + (embed === null ? '' : '&embed_asked=1' + (embed ? '&embed=1' : '')) });

  // 1. the line on the work's page
  let t = await (await fetch(`${base}/w/${a.slug}`)).text();
  const line = (t.match(/<pre class="code" data-embed-line>([\s\S]*?)<\/pre>/) || [])[1]; assert(line, 'the work page offers the line');
  const raw = line.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  assert(raw.includes(`<script src="${base}/embed.js" defer></script>`) && raw.includes(`<watermark-image work="${a.slug}" width="1500" height="1000">`), 'the script, the work, its proportions: ' + raw);
  assert(new RegExp(`<a href="${base}/w/${a.slug}">Low Water, photograph by Mira Kell\\. Held on Watermark\\.</a></watermark-image>`).test(raw), 'a plain credited link inside');
  let j = await (await fetch(`${base}/api/work/${a.slug}`)).json(); assert(j.embed === true && /\/img\/low-water\/screen$/.test(j.image) && /\/thumb$/.test(j.images.thumb), 'the API gives the picture in two sizes');
  j = await (await fetch(`${base}/api/v1/works/${a.slug}`)).json(); assert(j.embed.allowed === true && j.embed.html.includes('<watermark-image'), 'v1 carries the same line');

  // 2. the maker's say
  t = await (await fetch(`${base}/studio/works/${b.slug}`, { headers: { cookie: ck } })).text(); assert(/name="embed" value="1" checked/.test(t), 'the switch is on the terms, on by default');
  let r = await terms(b.slug, false); assert([302, 303].includes(r.status)); assert.strictEqual(JSON.parse(db.prepare('SELECT rules FROM works WHERE slug=?').get(b.slug).rules).embed, false, 'saved off');
  r = await terms(b.slug, null); assert.strictEqual(JSON.parse(db.prepare('SELECT rules FROM works WHERE slug=?').get(b.slug).rules).embed, false, 'a save from a form without the switch keeps the no');
  r = await terms(a.slug, null); assert.notStrictEqual(JSON.parse(db.prepare('SELECT rules FROM works WHERE slug=?').get(a.slug).rules).embed, false, 'and does not turn a yes into a no');
  t = await (await fetch(`${base}/w/${b.slug}`)).text(); assert(!t.includes('data-embed-line') && !t.includes('&lt;watermark-image'), 'off: no line on the page');
  j = await (await fetch(`${base}/api/work/${b.slug}`)).json(); assert(j.embed === false && !j.image && j.page && j.license, 'off: its name and its doors, no picture');
  j = await (await fetch(`${base}/api/v1/works/${b.slug}`)).json(); assert(j.embed.allowed === false && j.embed.html === null, 'off in v1');
  j = await (await fetch(`${base}/oembed?url=${encodeURIComponent(`${base}/w/${b.slug}`)}`)).json(); assert(j.type === 'link' && !j.html && !j.url, 'off in oEmbed: a link');
  db.prepare('UPDATE works SET keep_back=1 WHERE slug=?').run(a.slug); assert.strictEqual((await fetch(`${base}/api/work/${a.slug}`)).status, 404, 'kept back: nothing'); db.prepare('UPDATE works SET keep_back=0 WHERE slug=?').run(a.slug);

  // 3. on a host page (another origin)
  const pages = {
    '/one': `<!doctype html><body style="margin:0"><div style="width:600px">${raw}</div><p id="after">after</p></body>`,
    '/linked': `<!doctype html><body style="margin:0"><a id="card" href="#story" style="display:block;width:600px">${raw}</a></body>`,
    '/noscript': `<!doctype html><body style="margin:0"><div style="width:600px">${raw.replace(/<script[^>]*><\/script>/, '')}</div></body>`,
    '/off': `<!doctype html><body style="margin:0"><div style="width:600px">${raw.split(a.slug).join(b.slug).replace('Low Water', 'High Water')}</div></body>`,
  };
  const host = http.createServer((q, s) => { const p = pages[q.url.split('?')[0]]; s.writeHead(p ? 200 : 404, { 'content-type': 'text/html' }); s.end(p || ''); }).listen(0); const hbase = `http://localhost:${host.address().port}`;
  const br = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {}); const p = await (await br.newContext({ viewport: { width: 900, height: 700 } })).newPage();
  const box = () => p.evaluate(() => { const e = document.querySelector('watermark-image'); const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), open: e.hasAttribute('open'), plain: e.hasAttribute('plain') }; });
  // the place is held while the record is still on its way
  let release; const gate = new Promise(r2 => { release = r2; }); await p.route('**/api/work/**', async route => { await gate; route.continue(); });
  await p.goto(hbase + '/one', { waitUntil: 'domcontentloaded' }); await p.waitForFunction(() => customElements.get('watermark-image'));
  let bx = await box(); assert(bx.w === 600 && bx.h === 400, `held before the picture: ${JSON.stringify(bx)}`);
  const afterY = await p.evaluate(() => document.getElementById('after').getBoundingClientRect().top);
  release(); await p.waitForFunction(slug => window.performance.getEntriesByType('resource').some(e => e.name.includes('/img/' + slug + '/')), a.slug, { timeout: 15000 }); await p.waitForTimeout(600);
  bx = await box(); assert(bx.w === 600 && bx.h === 400 && !bx.plain, 'the same box with the picture in it');
  assert.strictEqual(await p.evaluate(() => document.getElementById('after').getBoundingClientRect().top), afterY, 'what follows did not move');
  const took = await p.evaluate(slug => window.performance.getEntriesByType('resource').map(e => e.name).filter(n => n.includes('/img/' + slug + '/')), a.slug); assert(took.length && took.every(n => /\/(thumb|screen)(\?|$)/.test(n)), 'a display copy, never more: ' + took);
  // the mark opens the card; the picture does too when it is not a link
  await p.mouse.click(600 - 12 - 22, 400 - 12 - 13); await p.waitForTimeout(300); assert((await box()).open, 'the mark opens the card'); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT, clip: { x: 0, y: 0, width: 640, height: 440 } });
  await p.mouse.click(600 - 12 - 22, 400 - 12 - 13); await p.waitForTimeout(300); assert(!(await box()).open, 'and closes it');
  await p.waitForTimeout(500); assert(db.prepare("SELECT SUM(count) n FROM views WHERE work_id=? AND kind='embed'").get(a.id).n >= 1, 'the placement is counted');
  await p.unroute('**/api/work/**');
  // inside a link: the picture follows the link; the mark opens the card and does not
  await p.goto(hbase + '/linked', { waitUntil: 'load' }); await p.waitForFunction(slug => window.performance.getEntriesByType('resource').some(e => e.name.includes('/img/' + slug + '/')), a.slug, { timeout: 15000 }); await p.waitForTimeout(500);
  await p.mouse.click(600 - 12 - 22, 400 - 12 - 13); await p.waitForTimeout(300); assert((await box()).open && !/#story/.test(p.url()), 'in a link, the mark opens the card and the page stays');
  await p.mouse.click(600 - 12 - 22, 400 - 12 - 13); await p.waitForTimeout(300);
  await p.mouse.click(200, 100); await p.waitForTimeout(300); assert(/#story$/.test(p.url()) && !(await box()).open, 'in a link, the picture follows the link');
  // no script: the plain link
  await p.goto(hbase + '/noscript', { waitUntil: 'load' }); let txt = await p.evaluate(() => document.body.innerText); assert(/Low Water, photograph by Mira Kell\. Held on Watermark\./.test(txt), 'with no script a reader has the credited link: ' + txt);
  // the maker has said no: the plain link, no picture
  await p.goto(hbase + '/off', { waitUntil: 'load' }); await p.waitForFunction(() => document.querySelector('watermark-image').hasAttribute('plain'), null, { timeout: 15000 });
  txt = await p.evaluate(() => document.body.innerText); assert(/High Water, photograph by Mira Kell/.test(txt), 'not for embedding: the credited link is shown');
  assert(!(await p.evaluate(slug => window.performance.getEntriesByType('resource').some(e => e.name.includes('/img/' + slug + '/')), b.slug)), 'and no picture is asked for');
  await br.close(); host.close(); srv.close(); console.log('embed: holds'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
