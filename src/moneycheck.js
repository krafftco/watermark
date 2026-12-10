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
// (9 Dec) It moves nothing. It keeps what Stripe said on the license (`licenses.money`), which the statements read
// (payouts.js REAL), and lets the Studio say a hand grant was paid outside Stripe. The Studio alone. At most MOST licences, the latest first; Stripe is
// asked a few at a time and not for longer than WAIT in all.
'use strict';
const MOST = 200, AT_ONCE = 5, WAIT = 12000;
const WORDS = { demo: 'A demonstration by the Studio', pocket: 'Real: paid from a pocket', outside: 'Real: paid outside Stripe', real: 'Real: paid in Stripe, live', test: 'A test charge', absent: 'Not in live Stripe', unpaid: 'In Stripe, not paid', byhand: 'No payment on record', unknown: 'Could not be checked' };
const ORDER = ['test', 'absent', 'demo', 'byhand', 'unpaid', 'unknown', 'outside', 'pocket', 'real'];
const COUNTS = new Set(['real', 'pocket', 'outside', 'unknown']); // what a statement counts (payouts.js REAL)

function mountMoneyCheck(app, { db, V, stripe, isStudio }) {
  const { esc, money } = V;
  async function kindOf(l) {
    const id = String(l.stripe_session || '');
    if (l.money === 'outside') return 'outside';
    if (l.money === 'demo') return 'demo';
    if (!id) return l.money === 'pocket' ? 'pocket' : 'byhand';
    if (/^cs_test_/.test(id)) return 'test';
    if (!stripe) return 'unknown';
    try {
      if (/^pi_/.test(id)) { const p = await stripe.paymentIntents.retrieve(id); return p.livemode === false ? 'test' : p.status === 'succeeded' ? 'real' : 'unpaid'; }
      const s = await stripe.checkout.sessions.retrieve(id); return s.livemode === false ? 'test' : s.payment_status === 'paid' ? 'real' : 'unpaid';
    } catch (e) { return e && (e.code === 'resource_missing' || e.statusCode === 404) ? 'absent' : 'unknown'; }
  }
  async function check() {
    const rows = db.prepare(`SELECT l.id, l.ref, l.created_at, l.price_cents, l.stripe_session, l.money, l.licensee_name, l.licensee_company, w.title, w.slug, mk.name AS maker FROM licenses l JOIN works w ON w.id = l.work_id LEFT JOIN makers mk ON mk.id = w.maker_id WHERE l.status IN ('active','expired') AND l.price_cents > 0 ORDER BY l.id DESC LIMIT ${MOST}`).all();
    const until = Date.now() + WAIT; let i = 0;
    const one = async () => { while (i < rows.length) { const l = rows[i++]; l.kind = Date.now() > until ? (l.stripe_session ? (/^cs_test_/.test(l.stripe_session) ? 'test' : 'unknown') : 'byhand') : await kindOf(l); } };
    await Promise.all(Array.from({ length: AT_ONCE }, one));
    // What Stripe said is kept on the license, so the statements can leave out a test charge or a payment Stripe does
    // not hold without asking Stripe themselves. 'Could not be checked' changes nothing.
    const keep = db.prepare('UPDATE licenses SET money=? WHERE id=? AND COALESCE(money,\'\') NOT IN (\'outside\',\'pocket\',\'demo\')');
    for (const l of rows) if (['real', 'test', 'absent', 'unpaid'].includes(l.kind) && l.money !== l.kind) { try { keep.run(l.kind, l.id); } catch (e) { /* the page still says it */ } }
    const sums = {}; for (const k of ORDER) sums[k] = { n: 0, cents: 0 };
    for (const l of rows) { sums[l.kind].n++; sums[l.kind].cents += Number(l.price_cents) || 0; }
    return { rows, sums, whole: rows.length < MOST };
  }
  app.get('/studio/payouts/check', async (req, res) => {
    if (!isStudio(req)) return res.redirect('/studio/login');
    const { rows, sums, whole } = await check();
    const not = ORDER.filter(k => !COUNTS.has(k)).reduce((n, k) => n + sums[k].cents, 0); const yes = ORDER.filter(k => COUNTS.has(k) && k !== 'unknown').reduce((t, k) => ({ n: t.n + sums[k].n, cents: t.cents + sums[k].cents }), { n: 0, cents: 0 });
    const day = d => String(d || '').slice(0, 10);
    const tr = l => `<tr><td>${esc(day(l.created_at))}</td><td><a href="/studio/licenses/${esc(l.ref)}">${esc(l.title || l.ref)}</a></td><td>${esc(l.maker || '')}</td><td>${esc(l.licensee_company || l.licensee_name || '')}</td><td>${money(l.price_cents)}</td><td>${esc(WORDS[l.kind])}${l.kind === 'byhand' ? `<form method="post" action="/studio/payouts/check/outside" class="mnc-f"><input type="hidden" name="ref" value="${esc(l.ref)}"><button class="mnc-b">It was paid outside Stripe</button></form>` : l.kind === 'outside' ? `<form method="post" action="/studio/payouts/check/outside" class="mnc-f"><input type="hidden" name="ref" value="${esc(l.ref)}"><input type="hidden" name="undo" value="1"><button class="mnc-b">Undo</button></form>` : ''}</td></tr>`;
    const sorted = rows.slice().sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || b.id - a.id);
    res.set('Cache-Control', 'private, no-store').send(V.layout({ title: 'The money, checked · Watermark', studio: true, path: '/studio/payouts/check', body: `<section class="studio-wrap"><p class="k">Money</p><h1>The money, checked against Stripe.</h1>
<p class="lede">${rows.length ? `${money(yes.cents)} across ${yes.n} ${yes.n === 1 ? 'license' : 'licenses'} is real money and is what the statements count. ${not ? `${money(not)} is not money and is left out of the statements: it is listed first below.` : 'Nothing is left out.'}` : 'No license with a price stands yet.'}${stripe ? '' : ' Stripe is not connected here, so nothing could be asked.'}</p>
<p class="mute">Licenses only, at their full price, ${whole ? 'all of them' : `the latest ${MOST}`}. Cards, tips, prints and the other kinds of money are not checked here. It moves no money. It remembers what Stripe said of each license, and a license granted by hand counts only once you say it was paid outside Stripe. <a href="/studio/payouts">Pay the makers</a></p>
${rows.length ? `<table class="tbl"><thead><tr><th>What</th><th>Licenses</th><th>At full price</th></tr></thead><tbody>${ORDER.filter(k => sums[k].n).map(k => `<tr><td>${esc(WORDS[k])}</td><td>${sums[k].n}</td><td>${money(sums[k].cents)}</td></tr>`).join('')}</tbody></table>
<table class="tbl"><thead><tr><th>Day</th><th>Work</th><th>Maker</th><th>To</th><th>Price</th><th>Stripe says</th></tr></thead><tbody>${sorted.map(tr).join('')}</tbody></table>` : ''}
</section>` }));
  });
  // A license granted by hand whose money came another way (an invoice, a transfer): the Studio says so, and it counts.
  app.post('/studio/payouts/check/outside', (req, res) => {
    if (!isStudio(req)) return res.redirect('/studio/login');
    const ref = String((req.body || {}).ref || '').slice(0, 40);
    if ((req.body || {}).undo) db.prepare("UPDATE licenses SET money=NULL WHERE ref=? AND money='outside'").run(ref);
    else db.prepare("UPDATE licenses SET money='outside' WHERE ref=? AND stripe_session IS NULL AND COALESCE(money,'') NOT IN ('pocket','demo')").run(ref);
    res.redirect('/studio/payouts/check');
  });
  app.locals.moneyCheck = { check, kindOf };
  return app.locals.moneyCheck;
}
module.exports = { mountMoneyCheck };
