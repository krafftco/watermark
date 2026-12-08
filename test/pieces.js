// One catalogue across media (Will, 8 Dec: his writing is "a part of my catalogue"). A written piece published on
// Studios is a work in its maker's catalogue. What holds:
//   1. a piece is taken with the pictures' run: an entry, an accession number, a fingerprint, a line in the register;
//   2. its lead picture is the work the house already holds; its maker is the author named, else the house's;
//   3. its words are kept and never served: not on its entry, nor through the Library or the reading room;
//   4. a revision keeps the earlier words and fingerprint; a second run of the same words changes nothing;
//   5. a placeholder, a picture story with no words and a piece from before PIECES_SINCE are passed over; a piece that leaves is withdrawn, its record kept;
//   6. the maker's page shows it from the house's own shelf, with no call to the magazine.
process.env.NODE_ENV = 'test'; process.env.PIECES_SINCE = '2026-12-01';
const assert = require('assert'); const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http');
const sharp = require('sharp');
const { createApp } = require('../src/app');
const { fingerprint, tidyText } = require('../src/pieces');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-pieces-'));
  const jpg = seed => sharp({ create: { width: 640 + seed, height: 480, channels: 3, background: { r: seed * 20, g: 90, b: 140 } } }).jpeg().toBuffer();
  const imgs = { 'seine-1.jpg': await jpg(1) };
  const G = 'https://studios.test/content/images/2026/12/';
  const WORDS = 'The river keeps its own hours. ' .repeat(40).trim(); const SECRET = 'heron-on-the-quai-at-first-light';
  const piece = () => ({ slug: 'the-seine', title: 'The Seine', url: 'https://studios.test/the-seine/', custom_excerpt: 'A morning on the water.', published_at: '2026-12-01T09:00:00.000Z',
    tags: [{ slug: 'travel', name: 'Travel' }], primary_author: { name: 'Wren Hale' }, authors: [{ name: 'Wren Hale' }], feature_image: G + 'size/w2000/seine-1.jpg',
    html: `<p>${WORDS}</p><p>${SECRET}</p>`, plaintext: `${WORDS}\n\n${SECRET}` });
  let posts = [piece(),
    { slug: 'placeholder-photo-essay', title: 'Placeholder photo essay', url: 'https://studios.test/p/', published_at: '2026-12-02T09:00:00.000Z', tags: [], html: `<p>${WORDS}</p>`, plaintext: WORDS },
    { slug: 'an-early-one', title: 'An Early One', url: 'https://studios.test/e/', published_at: '2026-11-30T09:00:00.000Z', tags: [], html: `<p>${WORDS}</p>`, plaintext: WORDS },
    { slug: 'a-stranger-writes', title: 'A Stranger Writes', url: 'https://studios.test/s/', published_at: '2026-12-04T09:00:00.000Z', tags: [], primary_author: { name: 'Nobody Here' }, html: `<p>${WORDS}</p>`, plaintext: WORDS },
    { slug: 'pictures-only', title: 'Pictures Only', url: 'https://studios.test/po/', published_at: '2026-12-03T09:00:00.000Z', tags: [], html: '<p>Three frames.</p>', plaintext: 'Three frames.' }];
  let calls = [];
  const fetchImpl = async url => { calls.push(String(url)); if (String(url).includes('/ghost/api/')) return { ok: true, json: async () => ({ posts }) }; const name = String(url).split('/').pop(); if (!imgs[name]) return { ok: false, status: 404 }; return { ok: true, arrayBuffer: async () => imgs[name] }; };
  process.env.GHOST_CONTENT_API = 'https://studios.test/ghost/api/content';
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'pieces', noTimers: true, vaultNow: true, fetchImpl });
  const { db } = app.locals; const srv = http.createServer(app); await new Promise(r => srv.listen(0, r)); const B = `http://127.0.0.1:${srv.address().port}`;
  const get = async u => { const r = await fetch(B + u, { redirect: 'manual' }); return { status: r.status, body: await r.text() }; };
  const wren = db.prepare("INSERT INTO makers (name, handle, email) VALUES ('Wren Hale', 'wren-hale', 'wren@example.com')").run().lastInsertRowid;
  const sync = require('../src/studios-sync').createSync({ db, registerWork: app.locals.registerWork, slugify: s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-'), log: () => {}, stageDir: dir, fetchImpl, pieces: app.locals.pieces });
  const quiet = console.log; console.log = () => {};
  try {
    // 1, 2
    let done = await sync.run(); assert(/include=tags,authors/.test(calls[0]) && /plaintext/.test(calls[0]), 'the feed is asked for authors and the words');
    assert.deepStrictEqual(done.pieces, { new: 1, revised: 0, same: 0, passed: 4, withdrawn: 0 }, JSON.stringify(done));
    const p = db.prepare('SELECT * FROM pieces WHERE slug=?').get('the-seine');
    assert(p && p.status === 'held' && p.maker_id === Number(wren), 'held under the author named');
    assert(/^WM\.2026\.T\d{4}$/.test(p.accession), 'an accession number in the house form: ' + p.accession);
    assert.strictEqual(p.sha256, fingerprint('The Seine', tidyText(`${WORDS}\n\n${SECRET}`)), 'the fingerprint is of the title and the words');
    const cover = db.prepare('SELECT slug FROM works WHERE id=?').get(p.cover_work_id); assert(cover, 'its lead picture is the work the house holds');
    const led = db.prepare("SELECT type, subject FROM ledger WHERE type LIKE 'piece.%' ORDER BY seq").all(); assert.deepStrictEqual(led.map(l => l.type), ['piece.held'], 'one line in the register');
    assert.strictEqual(db.prepare("SELECT COUNT(*) n FROM pieces").get().n, 1, 'the placeholder, the picture story, a piece from before the opening day and one by an author with no studio are not taken');
    // 3. the entry, and the words stay in
    let r = await get('/piece/the-seine'); assert.strictEqual(r.status, 200);
    assert(r.body.includes('The Seine') && r.body.includes('A morning on the water.') && r.body.includes(p.accession) && r.body.includes(p.sha256) && r.body.includes('Wren Hale'), 'the entry: title, standfirst, number, fingerprint, maker');
    assert(r.body.includes('href="https://studios.test/the-seine/"') && /Read it on Krafft Studios/.test(r.body), 'it is read where it was published');
    assert(r.body.includes(`/w/${cover.slug}`), 'the lead picture opens its own record');
    assert(!r.body.includes(SECRET) && !r.body.includes('keeps its own hours'), 'the words are not on the entry');
    for (const u of ['/library', '/library/the-seine', '/read/the-seine', '/find?q=heron']) { const x = await get(u); assert(!x.body.includes(SECRET), `the words do not come out at ${u}`); }
    assert.strictEqual(db.prepare("SELECT COUNT(*) n FROM texts WHERE slug='the-seine'").get().n, 0, 'and it is not on the shelf thirty rooms read');
    r = await get('/piece/placeholder-photo-essay'); assert.strictEqual(r.status, 404); assert(r.body.length > 200, 'a page, not a bare status');
    r = await get('/ledger'); assert(/a written piece by Wren Hale, entered the catalogue/.test(r.body), 'the register says it in words');
    // 4. the same again, then a revision
    done = await sync.run(); assert.deepStrictEqual(done.pieces, { new: 0, revised: 0, same: 1, passed: 4, withdrawn: 0 });
    posts[0] = { ...piece(), plaintext: `${WORDS}\n\n${SECRET}\n\nA line added.`, html: `<p>${WORDS}</p><p>${SECRET}</p><p>A line added.</p>` };
    done = await sync.run(); assert.strictEqual(done.pieces.revised, 1);
    const p2 = db.prepare('SELECT * FROM pieces WHERE slug=?').get('the-seine'); assert(p2.sha256 !== p.sha256 && p2.accession === p.accession && p2.revised_at, 'a new fingerprint, the same number');
    const v = db.prepare('SELECT sha256, body FROM piece_versions WHERE piece_id=?').all(p.id); assert(v.length === 1 && v[0].sha256 === p.sha256 && !/A line added/.test(v[0].body), 'the earlier words are kept with their fingerprint');
    r = await get('/piece/the-seine'); assert(/Revised/.test(r.body) && r.body.includes(p2.sha256));
    // 6. the maker's page, from the house's own shelf
    calls = []; r = await get('/m/wren-hale'); assert.strictEqual(r.status, 200); assert(r.body.includes('href="/piece/the-seine"'), 'the piece is on its maker’s page, opening its entry');
    assert(!calls.some(u => /ghost\/api/.test(u)), 'and the magazine was not called while the visitor waited');
    { const j = JSON.parse((await get('/api/v1/makers/wren-hale')).body); assert(j.roles.includes('Writer') && j.pieces.length === 1 && j.pieces[0].record === 'http://localhost/piece/the-seine' && j.pieces[0].read === 'https://studios.test/the-seine/' && j.pieces[0].id === p.accession, 'the makers\u2019 address gives another site the pieces: ' + JSON.stringify(j.pieces));
      assert('portrait' in j && Array.isArray(j.links) && !JSON.stringify(j).includes(SECRET), 'and the identity, never the words'); }
    // 5. it leaves, and returns
    const keep = posts[0]; posts = posts.slice(1); done = await sync.run(); assert.strictEqual(done.pieces.withdrawn, 1);
    r = await get('/piece/the-seine'); assert.strictEqual(r.status, 404, 'the entry closes');
    assert.strictEqual(db.prepare("SELECT status FROM pieces WHERE slug='the-seine'").get().status, 'withdrawn', 'the record is kept');
    const before = db.prepare('SELECT COUNT(*) n FROM pieces').get().n; posts = []; done = await sync.run(); assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM pieces').get().n, before, 'an empty feed changes nothing');
    posts = [keep]; done = await sync.run(); r = await get('/piece/the-seine'); assert.strictEqual(r.status, 200, 'returned, it is held again under the same number'); assert(r.body.includes(p.accession));
  } finally { console.log = quiet; srv.close(); }
  console.log('pieces: hold');
})().catch(e => { console.error(e); process.exit(1); });
