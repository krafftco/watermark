// What Stripe asks of a maker (10 Dec): the house says it before pay stops, and sends the maker to Stripe's own form.
// The house never asks for, sees or keeps the thing itself.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-sta-'));
  const stripeClient = require('stripe')('sk_test_dummy'); const accounts = {}; const links = [];
  stripeClient.accounts.retrieve = async id => accounts[id]; stripeClient.accountLinks.create = async o => { links.push(o); return { url: 'https://connect.stripe.test/setup/' + links.length }; };
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'sta', noTimers: true, vaultNow: true, stripeClient });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  const log = () => app.locals.mailLog || []; let mark = 0; const sent = { get list() { return log().slice(mark); } }; const clear = () => { mark = log().length; };
  const jar = {}; const go = (p, o = {}) => fetch(base + p, { redirect: 'manual', ...o, headers: { origin: base, accept: 'text/html', cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(o.headers || {}) } }).then(r => { for (const c of (r.headers.getSetCookie ? r.headers.getSetCookie() : [])) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); } return r; });
  const form = o => { const b = new URLSearchParams(); for (const [k, v] of Object.entries(o)) [].concat(v).forEach(x => b.append(k, x)); return { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: b.toString() }; };
  await go('/studio/login', form({ password: 'pw' })); await go('/studio/accounts', form({ name: 'Mira Kell', email: 'mira@example.com' })); const mk = db.prepare("SELECT * FROM makers WHERE email='mira@example.com'").get(); await go('/account?maker=' + mk.handle);

  const me = () => db.prepare('SELECT * FROM makers WHERE id=?').get(mk.id); const mine = () => sent.list.filter(x => x.to === 'mira@example.com');
  db.prepare("UPDATE makers SET stripe_account='acct_1' WHERE id=?").run(mk.id);
  // 1. Nothing asked: nothing shown, nothing written.
  accounts.acct_1 = { id: 'acct_1', details_submitted: true, payouts_enabled: true, requirements: { currently_due: [], eventually_due: [], past_due: [] } };
  clear(); let t = await (await go('/account/payouts')).text(); assert(!t.includes('id="stripe"') && me().stripe_due == null && mine().length === 0, 'nothing asked, nothing said');
  // 2. Stripe will want the last four once sales pass its limit: said once, by letter and on the page, with the way to give it.
  accounts.acct_1.requirements = { currently_due: [], past_due: [], eventually_due: ['individual.ssn_last_4'] };
  app.locals.patronEvent({ type: 'account.updated', data: { object: accounts.acct_1 } });
  let due = JSON.parse(me().stripe_due); assert.deepStrictEqual(due.later, ['the last four digits of your Social Security number']); assert.deepStrictEqual(due.now, []);
  assert(mine().length === 1 && /will ask for the last four digits of your Social Security number/.test(mine()[0].text) && /does not ask for it, see it or keep it/.test(mine()[0].text), 'one letter, saying who asks and who does not: ' + JSON.stringify(mine().map(x => x.subject)));
  app.locals.patronEvent({ type: 'account.updated', data: { object: accounts.acct_1 } }); t = await (await go('/account/payouts')).text(); assert.strictEqual(mine().length, 1, 'said once, however often Stripe repeats it');
  assert(t.includes('id="stripe"') && /Stripe will ask for something/.test(t) && /Give it to Stripe/.test(t) && /the house does not ask for it, see it or keep it/.test(t), 'the page says it');
  assert(!/<input[^>]+name="(ssn|id_number|tax)/i.test(t), 'the house has no field for it');
  // 3. The button opens Stripe's own form, asking for what is due later too.
  let r = await go('/account/payouts/connect', form({ all: '1' })); assert(r.status === 303 && /^https:\/\/connect\.stripe\.test\//.test(r.headers.get('location')), 'to Stripe: ' + r.status); const L = links[links.length - 1];
  assert(L.account === 'acct_1' && L.collection_options && L.collection_options.fields === 'eventually_due' && /ok=stripe/.test(L.return_url), 'Stripe is asked to gather it all: ' + JSON.stringify(L));
  // an older Stripe that refuses the option is asked again without it
  const real = stripeClient.accountLinks.create; stripeClient.accountLinks.create = async o => { if (o.collection_options) throw new Error('unknown parameter'); return real(o); };
  r = await go('/account/payouts/connect', form({ all: '1' })); assert(r.status === 303 && !links[links.length - 1].collection_options, 'and still gets there'); stripeClient.accountLinks.create = real;
  // 4. Now it is due, with a day: a second letter, and the page is plain about pay.
  clear(); accounts.acct_1.requirements = { currently_due: ['individual.ssn_last_4'], past_due: [], eventually_due: ['individual.ssn_last_4', 'individual.id_number'], current_deadline: Math.floor(Date.UTC(2027, 0, 15, 17) / 1000) };
  app.locals.patronEvent({ type: 'account.updated', data: { object: accounts.acct_1 } }); assert(mine().length === 1 && /is asking for the last four digits of your Social Security number by January 15/.test(mine()[0].text) && /it will pause your pay/.test(mine()[0].text), 'a letter when it falls due: ' + (mine()[0] || {}).text);
  t = await (await go('/account/payouts')).text(); assert(/Stripe is asking for something/.test(t) && /by January 15/.test(t) && /sta sta-now/.test(t));
  // 5. Pay has stopped: said so.
  clear(); accounts.acct_1.payouts_enabled = false; accounts.acct_1.requirements = { currently_due: [], past_due: ['individual.ssn_last_4'], eventually_due: [], disabled_reason: 'requirements.past_due' };
  t = await (await go('/account/payouts')).text(); assert(/Your pay is paused until it has it/.test(t), 'paused is said');
  // 6. Given: the notice goes, and a later ask is a new letter.
  clear(); accounts.acct_1.payouts_enabled = true; accounts.acct_1.requirements = { currently_due: [], past_due: [], eventually_due: [] };
  app.locals.patronEvent({ type: 'account.updated', data: { object: accounts.acct_1 } }); t = await (await go('/account/payouts')).text(); assert(!t.includes('id="stripe"') && me().stripe_due == null && me().stripe_due_told == null, 'given: gone');
  accounts.acct_1.requirements = { currently_due: ['individual.verification.document'], past_due: [], eventually_due: [] }; app.locals.patronEvent({ type: 'account.updated', data: { object: accounts.acct_1 } }); assert(mine().length === 1 && /a photograph of your ID/.test(mine()[0].text), 'a new ask is a new letter');
  // 7. Only names are kept: nothing a maker typed for Stripe is anywhere in the house. A maker still at the first form is not written to.
  const row = JSON.stringify(me()); assert(!/\d{4,}.*ssn|ssn.*\d{4,}/i.test(me().stripe_due || '') && /photograph of your ID/.test(row));
  await go('/studio/accounts', form({ name: 'Teo Marsh', email: 'teo@example.com' })); const tm = db.prepare("SELECT * FROM makers WHERE email='teo@example.com'").get(); db.prepare("UPDATE makers SET stripe_account='acct_2' WHERE id=?").run(tm.id);
  accounts.acct_2 = { id: 'acct_2', details_submitted: false, payouts_enabled: false, requirements: { currently_due: ['individual.first_name', 'external_account'], eventually_due: [], past_due: [] } };
  clear(); app.locals.patronEvent({ type: 'account.updated', data: { object: accounts.acct_2 } }); assert(sent.list.filter(x => x.to === 'teo@example.com').length === 0 && db.prepare('SELECT stripe_due FROM makers WHERE id=?').get(tm.id).stripe_due == null, 'the first form is Stripe’s own business');
  assert.deepStrictEqual(app.locals.stripeAsks.due().map(x => x.handle), [mk.handle], 'the house can see who is being asked');
  srv.close(); console.log('stripe asks: holds'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
