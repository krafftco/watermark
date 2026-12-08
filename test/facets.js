// Finding a work by what it is (Will, 8 Dec: "the best art history resource the world has ever seen"; "how do we
// categorize and make work findable by type or kind").
//   1. One vocabulary: "Impressionist", "French Impressionism" and "impressionism" are one shelf; Post-Impressionism
//      is not Impressionism; a word the list does not know is not a movement, and is named as unsorted.
//   2. A work carries its own year and movement, read by the chores a few at a time; a movement set by hand stays
//      when the artist's changes; a new artist's link, or a changed movement, is read again.
//   3. The addresses: /art/kind, /art/movement, /art/century, and any combination at /art/works, in the order the
//      works were made; a work not on view is on no shelf; the page says what it cannot yet do.
//   4. The API takes the same cuts and gives the lists with their counts.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http'); const sharp = require('sharp');
const { createApp } = require('../src/app'); const FX = require('../src/facets');
(async () => {
  // 1. the vocabulary
  for (const [t, s] of [['Impressionist', 'impressionism'], ['French Impressionism', 'impressionism'], ['impressionism', 'impressionism'], ['Post-Impressionism', 'post-impressionism'], ['Neo-Impressionist', 'post-impressionism'], ['Abstract Expressionism', 'abstract-expressionism'], ['German Expressionism', 'expressionism'], ['Dutch Golden Age painting', 'dutch-golden-age'], ['Fauvism', 'expressionism'], ['Ukiyo-e', 'asian-art'], ['Something Else Entirely', null], ['', null]]) assert.strictEqual(FX.movementOf(t), s, `${t} → ${s}`);
  assert.strictEqual(FX.titleOf({ kind: 'painting', movement: 'impressionism', from: 1870, to: 1879 }), 'Impressionist paintings, 1870 to 1879'); assert.strictEqual(FX.titleOf({}), 'Every work'); assert.strictEqual(FX.titleOf({ kind: 'drawing', artist: { name: 'Edgar Degas' } }), 'Drawings by Edgar Degas'); assert.strictEqual(FX.titleOf({ century: 19 }), 'Works, 19th century');
  assert.strictEqual(FX.hrefOf({ movement: 'impressionism' }), '/art/movement/impressionism'); assert.strictEqual(FX.hrefOf({ kind: 'painting', movement: 'impressionism' }), '/art/works?kind=painting&movement=impressionism'); assert.strictEqual(FX.hrefOf({ century: 19, from: 1800, to: 1899 }), '/art/century/19');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-facets-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'facets', noTimers: true, vaultNow: true });
  const { db } = app.locals; const F = app.locals.facets; const srv = http.createServer(app); await new Promise(r => srv.listen(0, r)); const B = `http://127.0.0.1:${srv.address().port}`;
  const get = async u => { const r = await fetch(B + u, { redirect: 'manual' }); return { status: r.status, body: await r.text() }; };
  const house = db.prepare('SELECT id FROM makers ORDER BY id LIMIT 1').get().id;
  let k = 0; const mk = async (t, o = {}) => { const f = path.join(dir, `${++k}.jpg`); fs.writeFileSync(f, await sharp({ create: { width: 900 + k * 9, height: 600, channels: 3, noise: { type: 'gaussian', mean: 30 + k * 7, sigma: 40 } } }).jpeg().toBuffer()); const w = await app.locals.registerWork({ file: f, title: t, originalName: `${k}.jpg`, makerId: house, kind: o.kind });
    db.prepare('UPDATE works SET status=?, taken_at=?, obj_made=?, artist_id=?, facet_at=NULL WHERE slug=?').run(o.st || 'held', o.taken || null, o.made || null, o.artist || null, w.slug); return db.prepare('SELECT * FROM works WHERE slug=?').get(w.slug); };
  const art = (name, born, died, mv) => db.prepare('INSERT INTO artists (slug, name, sort_name, born, died, movement) VALUES (?,?,?,?,?,?)').run(name.toLowerCase().replace(/[^a-z]+/g, '-'), name, name.split(' ').reverse().join(', '), born, died, mv).lastInsertRowid;
  const monet = art('Claude Monet', 1840, 1926, 'Impressionist'), seurat = art('Georges Seurat', 1859, 1891, 'Neo-Impressionism'), odd = art('Ann Odd', 1900, 1980, 'Vorticism of the North');
  const lilies = await mk('Water Lilies', { kind: 'painting', artist: monet, made: '1906' }), hay = await mk('Haystacks, 1891', { kind: 'painting', artist: monet }), sketch = await mk('A Study', { kind: 'drawing', artist: monet, taken: '1872-05-01' });
  const grande = await mk('La Grande Jatte', { kind: 'painting', artist: seurat, made: 'about 1884–86' }), oddw = await mk('An Odd One', { kind: 'painting', artist: odd, made: '1930' });
  const photo = await mk('A Street', { taken: '2026-06-01T10:00:00' }), undated = await mk('No Date On It', { kind: 'sculpture' }), hidden = await mk('Not On View', { kind: 'painting', artist: monet, made: '1880', st: 'hidden' });
  // 2. read by the chores
  assert.strictEqual(F.lists().unread, 7, 'nothing read yet, and the page will say so');
  let n = 0, t; while ((t = F.tend(3))) n += t; assert.strictEqual(n, 8, 'read a few at a time: ' + n); assert.strictEqual(F.tend(3), 0, 'then nothing left');
  const row = s => db.prepare('SELECT made_year, movement, movement_by FROM works WHERE slug=?').get(s);
  assert.deepStrictEqual(row(lilies.slug), { made_year: 1906, movement: 'impressionism', movement_by: null }); assert.strictEqual(row(hay.slug).made_year, 1891, 'a year in the title, within the life'); assert.strictEqual(row(sketch.slug).made_year, 1872);
  assert.deepStrictEqual([row(grande.slug).made_year, row(grande.slug).movement], [1884, 'post-impressionism']); assert.deepStrictEqual([row(oddw.slug).made_year, row(oddw.slug).movement], [1930, null], 'a movement the list does not know shelves nothing');
  assert.deepStrictEqual([row(photo.slug).made_year, row(photo.slug).movement], [2026, null]); assert.strictEqual(row(undated.slug).made_year, null);
  let L = F.lists(); assert.deepStrictEqual(L.movements.map(m => [m.slug, m.n]), [['impressionism', 3], ['post-impressionism', 1]], JSON.stringify(L.movements));
  assert.deepStrictEqual(L.centuries.map(c => [c.name, c.n]), [['19th century', 3], ['20th century', 2], ['21st century', 1]], JSON.stringify(L.centuries)); assert(L.kinds.find(x => x.slug === 'painting').n === 4 && L.undated === 1 && L.unread === 0 && L.works === 7);
  assert(L.unsorted.some(u => u.name === 'Vorticism of the North'), 'and it is named, so the list can be grown on purpose');
  // by hand, and it stays
  F.setMovement(lilies.id, 'Post-Impressionism'); db.prepare("UPDATE artists SET movement='Realism' WHERE id=?").run(monet); F.again.artist(monet); while (F.tend(10));
  assert.deepStrictEqual([row(lilies.slug).movement, row(lilies.slug).movement_by, row(hay.slug).movement], ['post-impressionism', 'hand', 'realism'], 'placed by hand it stays; the others follow the artist');
  db.prepare("UPDATE artists SET movement='Impressionism' WHERE id=?").run(monet); F.again.artist(monet); F.setMovement(lilies.id, null); F.again.work(lilies.id); while (F.tend(10)); assert.strictEqual(row(lilies.slug).movement, 'impressionism');
  // 3. the addresses
  let r = await get('/art/movement/impressionism'); assert.strictEqual(r.status, 200); assert(/<h1>Impressionism works<\/h1>|<h1>Impressionist works<\/h1>/.test(r.body), 'named');
  const order = b => [...b.matchAll(/class="fct-t"[^>]*>[\s\S]*?<b>([^<]+)<\/b>/g)].map(m => m[1]);
  assert.deepStrictEqual(order(r.body), ['A Study', 'Haystacks, 1891', 'Water Lilies'], 'in the order they were made: ' + order(r.body)); assert(!r.body.includes('Not On View'), 'a work not on view is on no shelf');
  assert(/about 1867 to 1886/.test(r.body) && /shelved by its artist’s movement unless it has been placed by hand/.test(r.body), 'the page says how a work came to be here');
  r = await get('/art/works?kind=painting&movement=impressionism&from=1890&to=1910'); assert.deepStrictEqual(order(r.body), ['Haystacks, 1891', 'Water Lilies']); assert(/Impressionist paintings, 1890 to 1910/.test(r.body));
  assert(r.body.includes('href="/art/works?movement=impressionism&amp;from=1890&amp;to=1910"'), 'a cut that is on is taken off by pressing it');
  r = await get('/art/kind/drawing'); assert.deepStrictEqual(order(r.body), ['A Study']); r = await get('/art/century/19'); assert.deepStrictEqual(order(r.body), ['A Study', 'La Grande Jatte', 'Haystacks, 1891']);
  r = await get('/art/works'); if (process.env.DUMP) fs.writeFileSync(process.env.DUMP, r.body); assert(/Every work/.test(r.body) && /7 works/.test(r.body) && order(r.body).slice(-1)[0] === 'No Date on It' && /1 has no date the house can read yet; it comes last/.test(r.body), 'every work, the undated last, and said');
  r = await get('/art/works?artist=georges-seurat'); assert.deepStrictEqual(order(r.body), ['La Grande Jatte']); assert(/Works by Georges Seurat/.test(r.body) && r.body.includes('href="/art/georges-seurat"'));
  r = await get('/art/works?kind=textile&movement=baroque'); assert(r.status === 200 && /Nothing on view fits all of that/.test(r.body), 'an empty shelf says so, in words');
  r = await get('/art/claude-monet'); assert.strictEqual(r.status, 200, 'the artist’s own page is still the artist’s'); r = await get('/art/movement/no-such'); assert(r.status === 404 || r.status === 200 && !/fct-g/.test(r.body), 'an unknown movement is not a shelf');
  assert.deepStrictEqual(FX.parse('impressionist paintings 1890s'), { movement: 'impressionism', kind: 'painting', from: 1890, to: 1899 }); assert.strictEqual(FX.parse('monet water lilies'), null, 'a subject or a name is a search, not a shelf'); assert.strictEqual(FX.parse('1874'), null);
  r = await get('/find?q=' + encodeURIComponent('impressionist paintings 1890s')); assert(r.status === 200 && r.body.includes('href="/art/works?kind=painting&amp;movement=impressionism&amp;from=1890&amp;to=1899"') && /Impressionist paintings, 1890 to 1899<i>1<\/i>/.test(r.body), 'Find offers the shelf, by its name and count');
  r = await get('/find?q=' + encodeURIComponent('baroque textiles')); assert(!/A shelf/.test(r.body), 'an empty shelf is not offered');
  r = await get('/art'); assert(r.body.includes('href="/art/works"'), 'the hall leads to the shelves');
  // 4. the API
  let j = JSON.parse((await get('/api/v1/categories')).body); assert(j.works === 7 && j.movements.find(m => m.slug === 'impressionism').works === 3 && j.kinds.find(x => x.slug === 'painting').works === 4 && j.centuries.length === 3 && /\/art\/movement\/impressionism$/.test(j.movements[0].page));
  j = JSON.parse((await get('/api/v1/works?movement=Impressionist&kind=painting')).body); assert.deepStrictEqual(j.works.map(w => [w.title, w.year, w.artist]), [['Haystacks, 1891', 1891, 'Claude Monet'], ['Water Lilies', 1906, 'Claude Monet']], JSON.stringify(j.works)); assert(j.total === 2 && j.cuts.movement === 'impressionism' && /^WM\./.test(j.works[0].id));
  j = JSON.parse((await get('/api/v1/works?from=1880&to=1889')).body); assert.deepStrictEqual(j.works.map(w => w.title), ['La Grande Jatte']);
  j = JSON.parse((await get('/api/v1/artists?movement=post-impressionism')).body); assert.deepStrictEqual(j.artists.map(a => [a.name, a.works]), [['Georges Seurat', 1]]);
  j = JSON.parse((await get('/api/v1/works?limit=2')).body); assert(Array.isArray(j.works), 'the plain search still answers');
  // 5. where the original is kept (8 Dec): read from the catalogue's row for the house's own copy
  db.prepare("INSERT INTO keepers (qid, name, city, country) VALUES ('Q239303','Art Institute of Chicago','Chicago','United States'), ('Q160236','Metropolitan Museum of Art','New York','United States')").run();
  const cat = db.prepare('INSERT INTO catalogue (artist_id, qid, title, year, image, collection, collection_qid) VALUES (?,?,?,?,?,?,?)');
  cat.run(seurat, 'Q1', 'A Sunday on La Grande Jatte', 1884, 'Grande Jatte.jpg', 'Art Institute of Chicago', 'Q239303'); cat.run(monet, 'Q2', 'Stacks of Wheat', 1891, 'Hay stacks.jpg', 'Art Institute of Chicago', 'Q239303'); cat.run(monet, 'Q3', 'Undated Thing', 1899, 'No date.jpg', 'Metropolitan Museum of Art', 'Q160236');
  const src = db.prepare('UPDATE works SET source_url=? WHERE id=?'); src.run('https://commons.wikimedia.org/wiki/File:Grande_Jatte.jpg', grande.id); src.run('https://commons.wikimedia.org/wiki/File:Hay_stacks.jpg', hay.id); src.run('https://commons.wikimedia.org/wiki/File:No_date.jpg', undated.id);
  assert.strictEqual(F.tend(50), 0, 'nothing is read again until it is asked for'); F.again.artist(seurat); F.again.artist(monet); F.again.work(undated.id); while (F.tend(10));
  assert.deepStrictEqual([grande, hay, lilies, photo].map(w => db.prepare('SELECT keeper_qid FROM works WHERE id=?').get(w.id).keeper_qid), ['Q239303', 'Q239303', null, null], 'a work knows where its original is kept; one the catalogue does not place says nothing');
  assert.deepStrictEqual([row(undated.slug).made_year, row(hay.slug).made_year], [1899, 1891], 'a work with no date of its own takes the catalogue’s; its own stays');
  L = F.lists(); assert.deepStrictEqual(L.keepers.map(x => [x.name, x.n]), [['Art Institute of Chicago', 2], ['Metropolitan Museum of Art', 1]]); assert.deepStrictEqual(L.kept, { collections: 2, works: 3 });
  r = await get('/art/kept/Q239303'); assert.strictEqual(r.status, 200); assert.deepStrictEqual(order(r.body), ['La Grande Jatte', 'Haystacks, 1891']); assert(/<h1>Works whose originals are kept in the Art Institute of Chicago<\/h1>/.test(r.body) && FX.titleOf({ kind: 'painting', from: 1880, to: 1889, kept: { name: 'Tate' } }) === 'Paintings, 1880 to 1889, whose originals are kept in Tate', 'named: ' + (r.body.match(/<h1>[^<]*/) || [])[0]);
  assert(/Art Institute of Chicago has no part in this page/.test(r.body) && r.body.includes('href="/art/visit/Q239303"'), 'it says whose page this is, and leads to the visit');
  r = await get('/art/works?kind=painting&movement=impressionism&kept=Q239303'); assert.deepStrictEqual(order(r.body), ['Haystacks, 1891'], 'with the other cuts'); assert(r.body.includes('href="/art/works?kind=painting&amp;movement=impressionism"'), 'and taken off by pressing it');
  r = await get('/art/works'); assert(/Original kept in/.test(r.body) && r.body.includes('href="/art/kept/Q239303"') && /All 2<\/a>/.test(r.body), 'the shelves offer the collections');
  r = await get('/art/kept/Q999'); assert.strictEqual(r.status, 404, 'a collection the house does not know is not a shelf'); r = await get('/art/kept/drop'); assert.strictEqual(r.status, 404);
  j = JSON.parse((await get('/api/v1/works?kept=Q239303')).body); assert.deepStrictEqual(j.works.map(w => [w.title, w.original_kept_in]), [['La Grande Jatte', 'Q239303'], ['Haystacks, 1891', 'Q239303']]); assert.strictEqual(j.cuts.kept, 'Q239303');
  j = JSON.parse((await get('/api/v1/categories')).body); assert(j.kept.collections === 2 && j.kept.top[0].id === 'Q239303' && j.kept.top[0].works === 2 && /no collection named here has any part/.test(j.note));
  srv.close(); console.log('facets: hold');
})().catch(e => { console.error(e); process.exit(1); });
