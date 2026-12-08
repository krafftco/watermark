// Your albums (Will, 5 Dec: "allow people to open an account with the emails from delivery links, which lets them
// store the photos that they have saved, liked or have been a part of groups… the social application and growth
// engine"). A person who is sent an album has had nowhere to come back to: the link lived in a text or an email. This
// is that place, at /yours/albums, for anyone, signed in or not:
//   - the albums this device has opened (a cookie of the album addresses it was given; nothing new is disclosed);
//   - the albums sent to an address the person has PROVEN is theirs (signed in with a code: app.locals.provenEmail),
//     and the private galleries they are inside; never by an address that was only typed;
//   - what they kept from albums, and what they hearted.
// Signed out, it says so: these are remembered on this device; sign in and they follow you. Nothing here is public.
'use strict';
const crypto = require('crypto');
const CK = 'wm_dv', MOST = 40, SHOW = 60;
const DCOLS = 'd.id, d.token, d.share_token, d.maker_id, d.title, d.status, d.expires_at, d.cover_slug, d.door, d.created_at';

function mountGuestPlace(app, { db, C, V, buyerOf, makerOf }) {
  const { esc, tidy } = V; const D = () => app.locals.deliveries;
  try { db.exec('CREATE INDEX IF NOT EXISTS deliveries_client ON deliveries (lower(client_email))'); } catch (e) { console.error('[guest place] index', e.message); }
  // (6 Dec, Will: "when someone has a link and they open it, it is added to their account") An album opened by a
  // person whose address is proven is kept on their account (album_opens), so it is there on any device; the albums a
  // device opened before its person signed in are folded in at the sign-in (signin.js calls fold).
  db.exec(`CREATE TABLE IF NOT EXISTS album_opens (id INTEGER PRIMARY KEY, buyer_id INTEGER NOT NULL, delivery_id INTEGER NOT NULL, via TEXT NOT NULL DEFAULT 'd', at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE (buyer_id, delivery_id))`);
  const idOf = (kind, tok) => { const d = kind === 's' ? db.prepare('SELECT id, status, expires_at, door FROM deliveries WHERE share_token = ?').get(tok) : db.prepare('SELECT id, status, expires_at, door FROM deliveries WHERE token = ?').get(tok); return d && D().live(d) && !(kind === 's' && D().isPrivate(d)) ? d.id : null; };
  const keep = (buyerId, kind, tok) => { const id = idOf(kind, tok); if (!id) return; try { if (!db.prepare('SELECT 1 FROM album_opens WHERE buyer_id = ? AND delivery_id = ?').get(buyerId, id)) db.prepare('INSERT INTO album_opens (buyer_id, delivery_id, via) VALUES (?,?,?)').run(buyerId, id, kind === 's' ? 's' : 'd'); else if (kind === 'd') db.prepare("UPDATE album_opens SET via = 'd' WHERE buyer_id = ? AND delivery_id = ? AND via <> 'd'").run(buyerId, id); } catch (e) { console.error('[guest place] keep', e.message); } };
  const provenBuyer = req => { const pe = app.locals.provenEmail ? app.locals.provenEmail(req) : null; const b = pe ? buyerOf(req) : null; return b && b.email && String(b.email).toLowerCase() === pe ? b : null; };
  // (6 Dec, Will: "they're downloading stuff and it collects in their app") A photograph downloaded by a person whose
  // address is proven is listed for them (album_saves): no licence, no file kept twice, only that they took it and from
  // which album.
  db.exec(`CREATE TABLE IF NOT EXISTS album_saves (id INTEGER PRIMARY KEY, buyer_id INTEGER NOT NULL, delivery_id INTEGER NOT NULL, work_id INTEGER NOT NULL, at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE (buyer_id, work_id))`);
  function saved(req, d, w) { try { const pb = provenBuyer(req); if (!pb || !d || !w) return; if (!db.prepare('SELECT 1 FROM album_saves WHERE buyer_id = ? AND work_id = ?').get(pb.id, w.id)) db.prepare('INSERT INTO album_saves (buyer_id, delivery_id, work_id) VALUES (?,?,?)').run(pb.id, d.id, w.id); } catch (e) { console.error('[guest place] saved', e.message); } }
  function fold(req, buyer) { if (!buyer || !buyer.id) return; for (const [k, t] of listOf(req)) keep(buyer.id, k, t); }
  const listOf = req => String((req.cookies || {})[CK] || '').split('.').map(x => { const m = /^([ds])([\w-]{8,60})$/.exec(x); return m ? [m[1], m[2]] : null; }).filter(Boolean).slice(0, MOST);
  // A device keeps the address of an album it opened: the newest first, MOST at most.
  function remember(req, res, kind, tok) {
    if (!tok || !/^[\w-]{8,60}$/.test(tok)) return;
    const pb = provenBuyer(req); if (pb) keep(pb.id, kind, tok);
    if (!(req.cookies && req.cookies.wm_al === '1')) mark(res); // an album opened before today's bar: the device is marked the next time it is opened
    const cur = listOf(req); if (cur.length && cur[0][0] === kind && cur[0][1] === tok) return;
    const next = [[kind, tok]].concat(cur.filter(([k, t]) => !(k === kind && t === tok))).slice(0, MOST).map(([k, t]) => k + t).join('.');
    res.cookie(CK, next, { maxAge: 400 * 864e5, httpOnly: true, sameSite: 'lax', secure: /^https:/.test(C.base || '') }); if (req.cookies) req.cookies[CK] = next; mark(res);
  }
  // (8 Dec) This device has an album: the bar shows Albums. The mark says only that; which albums is in the cookie no
  // page can read (wm_dv) or on the person's account.
  function mark(res) { try { res.cookie('wm_al', '1', { maxAge: 400 * 864e5, httpOnly: false, sameSite: 'lax', secure: /^https:/.test(C.base || '') }); } catch (e) { /* headers gone */ } }
  function read(req) {
    const dl = D(); const seen = new Map(); const b = buyerOf(req); const pe = app.locals.provenEmail ? app.locals.provenEmail(req) : null;
    const put = (d, href, how) => { if (!d || !dl.live(d) || seen.has(d.id)) return; seen.set(d.id, { d, href, how }); };
    const dev = listOf(req); const dts = dev.filter(x => x[0] === 'd').map(x => x[1]), sts = dev.filter(x => x[0] === 's').map(x => x[1]);
    if (pe) for (const d of db.prepare(`SELECT ${DCOLS} FROM deliveries d WHERE lower(d.client_email) = ? ORDER BY d.id DESC LIMIT ${SHOW}`).all(pe)) put(d, `/deliver/${d.token}`, 'sent');
    if (dts.length) for (const d of db.prepare(`SELECT ${DCOLS} FROM deliveries d WHERE d.token IN (${dts.map(() => '?').join(',')}) LIMIT ${MOST}`).all(...dts)) put(d, `/deliver/${d.token}`, 'opened');
    if (sts.length) for (const d of db.prepare(`SELECT ${DCOLS} FROM deliveries d WHERE d.share_token IN (${sts.map(() => '?').join(',')}) LIMIT ${MOST}`).all(...sts)) { if (!dl.isPrivate(d)) put(d, `/a/${d.share_token}`, 'opened'); }
    const pb = provenBuyer(req);
    if (pb) for (const d of db.prepare(`SELECT ${DCOLS}, o.via AS via FROM album_opens o JOIN deliveries d ON d.id = o.delivery_id WHERE o.buyer_id = ? ORDER BY o.id DESC LIMIT ${SHOW}`).all(pb.id)) { if (d.via === 's' && dl.isPrivate(d)) continue; put(d, d.via === 's' ? `/a/${d.share_token}` : `/deliver/${d.token}`, 'opened'); }
    const order = new Map(dev.map(([k, t], i) => [k + t, i]));
    const albums = [...seen.values()].sort((a, z) => (a.how === 'sent' ? 0 : 1) - (z.how === 'sent' ? 0 : 1) || (order.get('d' + a.d.token) ?? order.get('s' + a.d.share_token) ?? 99) - (order.get('d' + z.d.token) ?? order.get('s' + z.d.share_token) ?? 99) || z.d.id - a.d.id).slice(0, SHOW).map(({ d, href }) => {
      const m = db.prepare('SELECT name FROM makers WHERE id=?').get(d.maker_id); const c = dl.coverOf(d);
      return { title: d.title, maker: m ? m.name : '', href, cover: c ? `/img/${c.slug}/thumb` : null, n: dl.nOf(d), until: d.expires_at ? String(d.expires_at).slice(0, 10) : null };
    });
    const rooms = dl.galleriesOf(req); // the private galleries the person is inside (by their own link, or a proven address)
    const kept = b ? db.prepare(`SELECT l.ref, l.intended_use, w.slug, w.title FROM licenses l JOIN works w ON w.id = l.work_id WHERE l.buyer_id = ? AND l.status = 'active' AND l.intended_use LIKE 'Kept from %' ORDER BY l.id DESC LIMIT ${SHOW}`).all(b.id) : [];
    // Hearts are kept under the device until a person has a gallery, then under the gallery: both are theirs.
    const whos = [b && b.id ? 'b:' + b.id : null, /^[\w-]{12,40}$/.test((req.cookies || {}).wm_dvh || '') ? 'v:' + req.cookies.wm_dvh : null].filter(Boolean);
    const hearts = whos.length ? db.prepare(`SELECT w.slug, w.title, ${DCOLS} FROM delivery_hearts h JOIN deliveries d ON d.id = h.delivery_id JOIN works w ON w.id = h.work_id WHERE h.who IN (${whos.map(() => '?').join(',')}) ORDER BY h.at DESC LIMIT ${SHOW}`).all(...whos).filter(r => dl.live(r)).map(r => ({ slug: r.slug, title: r.title, href: dl.isPrivate(r) || !dts.includes(r.token) ? `/a/${r.share_token || dl.shareOf(r)}` : `/deliver/${r.token}` })) : [];
    const saves = pb ? db.prepare(`SELECT w.slug, w.title, ${DCOLS} FROM album_saves x JOIN deliveries d ON d.id = x.delivery_id JOIN works w ON w.id = x.work_id WHERE x.buyer_id = ? ORDER BY x.id DESC LIMIT ${SHOW}`).all(pb.id).filter(r => dl.live(r)).map(r => ({ slug: r.slug, title: r.title, href: (dl.isPrivate(r) ? `/a/${r.share_token || dl.shareOf(r)}` : `/deliver/${r.token}`) + `#p-${r.slug}` })) : [];
    return { albums, rooms, kept, hearts, saves, signed: !!(b && b.email) || !!makerOf(req), proven: !!pe };
  }
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const dayName = d => { const [y, mo, dd] = String(d).split('-'); return `${Number(dd)} ${MONTHS[Number(mo) - 1] || ''} ${y}`; };

  app.get('/yours/albums', (req, res) => {
    const g = read(req); const none = !g.albums.length && !g.rooms.length && !g.kept.length && !g.hearts.length && !g.saves.length; const mk = makerOf(req);
    const card = a => `<a class="gpl-a" href="${esc(a.href)}">${a.cover ? `<img src="${esc(a.cover)}" alt="" loading="lazy">` : '<span class="gpl-no"></span>'}<b>${esc(a.title)}</b><span>${a.maker ? `${esc(a.maker)} · ` : ''}${Number(a.n)} ${Number(a.n) === 1 ? 'photograph' : 'photographs'}</span><small>${a.until ? `Open until ${esc(dayName(a.until))}` : 'Kept open'}</small></a>`;
    const room = a => `<a class="gpl-a" href="${esc(a.href)}">${a.cover ? `<img src="${esc(a.cover)}" alt="" loading="lazy">` : '<span class="gpl-no"></span>'}<b>${esc(a.title)}</b><span>${a.maker ? `${esc(a.maker)} · ` : ''}${Number(a.people)} inside</span><small>${Number(a.said) ? `${Number(a.said)} said on the bench` : 'A private gallery'}</small></a>`;
    const thumb = (slug, title, href) => `<a href="${esc(href)}"><img src="/img/${esc(slug)}/thumb" alt="${esc(tidy(title))}" loading="lazy"></a>`;
    if (g.albums.length || g.rooms.length) mark(res); // signed in on a new device with albums on the account
    res.set('Cache-Control', 'private, no-store');
    res.send(V.layout({ title: 'Your albums · Watermark', path: '/yours/albums', desc: 'The albums you have been sent, and what you kept.', body: `<section class="gpl"><p class="k">Yours</p><h1>Your albums.</h1>
<p class="gpl-l">${none ? 'When someone sends you an album on Watermark, it is kept here: the album, the photographs you keep from it, and the ones you heart.' : 'Every album you have been sent, the private galleries you are inside, and what you kept.'}</p>
${g.proven ? '' : `<p class="gpl-sign">${g.signed ? 'Sign in with a code sent to your email and the albums sent to that address appear here on any device.' : (none ? 'If an album was sent to your email, sign in with that address and it appears here.' : 'These are remembered on this device. Sign in with your email and they follow you anywhere.')} <a href="/signin?next=${encodeURIComponent('/yours/albums')}">Sign in with your email</a></p>`}
${g.signed ? `<nav class="gpl-doors" aria-label="Your account"><a href="/yours"><b>Your gallery</b><span>What you own and licensed, with the files</span></a><a href="/yours/sitter"><b>Pictures of you</b><span>Your say on how they are used; your releases</span></a><a href="/yours?tab=settings"><b>Settings</b><span>Your name, your address, your devices</span></a></nav>` : ''}
${g.albums.length ? `<h2 class="gpl-h">Sent to you</h2><div class="gpl-g">${g.albums.map(card).join('')}</div>` : ''}
${g.rooms.length ? `<h2 class="gpl-h">Private galleries</h2><div class="gpl-g">${g.rooms.map(room).join('')}</div>` : ''}
${g.kept.length ? `<h2 class="gpl-h">Kept</h2><p class="gpl-n">Photographs you kept from an album. They are in <a href="/yours">your gallery</a>, with their files.</p><div class="gpl-t">${g.kept.map(k => thumb(k.slug, k.title, '/yours')).join('')}</div>` : ''}
${g.saves.length ? `<h2 class="gpl-h">Downloaded</h2><p class="gpl-n">Photographs you downloaded from an album. Each leads back to it.</p><div class="gpl-t">${g.saves.map(h => thumb(h.slug, h.title, h.href)).join('')}</div>` : ''}
${g.hearts.length ? `<h2 class="gpl-h">Hearted</h2><div class="gpl-t">${g.hearts.map(h => thumb(h.slug, h.title, h.href)).join('')}</div>` : ''}
<div class="gpl-own"><p><b>Send one of your own.</b> An album is one link: your photographs on a dark wall, each credited to you inside the file, open for as long as you choose.</p><p><a class="buy-btn" href="${mk ? '/account/deliveries/new' : '/join'}">${mk ? 'Make an album' : 'Start your own album'}</a></p></div>
</section>` }));
  });
  app.locals.guestPlace = { remember, read, listOf, fold, saved };
  return app.locals.guestPlace;
}
module.exports = { mountGuestPlace };
