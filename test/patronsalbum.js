// The patrons' album (6 Dec): a monthly patron is let into the maker's album for patrons, told by letter; whatever the
// maker adds reaches them; a stranger is not let in; when the patronage ends they are let out. A one-time gift lets no
// one in.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-palb-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'palb', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  const log = () => app.locals.mailLog || [];
  const jar = {}; const go = (p, o = {}) => fetch(base + p, { redirect: 'manual', ...o, headers: { origin: base, accept: 'text/html', cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(o.headers || {}) } }).then(r => { for (const c of (r.headers.getSetCookie ? r.headers.getSetCookie() : [])) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); } return r; });
  const form = o => { const b = new URLSearchParams(); for (const [k, v] of Object.entries(o)) [].concat(v).forEach(x => b.append(k, x)); return { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: b.toString() }; };
  await go('/studio/login', form({ password: 'pw' })); const r0 = await go('/account'); assert(r0.status < 400);
  const mk = db.prepare('SELECT * FROM makers ORDER BY id LIMIT 1').get(); assert(mk, 'the house maker');
  const slugs = []; for (let i = 0; i < 3; i++) { const f = path.join(dir, `a${i}.jpg`); await sharp({ create: { width: 900, height: 600, channels: 3, background: { r: 40 + i * 50, g: 110, b: 180 } } }).jpeg().toFile(f); const w = await app.locals.registerWork({ file: f, title: `Frame ${i}`, originalName: `a${i}.jpg`, makerId: mk.id }); db.prepare("UPDATE works SET status='held' WHERE slug=?").run(w.slug); slugs.push(w.slug); }
  const patron = (email, name, recurring) => { const id = Number(db.prepare("INSERT INTO patrons (maker_id, level, amount_cents, recurring, status, email, stripe_session) VALUES (?,?,?,?,'pending',?,?)").run(mk.id, 'friend', 1000, recurring, email, 'cs_' + email).lastInsertRowid); app.locals.patronEvent({ type: 'checkout.session.completed', data: { object: { id: 'cs_' + email, status: 'complete', payment_status: 'paid', subscription: recurring ? 'sub_' + id : null, metadata: { patron: String(id) }, customer_details: { email, name } } } }); return id; };

  // Ines becomes a monthly patron: the album is made, she is let in, and she has a letter with her own link.
  assert(!db.prepare('SELECT 1 FROM deliveries WHERE patrons = 1').get(), 'no album before a patron');
  const pI = patron('ines@example.com', 'Ines Vale', 1);
  const d = db.prepare('SELECT * FROM deliveries WHERE maker_id = ? AND patrons = 1').get(mk.id); assert(d, 'the patrons’ album is made'); assert.strictEqual(d.door, 'invited', 'by invitation');
  const mI = db.prepare("SELECT * FROM delivery_members WHERE delivery_id = ? AND email = 'ines@example.com'").get(d.id); assert(mI && mI.status === 'in' && mI.invited_by === 'patron', 'she is inside, as a patron');
  const inv = log().find(x => x.to === 'ines@example.com' && /You are invited/.test(x.subject)); assert(inv && inv.text.includes(`/in/${mI.token}`), 'her letter, with her own link');
  // A one-time gift lets no one in.
  patron('otto@example.com', 'Otto', 0); assert(!db.prepare("SELECT 1 FROM delivery_members WHERE delivery_id = ? AND email = 'otto@example.com'").get(d.id), 'a gift once is thanked, not let in');
  // The same patron again (a second checkout copy) is not invited twice.
  const n0 = log().filter(x => x.to === 'ines@example.com' && /You are invited/.test(x.subject)).length; app.locals.patronAlbum.inAlbum(db.prepare('SELECT * FROM patrons WHERE id=?').get(pI)); assert.strictEqual(log().filter(x => x.to === 'ines@example.com' && /You are invited/.test(x.subject)).length, n0, 'one letter');

  // The maker adds to it: it is among their albums, and the patrons are told.
  const albums = await (await go('/account/deliveries')).text(); assert(albums.includes(`For ${mk.name.split(' ')[0]}`) && albums.includes('patrons'), 'among the maker’s albums');
  const mark = log().length; let r = await go(`/account/deliveries/${d.id}/add`, form({ works: slugs.slice(0, 2), line: 'From the darkroom' })); assert([302, 303].includes(r.status));
  const told = log().slice(mark).filter(x => x.to === 'ines@example.com'); assert(told.length === 1 && /added 2 photographs/.test(told[0].text) && /From the darkroom/.test(told[0].text), 'the patron hears of it');
  // Her link opens it; a stranger with the album's address meets the door.
  r = await fetch(`${base}/in/${mI.token}`, { redirect: 'manual' }); const ck = (r.headers.getSetCookie() || []).map(c => c.split(';')[0]).join('; '); const inside = await (await fetch(base + r.headers.get('location'), { headers: { cookie: ck } })).text(); assert(inside.includes(`id="p-${slugs[0]}"`), 'she sees the photographs');
  const sh = app.locals.deliveries.shareOf(d); const door = await (await fetch(`${base}/a/${sh}`)).text(); assert(!door.includes(`id="p-${slugs[0]}"`), 'a stranger does not');
  // Her patronage ends: she is let out.
  app.locals.patronEvent({ type: 'customer.subscription.deleted', data: { object: { id: 'sub_' + pI, metadata: { patron: String(pI) } } } });
  assert.strictEqual(db.prepare("SELECT status FROM delivery_members WHERE id = ?").get(mI.id).status, 'out', 'let out when it ends');
  srv.close(); console.log('patrons album: holds'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
