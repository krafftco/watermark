// A site's numbers (Studios, 8 Dec: "how many times the mark was pressed on Studios and how many readers reached a
// licence page, weekly… I have no way to read it").
//   1. the card's links carry the site they were pressed on; a reader who goes through is counted for the work, as gone
//      through or as having reached the licence page; a work not on view, or a site name that is not one, counts nothing;
//   2. the week is read by site and by story, and the digest says it.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http'); const sharp = require('sharp');
const { createApp } = require('../src/app'); const HN = require('../src/hostnumbers');
(async () => {
  assert.strictEqual(HN.hostOf('Studios.Krafftco.com'), 'studios.krafftco.com'); assert.strictEqual(HN.hostOf(''), null); assert.strictEqual(HN.hostOf('x'), null);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-hostnum-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'hn', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = http.createServer(app); await new Promise(r => srv.listen(0, r)); const B = `http://127.0.0.1:${srv.address().port}`;
  const house = db.prepare('SELECT id FROM makers ORDER BY id LIMIT 1').get().id; let k = 0;
  const mk = async (t, st = 'held') => { const f = path.join(dir, `${++k}.jpg`); fs.writeFileSync(f, await sharp({ create: { width: 900 + k * 11, height: 600, channels: 3, noise: { type: 'gaussian', mean: 40 + k * 20, sigma: 40 } } }).jpeg().toBuffer()); const w = await app.locals.registerWork({ file: f, title: t, originalName: `${k}.jpg`, makerId: house }); db.prepare('UPDATE works SET status=? WHERE slug=?').run(st, w.slug); return db.prepare('SELECT * FROM works WHERE slug=?').get(w.slug); };
  const a = await mk('The Seine'), b = await mk('The Quai'), h = await mk('Hidden', 'hidden');
  db.prepare('INSERT INTO studios_imports (src, work_id, post_slug, outcome) VALUES (?,?,?,?)').run('https://s.example/content/images/a.jpg', a.id, 'the-seine', 'public');
  const get = u => fetch(B + u, { redirect: 'manual' }).then(r => r.status); const S = 'studios.example';
  const seen = (w, kind) => fetch(B + '/api/seen', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ work: w.slug, host: S, kind }) });
  for (let i = 0; i < 5; i++) await seen(a, 'embed'); await seen(a, 'open'); await seen(a, 'open'); await seen(b, 'embed');
  assert.strictEqual(await get(`/w/${a.slug}?on=${S}`), 200); assert.strictEqual(await get(`/w/${a.slug}?on=${S}`), 200); await get(`/license/${a.slug}?on=${S}`); await get(`/w/${b.slug}?on=${S}`);
  await get(`/w/${h.slug}?on=${S}`); await get(`/w/${a.slug}?on=`); await get(`/w/${a.slug}`);
  const R = HN.numbers(db, { days: 7 }); assert.strictEqual(R.hosts.length, 1, JSON.stringify(R.hosts.map(x => x.host)));
  const H = R.hosts[0]; assert.deepStrictEqual([H.host, H.embed, H.open, H.through, H.licence], [S, 6, 2, 3, 1], JSON.stringify(H));
  assert.deepStrictEqual(H.stories.map(s => [s.story, s.embed, s.open, s.through, s.licence]), [['the-seine', 5, 2, 2, 1]], 'by the story a picture came in with: ' + JSON.stringify(H.stories));
  const L = HN.lines(db, { days: 7 }).join('\n'); assert(/ON OTHER SITES \(7 days/.test(L) && L.includes(`${S}: 6 seen · 2 marks pressed · 3 went through to the work · 1 reached a licence page`) && L.includes('the-seine: 5 seen · 2 marks pressed · 2 went through to the work · 1 reached a licence page'), L);
  const quiet = console.log; console.log = () => {}; let D = ''; try { D = app.locals.digest.compose(); } finally { console.log = quiet; } assert(D.includes('ON OTHER SITES') && D.includes('2 marks pressed'), 'the digest says it');
  const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'embed.js'), 'utf8'); assert(/on\(w\.license\)/.test(js) && /on\(w\.page\)/.test(js) && /'on=' \+ encodeURIComponent\(location\.hostname\)/.test(js), 'the card’s links carry the site');
  srv.close(); console.log('hostnumbers: hold');
})().catch(e => { console.error(e); process.exit(1); });
