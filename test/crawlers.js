// Crawlers (2 Dec, #288): by the 2nd of the month the house had answered 84 GB, most of it to crawlers walking every
// work's side rooms. robots.txt keeps marketing crawlers out and search engines to a work's own page; a marketing
// crawler that comes anyway gets one line, not a page; a person and a search engine are answered as before.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-crawl-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'crawl', noTimers: true, vaultNow: true });
  const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  const get = (p, ua) => fetch(base + p, { headers: { 'user-agent': ua } });
  const person = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';
  const semrush = 'Mozilla/5.0 (compatible; SemrushBot/7~bl; +http://www.semrush.com/bot.html)', google = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
  const t = await (await get('/robots.txt', semrush)).text();
  assert.ok(/User-agent: SemrushBot\nDisallow: \/\n/.test(t) && /User-agent: AhrefsBot\nDisallow: \/\n/.test(t), 'marketing crawlers are told to stay out');
  assert.ok(/User-agent: GPTBot\nDisallow: \/\n/.test(t), 'the AI list is as it was');
  const all = t.split('User-agent: *')[1];
  for (const d of ['/w/*/life', '/w/*/deed', '/w/*/claim', '/license/', '/bench/', '/buy/', '/feedback', '/w/*/frame']) assert.ok(all.includes(`Disallow: ${d}`), `a search engine is kept from ${d}`);
  assert.ok(all.includes('Allow: /api/v1') && all.includes('Allow: /\n') && all.includes('Crawl-delay: 5'));
  assert.ok(all.indexOf('Allow: /api/v1') < all.indexOf('Disallow: /api/'), 'the open API is allowed before the rest of /api/ is closed');
  let r = await get('/', semrush); assert.strictEqual(r.status, 403); const b = await r.text(); assert.ok(b.length < 120 && /robots\.txt/.test(b), 'one line, not a page');
  r = await get('/about', 'Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)'); assert.strictEqual(r.status, 403);
  r = await get('/', person); assert.strictEqual(r.status, 200); assert.ok((await r.text()).length > 2000, 'a person is answered as before');
  r = await get('/', google); assert.strictEqual(r.status, 200, 'a search engine is answered as before');
  r = await get('/', 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-SearchBot/1.0; +searchbot@anthropic.com)'); assert.strictEqual(r.status, 200);
  srv.close(); console.log('ok: marketing crawlers are kept out in a line; search engines keep to a work’s own page; people are answered as before'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
