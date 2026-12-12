// The agency's desk (12 Dec): clients, placements, creators, and people with different access.
//   1. A license is filed under a client, a campaign and a job; the list filters by client; Clients counts each.
//   2. A placement is recorded and read against its license's dates: inside, runs past, begins before.
//   3. Creators lists each artist the desk holds work from, with the desk's own note and the way to work with them again.
//   4. People: one who may look cannot file; one who may file can, on the holder's desk; one who may also name people
//      can name others but not another who may; only the holder names such a person. A stranger reaches nothing.
//   5. The file carries it all. Nothing here changes a license.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http'); const sharp = require('sharp');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-agd-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'agd', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = http.createServer(app); await new Promise(r => srv.listen(0, r)); const B = `http://127.0.0.1:${srv.address().port}`;
  const house = db.prepare('SELECT * FROM makers ORDER BY id LIMIT 1').get();
  let k = 0; const mk = async t => { const f = path.join(dir, `${++k}.jpg`); fs.writeFileSync(f, await sharp({ create: { width: 900 + k * 9, height: 600, channels: 3, noise: { type: 'gaussian', mean: 30 + k * 7, sigma: 40 } } }).jpeg().toBuffer()); const w = await app.locals.registerWork({ file: f, title: t, originalName: `${k}.jpg` }); db.prepare("UPDATE works SET status='held' WHERE id=?").run(w.id); return db.prepare('SELECT * FROM works WHERE id=?').get(w.id); };
  const a = await mk('Harbor at Dusk'), b = await mk('The Long Table');
  const use = key => db.prepare('SELECT id FROM uses WHERE maker_id=? AND key=?').get(house.id, key).id;
  const day = n => new Date(Date.now() + n * 864e5).toISOString(); const d = n => day(n).slice(0, 10);
  const lic = db.prepare('INSERT INTO licenses (ref, work_id, use_id, licensee_name, licensee_email, licensee_company, price_cents, status, starts_at, ends_at, rights) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
  lic.run('WM-2026-000301', a.id, use('commercial'), 'Dana Reyes', 'dana@agency.example', 'Reyes & Partners', 75000, 'active', day(-100), day(265), null);
  lic.run('WM-2026-000302', b.id, use('campaign'), 'Dana Reyes', 'dana@agency.example', 'Reyes & Partners', 250000, 'active', day(-300), day(20), null);
  const before = JSON.stringify(db.prepare('SELECT * FROM licenses ORDER BY id').all());
  const cookieOf = email => { const id = db.prepare("INSERT INTO buyers (customer, email, code) VALUES (?,?,?)").run('cus_' + email, email, 'c' + (++k)).lastInsertRowid; const jar = {}; app.locals.setBuyer({ cookie: (n, v) => { jar[n] = v; } }, db.prepare('SELECT * FROM buyers WHERE id=?').get(id)); return Object.entries(jar).map(([n, v]) => `${n}=${v}`).join('; '); };
  const get = async (u, cookie) => { const r = await fetch(B + u, { redirect: 'manual', headers: cookie ? { cookie } : {} }); return { status: r.status, loc: r.headers.get('location'), body: await r.text() }; };
  const post = async (u, o, cookie) => { const r = await fetch(B + u, { method: 'POST', redirect: 'manual', headers: { cookie: cookie || '', 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o).toString() }); return { status: r.status, loc: r.headers.get('location') }; };
  const dana = cookieOf('dana@agency.example'), look = cookieOf('look@agency.example'), filer = cookieOf('filer@agency.example'), lead = cookieOf('lead@agency.example'), stranger = cookieOf('x@elsewhere.example');
  const R1 = '/yours/licenses/r/WM-2026-000301', R2 = '/yours/licenses/r/WM-2026-000302';

  // 1. filed
  let r = await get(R1); assert(r.status === 302 && /^\/signin/.test(r.loc), 'signed out, the door');
  r = await get('/yours/licenses', dana); assert(/Not filed/.test(r.body) && r.body.includes(`href="${R1}"`) && /aria-label="The desk"/.test(r.body), 'each license can be opened and filed');
  await post(R1 + '/file', { client: 'Northfield', campaign: 'Spring 27', job: 'NF-0412' }, dana); await post(R2 + '/file', { client: 'Lumen <b>Goods</b>', campaign: 'Launch' }, dana);
  await post(R1 + '/file', { client: 'Northfield', campaign: 'Spring 2027', job: 'NF-0412' }, dana);
  assert.deepStrictEqual(db.prepare('SELECT client, campaign, job FROM rights_files ORDER BY ref').all(), [{ client: 'Northfield', campaign: 'Spring 2027', job: 'NF-0412' }, { client: 'Lumen b Goods /b', campaign: 'Launch', job: null }], 'filed once a license, and written as words');
  r = await get('/yours/licenses', dana); assert(/Northfield · Spring 2027 · NF-0412/.test(r.body) && r.body.includes('href="/yours/licenses?client=Northfield"'), 'said on the row, and a filter offered');
  r = await get('/yours/licenses?client=Northfield', dana); assert(r.body.includes('WM-2026-000301') && !r.body.includes('/c/WM-2026-000302'), 'the list by client');
  r = await get('/yours/licenses?view=clients', dana); assert(/<b>Northfield<\/b><span>1 in force<\/span>/.test(r.body) && /1 in force, 1 ending within 30 days/.test(r.body), 'each client counted: ' + (r.body.match(/<ul class="rgd-cl">[\s\S]*?<\/ul>/) || [])[0]);

  // 2. placements
  await post(R2 + '/place', { place: 'Instagram, paid', market: 'United States', starts: d(-10), ends: d(10) }, dana);
  await post(R2 + '/place', { place: 'The spring billboard', market: 'New York', starts: d(0), ends: d(60) }, dana);
  await post(R1 + '/place', { place: 'Home page', starts: d(-200), ends: d(30) }, dana);
  r = await post(R1 + '/place', { place: '', starts: d(1) }, dana); assert(/said=place/.test(r.loc), 'a placement says where');
  r = await post(R1 + '/place', { place: 'Backwards', starts: d(9), ends: d(1) }, dana); assert(/said=place/.test(r.loc), 'and does not end before it starts');
  assert.strictEqual(db.prepare('SELECT COUNT(*) AS n FROM rights_placements').get().n, 3);
  r = await get(R2, dana); assert(/Instagram, paid[\s\S]*?Inside the license/.test(r.body) && /The spring billboard[\s\S]*?Runs past the license/.test(r.body), 'read against the license');
  r = await get(R1, dana); assert(/Home page[\s\S]*?Begins before the license/.test(r.body), 'and from its beginning');
  r = await get('/yours/licenses?view=placements', dana); const first = r.body.indexOf('Runs past'), fine = r.body.indexOf('Inside the license'); assert(first > 0 && fine > first && /Lumen b Goods/.test(r.body), 'what is outside a license comes first');
  r = await get('/yours/licenses', dana); assert(/2 placements, 1 outside the license/.test(r.body), 'and is said on the list');
  assert(/<a class="rgd-fig" href="\/yours\/licenses"><b>2<\/b><span>in force<\/span><\/a>/.test(r.body) && /<a class="rgd-fig rgd-figw" href="\/yours\/licenses\?view=placements"><b>2<\/b><span>outside a license<\/span><\/a>/.test(r.body), 'the desk opens on its figures');
  const pid = db.prepare("SELECT id FROM rights_placements WHERE place='Home page'").get().id;

  // 3. creators
  r = await get('/yours/licenses?view=creators', dana); assert(r.body.includes(house.name) && /2 licenses, 2 in force/.test(r.body) && r.body.includes(`/brands?to=${encodeURIComponent(house.handle)}`) && /For Lumen b Goods \/b, Northfield/.test(r.body), 'each artist, what is held, and the way back to them');
  await post('/yours/licenses/creator', { maker: String(house.id), note: 'Prefers a call first.' }, dana); r = await get('/yours/licenses?view=creators', dana); assert(r.body.includes('value="Prefers a call first."'), 'the desk’s own note is kept');
  await post('/yours/licenses/creator', { maker: '999999', note: 'x' }, dana); assert.strictEqual(db.prepare('SELECT COUNT(*) AS n FROM rights_makers').get().n, 1, 'a note only on an artist the desk holds work from');

  // 4. people
  await post('/yours/licenses/share', { email: 'look@agency.example' }, dana); await post('/yours/licenses/share', { email: 'filer@agency.example', role: 'manage' }, dana); await post('/yours/licenses/share', { email: 'lead@agency.example', role: 'admin' }, dana);
  assert.deepStrictEqual(db.prepare('SELECT viewer_email, role FROM rights_shares ORDER BY viewer_email').all().map(x => x.role), ['manage', 'admin', 'view']);
  const D = '?desk=dana%40agency.example';
  r = await get('/yours/licenses', look); assert(r.body.includes('WM-2026-000301') && /Northfield/.test(r.body) && !r.body.includes(`href="${R1}`), 'one who may look sees the file and is offered no way to change it');
  await post(R1 + '/file', { desk: 'dana@agency.example', client: 'Changed' }, look); await post(R1 + '/place', { desk: 'dana@agency.example', place: 'Sneaked' }, look); await post(`${R1}/place/${pid}/remove`, { desk: 'dana@agency.example' }, look);
  assert(db.prepare("SELECT client FROM rights_files WHERE ref='WM-2026-000301'").get().client === 'Northfield' && db.prepare('SELECT COUNT(*) AS n FROM rights_placements').get().n === 3, 'and cannot');
  r = await get('/yours/licenses', filer); assert(r.body.includes(`href="${R1}${D}"`), 'one who may file is offered the page');
  r = await get(R1 + D, filer); assert(/Record the placement/.test(r.body) && /Held at dana@agency\.example/.test(r.body));
  await post(R1 + '/place', { desk: 'dana@agency.example', place: 'Newsletter', starts: d(0), ends: d(5) }, filer); assert.strictEqual(db.prepare("SELECT owner_email FROM rights_placements WHERE place='Newsletter'").get().owner_email, 'dana@agency.example', 'recorded on the holder’s desk');
  await post('/yours/licenses/share', { desk: 'dana@agency.example', email: 'new@agency.example' }, filer); assert(!db.prepare("SELECT 1 AS x FROM rights_shares WHERE viewer_email='new@agency.example'").get(), 'but names no one');
  await post('/yours/licenses/share', { desk: 'dana@agency.example', email: 'new@agency.example', role: 'admin' }, lead); assert.strictEqual(db.prepare("SELECT role FROM rights_shares WHERE viewer_email='new@agency.example'").get().role, 'view', 'one who may name people names others, never as their own equal');
  await post('/yours/licenses/share', { desk: 'dana@agency.example', email: 'new@agency.example', role: 'manage' }, lead); assert.strictEqual(db.prepare("SELECT role FROM rights_shares WHERE viewer_email='new@agency.example'").get().role, 'manage', 'and changes what they may do');
  await post('/yours/licenses/share', { desk: 'dana@agency.example', email: 'lead@agency.example', undo: '1' }, lead); await post('/yours/licenses/share', { desk: 'dana@agency.example', email: 'lead@agency.example', role: 'view' }, cookieOf('new@agency.example'));
  assert.strictEqual(db.prepare("SELECT role FROM rights_shares WHERE viewer_email='lead@agency.example'").get().role, 'admin', 'only the holder changes or removes such a person');
  r = await get('/yours/licenses?view=people', lead); assert(/The desk held at dana@agency\.example/.test(r.body) && /Add them to this desk/.test(r.body) && !/<option value="admin">/.test(r.body.split('The desk held at')[1]), 'they are shown that desk’s people, and cannot offer their own level');
  r = await get('/yours/licenses?view=people', dana); assert(/May file and record placements/.test(r.body) && /<option value="admin">/.test(r.body), 'the holder sees each one’s level');
  r = await get(R1 + D, stranger); assert(r.status === 302 && r.loc === '/yours/licenses', 'a stranger reaches nothing');
  await post(R1 + '/file', { desk: 'dana@agency.example', client: 'Stolen' }, stranger); await post('/yours/licenses/share', { desk: 'dana@agency.example', email: 'x@elsewhere.example', role: 'admin' }, stranger);
  assert(db.prepare("SELECT client FROM rights_files WHERE ref='WM-2026-000301'").get().client === 'Northfield' && !db.prepare("SELECT 1 AS x FROM rights_shares WHERE viewer_email='x@elsewhere.example'").get(), 'and changes nothing');

  // 5. the file, and the licenses untouched
  r = await get('/yours/licenses.csv', dana); const line = r.body.split('\r\n').find(l => l.includes('WM-2026-000302'));
  assert(/"Client","Campaign","Job","Placements","Placements outside the license"/.test(r.body) && /"Lumen b Goods \/b","Launch","","Instagram, paid \(United States\)[^"]*\| The spring billboard \(New York\)[^"]*","1"$/.test(line), line);
  assert.strictEqual(JSON.stringify(db.prepare('SELECT * FROM licenses ORDER BY id').all()), before, 'no license was changed by any of it');
  srv.close(); console.log('agencydesk: holds');
})().catch(e => { console.error(e); process.exit(1); });
