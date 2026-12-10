'use strict';
// What Stripe asks of a maker (10 Dec, Will, looking at "Provide last four digits of Social Security number" on his own
// connected account: "we need to ensure we can get this information from our users when it is needed").
// A maker's bank is with Stripe, and Stripe is the one who must know who they are: at first a little, and more as the
// money grows (the last four of a Social Security number, then all of it, a photograph of an ID). Until now the house
// looked only at "can Stripe pay them, yes or no", so the first a maker heard of a request was a payout that stopped.
// Now the house reads what Stripe is asking for (account.updated, and each time the Getting paid page opens), keeps
// only the NAMES of the things asked for, tells the maker once by letter, and shows it on Getting paid with one button
// that opens Stripe's own form.
// What the house never does: ask for, see, carry or store the thing itself. A Social Security number, an ID, a bank
// number are typed into Stripe's page and nowhere else (CLAUDE.md: the house holds no secrets of a maker's).
const WORDS = [
  [/ssn_last_4$/, 'the last four digits of your Social Security number'],
  [/id_number$/, 'your Social Security number or tax ID'],
  [/verification\.(additional_)?document$/, 'a photograph of your ID'],
  [/^external_account$/, 'a bank account or debit card'],
  [/dob\./, 'your date of birth'],
  [/address\./, 'your address'],
  [/phone$/, 'your phone number'],
  [/email$/, 'your email'],
  [/first_name$|last_name$/, 'your legal name'],
  [/^tos_acceptance\./, 'your agreement to Stripe’s terms'],
  [/^business_profile\.|^business_type$|^company\./, 'a detail about your business'],
  [/tax_id$/, 'your business tax ID'],
];
const wordFor = k => { for (const [re, w] of WORDS) if (re.test(k)) return w; return 'a detail Stripe will name'; };
const uniq = a => [...new Set(a)];
// From Stripe's account: what is asked now, what will be asked as the money grows, by when, and whether pay has stopped.
function read(acct) {
  const r = (acct && acct.requirements) || {};
  const now = uniq([...(r.past_due || []), ...(r.currently_due || [])].map(wordFor));
  const later = uniq((r.eventually_due || []).map(wordFor)).filter(w => !now.includes(w));
  return { now, later, by: r.current_deadline ? new Date(r.current_deadline * 1000).toISOString() : null, stopped: !!(acct && acct.details_submitted && acct.payouts_enabled === false) || !!r.disabled_reason, key: [...now, '|', ...later].join(';') };
}
const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];

function mountStripeAsks(app, { db, C, mail }) {
  if (!db.prepare("SELECT 1 FROM pragma_table_info('makers') WHERE name='stripe_due'").get()) db.exec('ALTER TABLE makers ADD COLUMN stripe_due TEXT');
  if (!db.prepare("SELECT 1 FROM pragma_table_info('makers') WHERE name='stripe_due_told'").get()) db.exec('ALTER TABLE makers ADD COLUMN stripe_due_told TEXT');
  const of = m => { try { return m && m.stripe_due ? JSON.parse(m.stripe_due) : null; } catch (e) { return null; } };
  // Stripe's account as it stands: keep what is asked, and write to the maker once for each new thing asked.
  function note(m, acct) {
    if (!m || !acct || !acct.details_submitted) return null; // still at Stripe's first form: Getting paid already says so
    const d = read(acct); const had = m.stripe_due || null; const keep = d.now.length || d.later.length ? JSON.stringify({ now: d.now, later: d.later, by: d.by, stopped: d.stopped, at: new Date().toISOString() }) : null;
    if ((had ? JSON.stringify({ ...JSON.parse(had), at: 0 }) : null) !== (keep ? JSON.stringify({ ...JSON.parse(keep), at: 0 }) : null)) db.prepare('UPDATE makers SET stripe_due=? WHERE id=?').run(keep, m.id);
    if (!keep) { if (m.stripe_due_told) db.prepare('UPDATE makers SET stripe_due_told=NULL WHERE id=?').run(m.id); return d; }
    if (m.stripe_due_told === d.key) return d;
    db.prepare('UPDATE makers SET stripe_due_told=? WHERE id=?').run(d.key, m.id);
    if (m.email && mail) {
      const first = String(m.name || '').split(' ')[0]; const urgent = d.now.length > 0;
      Promise.resolve(mail.send({ to: m.email, subject: urgent ? 'Stripe needs something from you to keep paying you' : 'Stripe will need something from you as your sales grow', cta: { label: 'Getting paid', url: `${C.base}/account/payouts#stripe` },
        text: `${first},\n\n${urgent ? `Stripe, who holds your bank and pays you for the house, is asking for ${list(d.now)}${d.by ? ` by ${new Date(d.by).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'America/New_York' })}` : ''}. ${d.stopped ? 'Your pay is paused until it has it.' : 'If it does not have it, it will pause your pay.'}` : `Stripe, who holds your bank and pays you for the house, will ask for ${list(d.later)} once your sales pass its limit. Giving it now means your pay never pauses.`}\n\nOpen Getting paid and press the button there: it opens Stripe's own form, and what you type goes to Stripe. The house does not ask for it, see it or keep it, and will never ask for it by letter or by phone.\n\n${C.base}/account/payouts#stripe\n\nWatermark, a Krafft company` })).catch(() => {});
    }
    return d;
  }
  const block = m => { const d = of(m); if (!d || (!d.now.length && !d.later.length)) return ''; const urgent = d.now.length > 0;
    const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    return `<section class="sta${urgent ? ' sta-now' : ''}" id="stripe"><h2>${urgent ? 'Stripe is asking for something' : 'Stripe will ask for something'}</h2><p>${urgent ? `Stripe holds your bank and pays you for the house. To keep doing so it needs ${esc(list(d.now))}${d.by ? ` by ${esc(new Date(d.by).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'America/New_York' }))}` : ''}. ${d.stopped ? 'Your pay is paused until it has it.' : 'Without it, your pay will pause.'}` : `Once your sales pass Stripe’s limit it will need ${esc(list(d.later))}. Give it now and your pay never pauses.`}</p><form method="post" action="/account/payouts/connect"><input type="hidden" name="all" value="1"><button class="btn">Give it to Stripe</button></form><p class="note">It opens Stripe’s own form. What you type there goes to Stripe; the house does not ask for it, see it or keep it.</p></section>`; };
  app.locals.stripeAsks = { read, note, of, block, wordFor, due: () => db.prepare("SELECT id, name, handle, stripe_due FROM makers WHERE stripe_due IS NOT NULL ORDER BY id LIMIT 500").all().map(m => ({ name: m.name, handle: m.handle, ...of(m) })) };
  return app.locals.stripeAsks;
}
module.exports = { mountStripeAsks, read, wordFor };
