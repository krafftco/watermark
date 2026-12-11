// An album for looking and choosing (10 Dec, Will): a client delivery is not a gift. Nothing is handed over, nothing is
// licensed, nothing says gift or asks for thanks; people look, heart and ask to license. The maker may give it over, and take it back.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-prf-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'prf', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  const log = () => app.locals.mailLog || []; let mark = 0; const sent = { get list() { return log().slice(mark); } }; const clear = () => { mark = log().length; };
  const jar = {}; const go = (p, o = {}) => fetch(base + p, { redirect: 'manual', ...o, headers: { origin: base, accept: 'text/html', cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(o.headers || {}) } }).then(r => { for (const c of (r.headers.getSetCookie ? r.headers.getSetCookie() : [])) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); } return r; });
  const form = o => { const b = new URLSearchParams(); for (const [k, v] of Object.entries(o)) [].concat(v).forEach(x => b.append(k, x)); return { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: b.toString() }; };
  await go('/studio/login', form({ password: 'pw' })); await go('/studio/accounts', form({ name: 'Mira Kell', email: 'mira@example.com' })); const mk = db.prepare("SELECT * FROM makers WHERE email='mira@example.com'").get(); await go('/account?maker=' + mk.handle);
  const slugs = []; for (let i = 0; i < 6; i++) { const f = path.join(dir, `a${i}.jpg`); await sharp({ create: { width: 900, height: 600, channels: 3, background: { r: 30 + i * 30, g: 110, b: 180 } } }).jpeg().toFile(f); const w = await app.locals.registerWork({ file: f, title: `Frame ${i}`, originalName: `a${i}.jpg`, makerId: mk.id }); db.prepare("UPDATE works SET status='held' WHERE slug=?").run(w.slug); slugs.push(w.slug); }


  const mailTo = e => sent.list.filter(x => x.to === e); const lic = d => db.prepare('SELECT l.ref, l.status, l.ends_at FROM delivery_works dw JOIN licenses l ON l.ref=dw.ref WHERE dw.delivery_id=?').all(d.id);
  const granted = refs => db.prepare(`SELECT COUNT(*) n FROM ledger WHERE type='license.granted' AND subject IN (${refs.map(() => '?').join(',')})`).get(...refs).n;
  const anon = (p, o = {}) => fetch(base + p, { redirect: 'manual', ...o });

  // 1. A proofs album: the letter says look and choose; nothing is licensed.
  clear(); let r = await go('/account/deliveries', form({ title: 'The office', client: 'Glenn', email: 'glenn@example.com', days: '0', size: 'large', terms: 'proofs', works: slugs.slice(0, 3) })); assert([302, 303].includes(r.status));
  await go('/account/deliveries/' + db.prepare("SELECT id FROM deliveries WHERE title='The office'").get().id); // the desk mints the shared link
  const d = db.prepare("SELECT * FROM deliveries WHERE title='The office'").get(); assert(d.share_token, 'a shared link'); const letter = mailTo('glenn@example.com')[0]; assert(letter && /look through and choose/.test(letter.text) && !/license number inside/.test(letter.text), 'the letter says what it is');
  let ls = lic(d); assert(ls.length === 3 && ls.every(l => l.status === 'proof'), 'no license is granted: ' + JSON.stringify(ls)); assert.strictEqual(granted(ls.map(l => l.ref)), 0, 'and the register has no grant');
  { const q = await (await go('/account/requests')).text(); assert(/<dt>Waiting<\/dt><dd>0<\/dd>/.test(q) && !/Delivered · Glenn/.test(q), 'nothing waits on the maker’s desk: nobody has asked'); }
  // 2. The client's page: no gift, no card, no download; look, heart, ask.
  for (const u of [`/deliver/${d.token}`, `/a/${d.share_token}`]) { const t = await (await anon(u)).text();
    assert(!/These are a gift|made for you and yours to keep|A thank-you card|class="ty /.test(t), u + ': nothing says gift, no card');
    assert(!/>Download<|all\.zip|Keep it<|data-dv-keep|dv-print/.test(t), u + ': nothing to download, keep or print');
    assert(/for you to look through/.test(t) && /ask to license any of them/.test(t) && /data-dvh/.test(t), u + ': look, heart, ask'); }
  // 3. The doors are shut, not only unlabeled.
  for (const u of [`/deliver/${d.token}/${slugs[0]}/file`, `/deliver/${d.token}/${slugs[0]}/file?full=1`, `/deliver/${d.token}/all.zip`, `/a/${d.share_token}/${slugs[0]}/file`, `/a/${d.share_token}/all.zip`]) { const x = await anon(u); assert(x.status === 403, u + ' is shut: ' + x.status); }
  r = await anon(`/deliver/${d.token}/${slugs[0]}/keep`, form({ email: 'glenn@example.com', name: 'Glenn' })); assert(r.status === 403, 'keeping is shut: ' + r.status);
  r = await anon(`/deliver/${d.token}/${slugs[0]}/ask`); assert.strictEqual(r.status, 200, 'asking to license is open');
  // 4. Photographs added later are not licensed either; saving the door keeps it proofs.
  await go(`/account/deliveries/${d.id}/add`, form({ works: [slugs[3]] })); ls = lic(d); assert(ls.length === 4 && ls.every(l => l.status === 'proof'), 'an addition is not licensed');
  await go(`/account/deliveries/${d.id}/door`, form({ door: 'link', r_download: '1', r_keep: '1' })); r = await anon(`/deliver/${d.token}/${slugs[0]}/file`); assert(r.status === 403, 'the door form does not undo it');
  // 5. The maker gives them over: each is licensed, the files open, the words change. And takes them back.
  r = await go(`/account/deliveries/${d.id}/terms`, form({ terms: 'gift' })); assert([302, 303].includes(r.status)); ls = lic(d); assert(ls.every(l => l.status === 'active'), 'given: licensed'); assert.strictEqual(granted(ls.map(l => l.ref)), 4);
  r = await anon(`/deliver/${d.token}/${slugs[0]}/file`); assert.strictEqual(r.status, 200, 'the file opens'); let t = await (await anon(`/deliver/${d.token}`)).text(); assert(/yours to keep/.test(t) && />Download</.test(t), 'the page says so');
  await go(`/account/deliveries/${d.id}/terms`, form({ terms: 'proofs' })); r = await anon(`/deliver/${d.token}/${slugs[0]}/file`); assert(r.status === 403, 'taken back: shut again'); ls = lic(d); assert(ls.every(l => l.ends_at && new Date(l.ends_at) < new Date()), 'the licenses it gave have ended');
  await go(`/account/deliveries/${d.id}/terms`, form({ terms: 'gift' })); r = await anon(`/deliver/${d.token}/${slugs[0]}/file`); assert.strictEqual(r.status, 200, 'and given again'); assert.strictEqual(granted(lic(d).map(l => l.ref)), 4, 'without a second grant');
  // 6. An album made the old way is as it was.
  await go('/account/deliveries', form({ title: 'A gift', client: 'Ansley', email: 'ansley@example.com', days: '0', size: 'large', works: slugs.slice(4, 6) })); const g = db.prepare("SELECT * FROM deliveries WHERE title='A gift'").get();
  assert(lic(g).every(l => l.status === 'active')); r = await anon(`/deliver/${g.token}/${slugs[4]}/file`); assert.strictEqual(r.status, 200); t = await (await anon(`/deliver/${g.token}`)).text(); assert(/These are a gift/.test(t) && /yours to keep/.test(t), 'a gift still reads as one');
  // 7. The setup page offers the choice, proofs first; another maker cannot change it.
  t = await (await go('/account/deliveries/new')).text(); assert(/<select name="terms"><option value="proofs" selected>/.test(t), 'the choice is on the setup page');
  await go('/studio/accounts', form({ name: 'Teo Marsh', email: 'teo@example.com' })); const tm = db.prepare("SELECT * FROM makers WHERE email='teo@example.com'").get(); await go('/account?maker=' + tm.handle);
  r = await go(`/account/deliveries/${d.id}/terms`, form({ terms: 'proofs' })); assert(r.status === 404, 'not another maker: ' + r.status); r = await anon(`/deliver/${d.token}/${slugs[0]}/file`); assert.strictEqual(r.status, 200);
  srv.close(); console.log('proofs: holds'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
