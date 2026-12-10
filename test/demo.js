// The demonstration (#391): the Studio shows how a work is licensed without a charge.
//   1. Off by default: the Studio's own browser goes to Stripe like anyone.
//   2. The switch is the Studio's: a stranger is shown the Studio's door, and cannot turn it on.
//   3. On: a license from that browser asks Stripe for nothing, is granted at once, lasts a day, takes no number.
//   4. It is marked: no statement counts it, the money check names it, and the register's line is its own kind.
//   5. A mark without the Studio's sign-in, or a forged one, pays as always.
//   6. A print is never demonstrated. Off again, the browser pays. The Studio can end what is in force.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http'); const sharp = require('sharp');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-dmo-'));
  const stripeClient = require('stripe')('sk_test_dummy'); let asked = 0;
  stripeClient.checkout.sessions.create = async o => { asked++; return { id: 'cs_test_' + asked, ...o, url: 'https://checkout.stripe.test/' + asked, payment_status: 'unpaid' }; };
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'dmo', noTimers: true, vaultNow: true, stripeClient, realMoneyOnly: true });
  const { db } = app.locals; const srv = http.createServer(app); await new Promise(r => srv.listen(0, r)); const B = `http://127.0.0.1:${srv.address().port}`;
  const house = db.prepare('SELECT id FROM makers ORDER BY id LIMIT 1').get().id;
  const f = path.join(dir, 'a.jpg'); await sharp(path.join(__dirname, 'fixture.jpg')).resize({ width: 6100, height: 4100, fit: 'fill' }).jpeg({ quality: 70 }).toFile(f);
  const w = await app.locals.registerWork({ file: f, title: 'Harbor at Dusk', originalName: 'a.jpg', makerId: house, kind: 'photograph' });
  db.prepare("UPDATE works SET status='held', taken_at='2024-06-01' WHERE id=?").run(w.id);
  const slug = db.prepare('SELECT slug FROM works WHERE id=?').get(w.id).slug;
  const jarOf = r => (r.headers.getSetCookie ? r.headers.getSetCookie() : []).map(c => c.split(';')[0]);
  const merge = (a, b) => { const m = {}; for (const c of [...String(a || '').split('; ').filter(Boolean), ...b]) { const i = c.indexOf('='); m[c.slice(0, i)] = c.slice(i + 1); } return Object.entries(m).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join('; '); };
  const post = async (u, body, cookie) => { const r = await fetch(B + u, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', ...(cookie ? { cookie } : {}) }, body: new URLSearchParams(body).toString() }); return { status: r.status, loc: r.headers.get('location'), set: jarOf(r), body: await r.text() }; };
  const get = async (u, cookie) => { const r = await fetch(B + u, { redirect: 'manual', headers: cookie ? { cookie } : {} }); return { status: r.status, loc: r.headers.get('location'), body: await r.text() }; };
  const use = 'commercial';
  const buy = cookie => post('/buy/' + slug, { use }, cookie);
  const last = () => db.prepare('SELECT ref, status, money, collector_no, ends_at, stripe_session, licensee_name, download_token, price_cents FROM licenses ORDER BY id DESC LIMIT 1').get();

  // 1
  let r = await post('/studio/login', { password: 'pw' }); let studio = merge('', r.set); assert(/wm_s=/.test(studio), 'the Studio is signed in');
  r = await buy(studio); assert(asked === 1 && /checkout\.stripe\.test/.test(r.loc || r.body), 'off by default: Stripe is asked: ' + r.status + ' ' + r.loc);
  assert.strictEqual(last().status, 'awaiting_payment');
  // 2
  r = await get('/studio/demo'); assert(r.status === 302 && r.loc === '/studio/login', 'a stranger is shown the Studio’s door');
  r = await post('/studio/demo', { on: 1 }); assert(r.status === 302 && r.loc === '/studio/login' && !r.set.some(c => /^wm_demo=./.test(c)), 'and cannot turn it on');
  r = await get('/studio/demo', studio); assert(r.status === 200 && /Off\. Turn it on/.test(r.body) && /None yet/.test(r.body));
  // 3
  r = await post('/studio/demo', { on: 1 }, studio); const mark = r.set.find(c => /^wm_demo=/.test(c)); assert(mark, 'the mark is set'); const demo = merge(studio, r.set);
  r = await get('/studio/demo', demo); assert(/On, in this browser, for another \d+ minutes/.test(r.body), 'the page says it is on');
  r = await buy(demo); let l = last();
  assert(asked === 1, 'Stripe is asked for nothing'); assert(r.status === 303 && r.loc === `/thanks/${l.ref}?k=${l.download_token}`, 'straight to the thanks: ' + r.status + ' ' + r.loc);
  assert(l.status === 'active' && l.money === 'demo' && l.collector_no == null && l.stripe_session == null && l.licensee_name === 'A demonstration', 'granted, marked, no number: ' + JSON.stringify(l));
  const hrs = (new Date(l.ends_at) - Date.now()) / 36e5; assert(hrs > 23 && hrs <= 24, 'it lasts a day: ' + hrs);
  r = await get(r.loc, demo); assert.strictEqual(r.status, 200, 'the thanks page opens');
  // 4
  const st = app.locals.payouts.statement(db.prepare('SELECT * FROM makers WHERE id=?').get(house)); assert.strictEqual(st.licensed.n, 0, 'no statement counts it');
  const loose = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'dmo', noTimers: true, vaultNow: true, stripeClient, realMoneyOnly: false });
  assert.strictEqual(loose.locals.payouts.statement(db.prepare('SELECT * FROM makers WHERE id=?').get(house)).licensed.n, 0, 'nor on a house that counts test money');
  const led = db.prepare('SELECT type, data FROM ledger WHERE subject=? ORDER BY seq').all(l.ref).map(e => [e.type, JSON.parse(e.data || '{}')]);
  assert(led.some(([t, d]) => t === 'license.demonstration' && d.paid === false) && !led.some(([t]) => t === 'license.granted' || t === 'license.checkout'), 'the register’s line is its own kind: ' + led.map(e => e[0]));
  r = await get('/studio/payouts/check', demo); assert(r.status === 200 && /A demonstration by the Studio/.test(r.body), 'the money check names it');
  r = await get('/studio/demo', demo); assert(r.body.includes('Harbor at Dusk') && /In force until/.test(r.body), 'the desk lists it');
  // 5
  const before = asked;
  r = await buy(mark); assert(asked === before + 1 && last().status === 'awaiting_payment', 'the mark without the Studio’s sign-in pays');
  r = await buy(merge(studio, ['wm_demo=' + (Date.now() + 36e5) + '.deadbeef'])); assert(asked === before + 2 && last().money == null, 'a forged mark pays');
  r = await buy(merge(studio, ['wm_demo=' + mark.slice(8).replace(/^\d+/, String(Date.now() + 9e8))])); assert(asked === before + 3, 'a mark with its hour changed pays');
  // 6
  const pr = db.prepare("SELECT key FROM uses WHERE maker_id=? AND kind='print' LIMIT 1").get(house);
  if (pr) { const n = db.prepare("SELECT COUNT(*) n FROM licenses WHERE money='demo'").get().n; await post('/buy/' + slug, { use: pr.key }, demo); assert.strictEqual(db.prepare("SELECT COUNT(*) n FROM licenses WHERE money='demo'").get().n, n, 'a print is never demonstrated'); }
  r = await post('/studio/demo/end', {}, demo); assert.strictEqual(db.prepare('SELECT status FROM licenses WHERE ref=?').get(l.ref).status, 'expired', 'the Studio ends what is in force');
  r = await post('/studio/demo', { off: 1 }, demo); const off = merge(demo, r.set.map(c => c.replace(/^wm_demo=.*/, 'wm_demo=')));
  const a2 = asked; r = await buy(off); assert(asked === a2 + 1, 'off again, the browser pays');
  srv.close(); console.log('demo: ok'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
