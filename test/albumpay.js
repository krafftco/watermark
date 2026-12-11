process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-pay-'));
  const stripeClient = require('stripe')('sk_test_dummy'); const sessions = {}; let expired = 0;
  stripeClient.checkout.sessions.create = async o => { const id = 'cs_test_' + Object.keys(sessions).length + '_' + Math.random().toString(36).slice(2, 10); sessions[id] = { id, ...o, url: 'https://checkout.stripe.test/' + id, payment_status: 'unpaid', status: 'open' }; return sessions[id]; };
  stripeClient.checkout.sessions.retrieve = async id => { if (!sessions[id]) throw new Error('No such checkout.session'); return sessions[id]; };
  stripeClient.checkout.sessions.expire = async id => { const s = sessions[id]; if (!s || s.status !== 'open') throw new Error('not open'); s.status = 'expired'; expired++; return s; };
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'pay', stripeKey: 'sk_test_dummy', stripePk: 'pk_test_dummy', stripeClient, webhookSecret: 'whsec_test', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  const log = () => app.locals.mailLog || []; let mark = 0; const sent = { get list() { return log().slice(mark); } }; const clear = () => { mark = log().length; };
  const jar = {}; const go = (p, o = {}) => fetch(base + p, { redirect: 'manual', ...o, headers: { origin: base, accept: 'text/html', cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(o.headers || {}) } }).then(r => { for (const c of (r.headers.getSetCookie ? r.headers.getSetCookie() : [])) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); } return r; });
  const form = o => { const b = new URLSearchParams(); for (const [k, v] of Object.entries(o)) [].concat(v).forEach(x => b.append(k, x)); return { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: b.toString() }; };
  await go('/studio/login', form({ password: 'pw' })); await go('/studio/accounts', form({ name: 'Mira Kell', email: 'mira@example.com' })); const mk = db.prepare("SELECT * FROM makers WHERE email='mira@example.com'").get(); await go('/account?maker=' + mk.handle);
  const slugs = []; for (let i = 0; i < 4; i++) { const f = path.join(dir, `a${i}.jpg`); await sharp({ create: { width: 6100, height: 4070, channels: 3, background: { r: 30 + i * 30, g: 110, b: 180 } } }).jpeg().toFile(f); const w = await app.locals.registerWork({ file: f, title: `Frame ${i}`, originalName: `a${i}.jpg`, makerId: mk.id }); db.prepare("UPDATE works SET status='held' WHERE slug=?").run(w.slug); slugs.push(w.slug); }
  const jarOf = () => { const j = {}; const f = (p, o = {}) => fetch(base + p, { redirect: 'manual', ...o, headers: { origin: base, accept: 'text/html', cookie: Object.entries(j).map(([k, v]) => `${k}=${v}`).join('; '), ...(o.headers || {}) } }).then(r => { for (const c of (r.headers.getSetCookie ? r.headers.getSetCookie() : [])) { const [kv] = c.split(';'); const i = kv.indexOf('='); j[kv.slice(0, i)] = kv.slice(i + 1); } return r; }); return f; };
  const vis = jarOf(), other = jarOf();
  const READ = JSON.stringify({ people: { recognisable: 0, minors: false }, safety: {}, no_people: true }); slugs.forEach(s => db.prepare('UPDATE works SET attribution=? WHERE slug=?').run(READ, s));
  let r = await go('/account/deliveries', form({ title: 'The office', client: 'Glenn', email: 'glenn@example.com', days: '0', size: 'large', terms: 'proofs', works: slugs })); assert([302, 303].includes(r.status));
  let d = db.prepare("SELECT * FROM deliveries WHERE title='The office'").get(); await go('/account/deliveries/' + d.id); d = db.prepare('SELECT * FROM deliveries WHERE id=?').get(d.id);
  const b = `/deliver/${d.token}`; const L = (st) => db.prepare("SELECT * FROM licenses WHERE set_ref LIKE 'album:%'" + (st ? ' AND status=?' : '')).all(...(st ? [st] : []));
  const led = t => db.prepare('SELECT COUNT(*) n FROM ledger WHERE type=?').get(t).n; const granted0 = led('license.granted');
  for (const s of slugs.slice(0, 3)) await vis(`${b}/${s}/heart`, { method: 'POST' });
  // 1. The choice offers to pay at once, with the sum, for a use every chosen photograph can be bought for.
  let t = await (await vis(`${b}/choice`)).text(); const use = (t.match(/name="use" value="(\w+)"[^>]*data-chc="(\d+)" data-chc-pay/) || []); assert(use[1], 'a use that can be paid at once: ' + (t.match(/<fieldset[^]*?<\/fieldset>/) || [''])[0].replace(/<[^>]+>/g, ' ').slice(0, 300));
  const key = use[1], sum = +use[2]; const uRow = db.prepare('SELECT * FROM uses WHERE maker_id=? AND key=?').get(mk.id, key); assert.strictEqual(sum, uRow.price_cents * 3, 'the sum is the listed fee, three times');
  assert(/name="go" value="pay"/.test(t) && /name="go" value="ask"/.test(t) && /licensed to you at once, under the agreement shown at checkout/.test(t), 'pay, or ask');
  // 2. Pay: three licenses awaiting payment, bound as one would be alone; one checkout for the three; nothing granted yet.
  r = await vis(`${b}/choice`, form({ go: 'pay', use: key, name: 'Glenn Lo', email: 'glenn@example.com', company: 'Natora', note: 'The website' })); assert.strictEqual(r.status, 303); assert(/^https:\/\/checkout\.stripe\.test\/cs_test_/.test(r.headers.get('location')), r.headers.get('location'));
  let ls = L(); assert.strictEqual(ls.length, 3); const set1 = ls[0].set_ref; const sid1 = ls[0].stripe_session; const S1 = sessions[sid1];
  assert(ls.every(l => l.status === 'awaiting_payment' && l.set_ref === set1 && l.price_cents === uRow.price_cents && l.licensee_company === 'Natora' && l.use_id === uRow.id && JSON.parse(l.rights).hash && JSON.parse(l.rights).price === uRow.price_cents), 'each its own license, with its agreement fingerprinted');
  assert.strictEqual(new Set(ls.map(l => JSON.parse(l.rights).hash)).size, 3, 'three agreements, not one');
  assert.strictEqual(S1.line_items.length, 3); assert.strictEqual(S1.line_items.reduce((a, x) => a + x.price_data.unit_amount, 0), sum, 'the checkout asks for the sum shown'); assert.strictEqual(S1.metadata.set, set1); assert(/paid=album%3AWM-/.test(S1.success_url) && /left=album%3AWM-/.test(S1.cancel_url));
  assert.strictEqual(led('license.granted'), granted0, 'nothing is granted before payment'); assert.strictEqual(L('active').length, 0);
  t = await (await go('/account/requests')).text(); assert(/<dt>Waiting<\/dt><dd>0<\/dd>/.test(t), 'a checkout not yet paid does not wait on the maker'); t = await (await go(`/account/deliveries/${d.id}`)).text(); assert(!/id="asks"/.test(t), 'nor is it on the album’s desk');
  // 3. Someone else cannot take it away. The one who began it leaves: the checkout is shut at Stripe, then its licenses go.
  r = await other(`${b}/choice?left=${encodeURIComponent(set1)}`); assert.strictEqual(L('awaiting_payment').length, 3, 'not another visitor'); assert.strictEqual(expired, 0);
  r = await vis(`${b}/choice?left=${encodeURIComponent(set1)}`); assert(/why=left/.test(r.headers.get('location'))); assert.strictEqual(L('awaiting_payment').length, 0, 'the unpaid licenses are set aside'); assert.strictEqual(L('left').length, 3); assert.strictEqual(S1.status, 'expired', 'and the checkout can no longer be paid'); assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM delivery_asks').get().n, 0);
  t = await (await vis(`${b}/choice?why=left`)).text(); assert(/Nothing was charged/.test(t) && /3 photographs/.test(t), 'the choice is still there');
  // 4. Again, and paid. A wrong session grants nothing and shows no file; the right one grants each, once.
  r = await vis(`${b}/choice`, form({ go: 'pay', use: key, name: 'Glenn Lo', email: 'glenn@example.com' })); ls = L('awaiting_payment'); assert.strictEqual(ls.length, 3); const set2 = ls[0].set_ref, sid2 = ls[0].stripe_session; assert.notStrictEqual(set2, set1);
  r = await vis(`${b}/choice?paid=${encodeURIComponent(set2)}&session_id=${sid2}`); t = await r.text(); assert(/One moment/.test(t) && L('active').length === 0, 'not paid: not granted');
  sessions[sid2].payment_status = 'paid'; sessions[sid2].status = 'complete'; sessions[sid2].customer_details = { email: 'glenn@example.com', name: 'Glenn Lo' }; sessions[sid2].amount_total = sum;
  r = await other(`${b}/choice?paid=${encodeURIComponent(set2)}&session_id=cs_test_nope`); t = await r.text(); assert(L('active').length === 0 && !/\/d\//.test(t), 'a wrong session grants nothing');
  r = await other(`${b}/choice?paid=${encodeURIComponent(set2)}&session_id=${sid1}`); t = await r.text(); assert(L('active').length === 0 && !/\/d\//.test(t), 'nor another checkout’s session');
  clear(); r = await vis(`${b}/choice?paid=${encodeURIComponent(set2)}&session_id=${sid2}`); t = await r.text(); ls = L('active'); assert.strictEqual(ls.length, 3, 'paid: each is licensed');
  assert(/<h1>Licensed\.<\/h1>/.test(t) && new RegExp(`\\$${(sum / 100).toLocaleString('en-US')} paid`).test(t) && (t.match(/href="\/d\/[^"]+" download/g) || []).length === 3, 'the three files, to the one who paid: ' + t.replace(/<[^>]+>/g, ' ').slice(0, 300));
  const g1 = led('license.granted'); assert.strictEqual(g1, granted0 + 3, 'three grants on the register'); assert(ls.every(l => l.licensee_email === 'glenn@example.com' && l.download_token));
  await vis(`${b}/choice?paid=${encodeURIComponent(set2)}&session_id=${sid2}`); assert.strictEqual(led('license.granted'), g1, 'looking again grants nothing twice');
  r = await other(`${b}/choice?paid=${encodeURIComponent(set2)}`); t = await r.text(); assert(!/\/d\//.test(t), 'without the session, no file is shown');
  r = await vis(`${b}/choice?left=${encodeURIComponent(set2)}`); assert.strictEqual(L('active').length, 3, 'a paid set cannot be taken away');
  // The maker's desk says it was paid; statements see the money once.
  t = await (await go(`/account/deliveries/${d.id}`)).text(); assert(new RegExp(`Paid \\$${(sum / 100).toLocaleString('en-US')}`).test(t) && /Paid and licensed/.test(t), 'the desk says paid');
  assert.strictEqual(db.prepare("SELECT COALESCE(SUM(price_cents),0) c FROM licenses WHERE status='active' AND price_cents > 0").get().c, sum, 'the money, once'); t = await (await go('/account/requests')).text(); assert(!/awaiting payment/i.test(t.replace(/Accept at a fee[^<]*/, '')), 'what was left does not stand in Requests as awaiting payment');
  // Getting paid shows what earned it: each paid photograph, the maker's side of it, and when it clears (the desk walk).
  { const x = await (await go('/account/payouts')).text(); const sec = (x.match(/<section class="gp-earn"[^]*?<\/section>/) || [''])[0]; assert.strictEqual((sec.match(/<li>/g) || []).length, 3, 'the three that were paid');
    assert(slugs.slice(0, 3).every(sl => sec.includes(`/account/works/${sl}`) && sec.includes(`/img/${sl}/thumb`)), 'each with its photograph'); assert(/Glenn Lo/.test(sec) && /Clears \w+ \d+/.test(sec) && !/Cleared/.test(sec), 'who, and that it has not cleared yet');
    assert(!/awaiting|left/i.test(sec), 'nothing unpaid is listed'); }
  // Not sold twice: the same three, the same use, the same address.
  { const n0 = db.prepare('SELECT COUNT(*) n FROM licenses').get().n; r = await vis(`${b}/choice`, form({ go: 'pay', use: key, name: 'Glenn Lo', email: 'GLENN@example.com' })); assert(/why=held/.test(r.headers.get('location')), 'already licensed: ' + r.headers.get('location')); assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM licenses').get().n, n0); t = await (await vis(`${b}/choice?why=held`)).text(); assert(/already licensed to you/.test(t)); }
  // 5. A photograph that could not be bought alone cannot be bought here: the whole choice is asked for instead.
  db.prepare("UPDATE works SET rules=? WHERE slug=?").run(JSON.stringify({ approve: true }), slugs[3]); await vis(`${b}/${slugs[3]}/heart`, { method: 'POST' });
  t = await (await vis(`${b}/choice`)).text(); assert(!/ data-chc-pay>/.test(t) && !/value="pay"/.test(t), 'no pay button when one needs the maker’s word');
  const n0 = db.prepare('SELECT COUNT(*) n FROM licenses').get().n; r = await vis(`${b}/choice`, form({ go: 'pay', use: key, name: 'Glenn Lo', email: 'glenn@example.com' })); assert(/why=pay/.test(r.headers.get('location'))); assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM licenses').get().n, n0, 'no license is begun');
  r = await vis(`${b}/choice`, form({ go: 'ask', use: key, name: 'Glenn Lo', email: 'glenn@example.com' })); assert(/sent=1/.test(r.headers.get('location')), 'asking still works');
  // 6. Paid, and the buyer never comes back to the album (the webhook grants it): the desk still says paid.
  db.prepare('UPDATE works SET rules=NULL WHERE slug=?').run(slugs[3]); await other(`${b}/${slugs[3]}/heart`, { method: 'POST' });
  r = await other(`${b}/choice`, form({ go: 'pay', use: key, name: 'Ana Ruiz', email: 'ana@example.com' })); assert(/checkout\.stripe\.test/.test(r.headers.get('location')), 'another client pays for another: ' + r.headers.get('location'));
  const l3 = L('awaiting_payment'); assert.strictEqual(l3.length, 1); sessions[l3[0].stripe_session].payment_status = 'paid'; sessions[l3[0].stripe_session].status = 'complete'; sessions[l3[0].stripe_session].customer_details = { email: 'ana@example.com', name: 'Ana Ruiz' };
  await app.locals.albumSet.settle(l3[0].set_ref, l3[0].stripe_session); assert.strictEqual(L('active').length, 4);
  t = await (await go(`/account/deliveries/${d.id}`)).text(); assert(/<b>Ana Ruiz<\/b> · one photograph[^<]*<b class="dvd-ask-paid">Paid \$/.test(t), 'the desk says Ana paid');
  srv.close(); console.log('the choice, paid at once: ok'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
