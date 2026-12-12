'use strict';
// The rights desk (Will, 8 Dec: "usage rights is absolutely essential… the rights layer"; #391). A company, or
// anyone who has licensed work here, sees every license they hold in one place: the work, the maker, the use, where
// it may run, from when and until when, how many days are left, the certificate, and the way to renew. Until now a
// licensee had a page per license and a letter thirty days before each ended (app.js `sweep`); nobody could answer
// "what may we use today, and what lapses next month" without opening each one.
// Whose desk: the licenses whose `licensee_email` is the signed-in person's address. Signing in is the proof (a code
// to that address); the desk makes no link of its own to mail, so it is no new way to send letters to a stranger.
// It changes no license. Renewing goes through the license's own door (/license/<slug>?use=…&renews=<ref>),
// where the maker's price and the house's share are said as for any order.
// (12 Dec) The agency's desk. Will, after meeting an advertiser: "They need to be able to manage all of their clients,
// their placements, their relationships with creators. And be able to see all of their licenses in one view. And
// manage their various users with different access levels." So the desk, which only read, now keeps four things of the
// holder's own, none of which changes a license:
//   - the file: each license filed under a client, a campaign and a job number (`rights_files`); the list filters by
//     client, and Clients counts each one's licenses, what is ending, and what is running;
//   - placements: where a licensed work is running, in which market, from when to when (`rights_placements`), each
//     read against its license's dates and said plainly: inside the license, begins before it, runs past it. The
//     desk checks dates only; it cannot know a market or a channel from a line of words, and says so;
//   - creators: every artist the desk holds work from, what is in force, a line of the desk's own notes
//     (`rights_makers`), and the door to work with them again;
//   - people and what each may do (`rights_shares.role`): look; file and record placements; also name people. Only
//     the holder names someone who may name people, and only the holder renews or pays.
// A use that is a keepsake or a print (kind 'print', the Collect) is the person's own and lives under You; the desk
// lists licenses of a use (kind 'license').
const MAX = 2000; // what one desk lists; the LIMIT below says the same number
const SOON_DAYS = 30;

function mountRightsDesk(app, { db, V, C = {}, buyerOf }) {
  const { esc } = V;
  const noStore = res => res.set('Cache-Control', 'private, no-store').set('X-Robots-Tag', 'noindex');
  const me = req => {
    const b = buyerOf(req); if (b && b.email) return b;
    const m = app.locals.accounts && app.locals.accounts.makerOf ? app.locals.accounts.makerOf(req) : null;
    return m && m.email ? { id: null, email: m.email } : null;
  };
  const said = d => { const t = new Date(d); return isNaN(t) ? '' : t.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }); };
  const K = require('./contract');
  // Where it may run: the territory, then the channels and whether it may be paid for, each only when the license says so.
  const where = l => { try { const r = l.rights ? JSON.parse(l.rights) : null; const c = r ? K.channelsOf(r.channels) : null; return [r && r.territory && r.territory.name ? `${r.territory.name} only` : 'Worldwide', c && c.on.length ? `online only on ${K.channelNames(c)}` : null, c && !c.paid ? 'not as paid advertising' : null].filter(Boolean).join('; '); } catch (e) { return 'Worldwide'; } };

  // A company's desk is read by more than one person (#391). The holder names the colleagues who may see it; each
  // signs in with their own address and sees the holder's licenses beside any of their own. Seeing is all it gives:
  // a colleague cannot renew in the holder's name or name further colleagues. No letter is sent by naming one.
  db.exec(`CREATE TABLE IF NOT EXISTS rights_shares (owner_email TEXT NOT NULL, viewer_email TEXT NOT NULL, at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (owner_email, viewer_email));
    CREATE INDEX IF NOT EXISTS rights_shares_viewer ON rights_shares (viewer_email)`);
  const SHARE_MAX = 25;
  const lower = e => String(e || '').trim().toLowerCase();
  const okEmail = e => /^[^\s@<>"',;]{1,64}@[^\s@<>"',;]{1,190}\.[a-z]{2,24}$/.test(e);
  const sharedBy = email => db.prepare('SELECT viewer_email FROM rights_shares WHERE owner_email=? ORDER BY at, viewer_email LIMIT 25').all(lower(email)).map(r => r.viewer_email);
  const sharedWith = email => db.prepare('SELECT owner_email FROM rights_shares WHERE viewer_email=? ORDER BY at, owner_email LIMIT 25').all(lower(email)).map(r => r.owner_email);

  if (!db.prepare("SELECT 1 AS x FROM pragma_table_info('rights_shares') WHERE name='role'").get()) db.exec("ALTER TABLE rights_shares ADD COLUMN role TEXT NOT NULL DEFAULT 'view'");
  db.exec(`CREATE TABLE IF NOT EXISTS rights_files (owner_email TEXT NOT NULL, ref TEXT NOT NULL, client TEXT, campaign TEXT, job TEXT, by_email TEXT, at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (owner_email, ref));
    CREATE TABLE IF NOT EXISTS rights_placements (id INTEGER PRIMARY KEY, owner_email TEXT NOT NULL, ref TEXT NOT NULL, place TEXT NOT NULL, market TEXT, starts TEXT, ends TEXT, by_email TEXT, at TEXT NOT NULL DEFAULT (datetime('now')));
    CREATE INDEX IF NOT EXISTS rights_placements_owner ON rights_placements (owner_email, ref);
    CREATE TABLE IF NOT EXISTS rights_makers (owner_email TEXT NOT NULL, maker_id INTEGER NOT NULL, note TEXT, by_email TEXT, at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (owner_email, maker_id))`);
  const ROLES = [['view', 'May look'], ['manage', 'May file and record placements'], ['admin', 'May also name people']];
  const roleName = r => (ROLES.find(x => x[0] === r) || ROLES[0])[1];
  const teamOf = email => db.prepare('SELECT viewer_email AS email, role FROM rights_shares WHERE owner_email=? ORDER BY at, viewer_email LIMIT 25').all(lower(email));
  const roleOn = (meE, owner) => lower(meE) === lower(owner) ? 'owner' : ((db.prepare('SELECT role FROM rights_shares WHERE owner_email=? AND viewer_email=?').get(lower(owner), lower(meE)) || {}).role || null);
  const may = (role, what) => what === 'people' ? role === 'owner' || role === 'admin' : what === 'file' ? role === 'owner' || role === 'admin' || role === 'manage' : !!role;
  const txt = (v, n) => String(v == null ? '' : v).replace(/[<>\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
  const dayOf = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : null;
  // A placement read against its license: dates only.
  const fit = (l, p) => {
    if (l.state === 'asked' || l.state === 'unpaid') return { ok: false, say: 'Not licensed yet' };
    const s = l.starts_at ? l.starts_at.slice(0, 10) : null, e = l.ends_at ? l.ends_at.slice(0, 10) : null;
    if (p.starts && s && p.starts < s) return { ok: false, say: `Begins before the license (${said(l.starts_at)})` };
    if (e && p.ends && p.ends > e) return { ok: false, say: `Runs past the license (${said(l.ends_at)})` };
    if (e && !p.ends) return { ok: l.state !== 'lapsed', say: l.state === 'lapsed' ? `No end given; the license ended ${said(l.ends_at)}` : `No end given; the license ends ${said(l.ends_at)}` };
    if (l.state === 'lapsed' && !p.ends) return { ok: false, say: 'The license has ended' };
    return { ok: true, say: 'Inside the license' };
  };
  // The desk's own file laid over the rows: client, campaign, job, and the placements of each.
  const dress = rows => {
    const F = {}, P = {};
    for (const o of [...new Set(rows.map(r => r.at))]) {
      for (const f of db.prepare('SELECT ref, client, campaign, job FROM rights_files WHERE owner_email=? LIMIT 2500').all(o)) F[o + '|' + f.ref] = f;
      for (const p of db.prepare('SELECT id, ref, place, market, starts, ends FROM rights_placements WHERE owner_email=? ORDER BY ref, starts, id LIMIT 4000').all(o)) (P[o + '|' + p.ref] = P[o + '|' + p.ref] || []).push(p);
    }
    return rows.map(l => { const f = F[l.at + '|' + l.ref] || {}; return { ...l, client: f.client || '', campaign: f.campaign || '', job: f.job || '', placements: (P[l.at + '|' + l.ref] || []).map(p => ({ ...p, fit: fit(l, p) })) }; });
  };

  // Every license held at this address, the soonest to end first within what is in force.
  function held(email, now = Date.now()) {
    const rows = db.prepare(`SELECT l.ref, l.status, l.starts_at, l.ends_at, l.created_at, l.licensee_company, l.licensee_name, l.rights, l.intended_use,
        w.slug, w.title, w.status AS work_status, u.name AS use_name, u.key AS use_key, m.name AS maker, m.id AS maker_id, m.handle AS maker_handle
      FROM licenses l JOIN works w ON w.id=l.work_id JOIN uses u ON u.id=l.use_id JOIN makers m ON m.id=w.maker_id
      WHERE LOWER(l.licensee_email)=? AND u.kind='license' AND l.status IN ('active','expired','requested','awaiting_payment')
      ORDER BY l.created_at DESC, l.id DESC LIMIT 2000`).all(String(email).toLowerCase());
    const out = rows.map(l => {
      const ends = l.ends_at ? Date.parse(l.ends_at) : null;
      const lapsed = l.status === 'expired' || (l.status === 'active' && ends != null && ends < now);
      const state = l.status === 'requested' ? 'asked' : l.status === 'awaiting_payment' ? 'unpaid' : lapsed ? 'lapsed' : (ends != null && ends - now <= SOON_DAYS * 864e5) ? 'ending' : 'in force';
      const days = ends != null && !lapsed && l.status === 'active' ? Math.max(0, Math.ceil((ends - now) / 864e5)) : null;
      return { ...l, state, days, where: where(l), holder: l.licensee_company || l.licensee_name, at: String(email).toLowerCase() };
    });
    const rank = { ending: 0, 'in force': 1, unpaid: 2, asked: 3, lapsed: 4 };
    out.sort((a, b) => rank[a.state] - rank[b.state] || (a.ends_at && b.ends_at ? (a.state === 'lapsed' ? b.ends_at.localeCompare(a.ends_at) : a.ends_at.localeCompare(b.ends_at)) : a.ends_at ? -1 : b.ends_at ? 1 : 0));
    return out;
  }
  // A license that came by a brief (briefs.js) is not a row of `licenses`: it is the brief's own agreement, running
  // from the day the work was approved. The desk lists those too, in the same shape.
  const BUSES = { commercial: 'For a company', campaign: 'Before an audience' };
  function byBrief(email, now = Date.now()) {
    let rows = []; try { rows = db.prepare(`SELECT b.ref, b.token, b.title, b.company, b.uses, b.territory, b.term, b.exclusive, b.channels, b.organic, b.approved_at, m.name AS maker, m.id AS maker_id, m.handle AS maker_handle
      FROM briefs b LEFT JOIN brief_answers a ON a.id=b.proposal_id LEFT JOIN makers m ON m.id=a.maker_id
      WHERE LOWER(b.email)=? AND b.kind='brand' AND b.status='done' AND b.approved_at IS NOT NULL ORDER BY b.approved_at DESC, b.id DESC LIMIT 500`).all(String(email).toLowerCase()); } catch (e) { rows = []; }
    return rows.map(b => {
      const start = Date.parse(String(b.approved_at).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(b.approved_at) ? '' : 'Z'));
      const end = +b.term ? (() => { const d = new Date(start); d.setUTCMonth(d.getUTCMonth() + +b.term); return d; })() : null;
      const ends_at = end ? end.toISOString() : null, lapsed = !!end && end.getTime() < now;
      const state = lapsed ? 'lapsed' : end && end.getTime() - now <= SOON_DAYS * 864e5 ? 'ending' : 'in force';
      const c = K.channelsOf({ on: String(b.channels || '').split(',').filter(Boolean), paid: b.organic ? 'no' : '' });
      const wh = [b.territory === 'world' ? 'Worldwide' : 'United States only', c && c.on.length ? `online only on ${K.channelNames(c)}` : null, c && !c.paid ? 'not as paid advertising' : null, b.exclusive ? 'exclusive' : null].filter(Boolean).join('; ');
      return { ref: b.ref, brief: b.token, title: b.title, maker: b.maker || '', maker_id: b.maker_id || null, maker_handle: b.maker_handle || null, use_name: String(b.uses || '').split(',').filter(Boolean).map(k => BUSES[k] || k).join(' and ') || 'For a company', where: wh, holder: b.company,
        starts_at: isNaN(start) ? null : new Date(start).toISOString(), ends_at, state, days: end && !lapsed ? Math.max(0, Math.ceil((end.getTime() - now) / 864e5)) : null, at: String(email).toLowerCase(), work_status: null, slug: null };
    });
  }
  const rank = { ending: 0, 'in force': 1, unpaid: 2, asked: 3, lapsed: 4 };
  const order = rows => rows.sort((a, b) => rank[a.state] - rank[b.state] || (a.ends_at && b.ends_at ? (a.state === 'lapsed' ? b.ends_at.localeCompare(a.ends_at) : a.ends_at.localeCompare(b.ends_at)) : a.ends_at ? -1 : b.ends_at ? 1 : 0));
  const all = email => order([...held(email), ...byBrief(email)]);
  // The desk a person sees: their own licenses, then those of each holder who named them.
  const desk = email => { const mine = all(email); const theirs = sharedWith(email).flatMap(o => { const role = roleOn(email, o); return all(o).map(l => ({ ...l, shared: true, role })); }); return dress(theirs.length ? [...mine.map(l => ({ ...l, role: 'owner' })), ...theirs] : mine.map(l => ({ ...l, role: 'owner' }))); };
  const tally = rows => ({ force: rows.filter(r => r.state === 'in force' || r.state === 'ending').length, ending: rows.filter(r => r.state === 'ending').length, lapsed: rows.filter(r => r.state === 'lapsed').length, waiting: rows.filter(r => r.state === 'asked' || r.state === 'unpaid').length });
  const renewHref = l => `/license/${encodeURIComponent(l.slug)}?use=${encodeURIComponent(l.use_key)}&renews=${encodeURIComponent(l.ref)}`;
  const until = l => (l.state === 'asked' ? 'Asked of the maker' : l.state === 'unpaid' ? 'Waiting for payment' : !l.ends_at ? 'No end' : l.state === 'lapsed' ? `Ended ${said(l.ends_at)}` : `${said(l.ends_at)} · ${l.days} day${l.days === 1 ? '' : 's'} left`);

  const VIEWS = [['all', 'Licenses'], ['clients', 'Clients'], ['placements', 'Placements'], ['creators', 'Creators'], ['people', 'People']];
  const span = p => `${p.starts ? said(p.starts) : 'No start given'} to ${p.ends ? said(p.ends) : 'no end given'}`;
  const one = l => `/yours/licenses/r/${encodeURIComponent(l.ref)}${l.shared ? `?desk=${encodeURIComponent(l.at)}` : ''}`;
  const head = (b, view, inner, n) => `<section class="rgd">
<header class="rgd-h"><p class="k">Rights · private to you</p><h1>What you may use</h1>
${n}
<nav class="rgd-tabs" aria-label="The desk">${VIEWS.map(([k, l]) => `<a href="/yours/licenses${k === 'all' ? '' : `?view=${k}`}"${k === view ? ' aria-current="page"' : ''}>${l}</a>`).join('')}</nav></header>
${inner}
<p class="rgd-f">Each record is the license itself: what it allows, for whom, and its line on the register. A letter is sent ${SOON_DAYS} days before a license ends. Clients, campaigns, placements and notes are your desk’s own; they change no license and the artist does not see them. A placement is read against its license’s dates only.</p>
</section>`;
  function peopleBox(owner, role, q) {
    const team = teamOf(owner); const can = may(role, 'people'); const grant = role === 'owner' ? ROLES : ROLES.slice(0, 2);
    return `<section class="rgd-team"><h2>${role === 'owner' ? 'Who works at this desk' : `The desk held at ${esc(owner)}`}</h2>
${team.length ? `<ul>${team.map(t => `<li><span>${esc(t.email)}<small class="rgd-m">${esc(roleName(t.role))}</small></span>${can && (role === 'owner' || t.role !== 'admin') ? `<form method="post" action="/yours/licenses/share"><input type="hidden" name="desk" value="${esc(owner)}"><input type="hidden" name="email" value="${esc(t.email)}"><input type="hidden" name="undo" value="1"><button aria-label="Take ${esc(t.email)} off this desk">Remove</button></form>` : ''}</li>`).join('')}</ul>` : '<p class="rgd-m">Only you.</p>'}
${q.said === 'bad' ? '<p class="err" role="alert">That does not read as an email address.</p>' : q.said === 'full' ? `<p class="err" role="alert">A desk is shown to at most ${SHARE_MAX} people.</p>` : ''}
${can ? `<form method="post" action="/yours/licenses/share" class="rgd-tf"><input type="hidden" name="desk" value="${esc(owner)}"><label for="rgd-e-${esc(owner)}">A colleague’s email</label><input id="rgd-e-${esc(owner)}" name="email" type="email" required maxlength="254" autocomplete="off"><label for="rgd-r-${esc(owner)}">What they may do</label><select id="rgd-r-${esc(owner)}" name="role">${grant.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select><button>Add them to this desk</button></form>
<p class="rgd-m">They sign in with that address. Naming someone again changes what they may do. Only the holder of the licenses renews or pays. No letter is sent; tell them yourself.</p>` : `<p class="rgd-m">You are here as: ${esc(roleName(role).toLowerCase())}.</p>`}</section>`;
  }
  app.get('/yours/licenses', (req, res) => {
    noStore(res); const b = me(req);
    if (!b) return res.redirect('/signin?next=' + encodeURIComponent('/yours/licenses'));
    const every = desk(b.email); const t = tally(every); const from = sharedWith(b.email);
    const view = VIEWS.some(v => v[0] === req.query.view) ? req.query.view : 'all';
    const client = typeof req.query.client === 'string' ? req.query.client.slice(0, 80) : null;
    const rows = client == null ? every : every.filter(l => (l.client || '') === client);
    const allP = every.flatMap(l => l.placements), outP = allP.filter(p => !p.fit.ok).length;
    const fig = (n, l, href, warn) => `<a class="rgd-fig${warn && n ? ' rgd-figw' : ''}" href="${href}"><b>${n}</b><span>${l}</span></a>`;
    const count = every.length ? `<div class="rgd-figs">${fig(t.force, 'in force', '/yours/licenses')}${fig(t.ending, `ending within ${SOON_DAYS} days`, '/yours/licenses', true)}${fig(allP.length, allP.length === 1 ? 'placement' : 'placements', '/yours/licenses?view=placements')}${fig(outP, 'outside a license', '/yours/licenses?view=placements', true)}</div><p class="rgd-n">Held at ${esc(b.email)}.${t.lapsed ? ` ${t.lapsed} ended.` : ''}${t.waiting ? ` ${t.waiting} waiting.` : ''}</p>` : `<p class="rgd-n">Every license held at your address, in one place. Held at ${esc(b.email)}.</p>`;
    const none = `<p class="rgd-none">No license is held at this address yet. A license bought or granted under another address is listed when you sign in with that one. <a href="/brands">Work with an artist</a>.</p>`;
    const filed = l => [l.client, l.campaign, l.job].filter(Boolean).map(esc).join(' · ');
    const off = l => l.placements.filter(p => !p.fit.ok).length;
    const row = l => `<tr class="rgd-r rgd-${l.state.replace(' ', '-')}">
<th scope="row">${l.work_status === 'held' ? `<a class="rgd-w" href="/w/${esc(l.slug)}"><img src="/img/${esc(l.slug)}/thumb" alt="" loading="lazy" draggable="false"><span>${esc(V.tidy ? V.tidy(l.title) : l.title)}</span></a>` : `<span class="rgd-w"><span>${esc(l.title || 'Untitled')}</span></span>`}<span class="rgd-m">${esc(l.maker)}</span></th>
<td data-k="Client">${filed(l) || '<span class="rgd-m">Not filed</span>'}${l.placements.length ? `<span class="rgd-m${off(l) ? ' rgd-warn' : ''}">${l.placements.length} placement${l.placements.length === 1 ? '' : 's'}${off(l) ? `, ${off(l)} outside the license` : ''}</span>` : ''}${may(l.role, 'file') ? ` <a class="rgd-file" href="${esc(one(l))}">${filed(l) || l.placements.length ? 'Open' : 'File it'}<span class="vh"> ${esc(l.ref)}</span></a>` : ''}</td>
<td data-k="Use">${esc(l.use_name)}</td>
<td data-k="Where">${esc(l.where)}</td>
<td data-k="From">${l.starts_at ? esc(said(l.starts_at)) : ''}</td>
<td data-k="Until"><span class="rgd-s">${esc(until(l))}</span></td>
<td data-k="Record">${l.brief ? (l.shared ? esc(l.ref) : `<a href="/b/${esc(l.brief)}">${esc(l.ref)}</a>`) : `<a href="/c/${esc(l.ref)}">${esc(l.ref)}</a>`}${(l.state === 'ending' || l.state === 'lapsed') && l.work_status === 'held' && !l.shared ? ` <a class="rgd-renew" href="${esc(renewHref(l))}">Renew</a>` : ''}${l.shared ? `<span class="rgd-m">Held at ${esc(l.at)}</span>` : ''}</td></tr>`;
    let inner;
    if (view === 'clients') {
      const G = new Map(); for (const l of every) { const k = l.client || ''; if (!G.has(k)) G.set(k, []); G.get(k).push(l); }
      const keys = [...G.keys()].sort((x, y) => (x === '') - (y === '') || x.localeCompare(y));
      inner = every.length ? `<ul class="rgd-cl">${keys.map(k => { const ls = G.get(k), tt = tally(ls); const camps = [...new Set(ls.map(l => l.campaign).filter(Boolean))]; const pl = ls.flatMap(l => l.placements); const bad = pl.filter(p => !p.fit.ok).length;
        return `<li><a href="/yours/licenses?client=${encodeURIComponent(k)}"><b>${k ? esc(k) : 'Not filed under a client'}</b><span>${tt.force} in force${tt.ending ? `, ${tt.ending} ending within ${SOON_DAYS} days` : ''}${tt.lapsed ? `, ${tt.lapsed} ended` : ''}${tt.waiting ? `, ${tt.waiting} waiting` : ''}</span><span>${pl.length} placement${pl.length === 1 ? '' : 's'}${bad ? `, <em class="rgd-warn">${bad} outside the license</em>` : ''}</span>${camps.length ? `<span class="rgd-m">${camps.map(esc).join(' · ')}</span>` : ''}</a></li>`; }).join('')}</ul>
<p class="rgd-m">A license is filed under a client from its own page: open it from Licenses.</p>` : none;
    } else if (view === 'placements') {
      const pl = every.flatMap(l => l.placements.map(p => ({ p, l }))).sort((x, y) => (x.p.fit.ok - y.p.fit.ok) || String(x.p.ends || '9999').localeCompare(String(y.p.ends || '9999')));
      inner = pl.length ? `<div class="rgd-x"><table class="rgd-t"><thead><tr><th scope="col">Where it runs</th><th scope="col">Market</th><th scope="col">Dates</th><th scope="col">Against the license</th><th scope="col">Work</th><th scope="col">Client</th></tr></thead><tbody>${pl.map(({ p, l }) => `<tr class="rgd-r${p.fit.ok ? '' : ' rgd-out'}"><th scope="row">${esc(p.place)}</th><td data-k="Market">${esc(p.market || '')}</td><td data-k="Dates">${esc(span(p))}</td><td data-k="Against the license"><span class="${p.fit.ok ? 'rgd-fine' : 'rgd-warn'}">${esc(p.fit.say)}</span></td><td data-k="Work">${may(l.role, 'file') ? `<a href="${esc(one(l))}">${esc(l.title || 'Untitled')}</a>` : esc(l.title || 'Untitled')}<span class="rgd-m">${esc(l.maker)} · ${esc(l.ref)}</span></td><td data-k="Client">${filed(l)}</td></tr>`).join('')}</tbody></table></div>` : `<p class="rgd-none">No placement is recorded yet. Open a license from Licenses and say where it is running; the desk reads each against the license’s dates.</p>`;
    } else if (view === 'creators') {
      const G = new Map(); for (const l of every) { if (!l.maker_id) continue; const k = l.at + '|' + l.maker_id; if (!G.has(k)) G.set(k, []); G.get(k).push(l); }
      const notes = {}; for (const o of [...new Set(every.map(l => l.at))]) for (const n of db.prepare('SELECT maker_id, note FROM rights_makers WHERE owner_email=? LIMIT 2500').all(o)) notes[o + '|' + n.maker_id] = n.note;
      inner = G.size ? `<ul class="rgd-cr">${[...G.entries()].sort((x, y) => y[1].length - x[1].length).map(([k, ls]) => { const l0 = ls[0], tt = tally(ls); const clients = [...new Set(ls.map(l => l.client).filter(Boolean))];
        return `<li><div><b>${l0.maker_handle ? `<a href="/m/${esc(l0.maker_handle)}">${esc(l0.maker)}</a>` : esc(l0.maker)}</b><span>${ls.length} license${ls.length === 1 ? '' : 's'}, ${tt.force} in force${tt.ending ? `, ${tt.ending} ending within ${SOON_DAYS} days` : ''}</span>${clients.length ? `<span class="rgd-m">For ${clients.map(esc).join(', ')}</span>` : ''}${l0.shared ? `<span class="rgd-m">Held at ${esc(l0.at)}</span>` : ''}</div>
${may(l0.role, 'file') ? `<form method="post" action="/yours/licenses/creator" class="rgd-nf"><input type="hidden" name="desk" value="${esc(l0.at)}"><input type="hidden" name="maker" value="${l0.maker_id}"><label for="rgd-n-${esc(k)}">Your desk’s note on ${esc(l0.maker)}</label><input id="rgd-n-${esc(k)}" name="note" maxlength="400" value="${esc(notes[k] || '')}" placeholder="Who knows them; how they like to work"><button>Keep</button></form>` : notes[k] ? `<p class="rgd-m">${esc(notes[k])}</p>` : ''}
${l0.maker_handle ? `<a class="rgd-renew" href="/brands?to=${encodeURIComponent(l0.maker_handle)}">Work with ${esc(String(l0.maker).split(/\s+/)[0])} again</a>` : ''}</li>`; }).join('')}</ul>
<p class="rgd-m">Notes are your desk’s own. The artist does not see them.</p>` : none;
    } else if (view === 'people') {
      inner = peopleBox(lower(b.email), 'owner', req.query) + from.map(o => peopleBox(o, roleOn(b.email, o), {})).join('');
    } else {
      const clients = [...new Set(every.map(l => l.client).filter(Boolean))].sort((x, y) => x.localeCompare(y));
      inner = every.length ? `${clients.length ? `<p class="rgd-flt"><a href="/yours/licenses"${client == null ? ' aria-current="true"' : ''}>All</a>${clients.map(c => `<a href="/yours/licenses?client=${encodeURIComponent(c)}"${client === c ? ' aria-current="true"' : ''}>${esc(c)}</a>`).join('')}<a href="/yours/licenses?client="${client === '' ? ' aria-current="true"' : ''}>Not filed</a></p>` : ''}
<div class="rgd-x"><table class="rgd-t"><thead><tr><th scope="col">Work</th><th scope="col">Client</th><th scope="col">Use</th><th scope="col">Where</th><th scope="col">From</th><th scope="col">Until</th><th scope="col">Record</th></tr></thead><tbody>${rows.map(row).join('')}</tbody></table></div>
<p class="rgd-a"><a href="/yours/licenses.csv">Download the list (CSV)</a></p>
${from.length ? `<p class="rgd-m">You also see the desk${from.length === 1 ? '' : 's'} of ${from.map(esc).join(', ')}.</p>` : ''}` : none;
    }
    res.send(V.layout({ title: 'Rights · Watermark', path: '/yours', body: head(b, client != null ? 'none' : view, inner, count) }));
  });

  // One license on the desk: where it is filed, and where it is running.
  const find = (req, b) => { const rows = desk(b.email).filter(l => l.ref === req.params.ref); const want = lower(req.query.desk || (req.body || {}).desk || ''); return rows.find(l => want ? l.at === want : !l.shared) || rows[0] || null; };
  app.get('/yours/licenses/r/:ref', (req, res) => {
    noStore(res); const b = me(req);
    if (!b) return res.redirect('/signin?next=' + encodeURIComponent(req.originalUrl));
    const l = find(req, b); if (!l) return res.redirect('/yours/licenses');
    const can = may(l.role, 'file'); const act = `/yours/licenses/r/${encodeURIComponent(l.ref)}`; const dk = `<input type="hidden" name="desk" value="${esc(l.at)}">`;
    const body = `<section class="rgd rgd-one"><header class="rgd-h"><p class="k"><a href="/yours/licenses">Rights</a> · ${esc(l.ref)}</p><h1>${esc(V.tidy ? V.tidy(l.title || 'Untitled') : l.title || 'Untitled')}</h1>
<p class="rgd-n">${esc(l.maker)}. ${esc(l.use_name)}; ${esc(l.where)}. ${esc(until(l))}.${l.shared ? ` Held at ${esc(l.at)}.` : ''} ${l.brief ? (l.shared ? '' : `<a href="/b/${esc(l.brief)}">The record</a>`) : `<a href="/c/${esc(l.ref)}">The license itself</a>`}</p></header>
${req.query.said === 'place' ? '<p class="err" role="alert">Say where it runs, please; and an end date cannot come before the start.</p>' : ''}
<section class="rgd-box"><h2>Where it is filed</h2>
${can ? `<form method="post" action="${act}/file" class="rgd-ff">${dk}<label>Client<input name="client" maxlength="80" value="${esc(l.client)}" autocomplete="off"></label><label>Campaign<input name="campaign" maxlength="80" value="${esc(l.campaign)}" autocomplete="off"></label><label>Job number<input name="job" maxlength="40" value="${esc(l.job)}" autocomplete="off"></label><button>Keep</button></form>` : `<p>${[l.client, l.campaign, l.job].filter(Boolean).map(esc).join(' · ') || 'Not filed.'}</p>`}</section>
<section class="rgd-box"><h2>Where it is running</h2>
${l.placements.length ? `<ul class="rgd-pl">${l.placements.map(p => `<li class="${p.fit.ok ? '' : 'rgd-out'}"><div><b>${esc(p.place)}</b>${p.market ? `<span>${esc(p.market)}</span>` : ''}<span>${esc(span(p))}</span><span class="${p.fit.ok ? 'rgd-fine' : 'rgd-warn'}">${esc(p.fit.say)}</span></div>${can ? `<form method="post" action="${act}/place/${p.id}/remove">${dk}<button aria-label="Take ${esc(p.place)} off the list">Remove</button></form>` : ''}</li>`).join('')}</ul>` : '<p class="rgd-m">Nothing recorded yet.</p>'}
${can ? `<form method="post" action="${act}/place" class="rgd-ff">${dk}<label>Where it runs<input name="place" required maxlength="120" placeholder="Instagram, paid; the spring billboard; the home page" autocomplete="off"></label><label>Market<input name="market" maxlength="80" placeholder="United States" autocomplete="off"></label><label>From<input name="starts" type="date"></label><label>Until<input name="ends" type="date"></label><button>Record the placement</button></form>
<p class="rgd-m">The desk reads the dates against the license and says when a placement begins before it or runs past it. It does not judge the market or the channel: read those against “${esc(l.where)}”.</p>` : ''}</section></section>`;
    res.send(V.layout({ title: `${l.ref} · Rights · Watermark`, path: '/yours', body }));
  });
  const writer = (req, res) => { noStore(res); const b = me(req); if (!b) { res.redirect('/signin?next=' + encodeURIComponent('/yours/licenses')); return null; } const l = find(req, b); if (!l || !may(l.role, 'file')) { res.redirect('/yours/licenses'); return null; } return { b, l, back: `/yours/licenses/r/${encodeURIComponent(l.ref)}${l.shared ? `?desk=${encodeURIComponent(l.at)}` : ''}` }; };
  app.post('/yours/licenses/r/:ref/file', (req, res) => { const c = writer(req, res); if (!c) return; const x = req.body || {};
    db.prepare('INSERT INTO rights_files (owner_email, ref, client, campaign, job, by_email) VALUES (?,?,?,?,?,?) ON CONFLICT(owner_email, ref) DO UPDATE SET client=excluded.client, campaign=excluded.campaign, job=excluded.job, by_email=excluded.by_email').run(c.l.at, c.l.ref, txt(x.client, 80) || null, txt(x.campaign, 80) || null, txt(x.job, 40) || null, lower(c.b.email));
    res.redirect(c.back); });
  app.post('/yours/licenses/r/:ref/place', (req, res) => { const c = writer(req, res); if (!c) return; const x = req.body || {}; const place = txt(x.place, 120), starts = dayOf(x.starts), ends = dayOf(x.ends);
    if (!place || (starts && ends && ends < starts) || c.l.placements.length >= 200) return res.redirect(c.back + (c.back.includes('?') ? '&' : '?') + 'said=place');
    db.prepare('INSERT INTO rights_placements (owner_email, ref, place, market, starts, ends, by_email) VALUES (?,?,?,?,?,?,?)').run(c.l.at, c.l.ref, place, txt(x.market, 80) || null, starts, ends, lower(c.b.email));
    res.redirect(c.back); });
  app.post('/yours/licenses/r/:ref/place/:id/remove', (req, res) => { const c = writer(req, res); if (!c) return; db.prepare('DELETE FROM rights_placements WHERE id=? AND owner_email=? AND ref=?').run(+req.params.id || 0, c.l.at, c.l.ref); res.redirect(c.back); });
  app.post('/yours/licenses/creator', (req, res) => { noStore(res); const b = me(req); if (!b) return res.redirect('/signin?next=' + encodeURIComponent('/yours/licenses')); const x = req.body || {}; const owner = lower(x.desk || b.email), mid = +x.maker || 0;
    if (may(roleOn(b.email, owner), 'file') && desk(b.email).some(l => l.at === owner && l.maker_id === mid)) db.prepare('INSERT INTO rights_makers (owner_email, maker_id, note, by_email) VALUES (?,?,?,?) ON CONFLICT(owner_email, maker_id) DO UPDATE SET note=excluded.note, by_email=excluded.by_email').run(owner, mid, txt(x.note, 400) || null, lower(b.email));
    res.redirect('/yours/licenses?view=creators'); });

  app.post('/yours/licenses/share', (req, res) => {
    noStore(res); const b = me(req);
    if (!b) return res.redirect('/signin?next=' + encodeURIComponent('/yours/licenses'));
    const x = req.body || {}; const mine = lower(b.email), e = lower(x.email), owner = lower(x.desk || mine); const back = '/yours/licenses?view=people';
    const my = roleOn(mine, owner); if (!may(my, 'people')) return res.redirect(back);
    const theirs = (db.prepare('SELECT role FROM rights_shares WHERE owner_email=? AND viewer_email=?').get(owner, e) || {}).role || null;
    // Someone who may name people is named, changed and removed by the holder alone.
    if (x.undo) { if (my === 'owner' || theirs !== 'admin') db.prepare('DELETE FROM rights_shares WHERE owner_email=? AND viewer_email=?').run(owner, e); return res.redirect(back); }
    if (!okEmail(e) || e === owner || e === mine) return res.redirect(back + '&said=bad');
    const role = ROLES.some(r => r[0] === x.role) && (x.role !== 'admin' || my === 'owner') ? x.role : 'view';
    if (theirs) { if (my === 'owner' || theirs !== 'admin') db.prepare('UPDATE rights_shares SET role=? WHERE owner_email=? AND viewer_email=?').run(role, owner, e); return res.redirect(back); }
    if (sharedBy(owner).length >= SHARE_MAX) return res.redirect(back + '&said=full');
    db.prepare('INSERT INTO rights_shares (owner_email, viewer_email, role) VALUES (?,?,?)').run(owner, e, role);
    res.redirect(back);
  });

  // The same list for a company's own records. A value that begins like a formula is written as text.
  app.get('/yours/licenses.csv', (req, res) => {
    noStore(res); const b = me(req);
    if (!b) return res.redirect('/signin?next=' + encodeURIComponent('/yours/licenses'));
    const cell = v => { let s = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };
    const base = String(C.base || '').replace(/\/$/, '');
    const lines = [['Reference', 'Work', 'Maker', 'Use', 'Where', 'Held by', 'From', 'Until', 'State', 'Days left', 'Record', 'Client', 'Campaign', 'Job', 'Placements', 'Placements outside the license'].map(cell).join(',')];
    for (const l of desk(b.email)) lines.push([l.ref, l.title, l.maker, l.use_name, l.where, l.holder, (l.starts_at || '').slice(0, 10), (l.ends_at || '').slice(0, 10), l.state, l.days == null ? '' : l.days, l.brief ? '' : `${base}/c/${l.ref}`, l.client, l.campaign, l.job, l.placements.map(p => `${p.place}${p.market ? ` (${p.market})` : ''} ${p.starts || ''} to ${p.ends || ''}`).join(' | '), l.placements.filter(p => !p.fit.ok).length].map(cell).join(','));
    res.set('Content-Type', 'text/csv; charset=utf-8').set('Content-Disposition', 'attachment; filename="watermark-rights.csv"').send('﻿' + lines.join('\r\n') + '\r\n');
  });

  app.locals.rightsdesk = { held, desk, tally, sharedBy, sharedWith, roleOn, fit };
  return app.locals.rightsdesk;
}

module.exports = { mountRightsDesk };
