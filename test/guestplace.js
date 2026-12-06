// Your albums (5 Dec): a person who is sent an album has a place to come back to. A device remembers the albums it
// opened; an address opens what was sent to it only once it is proven; a typed address opens nothing.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-gpl-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'gpl', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  const person = () => { const jar = {}; const go = (p, o = {}) => fetch(base + p, { redirect: 'manual', ...o, headers: { origin: base, accept: 'text/html', cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(o.headers || {}) } }).then(r => { for (const c of (r.headers.getSetCookie ? r.headers.getSetCookie() : [])) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); } return r; }); go.jar = jar; return go; };
  const form = o => ({ method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o).toString() });

  // The maker makes two albums: one for Ines (by her email), one for Otto.
  const studio = person(); await studio('/studio/login', form({ password: 'pw' })); await studio('/studio/accounts', form({ name: 'Mira Kell', email: 'mira@example.com' })); const mk = db.prepare("SELECT * FROM makers WHERE email='mira@example.com'").get(); assert(mk, 'the maker is opened'); await studio('/account?maker=' + mk.handle);
  const slugs = []; for (let i = 0; i < 3; i++) { const f = path.join(dir, `a${i}.jpg`); await sharp({ create: { width: 900, height: 600, channels: 3, background: { r: 40 + i * 40, g: 110, b: 180 } } }).jpeg().toFile(f); const w = await app.locals.registerWork({ file: f, title: `Frame ${i}`, originalName: `a${i}.jpg`, makerId: mk.id }); db.prepare("UPDATE works SET status='held' WHERE slug=?").run(w.slug); slugs.push(w.slug); }
  const nw = await (await studio('/account/deliveries/new')).text();
  assert(/<label><span>Open for [^<]*<i>[^<]*<\/i><\/span><select name="days"><option value="0" selected>Always<\/option>/.test(nw) && nw.indexOf('name="days"') < nw.indexOf('<details class="dvd-more">'), 'how long it stays open is asked up front, and it stays open unless told');
  const make = async (title, client, email, days) => { const body = new URLSearchParams({ title, client, email, days: String(days), size: 'large' }); for (const s of slugs) body.append('works', s); const r = await studio('/account/deliveries', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: body.toString() }); assert([302, 303].includes(r.status), 'made: ' + r.status); return db.prepare('SELECT * FROM deliveries WHERE title=?').get(title); };
  const dI = await make('The June shoot', 'Ines Vale', 'ines@example.com', 0), dO = await make('Otto at forty', 'Otto', 'otto@example.com', 30);
  assert(dI && dO && !dI.expires_at && dO.expires_at, 'one stays open, one closes: ' + JSON.stringify([dI && dI.expires_at, dO && dO.expires_at]));

  // A stranger with nothing: the room says what it is, and offers the way in.
  const anon = person(); let t = await (await anon('/yours/albums')).text();
  assert(t.includes('<h1>Your albums.</h1>') && t.includes('When someone sends you an album') && t.includes('/signin?next=%2Fyours%2Falbums') && !t.includes('The June shoot'), 'empty, plainly');
  assert(t.includes('href="/join">Start your own album</a>'), 'and the way to send one of your own');

  // Ines opens her link: the device keeps it, and the album's foot leads back.
  const ines = person(); let r = await ines(`/deliver/${dI.token}`); t = await r.text(); assert.strictEqual(r.status, 200); assert(ines.jar.wm_dv === 'd' + dI.token, 'the device keeps the album’s address'); assert(t.includes('<a href="/yours/albums">Your albums</a>'), 'the foot leads to her albums');
  if (process.env.DBG) console.log((t.match(/<figure class="dv-w"[^]{0,700}/) || ['none'])[0]);
  assert(new RegExp(`<img src="/img/${slugs[0]}/screen[^" ]*" srcset="/img/${slugs[0]}/thumb[^" ]* 600w, /img/${slugs[0]}/screen[^" ]* 1600w" sizes="[^"]+" alt="[^"]*" loading="lazy" decoding="async"`).test(t), 'a tile asks for the copy its column needs (5 Dec: the album’s scroll)'); { const css = fs.readFileSync(path.join(__dirname, '../public/style.css'), 'utf8'); assert(!/\.dvh-b\{[^}]*backdrop-filter/.test(css) && /\.dv-grid>\.dv-w[^{]*\{content-visibility:auto/.test(css), 'no blur a tile, and tiles far off are not drawn'); }
  t = await (await ines('/yours/albums')).text();
  assert(t.includes('<h2 class="gpl-h">Sent to you</h2>') && t.includes(`href="/deliver/${dI.token}"`) && t.includes('<b>The June shoot</b>') && t.includes('Mira Kell · 3 photographs') && t.includes('Kept open'), 'her album, here');
  assert(!t.includes('Otto at forty') && t.includes('remembered on this device'), 'only hers, and said to be on this device');

  // She hearts one and keeps one with her address typed: both show; the typed address opens nothing more.
  r = await ines(`/deliver/${dI.token}/${slugs[0]}/heart`, form({})); assert(r.status < 400, 'hearted ' + r.status);
  r = await ines(`/deliver/${dI.token}/${slugs[1]}/keep`, form({ email: 'ines@example.com', name: 'Ines Vale' })); assert(r.status < 400, 'kept ' + r.status);
  if (process.env.DBG) console.log(db.prepare('SELECT * FROM delivery_hearts').all(), ines.jar, r.status, r.headers.get('location'));
  t = await (await ines('/yours/albums')).text(); assert(t.includes('<h2 class="gpl-h">Hearted</h2>') && t.includes(`/img/${slugs[0]}/thumb`), 'the heart'); assert(t.includes('<h2 class="gpl-h">Kept</h2>') && t.includes(`/img/${slugs[1]}/thumb`), 'the kept');

  // Someone else types Otto's address on Ines's album (it was passed on): they are not shown what was sent to Otto.
  const other = person(); await other(`/deliver/${dI.token}`); r = await other(`/deliver/${dI.token}/${slugs[2]}/keep`, form({ email: 'otto@example.com', name: 'Not Otto' })); assert(r.status < 400);
  assert(other.jar.wm_b, 'they hold a gallery under the typed address'); assert.strictEqual(app.locals.provenEmail({ cookies: other.jar }), null, 'a typed address is not a proven one');
  t = await (await other('/yours/albums')).text(); assert(!t.includes('Otto at forty') && !t.includes(dO.token), 'a typed address opens nothing sent to it');

  // Otto proves the address (a code): on a new device, with no link, his album is there; the device that typed it is signed out.
  const otto = person();
  const signIn = async (go, email) => { let q = await go('/signin/code', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) }); assert((await q.json()).ok, 'a code is sent'); const row = db.prepare('SELECT * FROM signins WHERE email=? ORDER BY id DESC LIMIT 1').get(email); const link = require('crypto').randomBytes(24).toString('base64url'); db.prepare('UPDATE signins SET link=? WHERE id=?').run(link, row.id); q = await go(`/signin/${link}`); assert(q.status < 400, 'signed in by the link ' + q.status); };
  await signIn(otto, 'otto@example.com');
  assert.strictEqual(app.locals.provenEmail({ cookies: otto.jar }), 'otto@example.com', 'proven');
  t = await (await otto('/yours/albums')).text(); assert(t.includes('<b>Otto at forty</b>') && t.includes(`href="/deliver/${dO.token}"`) && /Open until \d+ [A-Z][a-z]+ \d{4}/.test(t), 'what was sent to his address, on a device that never had the link');
  assert(!t.includes('remembered on this device') && !t.includes('Sign in with your email'), 'nothing more to ask of him');
  assert.strictEqual(app.locals.buyerOf ? app.locals.buyerOf({ cookies: other.jar }) : null, null, 'the device that only typed his address is signed out');
  t = await (await other('/yours/albums')).text(); assert(!t.includes('Otto at forty'), 'and still sees nothing of his');

  // (6 Dec) What a person opens is kept on their account. Ansley opens two links that were passed on to her (neither
  // was sent to her address), then signs in: on a phone that never saw the links, both are there.
  const ansley = person(); await ansley(`/deliver/${dI.token}`); await ansley(`/a/${dO.share_token || app.locals.deliveries.shareOf(dO)}`);
  t = await (await ansley('/yours/albums')).text(); assert(t.includes('<b>The June shoot</b>') && t.includes('<b>Otto at forty</b>') && !t.includes('class="gpl-doors"'), 'on her device, signed out: both, and no account doors yet');
  await signIn(ansley, 'ansley@example.com'); const ab = db.prepare("SELECT id FROM buyers WHERE email='ansley@example.com'").get();
  assert.strictEqual(db.prepare('SELECT COUNT(*) AS n FROM album_opens WHERE buyer_id=?').get(ab.id).n, 2, 'the device’s albums are folded into her account at the sign-in');
  const phone = person(); await signIn(phone, 'ansley@example.com'); t = await (await phone('/yours/albums')).text();
  assert(t.includes(`href="/deliver/${dI.token}"`) && t.includes('<b>The June shoot</b>') && t.includes('<b>Otto at forty</b>') && /href="\/a\/[\w-]+"/.test(t), 'on another device, signed in: both albums, each by the door she was given');
  assert(t.includes('class="gpl-doors"') && t.includes('href="/yours"><b>Your gallery</b>') && t.includes('href="/yours/sitter"><b>Pictures of you</b>') && t.includes('href="/yours?tab=settings"><b>Settings</b>'), 'and the doors of her account');
  // Signed in, a link she opens later is on her account at once.
  const dN = await make('A third', 'Someone', 'someone@example.com', 0); r = await phone(`/deliver/${dN.token}`); t = await r.text(); assert(!t.includes('Sign in with your email</a> and this one'), 'signed in: the album does not ask her to');
  t = await (await ansley('/yours/albums')).text(); assert(t.includes('<b>A third</b>'), 'opened on the phone, there on the first device');
  // A device that only typed an address keeps nothing on that address's account.
  assert.strictEqual(db.prepare("SELECT COUNT(*) AS n FROM album_opens o JOIN buyers b ON b.id=o.buyer_id WHERE b.email='otto@example.com'").get().n, 0, 'nothing was kept for Otto by the device that typed his address');
  // Signed out, the album's foot offers the way to keep it.
  t = await (await person()(`/deliver/${dN.token}`)).text(); assert(t.includes('<a href="/signin?next=%2Fyours%2Falbums">Sign in with your email</a> and this one is kept with them'), 'the foot offers to keep it');

  // A closed album leaves the room.
  db.prepare("UPDATE deliveries SET status='closed' WHERE id=?").run(dI.id); t = await (await ines('/yours/albums')).text(); assert(!t.includes('<b>The June shoot</b>'), 'a closed album is not listed');
  // The room is on a person's menu.
  const V = require('../src/views'); assert(JSON.stringify(V.ROOMS.yours).includes('/yours/albums'), 'listed among your rooms');
  srv.close(); console.log('guest place: holds'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
