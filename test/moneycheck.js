// The money, checked against Stripe (5 Dec): each priced license is read as real, a test charge, absent from live
// Stripe, unpaid, or without a payment at all. The page reads; it changes nothing.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-mck-'));
  const asked = []; const stripeClient = require('stripe')('sk_test_dummy');
  stripeClient.checkout.sessions.retrieve = async id => { asked.push(id); if (id === 'cs_live_paid') return { id, livemode: true, payment_status: 'paid' }; if (id === 'cs_live_open') return { id, livemode: true, payment_status: 'unpaid' }; if (id === 'cs_live_down') throw Object.assign(new Error('timeout'), { code: 'api_connection_error' }); throw Object.assign(new Error('No such checkout.session'), { code: 'resource_missing', statusCode: 404 }); };
  stripeClient.paymentIntents.retrieve = async id => { asked.push(id); if (id === 'pi_live') return { id, livemode: true, status: 'succeeded' }; if (id === 'pi_test') return { id, livemode: false, status: 'succeeded' }; throw Object.assign(new Error('No such payment_intent'), { code: 'resource_missing', statusCode: 404 }); };
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'mck', noTimers: true, vaultNow: true, stripeClient, realMoneyOnly: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  db.prepare("INSERT INTO makers (handle, name, email, kind, joined_at, door) VALUES ('mira-kell','Mira Kell','m@example.com','maker',datetime('now'),'house')").run(); const mk = db.prepare("SELECT * FROM makers WHERE handle='mira-kell'").get();
  const f = path.join(dir, 'a.jpg'); await sharp({ create: { width: 900, height: 600, channels: 3, background: { r: 60, g: 110, b: 180 } } }).jpeg().toFile(f);
  const w = await app.locals.registerWork({ file: f, title: 'Low Water', originalName: 'a.jpg', makerId: mk.id }); const wid = db.prepare('SELECT id FROM works WHERE slug=?').get(w.slug).id; const use = db.prepare('SELECT id FROM uses ORDER BY id LIMIT 1').get().id;
  let n = 0; const lic = (price, session, status = 'active') => db.prepare("INSERT INTO licenses (ref, work_id, use_id, licensee_name, licensee_email, price_cents, status, starts_at, download_token, stripe_session) VALUES (?,?,?,?,?,?,?,datetime('now'),?,?)").run(`WM-2026-9000${++n}`, wid, use, 'Holder ' + n, `h${n}@example.com`, price, status, 'tok' + n, session);
  lic(10000, 'cs_live_paid'); lic(250000, 'cs_test_abc'); lic(3000, null); lic(4000, 'cs_live_gone'); lic(5000, 'cs_live_open'); lic(6000, 'pi_live'); lic(7000, 'pi_test'); lic(800, 'cs_live_down'); lic(0, 'cs_live_paid'); lic(9900, 'cs_live_paid', 'pending');
  const before = JSON.stringify(db.prepare('SELECT id, status, price_cents, stripe_session FROM licenses ORDER BY id').all());

  // (9 Dec) Before Stripe has been asked, a statement counts what has a payment on record that is not a test's by its own
  // number: not the test charge, not the grant by hand.
  const stGross = () => { const st = app.locals.payouts.statement(mk); return [st.licensed.s, st.licensed.n]; };
  assert.deepStrictEqual(stGross(), [10000 + 4000 + 5000 + 6000 + 7000 + 800, 6], 'the statement leaves out a test number and a hand grant');
  const got = await app.locals.moneyCheck.check(); const s = got.sums;
  assert.strictEqual(got.rows.length, 8, 'only licenses with a price that stand');
  assert.deepStrictEqual([s.real.n, s.real.cents], [2, 16000], 'real'); assert.deepStrictEqual([s.test.n, s.test.cents], [2, 257000], 'test charges'); assert.deepStrictEqual([s.byhand.n, s.byhand.cents], [1, 3000], 'no payment on record');
  assert.deepStrictEqual([s.absent.n, s.absent.cents], [1, 4000], 'not in live Stripe'); assert.deepStrictEqual([s.unpaid.n, s.unpaid.cents], [1, 5000], 'unpaid'); assert.deepStrictEqual([s.unknown.n, s.unknown.cents], [1, 800], 'Stripe could not be asked');
  assert(!asked.includes('cs_test_abc'), 'a test number is known by its own words; Stripe is not asked');

  const jar = {}; const go = (p, o = {}) => fetch(base + p, { redirect: 'manual', ...o, headers: { origin: base, accept: 'text/html', cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(o.headers || {}) } }).then(r => { for (const c of (r.headers.getSetCookie ? r.headers.getSetCookie() : [])) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); } return r; });
  let r = await go('/studio/payouts/check'); assert([302, 303].includes(r.status), 'the Studio alone');
  await go('/studio/login', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'password=pw' });
  r = await go('/studio/payouts/check'); const html = await r.text(); assert.strictEqual(r.status, 200); assert(/private/.test(r.headers.get('cache-control')));
  assert(html.includes('$160 across 2 licenses is real money and is what the statements count') && html.includes('$2,690 is not money and is left out of the statements'), 'the sentence: ' + (html.match(/<p class="lede">[^<]*/) || [''])[0]);
  assert(html.indexOf('A test charge</td></tr>') > 0 && html.indexOf('$2,500</td><td>A test charge') > 0 && html.indexOf('$2,500</td><td>A test charge') < html.indexOf('Real: paid in Stripe, live</td></tr>', html.indexOf('<th>Day</th>')), 'what is not real is listed first');
  assert(!/cs_live|cs_test|pi_/.test(html), 'no payment number is printed');
  r = await go('/studio/payouts'); assert((await r.text()).includes('/studio/payouts/check'), 'Pay the makers leads to the check');
  assert.strictEqual(JSON.stringify(db.prepare('SELECT id, status, price_cents, stripe_session FROM licenses ORDER BY id').all()), before, 'the page changes no license, price or payment');
  // What Stripe said is remembered, and the statement follows it: real and not-yet-known count; a test, a missing and an unpaid payment do not.
  assert.deepStrictEqual(db.prepare("SELECT money, COUNT(*) AS n FROM licenses WHERE status='active' AND price_cents>0 GROUP BY money ORDER BY money").all().map(x => [x.money, Number(x.n)]), [[null, 2], ['absent', 1], ['real', 2], ['test', 2], ['unpaid', 1]], 'what Stripe said is kept on the license');
  assert.deepStrictEqual(stGross(), [10000 + 6000 + 800, 3], 'the statement counts real money, and what could not be checked yet');
  // A hand grant that was paid another way: the Studio says so, and it counts; undone, it does not.
  assert(html.includes('It was paid outside Stripe'), 'the hand grant offers it');
  const hand = db.prepare("SELECT ref FROM licenses WHERE stripe_session IS NULL AND price_cents=3000").get().ref; const post = b => go('/studio/payouts/check/outside', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: b });
  r = await post('ref=' + hand); assert([302, 303].includes(r.status)); assert.deepStrictEqual(stGross(), [10000 + 6000 + 800 + 3000, 4], 'paid outside Stripe, it is owed');
  r = await go('/studio/payouts/check'); assert((await r.text()).includes('Real: paid outside Stripe'));
  const real = db.prepare("SELECT ref FROM licenses WHERE stripe_session='cs_test_abc'").get().ref; await post('ref=' + real); assert.strictEqual(db.prepare('SELECT money FROM licenses WHERE ref=?').get(real).money, 'test', 'a test charge cannot be called paid outside');
  await post('ref=' + hand + '&undo=1'); assert.deepStrictEqual(stGross(), [10000 + 6000 + 800, 3], 'undone');
  // A pocket's payment is real money.
  db.prepare("INSERT INTO licenses (ref, work_id, use_id, licensee_name, licensee_email, price_cents, status, starts_at, money) VALUES ('WM-2026-90099',?,?,'Pocket','p@example.com',700,'active',datetime('now'),'pocket')").run(wid, use); assert.deepStrictEqual(stGross(), [10000 + 6000 + 800 + 700, 4], 'a pocket counts');
  jar.x = ''; r = await fetch(base + '/studio/payouts/check/outside', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'ref=' + hand }); assert([302, 303].includes(r.status) && db.prepare('SELECT money FROM licenses WHERE ref=?').get(hand).money == null, 'the Studio alone');
  srv.close(); console.log('money check: holds'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
