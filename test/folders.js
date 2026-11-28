// Folders (#250): a name for some of what a person saved, theirs alone. The tables and the routes: Save as it was (a
// stranger's too), into a folder, a new one by name, the covers on You, the grid, rename, take out, delete (the works
// stay saved); and that no one else, signed in or not, reads or changes a folder, by its page, by Wander or by a form.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-folders-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'folders', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  const J = () => ({});
  const go = (jar, p, o = {}) => fetch(base + p, { redirect: 'manual', ...o, headers: { origin: base, cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(o.headers || {}) } }).then(r => { for (const c of r.headers.getSetCookie ? r.headers.getSetCookie() : []) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); } return r; });
  const form = (jar, p, body, headers = {}) => go(jar, p, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers }, body: new URLSearchParams(body).toString() });
  const api = (jar, p, body) => form(jar, p, { ...body, json: '1' }, { accept: 'application/json' }).then(async r => ({ status: r.status, j: await r.json().catch(() => null) }));
  const nav = { 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document', accept: 'text/html' }; // (fetch writes its own mode; the house reads the dest too)
  db.prepare("INSERT INTO makers (handle, name, email, kind, joined_at, door) VALUES ('mk','Mira Kell','mk@example.com','maker',datetime('now'),'house')").run();
  const mk = db.prepare("SELECT * FROM makers WHERE handle='mk'").get();
  const W = [];
  for (let i = 0; i < 4; i++) {
    const f = path.join(dir, `i${i}.jpg`);
    await sharp({ create: { width: 1200, height: 900, channels: 3, background: { r: 40 + i * 40, g: 110, b: 190 - i * 30 } } }).jpeg().toFile(f);
    const w = await app.locals.registerWork({ file: f, title: `Quay ${i}`, place: 'Lisbon', originalName: `i${i}.jpg`, makerId: mk.id });
    db.prepare("UPDATE works SET status='held', stars=5, curated=1 WHERE slug=?").run(w.slug); W.push(db.prepare('SELECT id, slug FROM works WHERE slug=?').get(w.slug));
  }
  const signin = async (jar, email) => { app.locals.lastCode = null; await form(jar, '/signin/code', { email }); await form(jar, '/signin/verify', { email, code: app.locals.lastCode.code }); };
  const buyer = email => db.prepare('SELECT * FROM buyers WHERE email=?').get(email);
  const savedOf = id => db.prepare("SELECT w.slug FROM hang_works hw JOIN hangs h ON h.id=hw.hang_id JOIN works w ON w.id=hw.work_id WHERE h.buyer_id=? AND h.title='From my wandering' ORDER BY w.slug").all(id).map(r => r.slug);

  // The tables, on either engine (run with DATABASE_URL for the Postgres half).
  assert.strictEqual(Number(db.prepare('SELECT COUNT(*) AS n FROM save_folders').get().n), 0); assert.strictEqual(Number(db.prepare('SELECT COUNT(*) AS n FROM save_folder_works').get().n), 0);

  // Cole, signed in. One press saves, as it did: the wall "From my wandering", no folder.
  const cole = J(); await signin(cole, 'cole@example.com'); const cb = buyer('cole@example.com');
  let r = await api(cole, '/hang/add', { work: W[0].slug, hang: 'wander', title: 'From my wandering' }); assert.ok(r.j && r.j.ok, 'Save saves');
  assert.deepStrictEqual(savedOf(cb.id), [W[0].slug]); assert.strictEqual(Number(db.prepare('SELECT COUNT(*) AS n FROM save_folders').get().n), 0, 'a save makes no folder');
  r = await (await go(cole, `/api/folders?work=${W[0].slug}`)).json(); assert.deepStrictEqual(r.folders, [], 'no folders yet');

  // A new folder by its name; the work in it is saved as well.
  r = await api(cole, '/yours/folders/add', { work: W[1].slug, name: '  Harbours   at dusk ' }); assert.ok(r.j.ok && r.j.folder.name === 'Harbours at dusk', 'a new folder, its name tidied: ' + JSON.stringify(r.j));
  const fid = r.j.folder.id; assert.deepStrictEqual(r.j.folders, [{ id: fid, name: 'Harbours at dusk', n: 1, has: true }]);
  assert.deepStrictEqual(savedOf(cb.id), [W[0].slug, W[1].slug].sort(), 'what goes in a folder is saved too');
  r = await api(cole, '/yours/folders/add', { work: W[0].slug, folder: fid }); assert.ok(r.j.ok && r.j.folders[0].n === 2);
  r = await api(cole, '/yours/folders/add', { work: W[0].slug, folder: fid }); assert.strictEqual(r.j.folders[0].n, 2, 'twice is once');
  r = await api(cole, '/yours/folders/add', { work: W[2].slug, name: 'harbours AT dusk' }); assert.strictEqual(r.j.folder.id, fid, 'the same name is the same folder');
  r = await api(cole, '/yours/folders/add', { work: W[2].slug, name: '   ' }); assert.strictEqual(r.status, 400, 'a folder needs a name');
  r = await api(cole, '/yours/folders/add', { work: 'no-such-work', name: 'X' }); assert.strictEqual(r.status, 404);
  r = await (await go(cole, `/api/folders?work=${W[3].slug}`)).json(); assert.deepStrictEqual(r.folders, [{ id: fid, name: 'Harbours at dusk', n: 3, has: false }]);

  // You: the folder as a cover with its name and count; it opens as a grid; a square opens Wander in the folder.
  let t = await (await go(cole, '/yours')).text(); assert.ok(t.includes('Folders') && t.includes(`href="/yours/folder/${fid}"`) && t.includes('Harbours at dusk') && t.includes('3 works · private'), 'the cover on You, with name and count');
  t = await (await go(cole, '/yours?k=folders')).text(); assert.ok(t.includes(`href="/yours/folder/${fid}"`), 'the Folders chip');
  let res = await go(cole, `/yours/folder/${fid}`); t = await res.text(); assert.strictEqual(res.status, 200); assert.ok(/no-store/.test(res.headers.get('cache-control')), 'never kept by a cache');
  assert.ok(t.includes('<h1>Harbours at dusk</h1>') && t.includes('3 works') && W.slice(0, 3).every(w => t.includes(`/wander?in=folder%3A${fid}&amp;at=${w.slug}`)) && !t.includes(`at=${W[3].slug}`), 'the grid: each square opens Wander in the folder');
  res = await go(cole, `/wander?in=folder:${fid}&at=${W[1].slug}`); t = await res.text(); assert.ok(res.status === 200 && t.includes('Harbours at dusk') && t.includes(`/yours/folder/${fid}`), 'Wander in the folder, with the way back');
  r = await (await go(cole, `/api/stroll?in=folder:${fid}&n=8`)).json(); assert.deepStrictEqual(r.items.map(x => x.slug).sort(), W.slice(0, 3).map(w => w.slug).sort(), 'Wander walks the folder and only the folder'); assert.strictEqual(r.label, 'Harbours at dusk');
  assert.ok(app.locals.walk.list(`folder:${fid}`) === null, 'the set is never answered without its owner');

  // Bea, signed in, and a stranger: neither reads nor changes Cole's folder; each gets the house's own door.
  const bea = J(); await signin(bea, 'bea@example.com'); const stranger = J();
  for (const [who, jar] of [['another person', bea], ['a stranger', stranger]]) {
    res = await go(jar, `/yours/folder/${fid}`, { headers: nav }); t = res.status === 200 ? '' : await res.text();
    if (jar === stranger) assert.ok(res.status === 302 && res.headers.get('location').startsWith('/signin'), 'a stranger is shown the door to sign in');
    else { assert.strictEqual(res.status, 404, `${who} gets "not here"`); assert.ok(/<html/i.test(t) && t.length > 500, `${who} gets the house's own page, not a bare status: ${t.slice(0, 200)}`); const gone = await go(jar, '/yours/folder/999999', { headers: nav }); assert.strictEqual(gone.status, 404, 'the same answer as for a folder that never was'); }
    assert.ok(!t.includes('Harbours'), `${who} is not told its name`);
    res = await go(jar, `/wander?in=folder:${fid}`); t = await res.text(); assert.ok(!t.includes('Harbours at dusk') && !t.includes(`/yours/folder/${fid}`), `${who} in Wander gets the open Wander, not the folder`);
    r = await (await go(jar, `/api/stroll?in=folder:${fid}&n=8`)).json(); assert.ok(r.label !== 'Harbours at dusk' && !r.href, `${who}: the feed is not the folder`);
    r = await (await go(jar, `/api/folders?work=${W[0].slug}`)).json(); assert.deepStrictEqual(r.folders, [], `${who} sees none of Cole's folders`);
    for (const [p, body] of [[`/yours/folders/add`, { work: W[3].slug, folder: fid }], [`/yours/folder/${fid}/take`, { work: W[0].slug }], [`/yours/folder/${fid}/rename`, { name: 'Mine now' }], [`/yours/folder/${fid}/delete`, {}]]) {
      const a = await api(jar, p, body); assert.strictEqual(a.status, 404, `${who} cannot ${p}`); assert.ok(a.j && a.j.ok === false, 'a script is told so in the house’s shape');
      const n = await form(jar, p, body, nav); assert.strictEqual(n.status, 404); const nt = await n.text(); assert.ok(/<html/i.test(nt) && !nt.includes('Harbours'), `${who} pressing a form gets the house's own page`);
    }
    const f = db.prepare('SELECT name, buyer_id FROM save_folders WHERE id=?').get(fid); assert.ok(f && f.name === 'Harbours at dusk' && f.buyer_id === cb.id, 'untouched');
    assert.strictEqual(Number(db.prepare('SELECT COUNT(*) AS n FROM save_folder_works WHERE folder_id=?').get(fid).n), 3, 'untouched');
  }
  // What Save keeps (the wall "From my wandering", not opened to the street) is its owner's alone in Wander too.
  { const h = db.prepare("SELECT slug FROM hangs WHERE buyer_id=? AND title='From my wandering'").get(cb.id);
    for (const jar of [stranger, bea]) { const pr = await (await go(jar, `/api/stroll?in=hang:${h.slug}&n=8`)).json(); assert.ok(pr.label !== 'From my wandering' && !pr.href, 'a saved wall is not walked by anyone else'); assert.ok(!(await (await go(jar, `/wander?in=hang:${h.slug}`)).text()).includes(`/hang/${h.slug}`), 'nor opened as a set'); }
    const mine = await (await go(cole, `/api/stroll?in=hang:${h.slug}&n=8`)).json(); assert.ok(mine.label === 'From my wandering' && mine.items.length === 3, 'its owner walks it');
    db.prepare('UPDATE hangs SET public=1 WHERE slug=?').run(h.slug); const open = await (await go(stranger, `/api/stroll?in=hang:${h.slug}&n=8`)).json(); assert.strictEqual(open.label, 'From my wandering', 'a wall opened to the street is walked by anyone, as before'); db.prepare('UPDATE hangs SET public=0 WHERE slug=?').run(h.slug); app.locals.walk.forget(`hang:${h.slug}`); }
  // Bea's own folder of the same name is her own.
  r = await api(bea, '/yours/folders/add', { work: W[3].slug, name: 'Harbours at dusk' }); assert.ok(r.j.ok && r.j.folder.id !== fid, 'the same name, another person, another folder');
  t = await (await go(bea, '/yours')).text(); assert.ok(!t.includes(`/yours/folder/${fid}"`), 'You shows only one’s own');
  // Nothing public: no page of the house, and no public list, names a folder.
  for (const p of ['/', '/hangs', '/collection', `/w/${W[0].slug}`, `/m/mk`, '/api/v1/works?limit=5', `/g/${cb.code}`]) { t = await (await go(stranger, p)).text(); assert.ok(!t.includes('Harbours at dusk') && !t.includes('/yours/folder/'), `${p} says nothing of a folder`); }

  // Rename, take a work out (it stays saved), delete the folder (the works stay saved).
  res = await form(cole, `/yours/folder/${fid}/rename`, { name: 'Quays' }); assert.strictEqual(res.headers.get('location'), `/yours/folder/${fid}`);
  t = await (await go(cole, `/yours/folder/${fid}`)).text(); assert.ok(t.includes('<h1>Quays</h1>'), 'renamed');
  await form(cole, `/yours/folder/${fid}/rename`, { name: '  ' }); assert.strictEqual(db.prepare('SELECT name FROM save_folders WHERE id=?').get(fid).name, 'Quays', 'an empty name changes nothing');
  r = await api(cole, `/yours/folder/${fid}/take`, { work: W[0].slug }); assert.ok(r.j.ok && r.j.folders[0].n === 2 && r.j.folders[0].has === false, 'taken out');
  assert.ok(savedOf(cb.id).includes(W[0].slug), 'a work taken out stays saved');
  res = await form(cole, `/yours/folder/${fid}/delete`, {}); assert.strictEqual(res.headers.get('location'), '/yours?k=folders');
  assert.strictEqual(Number(db.prepare('SELECT COUNT(*) AS n FROM save_folders WHERE id=?').get(fid).n), 0); assert.strictEqual(Number(db.prepare('SELECT COUNT(*) AS n FROM save_folder_works WHERE folder_id=?').get(fid).n), 0);
  assert.deepStrictEqual(savedOf(cb.id), W.slice(0, 3).map(w => w.slug).sort(), 'the folder is gone; the works stay saved');
  assert.strictEqual((await go(cole, `/yours/folder/${fid}`, { headers: nav })).status, 404, 'a deleted folder is not here');

  // A stranger saves and makes a folder without signing in (a row of their own, by a cookie), as Save has always worked.
  const dana = J();
  r = await api(dana, '/hang/add', { work: W[0].slug, hang: 'wander', title: 'From my wandering' }); assert.ok(r.j.ok && dana.wm_b, 'a stranger’s save is kept under a cookie');
  r = await api(dana, '/yours/folders/add', { work: W[1].slug, name: 'Blue' }); assert.ok(r.j.ok); const dfid = r.j.folder.id;
  assert.strictEqual((await go(dana, `/yours/folder/${dfid}`)).status, 200, 'the stranger opens their own folder');
  // Signing in to a new address: the same row becomes the account, with everything on it.
  await signin(dana, 'dana@example.com'); const db1 = buyer('dana@example.com');
  assert.deepStrictEqual(savedOf(db1.id), [W[0].slug, W[1].slug].sort(), 'the saves are kept through sign-in'); assert.strictEqual((await go(dana, `/yours/folder/${dfid}`)).status, 200, 'and the folder');
  // Signing in to an account that already was: the stranger's saves and folders are carried into it.
  const eve = J(); await signin(eve, 'eve@example.com'); const eb = buyer('eve@example.com');
  await api(eve, '/hang/add', { work: W[3].slug, hang: 'wander', title: 'From my wandering' }); r = await api(eve, '/yours/folders/add', { work: W[3].slug, name: 'Blue' }); const efid = r.j.folder.id;
  const phone = J(); // Eve on another device, not signed in
  await api(phone, '/hang/add', { work: W[0].slug, hang: 'wander', title: 'From my wandering' });
  await api(phone, '/yours/folders/add', { work: W[1].slug, name: 'blue' }); r = await api(phone, '/yours/folders/add', { work: W[2].slug, name: 'Green' }); const gfid = r.j.folder.id;
  await signin(phone, 'eve@example.com');
  assert.deepStrictEqual(savedOf(eb.id), W.map(w => w.slug).sort(), 'the stranger’s saves are laid onto the account’s own');
  assert.strictEqual(Number(db.prepare("SELECT COUNT(*) AS n FROM hangs WHERE buyer_id=? AND title='From my wandering'").get(eb.id).n), 1, 'one wall, not two');
  r = await (await go(phone, `/api/folders?work=${W[1].slug}`)).json();
  assert.deepStrictEqual(r.folders.map(f => [f.id, f.name, f.n, f.has]).sort((a, z) => a[0] - z[0]), [[efid, 'Blue', 2, true], [gfid, 'Green', 1, false]].sort((a, z) => a[0] - z[0]), 'folders carried; the same name joined: ' + JSON.stringify(r.folders));
  assert.strictEqual(Number(db.prepare('SELECT COUNT(*) AS n FROM save_folders WHERE buyer_id NOT IN (SELECT id FROM buyers WHERE email IS NOT NULL)').get().n), 0, 'nothing left behind on the stranger’s row');

  srv.close(); if (app.locals.close) try { app.locals.close(); } catch (e) { /* */ }
  console.log('ok: folders: save as it was, into a folder, covers, grid, Wander, rename, take out, delete; private to their owner; carried through sign-in');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
