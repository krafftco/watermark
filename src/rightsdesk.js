'use strict';
// The rights desk (Will, 8 Dec: "usage rights is absolutely essential… the rights layer"; #391). A company, or
// anyone who has licensed work here, sees every license they hold in one place: the work, the maker, the use, where
// it may run, from when and until when, how many days are left, the certificate, and the way to renew. Until now a
// licensee had a page per license and a letter thirty days before each ended (app.js `sweep`); nobody could answer
// "what may we use today, and what lapses next month" without opening each one.
// Whose desk: the licenses whose `licensee_email` is the signed-in person's address. Signing in is the proof (a code
// to that address); the desk makes no link of its own to mail, so it is no new way to send letters to a stranger.
// It reads; it changes nothing. Renewing goes through the license's own door (/license/<slug>?use=…&renews=<ref>),
// where the maker's price and the house's share are said as for any order.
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

  // Every license held at this address, the soonest to end first within what is in force.
  function held(email, now = Date.now()) {
    const rows = db.prepare(`SELECT l.ref, l.status, l.starts_at, l.ends_at, l.created_at, l.licensee_company, l.licensee_name, l.rights, l.intended_use,
        w.slug, w.title, w.status AS work_status, u.name AS use_name, u.key AS use_key, m.name AS maker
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
    let rows = []; try { rows = db.prepare(`SELECT b.ref, b.token, b.title, b.company, b.uses, b.territory, b.term, b.exclusive, b.channels, b.organic, b.approved_at, m.name AS maker
      FROM briefs b LEFT JOIN brief_answers a ON a.id=b.proposal_id LEFT JOIN makers m ON m.id=a.maker_id
      WHERE LOWER(b.email)=? AND b.kind='brand' AND b.status='done' AND b.approved_at IS NOT NULL ORDER BY b.approved_at DESC, b.id DESC LIMIT 500`).all(String(email).toLowerCase()); } catch (e) { rows = []; }
    return rows.map(b => {
      const start = Date.parse(String(b.approved_at).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(b.approved_at) ? '' : 'Z'));
      const end = +b.term ? (() => { const d = new Date(start); d.setUTCMonth(d.getUTCMonth() + +b.term); return d; })() : null;
      const ends_at = end ? end.toISOString() : null, lapsed = !!end && end.getTime() < now;
      const state = lapsed ? 'lapsed' : end && end.getTime() - now <= SOON_DAYS * 864e5 ? 'ending' : 'in force';
      const c = K.channelsOf({ on: String(b.channels || '').split(',').filter(Boolean), paid: b.organic ? 'no' : '' });
      const wh = [b.territory === 'world' ? 'Worldwide' : 'United States only', c && c.on.length ? `online only on ${K.channelNames(c)}` : null, c && !c.paid ? 'not as paid advertising' : null, b.exclusive ? 'exclusive' : null].filter(Boolean).join('; ');
      return { ref: b.ref, brief: b.token, title: b.title, maker: b.maker || '', use_name: String(b.uses || '').split(',').filter(Boolean).map(k => BUSES[k] || k).join(' and ') || 'For a company', where: wh, holder: b.company,
        starts_at: isNaN(start) ? null : new Date(start).toISOString(), ends_at, state, days: end && !lapsed ? Math.max(0, Math.ceil((end.getTime() - now) / 864e5)) : null, at: String(email).toLowerCase(), work_status: null, slug: null };
    });
  }
  const rank = { ending: 0, 'in force': 1, unpaid: 2, asked: 3, lapsed: 4 };
  const order = rows => rows.sort((a, b) => rank[a.state] - rank[b.state] || (a.ends_at && b.ends_at ? (a.state === 'lapsed' ? b.ends_at.localeCompare(a.ends_at) : a.ends_at.localeCompare(b.ends_at)) : a.ends_at ? -1 : b.ends_at ? 1 : 0));
  const all = email => order([...held(email), ...byBrief(email)]);
  // The desk a person sees: their own licenses, then those of each holder who named them.
  const desk = email => { const mine = all(email); const theirs = sharedWith(email).flatMap(o => all(o).map(l => ({ ...l, shared: true }))); return theirs.length ? [...mine, ...theirs] : mine; };
  const tally = rows => ({ force: rows.filter(r => r.state === 'in force' || r.state === 'ending').length, ending: rows.filter(r => r.state === 'ending').length, lapsed: rows.filter(r => r.state === 'lapsed').length, waiting: rows.filter(r => r.state === 'asked' || r.state === 'unpaid').length });
  const renewHref = l => `/license/${encodeURIComponent(l.slug)}?use=${encodeURIComponent(l.use_key)}&renews=${encodeURIComponent(l.ref)}`;
  const until = l => (l.state === 'asked' ? 'Asked of the maker' : l.state === 'unpaid' ? 'Waiting for payment' : !l.ends_at ? 'No end' : l.state === 'lapsed' ? `Ended ${said(l.ends_at)}` : `${said(l.ends_at)} · ${l.days} day${l.days === 1 ? '' : 's'} left`);

  app.get('/yours/licenses', (req, res) => {
    noStore(res); const b = me(req);
    if (!b) return res.redirect('/signin?next=' + encodeURIComponent('/yours/licenses'));
    const rows = desk(b.email); const t = tally(rows); const team = sharedBy(b.email), from = sharedWith(b.email);
    const row = l => `<tr class="rgd-r rgd-${l.state.replace(' ', '-')}">
<th scope="row">${l.work_status === 'held' ? `<a class="rgd-w" href="/w/${esc(l.slug)}"><img src="/img/${esc(l.slug)}/thumb" alt="" loading="lazy" draggable="false"><span>${esc(V.tidy ? V.tidy(l.title) : l.title)}</span></a>` : `<span class="rgd-w"><span>${esc(l.title || 'Untitled')}</span></span>`}<span class="rgd-m">${esc(l.maker)}</span></th>
<td data-k="Use">${esc(l.use_name)}</td>
<td data-k="Where">${esc(l.where)}</td>
<td data-k="From">${l.starts_at ? esc(said(l.starts_at)) : ''}</td>
<td data-k="Until"><span class="rgd-s">${esc(until(l))}</span></td>
<td data-k="Record">${l.brief ? (l.shared ? esc(l.ref) : `<a href="/b/${esc(l.brief)}">${esc(l.ref)}</a>`) : `<a href="/c/${esc(l.ref)}">${esc(l.ref)}</a>`}${(l.state === 'ending' || l.state === 'lapsed') && l.work_status === 'held' && !l.shared ? ` <a class="rgd-renew" href="${esc(renewHref(l))}">Renew</a>` : ''}${l.shared ? `<span class="rgd-m">Held at ${esc(l.at)}</span>` : ''}</td></tr>`;
    const body = `<section class="rgd">
<header class="rgd-h"><p class="k">Rights · private to you</p><h1>What you may use</h1>
<p class="rgd-n">${rows.length ? `${t.force} license${t.force === 1 ? '' : 's'} in force${t.ending ? `, ${t.ending} ending within ${SOON_DAYS} days` : ''}${t.lapsed ? `, ${t.lapsed} ended` : ''}${t.waiting ? `, ${t.waiting} waiting` : ''}.` : 'Every license held at your address, in one place.'} Held at ${esc(b.email)}.</p></header>
${rows.length ? `<div class="rgd-x"><table class="rgd-t"><thead><tr><th scope="col">Work</th><th scope="col">Use</th><th scope="col">Where</th><th scope="col">From</th><th scope="col">Until</th><th scope="col">Record</th></tr></thead><tbody>${rows.map(row).join('')}</tbody></table></div>
<p class="rgd-a"><a href="/yours/licenses.csv">Download the list (CSV)</a></p>`
    : `<p class="rgd-none">No license is held at this address yet. A license bought or granted under another address is listed when you sign in with that one. <a href="/brands">Work with an artist</a>.</p>`}
<section class="rgd-team"><h2>Who else sees this desk</h2>
${team.length ? `<ul>${team.map(e => `<li><span>${esc(e)}</span><form method="post" action="/yours/licenses/share"><input type="hidden" name="email" value="${esc(e)}"><input type="hidden" name="undo" value="1"><button aria-label="Stop showing this desk to ${esc(e)}">Remove</button></form></li>`).join('')}</ul>` : '<p class="rgd-m">Only you.</p>'}
${req.query.said === 'bad' ? '<p class="err" role="alert">That does not read as an email address.</p>' : req.query.said === 'full' ? `<p class="err" role="alert">A desk is shown to at most ${SHARE_MAX} people.</p>` : ''}
<form method="post" action="/yours/licenses/share" class="rgd-tf"><label for="rgd-e">A colleague’s email</label><input id="rgd-e" name="email" type="email" required maxlength="254" autocomplete="off"><button>Show them this desk</button></form>
<p class="rgd-m">They sign in with that address and see the licenses held at yours. They cannot renew or change anything. No letter is sent; tell them yourself.</p>
${from.length ? `<p class="rgd-m">You also see the desk${from.length === 1 ? '' : 's'} of ${from.map(esc).join(', ')}.</p>` : ''}</section>
<p class="rgd-f">Each record is the license itself: what it allows, for whom, and its line on the register. A letter is sent ${SOON_DAYS} days before a license ends.</p>
</section>`;
    res.send(V.layout({ title: 'Rights · Watermark', path: '/yours', body }));
  });

  app.post('/yours/licenses/share', (req, res) => {
    noStore(res); const b = me(req);
    if (!b) return res.redirect('/signin?next=' + encodeURIComponent('/yours/licenses'));
    const mine = lower(b.email), e = lower((req.body || {}).email);
    if ((req.body || {}).undo) { db.prepare('DELETE FROM rights_shares WHERE owner_email=? AND viewer_email=?').run(mine, e); return res.redirect('/yours/licenses'); }
    if (!okEmail(e) || e === mine) return res.redirect('/yours/licenses?said=bad');
    if (!db.prepare('SELECT 1 AS x FROM rights_shares WHERE owner_email=? AND viewer_email=?').get(mine, e)) {
      if (sharedBy(mine).length >= SHARE_MAX) return res.redirect('/yours/licenses?said=full');
      db.prepare('INSERT INTO rights_shares (owner_email, viewer_email) VALUES (?,?)').run(mine, e);
    }
    res.redirect('/yours/licenses');
  });

  // The same list for a company's own records. A value that begins like a formula is written as text.
  app.get('/yours/licenses.csv', (req, res) => {
    noStore(res); const b = me(req);
    if (!b) return res.redirect('/signin?next=' + encodeURIComponent('/yours/licenses'));
    const cell = v => { let s = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };
    const base = String(C.base || '').replace(/\/$/, '');
    const lines = [['Reference', 'Work', 'Maker', 'Use', 'Where', 'Held by', 'From', 'Until', 'State', 'Days left', 'Record'].map(cell).join(',')];
    for (const l of desk(b.email)) lines.push([l.ref, l.title, l.maker, l.use_name, l.where, l.holder, (l.starts_at || '').slice(0, 10), (l.ends_at || '').slice(0, 10), l.state, l.days == null ? '' : l.days, l.brief ? '' : `${base}/c/${l.ref}`].map(cell).join(','));
    res.set('Content-Type', 'text/csv; charset=utf-8').set('Content-Disposition', 'attachment; filename="watermark-rights.csv"').send('﻿' + lines.join('\r\n') + '\r\n');
  });

  app.locals.rightsdesk = { held, desk, tally, sharedBy, sharedWith };
  return app.locals.rightsdesk;
}

module.exports = { mountRightsDesk };
