// The money, checked against Stripe (Will, 5 Dec: "there was a time when I charged 2,500 or something on the test. I
// want to make sure the numbers only represent real money"). A maker's statement counts every license with a price
// that stands (payouts.js); a license does not say whether its payment was taken in Stripe's live mode, in test mode,
// or never taken at all (granted by hand with a price). This page reads each one and says which:
//   real     Stripe's live side holds a paid payment for it
//   test     the payment's own number says test mode (cs_test_…)
//   absent   Stripe's live side has no such payment (a test charge, or another account)
//   unpaid   Stripe holds it, and it was not paid
//   byhand   the license has no payment on record at all
//   unknown  Stripe could not be asked just now
// It reads; it changes nothing and moves nothing. The Studio alone. At most MOST licences, the latest first; Stripe is
// asked a few at a time and not for longer than WAIT in all.
'use strict';
const MOST = 200, AT_ONCE = 5, WAIT = 12000;
const WORDS = { real: 'Real: paid in Stripe, live', test: 'A test charge', absent: 'Not in live Stripe', unpaid: 'In Stripe, not paid', byhand: 'No payment on record', unknown: 'Could not be checked' };
const ORDER = ['test', 'absent', 'byhand', 'unpaid', 'unknown', 'real'];

function mountMoneyCheck(app, { db, V, stripe, isStudio }) {
  const { esc, money } = V;
  async function kindOf(l) {
    const id = String(l.stripe_session || '');
    if (!id) return 'byhand';
    if (/^cs_test_/.test(id)) return 'test';
    if (!stripe) return 'unknown';
    try {
      if (/^pi_/.test(id)) { const p = await stripe.paymentIntents.retrieve(id); return p.livemode === false ? 'test' : p.status === 'succeeded' ? 'real' : 'unpaid'; }
      const s = await stripe.checkout.sessions.retrieve(id); return s.livemode === false ? 'test' : s.payment_status === 'paid' ? 'real' : 'unpaid';
    } catch (e) { return e && (e.code === 'resource_missing' || e.statusCode === 404) ? 'absent' : 'unknown'; }
  }
  async function check() {
    const rows = db.prepare(`SELECT l.id, l.ref, l.created_at, l.price_cents, l.stripe_session, l.licensee_name, l.licensee_company, w.title, w.slug, mk.name AS maker FROM licenses l JOIN works w ON w.id = l.work_id LEFT JOIN makers mk ON mk.id = w.maker_id WHERE l.status IN ('active','expired') AND l.price_cents > 0 ORDER BY l.id DESC LIMIT ${MOST}`).all();
    const until = Date.now() + WAIT; let i = 0;
    const one = async () => { while (i < rows.length) { const l = rows[i++]; l.kind = Date.now() > until ? (l.stripe_session ? (/^cs_test_/.test(l.stripe_session) ? 'test' : 'unknown') : 'byhand') : await kindOf(l); } };
    await Promise.all(Array.from({ length: AT_ONCE }, one));
    const sums = {}; for (const k of ORDER) sums[k] = { n: 0, cents: 0 };
    for (const l of rows) { sums[l.kind].n++; sums[l.kind].cents += Number(l.price_cents) || 0; }
    return { rows, sums, whole: rows.length < MOST };
  }
  app.get('/studio/payouts/check', async (req, res) => {
    if (!isStudio(req)) return res.redirect('/studio/login');
    const { rows, sums, whole } = await check();
    const not = ORDER.filter(k => k !== 'real').reduce((n, k) => n + sums[k].cents, 0);
    const day = d => String(d || '').slice(0, 10);
    const tr = l => `<tr><td>${esc(day(l.created_at))}</td><td><a href="/studio/licenses/${esc(l.ref)}">${esc(l.title || l.ref)}</a></td><td>${esc(l.maker || '')}</td><td>${esc(l.licensee_company || l.licensee_name || '')}</td><td>${money(l.price_cents)}</td><td>${esc(WORDS[l.kind])}</td></tr>`;
    const sorted = rows.slice().sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || b.id - a.id);
    res.set('Cache-Control', 'private, no-store').send(V.layout({ title: 'The money, checked · Watermark', studio: true, path: '/studio/payouts/check', body: `<section class="studio-wrap"><p class="k">Money</p><h1>The money, checked against Stripe.</h1>
<p class="lede">${rows.length ? `${money(sums.real.cents)} across ${sums.real.n} ${sums.real.n === 1 ? 'license' : 'licenses'} is real: Stripe holds a paid, live payment for each. ${not ? `${money(not)} is counted in the statements and is not: it is listed first below.` : 'Nothing else is counted.'}` : 'No license with a price stands yet.'}${stripe ? '' : ' Stripe is not connected here, so nothing could be asked.'}</p>
<p class="mute">Licenses only, at their full price, ${whole ? 'all of them' : `the latest ${MOST}`}. Cards, tips, prints and the other kinds of money are not checked here. This page reads; it changes nothing. <a href="/studio/payouts">Pay the makers</a></p>
${rows.length ? `<table class="tbl"><thead><tr><th>What</th><th>Licenses</th><th>Counted</th></tr></thead><tbody>${ORDER.filter(k => sums[k].n).map(k => `<tr><td>${esc(WORDS[k])}</td><td>${sums[k].n}</td><td>${money(sums[k].cents)}</td></tr>`).join('')}</tbody></table>
<table class="tbl"><thead><tr><th>Day</th><th>Work</th><th>Maker</th><th>To</th><th>Price</th><th>Stripe says</th></tr></thead><tbody>${sorted.map(tr).join('')}</tbody></table>` : ''}
</section>` }));
  });
  app.locals.moneyCheck = { check, kindOf };
  return app.locals.moneyCheck;
}
module.exports = { mountMoneyCheck };
