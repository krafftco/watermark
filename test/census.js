// Who is in the house, counted honestly (Will, 8 Dec: the makers of the public domain count; "what ever is right and
// honest"). "N makers" counted accounts: a museum was one, every artist of the past none; and "each held by the person
// who made it" was untrue of their work.
//   1. artists = makers keeping their own work + every artist named on a work on view; work not on view counts for nobody;
//   2. the sentence says each part that exists and nothing of a part that is empty;
//   3. the collection page says it, and no longer says every work is held by the person who made it.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http'); const sharp = require('sharp');
const { createApp } = require('../src/app'); const CEN = require('../src/census');
(async () => {
  assert.strictEqual(CEN.line({ works: 1, artists: 1, own: 1, past: 0, named: 0 }), '1 work by 1 artist.');
  assert.strictEqual(CEN.line({ works: 4812, artists: 317, own: 3, past: 310, named: 4 }), '4,812 works by 317 artists: 3 keep their own work here; 310 are artists of the past, whose work is in the public domain; 4 are named on photographs of their work.');
  assert.strictEqual(CEN.line({ works: 9, artists: 2, own: 1, past: 1, named: 0 }), '9 works by 2 artists: 1 keeps their own work here; 1 is an artist of the past, whose work is in the public domain.');
  assert.strictEqual(CEN.line(null), ''); assert.strictEqual(CEN.short({ artists: 1 }), '');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-census-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'census', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = http.createServer(app); await new Promise(r => srv.listen(0, r)); const B = `http://127.0.0.1:${srv.address().port}`;
  const jpg = n => sharp({ create: { width: 900 + n * 7, height: 600, channels: 3, noise: { type: 'gaussian', mean: 40 + n * 9, sigma: 40 } } }).jpeg().toBuffer();
  const house = db.prepare('SELECT id FROM makers ORDER BY id LIMIT 1').get().id;
  const ada = db.prepare("INSERT INTO makers (name, handle, email) VALUES ('Ada Lens', 'ada-lens', 'ada@example.com')").run().lastInsertRowid;
  const mus = db.prepare("INSERT INTO makers (name, handle, email, kind) VALUES ('A Museum', 'a-museum', 'm@example.com', 'institution')").run().lastInsertRowid;
  let k = 0; const mk = async (maker, t, st = 'held') => { const f = path.join(dir, `${++k}.jpg`); fs.writeFileSync(f, await jpg(k)); const w = await app.locals.registerWork({ file: f, title: t, originalName: `${k}.jpg`, makerId: maker }); db.prepare('UPDATE works SET status=? WHERE slug=?').run(st, w.slug); return db.prepare('SELECT * FROM works WHERE slug=?').get(w.slug); };
  const art = (name, born, died) => db.prepare('INSERT INTO artists (slug, name, sort_name, born, died) VALUES (?,?,?,?,?)').run(name.toLowerCase().replace(/[^a-z]+/g, '-'), name, name, born, died).lastInsertRowid;
  const monet = art('Claude Monet', 1840, 1926), degas = art('Edgar Degas', 1834, 1917), living = art('Wren Hale', 1980, null), unseen = art('Nobody Shown', 1800, 1850);
  const own1 = await mk(house, 'Own One'), own2 = await mk(ada, 'Own Two'); await mk(ada, 'Own Hidden', 'hidden');
  for (const [m, a, t, st] of [[mus, monet, 'Water Lilies'], [mus, monet, 'Haystacks'], [house, degas, 'Dancers'], [ada, living, 'A Painting by Wren'], [mus, unseen, 'Not On View', 'hidden']]) { const w = await mk(m, t, st || 'held'); db.prepare('UPDATE works SET artist_id=? WHERE id=?').run(a, w.id); }
  await mk(mus, 'An Object With No Name On It'); // a museum's work with no artist named is a work, and nobody's count
  const c = CEN.census(db, { rights: require('../src/art').rights, fresh: true });
  assert.deepStrictEqual(c, { works: 7, artists: 5, own: 2, past: 2, named: 1, kept: { works: 0, collections: 0 } }, JSON.stringify(c));
  assert(!/kept in/.test(CEN.line(c)), 'nothing is said of where originals are kept when none is known'); assert(/ The originals of 3 are kept in 2 collections, by the public record\.$/.test(CEN.line({ ...c, kept: { works: 3, collections: 2 } })) && / The original of 1 is kept in 1 collection, /.test(CEN.line({ ...c, kept: { works: 1, collections: 1 } })), 'and said plainly when it is');
  const r = await fetch(B + '/collection'); const html = await r.text(); if (process.env.DUMP) fs.writeFileSync(process.env.DUMP, html); assert.strictEqual(r.status, 200);
  assert(/7 works by 5 artists: 2 keep their own work here; 2 are artists of the past, whose work is in the public domain; 1 is named on photographs of their work\./.test(html), 'the collection says who is in the house');
  assert(!/each held by the person who made it/.test(html), 'and no longer says what is untrue of a museum’s work'); assert(!/\d+ makers\b/.test(html.replace(/<script[\s\S]*?<\/script>/g, '')), 'nor counts accounts as makers');
  srv.close(); console.log('census: holds');
})().catch(e => { console.error(e); process.exit(1); });
