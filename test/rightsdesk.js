// The rights desk (#391): every license held at one address, in one place.
//   1. A signed-out person is shown the door, never a bare status.
//   2. The desk lists the licenses held at the signed-in address and no one else's: use, where, until, days left.
//   3. What ends within thirty days comes first and offers a renewal; what has ended says so; a print is not a license of a use.
//   4. The same list as a file, with a value that looks like a formula written as text.
//   5. The team: the holder names colleagues, who see and cannot change.
//   6. The API says where a license may run.
//   7. A brief states its channels; a license that came by a brief is on the desk.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http'); const sharp = require('sharp');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-rgd-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'rgd', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = http.createServer(app); await new Promise(r => srv.listen(0, r)); const B = `http://127.0.0.1:${srv.address().port}`;
  const house = db.prepare('SELECT id FROM makers ORDER BY id LIMIT 1').get().id;
  let k = 0; const mk = async t => { const f = path.join(dir, `${++k}.jpg`); fs.writeFileSync(f, await sharp({ create: { width: 900 + k * 9, height: 600, channels: 3, noise: { type: 'gaussian', mean: 30 + k * 7, sigma: 40 } } }).jpeg().toBuffer()); const w = await app.locals.registerWork({ file: f, title: t, originalName: `${k}.jpg`, makerId: house }); db.prepare("UPDATE works SET status='held' WHERE slug=?").run(w.slug); return db.prepare('SELECT * FROM works WHERE slug=?').get(w.slug); };
  const a = await mk('Harbor at Dusk'), b = await mk('The Long Table'), c = await mk('Winter Field'), d = await mk('=Formula Title');
  const use = key => db.prepare('SELECT id FROM uses WHERE maker_id=? AND key=?').get(house, key).id;
  const day = n => new Date(Date.now() + n * 864e5).toISOString();
  const lic = db.prepare('INSERT INTO licenses (ref, work_id, use_id, licensee_name, licensee_email, licensee_company, price_cents, status, starts_at, ends_at, rights) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
  lic.run('WM-2026-000101', a.id, use('commercial'), 'Dana Reyes', 'Dana@Lumen.example', 'Lumen Goods', 75000, 'active', day(-200), day(165), null);
  lic.run('WM-2026-000102', b.id, use('campaign'), 'Dana Reyes', 'dana@lumen.example', 'Lumen Goods', 250000, 'active', day(-350), day(12), JSON.stringify({ territory: { code: 'FR', name: 'France' }, channels: { on: ['instagram', 'tiktok'], paid: false } }));
  lic.run('WM-2026-000103', c.id, use('commercial'), 'Dana Reyes', 'dana@lumen.example', 'Lumen Goods', 75000, 'expired', day(-500), day(-135), null);
  lic.run('WM-2026-000104', d.id, use('commercial'), 'Dana Reyes', 'dana@lumen.example', 'Lumen Goods', null, 'requested', null, null, null);
  lic.run('WM-2026-000105', a.id, use('print'), 'Dana Reyes', 'dana@lumen.example', null, 40000, 'active', day(-10), null, null);
  lic.run('WM-2026-000201', a.id, use('commercial'), 'Someone Else', 'other@elsewhere.example', 'Elsewhere', 75000, 'active', day(-10), day(355), null);
  const cookieOf = email => { const id = db.prepare("INSERT INTO buyers (customer, email, code) VALUES (?,?,?)").run('cus_' + email, email, 'c' + (++k)).lastInsertRowid; const jar = {}; app.locals.setBuyer({ cookie: (n, v) => { jar[n] = v; } }, db.prepare('SELECT * FROM buyers WHERE id=?').get(id)); return Object.entries(jar).map(([n, v]) => `${n}=${encodeURIComponent(v)}`).join('; '); };
  const get = async (u, cookie) => { const r = await fetch(B + u, { redirect: 'manual', headers: cookie ? { cookie } : {} }); return { status: r.status, loc: r.headers.get('location'), type: r.headers.get('content-type'), cc: r.headers.get('cache-control'), body: await r.text() }; };
  // 1
  let r = await get('/yours/licenses'); assert(r.status === 302 && r.loc === '/signin?next=%2Fyours%2Flicenses', 'signed out, the door: ' + r.status + ' ' + r.loc);
  r = await get('/yours/licenses.csv'); assert(r.status === 302 && /^\/signin/.test(r.loc));
  // 2
  const dana = cookieOf('dana@lumen.example');
  r = await get('/yours/licenses', dana); assert.strictEqual(r.status, 200); assert(/no-store/.test(r.cc), 'never kept by a cache');
  assert(/<b>2<\/b><span>in force<\/span>/.test(r.body) && /<b>1<\/b><span>ending within 30 days<\/span>/.test(r.body) && /1 ended\. 1 waiting\./.test(r.body), 'the count: ' + (r.body.match(/<div class="rgd-figs">[\s\S]*?<\/p>/) || [])[0]);
  assert(r.body.includes('Harbor at Dusk') && r.body.includes('The Long Table') && r.body.includes('Winter Field') && !r.body.includes('WM-2026-000201') && !r.body.includes('Elsewhere'), 'its own licenses, whatever the case of the address, and no one else’s');
  assert(!r.body.includes('WM-2026-000105'), 'a print is the person’s own, not a license of a use');
  assert(/France only; online only on Instagram and TikTok; not as paid advertising/.test(r.body) && /Worldwide/.test(r.body) && /For a company/.test(r.body) && /Before an audience/.test(r.body), 'the use and where');
  // 3
  const order = [...r.body.matchAll(/href="\/c\/(WM-2026-\d+)"/g)].map(m => m[1]); assert.deepStrictEqual(order, ['WM-2026-000102', 'WM-2026-000101', 'WM-2026-000104', 'WM-2026-000103'], 'what ends soonest first, what has ended last');
  assert(/1[12] days left/.test(r.body) && /16[45] days left/.test(r.body) && /Ended [A-Z][a-z]{2} \d+, \d{4}/.test(r.body) && /Asked of the maker/.test(r.body), 'until when, said plainly');
  assert(r.body.includes(`href="/license/${b.slug}?use=campaign&amp;renews=WM-2026-000102"`) && r.body.includes(`href="/license/${c.slug}?use=commercial&amp;renews=WM-2026-000103"`) && !r.body.includes('renews=WM-2026-000101'), 'a renewal is offered where one is due, through the license’s own door');
  r = await get('/yours/licenses', cookieOf('nobody@nowhere.example')); assert(r.status === 200 && /No license is held at this address yet/.test(r.body), 'an address with none is told so');
  // 4
  r = await get('/yours/licenses.csv', dana); assert(r.status === 200 && /text\/csv/.test(r.type)); const lines = r.body.replace(/^﻿/, '').trim().split('\r\n');
  assert.strictEqual(lines.length, 5); assert(lines[0].startsWith('"Reference","Work","Maker","Use","Where","Held by","From","Until","State","Days left","Record"'));
  assert(lines[1].startsWith('"WM-2026-000102","The Long Table"') && lines[1].includes('"France only; online only on Instagram and TikTok; not as paid advertising","Lumen Goods"') && lines[1].includes('"http://localhost/c/WM-2026-000102"'), lines[1]);
  assert(lines.some(l => l.includes('"\'=Formula Title"')), 'a title that looks like a formula is text');
  // 5. the team: the holder names a colleague, who sees the desk and can change nothing
  const post = async (u, o, cookie) => { const r = await fetch(B + u, { method: 'POST', redirect: 'manual', headers: { cookie: cookie || '', 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o).toString() }); return { status: r.status, loc: r.headers.get('location') }; };
  const sam = cookieOf('sam@lumen.example');
  r = await get('/yours/licenses', sam); assert(/No license is held at this address yet/.test(r.body), 'a colleague sees nothing until named');
  r = await post('/yours/licenses/share', { email: 'not an address' }, dana); assert.strictEqual(r.loc, '/yours/licenses?view=people&said=bad'); r = await post('/yours/licenses/share', { email: 'dana@lumen.example' }, dana); assert.strictEqual(r.loc, '/yours/licenses?view=people&said=bad', 'not oneself');
  r = await post('/yours/licenses/share', { email: ' Sam@Lumen.example ' }, dana); assert.strictEqual(r.loc, '/yours/licenses?view=people'); await post('/yours/licenses/share', { email: 'sam@lumen.example' }, dana);
  assert.strictEqual(db.prepare('SELECT COUNT(*) AS n FROM rights_shares').get().n, 1, 'named once, whatever the case');
  r = await get('/yours/licenses?view=people', dana); assert(/Who works at this desk/.test(r.body) && r.body.includes('<span>sam@lumen.example<small'), 'the holder sees who is named');
  r = await get('/yours/licenses', sam); assert(r.body.includes('WM-2026-000102') && /Held at dana@lumen\.example/.test(r.body) && /You also see the desk of dana@lumen\.example/.test(r.body) && !r.body.includes('renews=WM-2026-000102') && !r.body.includes('WM-2026-000201'), 'the colleague sees the holder’s licenses, cannot renew, and sees no one else’s');
  r = await get('/yours/licenses.csv', sam); assert(r.body.includes('WM-2026-000101'), 'and may take the list');
  r = await post('/yours/licenses/share', { email: 'x@y.example' }); assert(r.status === 302 && /^\/signin/.test(r.loc), 'signed out, the door');
  r = await post('/yours/licenses/share', { email: 'sam@lumen.example', undo: '1' }, sam); assert.strictEqual(db.prepare('SELECT COUNT(*) AS n FROM rights_shares').get().n, 1, 'a colleague cannot take themselves or anyone off another’s desk by another’s name');
  r = await post('/yours/licenses/share', { email: 'sam@lumen.example', undo: '1' }, dana); r = await get('/yours/licenses', sam); assert(!r.body.includes('WM-2026-000102'), 'taken off, the desk closes');
  // 6. the API says where a license may run
  let j = await (await fetch(B + '/api/v1/licenses/WM-2026-000102')).json(); assert.deepStrictEqual([j.territory, j.channels, j.paid_placement, j.status], [{ code: 'FR', name: 'France' }, ['instagram', 'tiktok'], false, 'active']);
  j = await (await fetch(B + '/api/v1/licenses/WM-2026-000101')).json(); assert.deepStrictEqual([j.territory, j.channels, j.paid_placement], [null, null, true], 'a license that narrows nothing says so');
  r = await get('/brands'); assert(r.body.includes('href="/yours/licenses"'), 'the brands door leads to the desk');
  // 7. a brief states its channels, and a license that came by a brief is on the desk
  assert(/Which channels/.test(r.body) && r.body.includes('name="ch" value="tiktok"') && r.body.includes('name="organic"'), 'the brief asks');
  const fd = new URLSearchParams({ company: 'Lumen Goods', contact: 'Dana', email: 'dana@lumen.example', title: 'Spring portraits', body: 'Six portraits.', kinds: 'photographs', n: '6', uses: 'commercial', territory: 'world', term: '12', organic: '1' }); fd.append('ch', 'tiktok'); fd.append('ch', 'instagram'); fd.append('ch', 'myspace');
  let pr = await fetch(B + '/brands/brief', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: fd.toString() }); assert(pr.status === 302 || pr.status === 303 || pr.status === 200, 'the brief is taken: ' + pr.status);
  const br = db.prepare("SELECT * FROM briefs WHERE title='Spring portraits'").get(); assert.deepStrictEqual([br.channels, br.organic], ['tiktok,instagram', 1], 'known channels kept, an unknown one dropped');
  r = await get(`/b/${br.token}`); assert(/For a company, worldwide, for a year, not exclusively, online only on Instagram and TikTok, never as paid advertising/.test(r.body), 'said on the brief’s desk, and so in its agreement');
  const plain = new URLSearchParams({ company: 'Plain Co', email: 'p@plain.example', title: 'Plain brief', kinds: 'photographs', n: '1', uses: 'commercial', territory: 'us', term: '12' }); await fetch(B + '/brands/brief', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: plain.toString() });
  const pb = db.prepare("SELECT * FROM briefs WHERE title='Plain brief'").get(); r = await get(`/b/${pb.token}`); assert(/For a company, in the United States, for a year, not exclusively</.test(r.body.replace(/\s*<\/p>/, '<')) || /not exclusively<\/p>/.test(r.body), 'a brief that names none reads as before');
  db.prepare("UPDATE briefs SET status='done', approved_at=? WHERE id=?").run(new Date(Date.now() - 350 * 864e5).toISOString(), br.id);
  r = await get('/yours/licenses', dana); assert(r.body.includes(br.ref) && r.body.includes('Spring portraits') && /Worldwide; online only on Instagram and TikTok; not as paid advertising/.test(r.body) && r.body.includes(`href="/b/${br.token}"`), 'a license that came by a brief is on the desk, with its own desk as the record');
  assert(/<b>3<\/b><span>in force<\/span>/.test(r.body) && /<b>2<\/b><span>ending within 30 days<\/span>/.test(r.body), 'and counted: ' + (r.body.match(/<p class="rgd-n">[^<]*/) || [])[0]);
  await post('/yours/licenses/share', { email: 'sam@lumen.example' }, dana); r = await get('/yours/licenses', sam); assert(r.body.includes(br.ref) && !r.body.includes(br.token), 'a colleague sees it and is not handed the brief’s desk');
  srv.close(); console.log('rightsdesk: holds');
})().catch(e => { console.error(e); process.exit(1); });
