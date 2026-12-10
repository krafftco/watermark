'use strict';
// The demonstration (Will, 9 Dec: "I was doing real transactions last night at the Met holiday party"). Showing the
// house to a person means buying something in front of them, and until now that was a real charge on a real card.
// The Studio can turn a demonstration on for the one browser it is signed in on. While it is on, licensing a work
// from that browser takes no money: the license is granted at once, as a grant by the house, and the buyer sees the
// same thanks, license and papers a paying collector sees.
// What keeps it honest:
//   - Only a signed-in Studio browser, by a signed mark of its own that ends in four hours; a visitor cannot ask for it.
//   - The license says what it is: `money='demo'`, so no statement counts it (payouts.js) and the money check lists it
//     as a demonstration; the register's line is `license.demonstration`, never `license.granted`, and says "paid: false".
//   - It is not a sale: no collector's number is taken, no curator or gallery is credited, nothing is owed to anyone.
//   - It lasts a day (`ends_at`), then lapses like any license; the Studio can end them all at once.
//   - A print is not demonstrated: an order would go to the press.
const HOURS = 4, DAY = 864e5;

function mountDemo(app, { db, V, C, sign, isStudio, studioOnly }) {
  const { esc } = V;
  const mark = exp => `${exp}.${sign('demo' + exp)}`;
  const on = req => { try { if (!isStudio(req)) return false; const c = String((req.cookies && req.cookies.wm_demo) || ''); const [exp, mac] = c.split('.'); return !!exp && mac === sign('demo' + exp) && Date.now() < +exp; } catch (e) { return false; } };
  const until = req => { const c = String((req.cookies && req.cookies.wm_demo) || ''); return +c.split('.')[0] || 0; };
  const list = () => db.prepare("SELECT l.ref, l.status, l.price_cents, l.created_at, l.ends_at, l.download_token, w.title, w.slug, u.name AS use_name FROM licenses l JOIN works w ON w.id=l.work_id JOIN uses u ON u.id=l.use_id WHERE l.money='demo' ORDER BY l.id DESC LIMIT 200").all();

  // The purchase itself, called from POST /buy/:slug once the order stands and before Stripe would be asked.
  // Returns where to send the buyer, or null when this is not a demonstration (or cannot be one).
  function take(req, { ref, w, u, grant, buyer }) {
    if (!on(req) || u.kind === 'print') return null;
    const b = buyer || null;
    db.prepare("UPDATE licenses SET money='demo', licensee_name=?, licensee_email='', buyer_id=?, renewal_sent_at=datetime('now') WHERE ref=?").run('A demonstration', b ? b.id : null, ref);
    // A grant by the house: not paid, so no number, no credit to a curator or a gallery, no terms accepted for anyone.
    // The register's line is `license.demonstration`, not `license.granted`: nothing that counts what was collected reads it.
    grant(ref, { demo: true, ends: new Date(Date.now() + DAY).toISOString() });
    const l = db.prepare('SELECT download_token FROM licenses WHERE ref=?').get(ref) || {};
    return `/thanks/${ref}?k=${l.download_token || ''}`;
  }

  app.get('/studio/demo', studioOnly, (req, res) => {
    const S = require('./studio-views'); const is = on(req); const rows = list(); const live = rows.filter(r => r.status === 'active');
    const left = is ? Math.max(1, Math.round((until(req) - Date.now()) / 60000)) : 0;
    res.set('Cache-Control', 'private, no-store').send(V.layout({ studio: true, title: 'Demonstration · Studio · Watermark', path: '/studio/demo', body: `<section class="studio-wrap dmo">${S.nav('/studio/demo')}
<p class="k">Showing the house</p><h1>Demonstration.</h1>
<p class="lede">${is ? `On, in this browser, for another ${left} minute${left === 1 ? '' : 's'}. License any work here and no money is taken.` : 'Off. Turn it on before you show someone how a work is licensed, and nothing is charged.'}</p>
<form method="post" action="/studio/demo" class="dmo-f"><input type="hidden" name="${is ? 'off' : 'on'}" value="1"><button class="btn">${is ? 'Turn it off' : `Turn it on for ${HOURS} hours`}</button></form>
<ul class="dmo-l"><li>Only this browser, and only while it is signed in to the Studio. Everyone else pays as always.</li><li>The license is real for a day, then lapses. It is marked a demonstration, takes no collector’s number and is in no statement.</li><li>A print cannot be demonstrated: the order would go to the press. Asking a maker for a price works as it always does.</li><li>The register has a line of its own for it: a demonstration by the house, nothing paid. It is not counted as collected.</li></ul>
<h2>Demonstration licenses</h2>
${rows.length ? `<table class="tbl"><thead><tr><th>Made</th><th>Work</th><th>Use</th><th>Price shown</th><th>State</th></tr></thead><tbody>${rows.map(r => `<tr><td>${esc(String(r.created_at || '').slice(0, 16))}</td><td><a href="/w/${esc(r.slug)}">${esc(r.title)}</a></td><td>${esc(r.use_name)}</td><td>${V.money(r.price_cents || 0)}</td><td>${r.status === 'active' ? `In force until ${esc(String(r.ends_at || '').slice(0, 16).replace('T', ' '))} UTC` : 'Ended'}</td></tr>`).join('')}</tbody></table>
${live.length ? `<form method="post" action="/studio/demo/end" class="dmo-f"><button class="btn ghost">End the ${live.length} in force now</button></form>` : ''}` : '<p class="note">None yet.</p>'}
</section>` }));
  });
  app.post('/studio/demo', studioOnly, (req, res) => {
    if ((req.body || {}).off) res.cookie('wm_demo', '', { maxAge: 0, path: '/' });
    else res.cookie('wm_demo', mark(Date.now() + HOURS * 3600e3), { httpOnly: true, sameSite: 'lax', secure: /^https:/.test(C.base || ''), maxAge: HOURS * 3600e3, path: '/' });
    res.redirect('/studio/demo');
  });
  app.post('/studio/demo/end', studioOnly, (req, res) => {
    db.prepare("UPDATE licenses SET status='expired', ends_at=?, updated_at=datetime('now') WHERE money='demo' AND status='active'").run(new Date().toISOString());
    res.redirect('/studio/demo');
  });

  app.locals.demo = { on, take, list };
  return app.locals.demo;
}

module.exports = { mountDemo };
