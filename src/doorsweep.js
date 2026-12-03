// The door, swept (Will, 3 Dec: "we need to clear all these fake maker accounts made by bots"). The open door (/record,
// own.js) makes a maker from a name and an address typed by anyone, proven by nothing; a form-filler that gets past the
// door's small checks leaves an account behind each time. Such an account is recognised by what it never did:
//   - it was opened at the open door (`door_at` is stamped there alone) and has not been invited since (door 'record');
//   - its address was never proven (`email_ok` 0: nobody ever signed in to it with a code);
//   - nothing was ever brought in, sent, asked or written under it (no row in any table in SIGNS), and nothing was
//     written on its profile; it is not joined to a collector; the Studio is not holding it.
// A person who typed their address at the door and never came back looks the same, and loses nothing: there was nothing
// in the studio, and the door opens for the same address again. An account with one work in it is never touched.
//
// Two hands: the Studio clears them from Accounts (older than a day); and, once DOOR_SWEEP_DAYS is set in the host's
// environment (off until Will has read who is here), the house sweeps daily what is older than that many days. The register keeps its lines (it is only ever added to); one line,
// `door.swept`, says how many accounts were cleared, never who.
'use strict';
const ROLE = require('./role');
// A row in any of these under the maker is a sign of a person: the account stays.
const SIGNS = ['works', 'deliveries', 'imports', 'arrivals', 'house_asks', 'maker_passkeys', 'texts', 'recordings', 'films', 'manuscripts', 'tips', 'patrons', 'rights_requests', 'commission_msgs', 'maker_partners', 'people_groups', 'representation', 'sittings', 'payouts', 'maker_payouts', 'inboxes', 'feeds'];
// What the door itself, and the house after it, left under the account: these go with it.
const LEFT = ['uses', 'devices', 'maker_steps', 'first_week', 'notices', 'push_subs', 'keys'];
const WRITTEN = ['bio', 'site', 'instagram', 'portrait', 'emails', 'house', 'buyer_id', 'invited_at'];

function mountDoorSweep(app, { db, ledger, studioOnly }) {
  const has = (t, c) => { try { return !!db.prepare(`SELECT 1 FROM pragma_table_info('${t}') WHERE name=?`).get(c); } catch (e) { return false; } };
  try { db.exec('CREATE INDEX IF NOT EXISTS makers_door_at ON makers (door_at)'); } catch (e) { console.error('[door sweep] index', e.message); }
  // The statement is built once the house is up (other rooms add their tables as they mount), and only from tables and
  // columns this house has.
  let sql = null;
  const build = () => {
    if (sql) return sql;
    const signs = SIGNS.filter(t => has(t, 'maker_id')).map(t => `NOT EXISTS (SELECT 1 FROM ${t} x WHERE x.maker_id = m.id)`);
    const blank = WRITTEN.filter(c => has('makers', c)).map(c => (c === 'buyer_id' || c === 'invited_at' ? `m.${c} IS NULL` : `COALESCE(m.${c}, '') = ''`));
    sql = `FROM makers m WHERE m.door_at IS NOT NULL AND m.door_at < ? AND m.door = 'record' AND m.kind = 'maker' AND m.email_ok = 0 AND COALESCE(m.standing, 'open') = 'open' AND ${[...blank, ...signs].join(' AND ')}`;
    return sql;
  };
  const before = hours => new Date(Date.now() - hours * 3600e3).toISOString().slice(0, 19).replace('T', ' ');
  const count = (hours = 24) => Number(db.prepare(`SELECT COUNT(*) AS n ${build()}`).get(before(hours)).n) || 0;

  // Clear, a couple of hundred at a time, at most `most` in one go (the Studio's press must answer; the rest go on the
  // next press or the next sweep).
  function clear(hours = 24, most = 5000, by = 'house') {
    let gone = 0; const left = LEFT.filter(t => has(t, 'maker_id'));
    while (gone < most) {
      const ids = db.prepare(`SELECT m.id ${build()} ORDER BY m.id LIMIT 200`).all(before(hours)).map(r => Number(r.id));
      if (!ids.length) break;
      const q = ids.map(() => '?').join(',');
      for (const t of left) { try { db.prepare(`DELETE FROM ${t} WHERE maker_id IN (${q})`).run(...ids); } catch (e) { console.error('[door sweep]', t, e.message); } }
      let n = 0;
      try { n = Number(db.prepare(`DELETE FROM makers WHERE id IN (${q})`).run(...ids).changes) || 0; } catch (e) { console.error('[door sweep] makers', e.message); break; }
      if (!n) break; // nothing went: do not go round again on the same rows
      gone += n;
    }
    if (gone) { ledger.append(db, 'door.swept', 'the-door', { accounts: gone, by }); console.log(`[door sweep] ${gone} unproven, empty accounts cleared (${by})`); }
    return gone;
  }

  // The Studio's line on Accounts, and its button.
  const prior = app.locals.houseAsksBlock;
  app.locals.houseAsksBlock = () => {
    let n = 0; try { n = count(24); } catch (e) { console.error('[door sweep] count', e.message); }
    const mine = n ? `<section class="ac-asks"><p class="k">At the door · ${n.toLocaleString('en-US')} never proven, never used</p><ul class="ac-askl"><li>${n === 1 ? 'One account was' : `${n.toLocaleString('en-US')} accounts were`} opened at the door more than a day ago with an address nobody has signed in to, and nothing was ever brought in. <form method="post" action="/studio/accounts/sweep" class="inline"><button class="link">Clear ${n === 1 ? 'it' : 'them'}</button></form></li></ul></section>` : '';
    return `<p><a href="/studio/accounts/who">Who is here, by what they did</a></p>` + mine + (prior ? prior() : '');
  };
  app.post('/studio/accounts/sweep', studioOnly, (req, res) => {
    const n = clear(24, 5000, 'studio'); let more = 0; try { more = count(24); } catch (e) { /* said below as none */ }
    res.redirect('/studio/accounts?ok=' + encodeURIComponent(n ? `${n.toLocaleString('en-US')} unproven, empty ${n === 1 ? 'account' : 'accounts'} cleared.${more ? ` ${more.toLocaleString('en-US')} more remain: press again.` : ''}` : 'Nothing to clear: every account at the door has been proven or used.'));
  });

  // Who is here (Will, 3 Dec: "we need to understand our user base… mostly fake, but we might have some"). One page for
  // the Studio alone: every maker's account by what it has done (brought work in; signed in with a code and brought
  // nothing; typed an address at the door and no more), the door by day, the addresses' domains, and the people
  // themselves, newest first, with the collectors after them. Named columns, each list under a LIMIT; never cached.
  const V = require('./views'), esc = V.esc;
  const day = v => String(v || '').slice(0, 10);
  app.get('/studio/accounts/who', studioOnly, (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase().slice(0, 80), show = ['used', 'looked', 'door'].includes(req.query.show) ? req.query.show : '';
    const conds = ["m.kind IN ('maker','company')"], args = [];
    if (q) { conds.push("(lower(m.name) LIKE ? OR lower(COALESCE(m.email,'')) LIKE ?)"); args.push(`%${q}%`, `%${q}%`); }
    if (show === 'used') conds.push('EXISTS (SELECT 1 FROM works w WHERE w.maker_id = m.id)');
    if (show === 'looked') conds.push('m.email_ok = 1 AND NOT EXISTS (SELECT 1 FROM works w WHERE w.maker_id = m.id)');
    if (show === 'door') conds.push('m.email_ok = 0 AND NOT EXISTS (SELECT 1 FROM works w WHERE w.maker_id = m.id)');
    const people = db.prepare(`SELECT m.id, m.handle, m.name, m.email, m.door, m.email_ok, m.created_at, m.door_at, m.standing,
      (SELECT COUNT(*) FROM works w WHERE w.maker_id = m.id) AS works,
      (SELECT MAX(d.last_at) FROM devices d WHERE d.maker_id = m.id) AS last_at
      FROM makers m WHERE ${conds.join(' AND ')} ORDER BY m.id DESC LIMIT 500`).all(...args);
    const tally = db.prepare(`SELECT COALESCE(m.door, 'house') AS door, m.email_ok AS ok, COUNT(*) AS n,
      SUM(CASE WHEN EXISTS (SELECT 1 FROM works w WHERE w.maker_id = m.id) THEN 1 ELSE 0 END) AS used
      FROM makers m WHERE m.kind IN ('maker','company') GROUP BY COALESCE(m.door, 'house'), m.email_ok`).all();
    const sum = { all: 0, used: 0, looked: 0, door: 0 };
    for (const t of tally) { const n = Number(t.n) || 0, u = Number(t.used) || 0; sum.all += n; sum.used += u; if (Number(t.ok) === 0) sum.door += n - u; else sum.looked += n - u; }
    const days = db.prepare("SELECT substr(m.door_at, 1, 10) AS day, COUNT(*) AS n, SUM(CASE WHEN m.email_ok = 1 THEN 1 ELSE 0 END) AS proven FROM makers m WHERE m.door_at IS NOT NULL AND m.door_at >= ? GROUP BY substr(m.door_at, 1, 10) ORDER BY substr(m.door_at, 1, 10) DESC LIMIT 31").all(before(31 * 24));
    const doms = new Map();
    for (const r of db.prepare("SELECT m.email, m.email_ok FROM makers m WHERE m.kind IN ('maker','company') AND m.email IS NOT NULL ORDER BY m.id DESC LIMIT 4000").all()) { const d = String(r.email).toLowerCase().split('@')[1] || '(none)'; const x = doms.get(d) || { n: 0, ok: 0 }; x.n++; if (Number(r.email_ok) !== 0) x.ok++; doms.set(d, x); }
    const topDoms = [...doms.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 40);
    let buyers = [];
    try { buyers = db.prepare(`SELECT b.id, b.email, b.created_at, (SELECT MAX(d.last_at) FROM devices d WHERE d.buyer_id = b.id) AS last_at FROM buyers b WHERE b.email IS NOT NULL${q ? " AND lower(b.email) LIKE ?" : ''} ORDER BY b.id DESC LIMIT 300`).all(...(q ? [`%${q}%`] : [])); } catch (e) { console.error('[who] collectors', e.message); }
    let sweepable = 0; try { sweepable = count(24); } catch (e) { /* shown as none */ }
    const kindOf = m => (Number(m.works) > 0 ? 'Brought work in' : Number(m.email_ok) === 0 ? 'Door only, unproven' : 'Signed in, brought nothing');
    const tab = (k, t, n) => `<a href="/studio/accounts/who${k ? `?show=${k}` : ''}"${show === k ? ' aria-current="page"' : ''}>${t} · ${Number(n).toLocaleString('en-US')}</a>`;
    res.set('Cache-Control', 'private, no-store');
    res.send(V.layout({ studio: true, title: 'Who is here · Watermark', body: `<section class="studio-wrap">${require('./studio-views').nav('/studio/accounts')}
<p class="k"><a href="/studio/accounts">Accounts</a> · Who is here</p><h1>Who is here, by what they did.</h1>
<p>${tab('', 'Every maker account', sum.all)} &nbsp; ${tab('used', 'Brought work in', sum.used)} &nbsp; ${tab('looked', 'Signed in, brought nothing', sum.looked)} &nbsp; ${tab('door', 'Door only, unproven', sum.door)}</p>
<p><small>An address is proven when someone has signed in to it with the code the house sent, or was invited. &ldquo;Door only&rdquo; is a name and an address typed at the open door and nothing since.${sweepable ? ` ${sweepable.toLocaleString('en-US')} of these are older than a day and can be cleared from <a href="/studio/accounts">Accounts</a>.` : ''}</small></p>
<form method="get" class="inline"><input name="q" value="${esc(q)}" maxlength="80" placeholder="A name, an address or a domain" aria-label="Find an account">${show ? `<input type="hidden" name="show" value="${esc(show)}">` : ''} <button class="link">Find</button></form>
<table class="tbl"><thead><tr><th>Name</th><th>Address</th><th>Opened</th><th>Door</th><th>What they did</th><th>Works</th><th>Last here</th></tr></thead><tbody>${people.map(m => `<tr><td><b>${esc(m.name)}</b>${m.standing === 'held' ? '<br><small>Held</small>' : ''}</td><td>${esc(m.email || '')}</td><td>${esc(day(m.door_at || m.created_at))}</td><td>${esc(m.door || 'house')}</td><td>${kindOf(m)}</td><td>${Number(m.works) || 0}</td><td>${esc(day(m.last_at))}</td></tr>`).join('') || '<tr><td colspan="7">Nobody matches.</td></tr>'}</tbody></table>${people.length >= 500 ? '<p><small>The newest 500 are shown; find a name or a domain to see the rest.</small></p>' : ''}
<p class="k">The door, by day · the last month</p>
<table class="tbl"><thead><tr><th>Day</th><th>Opened at the door</th><th>Since proven</th></tr></thead><tbody>${days.map(d => `<tr><td>${esc(d.day)}</td><td>${Number(d.n) || 0}</td><td>${Number(d.proven) || 0}</td></tr>`).join('') || '<tr><td colspan="3">Nobody came to the door this month.</td></tr>'}</tbody></table>
<p class="k">Where the addresses are · the newest 4,000 accounts</p>
<table class="tbl"><thead><tr><th>Domain</th><th>Accounts</th><th>Proven</th></tr></thead><tbody>${topDoms.map(([d, x]) => `<tr><td><a href="/studio/accounts/who?q=${encodeURIComponent('@' + d)}">${esc(d)}</a></td><td>${x.n}</td><td>${x.ok}</td></tr>`).join('')}</tbody></table>
<p class="k">Collectors · the newest ${buyers.length}</p>
<table class="tbl"><thead><tr><th>Address</th><th>Since</th><th>Last here</th></tr></thead><tbody>${buyers.map(b => `<tr><td>${esc(b.email)}</td><td>${esc(day(b.created_at))}</td><td>${esc(day(b.last_at))}</td></tr>`).join('') || '<tr><td colspan="3">None.</td></tr>'}</tbody></table></section>` }));
  });

  const days = () => { const d = Number(process.env.DOOR_SWEEP_DAYS); return Number.isFinite(d) && process.env.DOOR_SWEEP_DAYS !== undefined && process.env.DOOR_SWEEP_DAYS !== '' ? d : 0; };
  const daily = () => { const d = days(); if (d > 0) { try { clear(d * 24, 20000, 'house'); } catch (e) { console.error('[door sweep]', e.message); } } };
  if (!app.locals.noTimers && process.env.NODE_ENV !== 'test' && ROLE.chores && app.locals.governor) { app.locals.governor.boot('door sweep', async () => daily()); setInterval(daily, 24 * 3600e3).unref(); }

  app.locals.doorSweep = { count, clear, daily };
  return app.locals.doorSweep;
}
module.exports = { mountDoorSweep };
