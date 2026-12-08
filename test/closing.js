// The closing line under a story (#373; Will, 8 Dec: "can the closing line under a story move into the host script
// before No. 1?"). k.js wrote it; k.js draws the old seal, so it goes. The host script now writes the line:
//   1. under a story whose words the house holds: the record of the piece, with its number;
//   2. on a page the house knows nothing of: nothing is written;
//   3. beside k.js: nothing is written (its own line stands), so there are never two.
process.env.NODE_ENV = 'test'; process.env.PIECES_SINCE = '2026-12-01';
const assert = require('assert'); const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http');
const { chromium } = require('playwright'); const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-closing-'));
  const WORDS = 'The river keeps its own hours. '.repeat(40).trim();
  const posts = [{ slug: 'the-seine', title: 'The Seine', url: 'https://studios.test/the-seine/', custom_excerpt: 'A morning on the water.', published_at: '2026-12-05T09:00:00.000Z', tags: [], html: `<p>${WORDS}</p>`, plaintext: WORDS }];
  const fetchImpl = async url => String(url).includes('/ghost/api/') ? { ok: true, json: async () => ({ posts }) } : { ok: false, status: 404 };
  process.env.GHOST_CONTENT_API = 'https://studios.test/ghost/api/content';
  const srv = http.createServer((q, s) => app(q, s)); await new Promise(r => srv.listen(0, r)); const B = `http://127.0.0.1:${srv.address().port}`;
  const app = createApp({ dataDir: dir, base: B, adminPassword: 'pw', secret: 'closing', noTimers: true, vaultNow: true, fetchImpl });
  const sync = require('../src/studios-sync').createSync({ db: app.locals.db, registerWork: app.locals.registerWork, slugify: s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-'), log: () => {}, stageDir: dir, fetchImpl, pieces: app.locals.pieces });
  const quiet = console.log; console.log = () => {}; await sync.run(); console.log = quiet;
  const acc = app.locals.db.prepare("SELECT accession FROM pieces WHERE slug='the-seine'").get().accession;
  const page = extra => `<!doctype html><html><head><meta charset="utf-8">${extra || ''}<script src="${B}/host.js" defer></script></head><body><article><div class="gh-content"><p>${WORDS}</p></div></article></body></html>`;
  const host = http.createServer((q, s) => { s.setHeader('content-type', 'text/html'); s.end(page(/[?&]k=1/.test(q.url) ? '<script>window.__krafftK = 1;</script>' : '')); });
  await new Promise(r => host.listen(0, r)); const H = `http://localhost:${host.address().port}`;
  const br = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  try {
    const p = await br.newPage({ viewport: { width: 390, height: 800 } });
    await p.goto(H + '/the-seine/', { waitUntil: 'load' }); await p.waitForSelector('.wm-end', { timeout: 15000 });
    const a = await p.evaluate(() => { const e = document.querySelector('.gh-content > .wm-end'); const l = e && e.querySelector('small a'); const r = l && l.getBoundingClientRect(); return e ? { text: e.innerText, href: l && l.href, h: r && r.height, n: document.querySelectorAll('.wm-end').length, over: document.documentElement.scrollWidth - innerWidth } : null; });
    assert(a && a.n === 1, 'the line is written once, at the end of the story'); assert(new RegExp('The record of this piece, ' + acc.replace(/\./g, '\\.'), 'i').test(a.text), 'it leads to the record, by its number: ' + a.text);
    assert.strictEqual(a.href, `${B}/piece/the-seine`); assert(a.h >= 24, 'a target a finger can press: ' + a.h); assert(a.over <= 0, 'no sideways scroll on a phone');
    const r = await fetch(a.href); assert.strictEqual(r.status, 200, 'and the record is there');
    await p.goto(H + '/something-else/', { waitUntil: 'load' }); await p.waitForTimeout(1500); assert.strictEqual(await p.evaluate(() => document.querySelectorAll('.wm-end').length), 0, 'nothing to say: nothing written');
    await p.goto(H + '/the-seine/?k=1', { waitUntil: 'load' }); await p.waitForTimeout(1500); assert.strictEqual(await p.evaluate(() => document.querySelectorAll('.wm-end').length), 0, 'beside k.js, its own line stands');
  } finally { await br.close(); host.close(); srv.close(); }
  console.log('closing: holds');
})().catch(e => { console.error(e); process.exit(1); });
