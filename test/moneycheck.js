// The money, checked against Stripe (5 Dec): each priced licence is read as real, a test charge, absent from live
// Stripe, unpaid, or without a payment at all. The page reads; it changes nothing.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-mck-'));
  const asked = []; const stripeClient = require('stripe')('sk_test_dummy');
  stripeClient.checkout.sessions.retrieve = async id => { asked.push(id); if (id === 'cs_live_paid') return { id, livemode: true, payment_status: 'paid' }; if (id === 'cs_live_open') return { id, livemode: true, payment_status: 'unpaid' }; if (id === 'cs_live_down') throw Object.assign(new Error('timeout'), { code: 'api_connection_error' }); throw Object.assign(new Error('No such checkout.session'), { code: 'resource_missing', statusCode: 404 }); };
  stripeClient.paymentIntents.retrieve = async id => { asked.push(id); if (id === 'pi_live') return { id, livemode: true, status: 'succeeded' }; if (id === 'pi_test') return { id, livemode: false, status: 'succeeded' }; throw Object.assign(new Error('No such payment_intent'), { code: 'resource_missing', statusCode: 404 }); };
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'mck', noTimers: true, vaultNow: true, stripeClient });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  db.prepare("INSERT INTO makers (handle, name, email, kind, joined_at, door) VALUES ('mira-kell','Mira Kell','m@example.com','maker',datetime('now'),'house')").run(); const mk = db.prepare("SELECT * FROM makers WHERE handle='mira-kell'").get();
  const f = path.join(dir, 'a.jpg'); await sharp({ create: { width: 900, height: 600, channels: 3, background: { r: 60, g: 110, b: 180 } } }).jpeg().toFile(f);
  const w = await app.locals.registerWork({ file: f, title: 'Low Water', originalName: 'a.jpg', makerId: mk.id }); const wid = db.prepare('SELECT id FROM works WHERE slug=?').get(w.slug).id; const use = db.prepare('SELECT id FROM uses ORDER BY id LIMIT 1').get().id;
  let n = 0; const lic = (price, session, status = 'active') => db.prepare("INSERT INTO licenses (ref, work_id, use_id, licensee_name, licensee_email, price_cents, status, starts_at, download_token, stripe_session) VALUES (?,?,?,?,?,?,?,datetime('now'),?,?)").run(`WM-2026-9000${++n}`, wid, use, 'Holder ' + n, `h${n}@example.com`, price, status, 'tok' + n, session);
  lic(10000, 'cs_live_paid'); lic(250000, 'cs_test_abc'); lic(3000, null); lic(4000, 'cs_live_gone'); lic(5000, 'cs_live_open'); lic(6000, 'pi_live'); lic(7000, 'pi_test'); lic(800, 'cs_live_down'); lic(0, 'cs_live_paid'); lic(9900, 'cs_live_paid', 'pending');
  const before = JSON.stringify(db.prepare('SELECT id, status, price_cents, stripe_session FROM licenses ORDER BY id').all());

  const got = await app.locals.moneyCheck.check(); const s = got.sums;
  assert.strictEqual(got.rows.length, 8, 'only licences with a price that stand');
  assert.deepStrictEqual([s.real.n, s.real.cents], [2, 16000], 'real'); assert.deepStrictEqual([s.test.n, s.test.cents], [2, 257000], 'test charges'); assert.deepStrictEqual([s.byhand.n, s.byhand.cents], [1, 3000], 'no payment on record');
  assert.deepStrictEqual([s.absent.n, s.absent.cents], [1, 4000], 'not in live Stripe'); assert.deepStrictEqual([s.unpaid.n, s.unpaid.cents], [1, 5000], 'unpaid'); assert.deepStrictEqual([s.unknown.n, s.unknown.cents], [1, 800], 'Stripe could not be asked');
  assert(!asked.includes('cs_test_abc'), 'a test number is known by its own words; Stripe is not asked');

  const jar = {}; const go = (p, o = {}) => fetch(base + p, { redirect: 'manual', ...o, headers: { origin: base, accept: 'text/html', cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(o.headers || {}) } }).then(r => { for (const c of (r.headers.getSetCookie ? r.headers.getSetCookie() : [])) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); } return r; });
  let r = await go('/studio/payouts/check'); assert([302, 303].includes(r.status), 'the Studio alone');
  await go('/studio/login', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'password=pw' });
  r = await go('/studio/payouts/check'); const html = await r.text(); assert.strictEqual(r.status, 200); assert(/private/.test(r.headers.get('cache-control')));
  assert(html.includes('$160 across 2 licences is real') && html.includes('$2,698 is counted in the statements and is not'), 'the sentence: ' + (html.match(/<p class="lede">[^<]*/) || [''])[0]);
  assert(html.indexOf('A test charge</td></tr>') > 0 && html.indexOf('$2,500</td><td>A test charge') > 0 && html.indexOf('$2,500</td><td>A test charge') < html.indexOf('Real: paid in Stripe, live</td></tr>', html.indexOf('<th>Day</th>')), 'what is not real is listed first');
  assert(!/cs_live|cs_test|pi_/.test(html), 'no payment number is printed');
  r = await go('/studio/payouts'); assert((await r.text()).includes('/studio/payouts/check'), 'Pay the makers leads to the check');
  assert.strictEqual(JSON.stringify(db.prepare('SELECT id, status, price_cents, stripe_session FROM licenses ORDER BY id').all()), before, 'the page changes nothing');
  srv.close(); console.log('money check: holds'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
