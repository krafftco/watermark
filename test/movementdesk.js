// The movement desk (Studio): placing artists and works on a movement, in bulk.
//   1. Studio only.
//   2. Artists with works on view and no shelf are listed, most works first; one the vocabulary knows is not.
//   3. Naming an artist's movement places every work of theirs; what the record said before is kept.
//   4. Ticked works are placed by hand and stay when the artist's shelf changes; unticked follow the artist.
//   5. Returned to the artist's own, a work follows again. Another artist's work cannot be placed from this artist's page.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http'); const sharp = require('sharp');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-mvd-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'mvd', noTimers: true, vaultNow: true });
  const { db } = app.locals; const F = app.locals.facets; const srv = http.createServer(app); await new Promise(r => srv.listen(0, r)); const B = `http://127.0.0.1:${srv.address().port}`;
  let cookie = ''; const take = r => { for (const s of (r.headers.getSetCookie ? r.headers.getSetCookie() : [])) { const kv = s.split(';')[0]; const n = kv.split('=')[0]; cookie = cookie.split('; ').filter(c => c && !c.startsWith(n + '=')).concat(kv).join('; '); } };
  const get = async (u, signed = true) => { const r = await fetch(B + u, { redirect: 'manual', headers: signed ? { cookie } : {} }); take(r); return { status: r.status, loc: r.headers.get('location'), body: await r.text() }; };
  const post = async (u, o, signed = true) => { const b = new URLSearchParams(); for (const [k, v] of Object.entries(o)) for (const x of [].concat(v)) b.append(k, x); const r = await fetch(B + u, { method: 'POST', redirect: 'manual', headers: { ...(signed ? { cookie } : {}), 'content-type': 'application/x-www-form-urlencoded' }, body: b.toString() }); if (signed) take(r); return { status: r.status, loc: r.headers.get('location') }; };
  const house = db.prepare('SELECT id FROM makers ORDER BY id LIMIT 1').get().id;
  let k = 0; const mk = async (t, artist, year) => { const f = path.join(dir, `${++k}.jpg`); fs.writeFileSync(f, await sharp({ create: { width: 900 + k * 9, height: 600, channels: 3, noise: { type: 'gaussian', mean: 30 + k * 7, sigma: 40 } } }).jpeg().toBuffer()); const w = await app.locals.registerWork({ file: f, title: t, originalName: `${k}.jpg`, makerId: house, kind: 'painting' }); db.prepare("UPDATE works SET status='held', artist_id=?, obj_made=?, facet_at=NULL WHERE slug=?").run(artist, year ? String(year) : null, w.slug); return db.prepare('SELECT * FROM works WHERE slug=?').get(w.slug); };
  const art = db.prepare('INSERT INTO artists (slug, name, sort_name, born, died, movement) VALUES (?,?,?,?,?,?)');
  const bonnard = art.run('pierre-bonnard', 'Pierre Bonnard', 'Bonnard, Pierre', 1867, 1947, 'Intimism').lastInsertRowid;
  const nobody = art.run('anon-master', 'An Unnamed Master', 'Master, Unnamed', null, null, null).lastInsertRowid;
  const monet = art.run('claude-monet', 'Claude Monet', 'Monet, Claude', 1840, 1926, 'Impressionism').lastInsertRowid;
  const b1 = await mk('The Dining Room', bonnard, 1913), b2 = await mk('Nude in the Bath', bonnard, 1936), b3 = await mk('Street Scene', bonnard, 1895);
  const n1 = await mk('A Saint', nobody, 1480); const m1 = await mk('Haystacks', monet, 1891);
  while (F.tend(10));
  const mv = w => db.prepare('SELECT movement, movement_by FROM works WHERE id=?').get(w.id);
  // 1
  let r = await get('/studio/movements', false); assert(r.status === 302 && /\/studio\/login/.test(r.loc), 'Studio only: ' + r.status); r = await post('/studio/movements/artist', { artist: 'pierre-bonnard', movement: 'impressionism' }, false); assert(r.status === 302 && /login/.test(r.loc)); assert.strictEqual(mv(b1).movement, null, 'a stranger places nothing');
  r = await post('/studio/login', { password: 'pw' }); assert(r.status === 302, 'the Studio door');
  // 2
  r = await get('/studio/movements'); assert.strictEqual(r.status, 200);
  const listed = [...r.body.matchAll(/href="\/studio\/movements\?artist=([a-z-]+)"/g)].map(m => m[1]); assert.deepStrictEqual(listed, ['pierre-bonnard', 'anon-master'], 'no shelf, most works first; Monet is placed already');
  assert(/1 of 5 works on view/.test(r.body) && />Intimism</.test(r.body) && /nothing/.test(r.body), 'the count, and what each record says');
  // 3
  r = await post('/studio/movements/artist', { artist: 'pierre-bonnard', movement: 'post-impressionism' }); assert(/^\/studio\/movements\?ok=/.test(r.loc) && /3%20works%20read%20again/.test(r.loc), r.loc);
  assert.deepStrictEqual([b1, b2, b3].map(w => mv(w).movement), ['post-impressionism', 'post-impressionism', 'post-impressionism'], 'every work of the artist is placed');
  assert.deepStrictEqual(db.prepare('SELECT movement, movement_was FROM artists WHERE id=?').get(bonnard), { movement: 'Post-Impressionism', movement_was: 'Intimism' }, 'the record’s own words are kept');
  r = await get('/art/movement/post-impressionism', false); assert(r.status === 200 && r.body.includes('The Dining Room'), 'and the public shelf has them');
  // 4
  r = await get('/studio/movements?artist=pierre-bonnard'); assert(r.body.includes('Nude in the Bath') && /The artist’s own shelf: <b>Post-Impressionism<\/b>/.test(r.body));
  r = await post('/studio/movements/works', { artist: 'pierre-bonnard', w: [String(b2.id), String(m1.id)], movement: 'expressionism' }); assert(/1%20work%20placed%20on%20Expressionism/.test(r.loc), r.loc);
  assert.deepStrictEqual([mv(b2), mv(m1).movement], [{ movement: 'expressionism', movement_by: 'hand' }, 'impressionism'], 'the ticked work is placed by hand; another artist’s work is not touched from this page');
  await post('/studio/movements/artist', { artist: 'pierre-bonnard', movement: 'impressionism' });
  assert.deepStrictEqual([b1, b2, b3].map(w => mv(w).movement), ['impressionism', 'expressionism', 'impressionism'], 'placed by hand, it stays when the artist’s shelf changes');
  assert.strictEqual(db.prepare('SELECT movement_was FROM artists WHERE id=?').get(bonnard).movement_was, 'Intimism', 'kept once, not overwritten by the correction');
  // 5
  r = await post('/studio/movements/works', { artist: 'pierre-bonnard', w: String(b2.id), movement: '' }); assert(/returned%20to%20the%20artist/.test(r.loc)); assert.deepStrictEqual(mv(b2), { movement: 'impressionism', movement_by: null }, 'returned, it follows the artist again');
  r = await post('/studio/movements/works', { artist: 'pierre-bonnard', movement: 'expressionism' }); assert(/Tick%20the%20works%20first/.test(r.loc));
  r = await post('/studio/movements/artist', { artist: 'no-such', movement: 'expressionism' }); assert(r.status === 302 && /No%20such%20artist/.test(r.loc), 'never a bare status');
  srv.close(); console.log('movementdesk: holds');
})().catch(e => { console.error(e); process.exit(1); });
