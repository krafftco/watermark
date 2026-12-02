// A maker's groups, and an album made from one send (Will, 1 Dec: "my batches of uploads could all be delivered to
// groups"). Over HTTP as the maker: a group is made and its people added; a send in the Library offers Deliver it, and the
// new album opens with that send's photographs ticked and its name filled in; making it with a group invites each person
// by name (a letter where there is an email, a link where there is not), and the album is by invitation; inviting the
// same group again writes to no one twice; an album's people can be kept as a group; another maker sees and uses none of it.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-groups-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'groups', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  const go = (jar, p, o = {}) => fetch(base + p, { redirect: 'manual', ...o, headers: { origin: base, cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(o.headers || {}) } }).then(r => { for (const c of r.headers.getSetCookie ? r.headers.getSetCookie() : []) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); } return r; });
  const form = (jar, p, body) => go(jar, p, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: (body instanceof URLSearchParams ? body : new URLSearchParams(body)).toString() });
  const mail = to => (app.locals.mailLog || []).filter(m => m.to === to);
  const studio = {}; await form(studio, '/studio/login', { password: 'pw' });
  const join = async (name, email) => { await form(studio, '/studio/accounts', { name, email }); const inv = mail(email).find(m => /invitation/i.test(m.subject)); assert.ok(inv, 'the invitation to ' + name); const jar = {}; await go(jar, (inv.text.match(/http:\/\/localhost(\/account\/join\/[\w-]+)/) || [])[1]); return { jar, m: db.prepare('SELECT * FROM makers WHERE email=?').get(email) }; };
  const ada = await join('Ada Lens', 'ada@example.com'), bo = await join('Bo Other', 'bo@example.com');
  const work = async (M, k, title) => { const f = path.join(dir, `${M.handle}_${k}.jpg`); fs.writeFileSync(f, await sharp({ create: { width: 1800, height: 1200, channels: 3, noise: { type: 'gaussian', mean: 60 + k * 31, sigma: 40 } } }).jpeg({ quality: 88 }).toBuffer()); const w = await app.locals.registerWork({ file: f, title, makerId: M.id, originalName: path.basename(f) }); db.prepare("UPDATE works SET status='hidden' WHERE slug=?").run(w.slug); return w.slug; };
  const send = (M, label, slugs) => { const id = Number(db.prepare("INSERT INTO imports (by, purpose, maker_id, label, manifest, n, finished_at) VALUES (?,?,?,?,?,?,datetime('now'))").run('m:' + M.id, 'work', M.id, label, '[]', slugs.length).lastInsertRowid); slugs.forEach((s, i) => db.prepare("INSERT INTO arrivals (key, name, size, parts, status, outcome, slug, purpose, maker_id, import_id, by) VALUES (?,?,?,?,?,?,?,?,?,?,?)").run('k' + id + i, s + '.jpg', 900 + i, 1, 'done', 'work', s, 'work', M.id, id, 'm:' + M.id)); return id; };
  const inSend = [await work(ada.m, 1, 'Baptism one'), await work(ada.m, 2, 'Baptism two')], outside = await work(ada.m, 3, 'Another day');
  const b = send(ada.m, 'ROBINSON_BAPTISM', inSend);

  // A group is made, and its people added.
  let r = await form(ada.jar, '/account/groups', { name: 'The Robinsons' }); assert.strictEqual(r.status, 302);
  const g = db.prepare('SELECT * FROM people_groups WHERE maker_id=?').get(ada.m.id); assert.ok(g && g.name === 'The Robinsons');
  await form(ada.jar, `/account/groups/${g.id}/add`, { name: 'Sarah Robinson', email: 'Sarah@Example.com' });
  await form(ada.jar, `/account/groups/${g.id}/add`, { name: 'John Robinson', email: 'john@example.com' });
  await form(ada.jar, `/account/groups/${g.id}/add`, { name: 'Gran', phone: '+1 214 555 0100' });
  r = await form(ada.jar, `/account/groups/${g.id}/add`, { name: 'Sarah again', email: 'sarah@example.com' }); assert.ok(/already/.test(decodeURIComponent(r.headers.get('location'))), 'the same address is not added twice');
  r = await form(ada.jar, `/account/groups/${g.id}/add`, { name: 'Bad', email: 'not-an-address' }); assert.ok(/will not do/.test(decodeURIComponent(r.headers.get('location'))));
  assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM people_group_members WHERE group_id=?').get(g.id).n, 3);
  let html = await (await go(ada.jar, '/account/groups')).text(); assert.ok(/The Robinsons/.test(html) && /sarah@example\.com/.test(html) && /3 people/.test(html), 'the room shows the group and its people');
  assert.strictEqual(mail('sarah@example.com').length, 0, 'keeping a group writes to no one');

  // The send offers Deliver it; the new album has that send's photographs ticked and its name filled in.
  html = await (await go(ada.jar, `/account/table?batch=${b}`)).text(); assert.ok(html.includes(`href="/account/deliveries/new?batch=${b}"`), 'the send offers Deliver it');
  html = await (await go(ada.jar, `/account/deliveries/new?batch=${b}`)).text();
  const ticked = [...html.matchAll(/name="works" value="([^"]+)" checked/g)].map(x => x[1]).sort(); const offered = [...html.matchAll(/name="works" value="([^"]+)"/g)].map(x => x[1]);
  assert.deepStrictEqual(ticked, inSend.slice().sort(), 'the send’s photographs are ticked'); assert.ok(!offered.includes(outside), 'and only the send’s are offered');
  assert.ok(/name="title"[^>]*value="ROBINSON_BAPTISM"/.test(html), 'the album takes the send’s name'); assert.ok(new RegExp(`<option value="${g.id}">The Robinsons · 3</option>`).test(html), 'the group is offered');
  html = await (await go(ada.jar, `/account/deliveries/new?batch=${send(bo.m, 'Not yours', [await work(bo.m, 9, 'Theirs')])}`)).text(); assert.ok(!/Not yours/.test(html) && !/checked/.test(html.split('data-dv-pick')[1] || ''), 'another maker’s send ticks nothing');

  // Making it with the group: by invitation, each person invited by name, a letter where there is an email.
  const body = new URLSearchParams({ title: 'ROBINSON_BAPTISM', client: 'Sarah Robinson', email: 'sarah@example.com', door: 'link', days: '30', size: 'original', group: String(g.id) }); inSend.forEach(s => body.append('works', s));
  r = await form(ada.jar, '/account/deliveries', body); assert.strictEqual(r.status, 302, 'the album is made');
  const d = db.prepare('SELECT * FROM deliveries WHERE maker_id=? ORDER BY id DESC LIMIT 1').get(ada.m.id);
  assert.strictEqual(d.door, 'invited', 'an album with a group is by invitation'); assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM delivery_works WHERE delivery_id=?').get(d.id).n, 2);
  const inside = db.prepare("SELECT name, email, phone, status FROM delivery_members WHERE delivery_id=? ORDER BY id").all(d.id);
  assert.deepStrictEqual(inside.map(p => p.name).sort(), ['Gran', 'John Robinson', 'Sarah Robinson'], `the client and the group are inside, Sarah once (${inside.map(p => p.name)})`);
  assert.ok(mail('john@example.com').some(m => /invited/i.test(m.subject) && /\/in\//.test(m.text)), 'John has his letter and his own link');
  assert.strictEqual(mail('sarah@example.com').filter(m => /invited/i.test(m.subject)).length <= 1, true, 'Sarah is not invited twice');
  const johns = mail('john@example.com').length;
  // The same group again writes to no one twice.
  r = await form(ada.jar, `/account/deliveries/${d.id}/group`, { group: String(g.id) }); assert.ok(/already inside/.test(decodeURIComponent(r.headers.get('location'))), decodeURIComponent(r.headers.get('location')));
  assert.strictEqual(mail('john@example.com').length, johns, 'no second letter'); assert.strictEqual(db.prepare("SELECT COUNT(*) n FROM delivery_members WHERE delivery_id=?").get(d.id).n, 3);
  // An album's people kept as a group.
  r = await form(ada.jar, '/account/groups', { name: 'Baptism guests', from: String(d.id) }); const g2 = db.prepare("SELECT * FROM people_groups WHERE name='Baptism guests'").get();
  assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM people_group_members WHERE group_id=?').get(g2.id).n, 3, 'the three inside are kept');
  html = await (await go(ada.jar, `/account/deliveries/${d.id}`)).text(); assert.ok(/Invite a group/.test(html), "the album offers the groups"); assert.ok(/Keep these people as a group/.test(html), "and keeping its people");
  // Another maker sees and uses none of it.
  html = await (await go(bo.jar, '/account/groups')).text(); assert.ok(!/Robinson/.test(html) && !/sarah@example/.test(html), 'another maker does not see the group');
  assert.strictEqual((await form(bo.jar, `/account/groups/${g.id}/add`, { name: 'Intruder', email: 'x@example.com' })).status, 404);
  assert.strictEqual((await form(bo.jar, `/account/groups/${g.id}/delete`, { sure: '1' })).status, 404);
  r = await form(bo.jar, '/account/groups', { name: 'Stolen', from: String(d.id) }); assert.strictEqual(db.prepare("SELECT COUNT(*) n FROM people_group_members WHERE group_id=(SELECT id FROM people_groups WHERE name='Stolen')").get().n, 0, 'nor keep another’s album as their own group');
  // Taken out, renamed, let go (only with the box ticked).
  const gran = db.prepare("SELECT id FROM people_group_members WHERE group_id=? AND name='Gran'").get(g.id); await form(ada.jar, `/account/groups/${g.id}/remove`, { person: String(gran.id) });
  await form(ada.jar, `/account/groups/${g.id}/rename`, { name: 'Robinsons' }); assert.strictEqual(db.prepare('SELECT name FROM people_groups WHERE id=?').get(g.id).name, 'Robinsons');
  await form(ada.jar, `/account/groups/${g.id}/delete`, {}); assert.ok(db.prepare('SELECT 1 FROM people_groups WHERE id=?').get(g.id), 'not let go without the box');
  await form(ada.jar, `/account/groups/${g.id}/delete`, { sure: '1' }); assert.ok(!db.prepare('SELECT 1 FROM people_groups WHERE id=?').get(g.id) && !db.prepare('SELECT 1 FROM people_group_members WHERE group_id=?').get(g.id));
  assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM delivery_members WHERE delivery_id=?').get(d.id).n, 3, 'the album keeps its people');
  srv.close(); fs.rmSync(dir, { recursive: true, force: true });
  console.log('ok: groups are kept once and invited together; a send becomes an album in one step'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
