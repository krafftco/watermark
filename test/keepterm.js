// What an album to keep gives (10 Dec, Will: "it is giving a perpetual license, no good"): personal use, for a term the
// maker chose, said to the client; when it ends the files stop and the album stays to look at and ask from.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-kpt-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'kpt', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  const log = () => app.locals.mailLog || []; let mark = 0; const sent = { get list() { return log().slice(mark); } }; const clear = () => { mark = log().length; };
  const jar = {}; const go = (p, o = {}) => fetch(base + p, { redirect: 'manual', ...o, headers: { origin: base, accept: 'text/html', cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(o.headers || {}) } }).then(r => { for (const c of (r.headers.getSetCookie ? r.headers.getSetCookie() : [])) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); } return r; });
  const form = o => { const b = new URLSearchParams(); for (const [k, v] of Object.entries(o)) [].concat(v).forEach(x => b.append(k, x)); return { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: b.toString() }; };
  await go('/studio/login', form({ password: 'pw' })); await go('/studio/accounts', form({ name: 'Mira Kell', email: 'mira@example.com' })); const mk = db.prepare("SELECT * FROM makers WHERE email='mira@example.com'").get(); await go('/account?maker=' + mk.handle);
  const slugs = []; for (let i = 0; i < 6; i++) { const f = path.join(dir, `a${i}.jpg`); await sharp({ create: { width: 900, height: 600, channels: 3, background: { r: 30 + i * 30, g: 110, b: 180 } } }).jpeg().toFile(f); const w = await app.locals.registerWork({ file: f, title: `Frame ${i}`, originalName: `a${i}.jpg`, makerId: mk.id }); db.prepare("UPDATE works SET status='held' WHERE slug=?").run(w.slug); slugs.push(w.slug); }


  const mailTo = e => sent.list.filter(x => x.to === e); const lic = d => db.prepare('SELECT l.ref, l.status, l.ends_at FROM delivery_works dw JOIN licenses l ON l.ref=dw.ref WHERE dw.delivery_id=?').all(d.id);
  const granted = refs => db.prepare(`SELECT COUNT(*) n FROM ledger WHERE type='license.granted' AND subject IN (${refs.map(() => '?').join(',')})`).get(...refs).n;
  const anon = (p, o = {}) => fetch(base + p, { redirect: 'manual', ...o });


  const near = (iso, months, from = new Date()) => { const e = new Date(from); e.setUTCMonth(e.getUTCMonth() + months); return Math.abs(new Date(iso) - e) < 3 * 864e5; };
  const page = async d => (await anon(`/deliver/${d.token}`)).text(); const byTitle = x => db.prepare('SELECT * FROM deliveries WHERE title=?').get(x);
  // 1. To keep, for a year: personal use, with its day, said in the letter, on the page and on the maker's list.
  clear(); let r = await go('/account/deliveries', form({ title: 'A year', client: 'Glenn', email: 'glenn@example.com', days: '0', size: 'large', terms: 'gift', keep: '12', works: slugs.slice(0, 2) })); assert([302, 303].includes(r.status));
  let d = byTitle('A year'); assert.strictEqual(d.keep_months, 12); let ls = lic(d); assert(ls.every(l => l.status === 'active' && near(l.ends_at, 12)), 'licensed for a year: ' + JSON.stringify(ls));
  const letter = mailTo('glenn@example.com')[0]; assert(/yours for personal use until /.test(letter.text) && /A company's or a campaign's use is asked for/.test(letter.text), 'the letter says what it gives: ' + letter.text);
  let t = await page(d); assert(/to keep, for personal use until /.test(t) && /A company’s or a campaign’s use is asked for/.test(t), 'the page says it'); r = await anon(`/deliver/${d.token}/${slugs[0]}/file`); assert.strictEqual(r.status, 200);
  t = await (await go('/account/deliveries')).text(); assert(/To keep · personal use until /.test(t), 'the maker’s list says what each album gives');
  // 2. The year passes: the album is still there to look at and ask from; the files stop; nothing says gift.
  db.prepare("UPDATE deliveries SET created_at=datetime('now','-13 months') WHERE id=?").run(d.id); await go(`/account/deliveries/${d.id}/terms`, form({ terms: 'gift', keep: '12' }));
  for (const u of [`/deliver/${d.token}/${slugs[0]}/file`, `/deliver/${d.token}/all.zip`]) { r = await anon(u); assert(r.status === 403, u + ' has stopped: ' + r.status); }
  t = await page(d); assert(/The time to download these has ended/.test(t) && /ask to license any of them/.test(t) && !/>Download<|These are a gift|class="ty /.test(t), 'said plainly, and still open to look'); r = await anon(`/deliver/${d.token}/${slugs[0]}/ask`); assert.strictEqual(r.status, 200);
  // 3. The maker gives three years from the day it was made: the files open again.
  r = await go(`/account/deliveries/${d.id}/terms`, form({ terms: 'gift', keep: '36' })); assert(/until/.test(decodeURIComponent(r.headers.get('location')))); ls = lic(d); assert(ls.every(l => new Date(l.ends_at) > new Date()), 'extended'); r = await anon(`/deliver/${d.token}/${slugs[0]}/file`); assert.strictEqual(r.status, 200);
  // 4. Without end is a choice the maker makes, and says so.
  await go(`/account/deliveries/${d.id}/terms`, form({ terms: 'gift', keep: '0' })); d = byTitle('A year'); assert(d.keep_months == null && lic(d).every(l => l.ends_at == null)); t = await (await go('/account/deliveries')).text(); assert(/personal use, without end/.test(t));
  // 5. A proofs album licenses nothing, whatever the term says; given over later, the term applies.
  await go('/account/deliveries', form({ title: 'Proofs', client: 'Glenn', days: '0', size: 'large', terms: 'proofs', keep: '12', works: [slugs[2]] })); let p = byTitle('Proofs'); assert(lic(p).every(l => l.status === 'requested'));
  await go(`/account/deliveries/${p.id}/terms`, form({ terms: 'gift', keep: '12' })); assert(lic(p).every(l => l.status === 'active' && near(l.ends_at, 12)), 'given for a year');
  // 6. An album that closes sooner ends the license sooner.
  await go('/account/deliveries', form({ title: 'A week', client: 'Glenn', days: '7', size: 'large', terms: 'gift', keep: '120', works: [slugs[3]] })); const wk = byTitle('A week'); assert(lic(wk).every(l => Math.abs(new Date(l.ends_at) - (Date.now() + 7 * 864e5)) < 864e5), 'the album’s close comes first');
  // 7. A copy kept in someone's own gallery carries the same term, not "for good".
  await go('/account/deliveries', form({ title: 'Kept', client: 'Ansley', days: '0', size: 'large', terms: 'gift', keep: '12', works: [slugs[4]] })); const k = byTitle('Kept');
  r = await anon(`/deliver/${k.token}/${slugs[4]}/keep`, form({ email: 'ansley@example.com', name: 'Ansley' })); const kept = db.prepare("SELECT ends_at, status FROM licenses WHERE intended_use LIKE 'Kept from %' ORDER BY id DESC LIMIT 1").get(); assert(kept && kept.status === 'active' && near(kept.ends_at, 12), 'a kept copy has the term: ' + JSON.stringify(kept) + ' ' + r.status);
  // 8. A form without the choice is as it was; the use says personal in its own words; the setup page offers the term, a year first.
  await go('/account/deliveries', form({ title: 'Old form', client: 'Glenn', days: '0', size: 'large', works: [slugs[5]] })); assert(byTitle('Old form').keep_months == null && lic(byTitle('Old form')).every(l => l.status === 'active' && l.ends_at == null));
  assert(/for personal use/.test(db.prepare("SELECT description FROM uses WHERE key='delivery' AND maker_id=?").get(mk.id).description));
  t = await (await go('/account/deliveries/new')).text(); assert(/<select name="keep"><option value="12" selected>One year<\/option>/.test(t) && /<option value="0">Without end<\/option>/.test(t), 'the term is asked, a year first');
  srv.close(); console.log('keep term: holds'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
