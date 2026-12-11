const ROLE = require('./role');
// Deliveries (Will, 21 Oct: "something like ShootProof where I can deliver photos to a client safely through a watermark
// and a download link; if I send them the link, they can download it without payment"). The maker picks the work (held
// or kept back), names the client, and sends one link. Each photograph is granted to the client as a license of use
// 'delivery' (perpetual, no money; the maker's own terms with the client stand outside the house), so every file leaves
// the house the way every file does: the maker's name, the copyright and the license number written into it (XMP, the
// mark within the picture, Content Credentials when signing is on), each download counted and told on the register,
// and anyone can check a file at /verify. The link /deliver/<token>: the photographs on a dark wall, one download each
// and all of them as one zip; it closes on the day the maker set (the licenses end with it) or when the maker closes it.
// Nothing of the client is public: `delivery.sent` is hidden on the register; the licences' entries say 'delivered'.
// Next: a price (the link becomes a Checkout before the files, through the basket's set path); a PIN; proofing (the
// client picks from a larger set before the maker finishes); the client's own gallery holding what was delivered.
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const archiver = require('archiver');
const DAYS = Number(process.env.DELIVERY_DAYS || 30);
const SIZES = { original: 'The 2,400-pixel copy, and the full file too', large: 'The 2,400-pixel copy only' }; // (21 Oct) the copy is what friends download: a couple of megabytes for a phone and for sharing; the full file is a second door
function mountDeliveries(app, { db, C, V, I, mail, ledger, grant, nextRef, mk, q, makerOf, isStudio, originalPath, images, cache, marked, fileName, buyerOf, setBuyer }) {
  const { esc, tidy, date } = V;
  let G = null; // (#203) the guests' own photographs (src/albumguests.js), mounted below
  db.exec(`CREATE TABLE IF NOT EXISTS deliveries (id INTEGER PRIMARY KEY, token TEXT NOT NULL UNIQUE, maker_id INTEGER NOT NULL, title TEXT NOT NULL, client_name TEXT NOT NULL, client_email TEXT, note TEXT,
    size TEXT NOT NULL DEFAULT 'original', expires_at TEXT, status TEXT NOT NULL DEFAULT 'open', opens INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')), closed_at TEXT);
  CREATE TABLE IF NOT EXISTS delivery_works (delivery_id INTEGER NOT NULL, work_id INTEGER NOT NULL, pos INTEGER NOT NULL DEFAULT 0, ref TEXT NOT NULL, PRIMARY KEY (delivery_id, work_id));`);
  // (6 Dec, Will: "instead of me sending her seven different albums, maybe I'm just adding things… here's the photos
  // from Friday night, and then next week… it's dated and you can look through it") An album can be added to for good:
  // each addition is a chapter, dated, with a line from the maker if they like. The photographs of an album made before
  // chapters (chapter_id null) are its first chapter, dated the day the album was made.
  db.exec('CREATE TABLE IF NOT EXISTS delivery_chapters (id INTEGER PRIMARY KEY, delivery_id INTEGER NOT NULL, line TEXT, at TEXT NOT NULL DEFAULT (datetime(\'now\')))');
  if (!db.prepare("SELECT 1 FROM pragma_table_info('delivery_works') WHERE name='chapter_id'").get()) db.exec('ALTER TABLE delivery_works ADD COLUMN chapter_id INTEGER');
  try { db.exec('CREATE INDEX IF NOT EXISTS delivery_chapters_d ON delivery_chapters (delivery_id)'); } catch (e) { console.error('[albums] chapters index', e.message); }
  const byToken = db.prepare('SELECT * FROM deliveries WHERE token=?');
  if (!db.prepare("SELECT 1 FROM pragma_table_info('deliveries') WHERE name='share_token'").get()) db.exec('ALTER TABLE deliveries ADD COLUMN share_token TEXT');
  const byShare = db.prepare('SELECT * FROM deliveries WHERE share_token=?');
  // The address to pass on: made once per album, on first need; it shows, it never hands over a file.
  const shareOf = d => { if (d.share_token) return d.share_token; const t = crypto.randomBytes(9).toString('base64url'); db.prepare('UPDATE deliveries SET share_token=? WHERE id=? AND share_token IS NULL').run(t, d.id); d.share_token = byToken.get(d.token).share_token; return d.share_token; };
  // The book the group signs: a line and a name, newest last; the maker may take a line down.
  const bookOf = (d, req, view, can, base, ws) => {
    const lines = db.prepare('SELECT * FROM delivery_notes WHERE delivery_id=? AND removed_at IS NULL ORDER BY id').all(d.id);
    const own = isHost(req, d), priv = isPrivate(d), me = can && can.member;
    const said = { ok: priv ? 'Said.' : 'Signed. Thank you.', no: 'A line and a name, please, and no links.', wait: 'A moment; the book is resting.', closed: 'Only the people inside may speak here.' }[req.query.book] || '';
    const byId = {}; (ws || []).forEach(w => { byId[w.id] = w; });
    const act = `${base}/note`;
    const line = l => { const w = l.work_id && byId[l.work_id]; const mine = me && l.member_id === me.id; return `<li${w ? ' class="dv-lw"' : ''}>${w ? `<a class="dv-lwim" href="#" data-dvo-slug="${esc(w.slug)}"><img src="/img/${esc(w.slug)}/thumb" alt="${esc(tidy(w.title))}" loading="lazy"></a>` : ''}<div><p>${esc(l.body)}</p><span>— ${esc(l.name)}${w ? ` · on ${esc(tidy(w.title))}` : ''}${priv ? ` · ${esc(date(l.at))}` : ''}</span>${own || mine ? `<form method="post" action="${base}/note/${l.id}/remove"><button class="link">Take down</button></form>` : ''}</div></li>`; };
    const speak = !can || can.speak;
    return `<section class="dv-book${priv ? ' dv-bench' : ''}" id="book"><p class="k">${priv ? 'The bench' : 'The book'}</p><h2>${priv ? (lines.length ? 'Said among yourselves.' : 'Nothing said yet. Say the first thing.') : lines.length ? 'Signed by the group.' : 'Be the first to sign.'}</h2>${priv ? '<p class="dv-bl">Only the people in this gallery see what is said here.</p>' : ''}${said ? `<p class="dv-said">${esc(said)}</p>` : ''}
<ol class="dv-lines">${lines.map(line).join('')}</ol>
${speak ? `<form method="post" action="${act}" class="dv-bookf" data-dv-bookf><input type="hidden" name="work" value=""><p class="dv-about" data-dv-about hidden>About <b data-dv-about-t></b> <button type="button" class="link" data-dv-about-x>× the whole album</button></p><input name="body" required maxlength="400" placeholder="${priv ? 'Say something to the group' : 'A line about the day, the pictures, the people'}" autocomplete="off">${me ? `<input type="hidden" name="name" value="${esc(me.name)}"><span class="dv-as">as ${esc(first(me.name))}</span>` : `<input name="name" required maxlength="60" placeholder="Your name" autocomplete="given-name">`}<button class="buy-btn">${priv ? 'Say it' : 'Sign'}</button></form>
<script>(function(){var f=document.querySelector('[data-dv-bookf]');if(!f)return;var a=f.querySelector('[data-dv-about]');document.addEventListener('click',function(e){var b=e.target.closest('[data-dv-say]');if(b){f.work.value=b.getAttribute('data-dv-say');a.querySelector('[data-dv-about-t]').textContent=b.getAttribute('data-dv-say-t');a.hidden=false;var o=document.querySelector('.dvo');if(o&&o.parentNode&&history.state&&history.state.dvo)history.back();setTimeout(function(){f.scrollIntoView({behavior:'smooth',block:'center'});f.body.focus();},120);e.preventDefault();}if(e.target.closest('[data-dv-about-x]')){f.work.value='';a.hidden=true;}var t=e.target.closest('[data-dvo-slug]');if(t){e.preventDefault();var g=document.querySelector('figure[data-dv-slug="'+t.getAttribute('data-dvo-slug')+'"] [data-dvo]');if(g)g.click();}});})();</script>` : ''}</section>`;
  };
  db.exec(`CREATE TABLE IF NOT EXISTS delivery_notes (id INTEGER PRIMARY KEY, delivery_id INTEGER NOT NULL, name TEXT NOT NULL, body TEXT NOT NULL, ip TEXT, at TEXT NOT NULL DEFAULT (datetime('now')), removed_at TEXT)`);
  // The album's order (Will, 22 Nov: "an album should play from the earliest photograph to the latest, so a night is
  // seen in the order it happened"): the time each was taken, then the file's name read as a person reads numbers
  // (DSCF0099 before DSCF0100), then the order it was added. `pos` was the picker's order (newest upload first), so
  // albums made before this read backwards; they are read in this order now, without being remade. Undated photographs
  // come after the dated. The house has no hand order for an album yet; when it has one, it is kept ahead of this.
  const NAT = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
  const fileKey = w => String(w.original_file || w.slug || '').replace(/\.[a-z0-9]+$/i, '');
  const byTaken = (a, b) => { const x = tsOf(a), y = tsOf(b); if (x != null && y != null && x !== y) return x - y; if ((x == null) !== (y == null)) return x == null ? 1 : -1; return NAT.compare(fileKey(a), fileKey(b)) || (a.pos || 0) - (b.pos || 0) || a.id - b.id; };
  const worksOf = d => db.prepare('SELECT w.*, dw.ref, dw.pos, dw.chapter_id FROM delivery_works dw JOIN works w ON w.id=dw.work_id WHERE dw.delivery_id=? ORDER BY dw.pos, w.id').all(d.id).sort(byTaken);
  // For the thank-you card: the delivery holding this work, if it is live.
  const holds = (token, slug) => { const d = byToken.get(token) || byShare.get(token); if (!d || !live(d)) return null; return worksOf(d).some(w => w.slug === slug) ? d : null; };
  const licOf = ref => db.prepare('SELECT * FROM licenses WHERE ref=?').get(ref);
  // The album as a set to wander (Will, 21 Oct): its photographs, in its order, while the link is live.
  // (#203) `<token>.guests` is the guests' own walk: the pictures the photographer chose to show from them, by guest.
  const keyOf = t => { const s = String(t || ''); const g = /\.guests$/.test(s); return { tok: g ? s.slice(0, -7) : s, guests: g }; };
  const set = (token, view = false, req = null) => { const k = keyOf(token); const d = (view ? byShare : byToken).get(k.tok); if (!d || !live(d)) return null; if (view && isPrivate(d) && !(req && capsOf(req, d, true).see)) return null; const href = view ? `/a/${d.share_token}` : `/deliver/${d.token}`; return { label: k.guests ? `From the guests · ${d.title}` : d.title, href: k.guests ? href + '#guests' : href, via: view ? d.share_token : d.token, view, files: view ? null : d.token, works: (k.guests ? (G ? G.shownOf(d) : []) : worksOf(d)).map(w => ({ id: w.id, slug: w.slug, title: w.title, width: w.width, height: w.height, maker_id: w.maker_id })) }; };
  // What a viewer may do to a photograph while wandering the album (Will, 22 Nov: "Wander is the way we want people to
  // thumb through the albums, but we still want people to favorite, like, print"): the album's own acts and the
  // album's own rules (`capsOf`), the same endpoints as the album page, so a heart given in Wander is the album's heart.
  // Asked once, when Wander opens on the album; a few small questions over this album's rows, never the collection.
  const acts = (key, req) => {
    const view = /^album:/.test(String(key || '')); const kk = keyOf(String(key || '').replace(/^(album|delivery):/, '')); const d = (view ? byShare : byToken).get(kk.tok);
    if (!d || !live(d)) return null;
    const can = capsOf(req, d, view); if (!can.see) return null;
    const sh = shareOf(d), base = view ? `/a/${sh}` : `/deliver/${d.token}`, b = buyerOf(req), m = db.prepare('SELECT name FROM makers WHERE id=?').get(d.maker_id) || { name: '' };
    const hearts = db.prepare('SELECT w.slug FROM delivery_hearts h JOIN works w ON w.id=h.work_id WHERE h.delivery_id=? AND h.who=? LIMIT 5000').all(d.id, heartWho(req, null)).map(r => r.slug);
    const print = {}; if (!view && !can.proofs) db.prepare('SELECT w.slug, l.ref, l.download_token FROM delivery_works dw JOIN works w ON w.id=dw.work_id JOIN licenses l ON l.ref=dw.ref WHERE dw.delivery_id=? AND l.download_token IS NOT NULL LIMIT 5000').all(d.id).forEach(r => { print[r.slug] = `/yours/p/${encodeURIComponent(r.ref)}?k=${encodeURIComponent(r.download_token)}#print`; });
    let mineS = []; const SI = app.locals.sitters;
    if (SI && b) { const ids = db.prepare('SELECT work_id FROM delivery_works WHERE delivery_id=? LIMIT 5000').all(d.id).map(r => r.work_id); const got = SI.mineIn(b, ids); if (got.size) mineS = db.prepare(`SELECT slug FROM works WHERE id IN (${[...got].map(() => '?').join(',')}) LIMIT 5000`).all(...got).map(r => r.slug); }
    const by = byLine(d); const gw = G && !kk.guests && G.shownOf(d).length ? G.walkOf(d, view) : null;
    // (#203) the guests' walk: their pictures may be hearted, downloaded and shared as the album allows; prints, Keep it, a license and the full file are the photographer's alone
    if (kk.guests) return { base, back: base, title: `From the guests · ${d.title}`, caps: { download: !!can.download, full: false, keep: false, social: !!can.social, pass: !!can.pass, ask: false }, instax: false, rec: false, hearts, print: {}, mine: mineS, signed: !!(b && b.email), as: b && b.email ? b.email : '', msg: can.pass ? { title: d.title, text: `${d.title}, photographs by ${m.name} and the guests`, url: `${C.base}/a/${sh}` } : null, by, add: can.add ? `${base}/add` : null };
    return { base, back: base, title: d.title, caps: { download: !!can.download, full: !!can.full, keep: !!can.keep, social: !!can.social, pass: !!can.pass, ask: !!can.ask }, instax: !view && !can.proofs, rec: true, hearts, print, mine: mineS, signed: !!(b && b.email), as: b && b.email ? b.email : '', msg: can.pass ? { title: d.title, text: `${d.title}, photographs by ${m.name}`, url: `${C.base}/a/${sh}` } : null, by, add: can.add ? `${base}/add` : null, guests: gw };
  };
  const live = d => d.status === 'open' && !(d.expires_at && new Date(d.expires_at) < new Date());
  const url = d => `${C.base}/deliver/${d.token}`;
  const dlCount = d => db.prepare('SELECT COUNT(*) n FROM downloads dl JOIN licenses l ON l.id=dl.license_id JOIN delivery_works dw ON dw.ref=l.ref WHERE dw.delivery_id=?').get(d.id).n;
  // Closing a delivery ends its licenses, so the links stop with it.
  function close(d) {
    db.prepare("UPDATE deliveries SET status='closed', closed_at=datetime('now') WHERE id=?").run(d.id);
    const ended = new Date(Date.now() - 1000).toISOString();
    for (const w of worksOf(d)) db.prepare("UPDATE licenses SET ends_at=?, updated_at=datetime('now') WHERE ref=? AND status='active'").run(ended, w.ref);
  }
  // Expired deliveries close themselves, hourly.
  function sweep() { for (const d of db.prepare("SELECT * FROM deliveries WHERE status='open' AND expires_at IS NOT NULL AND expires_at < datetime('now')").all()) close(d); }
  if (ROLE.chores) { setTimeout(sweep, 60e3).unref(); setInterval(sweep, 3600e3).unref(); }
  // The copies of every live album made ahead (90 s after start, one at a time), so a client's Download all never waits on the house.
  // (20 Nov) The album warm-up made each album's large copy itself, from the master, outside the scribes' queue and the
  // governor's lane. On the worker (2 GB) memory went from about 260 MB to over 1,100 MB within thirty seconds of this
  // chore, at every start, and the host ended the process a minute later: about every seven minutes for at least three
  // days (docs/STABILITY.md). Every work's copies are made by the scribes when it arrives (8 Nov, copies.js), so the
  // warm-up now only looks: it counts the album works whose large copy is not made and says so; it never opens a master.
  // WARM_ALBUMS=1 brings the old making back.
  // (20 Nov, later) 1.87.7 stopped the making and the worker was still ended, a minute into this chore, before it could
  // log its end: what was left was `worksOf(d)`, every column of every work of every open album, through the bridge at
  // once. So the warm-up asks two small questions and reads no work at all: how many album works have no copies yet,
  // and how large the largest open album is (so the log says if one album is the size of the house).
  const warmAlbums = async () => {
    const missing = db.prepare("SELECT COUNT(*) n FROM delivery_works dw JOIN deliveries d ON d.id=dw.delivery_id JOIN works w ON w.id=dw.work_id WHERE d.status='open' AND w.copies_at IS NULL").get().n;
    const big = db.prepare("SELECT dw.delivery_id id, COUNT(*) n FROM delivery_works dw JOIN deliveries d ON d.id=dw.delivery_id WHERE d.status='open' GROUP BY dw.delivery_id ORDER BY COUNT(*) DESC LIMIT 1").get();
    console.log(`[albums] ${missing} album works have no copies yet (the scribes make them); the largest open album holds ${big ? big.n : 0} works${big ? ' (delivery ' + big.id + ')' : ''}`);
    return { missing: Number(missing), largest: big ? Number(big.n) : 0 };
  };
  if (!process.env.NODE_ENV || process.env.NODE_ENV !== 'test') app.locals.governor.boot('warm albums', () => warmAlbums());
  const first = s => String(s || '').trim().split(/\s+/)[0] || '';
  // By text, from the maker's own phone (Will, 1 Nov: "instead of just their email, an option to send it to their phone
  // number"): the house sends no texts of its own; a tap opens the maker's Messages with the link written in, so it comes
  // from a number the friend knows. The phone is kept on the delivery for the maker only, never on a license or a page.
  if (!db.prepare("SELECT 1 FROM pragma_table_info('deliveries') WHERE name='client_phone'").get()) db.exec('ALTER TABLE deliveries ADD COLUMN client_phone TEXT');
  const phoneOf = x => { const t = String(x || '').trim(); if (!t) return ''; const plus = t.startsWith('+'); const d = t.replace(/\D/g, ''); if (d.length < 7 || d.length > 15) return null; return plus ? '+' + d : d.length === 10 ? '+1' + d : d.length === 11 && d[0] === '1' ? '+' + d : d; };
  // The album, after Pic-Time (Will, 2 Nov: "look at Pic-Time's gallery experience, delivery, and beta it"): a cover the
  // whole screen, the roll in scenes by when it was made, a heart on every photograph (the client's favorites, which
  // the maker sees as a count: proofing), favorites downloaded as one, a slideshow with quiet music, and a print from
  // any frame. Hearts belong to a device (`wm_dvh`) or to the signed-in collector, shown only to whoever gave them.
  db.exec(`CREATE TABLE IF NOT EXISTS delivery_hearts (delivery_id INTEGER NOT NULL, work_id INTEGER NOT NULL, who TEXT NOT NULL, at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (delivery_id, work_id, who))`);
  if (!db.prepare("SELECT 1 FROM pragma_table_info('deliveries') WHERE name='cover_slug'").get()) db.exec('ALTER TABLE deliveries ADD COLUMN cover_slug TEXT');
  // Private galleries (Will, 2 Nov: "a photographer could shoot a friend group and those photographs could exist in a
  // private gallery that's not on display for anybody else; the people who have links can do certain things, and the
  // photographer sets the rules: view, download, license; the bench, private, for the group"). An album has a door:
  // 'link' (anyone with the link, as it always was), 'join' (the link asks your name and you are in: the group) or
  // 'invited' (only those the maker, or a member the maker allows, invites; others ask and the maker lets them in).
  // Behind a private door the album's photographs are shown only to the people inside (the /img gate in app.js asks
  // `mayView`), and the rules decide what each may do. The bench is the group's own: lines about the day or about one
  // photograph, signed by the member, seen by no one outside.
  const col = (t, c) => !!db.prepare(`SELECT 1 FROM pragma_table_info('${t}') WHERE name=?`).get(c);
  if (!col('deliveries', 'door')) db.exec("ALTER TABLE deliveries ADD COLUMN door TEXT NOT NULL DEFAULT 'link'");
  if (!col('deliveries', 'rules')) db.exec('ALTER TABLE deliveries ADD COLUMN rules TEXT');
  for (const c of ['venue', 'city', 'host', 'editor']) if (!col('deliveries', c)) db.exec(`ALTER TABLE deliveries ADD COLUMN ${c} TEXT`); // (#408) the event line: where it was, who hosted, who edited
  for (const [c, t] of [['event_open', 'INTEGER NOT NULL DEFAULT 0'], ['event_yes_by', 'TEXT'], ['event_yes_at', 'TEXT'], ['event_day', 'TEXT'], ['event_where', 'TEXT'], ['event_n', 'INTEGER'], ['event_cover', 'TEXT']]) if (!col('deliveries', c)) db.exec(`ALTER TABLE deliveries ADD COLUMN ${c} ${t}`); // (#409) an album shown on the maker's page
  try { db.exec('CREATE INDEX IF NOT EXISTS deliveries_events ON deliveries (maker_id, event_open)'); } catch (e) { console.error('[deliveries] index', e.message); }
  if (!col('deliveries', 'patrons')) db.exec('ALTER TABLE deliveries ADD COLUMN patrons INTEGER NOT NULL DEFAULT 0'); // (6 Dec) the maker's album for their patrons (patronsAlbum below)
  db.exec(`CREATE TABLE IF NOT EXISTS delivery_members (id INTEGER PRIMARY KEY, delivery_id INTEGER NOT NULL, name TEXT NOT NULL, email TEXT, phone TEXT, token TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'in', invited_by TEXT, buyer_id INTEGER, joined_at TEXT NOT NULL DEFAULT (datetime('now')), seen_at TEXT, visits INTEGER NOT NULL DEFAULT 0)`);
  if (!col('delivery_notes', 'work_id')) db.exec('ALTER TABLE delivery_notes ADD COLUMN work_id INTEGER');
  if (!col('delivery_notes', 'member_id')) db.exec('ALTER TABLE delivery_notes ADD COLUMN member_id INTEGER');
  const DOORS = { link: ['Anyone with the link', 'As it has always been: the link opens it.'], join: ['The group', 'A private gallery: the link asks a name, and they are in. You see who.'], invited: ['By invitation', 'Only the people you invite. Anyone else with the link may ask, and you let them in.'] };
  const RULES = [['download', 'Download the copies', 'The 2,400-pixel copy, right for a phone'], ['full', 'Download the full files', 'For printing; only when the album carries them'], ['keep', 'Keep one in their own gallery', 'Theirs for good, with its papers, ready to print'], ['ask', 'Ask you to license one', 'For a company, a story, a wall: the request comes to you'], ['speak', 'Talk on the bench', 'Lines about the day or one photograph, seen only inside'], ['invite', 'Invite others', 'Members may bring someone in'], ['social', 'Post it', 'A credited copy sized for a feed or a story'], ['pass', 'Pass it on', 'A Share button for the album'], ['add', 'Add their own photographs', 'Theirs, credited to them; you choose which the album shows']];
  // (10 Dec, Will: "These were client delivery, they haven't paid me, they can look and they can request a license to
  // use. We aren't giving these photos away for free.") An album is either for them to keep (as it has been: each
  // photograph licensed to them, the files theirs to download) or for them to look and choose: `proofs`. In a proofs
  // album nothing is handed over to anyone but the maker: no download, no keeping, no posting, no passing on; no
  // license is granted (the order stands as 'requested', so the file door is shut twice); nothing calls it a gift and
  // no card asks for thanks. People look, heart, talk, and ask to license. The maker may change it either way.
  const DEF_RULES = { download: 1, full: 0, keep: 1, ask: 1, speak: 1, invite: 0, social: 0, pass: 0, add: 1, proofs: 0 }; // add (#203): the album's people add their own photographs
  const rulesOf = d => { let r = {}; try { r = JSON.parse(d.rules || '{}') || {}; } catch (e) { /* */ } return Object.assign({}, DEF_RULES, r); };
  const isProofs = d => !!rulesOf(d).proofs;
  // (10 Dec, Will: "when you deliver in a private album it is giving a perpetual license, no good") What an album to keep
  // gives is personal use, for a term the maker chose: to look at, keep, print for oneself and share with the maker's
  // name. Never a company's or a campaign's use; that is asked for and licensed on its own. The term runs from the day
  // the album was made (`deliveries.keep_months`; null is "without end", which a maker now has to choose on purpose;
  // albums made before this have it because nothing else was offered). When the term ends the album is still there to
  // look at and to ask from, and the files stop: the album becomes look-and-choose by itself.
  if (!col('deliveries', 'keep_months')) db.exec('ALTER TABLE deliveries ADD COLUMN keep_months INTEGER');
  const KEEPS = [[12, 'One year'], [36, 'Three years'], [120, 'Ten years'], [0, 'Without end']];
  const keepOf = v => { const n = +v; return KEEPS.some(k => k[0] === n) ? n : 12; };
  const since = d => { const t = new Date(String(d.created_at || '').replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(d.created_at || '')) ? '' : 'Z')); return isNaN(t) ? new Date() : t; };
  const keepEnd = d => { if (!d.keep_months) return null; const t = since(d); t.setUTCMonth(t.getUTCMonth() + Number(d.keep_months)); return t.toISOString(); };
  const licEnd = d => { const a = keepEnd(d), b = d.expires_at || null; return a && b ? (a < b ? a : b) : a || b; }; // the license ends with its term or with the album, whichever is first
  const lapsed = d => { const e = keepEnd(d); return !!e && new Date(e) < new Date(); };
  const keepSays = d => isProofs(d) ? 'To look and choose' : !d.keep_months ? 'To keep · personal use, without end' : lapsed(d) ? `To keep · personal use ended ${date(keepEnd(d))}` : `To keep · personal use until ${date(keepEnd(d))}`;
  function setKeep(d, months) {
    db.prepare('UPDATE deliveries SET keep_months=? WHERE id=?').run(months || null, d.id); const dd = Object.assign({}, d, { keep_months: months || null });
    if (!isProofs(dd)) db.prepare("UPDATE licenses SET ends_at=?, updated_at=datetime('now') WHERE status='active' AND ref IN (SELECT ref FROM delivery_works WHERE delivery_id=?)").run(licEnd(dd), d.id);
    return dd;
  }
  // The album changes hands: to proofs, the licenses it gave end now; to keeping, each photograph is licensed as if just added.
  function setProofs(d, on) {
    const r = rulesOf(d); if (!!r.proofs === !!on) return false; r.proofs = on ? 1 : 0; db.prepare('UPDATE deliveries SET rules=? WHERE id=?').run(JSON.stringify(r), d.id);
    const rows = db.prepare('SELECT dw.ref, l.status FROM delivery_works dw JOIN licenses l ON l.ref=dw.ref WHERE dw.delivery_id=? LIMIT 5000').all(d.id);
    for (const x of rows) {
      if (on) { if (x.status === 'active') db.prepare("UPDATE licenses SET ends_at=?, updated_at=datetime('now') WHERE ref=? AND status='active'").run(new Date(Date.now() - 1000).toISOString(), x.ref); }
      else if (x.status === 'requested' || x.status === 'proof') { if (x.status === 'proof') db.prepare("UPDATE licenses SET status='requested' WHERE ref=? AND status='proof'").run(x.ref); grant(x.ref, { paid: false }); db.prepare('UPDATE licenses SET ends_at=? WHERE ref=?').run(licEnd(d), x.ref); }
      else if (x.status === 'active') db.prepare("UPDATE licenses SET ends_at=?, updated_at=datetime('now') WHERE ref=?").run(licEnd(d), x.ref);
    }
    try { const m = db.prepare('SELECT handle FROM makers WHERE id=?').get(d.maker_id); ledger.append(db, on ? 'delivery.proofs' : 'delivery.given', m.handle, { n: rows.length }); } catch (e) { /* the register keeps what it can */ }
    return true;
  }
  const isPrivate = d => d.door === 'join' || d.door === 'invited';
  // (1 Dec, Will: "my batches of uploads could all be delivered to groups") A maker's groups: a named list of people,
  // kept once, invited into an album together. A group is the maker's alone: its names and addresses are shown to no one
  // else, and nothing is written to anyone until the maker makes or opens an album for them.
  db.exec(`CREATE TABLE IF NOT EXISTS people_groups (id INTEGER PRIMARY KEY, maker_id INTEGER NOT NULL, name TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
    CREATE TABLE IF NOT EXISTS people_group_members (id INTEGER PRIMARY KEY, group_id INTEGER NOT NULL, name TEXT NOT NULL, email TEXT, phone TEXT);
    CREATE INDEX IF NOT EXISTS people_groups_maker ON people_groups (maker_id);
    CREATE INDEX IF NOT EXISTS people_group_members_group ON people_group_members (group_id)`);
  const GROUP_MAX = 200;
  const groupsOf = m => db.prepare('SELECT g.id, g.name, (SELECT COUNT(*) FROM people_group_members p WHERE p.group_id=g.id) AS n FROM people_groups g WHERE g.maker_id=? ORDER BY lower(g.name) LIMIT 200').all(m.id);
  const groupOf = (m, id) => db.prepare('SELECT id, name FROM people_groups WHERE id=? AND maker_id=?').get(Math.floor(Number(id) || 0), m.id) || null;
  const peopleOf = g => db.prepare('SELECT id, name, email, phone FROM people_group_members WHERE group_id=? ORDER BY id LIMIT 200').all(g.id);
  // The works of one send (an import), for an album made from it.
  const sendOf = (m, id) => { const n = Math.floor(Number(id) || 0); if (!(n > 0)) return null; const i = db.prepare("SELECT id, label FROM imports WHERE id=? AND maker_id=? AND purpose='work'").get(n, m.id); if (!i) return null; i.ids = new Set(db.prepare("SELECT w.id FROM works w WHERE w.maker_id=? AND w.status IN ('held','hidden') AND w.slug IN (SELECT a.slug FROM arrivals a WHERE a.import_id=? AND a.slug IS NOT NULL) LIMIT 2000").all(m.id, i.id).map(r => r.id)); return i; };
  const proven = req => (app.locals.provenEmail ? app.locals.provenEmail(req) : null);
  const PGC = 'wm_pg';
  const tokensOf = req => String((req.cookies || {})[PGC] || '').split('.').filter(t => /^[\w-]{16,40}$/.test(t)).slice(0, 40);
  const admit = (req, res, tok) => { const t = [tok].concat(tokensOf(req).filter(x => x !== tok)).slice(0, 40).join('.'); res.cookie(PGC, t, { maxAge: 400 * 864e5, httpOnly: true, sameSite: 'lax', secure: /^https:/.test(C.base || '') }); if (req.cookies) req.cookies[PGC] = t; };
  const memberIn = (req, d) => {
    const ts = tokensOf(req); let mm = null;
    if (ts.length) mm = db.prepare(`SELECT * FROM delivery_members WHERE delivery_id=? AND status='in' AND token IN (${ts.map(() => '?').join(',')}) ORDER BY id LIMIT 1`).get(d.id, ...ts);
    if (!mm) { const pe = proven(req); if (pe) mm = db.prepare("SELECT * FROM delivery_members WHERE delivery_id=? AND status='in' AND lower(email)=? ORDER BY id LIMIT 1").get(d.id, pe); } // (5 Dec) by an address the person has proven, never one only typed
    return mm || null;
  };
  // (#203, Will) One quiet line on every album: who made it, their own page when they have one, and the door to ask
  // them for a night of one's own (the commission door, commission.js). Drafts for Will.
  function byLine(d) {
    const m = db.prepare('SELECT id, name, handle, standing FROM makers WHERE id=?').get(d.maker_id); if (!m) return null;
    const pub = m.standing !== 'held' && !!db.prepare("SELECT 1 FROM works WHERE maker_id=? AND status='held' LIMIT 1").get(m.id);
    return { name: m.name, first: first(m.name), href: pub ? `/m/${V.makerSlug ? V.makerSlug(m) : m.handle}` : null, ask: `/commission?to=${encodeURIComponent(m.handle)}` };
  }
  // (#408) The event line: the day the pictures were shot (never the day they were sent), where, the host, the editor.
  // Where is the album's own word; left empty, it is the place most of the pictures carry. Nothing is shown for what is not known.
  const NYD = { timeZone: 'America/New_York' }; const dayKey = x => new Date(x).toLocaleDateString('en-CA', NYD);
  const dayWord = (x, yr) => new Date(x).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', ...(yr ? { year: 'numeric' } : {}), ...NYD });
  const eventOf = (d, ws) => {
    const ts = ws.map(tsOf).filter(x => x != null); let day = '';
    // A night belongs to the day it began: a picture made before five in the morning is of the evening before.
    if (ts.length) { const a = Math.min(...ts) - 5 * 36e5, b = Math.max(...ts) - 5 * 36e5; day = dayKey(a) === dayKey(b) ? dayWord(a, true) : `${dayWord(a, new Date(a).getFullYear() !== new Date(b).getFullYear())} to ${dayWord(b, true)}`; }
    let where = [d.venue, d.city].map(x => String(x || '').trim()).filter(Boolean).join(', ');
    if (!where && ws.length) { const n = {}; for (const w of ws) if (w.place) n[w.place] = (n[w.place] || 0) + 1; const top = Object.entries(n).sort((x, y) => y[1] - x[1])[0]; if (top && top[1] * 2 >= ws.length) where = top[0]; }
    return { day, where, host: String(d.host || '').trim(), editor: String(d.editor || '').trim() };
  };
  const eventHtml = (d, ws) => { const e = eventOf(d, ws); const bits = [e.day && `<time>${esc(e.day)}</time>`, e.where && `<span>${esc(e.where)}</span>`, e.host && `<span>Hosted by ${esc(e.host)}</span>`, e.editor && `<span>Edited by ${esc(e.editor)}</span>`].filter(Boolean); return bits.length ? `<p class="dv-ev">${bits.join(' <i aria-hidden="true">·</i> ')}</p>` : ''; };
  // (#409) An album shown on its maker's page, as an event. Off unless the maker turns it on, and only with the host's
  // yes written down (who, and when). What the page lists is kept on the album's own row when it is opened (the day, the
  // place, the count, the cover), so a visitor's page never reads the album's photographs.
  // What keeps an album off the page: a private door; a closed album; and any photograph that is kept back, in the adult
  // rooms, not yet read, or read as perhaps a child (docs/CHILD-SAFETY.md). Those are counted and named to the maker.
  const heldBack = w => { if (w.keep_back || w.zone === 'mature') return 'back'; let a = null; try { a = w.attribution ? JSON.parse(w.attribution) : null; } catch (e) { a = null; } if (!a || a.missed) return 'unread'; if (a.people && a.people.minors) return 'child'; if (a.safety && (a.safety.sexual || a.safety.nudity)) return 'back'; return ''; };
  const eventBar = (d, ws) => { const n = { child: 0, unread: 0, back: 0 }; for (const w of ws) { const k = heldBack(w); if (k) n[k]++; }
    const why = []; if (!live(d)) why.push('the album is closed'); if (isPrivate(d)) why.push('it is behind a private door'); if (!ws.length) why.push('it has no photographs');
    if (n.child) why.push(`${n.child} photograph${n.child === 1 ? '' : 's'} may show a child`); if (n.unread) why.push(`${n.unread} ${n.unread === 1 ? 'has' : 'have'} not been read yet`); if (n.back) why.push(`${n.back} ${n.back === 1 ? 'is' : 'are'} kept back or in the adult rooms`);
    return why; };
  const eventSnap = (d, ws) => { const e = eventOf(d, ws); const ts = ws.map(tsOf).filter(x => x != null); const c = coverIn(d, ws);
    db.prepare('UPDATE deliveries SET event_day=?, event_where=?, event_n=?, event_cover=? WHERE id=?').run(ts.length ? dayKey(Math.min(...ts) - 5 * 36e5) : String(d.created_at || '').slice(0, 10), e.where || null, ws.length, c ? c.slug : null, d.id); };
  const eventShut = (d, why) => { if (!d.event_open) return; db.prepare('UPDATE deliveries SET event_open=0 WHERE id=?').run(d.id); try { const m = db.prepare('SELECT handle FROM makers WHERE id=?').get(d.maker_id); ledger.append(db, 'delivery.unshown', m.handle, { why }); } catch (e) { /* the register keeps what it can */ } };
  // The strip on the maker's page: the newest twelve, from named columns on an index. A closed or expired album is not listed.
  const eventsStrip = (m, at = '') => { let rows = []; try { rows = db.prepare("SELECT id, title, share_token, status, expires_at, door, event_day, event_where, event_n, event_cover FROM deliveries WHERE maker_id=? AND event_open=1 ORDER BY event_day DESC, id DESC LIMIT 12").all(m.id).filter(d => live(d) && !isPrivate(d) && d.share_token); } catch (e) { console.error('[events]', e.message); }
    if (!rows.length) return '';
    const dw = k => { const t = /^\d{4}-\d\d-\d\d$/.test(String(k || '')) ? new Date(k + 'T12:00:00Z') : null; return t ? t.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : ''; };
    return `<section class="evs${at ? ' evs-' + at : ''}" id="events${at ? '-' + at : ''}" aria-labelledby="evs-h${at}"><h2 id="evs-h${at}">Events</h2><ul class="evs-l">${rows.map(d => `<li><a href="/a/${esc(d.share_token)}">${d.event_cover ? `<img src="/img/${esc(d.event_cover)}/thumb?token=${encodeURIComponent(d.share_token)}" alt="" loading="lazy" width="600" height="400">` : ''}<span class="evs-d">${esc(dw(d.event_day))}</span><b>${esc(d.title)}</b><span class="evs-w">${esc([d.event_where, `${d.event_n || 0} photograph${d.event_n === 1 ? '' : 's'}`].filter(Boolean).join(' · '))}</span></a></li>`).join('')}</ul></section>`; };
  app.locals.albumEvents = { strip: eventsStrip };
  const byHtml = d => { const b = byLine(d); if (!b) return ''; return `<p class="dv-by">Photographs by ${b.href ? `<a href="${esc(b.href)}">${esc(b.name)}</a>` : esc(b.name)} <a class="dv-ask" href="${esc(b.ask)}">Commission ${esc(b.first)}</a></p>`; };
  const findIn = (d, slug) => worksOf(d).find(x => x.slug === String(slug)) || (G ? G.shownOne(d, slug) : null);
  const makerOfWork = (w, m) => (w.maker_id === m.id ? m : db.prepare('SELECT * FROM makers WHERE id=?').get(w.maker_id) || m);
  // (#210) Beside the Post and Story buttons, the maker's handle to tag, with a copy button; only when they have one.
  const tagLine = ig => { const h = require('./cardface').igOf(ig); return h ? `<span class="dvx-tag">Tag <b>${esc(h)}</b><button type="button" class="link" data-dv-copy="${esc(h)}">Copy</button></span>` : ''; };
  const isHost = (req, d) => { const me = makerOf(req); return !!(me && me.id === d.maker_id) || isStudio(req); };
  const newToken = () => crypto.randomBytes(18).toString('base64url');
  // The client named on the album is a member of its own group, so the client's link opens the pictures too.
  const clientMember = d => {
    let c = db.prepare("SELECT * FROM delivery_members WHERE delivery_id=? AND invited_by='client' ORDER BY id LIMIT 1").get(d.id);
    if (!c) { db.prepare("INSERT INTO delivery_members (delivery_id, name, email, phone, token, status, invited_by) VALUES (?,?,?,?,?,'in','client')").run(d.id, d.client_name, d.client_email || null, d.client_phone || null, newToken()); c = db.prepare("SELECT * FROM delivery_members WHERE delivery_id=? AND invited_by='client' ORDER BY id LIMIT 1").get(d.id); }
    return c;
  };
  // What this visitor may do here. The host (the maker, the Studio) everything; the client's link everything the album
  // carries; behind a private door a member what the rules allow; behind the open door the shared link shows, never hands over.
  function capsOf(req, d, view) {
    const c = capsOf0(req, d, view); if (!c.see || c.host) return c; const over = !isProofs(d) && lapsed(d); if (!isProofs(d) && !over) return c;
    return Object.assign(c, { download: false, full: false, keep: false, social: false, pass: false, add: false, ask: true, proofs: true, over });
  }
  function capsOf0(req, d, view) {
    const r = rulesOf(d), fullOk = allowsFull(d);
    if (isHost(req, d)) return { see: true, download: true, full: fullOk, keep: true, ask: false, speak: true, invite: true, social: true, pass: true, add: false, host: true, member: null };
    if (!view) return { see: true, download: true, full: fullOk, keep: true, ask: !!r.ask, speak: true, invite: isPrivate(d) && !!r.invite, social: true, pass: true, add: !!r.add, client: true, member: isPrivate(d) ? clientMember(d) : null };
    if (!isPrivate(d)) return { see: true, download: false, full: false, keep: false, ask: !!r.ask, speak: true, invite: false, social: true, pass: true, add: !!r.add, member: null };
    const mm = memberIn(req, d); if (!mm) return { see: false };
    return { see: true, download: !!r.download, full: !!(r.download && r.full && fullOk), keep: !!r.keep, ask: !!r.ask, speak: !!r.speak, invite: !!r.invite, social: !!r.social, pass: !!r.pass, add: !!r.add, look: !r.download && !r.social && !r.pass && !r.keep, member: mm };
  }
  const membersOf = d => db.prepare("SELECT * FROM delivery_members WHERE delivery_id=? AND status IN ('in','asked') ORDER BY status DESC, id").all(d.id);
  const inviteLink = mm => `${C.base}/in/${mm.token}`;
  function invite(d, x, by) {
    const name = String(x.name || '').trim().slice(0, 120), email = String(x.email || '').trim().toLowerCase().slice(0, 160), phone = phoneOf(x.phone);
    if (!name) return { error: 'A name, please.' };
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'That email will not do.' };
    if (phone === null) return { error: 'That phone number will not do.' };
    let mm = email ? db.prepare("SELECT * FROM delivery_members WHERE delivery_id=? AND lower(email)=? AND status<>'out'").get(d.id, email) : null;
    if (mm && mm.status === 'asked') { db.prepare("UPDATE delivery_members SET status='in', invited_by=? WHERE id=?").run(by, mm.id); mm = db.prepare('SELECT * FROM delivery_members WHERE id=?').get(mm.id); }
    if (!mm) { const id = Number(db.prepare("INSERT INTO delivery_members (delivery_id, name, email, phone, token, status, invited_by) VALUES (?,?,?,?,?,'in',?)").run(d.id, name, email || null, phone || null, newToken(), by).lastInsertRowid); mm = db.prepare('SELECT * FROM delivery_members WHERE id=?').get(id); }
    const m = db.prepare('SELECT * FROM makers WHERE id=?').get(d.maker_id);
    if (mm.email) mail.send({ to: mm.email, subject: `You are invited: ${d.title}, photographs by ${m.name}`, text: `${first(mm.name)},\n\nYou are invited into "${d.title}", a private gallery of photographs by ${m.name}. Only the people invited can see it.\n\n${inviteLink(mm)}\n\nThe link is yours; it lets you in on any device.\n\nWatermark, for ${m.name}`, feature: 'A private gallery', cta: { label: 'Come in', url: inviteLink(mm) } });
    try { ledger.append(db, 'gallery.invited', d.token.slice(0, 6), { by: String(by).split(':')[0] }); } catch (e) { /* */ }
    return { mm };
  }
  // A whole group into an album: the album becomes by invitation (unless it is already private), and each person is
  // invited as if by hand: their own link, a letter where there is an email. Someone already inside is not written twice.
  function inviteGroup(d, g) {
    if (!isPrivate(d)) { db.prepare("UPDATE deliveries SET door='invited' WHERE id=?").run(d.id); d = Object.assign({}, d, { door: 'invited' }); clientMember(d); }
    let n = 0, was = 0;
    for (const p of peopleOf(g)) {
      const inside = p.email ? db.prepare("SELECT 1 FROM delivery_members WHERE delivery_id=? AND lower(email)=? AND status='in'").get(d.id, String(p.email).toLowerCase()) : db.prepare("SELECT 1 FROM delivery_members WHERE delivery_id=? AND name=? AND COALESCE(phone,'')=? AND status='in'").get(d.id, p.name, p.phone || '');
      if (inside) { was++; continue; }
      const r = invite(d, { name: p.name, email: p.email || '', phone: p.phone || '' }, 'maker'); if (!r.error) n++;
    }
    return { n, was };
  }
  const inviteSms = (mm, d, m) => `sms:${mm.phone || ''}?&body=${encodeURIComponent(`${first(mm.name) ? first(mm.name) + ', ' : ''}you are invited into ${d.title}, photographs by ${m.name}: ${inviteLink(mm)}`)}`;
  // The /img gate: a photograph kept back in a private gallery is shown only to its maker, the Studio, a curator, someone
  // who holds a license on it, and the people inside one of the private galleries that hold it.
  const guarded = workId => !!db.prepare("SELECT 1 FROM delivery_works dw JOIN deliveries d ON d.id=dw.delivery_id WHERE dw.work_id=? AND d.door IN ('join','invited') AND d.status='open' LIMIT 1").get(workId) || !!(G && G.guarded(workId)); // (#203) a guest's picture: theirs until shown
  // In an album whose link is live (any door): what the easel asks before a photograph not on view is studied (12 Nov).
  const inLive = workId => !!db.prepare("SELECT 1 FROM delivery_works dw JOIN deliveries d ON d.id=dw.delivery_id WHERE dw.work_id=? AND d.status='open' AND (d.expires_at IS NULL OR d.expires_at > ?) LIMIT 1").get(workId, new Date().toISOString());
  // (#198) Who may see a work not on view, beyond the house's own rule in app.js (`app.locals.offView`): a holder of a
  // live license on it, and the people of a live album that holds it. A closed or lapsed album lets no one in.
  const LIVE_D = "d.status='open' AND (d.expires_at IS NULL OR d.expires_at > ?)";
  function mayView(req, w) {
    const me = makerOf(req); if ((me && me.id === w.maker_id) || isStudio(req)) return true;
    const now = new Date().toISOString();
    const b = buyerOf(req); if (b && b.id && db.prepare("SELECT 1 FROM licenses WHERE work_id=? AND buyer_id=? AND status='active' AND (ends_at IS NULL OR ends_at > ?) LIMIT 1").get(w.id, b.id, now)) return true;
    const ts = tokensOf(req);
    if (ts.length && db.prepare(`SELECT 1 FROM delivery_members mm JOIN delivery_works dw ON dw.delivery_id=mm.delivery_id JOIN deliveries d ON d.id=mm.delivery_id WHERE dw.work_id=? AND mm.status='in' AND ${LIVE_D} AND mm.token IN (${ts.map(() => '?').join(',')}) LIMIT 1`).get(w.id, now, ...ts)) return true;
    if (b && b.email && db.prepare(`SELECT 1 FROM delivery_members mm JOIN delivery_works dw ON dw.delivery_id=mm.delivery_id JOIN deliveries d ON d.id=mm.delivery_id WHERE dw.work_id=? AND mm.status='in' AND ${LIVE_D} AND lower(mm.email)=? LIMIT 1`).get(w.id, now, String(b.email).toLowerCase())) return true;
    if (G && G.mayView(req, w, ts, b && b.email ? String(b.email).toLowerCase() : '')) return true; // (#203) the photographer deciding; the people of an album that shows it
    return false;
  }
  // (#198) The album's own link, carried by each picture it shows (?token=): the client's link opens every door's
  // pictures; the passed-on link opens an open door's, and behind a private door only for the people inside.
  function passes(req, w, tok) {
    if (!w || !/^[\w-]{8,64}$/.test(tok || '')) return false;
    const d = byToken.get(tok) || byShare.get(tok); if (!d || !live(d)) return false;
    if (!db.prepare('SELECT 1 FROM delivery_works WHERE delivery_id=? AND work_id=? LIMIT 1').get(d.id, w.id) && !(G && w.slug && G.shownOne(d, w.slug))) return false; // (#203) or a guest's picture the album shows
    if (d.token === tok) return true;
    return !isPrivate(d) || !!capsOf(req, d, true).see;
  }
  // The query a picture on an album's page carries: the token of the address it was opened by.
  const carry = (d, view) => `?token=${encodeURIComponent(view ? shareOf(d) : d.token)}`;
  const withToken = (html, q) => html.replace(/(\/img\/[\w.~%-]+\/(?:thumb|screen|large|wall))(?=["'\s,)])/g, `$1${q}`);
  // The private galleries this visitor is in (for the Keys and Yours).
  function galleriesOf(req) {
    const ts = tokensOf(req), b = buyerOf(req), seen = new Map();
    const add = rows => rows.forEach(r => { if (!seen.has(r.id)) seen.set(r.id, r); });
    if (ts.length) add(db.prepare(`SELECT d.*, mm.name AS as_name FROM delivery_members mm JOIN deliveries d ON d.id=mm.delivery_id WHERE mm.status='in' AND mm.token IN (${ts.map(() => '?').join(',')})`).all(...ts));
    const pe = proven(req); if (pe) add(db.prepare("SELECT d.*, mm.name AS as_name FROM delivery_members mm JOIN deliveries d ON d.id=mm.delivery_id WHERE mm.status='in' AND lower(mm.email)=?").all(pe));
    return [...seen.values()].filter(d => isPrivate(d) && live(d)).map(d => { const m = db.prepare('SELECT name FROM makers WHERE id=?').get(d.maker_id); const c = coverOf(d); const said = db.prepare('SELECT COUNT(*) n FROM delivery_notes WHERE delivery_id=? AND removed_at IS NULL').get(d.id).n; return { title: d.title, maker: m ? m.name : '', href: `/a/${shareOf(d)}`, bench: `/a/${shareOf(d)}#book`, cover: c ? `/img/${c.slug}/thumb` : null, n: nOf(d), people: db.prepare("SELECT COUNT(*) n FROM delivery_members WHERE delivery_id=? AND status='in'").get(d.id).n, said }; });
  }
  app.get('/api/my-galleries', (req, res) => { res.set('Cache-Control', 'private, no-store'); res.json({ galleries: galleriesOf(req) }); });
  const heartWho = (req, res) => { const b = buyerOf(req); if (b && b.id) return 'b:' + b.id; let v = req.cookies && req.cookies.wm_dvh; if (!/^[\w-]{12,40}$/.test(v || '')) { v = crypto.randomBytes(12).toString('base64url'); if (res) res.cookie('wm_dvh', v, { maxAge: 400 * 864e5, httpOnly: true, sameSite: 'lax' }); if (req.cookies) req.cookies.wm_dvh = v; } return 'v:' + v; };
  const heartsOf = (d, who) => new Set(db.prepare('SELECT work_id FROM delivery_hearts WHERE delivery_id=? AND who=?').all(d.id, who).map(r => r.work_id));
  const heartCounts = d => { const o = {}; db.prepare('SELECT work_id, COUNT(*) n FROM delivery_hearts WHERE delivery_id=? GROUP BY work_id').all(d.id).forEach(r => { o[r.work_id] = r.n; }); return o; };
  // Scenes: the roll is cut where an hour passes with nothing taken, or the day turns; named by the part of the day.
  const HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 8 3.4 4.5 6.9 4.5c2.1 0 3.6 1.2 5.1 3 1.5-1.8 3-3 5.1-3 3.5 0 5.5 3.5 4.2 6.8-1.8 4.6-9.3 9.2-9.3 9.2z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  const VER = (process.env.RENDER_GIT_COMMIT || 'dev').slice(0, 8);
  const PART = h => h < 5 ? 'The small hours' : h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : h < 21 ? 'Evening' : 'Night';
  const tsOf = w => { if (!w.taken_at) return null; const s = String(w.taken_at).replace(' ', 'T'); const x = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : s + 'Z'); return isNaN(x) ? null : x; };
  function scenesOf(ws) {
    if (ws.length < 8 || ws.some(w => tsOf(w) == null)) return null;
    const out = []; let cur = null, last = null;
    for (const w of ws) { const x = tsOf(w), dt = new Date(x), day = dt.toISOString().slice(0, 10);
      if (!cur || x - last > 60 * 60e3 || day !== cur.day) { cur = { day, hour: dt.getUTCHours(), list: [] }; out.push(cur); }
      cur.list.push(w); last = x; }
    if (out.length < 2) return null;
    const days = new Set(out.map(c => c.day)).size, seen = {};
    out.forEach((c, i) => { c.name = PART(c.hour); const k = c.day + c.name; seen[k] = (seen[k] || 0) + 1; if (seen[k] > 1) c.name += ', later'; c.when = days > 1 ? new Date(c.day + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' }) : ''; c.id = 's' + (i + 1); });
    return out;
  }
  // The chapters of an album, newest first, in the shape scenes have (album page): null while there is only one.
  function chaptersOf(d, ws) {
    const rows = db.prepare('SELECT id, line, at FROM delivery_chapters WHERE delivery_id = ? ORDER BY id LIMIT 500').all(d.id); if (!rows.length) return null;
    // (10 Dec, Will: "we don't like how it breaks it up, Thursday, Thursday") A chapter is a later day's addition, or one
    // the maker named. Photographs added in several goes on one day are one chapter, in the order they were shot; an
    // album put together in a morning has no chapters at all, and falls to its scenes, cut by when it was shot.
    const nyDay = x => { const t = new Date(String(x || '').replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(x || '')) ? '' : 'Z')); return isNaN(t) ? '' : t.toLocaleDateString('en-CA', { timeZone: 'America/New_York' }); };
    const groups = [{ id: 'ch-0', line: null, at: d.created_at, list: [] }], by = new Map([[null, groups[0]]]);
    for (const r of rows) { const last = groups[groups.length - 1]; if (!r.line && nyDay(r.at) === nyDay(last.at)) { by.set(r.id, last); continue; } const g = { id: 'ch-' + r.id, line: r.line, at: r.at, list: [] }; groups.push(g); by.set(r.id, g); }
    for (const w of ws) (by.get(w.chapter_id == null ? null : Number(w.chapter_id)) || groups[0]).list.push(w);
    let out = groups.filter(c => c.list.length).reverse();
    const day = x => { const t = new Date(String(x || '').replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(x || '')) ? '' : 'Z')); return isNaN(t) ? '' : t.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: t.getUTCFullYear() === new Date().getUTCFullYear() ? undefined : 'numeric', timeZone: 'America/New_York' }); };
    // (10 Dec, Will: "I shot these yesterday, so we can't be doing it based off created or uploaded") A chapter without
    // a line is named by the day its photographs were shot, from the file's own clock; the day it was added only when
    // no photograph in it says. Two beside each other that come to the same day are one.
    const shot = c => { const xs = c.list.map(tsOf).filter(x => x != null); if (!xs.length) return ''; const f = x => new Date(x).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: new Date(x).getUTCFullYear() === new Date().getUTCFullYear() ? undefined : 'numeric', timeZone: 'UTC' }); const a = f(Math.min(...xs)), b = f(Math.max(...xs)); return a === b ? a : `${a} to ${b}`; };
    out.forEach(c => { c.when = shot(c) || day(c.at); c.name = c.line || c.when; if (!c.line) c.when = ''; });
    out = out.reduce((acc, c) => { const p = acc[acc.length - 1]; if (p && !p.line && !c.line && p.name === c.name) { p.list = p.list.concat(c.list).sort(byTaken); } else acc.push(c); return acc; }, []);
    if (out.length < 2) return null;
    return out;
  }
  // A chapter is added: the photographs go in under it, and the people the album was sent to hear of it once.
  function addChapter(m, d, slugs, line) {
    const tx = db.transaction(() => { const cid = Number(db.prepare('INSERT INTO delivery_chapters (delivery_id, line) VALUES (?,?)').run(d.id, String(line || '').trim().slice(0, 120) || null).lastInsertRowid); const n = addWorks(m, d, slugs, cid); if (!n) db.prepare('DELETE FROM delivery_chapters WHERE id = ?').run(cid); return { cid, n }; });
    const r = tx(); if (!r.n) return 0;
    try { ledger.append(db, 'delivery.chapter', m.handle, { n: r.n }); } catch (e) { /* the register keeps what it can */ }
    const say = `${m.name} added ${r.n === 1 ? 'a photograph' : `${r.n} photographs`} to "${d.title}"${line && String(line).trim() ? `: ${String(line).trim().slice(0, 120)}` : ''}.`;
    const to = new Map(); if (d.client_email) to.set(String(d.client_email).toLowerCase(), { name: d.client_name, href: url(d) });
    for (const mm of db.prepare("SELECT name, email, token FROM delivery_members WHERE delivery_id = ? AND status = 'in' AND email IS NOT NULL LIMIT 200").all(d.id)) { const e = String(mm.email).toLowerCase(); if (!to.has(e)) to.set(e, { name: mm.name, href: `${C.base}/a/${shareOf(d)}?m=${mm.token}` }); }
    for (const [e, x] of to) { if (m.email && e === String(m.email).toLowerCase()) continue; mail.send({ to: e, subject: `${m.name} added to ${d.title}`, text: `${first(x.name) ? first(x.name) + ',\n\n' : ''}${say}\n\n${x.href}\n\nThe newest are at the top; everything before is below them.\n\nWatermark` }); }
    return r.n;
  }
  const textOf = (d, m) => `${first(d.client_name) ? first(d.client_name) + ', ' : ''}${d.title}: photographs by ${m.name}. ${url(d)}`;
  const smsHref = (d, m) => `sms:${d.client_phone || ''}?&body=${encodeURIComponent(textOf(d, m))}`;
  const textBtn = (d, m, cls = 'buy-btn') => `<a class="${cls} dv-text" href="${esc(smsHref(d, m))}">Text it${d.client_phone ? ` to ${esc(d.client_phone)}` : ''}</a>`;

  // The maker's desk (2 Nov, docs/DESIGN.md: a tool speaks in plain verbs, one job a screen). Albums as cards, New album
  // on its own page (the few things needed now, the rest folded), and each album's own page: Preview · Share · Text ·
  // Copy link · Add · Close, the cover chosen by a tap, the scenes named, photographs added or taken out.
  if (!db.prepare("SELECT 1 FROM pragma_table_info('deliveries') WHERE name='scene_names'").get()) db.exec('ALTER TABLE deliveries ADD COLUMN scene_names TEXT');
  const sceneNames = d => { try { return JSON.parse(d.scene_names || '{}') || {}; } catch (e) { return {}; } };
  const mine = (req, id) => { const m = makerOf(req); if (!m) return {}; const d = db.prepare('SELECT * FROM deliveries WHERE id=? AND maker_id=?').get(+id, m.id); return { m, d }; };
  const nOf = d => db.prepare('SELECT COUNT(*) n FROM delivery_works WHERE delivery_id=?').get(d.id).n;
  const heartsN = d => db.prepare('SELECT COUNT(*) n FROM delivery_hearts WHERE delivery_id=?').get(d.id).n;
  const coverOf = d => { const ws = worksOf(d); return ws.find(w => w.slug === d.cover_slug) || ws.slice().sort((a, b) => (b.curated || 0) - (a.curated || 0) || (b.stars || 0) - (a.stars || 0))[0]; };
  // The cover the album page shows: the maker's choice, else the best (curated, stars, landscape).
  const coverIn = (d, ws) => ws.find(w => w.slug === d.cover_slug) || ws.slice().sort((a, b) => (b.curated || 0) - (a.curated || 0) || (b.stars || 0) - (a.stars || 0) || ((b.width || 0) > (b.height || 0)) - ((a.width || 0) > (a.height || 0)))[0];
  // The link's card (22 Nov): the cover first, then the next two in the album's order; its file is named by those three,
  // so a new cover or a new order makes a new card (and the page's image address changes with it).
  const cardOf = (d, ws) => { const c = coverIn(d, ws); const three = (c ? [c, ...ws.filter(w => w.id !== c.id)] : ws).slice(0, 3); return { ws: three, key: crypto.createHash('sha1').update(three.map(w => w.slug).join(',')).digest('hex').slice(0, 12) }; };
  const SORTS = [['newest', 'Last upload first'], ['place', 'By place'], ['title', 'By title'], ['stars', 'By stars']];
  const sortSql = k => ({ newest: 'w.id DESC', place: 'w.place IS NULL, w.place, w.id DESC', title: 'lower(w.title)', stars: 'w.stars DESC, w.id DESC' }[k] || 'w.id DESC');
  const tool = (href, ic, word, extra = '') => `<a class="dvd-b" href="${href}"${extra}>${ic || ''}<span>${word}</span></a>`;
  // The photographs to choose from (held and kept back alike), with a word filter, sorts and Select all shown.
  function picker(m, req, base, skip = new Set(), only = null) {
    const sortNow = SORTS.some(x => x[0] === req.query.sort) ? String(req.query.sort) : 'newest';
    const works = db.prepare(`SELECT w.id, w.slug, w.title, w.place, w.status, w.stars FROM works w WHERE w.maker_id=? AND w.status IN ('held','hidden') ORDER BY ${sortSql(sortNow)}`).all(m.id).filter(w => !skip.has(w.id) && (!only || only.has(w.id)));
    return `<div class="dvd-pk"><p class="dvd-pkbar"><input type="search" class="dv-find" placeholder="Find by word" data-dv-find> <span class="dv-sort">${SORTS.map(([k, n]) => `<a href="${base}${base.includes('?') ? '&' : '?'}sort=${k}#pick"${sortNow === k ? ' aria-current="page"' : ''}>${n}</a>`).join(' · ')}</span> <button type="button" class="link" data-dv-all>Select all shown</button> <button type="button" class="link" data-dv-none>None</button> <b data-dv-count></b></p>
<div class="dv-pick" id="pick" data-dv-pick>${works.length ? works.map((w, i, arr) => `${sortNow === 'place' && (i === 0 || (arr[i - 1].place || '') !== (w.place || '')) ? `<p class="dv-ph">${esc(w.place || 'No place')}</p>` : ''}<label class="dv-w" data-t="${esc((w.title + ' ' + (w.place || '')).toLowerCase())}"><input type="checkbox" name="works" value="${esc(w.slug)}"${only ? ' checked' : ''}><img src="/img/${esc(w.slug)}/thumb" alt="" loading="lazy"><span>${esc(tidy(w.title))}${w.status === 'hidden' ? ' <i>kept back</i>' : ''}${w.stars ? ` <i>${'★'.repeat(w.stars)}</i>` : ''}</span></label>`).join('') : '<p class="note">Nothing more to add: every photograph in your vault is in this album.</p>'}</div></div>`;
  }
  const PICK_JS = `<script>(function(){var f=document.querySelector('[data-dv-find]'),p=document.querySelector('[data-dv-pick]'),c=document.querySelector('[data-dv-count]');var c2=document.querySelector('[data-dv-count2]');function count(){if(!p)return;var n=p.querySelectorAll('input:checked').length;if(c)c.textContent=n?n+' selected':'';if(c2)c2.textContent=n?n+' selected':'';}count();if(f&&p)f.addEventListener('input',function(){var v=f.value.trim().toLowerCase();[].forEach.call(p.querySelectorAll('.dv-w'),function(l){l.hidden=!!v&&l.getAttribute('data-t').indexOf(v)<0});});if(p){p.addEventListener('change',count);var a=document.querySelector('[data-dv-all]'),no=document.querySelector('[data-dv-none]');if(a)a.addEventListener('click',function(){[].forEach.call(p.querySelectorAll('.dv-w'),function(l){if(!l.hidden)l.querySelector('input').checked=true});count();});if(no)no.addEventListener('click',function(){[].forEach.call(p.querySelectorAll('input'),function(i){i.checked=false});count();});}document.addEventListener('click',function(e){var b=e.target.closest('[data-copy]');if(!b)return;e.preventDefault();var t=b.querySelector('span')||b;navigator.clipboard&&navigator.clipboard.writeText(b.getAttribute('data-copy')).then(function(){t.textContent='Copied'});});})();</script>`;
  app.get('/account/deliveries', (req, res) => {
    const m = makerOf(req); if (!m) return res.redirect('/signin?to=' + encodeURIComponent('/account/deliveries'));
    const rows = db.prepare('SELECT * FROM deliveries WHERE maker_id=? ORDER BY id DESC LIMIT 200').all(m.id);
    const ok = req.query.ok ? String(req.query.ok) : '';
    // An old link with ?sent= lands on the album's own page.
    if (req.query.sent) { const d = byToken.get(String(req.query.sent)); if (d && d.maker_id === m.id) return res.redirect(`/account/deliveries/${d.id}?sent=1`); }
    res.send(V.layout({ title: 'Albums · Watermark', path: '/account/deliveries', studio: true, body: `<section class="studio-wrap dvd"><header class="dvd-h"><div><p class="k">Your studio</p><h1>Albums.</h1><p class="dvd-l">Send photographs to the people in them, or to anyone: one link, every file carrying your name.</p></div><a class="buy-btn dvd-new" href="/account/deliveries/new">${I.plus || ''}<span>New album</span></a></header>${ok ? `<p class="dvd-ok">${esc(ok)}</p>` : ''}
${rows.length ? `<div class="dvd-cards">${rows.map(d => { const c = coverOf(d), n = nOf(d), h = heartsN(d), on = live(d); return `<a class="dvd-card${on ? '' : ' dvd-off'}" href="/account/deliveries/${d.id}">${c ? `<img src="/img/${esc(c.slug)}/screen" alt="" loading="lazy">` : '<span class="dvd-noim"></span>'}<span class="dvd-ct"><b>${esc(d.title)}</b><span>For ${esc(d.client_name)} · ${esc(date(d.created_at))}</span><span>${n} photograph${n === 1 ? '' : 's'} · opened ${d.opens} · ♥ ${h}</span><em>${on ? (d.expires_at ? `Open until ${esc(date(d.expires_at))}` : 'Open') : 'Closed'}</em><span class="dvd-kp">${esc(keepSays(d))}</span></span></a>`; }).join('')}</div>` : `<div class="dvd-empty"><p>No albums yet. Your first is a minute away: name it, choose the photographs, send the link.</p><a class="buy-btn" href="/account/deliveries/new">New album</a></div>`}
</section>` }));
  });
  app.get('/account/deliveries/new', (req, res) => {
    const m = makerOf(req); if (!m) return res.redirect('/signin?to=' + encodeURIComponent('/account/deliveries/new'));
    const ok = req.query.ok ? String(req.query.ok) : '';
    const send = sendOf(m, req.query.batch); const gs = groupsOf(m); const over = send && send.ids.size > 300;
    res.send(V.layout({ title: 'New album · Watermark', path: '/account/deliveries', studio: true, body: `<section class="studio-wrap dvd"><a class="dvd-back" href="${send ? `/account/table?batch=${send.id}` : '/account/deliveries'}">${I.back || ''}<span>${send ? esc(send.label || 'This send') : 'Albums'}</span></a><h1>New album.</h1>${ok ? `<p class="dvd-ok">${esc(ok)}</p>` : ''}${send ? `<p class="dvd-l gps-from">The ${send.ids.size.toLocaleString('en-US')} ${send.ids.size === 1 ? 'photograph' : 'photographs'} of this send are selected below. Untick any you would keep back.${over ? ' An album holds 300 at most: the first 300 selected will go.' : ''} <a href="/account/deliveries/new">Choose from everything instead</a></p>` : ''}
${send ? (() => { const ids = [...send.ids].slice(0, 300); const sl = ids.length ? db.prepare(`SELECT slug FROM works WHERE maker_id = ? AND id IN (${ids.map(() => '?').join(',')}) LIMIT 300`).all(m.id, ...ids).map(r => r.slug) : []; const open = db.prepare("SELECT d.* FROM deliveries d WHERE d.maker_id = ? AND d.status = 'open' ORDER BY COALESCE((SELECT MAX(c.at) FROM delivery_chapters c WHERE c.delivery_id = d.id), d.created_at) DESC, d.id DESC LIMIT 8").all(m.id).filter(live); return sl.length && open.length ? `<section class="dvd-to"><h2 class="dvd-h2">Add them to one already shared <span>They go in at the top, dated today; the people it was sent to are told</span></h2><ul>${open.map(x => `<li><form method="post" action="/account/deliveries/${x.id}/add">${sl.map(v => `<input type="hidden" name="works" value="${esc(v)}">`).join('')}<b>${esc(x.title)}</b><span>${esc(x.client_name)}</span><input name="line" maxlength="120" placeholder="A line, if you like: Friday night" aria-label="A line for ${esc(x.title)}"><button class="btn">Add ${sl.length}</button></form></li>`).join('')}</ul><p class="dvd-or">Or make a new album:</p></section>` : ''; })() : ''}
<form method="post" action="/account/deliveries" class="dv-f dvd-f"><div class="dvd-two"><label><span>Name it</span><input name="title" required maxlength="120" placeholder="The wedding, the June shoot" autofocus${send ? ` value="${esc(String(send.label || '').slice(0, 120))}"` : ''}></label><label><span>Who it is for</span><input name="client" required maxlength="120" placeholder="Their name"></label><label><span>Their phone <i>you text it from yours</i></span><input type="tel" name="phone" inputmode="tel" autocomplete="tel" maxlength="24" placeholder="+1 212 555 0100"></label><label><span>Their email <i>the house writes to them</i></span><input type="email" name="email" maxlength="160"></label><label><span>What it is <i>a gift is theirs to download; proofs are to look at and choose from</i></span><select name="terms"><option value="proofs" selected>For them to look and choose: nothing is handed over</option><option value="gift">For them to keep: free to download, for personal use</option></select></label><label><span>If to keep, for how long <i>personal use only; a company’s use is always asked for</i></span><select name="keep">${KEEPS.map(([k, n]) => `<option value="${k}"${k === 12 ? ' selected' : ''}>${n}</option>`).join('')}</select></label><label><span>Who can see it</span><select name="door">${Object.entries(DOORS).map(([k, [n]]) => `<option value="${k}">${n}</option>`).join('')}</select></label>
<label><span>Open for <i>an album can stay open, or close on a day</i></span><select name="days"><option value="0" selected>Always</option><option value="365">A year</option><option value="90">90 days</option><option value="30">30 days</option><option value="7">7 days</option></select></label>
<label><span>And a group <i>${gs.length ? 'each is invited by name; the album is then by invitation' : '<a href="/account/groups">make one</a>: a list of people, kept once'}</i></span><select name="group"${gs.length ? '' : ' disabled'}><option value="">No group</option>${gs.map(g => `<option value="${g.id}">${esc(g.name)} · ${g.n}</option>`).join('')}</select></label></div>
<details class="dvd-more"><summary>More: a note, the files</summary><div class="dvd-two"><label class="dv-notef"><span>A note to them</span><textarea name="note" rows="2" maxlength="600"></textarea></label><label><span>The files</span><select name="size">${Object.entries(SIZES).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></label></div></details>
<h2 class="dvd-h2">Select the photographs</h2>${picker(m, req, send ? `/account/deliveries/new?batch=${send.id}` : '/account/deliveries/new', new Set(), send ? send.ids : null)}
<p class="note dvd-gon">Making it writes to the person it is for, and to each person in the group who has an email. To look and choose: they see every photograph, mark the ones they want and ask to license them; no file leaves the house. To keep: free to them, each photograph licensed to them for personal use, for the time you choose, with your name and its number written into the file. Neither gives a company or a campaign the right to use a photograph; that is asked for and licensed on its own.</p>
<p class="dvd-go"><button class="buy-btn">Make the album</button> <b class="dvd-gc" data-dv-count2></b></p></form>${PICK_JS}</section>` }));
  });
  app.get('/account/deliveries/:id', (req, res, next) => {
    if (!/^\d+$/.test(req.params.id)) return next();
    const { m, d } = mine(req, req.params.id); if (!m) return res.redirect('/signin?to=' + encodeURIComponent(req.originalUrl)); if (!d) return res.sendStatus(404);
    const ws = worksOf(d), on = live(d), counts = heartCounts(d), cover = coverOf(d), sc = scenesOf(ws), names = sceneNames(d);
    const ok = req.query.ok ? String(req.query.ok) : '', sent = req.query.sent === '1', link = url(d), sh = shareOf(d);
    const spare = db.prepare("SELECT COUNT(*) n FROM works WHERE maker_id=? AND status IN ('held','hidden')").get(m.id).n > ws.length;
    res.send(V.layout({ title: `${d.title} · Albums · Watermark`, path: '/account/deliveries', studio: true, body: `<section class="studio-wrap dvd"><a class="dvd-back" href="/account/deliveries">${I.back || ''}<span>Albums</span></a>
<header class="dvd-ah">${cover ? `<img src="/img/${esc(cover.slug)}/screen" alt="">` : ''}<div><h1>${esc(d.title)}</h1>${on ? `<details class="dvd-rn"><summary>Rename this album</summary><form method="post" action="/account/deliveries/${d.id}/edit"><input name="title" required maxlength="120" value="${esc(d.title)}" aria-label="The album’s name"><input type="hidden" name="note" value="${esc(d.note || '')}"><button class="buy-btn">Save the name</button></form></details><details class="dvd-rn dvd-evf"><summary>Where it was, and who</summary><form method="post" action="/account/deliveries/${d.id}/event"><label><span>The venue</span><input name="venue" maxlength="120" value="${esc(d.venue || '')}" placeholder="The Shed"></label><label><span>The city</span><input name="city" maxlength="80" value="${esc(d.city || '')}" placeholder="New York"></label><label><span>Hosted by</span><input name="host" maxlength="120" value="${esc(d.host || '')}"></label><label><span>Edited by</span><input name="editor" maxlength="120" value="${esc(d.editor || '')}"></label><p class="dvd-evn">The day is read from the photographs: when they were shot. Leave the venue empty and the place most of them carry is shown.</p><button class="buy-btn">Save</button></form></details>` : ''}${(e => e.day || e.where ? `<p class="dvd-l dvd-evl">${[e.day, e.where, e.host && 'Hosted by ' + e.host, e.editor && 'Edited by ' + e.editor].filter(Boolean).map(esc).join(' · ')}</p>` : '')(eventOf(d, ws))}<p class="dvd-l">For ${esc(d.client_name)} · made ${esc(whenNY(d.created_at).replace(/^\w+, /, ''))} · ${ws.length} photograph${ws.length === 1 ? '' : 's'} · ${on ? (d.expires_at ? `Open until ${esc(date(d.expires_at))}` : 'Open') : 'Closed'}</p><p class="dvd-st">Opened ${d.opens} · downloads ${dlCount(d)} · ${(t => `♥ ${t} favorite${t === 1 ? '' : 's'}`)(Object.values(counts).reduce((a, b) => a + b, 0))}</p></div></header>
${sent ? `<p class="dvd-ok">Made. Send it: Text it from your phone, or Share and choose where.${d.client_email ? ` The house has written to ${esc(d.client_email)}.` : ''}</p>` : ok ? `<p class="dvd-ok">${esc(ok)}</p>` : ''}
${on ? `<nav class="dvd-bar" aria-label="This album">${tool(`/deliver/${esc(d.token)}`, I.eye, 'Preview', ' target="_blank" rel="noopener"')}<button type="button" class="dvd-b" data-send data-send-title="${esc(d.title)}" data-send-text="${esc(`${d.title}, photographs by ${m.name}`)}" data-send-url="${esc(link)}">${I.share || ''}<span>Share</span></button>${tool(esc(smsHref(d, m)), I.send, 'Text')}<button type="button" class="dvd-b" data-copy="${esc(link)}">${I.page || ''}<span>Copy link</span></button>${spare ? tool('#add', I.plus, 'Add') : ''}<form method="post" action="/account/deliveries/${d.id}/close" onsubmit="return confirm('Close this album? The link stops working and its licenses end.')"><button class="dvd-b">${I.close || ''}<span>Close</span></button></form></nav>
<p class="dvd-link"><input readonly value="${esc(link)}" onclick="this.select()" aria-label="The album's link"><span class="note">${isPrivate(d) ? `The link with downloads, for ${esc(first(d.client_name))}. The group's door: <a href="/a/${esc(sh)}" target="_blank" rel="noopener">${esc(C.base)}/a/${esc(sh)}</a>${d.door === 'join' ? ' (they give a name to come in)' : ' (they ask; you let them in)'}.` : `The link with downloads, for them. To pass it round a group without the files: <a href="/a/${esc(sh)}" target="_blank" rel="noopener">the album to share</a>.`}</span></p>` : '<p class="dvd-l">This album is closed. Its link no longer opens.</p>'}
${asksDesk(d)}
<h2 class="dvd-h2" id="photographs">Photographs <span>${ws.length} · tap ☆ to make one the cover</span></h2><script src="/static/cmenu.js?v=${esc(V.VER)}" defer></script>
<div class="dvd-grid">${ws.map(w => `<figure class="dvd-w${cover && cover.id === w.id ? ' dvd-cov' : ''}"${on ? ` data-cm="${esc(JSON.stringify([{ t: 'Open its record', href: `/account/works/${w.slug}` }, { sep: true }, cover && cover.id === w.id ? { t: 'This is the cover', off: true } : { t: 'Make it the cover', post: { url: `/account/deliveries/${d.id}/cover`, body: { slug: w.slug } } }, { sep: true }, { t: 'Take it out of the album', grave: true, sure: 'Take this photograph out of the album?', post: { url: `/account/deliveries/${d.id}/remove`, body: { slug: w.slug } } }]))}"` : ''}><img src="/img/${esc(w.slug)}/thumb" alt="" loading="lazy">${counts[w.id] ? `<span class="dvd-hn">♥ ${counts[w.id]}</span>` : ''}<figcaption><span>${esc(tidy(w.title))}</span>${on ? `<form method="post" action="/account/deliveries/${d.id}/cover"><input type="hidden" name="slug" value="${esc(w.slug)}"><button class="dvd-i" title="${cover && cover.id === w.id ? 'The cover' : 'Make it the cover'}" aria-label="Make it the cover">${cover && cover.id === w.id ? '★' : '☆'}</button></form><form method="post" action="/account/deliveries/${d.id}/remove" onsubmit="return confirm('Take this photograph out of the album? It stays in your vault.')"><input type="hidden" name="slug" value="${esc(w.slug)}"><button class="dvd-i" title="Remove from this album" aria-label="Remove">×</button></form>` : ''}</figcaption></figure>`).join('')}</div>
${on ? deskDoor(d, m, req) : ''}
${G ? G.desk(d) : ''}
${on && sc ? `<h2 class="dvd-h2">Scenes <span>Named by the time of day; rename them as you like</span></h2><form method="post" action="/account/deliveries/${d.id}/scenes" class="dvd-sc">${sc.map(c => `<label><img src="/img/${esc(c.list[0].slug)}/thumb" alt=""><span>${c.list.length} photograph${c.list.length === 1 ? '' : 's'}${c.when ? ` · ${esc(c.when)}` : ''}</span><input name="n_${esc(c.list[0].slug)}" value="${esc(names[c.list[0].slug] || '')}" placeholder="${esc(c.name)}" maxlength="60"></label>`).join('')}<p><button class="buy-btn">Save the names</button></p></form>` : ''}
${on ? `<details class="dvd-more dvd-ed"><summary>Edit the name and the note</summary><form method="post" action="/account/deliveries/${d.id}/edit" class="dvd-two"><label><span>Name</span><input name="title" required maxlength="120" value="${esc(d.title)}"></label><label class="dv-notef"><span>The note</span><textarea name="note" rows="2" maxlength="600">${esc(d.note || '')}</textarea></label><p><button class="buy-btn">Save</button></p></form></details>
${spare ? `<form method="post" action="/account/deliveries/${d.id}/add" class="dv-f" id="add"><h2 class="dvd-h2">Add photographs</h2>${picker(m, req, `/account/deliveries/${d.id}`, new Set(ws.map(w => w.id)))}<p class="dvd-go"><button class="buy-btn">Add to the album</button> <b class="dvd-gc" data-dv-count2></b></p></form>` : ''}${PICK_JS}` : ''}
</section>` }));
  });
  // The album's own acts.
  app.post('/account/deliveries/:id/cover', (req, res) => {
    const { m, d } = mine(req, req.params.id); if (!m) return res.sendStatus(401); if (!d) return res.sendStatus(404);
    const w = worksOf(d).find(x => x.slug === String((req.body || {}).slug)); if (!w) return res.sendStatus(404);
    db.prepare('UPDATE deliveries SET cover_slug=? WHERE id=?').run(w.slug, d.id); res.redirect(`/account/deliveries/${d.id}?ok=` + encodeURIComponent('The cover is set.'));
  });
  app.post('/account/deliveries/:id/scenes', (req, res) => {
    const { m, d } = mine(req, req.params.id); if (!m) return res.sendStatus(401); if (!d) return res.sendStatus(404);
    const o = {}; for (const [k, v] of Object.entries(req.body || {})) { if (!k.startsWith('n_')) continue; const t = String(v || '').trim().slice(0, 60); if (t) o[k.slice(2)] = t; }
    db.prepare('UPDATE deliveries SET scene_names=? WHERE id=?').run(JSON.stringify(o), d.id); res.redirect(`/account/deliveries/${d.id}?ok=` + encodeURIComponent('The scenes are named.'));
  });
  app.post('/account/deliveries/:id/event', (req, res) => { // (#408)
    const { m, d } = mine(req, req.params.id); if (!m) return res.sendStatus(401); if (!d) return res.sendStatus(404);
    const b = req.body || {}; const f = (k, n) => String(b[k] || '').replace(/\s+/g, ' ').trim().slice(0, n) || null;
    db.prepare('UPDATE deliveries SET venue=?, city=?, host=?, editor=? WHERE id=?').run(f('venue', 120), f('city', 80), f('host', 120), f('editor', 120), d.id); res.redirect(303, `/account/deliveries/${d.id}?ok=` + encodeURIComponent('Saved.'));
  });
  app.post('/account/deliveries/:id/edit', (req, res) => {
    const { m, d } = mine(req, req.params.id); if (!m) return res.sendStatus(401); if (!d) return res.sendStatus(404);
    const title = String((req.body || {}).title || '').trim().slice(0, 120); if (!title) return res.redirect(`/account/deliveries/${d.id}?ok=` + encodeURIComponent('A name, please.'));
    db.prepare('UPDATE deliveries SET title=?, note=? WHERE id=?').run(title, String((req.body || {}).note || '').trim().slice(0, 600) || null, d.id); res.redirect(`/account/deliveries/${d.id}?ok=` + encodeURIComponent('Saved.'));
  });
  // Take one out: its license ends now and the row goes; the photograph stays in the vault.
  app.post('/account/deliveries/:id/remove', (req, res) => {
    const { m, d } = mine(req, req.params.id); if (!m) return res.sendStatus(401); if (!d) return res.sendStatus(404);
    const w = worksOf(d).find(x => x.slug === String((req.body || {}).slug)); if (!w) return res.sendStatus(404);
    db.prepare("UPDATE licenses SET ends_at=?, updated_at=datetime('now') WHERE ref=? AND status='active'").run(new Date(Date.now() - 1000).toISOString(), w.ref);
    db.prepare('DELETE FROM delivery_works WHERE delivery_id=? AND work_id=?').run(d.id, w.id);
    db.prepare('DELETE FROM delivery_hearts WHERE delivery_id=? AND work_id=?').run(d.id, w.id);
    if (d.cover_slug === w.slug) db.prepare('UPDATE deliveries SET cover_slug=NULL WHERE id=?').run(d.id);
    res.redirect(`/account/deliveries/${d.id}?ok=` + encodeURIComponent(`${tidy(w.title)} is out of the album; it stays in your vault.`));
  });
  app.post('/account/deliveries/:id/add', (req, res) => {
    const { m, d } = mine(req, req.params.id); if (!m) return res.sendStatus(401); if (!d) return res.sendStatus(404);
    if (!live(d)) return res.redirect(`/account/deliveries/${d.id}`);
    const n = addChapter(m, d, [].concat((req.body || {}).works || []).map(String).slice(0, 300), (req.body || {}).line);
    res.redirect(`/account/deliveries/${d.id}?ok=` + encodeURIComponent(n ? `${n} added, at the top of the album, dated today.${d.client_email || isPrivate(d) ? ' The people it was sent to are told.' : ''}` : 'Select at least one photograph to add.'));
  });
  // One license a photograph, under the album's use and term; used when the album is made and when photographs are added.
  function addWorks(m, d, slugs, chapter = null) {
    const u = q.use.get(m.id, 'delivery'); if (!u) return 0;
    const have = new Set(worksOf(d).map(w => w.id)); let pos = (db.prepare('SELECT MAX(pos) p FROM delivery_works WHERE delivery_id=?').get(d.id).p ?? -1) + 1, n = 0;
    for (const slug of slugs) {
      const w = db.prepare("SELECT * FROM works WHERE slug=? AND maker_id=? AND status IN ('held','hidden')").get(slug, m.id); if (!w || have.has(w.id)) continue;
      const ref = nextRef();
      db.prepare("INSERT INTO licenses (ref,work_id,use_id,licensee_name,licensee_email,intended_use,price_cents,status) VALUES (?,?,?,?,?,?,NULL,'requested')").run(ref, w.id, u.id, d.client_name, '', `Delivered: ${d.title}`.slice(0, 400));
      if (isProofs(d)) db.prepare("UPDATE licenses SET status='proof' WHERE ref=?").run(ref); // shown, not asked for: it does not wait on the maker's desk (Requests)
      else { grant(ref, { paid: false }); const e = licEnd(d); if (e) db.prepare('UPDATE licenses SET ends_at=? WHERE ref=?').run(e, ref); } // proofs: nothing is licensed until it is asked for and agreed
      db.prepare('INSERT INTO delivery_works (delivery_id, work_id, pos, ref, chapter_id) VALUES (?,?,?,?,?)').run(d.id, w.id, pos++, ref, chapter); have.add(w.id); n++;
    }
    if (n) setTimeout(async () => { for (const w of worksOf(d)) { try { await images.derivativeOf(() => originalPath(w), cache, w.slug, 'large', 'jpg'); } catch (e) { /* on the first download */ } } }, 50).unref();
    return n;
  }
  app.post('/account/deliveries', (req, res) => {
    const m = makerOf(req); if (!m) return res.sendStatus(401);
    const b = req.body || {};
    const title = String(b.title || '').trim().slice(0, 120), client = String(b.client || '').trim().slice(0, 120), email = String(b.email || '').trim().toLowerCase().slice(0, 160);
    const slugs = [].concat(b.works || []).map(String).slice(0, 300);
    if (!title || !client || !slugs.length) return res.redirect('/account/deliveries/new?ok=' + encodeURIComponent('A name for the album, who it is for, and at least one photograph.'));
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.redirect('/account/deliveries/new?ok=' + encodeURIComponent('That email will not do.'));
    const phone = phoneOf(b.phone); if (phone === null) return res.redirect('/account/deliveries/new?ok=' + encodeURIComponent('That phone number will not do.'));
    const u = q.use.get(m.id, 'delivery'); if (!u) return res.redirect('/account/deliveries?ok=' + encodeURIComponent('The delivery use is not set for this studio yet.'));
    const days = Math.max(0, Math.min(3650, +b.days || 0)); const size = SIZES[b.size] ? b.size : 'original';
    const token = crypto.randomBytes(18).toString('base64url');
    const door = DOORS[b.door] ? b.door : 'link';
    // The term of personal use: chosen on the form. A post without the field (an older form, the tests) is as it was, without end.
    const keepM = b.keep == null ? null : keepOf(b.keep) || null;
    const id = Number(db.prepare("INSERT INTO deliveries (token, maker_id, title, client_name, client_email, client_phone, note, size, expires_at, door, keep_months) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
      .run(token, m.id, title, client, email || null, phone || null, String(b.note || '').trim().slice(0, 600) || null, size, days ? new Date(Date.now() + days * 864e5).toISOString() : null, door, keepM).lastInsertRowid);
    const proofs = b.terms === 'proofs'; if (proofs) db.prepare('UPDATE deliveries SET rules=? WHERE id=?').run(JSON.stringify({ proofs: 1 }), id);
    const d = byToken.get(token); if (isPrivate(d)) clientMember(d); const n = addWorks(m, d, slugs);
    if (!n) { db.prepare('DELETE FROM deliveries WHERE id=?').run(id); return res.redirect('/account/deliveries/new?ok=' + encodeURIComponent('None of those photographs are yours to send.')); }
    try { ledger.append(db, 'delivery.sent', m.handle, { n, size, days }); } catch (e) { /* */ }
    const grp = b.group ? groupOf(m, b.group) : null; if (grp) inviteGroup(byToken.get(token), grp);
    if (email) mail.send({ to: email, subject: `${m.name} has sent you ${n === 1 ? 'a photograph' : `${n} photographs`}: ${title}`, text: `${first(client)},\n\n${m.name} has sent you ${n === 1 ? 'a photograph' : `${n} photographs`}, "${title}".\n\n${url(d)}\n\n${d.note ? d.note + '\n\n' : ''}${proofs ? `These are for you to look through and choose from. Mark the ones you would use, and ask to license any of them from its page; ${first(m.name)} will answer.` : `They are yours for personal use${keepEnd(d) ? ` until ${date(keepEnd(d))}` : ''}: to look at, keep, print for yourself and share with ${first(m.name)}'s name. A company's or a campaign's use is asked for from the photograph's page. Each file carries ${m.name}'s name and its license number inside it; anyone can check a file at ${C.base}/verify.`}${d.expires_at ? ` The link closes on ${date(d.expires_at)}.` : ''}\n\nWatermark, for ${m.name}` });
    res.redirect(`/account/deliveries/${id}?sent=1`);
  });
  app.post('/account/deliveries/:id/close', (req, res) => {
    const m = makerOf(req); if (!m) return res.sendStatus(401);
    const d = db.prepare('SELECT * FROM deliveries WHERE id=? AND maker_id=?').get(+req.params.id, m.id); if (!d) return res.sendStatus(404);
    close(d); res.redirect('/account/deliveries?ok=' + encodeURIComponent(`${d.title} is closed.`));
  });

  // The client's door.
  // The album in a chat (31 Oct, Will: "how are people going to deliver, to a friend group and chats; this needs to be
  // social"): the link unfurls as a card of the album's own pictures, the title and who made them; the album has a
  // book the group signs (a line and a name, no account); a share sends it on to the group.
  // (11 Dec) A photograph shown in a look-and-choose album was kept as a license 'requested', so every one of them stood on
  // the maker's Requests as waiting though nobody had asked. They are 'proof' now: shown, not asked for. Mended once here for
  // the albums already made; only the delivered use, which no one can ask for from a wall.
  try { db.prepare("UPDATE licenses SET status='proof' WHERE status='requested' AND price_cents IS NULL AND intended_use LIKE 'Delivered: %' AND use_id IN (SELECT id FROM uses WHERE key='delivery')").run(); } catch (e) { console.error('[deliveries] proofs', e.message); }
  // (#410) The choice: one request for every photograph a person has marked with a heart, in place of a letter a picture.
  // The maker's listed fee for each working use is shown beside it, and the sum at those fees; nothing is charged here and
  // no license is made: the maker answers first (Will, 10 Dec). The request is kept (`delivery_asks`) and shown on the
  // album's desk, so what was asked for outlives the letter.
  db.exec(`CREATE TABLE IF NOT EXISTS delivery_asks (id INTEGER PRIMARY KEY, delivery_id INTEGER NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, company TEXT, use_key TEXT, use_name TEXT, each_cents INTEGER, n INTEGER NOT NULL DEFAULT 0, slugs TEXT, note TEXT, at TEXT NOT NULL DEFAULT (datetime('now')), answered_at TEXT)`);
  for (const [c, t] of [['set_ref', 'TEXT'], ['total_cents', 'INTEGER'], ['who', 'TEXT'], ['paid_at', 'TEXT']]) if (!col('delivery_asks', c)) db.exec(`ALTER TABLE delivery_asks ADD COLUMN ${c} ${t}`); // (#410) a choice paid at once
  try { db.exec('CREATE INDEX IF NOT EXISTS delivery_asks_d ON delivery_asks (delivery_id)'); } catch (e) { console.error('[deliveries] index', e.message); }
  const usd = c => '$' + (c % 100 ? (c / 100).toFixed(2) : (c / 100).toLocaleString('en-US'));
  const WORKING = ['editorial', 'commercial', 'campaign'];
  const feesOf = makerId => { let rows = []; try { rows = db.prepare(`SELECT key, name, description, term_months, price_cents FROM uses WHERE maker_id=? AND kind='license' AND key IN (${WORKING.map(() => '?').join(',')}) ORDER BY sort LIMIT 12`).all(makerId, ...WORKING); } catch (e) { rows = []; } return rows; };
  const feeWord = u => u.price_cents != null ? `${usd(u.price_cents)} a photograph${u.term_months ? `, ${u.term_months === 12 ? 'a year' : u.term_months + ' months'}` : ''}` : 'terms on request';
  const chosenOf = (req, res, d) => { const h = heartsOf(d, heartWho(req, res)); return worksOf(d).filter(w => h.has(w.id)); };
  app.get(['/a/:share/choice', '/deliver/:token/choice'], (req, res) => {
    const d = albumOf(req); if (!d || !live(d)) return res.sendStatus(404);
    const view = !!req.params.share, can = capsOf(req, d, view), base = view ? `/a/${d.share_token}` : `/deliver/${d.token}`; if (!can.see || !can.ask) return res.sendStatus(403);
    const m = db.prepare('SELECT * FROM makers WHERE id=?').get(d.maker_id), me = can.member, ws = chosenOf(req, res, d), fees = feesOf(d.maker_id); res.set('Cache-Control', 'private, no-store');
    const sent = req.query.sent === '1'; const AS = app.locals.albumSet; const who = heartWho(req, res);
    const page = inner => res.send(withToken(V.layout({ title: `Your choice · ${d.title}`, bare: true, body: `<main class="dv dv-one chc"><a class="dv-back" href="${base}">${I.back || ''}<span>${esc(d.title)}</span></a><section class="grp-dc">${inner}</section></main>` }), carry(d, view)));
    // Back from Stripe, paid: granted only if Stripe says so for this very checkout; the files are shown only to whoever holds its session.
    if (req.query.paid && AS) { const setRef = String(req.query.paid); const ask = db.prepare('SELECT * FROM delivery_asks WHERE delivery_id=? AND set_ref=?').get(d.id, setRef); if (!ask) return res.redirect(303, `${base}/choice`);
      return AS.settle(setRef, req.query.session_id).then(rows => { const mine = rows.length && rows[0].stripe_session && rows[0].stripe_session === String(req.query.session_id || ''); const done = rows.length > 0 && rows.every(r => r.status === 'active');
        if (done && !ask.paid_at) db.prepare("UPDATE delivery_asks SET paid_at=datetime('now'), answered_at=COALESCE(answered_at, datetime('now')) WHERE id=?").run(ask.id);
        page(done ? `<h1>Licensed.</h1><p class="dv-lede">${rows.length === 1 ? 'The photograph is' : `The ${rows.length} photographs are`} licensed to you: ${esc(ask.use_name || '')}. ${usd(rows.reduce((a, r) => a + (r.price_cents || 0), 0))} paid. The agreement and a receipt are on their way to ${esc(ask.email)}.</p>${mine ? `<ul class="chc-got">${rows.map(r => `<li><img src="/img/${esc(r.slug)}/thumb" alt="${esc(tidy(r.title))}" loading="lazy"><span>${esc(r.ref)}</span>${r.download_token ? `<a href="/d/${esc(r.download_token)}" download>Save the file</a>` : ''}</li>`).join('')}</ul>` : ''}<p><a class="buy-btn" href="${base}">Back to the album</a></p>` : `<h1>One moment.</h1><p class="dv-lede">The payment is being confirmed. This takes a few seconds; <a href="${esc(req.originalUrl)}">look again</a>.</p>`); }).catch(() => res.redirect(303, `${base}/choice`)); }
    // Back from Stripe without paying: the checkout is shut there, and its unpaid licenses are taken away. Only for whoever began it.
    if (req.query.left && AS) { const setRef = String(req.query.left); const ask = db.prepare('SELECT * FROM delivery_asks WHERE delivery_id=? AND set_ref=? AND paid_at IS NULL').get(d.id, setRef);
      if (ask && ask.who === who) return AS.drop(setRef).then(gone => { if (gone) db.prepare('DELETE FROM delivery_asks WHERE id=? AND paid_at IS NULL').run(ask.id); res.redirect(303, `${base}/choice?why=left`); }).catch(() => res.redirect(303, `${base}/choice`));
      return res.redirect(303, `${base}/choice`); }
    const quotes = fees.map(u => { const Q = AS && ws.length ? AS.quote(ws, u.key) : { all: false, items: [] }; return { u, pay: !!(AS && AS.on() && Q.all), sum: Q.all ? Q.total : (u.price_cents != null ? u.price_cents * ws.length : null), held: Q.items.filter(x => !x.ok).length }; });
    const why = req.query.why === 'left' ? 'Nothing was charged. Your choice is still here.' : req.query.why === 'pay' ? 'Payment could not be opened for these just now. You can ask instead, and nothing is lost.' : req.query.why === 'held' ? 'Some of these are already licensed to you for this use. Take the heart off those, or ask for something else. Nothing was charged.' : '';
    res.send(withToken(V.layout({ title: `Your choice · ${d.title}`, bare: true, body: `<main class="dv dv-one chc"><a class="dv-back" href="${base}">${I.back || ''}<span>${esc(d.title)}</span></a><section class="grp-dc">${sent ? `<h1>Asked.</h1><p class="dv-lede">${esc(first(m.name))} has your choice, and will write back with the terms. Nothing has been charged.</p><p><a class="buy-btn" href="${base}">Back to the album</a></p>` : !ws.length ? `<h1>Your choice.</h1><p class="dv-lede">Nothing is chosen yet. Mark the photographs you would use with a heart, then come back here to ask for them all at once.</p><p><a class="buy-btn" href="${base}">Back to the album</a></p>` : `<h1>Your choice.</h1><p class="dv-lede">${ws.length === 1 ? 'One photograph' : `${ws.length} photographs`}, marked with your heart. Say how you would use ${ws.length === 1 ? 'it' : 'them'}, and ${esc(first(m.name))} will answer with the terms. Nothing is charged here.</p>
<ul class="chc-l">${ws.slice(0, 120).map(w => `<li><img src="/img/${esc(w.slug)}/thumb" alt="${esc(tidy(w.title))}" loading="lazy"></li>`).join('')}</ul>
${why ? `<p class="chc-why" role="status">${esc(why)}</p>` : ''}<form method="post" class="grp-f grp-askf chc-f"><fieldset class="chc-u"><legend>The use</legend>${quotes.map(({ u, pay, sum }, i) => `<label class="chc-o"><input type="radio" name="use" value="${esc(u.key)}"${i === 0 ? ' checked' : ''} data-chc="${sum == null ? '' : sum}"${pay ? ' data-chc-pay' : ''}><b>${esc(u.name)}</b><span>${esc(u.description)}</span><i>${esc(feeWord(u))}</i></label>`).join('')}<label class="chc-o"><input type="radio" name="use" value="other"${fees.length ? '' : ' checked'} data-chc=""><b>Something else</b><span>Say what, below.</span><i>terms on request</i></label></fieldset>
<p class="chc-sum" data-chc-sum data-n="${ws.length}" role="status">${quotes[0] && quotes[0].sum != null ? `At ${esc(first(m.name))}’s listed fee: ${usd(quotes[0].sum)} for ${ws.length === 1 ? 'the one' : `all ${ws.length}`}.` : 'Terms on request.'}</p>
<input name="name" required maxlength="120" placeholder="Your name" aria-label="Your name" value="${esc(me ? me.name : '')}"><input name="email" type="email" required maxlength="160" placeholder="Your email" aria-label="Your email" value="${esc(me && me.email || '')}"><input name="company" maxlength="160" placeholder="Company, if any" aria-label="Company, if any"><textarea name="note" rows="3" maxlength="800" placeholder="Where they would run, for how long" aria-label="Where they would run, for how long"></textarea>${quotes.some(x => x.pay) ? `<div class="chc-pay" data-chc-paybox${quotes[0].pay ? '' : ' hidden'}><button class="buy-btn chc-payb" name="go" value="pay" data-chc-payb>${quotes[0].pay ? `Pay ${usd(quotes[0].sum)} now` : 'Pay now'}</button><p class="chc-payn">Each photograph is licensed to you at once, under the agreement shown at checkout. Or ask first, below.</p></div>` : ''}<button class="${quotes.some(x => x.pay) ? 'dvd-b chc-askb' : 'buy-btn'}" name="go" value="ask">Ask for ${ws.length === 1 ? 'it' : `all ${ws.length}`}</button></form>
<script>(function(){var s=document.querySelector('[data-chc-sum]');if(!s)return;var n=+s.getAttribute('data-n'),who=${JSON.stringify(first(m.name))};function f(c){return '$'+(c%100?(c/100).toFixed(2):(c/100).toLocaleString('en-US'));}var box=document.querySelector('[data-chc-paybox]'),pb=document.querySelector('[data-chc-payb]');document.addEventListener('change',function(e){var r=e.target;if(!r||r.name!=='use')return;var c=r.getAttribute('data-chc');s.textContent=c?'At '+who+'\u2019s listed fee: '+f(+c)+' for '+(n===1?'the one':'all '+n)+'.':'Terms on request.';if(box){var p=r.hasAttribute('data-chc-pay')&&c;box.hidden=!p;if(p&&pb)pb.textContent='Pay '+f(+c)+' now';}});})();</script>`}</section></main>` }), carry(d, view)));
  });
  app.post(['/a/:share/choice', '/deliver/:token/choice'], (req, res) => {
    const d = albumOf(req); if (!d || !live(d)) return res.sendStatus(404);
    const view = !!req.params.share, can = capsOf(req, d, view); if (!can.see || !can.ask) return res.sendStatus(403);
    const here = req.originalUrl.split('?')[0]; const ws = chosenOf(req, res, d); if (!ws.length) return res.redirect(303, here);
    const x = req.body || {}, name = String(x.name || '').trim().slice(0, 120), email = String(x.email || '').trim().toLowerCase().slice(0, 160);
    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.redirect(303, here);
    const recent = db.prepare("SELECT COUNT(*) n FROM delivery_asks WHERE delivery_id=? AND email=? AND at > datetime('now','-10 minutes')").get(d.id, email).n; if (recent >= 3) return res.redirect(303, here + '?sent=1'); // the same choice is not sent over and over
    const u = feesOf(d.maker_id).find(f => f.key === x.use) || null, company = String(x.company || '').trim().slice(0, 160), note = String(x.note || '').trim().slice(0, 800);
    const useName = u ? u.name : 'Something else', each = u && u.price_cents != null ? u.price_cents : null, list = ws.slice(0, 300);
    // Paid at once: only when every photograph could be bought alone for this use (app.js albumSet). The money path is the house's own.
    if (x.go === 'pay') { const AS = app.locals.albumSet; if (!AS || !u || !AS.on() || !AS.quote(list, u.key).all) return res.redirect(303, here + '?why=pay');
      // Not sold twice: a photograph this address already holds for this use is not charged again.
      { const uid = (q.use.get(d.maker_id, u.key) || {}).id; const had = uid ? db.prepare(`SELECT COUNT(*) n FROM licenses WHERE use_id=? AND lower(licensee_email)=? AND status='active' AND (ends_at IS NULL OR ends_at > ?) AND work_id IN (${list.map(() => '?').join(',')})`).get(uid, email, new Date().toISOString(), ...list.map(w => w.id)).n : 0; if (had) return res.redirect(303, here + '?why=held'); }
      return AS.open({ ws: list, key: u.key, name, email, company, note, label: `From the album ${d.title}`, success: C.base + here, cancel: C.base + here }).then(o => { if (!o) return res.redirect(303, here + '?why=pay');
        db.prepare('INSERT INTO delivery_asks (delivery_id, name, email, company, use_key, use_name, each_cents, n, slugs, note, set_ref, total_cents, who) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)').run(d.id, name, email, company || null, u.key, useName, each, list.length, JSON.stringify(list.map(w => w.slug)), note || null, o.set, o.total, heartWho(req, res));
        res.redirect(303, o.url); }).catch(e => { console.error('[choice] pay', e.message); res.redirect(303, here + '?why=pay'); }); }
    db.prepare('INSERT INTO delivery_asks (delivery_id, name, email, company, use_key, use_name, each_cents, n, slugs, note) VALUES (?,?,?,?,?,?,?,?,?,?)').run(d.id, name, email, company || null, u ? u.key : 'other', useName, each, list.length, JSON.stringify(list.map(w => w.slug)), note || null);
    const m = db.prepare('SELECT * FROM makers WHERE id=?').get(d.maker_id);
    if (m && m.email) mail.send({ to: m.email, replyTo: email, subject: `${name} asks to license ${list.length === 1 ? 'a photograph' : list.length + ' photographs'} from ${d.title}`, text: `${name}${company ? ` of ${company}` : ''} (${email}) has chosen ${list.length === 1 ? 'one photograph' : list.length + ' photographs'} from "${d.title}": ${useName}.${each != null ? `\nAt your listed fee (${usd(each)} each): ${usd(each * list.length)}. Nothing has been charged; the terms are yours to set.` : ''}\n\n${note || '(no note)'}\n\n${list.map(w => `- ${tidy(w.title)}  ${C.base}/account/works/${w.slug}`).join('\n')}\n\nReply to this letter to answer. The choice is kept on the album's desk:\n${C.base}/account/deliveries/${d.id}#asks\n\nWatermark` });
    if (app.locals.notify) app.locals.notify.tell({ maker_id: d.maker_id, kind: 'requested', href: `/account/deliveries/${d.id}#asks`, title: `${first(name)} asks to license ${list.length === 1 ? 'a photograph' : list.length + ' photographs'}`, body: `${useName}${company ? ' · ' + company : ''} · ${d.title}` }).catch(() => {});
    try { ledger.append(db, 'license.asked.private', d.token.slice(0, 6), { use: u ? u.key : 'other', n: list.length }); } catch (e) { /* the register keeps what it can */ }
    res.redirect(303, here + '?sent=1');
  });
  app.post('/account/deliveries/:id/asks/:ask/answered', (req, res) => {
    const { m, d } = mine(req, req.params.id); if (!m) return res.sendStatus(401); if (!d) return res.sendStatus(404);
    db.prepare("UPDATE delivery_asks SET answered_at=COALESCE(answered_at, datetime('now')) WHERE id=? AND delivery_id=?").run(+req.params.ask, d.id); res.redirect(303, `/account/deliveries/${d.id}#asks`);
  });
  const whenNY = at => { const x = tsOf({ taken_at: at }); return x == null ? '' : dayWord(x, true); };
  // What waits in the maker's Requests: each choice still to answer, one row for the set.
  app.locals.albumAsks = { open: makerId => { try { return db.prepare('SELECT a.id, a.delivery_id, a.name, a.company, a.use_name, a.each_cents, a.n, a.slugs, a.at, d.title FROM delivery_asks a JOIN deliveries d ON d.id=a.delivery_id WHERE d.maker_id=? AND a.answered_at IS NULL AND a.set_ref IS NULL ORDER BY a.id DESC LIMIT 50').all(makerId).map(r => { let s = []; try { s = JSON.parse(r.slugs || '[]'); } catch (e) { s = []; } return { ...r, slug: s[0] || null, when: whenNY(r.at), href: `/account/deliveries/${r.delivery_id}#asks` }; }); } catch (e) { console.error('[asks]', e.message); return []; } } };
  // A checkout paid without the buyer coming back to the album (the webhook granted it): the choice is marked paid when its desk is next read.
  const paidSince = d => { for (const r of db.prepare('SELECT id, set_ref FROM delivery_asks WHERE delivery_id=? AND set_ref IS NOT NULL AND paid_at IS NULL LIMIT 20').all(d.id)) { const c = db.prepare("SELECT COUNT(*) n, SUM(CASE WHEN status='active' THEN 1 ELSE 0 END) a FROM licenses WHERE set_ref=?").get(r.set_ref); if (c && c.n > 0 && Number(c.a) === Number(c.n)) db.prepare("UPDATE delivery_asks SET paid_at=datetime('now'), answered_at=COALESCE(answered_at, datetime('now')) WHERE id=?").run(r.id); } };
  const asksDesk = d => { paidSince(d); const rows = db.prepare('SELECT id, name, email, company, use_name, each_cents, n, slugs, note, at, answered_at, set_ref, total_cents, paid_at FROM delivery_asks WHERE delivery_id=? AND (set_ref IS NULL OR paid_at IS NOT NULL) ORDER BY id DESC LIMIT 40').all(d.id); if (!rows.length) return ''; // a checkout begun and not paid is not shown: nothing to answer
    return `<h2 class="dvd-h2" id="asks">Asked for <span>${rows.filter(r => !r.answered_at).length} to answer</span></h2><ul class="dvd-asks">${rows.map(r => { let sl = []; try { sl = JSON.parse(r.slugs || '[]'); } catch (e) { sl = []; }
      return `<li${r.answered_at ? ' class="dvd-ask-done"' : ''}><p><b>${esc(r.name)}</b>${r.company ? ` of ${esc(r.company)}` : ''} · ${r.n === 1 ? 'one photograph' : `${r.n} photographs`} · ${esc(r.use_name || '')}${r.paid_at ? ` · <b class="dvd-ask-paid">Paid ${usd(r.total_cents || 0)}</b>` : r.each_cents != null ? ` · ${usd(r.each_cents * r.n)} at your listed fee` : ''} · ${esc(whenNY(r.at))}</p>${r.answered_at ? `<p class="dvd-ask-a"><span class="note">${r.paid_at ? 'Paid and licensed' : 'Answered'} ${esc(whenNY(r.paid_at || r.answered_at))}</span> <a class="link" href="mailto:${esc(r.email)}?subject=${encodeURIComponent(d.title)}">Write to ${esc(first(r.name))}</a></p>` : `${r.note ? `<blockquote>${esc(r.note)}</blockquote>` : ''}<p class="dvd-ask-w">${sl.slice(0, 24).map(s => `<a href="/account/works/${esc(s)}"><img src="/img/${esc(s)}/thumb" alt="" loading="lazy" width="72" height="72"></a>`).join('')}${sl.length > 24 ? `<span>and ${sl.length - 24} more</span>` : ''}</p><p class="dvd-ask-a"><a class="buy-btn dvd-ask-go" href="mailto:${esc(r.email)}?subject=${encodeURIComponent(d.title)}">Write to ${esc(first(r.name))}</a><form method="post" action="/account/deliveries/${d.id}/asks/${r.id}/answered"><button class="dvd-ask-ok">Mark answered</button></form></p>`}</li>`; }).join('')}</ul>`; };
  app.get(['/deliver/:token/card.jpg', '/a/:share/card.jpg'], async (req, res) => {
    const d = req.params.share ? byShare.get(String(req.params.share)) : byToken.get(String(req.params.token)); if (!d || !live(d)) return res.sendStatus(404);
    res.set('Cache-Control', 'private, no-store'); // (#198) an album's pictures are its people's: never kept on the way
    if (req.params.share && isPrivate(d) && !capsOf(req, d, true).see) return res.sendStatus(404); // behind a private door the passed-on link shows no picture
    const { ws, key } = cardOf(d, worksOf(d));
    const out = path.join(cache, `album-${d.token.slice(0, 16)}-${d.id}-card-${key}.jpg`);
    try {
      if (!fs.existsSync(out)) {
        const sharp = require('sharp'); const W = 1200, H = 630, n = Math.max(1, ws.length), cw = Math.floor(W / n);
        const tiles = []; for (let i = 0; i < ws.length; i++) { const f = await images.derivativeOf(() => originalPath(ws[i]), cache, ws[i].slug, 'screen', 'jpg'); tiles.push({ input: await sharp(f).resize(cw - (i < n - 1 ? 4 : 0), H, { fit: 'cover', position: 'attention' }).toBuffer(), left: i * cw, top: 0 }); }
        await sharp({ create: { width: W, height: H, channels: 3, background: '#0b0a09' } }).composite(tiles).jpeg({ quality: 86 }).toFile(out);
      }
      res.type('image/jpeg').sendFile(out);
    } catch (e) { console.error('[album card]', e.message); res.sendStatus(404); }
  });
  app.post(['/deliver/:token/note', '/a/:share/note'], (req, res) => {
    const d = req.params.share ? byShare.get(String(req.params.share)) : byToken.get(String(req.params.token)); if (!d || !live(d)) return res.sendStatus(404);
    const can = capsOf(req, d, !!req.params.share);
    const back = req.params.share ? `/a/${d.share_token}#book` : `/deliver/${d.token}#book`;
    if (!can.see || !can.speak) return res.redirect(303, back.replace('#', '?book=closed#'));
    const mm = can.member;
    const name = (mm ? mm.name : can.host ? (makerOf(req) || {}).name || 'The Studio' : String(req.body.name || '')).trim().slice(0, 60), body = String(req.body.body || '').trim().slice(0, 400);
    const ww = req.body.work ? worksOf(d).find(x => x.slug === String(req.body.work)) : null;
    if (!name || body.length < 2 || /https?:\/\/|www\./i.test(body)) return res.redirect(303, back.replace('#', '?book=no#'));
    const recent = db.prepare("SELECT COUNT(*) n FROM delivery_notes WHERE delivery_id=? AND ip=? AND at > datetime('now','-10 minutes')").get(d.id, req.ip).n;
    if (recent >= 4) return res.redirect(303, back.replace('#', '?book=wait#'));
    db.prepare('INSERT INTO delivery_notes (delivery_id, name, body, ip, work_id, member_id) VALUES (?,?,?,?,?,?)').run(d.id, name, body, req.ip, ww ? ww.id : null, mm ? mm.id : null);
    if (app.locals.notify) app.locals.notify.tell({ maker_id: d.maker_id, kind: 'note', href: `/deliver/${d.token}#book`, title: `${name} signed ${d.title}`, body: body.slice(0, 140) }).catch(() => {});
    res.redirect(303, back.replace('#', '?book=ok#'));
  });
  app.post(['/deliver/:token/note/:id/remove', '/a/:share/note/:id/remove'], (req, res) => {
    const d = albumOf(req); if (!d) return res.sendStatus(404);
    const l = db.prepare('SELECT * FROM delivery_notes WHERE id=? AND delivery_id=?').get(+req.params.id, d.id); if (!l) return res.sendStatus(404);
    const can = capsOf(req, d, !!req.params.share);
    if (!(isHost(req, d) || (can.member && l.member_id === can.member.id))) return res.sendStatus(403);
    db.prepare("UPDATE delivery_notes SET removed_at=datetime('now') WHERE id=? AND delivery_id=?").run(l.id, d.id); res.redirect(303, req.params.share ? `/a/${d.share_token}#book` : `/deliver/${d.token}#book`);
  });
  // Instax from the album: the exact pixels the printer lays down, for each photograph the album holds.
  app.get('/deliver/:token/:slug/instax', async (req, res) => {
    const d = byToken.get(String(req.params.token)); if (!d || !live(d)) return res.sendStatus(404);
    const w = worksOf(d).find(x => x.slug === String(req.params.slug)); if (!w) return res.sendStatus(404);
    try {
      const K = require('./keep'); const out = await K.instaxFile(await originalPath(w), { film: String(req.query.film || 'mini'), mode: req.query.mode === 'fit' ? 'fit' : 'fill', look: String(req.query.look || 'film') });
      const m = db.prepare('SELECT * FROM makers WHERE id=?').get(d.maker_id); const name = `${tidy(w.title)}, ${m.name} (${out.film.name}).jpg`.replace(/[\/:*?"<>|]/g, '');
      res.set({ 'Content-Type': 'image/jpeg', 'Content-Disposition': `attachment; filename="${name.replace(/[^\x20-\x7e]/g, '')}"; filename*=UTF-8''${encodeURIComponent(name)}`, 'Cache-Control': 'private, no-store' }).send(out.buf);
    } catch (e) { console.error('[album instax]', e.message); res.fault(e); }
  });
  function albumPage(d, req, res, view) {
    const m = db.prepare('SELECT * FROM makers WHERE id=?').get(d.maker_id);
    res.set('Cache-Control', 'private, no-store');
    if (!live(d)) return res.status(410).send(V.layout({ title: `${d.title} · Watermark`, bare: true, body: `<main class="dv"><section class="dv-wall"><p class="k">From ${esc(m.name)}</p><h1>${esc(d.title)}</h1><p class="dv-lede">This album has closed. Write to ${esc(m.name)} for another.</p></section></main>` }));
    const can = capsOf(req, d, view);
    if (!can.see) return doorPage(d, m, req, res);
    if (can.member) { admit(req, res, can.member.token); db.prepare("UPDATE delivery_members SET visits=visits+1, seen_at=datetime('now') WHERE id=?").run(can.member.id); }
    db.prepare('UPDATE deliveries SET opens=opens+1 WHERE id=?').run(d.id);
    const all = worksOf(d); const me = buyerOf(req);
    const SI = app.locals.sitters; const ids = all.map(w => w.id); const withs = SI ? SI.inWorks(ids) : {}; const mine = SI ? SI.mineIn(me, ids) : new Set();
    const onlyMine = req.query.mine === '1' && mine.size;
    // (#407) The people credited in this album, each with a count; ?who= narrows the album to one of them. Only people
    // who linked themselves and keep their credit on are here (sitters.js); nobody is named by the house or by a face.
    const ppl = new Map(); for (const r of (SI && SI.whoIn ? SI.whoIn(ids) : [])) { const p = ppl.get(r.sitter_id) || { key: r.sitter_id.toString(36), name: r.name || 'a guest', works: new Set() }; p.works.add(r.work_id); ppl.set(r.sitter_id, p); }
    const people = [...ppl.values()].sort((a, b) => b.works.size - a.works.size || a.name.localeCompare(b.name)).slice(0, 60);
    const whoNow = !onlyMine && req.query.who ? people.find(p => p.key === String(req.query.who)) : null;
    const ws = onlyMine ? all.filter(w => mine.has(w.id)) : whoNow ? all.filter(w => whoNow.works.has(w.id)) : all;
    const who = heartWho(req, res), hearts = heartsOf(d, who), mk0 = makerOf(req), isMaker = !!(mk0 && mk0.id === d.maker_id) || isStudio(req), counts = isMaker ? heartCounts(d) : {};
    const narrowed = onlyMine || !!whoNow; const chapters = narrowed ? null : chaptersOf(d, ws);
    const scenes = narrowed ? null : chapters || scenesOf(ws); if (scenes && !chapters) { const nm = sceneNames(d); scenes.forEach(c => { const t = nm[c.list[0].slug]; if (t) c.name = t; }); }
    const cover = coverIn(d, ws);
    // On the grid a photograph carries the heart and nothing else (docs/DESIGN.md: one control on a grid); a tap opens
    // the photograph's own view (album.js), which reads its acts from the figcaption: Download · Share (Post, Story,
    // Message) · Print · More (Keep it, Full size, That's me, That's a friend, Wander from here).
    const fig = w => { const l = licOf(w.ref); const nm = esc(tidy(w.title)); return `<figure class="dv-w" id="p-${esc(w.slug)}" data-dv-slug="${esc(w.slug)}"${hearts.has(w.id) ? ' data-hearted' : ''}><a href="${wander}&at=${esc(w.slug)}" class="dv-im" data-dvo><img src="/img/${esc(w.slug)}/screen" srcset="/img/${esc(w.slug)}/thumb 600w, /img/${esc(w.slug)}/screen 1600w" sizes="(max-width:640px) 100vw, (max-width:1180px) 33vw, 300px" alt="${nm}" loading="lazy" decoding="async"${w.width && w.height ? ` width="${w.width}" height="${w.height}"` : ''}></a><button type="button" class="dvh-b" data-dvh="${esc(w.slug)}" aria-pressed="${hearts.has(w.id)}" aria-label="Favorite" title="Favorite">${HEART}</button>${isMaker && counts[w.id] ? `<span class="dvh-n" title="Favorited by ${counts[w.id]}">♥ ${counts[w.id]}</span>` : ''}<figcaption><b>${nm}</b>${w.place ? `<i>${esc(w.place)}</i>` : ''}${withs[w.id] ? `<span class="dv-with">With ${withs[w.id].map(esc).join(', ')}</span>` : ''}
<span class="dvx">${!can.download ? '' : `<a class="dvx-b" href="${base}/${esc(w.slug)}/file" download>${I.in || ''}<span>Download</span></a>`}${can.social || can.pass ? `<button type="button" class="dvx-b" data-dvx="share">${I.share || ''}<span>Share</span></button>` : ''}${!view && !can.proofs && l && l.download_token ? `<a class="dvx-b dv-print" href="/yours/p/${esc(l.ref)}?k=${esc(l.download_token)}#print">${I.print || ''}<span>Print</span></a>` : ''}<button type="button" class="dvx-b" data-dvx="more">${I.more || ''}<span>More</span></button></span>
<span class="dvx-sh" data-dvx-p="share" hidden>${can.social ? `<button type="button" class="dvx-o" data-dv-story="${base}/${esc(w.slug)}/post.jpg" data-dv-story-name="${nm}" data-dv-story-kind="post"><b>Post</b><i>For a feed, 4:5, credited</i></button><button type="button" class="dvx-o" data-dv-story="${base}/${esc(w.slug)}/story.jpg" data-dv-story-name="${nm}" data-dv-story-kind="story"><b>Story</b><i>Full height, 9:16, credited</i></button>${tagLine(makerOfWork(w, m).instagram)}` : ''}${can.pass ? `<button type="button" class="dvx-o" data-send data-send-title="${esc(d.title)}" data-send-text="${esc(`${d.title}, photographs by ${m.name}`)}" data-send-url="${esc(`${C.base}/a/${sh}`)}"><b>Message</b><i>The album's link: they see it, the files stay with you</i></button>` : ''}</span>
<span class="dvx-mo dv-me" data-dvx-p="more" hidden>${can.keep ? `<button type="button" class="dv-keep" data-dv-keep="${esc(w.slug)}">Keep it</button>` : ''}${can.full ? `<a class="dv-full" href="${base}/${esc(w.slug)}/file?full=1" download title="The full file, for printing">Full size</a>` : ''}${can.speak ? `<a class="link" href="#book" data-dv-say="${esc(w.slug)}" data-dv-say-t="${nm}">Talk about it</a>` : ''}${can.ask ? `<a class="link" href="${base}/${esc(w.slug)}/ask">Ask to license it</a>` : ''}${mine.has(w.id) ? '<em>You are in it</em>' : `<button type="button" class="link" data-dv-me="${esc(w.slug)}">That&rsquo;s me</button>`}<button type="button" class="link" data-dv-friend="${esc(w.slug)}">That&rsquo;s a friend</button><a class="link" href="${wander}&at=${esc(w.slug)}">Wander from here</a><a class="link" href="/easel/${esc(w.slug)}?back=${encodeURIComponent(base)}&amp;token=${encodeURIComponent(view ? sh : d.token)}" title="The picture large on the easel, with values, notan, squint, a grid and a timer: to draw or paint from">Study it</a></span></figcaption></figure>`; };
    const sh = shareOf(d); const base = view ? `/a/${esc(sh)}` : `/deliver/${esc(d.token)}`; const wander = view ? `/wander?in=album:${esc(sh)}` : `/wander?in=delivery:${esc(d.token)}`, logo = `<a class="dv-logo" href="/" aria-label="Watermark"><img src="/static/watermark-logo.svg" alt="Watermark" width="150" height="40"></a>`;
    const tq = carry(d, view); // (#198) each picture carries the address it was opened by
    res.send(withToken(V.layout({ title: `${d.title} · ${m.name}`, bare: true, desc: `${ws.length === 1 ? 'A photograph' : ws.length + ' photographs'} by ${m.name}. ${view ? 'Shared from' : 'Delivered with'} Watermark.`, path: `/a/${sh}`, image: `/a/${sh}/card.jpg?v=${cardOf(d, all).key}`, body: `<main class="dv"${scenes ? ' data-dv-scenes' : ''} data-dv-q="${esc(tq)}">${cover ? `<section class="dvc"><img class="dvc-im" src="/img/${esc(cover.slug)}/large" srcset="/img/${esc(cover.slug)}/large 2400w, /img/${esc(cover.slug)}/wall 3840w" sizes="100vw" alt="" fetchpriority="high"><div class="dvc-t">${logo}<p class="k">From ${esc(m.name)}${view ? '' : ` · for ${esc(d.client_name)}`}<span class="dvc-beta">Album · beta</span></p><h1>${esc(d.title)}</h1>${(e => e.day || e.where ? `<p class="dvc-ev">${[e.day, e.where].filter(Boolean).map(esc).join(' · ')}</p>` : '')(eventOf(d, all))}<p class="dvc-line">${ws.length === 1 ? 'A photograph' : `${ws.length} photographs`}${scenes ? ` in ${scenes.length} ${chapters ? 'chapters, the newest first' : 'scenes'}` : ''}</p><p class="dvc-acts"><a class="dvc-go" href="#album">View the album</a><button type="button" class="dvc-play" data-dvp-open>${I.play || ''}<span>Play it</span></button></p></div></section>` : ''}<section class="dv-wall" id="album">
<header class="dv-h">${logo}<p class="k">From ${esc(m.name)}${view ? '' : ` · for ${esc(d.client_name)}`}</p><h1>${esc(d.title)}</h1>${eventHtml(d, all)}${byHtml(d)}
<p class="dv-gift">${ws.length === 1 ? 'A photograph' : `${ws.length} photographs`}${scenes ? ` in ${scenes.length} ${chapters ? 'chapters, the newest first' : 'scenes'}` : ''} by ${esc(m.name)}${can.over ? `. The time to download these has ended; they are still here to look at, and you can ask to license any of them. ${esc(first(m.name))} will answer.` : can.proofs ? `, for you to look through. Mark the ones you would use with a heart, and ask to license any of them; ${esc(first(m.name))} will answer.` : `, ${view ? 'shared with you' : `made for you and yours to keep, for personal use${keepEnd(d) ? ` until ${esc(date(keepEnd(d)))}` : ''}`}. Each carries ${esc(first(m.name))}’s name inside it, the way a print carries a signature.${view ? '' : ` A company’s or a campaign’s use is asked for from the photograph’s page.`}`}${!view && d.expires_at ? ` The link closes ${esc(date(d.expires_at))}.` : ''}</p>
${d.note ? `<blockquote class="dv-note"><p>${esc(d.note)}</p><footer>— ${esc(first(m.name))}</footer></blockquote>` : ''}
${mine.size ? `<p class="dv-you">You are in ${mine.size} of these. ${onlyMine ? `<a href="${base}">Show them all</a>` : `<a href="${base}?mine=1">Show only yours</a>`}</p>` : ''}
${people.length ? `<nav class="dv-ppl" aria-label="People in these photographs"><span class="dv-ppl-k">People</span>${people.map(p => `<a href="${base}?who=${p.key}"${whoNow === p ? ' aria-current="true"' : ''}>${esc(p.name)} <b>${p.works.size}</b></a>`).join('')}${whoNow ? `<a class="dv-ppl-all" href="${base}">Show them all</a>` : ''}</nav>` : ''}</header>
<nav class="dvt" aria-label="The album"><button type="button" class="dvt-b dvh-f" data-dvh-filter aria-pressed="false">${HEART}<span>Favorites <b data-dvh-count>${hearts.size}</b></span></button><button type="button" class="dvt-b" data-dvp-open>${I.play || ''}<span>Play</span></button><a class="dvt-b dv-wander" href="${wander}" title="Wander through them, one at a time, edge to edge">${V.WAVE_MARK || ''}<span>Wander</span></a>${can.ask ? `<a class="dvt-b dvt-chc" href="${base}/choice" title="Ask to license the photographs you marked with a heart">${I.check || I.mail || ''}<span>Ask</span></a>` : ''}${can.download ? `<button type="button" class="dvt-b" data-dvt="dl">${I.in || ''}<span>Download</span></button>` : ''}${can.add ? `<a class="dvt-b" href="${base}/add">${I.plus || ''}<span>Add yours</span></a>` : can.invite && isPrivate(d) ? `<a class="dvt-b" href="#people">${I.plus || ''}<span>Invite</span></a>` : ''}${can.pass ? `<button type="button" class="dvt-b" data-send data-send-title="${esc(d.title)}" data-send-text="${esc(`${ws.length === 1 ? 'A photograph' : ws.length + ' photographs'} by ${m.name}`)}" data-send-url="${esc(`${C.base}/a/${sh}`)}" title="${isPrivate(d) ? (d.door === 'join' ? 'Share the link: whoever opens it gives their name to come in' : 'Share the link: whoever opens it can ask to come in') : 'Share with the group: they see every picture and sign the book; the downloads stay with you'}">${I.share || ''}<span>Share</span></button>` : ''}</nav>
<p class="dv-wl">${(x => `Press a photograph and it opens in Wander, one at a time; ${x.length > 1 ? x.slice(0, -1).join(', ') + ' and ' + x[x.length - 1] + ' go' : x[0] + ' goes'} with it.`)(['the heart', can.download && 'Download', !view && 'Print'].filter(Boolean))}</p>
${!can.download ? '' : `<div class="dvt-sheet" data-dvt-p="dl" hidden><a href="${base}/all.zip"><b>Download all ${ws.length === 1 ? '' : `(${ws.length})`}</b><i>2,400 pixels, a few megabytes each: right for a phone and for sharing</i></a><a data-dvh-dl href="${base}/all.zip?fav=1"${hearts.size ? '' : ' hidden'}><b>Download your favorites</b><i>Only the ones with a heart</i></a>${can.full ? `<a href="${base}/all.zip?full=1"><b>The full files</b><i>${esc(fullSize(ws))}, for printing</i></a>` : ''}</div>`}
${isMaker ? `<p class="dvh-mk">Only you see this: ${Object.values(counts).reduce((a, b) => a + b, 0)} favorites given across the album; each photograph shows its count.</p>` : ''}
${scenes ? `<nav class="dvs-nav" aria-label="${chapters ? 'Chapters' : 'Scenes'}">${scenes.map(c => `<a href="#${c.id}">${esc(c.name)}${c.when ? ` <small>${esc(c.when)}</small>` : ''}</a>`).join('')}</nav>${scenes.map(c => `<section class="dvs" id="${c.id}"><h2>${esc(c.name)}${c.when ? ` <small>${esc(c.when)}</small>` : ''}<span>${c.list.length}</span></h2><div class="dv-grid">${c.list.map(fig).join('')}</div></section>`).join('')}` : `<div class="dv-grid">${ws.map(fig).join('')}</div>`}<p class="dvh-none" data-dvh-none hidden>No favorites yet. Tap the heart on any photograph.</p>
${G ? G.section(d, can, view, hearts) : ''}
<form class="dv-tag" data-dv-tag data-base="${base}" hidden><p class="dv-tag-t" data-dv-tag-t></p>${me && me.email ? `<p class="dv-tag-me" data-dv-asme>As ${esc(me.email)}.</p>` : ''}<label data-dv-who><span>Your name</span><input name="name" maxlength="120" autocomplete="name"></label><label data-dv-who><span>Your email</span><input name="email" type="email" maxlength="160" autocomplete="email" inputmode="email"></label><label data-dv-fr><span>Their name</span><input name="friend_name" maxlength="120"></label><label data-dv-fr><span>Their email</span><input name="friend_email" type="email" maxlength="160" inputmode="email"></label><p class="dv-tag-row"><button class="buy-btn">Send</button><button type="button" class="link" data-dv-tag-x>Not now</button></p><p class="note">Adults only. A photograph is linked to a person only by their own yes; the house never recognizes faces.</p></form>
${isPrivate(d) ? peopleBlock(d, m, req, can, base) : ''}${bookOf(d, req, view, can, base, all)}${ws.length && !isProofs(d) && !lapsed(d) ? `<section class="ty dv-ty" id="thanks"><div class="ty-card"><p class="k">A thank-you card</p>
${req.query.thanks === 'given' ? `<p class="ty-done">Sent. ${esc(first(m.name))} will see it.</p>` : req.query.thanks ? '<p class="ty-done">Not just now; the till is closed.</p>' : ''}
<form method="post" action="/w/${esc(ws[0].slug)}/thanks" class="ty-f"><input type="hidden" name="via" value="${esc(view ? sh : d.token)}"><p class="ty-say">${view ? 'If these moved you' : 'These are a gift. If you would like'} to thank ${esc(first(m.name))}, a card goes straight to ${esc(first(m.name))}; the house keeps nothing of it.</p>
<div class="ty-amts">${[99, 499, 999].map((c, i) => `<label><input type="radio" name="amount" value="${c}" ${i === 1 ? 'checked' : ''}><span>${c < 100 ? `${c}¢` : `$${(c / 100).toFixed(2)}`}</span></label>`).join('')}<label class="ty-own"><input type="radio" name="amount" value="own"><span>$<input name="own" inputmode="decimal" placeholder="your own" aria-label="Your own amount"></span></label></div>
<input name="word" class="ty-word" placeholder="A word, if you like" maxlength="280" autocomplete="off"><button class="buy-btn">Send the card</button></form></div></section>` : ''}
${!can.keep ? '' : `<form method="post" class="dv-ks" data-dv-ks hidden><input type="hidden" name="slug"><p class="dv-ks-t"><b>Keep <span data-dv-ks-title></span>.</b> It hangs in a gallery of your own, yours for good, with its papers; and from there you can have it printed, framed and sent, or save it to your phone.</p>${me ? `<p class="dv-ks-me">As ${esc(me.email)}.</p>` : `<label><span>Your name</span><input name="name" maxlength="120" autocomplete="name"></label><label><span>Email</span><input name="email" type="email" required maxlength="160" autocomplete="email" inputmode="email"></label>`}<p class="dv-ks-row"><button class="buy-btn">Keep it</button><button type="button" class="link" data-dv-ks-x>Not now</button></p></form>`}
<script>(function(){var f=document.querySelector('[data-dv-tag]');if(!f)return;var signed=!!f.querySelector('[data-dv-asme]'),slug='',fr=false;
var cards={};function card(u){if(!cards[u])cards[u]=fetch(u,{credentials:'same-origin'}).then(function(r){return r.ok?r.blob():null;}).then(function(b){if(b)cards[u+'B']=b;else delete cards[u];return b;}).catch(function(){delete cards[u];return null;});return cards[u];}
function save(b,nm){var a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=nm;document.body.appendChild(a);a.click();a.remove();}
function pick(el){var r=document.createRange();r.selectNodeContents(el.previousElementSibling||el);var sl=getSelection();sl.removeAllRanges();sl.addRange(r);}function show(sel,on){[].forEach.call(f.querySelectorAll(sel),function(x){x.hidden=!on;var i=x.querySelector('input');if(i)i.required=on;});}
document.addEventListener('click',function(e){var me=e.target.closest('[data-dv-me]'),fd=e.target.closest('[data-dv-friend]'),st=e.target.closest('[data-dv-story]');
var sx=e.target.closest('[data-dvx=share]');if(sx){var cp=sx.closest('figcaption');if(cp)[].forEach.call(cp.querySelectorAll('[data-dv-story]'),function(x){card(x.getAttribute('data-dv-story'));});}
var cy=e.target.closest('[data-dv-copy]');if(cy){e.preventDefault();var v=cy.getAttribute('data-dv-copy'),said=function(){cy.textContent='Copied';setTimeout(function(){cy.textContent='Copy';},2400);};if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(v).then(said,function(){pick(cy);});else pick(cy);return;}
if(st){e.preventDefault();var u=st.getAttribute('data-dv-story'),n=st.getAttribute('data-dv-story-name')||'photograph',kd=st.getAttribute('data-dv-story-kind')||'story',nm=(n.replace(/[^a-z0-9 ]/gi,'').trim()||'photograph')+' ('+kd+').jpg';
var give=function(b){if(!b)return;var file=new File([b],nm,{type:'image/jpeg'});if(navigator.canShare&&navigator.canShare({files:[file]}))return navigator.share({files:[file]}).catch(function(er){if(er&&er.name==='NotAllowedError')save(b,nm);});save(b,nm);};
if(cards[u+'B'])give(cards[u+'B']);else card(u).then(give);return;}
if(e.target.closest('[data-dv-tag-x]')){f.hidden=true;return;}
if(!me&&!fd)return;slug=(me||fd).getAttribute(me?'data-dv-me':'data-dv-friend');fr=!!fd;
if(me&&signed){post();return;}
show('[data-dv-who]',!signed&&!fr);show('[data-dv-fr]',fr);f.querySelector('[data-dv-tag-t]').textContent=fr?'Who is it? They are asked by letter, and nothing is linked until they say yes.':'You, in this photograph. A letter asks you to confirm; then it is in your Pictures of you.';f.hidden=false;(me||fd).closest('figure').after(f);var i=f.querySelector('input:not([hidden])');setTimeout(function(){var x=f.querySelector('label:not([hidden]) input');if(x)x.focus();},50);});
function post(){var body=new URLSearchParams(new FormData(f));if(fr)body.set('friend','1');fetch(f.getAttribute('data-base')+'/'+slug+'/me',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded',accept:'application/json'},body:body.toString(),credentials:'same-origin'}).then(function(r){return r.json();}).then(function(j){f.hidden=true;var t=document.createElement('p');t.className='dv-done';t.textContent=j.linked?'It is in your Pictures of you.':j.ok?(fr?'Asked. They will get a letter.':'Check your email to confirm.'):'That did not go through. An email, please.';var fig=document.querySelector('[data-dv-me="'+slug+'"],[data-dv-friend="'+slug+'"]');if(fig)fig.closest('figcaption').appendChild(t);if(j.linked&&!fr)setTimeout(function(){location.reload();},900);});}
f.addEventListener('submit',function(e){e.preventDefault();post();});})();</script>
<footer class="dv-foot">${view ? `<div class="dv-cta"><p><b>${esc(first(m.name))} sent these with Watermark.</b> Anyone can send their work this way: one link, every picture credited inside the file to the person who made it, and kept by the people it was made for.</p><p><a class="dv-cta-a" href="/join">Start your own album</a> <a href="/m/${esc(V.makerSlug ? V.makerSlug(m) : m.handle)}">More by ${esc(m.name)}</a></p></div>` : ''}<p>Each file carries ${esc(m.name)}’s name, the copyright and its license number inside it, and the house keeps the record of every download. Anyone can check a file at <a href="/verify">${esc(require('./address').host())}/verify</a>. ${esc(m.name)}’s terms with you stand as agreed between you; the house does not change them.</p><p class="dv-yours"><a href="/yours/albums">Your albums</a>: every album you have been sent, and what you kept.${proven(req) ? '' : ' <a href="/signin?next=%2Fyours%2Falbums">Sign in with your email</a> and this one is kept with them, on any device.'}</p><p class="dv-wm">${logo}<span>Sent with Watermark · Where great work is kept.</span></p></footer></section>
${!can.keep ? '' : `<script>(function(){var f=document.querySelector('[data-dv-ks]');if(!f)return;document.addEventListener('click',function(e){var b=e.target.closest('[data-dv-keep]');if(b){f.slug.value=b.getAttribute('data-dv-keep');f.action='${base}/'+b.getAttribute('data-dv-keep')+'/keep';f.querySelector('[data-dv-ks-title]').textContent=b.closest('figure').querySelector('b').textContent;f.hidden=false;f.scrollIntoView({behavior:'smooth',block:'center'});var i=f.querySelector('input[name=email]');if(i)setTimeout(function(){i.focus()},400);}if(e.target.closest('[data-dv-ks-x]'))f.hidden=true;});})();</script>`}<div class="dvp" data-dvp hidden data-api="${base}"><img class="dvp-a" alt=""><img class="dvp-b" alt=""><p class="dvp-cap" data-dvp-cap></p><div class="dvp-deck"><button type="button" data-dvp-prev aria-label="Back">${I.back || '‹'}</button><button type="button" data-dvp-pause aria-label="Pause">${I.pause || 'II'}</button><button type="button" data-dvp-next aria-label="Next">${I.next || '›'}</button><button type="button" data-dvp-music aria-pressed="false">Quiet music</button><button type="button" data-dvp-x aria-label="Close">${I.close || '×'}</button></div></div>
${can.look ? `<p class="grp-lo">${esc(first(m.name))} has asked that these stay here: look as long as you like.</p><script>(function(){var d=document.documentElement;function veil(){d.classList.add('dv-veiled');clearTimeout(veil.t);veil.t=setTimeout(function(){d.classList.remove('dv-veiled')},2600);}document.addEventListener('contextmenu',function(e){if(e.target.closest('.dv img,.dvo img'))e.preventDefault();});document.addEventListener('dragstart',function(e){if(e.target.closest('.dv img,.dvo img'))e.preventDefault();});document.addEventListener('copy',function(e){e.preventDefault();veil();});window.addEventListener('blur',veil);document.addEventListener('visibilitychange',function(){if(document.hidden)veil();});document.addEventListener('keydown',function(e){if(e.key==='PrintScreen'||(e.metaKey&&e.shiftKey&&/^[345]$/.test(e.key)))veil();});})();</script>` : ''}<script>window.__DV=${JSON.stringify({ base: view ? '/a/' + sh : '/deliver/' + d.token, list: ws.map(w => ({ s: w.slug, t: tidy(w.title), p: w.place || '' })), only: onlyMine ? 1 : 0, mine: proven(req) ? 1 : 0, by: first(m.name) }).replace(/</g, '\\u003c')};</script><script src="/static/album.js?v=${VER}" defer></script></main>` }), tq));
  }
  // Who is inside, and the invitation (a member may bring someone in when the maker allows it).
  function peopleBlock(d, m, req, can, base) {
    const ppl = db.prepare("SELECT name, invited_by FROM delivery_members WHERE delivery_id=? AND status='in' ORDER BY id").all(d.id);
    const asked = can.host ? db.prepare("SELECT COUNT(*) n FROM delivery_members WHERE delivery_id=? AND status='asked'").get(d.id).n : 0;
    let made = null; if (req.query.invited) made = db.prepare("SELECT * FROM delivery_members WHERE delivery_id=? AND token=? AND status='in'").get(d.id, String(req.query.invited));
    const err = { name: 'A name, please.', email: 'That email will not do.', phone: 'That phone number will not do.' }[req.query.invite] || '';
    return `<section class="grp" id="people"><p class="k">${d.door === 'join' ? 'The group' : 'By invitation'}</p><h2>${ppl.length === 1 ? 'One person inside' : `${ppl.length} people inside`}, with ${esc(first(m.name))}.</h2>
<p class="grp-who">${ppl.map(p => `<span>${esc(first(p.name))}</span>`).join('')}</p>${can.host && asked ? `<p class="grp-ask">${asked} asking to come in. <a href="/account/deliveries/${d.id}#people">Let them in</a></p>` : ''}
${made ? `<div class="grp-made"><p><b>${esc(first(made.name))} is invited.</b>${made.email ? ` A letter has gone to ${esc(made.email)}.` : ''} Their own link:</p><p class="dvd-link"><input readonly value="${esc(inviteLink(made))}" onclick="this.select()" aria-label="Their link"></p><p class="grp-acts"><a class="buy-btn" href="${esc(inviteSms(made, d, m))}">Text it</a> <button type="button" class="link" data-copy="${esc(inviteLink(made))}"><span>Copy link</span></button></p></div>` : ''}
${can.invite ? `<details class="grp-inv"${err ? ' open' : ''}><summary>${I.plus || ''}<span>Invite someone</span></summary>${err ? `<p class="dv-said">${esc(err)}</p>` : ''}<form method="post" action="${base}/invite" class="grp-f"><input name="name" required maxlength="120" placeholder="Their name" autocomplete="off"><input name="email" type="email" maxlength="160" placeholder="Their email (the house writes)" autocomplete="off"><input name="phone" type="tel" inputmode="tel" maxlength="24" placeholder="Or their phone (you text it)" autocomplete="off"><button class="buy-btn">Invite</button></form><p class="note">Each person gets a link of their own. ${d.door === 'invited' ? 'No one else can see these pictures.' : 'Anyone with the album link can also give their name and come in.'}</p></details>` : ''}
<script>document.addEventListener('click',function(e){var b=e.target.closest('.grp [data-copy]');if(!b)return;e.preventDefault();navigator.clipboard&&navigator.clipboard.writeText(b.getAttribute('data-copy')).then(function(){(b.querySelector('span')||b).textContent='Copied'});});</script></section>`;
  }
  // The door of a private gallery, for someone not yet inside: nothing of the pictures, a name to come in (the group)
  // or a word to ask (by invitation).
  function doorPage(d, m, req, res) {
    res.set('Cache-Control', 'private, no-store'); res.set('X-Robots-Tag', 'noindex');
    const join = d.door === 'join', asked = req.query.asked === '1', bad = req.query.door === 'no';
    res.send(V.layout({ title: `${d.title} · ${m.name}`, bare: true, desc: `A private gallery of photographs by ${m.name}.`, body: `<main class="dv grp-door"><section class="grp-dc"><a class="dv-logo" href="/" aria-label="Watermark"><img src="/static/watermark-logo.svg" alt="Watermark" width="150" height="40"></a><p class="k">A private gallery · ${esc(m.name)}</p><h1>${esc(d.title)}</h1>
${asked ? `<p class="dv-lede">Asked. ${esc(first(m.name))} will see it and let you in; a letter will bring your own link.</p>` : join ? `<p class="dv-lede">These photographs are for the people in them and their friends. Give your name to come in; the group will see it.</p>${bad ? '<p class="dv-said">Your name, please.</p>' : ''}<form method="post" action="/a/${esc(d.share_token)}/join" class="grp-f"><input name="name" required maxlength="120" placeholder="Your name" autocomplete="name" autofocus><input name="email" type="email" maxlength="160" placeholder="Your email, to find it again (optional)" autocomplete="email"><button class="buy-btn">Come in</button></form>` : `<p class="dv-lede">This gallery is by invitation. If you were in the room, ask ${esc(first(m.name))} to let you in.</p>${bad ? '<p class="dv-said">Your name and an email, please.</p>' : ''}<form method="post" action="/a/${esc(d.share_token)}/join" class="grp-f"><input name="name" required maxlength="120" placeholder="Your name" autocomplete="name" autofocus><input name="email" type="email" required maxlength="160" placeholder="Your email" autocomplete="email"><button class="buy-btn">Ask to come in</button></form>`}
<p class="note">Nothing in here is shown anywhere else. Every photograph stays ${esc(first(m.name))}'s.</p></section></main>` }));
  }
  // A personal invitation: the link lets its holder in on any device.
  app.get('/in/:token', (req, res) => {
    const mm = db.prepare('SELECT * FROM delivery_members WHERE token=?').get(String(req.params.token)); if (!mm || mm.status === 'out') return res.sendStatus(404);
    const d = db.prepare('SELECT * FROM deliveries WHERE id=?').get(mm.delivery_id); if (!d) return res.sendStatus(404);
    if (mm.status === 'asked') return res.redirect(`/a/${shareOf(d)}?asked=1`);
    admit(req, res, mm.token); res.set('Cache-Control', 'private, no-store');
    res.redirect(`/a/${shareOf(d)}`);
  });
  const joinHits = new Map();
  app.post('/a/:share/join', (req, res) => {
    const d = byShare.get(String(req.params.share)); if (!d || !live(d) || !isPrivate(d)) return res.sendStatus(404);
    const back = `/a/${d.share_token}`; const x = req.body || {};
    const k = req.ip, now = Date.now(); const h = (joinHits.get(k) || []).filter(t => now - t < 600e3); if (h.length >= 8) return res.sendStatus(429); h.push(now); joinHits.set(k, h);
    const name = String(x.name || '').trim().slice(0, 120), email = String(x.email || '').trim().toLowerCase().slice(0, 160);
    if (!name || /https?:\/\/|www\./i.test(name) || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) || (d.door === 'invited' && !email)) return res.redirect(303, back + '?door=no');
    const m = db.prepare('SELECT * FROM makers WHERE id=?').get(d.maker_id); const b = buyerOf(req);
    if (d.door === 'join') {
      const tok = newToken(); db.prepare("INSERT INTO delivery_members (delivery_id, name, email, token, status, invited_by, buyer_id, seen_at) VALUES (?,?,?,?,'in','join',?,datetime('now'))").run(d.id, name, email || null, tok, b && b.id || null);
      admit(req, res, tok);
      if (app.locals.notify) app.locals.notify.tell({ maker_id: d.maker_id, kind: 'note', href: `/account/deliveries/${d.id}#people`, title: `${first(name)} joined ${d.title}`, body: 'Inside the private gallery.' }).catch(() => {});
      return res.redirect(303, back);
    }
    if (!db.prepare("SELECT 1 FROM delivery_members WHERE delivery_id=? AND lower(email)=? AND status IN ('asked','in')").get(d.id, email)) db.prepare("INSERT INTO delivery_members (delivery_id, name, email, token, status, invited_by, buyer_id) VALUES (?,?,?,?,'asked','asked',?)").run(d.id, name, email, newToken(), b && b.id || null);
    if (app.locals.notify) app.locals.notify.tell({ maker_id: d.maker_id, kind: 'note', href: `/account/deliveries/${d.id}#people`, title: `${first(name)} asks to come into ${d.title}`, body: 'Let them in from the album.' }).catch(() => {});
    if (m && m.email) mail.send({ to: m.email, subject: `${name} asks to come into ${d.title}`, text: `${name} (${email}) asks to come into "${d.title}".\n\nLet them in, or not: ${C.base}/account/deliveries/${d.id}#people\n\nWatermark` });
    res.redirect(303, back + '?asked=1');
  });
  app.post(['/a/:share/invite', '/deliver/:token/invite'], (req, res) => {
    const d = albumOf(req); if (!d || !live(d) || !isPrivate(d)) return res.sendStatus(404);
    const view = !!req.params.share, can = capsOf(req, d, view), base = view ? `/a/${d.share_token}` : `/deliver/${d.token}`;
    if (!can.see || !can.invite) return res.sendStatus(403);
    const by = can.host ? 'maker' : can.member ? (can.member.invited_by === 'client' ? 'client' : 'member:' + can.member.id) : 'client';
    const r = invite(d, req.body || {}, by);
    if (r.error) return res.redirect(303, `${base}?invite=${/email/.test(r.error) ? 'email' : /phone/.test(r.error) ? 'phone' : 'name'}#people`);
    res.redirect(303, `${base}?invited=${encodeURIComponent(r.mm.token)}#people`);
  });
  // Ask to license one: the request goes to the maker, who answers as for any request.
  const ASK_USES = [['commercial', 'For a company'], ['editorial', 'In a story'], ['wall', 'On a wall'], ['campaign', 'In a campaign'], ['other', 'Something else']];
  // (2 Dec, #297) The Watermark side of a photograph in an album (Will: "in delivery we should be able to access the
  // Watermark side… right now it goes to another photo"). The plate's toggle opened the public record, and a work not on
  // view is sent on from there to the next public picture. In an album the toggle opens this: the photograph's record
  // as the album sees it (who made it, when and where, its number, its fingerprint, its place on the register, and what
  // this album lets this person do), for whoever may see the album; nothing of the market, and no public page is needed.
  const REG_OF = slug => { try { return db.prepare("SELECT seq, at FROM ledger WHERE type='work.registered' AND subject=? ORDER BY seq LIMIT 1").get(slug) || null; } catch (e) { return null; } };
  const dayOf = v => { const t = v ? new Date(String(v).replace(' ', 'T')) : null; return t && !isNaN(t) ? t.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : ''; };
  app.get(['/a/:share/:slug/record', '/deliver/:token/:slug/record'], (req, res) => {
    const d = albumOf(req); if (!d || !live(d)) return res.sendStatus(404);
    const view = !!req.params.share, can = capsOf(req, d, view); if (!can.see) return res.redirect(view ? `/a/${d.share_token}` : `/deliver/${d.token}`); // the album's own door says who may come in
    const row = worksOf(d).find(x => x.slug === String(req.params.slug)); if (!row) return res.sendStatus(404);
    const w = db.prepare('SELECT id, slug, title, place, taken_at, created_at, camera, lens, width, height, accession, sha256, status, vaulted, maker_id FROM works WHERE id=?').get(row.id);
    const m = db.prepare('SELECT * FROM makers WHERE id=?').get(w.maker_id), sh = shareOf(d), base = view ? `/a/${sh}` : `/deliver/${d.token}`;
    const back = `${view ? `/wander?in=album:${encodeURIComponent(sh)}` : `/wander?in=delivery:${encodeURIComponent(d.token)}`}&at=${encodeURIComponent(w.slug)}`;
    const reg = REG_OF(w.slug);
    const fact = (k, v) => v ? `<div><dt>${k}</dt><dd>${v}</dd></div>` : '';
    const may = [can.download ? 'download it' : '', can.full ? 'take the full-size file' : '', can.keep ? 'keep it in your gallery' : '', can.social ? 'share it with its credit' : '', can.ask ? 'ask to license it' : ''].filter(Boolean);
    res.set('Cache-Control', 'private, no-store');
    res.send(withToken(V.layout({ title: `${tidy(w.title)} · The record · ${d.title}`, bare: true, body: `<main class="dv dv-one arec"><a class="dv-back" href="${esc(back)}">${I.back || ''}<span>Back to the photograph</span></a><img class="dv-big" src="/img/${esc(w.slug)}/screen" alt="${esc(tidy(w.title))}"><section class="grp-dc arec-c"><p class="k">Watermark · the record</p><h1>${esc(tidy(w.title))}</h1><p class="dv-lede">A photograph by ${esc(m.name)}, in &ldquo;${esc(d.title)}&rdquo;. The copyright is ${esc(first(m.name))}'s.</p>
<dl class="arec-f">${fact('Made', esc(dayOf(w.taken_at)))}${fact('Place', esc(w.place || ''))}${fact('Camera', esc([w.camera, w.lens].filter(Boolean).join(', ')))}${fact('Size', w.width && w.height ? `${Number(w.width).toLocaleString('en-US')} &times; ${Number(w.height).toLocaleString('en-US')} pixels` : '')}${fact('Number', esc(w.accession || ''))}${fact('Fingerprint', w.sha256 ? `<code title="${esc(w.sha256)}">${esc(String(w.sha256).slice(0, 16))}&hellip;</code>` : '')}${fact('On the register', reg ? `Entry ${Number(reg.seq).toLocaleString('en-US')}${dayOf(reg.at) ? `, ${esc(dayOf(reg.at))}` : ''}` : '')}${fact('The original', Number(w.vaulted) === 0 ? '' : `Held in the vault${dayOf(w.created_at) ? ` since ${esc(dayOf(w.created_at))}` : ''}`)}</dl>
<p class="arec-may">${may.length ? `In this album you may ${esc(may.length > 1 ? may.slice(0, -1).join(', ') + ' and ' + may[may.length - 1] : may[0])}. Any other use is ${esc(first(m.name))}'s to grant.` : `This album is for looking. Any use is ${esc(first(m.name))}'s to grant.`}</p>
<p class="arec-a"><a class="buy-btn" href="${esc(back)}">Back to the photograph</a>${can.ask ? `<a href="${esc(base)}/${esc(w.slug)}/ask">Ask to license it</a>` : ''}${w.status === 'held' ? `<a href="/m/${esc(V.makerSlug(m))}/${esc(w.slug)}">Its public record</a>` : ''}</p></section></main>` }), carry(d, view)));
  });
  app.get(['/a/:share/:slug/ask', '/deliver/:token/:slug/ask'], (req, res) => {
    const d = albumOf(req); if (!d || !live(d)) return res.sendStatus(404);
    const view = !!req.params.share, can = capsOf(req, d, view), base = view ? `/a/${d.share_token}` : `/deliver/${d.token}`; if (!can.see || !can.ask) return res.sendStatus(403);
    const w = worksOf(d).find(x => x.slug === String(req.params.slug)); if (!w) return res.sendStatus(404);
    const m = db.prepare('SELECT * FROM makers WHERE id=?').get(d.maker_id), me = can.member; res.set('Cache-Control', 'private, no-store');
    res.send(withToken(V.layout({ title: `Ask to license · ${tidy(w.title)}`, bare: true, body: `<main class="dv dv-one"><a class="dv-back" href="${base}">${I.back || ''}<span>${esc(d.title)}</span></a><img class="dv-big" src="/img/${esc(w.slug)}/screen" alt="${esc(tidy(w.title))}"><section class="grp-dc">${req.query.sent ? `<h1>Asked.</h1><p class="dv-lede">${esc(first(m.name))} has it, and will write back.</p>` : `<h1>Ask to license ${esc(tidy(w.title))}.</h1><p class="dv-lede">The photograph is ${esc(first(m.name))}'s. Say how you would use it, and ${esc(first(m.name))} will answer with the terms.</p>${(f => f.length ? `<ul class="chc-fees">${f.map(u => `<li><b>${esc(u.name)}</b> <i>${esc(feeWord(u))}</i></li>`).join('')}</ul><p class="dv-lede chc-many">Several photographs? Mark them with a heart and <a href="${base}/choice">ask for them all at once</a>.</p>` : '')(feesOf(d.maker_id))}
<form method="post" class="grp-f grp-askf"><select name="use">${ASK_USES.map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select><input name="name" required maxlength="120" placeholder="Your name" value="${esc(me ? me.name : '')}"><input name="email" type="email" required maxlength="160" placeholder="Your email" value="${esc(me && me.email || '')}"><input name="company" maxlength="160" placeholder="Company, if any"><textarea name="note" rows="3" maxlength="800" placeholder="Where it would run, for how long"></textarea><button class="buy-btn">Ask</button></form>`}</section></main>` }), carry(d, view)));
  });
  app.post(['/a/:share/:slug/ask', '/deliver/:token/:slug/ask'], (req, res) => {
    const d = albumOf(req); if (!d || !live(d)) return res.sendStatus(404);
    const view = !!req.params.share, can = capsOf(req, d, view); if (!can.see || !can.ask) return res.sendStatus(403);
    const w = worksOf(d).find(x => x.slug === String(req.params.slug)); if (!w) return res.sendStatus(404);
    const x = req.body || {}, name = String(x.name || '').trim().slice(0, 120), email = String(x.email || '').trim().toLowerCase().slice(0, 160);
    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.redirect(303, req.originalUrl.split('?')[0]);
    const use = (ASK_USES.find(u => u[0] === x.use) || ASK_USES[4])[1], company = String(x.company || '').trim().slice(0, 160), note = String(x.note || '').trim().slice(0, 800);
    const m = db.prepare('SELECT * FROM makers WHERE id=?').get(d.maker_id);
    if (m && m.email) mail.send({ to: m.email, replyTo: email, subject: `${name} asks to license ${tidy(w.title)}`, text: `${name}${company ? ` of ${company}` : ''} (${email}) asks to license "${tidy(w.title)}" from "${d.title}": ${use}.\n\n${note || '(no note)'}\n\nReply to this letter to answer; or set the photograph's prices and send them the page.\n\n${C.base}/account/works/${w.slug}\n\nWatermark` });
    if (app.locals.notify) app.locals.notify.tell({ maker_id: d.maker_id, kind: 'requested', href: `/account/works/${w.slug}`, title: `${first(name)} asks to license ${tidy(w.title)}`, body: `${use}${company ? ' · ' + company : ''}` }).catch(() => {});
    try { ledger.append(db, 'license.asked.private', w.slug, { use: x.use || 'other' }); } catch (e) { /* */ }
    res.redirect(303, req.originalUrl.split('?')[0] + '?sent=1');
  });
  // The maker's hand on the door: who may come in and what they may do; invitations; letting in; taking out.
  app.post('/account/deliveries/:id/page', (req, res) => { // (#409)
    const { m, d } = mine(req, req.params.id); if (!m) return res.sendStatus(401); if (!d) return res.sendStatus(404);
    const x = req.body || {}; const back = msg => res.redirect(303, `/account/deliveries/${d.id}?ok=` + encodeURIComponent(msg) + '#page');
    if (x.on !== '1') { eventShut(d, 'maker'); return back('Taken off your page. The link still works for the people you sent it to.'); }
    const ws = worksOf(d); const why = eventBar(d, ws); if (why.length) return back('It cannot be shown on your page yet: ' + why.join('; ') + '.');
    const by = String(x.yes_by || '').replace(/\s+/g, ' ').trim().slice(0, 120); if (x.yes !== '1' || !by) return back('It needs the host’s yes: their name, and the tick.');
    shareOf(d); db.prepare("UPDATE deliveries SET event_open=1, event_yes_by=?, event_yes_at=datetime('now') WHERE id=?").run(by, d.id); eventSnap(d, ws);
    try { ledger.append(db, 'delivery.shown', m.handle, { n: ws.length }); } catch (e) { /* the register keeps what it can */ }
    back('Shown on your page.');
  });
  app.post('/account/deliveries/:id/terms', (req, res) => {
    const { m, d } = mine(req, req.params.id); if (!m) return res.sendStatus(401); if (!d) return res.sendStatus(404);
    const on = (req.body || {}).terms === 'proofs'; let dd = d; if ((req.body || {}).keep != null) dd = setKeep(d, keepOf(req.body.keep)); setProofs(dd, on); dd = byToken.get(d.token) || dd;
    res.redirect(`/account/deliveries/${d.id}?ok=` + encodeURIComponent(on ? 'This album is for looking and choosing. No file leaves the house; the licenses it gave have ended.' : `This album is theirs to keep, for personal use${keepEnd(dd) ? ` until ${date(keepEnd(dd))}` : ', without end'}.`) + '#terms');
  });
  app.post('/account/deliveries/:id/door', (req, res) => {
    const { m, d } = mine(req, req.params.id); if (!m) return res.sendStatus(401); if (!d) return res.sendStatus(404);
    const x = req.body || {}; const door = DOORS[x.door] ? x.door : 'link'; const r = {}; const look = x.preset === 'look'; RULES.forEach(([k]) => { r[k] = !look && x['r_' + k] ? 1 : 0; }); if (look) r.speak = 1; if (isProofs(d)) r.proofs = 1;
    db.prepare('UPDATE deliveries SET door=?, rules=? WHERE id=?').run(door, JSON.stringify(r), d.id); if (door !== 'link') eventShut(d, 'door'); // (#409) a private album is not on the page
    if (door !== 'link') clientMember(Object.assign({}, d, { door }));
    try { ledger.append(db, 'gallery.door', d.token.slice(0, 6), { door }); } catch (e) { /* */ }
    res.redirect(`/account/deliveries/${d.id}?ok=` + encodeURIComponent(door === 'link' ? 'Anyone with the link can see it.' : door === 'join' ? 'A private gallery: the group gives a name to come in.' : 'By invitation only.') + '#door');
  });
  app.post('/account/deliveries/:id/group', (req, res) => {
    const { m, d } = mine(req, req.params.id); if (!m) return res.sendStatus(401); if (!d) return res.sendStatus(404);
    const g = groupOf(m, (req.body || {}).group); if (!g) return res.redirect(`/account/deliveries/${d.id}?ok=` + encodeURIComponent('Choose a group.') + '#people');
    const r = inviteGroup(d, g);
    res.redirect(`/account/deliveries/${d.id}?ok=` + encodeURIComponent(`${g.name}: ${r.n} invited${r.was ? `, ${r.was} already inside` : ''}.`) + '#people');
  });
  // The maker's groups: made, named, added to, taken from.
  app.get('/account/groups', (req, res) => {
    const m = makerOf(req); if (!m) return res.redirect('/signin?to=' + encodeURIComponent('/account/groups'));
    const ok = req.query.ok ? String(req.query.ok) : ''; const gs = groupsOf(m);
    res.set('Cache-Control', 'private, no-store');
    res.send(V.layout({ title: 'Your groups · Watermark', path: '/account/groups', studio: true, body: `<section class="studio-wrap dvd gps"><a class="dvd-back" href="/account/deliveries">${I.back || ''}<span>Albums</span></a><header class="dvd-h"><div><p class="k">Your studio</p><h1>Your groups.</h1><p class="dvd-l">A family, a wedding party, a client’s team: a list of people kept once, invited into an album together. Only you see a group.</p></div></header>${ok ? `<p class="dvd-ok">${esc(ok)}</p>` : ''}
<form method="post" action="/account/groups" class="gps-new"><label><span>A new group</span><input name="name" required maxlength="80" placeholder="The wedding party"></label><button class="buy-btn">Make it</button></form>
${gs.length ? gs.map(g => { const ps = peopleOf(g); return `<section class="gps-g" id="g${g.id}"><h2>${esc(g.name)} <span>${ps.length} ${ps.length === 1 ? 'person' : 'people'}</span></h2>
${ps.length ? `<ul class="gps-list">${ps.map(p => `<li><b>${esc(p.name)}</b><span>${esc(p.email || p.phone || 'no address: you send them their link yourself')}</span><form method="post" action="/account/groups/${g.id}/remove"><input type="hidden" name="person" value="${p.id}"><button class="link">Take out</button></form></li>`).join('')}</ul>` : '<p class="note">No one yet.</p>'}
<form method="post" action="/account/groups/${g.id}/add" class="grp-f"><input name="name" required maxlength="120" placeholder="Their name" aria-label="Their name"><input name="email" type="email" maxlength="160" placeholder="Their email" aria-label="Their email"><input name="phone" type="tel" inputmode="tel" maxlength="24" placeholder="Or their phone" aria-label="Or their phone"><button class="dvd-b">Add</button></form>
<details class="gps-more"><summary>Rename it, or let it go</summary><form method="post" action="/account/groups/${g.id}/rename" class="gps-alf"><label><span>Its name</span><input name="name" required maxlength="80" value="${esc(g.name)}"></label><button class="dvd-b">Rename</button></form><form method="post" action="/account/groups/${g.id}/delete" class="gps-alf"><label class="gps-sure"><input type="checkbox" name="sure" value="1" required> Let this group go. The albums they are in stay as they are.</label><button class="link">Let it go</button></form></details></section>`; }).join('') : '<p class="dvd-empty">No groups yet. Make one above, or open an album and keep its people as a group.</p>'}</section>` }));
  });
  app.post('/account/groups', (req, res) => {
    const m = makerOf(req); if (!m) return res.sendStatus(401);
    const name = String((req.body || {}).name || '').trim().slice(0, 80); if (!name) return res.redirect('/account/groups?ok=' + encodeURIComponent('A name for the group, please.'));
    if (groupsOf(m).length >= 200) return res.redirect('/account/groups?ok=' + encodeURIComponent('Two hundred groups is the most a studio keeps.'));
    const id = Number(db.prepare('INSERT INTO people_groups (maker_id, name) VALUES (?,?)').run(m.id, name).lastInsertRowid);
    let n = 0; const from = (req.body || {}).from ? mine(req, req.body.from).d : null; // the people inside an album, kept as a group
    if (from) for (const p of db.prepare("SELECT name, email, phone FROM delivery_members WHERE delivery_id=? AND status='in' ORDER BY id LIMIT 200").all(from.id)) { db.prepare('INSERT INTO people_group_members (group_id, name, email, phone) VALUES (?,?,?,?)').run(id, p.name, p.email || null, p.phone || null); n++; }
    res.redirect('/account/groups?ok=' + encodeURIComponent(from ? `${name}: ${n} ${n === 1 ? 'person' : 'people'} kept.` : `${name} is made. Add its people.`) + `#g${id}`);
  });
  app.post('/account/groups/:id/:act', (req, res) => {
    const m = makerOf(req); if (!m) return res.sendStatus(401); const g = groupOf(m, req.params.id); if (!g) return res.sendStatus(404);
    const b = req.body || {}; const back = msg => res.redirect('/account/groups?ok=' + encodeURIComponent(msg) + `#g${g.id}`);
    if (req.params.act === 'add') {
      const name = String(b.name || '').trim().slice(0, 120), email = String(b.email || '').trim().toLowerCase().slice(0, 160), phone = phoneOf(b.phone);
      if (!name) return back('A name, please.'); if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return back('That email will not do.'); if (phone === null) return back('That phone number will not do.');
      if (peopleOf(g).length >= GROUP_MAX) return back(`A group holds ${GROUP_MAX} at most.`);
      if (email && db.prepare('SELECT 1 FROM people_group_members WHERE group_id=? AND lower(email)=?').get(g.id, email)) return back(`${name} is already in it.`);
      db.prepare('INSERT INTO people_group_members (group_id, name, email, phone) VALUES (?,?,?,?)').run(g.id, name, email || null, phone || null); return back(`${name} is in ${g.name}.`);
    }
    if (req.params.act === 'remove') { db.prepare('DELETE FROM people_group_members WHERE id=? AND group_id=?').run(Math.floor(Number(b.person) || 0), g.id); return back('Taken out.'); }
    if (req.params.act === 'rename') { const name = String(b.name || '').trim().slice(0, 80); if (!name) return back('A name, please.'); db.prepare('UPDATE people_groups SET name=? WHERE id=?').run(name, g.id); return back('Renamed.'); }
    if (req.params.act === 'delete') { if (String(b.sure) !== '1') return back('Tick the box to let it go.'); db.prepare('DELETE FROM people_group_members WHERE group_id=?').run(g.id); db.prepare('DELETE FROM people_groups WHERE id=?').run(g.id); return res.redirect('/account/groups?ok=' + encodeURIComponent(`${g.name} is let go.`)); }
    res.sendStatus(404);
  });
  app.post('/account/deliveries/:id/members', (req, res) => {
    const { m, d } = mine(req, req.params.id); if (!m) return res.sendStatus(401); if (!d) return res.sendStatus(404);
    if (!isPrivate(d)) db.prepare("UPDATE deliveries SET door='invited' WHERE id=?").run(d.id);
    const r = invite(Object.assign({}, d, { door: isPrivate(d) ? d.door : 'invited' }), req.body || {}, 'maker');
    if (r.error) return res.redirect(`/account/deliveries/${d.id}?ok=` + encodeURIComponent(r.error) + '#people');
    res.redirect(`/account/deliveries/${d.id}?made=${encodeURIComponent(r.mm.token)}#people`);
  });
  app.post('/account/deliveries/:id/members/:mid/:act', (req, res) => {
    const { m, d } = mine(req, req.params.id); if (!m) return res.sendStatus(401); if (!d) return res.sendStatus(404);
    const mm = db.prepare('SELECT * FROM delivery_members WHERE id=? AND delivery_id=?').get(+req.params.mid, d.id); if (!mm) return res.sendStatus(404);
    if (req.params.act === 'let' && mm.status === 'asked') { db.prepare("UPDATE delivery_members SET status='in', invited_by='maker' WHERE id=?").run(mm.id); const f = db.prepare('SELECT * FROM delivery_members WHERE id=?').get(mm.id); if (f.email) mail.send({ to: f.email, subject: `Come in: ${d.title}`, text: `${first(f.name)},\n\n${m.name} has let you into "${d.title}". Your own link:\n\n${inviteLink(f)}\n\nWatermark, for ${m.name}`, cta: { label: 'Come in', url: inviteLink(f) } }); return res.redirect(`/account/deliveries/${d.id}?ok=` + encodeURIComponent(`${first(mm.name)} is in.`) + '#people'); }
    if (req.params.act === 'out' && mm.invited_by !== 'client') { db.prepare("UPDATE delivery_members SET status='out' WHERE id=?").run(mm.id); return res.redirect(`/account/deliveries/${d.id}?ok=` + encodeURIComponent(mm.status === 'asked' ? `${first(mm.name)} was not let in.` : `${first(mm.name)} is out; their link no longer opens it.`) + '#people'); }
    res.sendStatus(400);
  });
  // The maker's view of the door and the people, on the album's own page.
  function deskDoor(d, m, req) {
    const r = rulesOf(d), ppl = membersOf(d), made = req.query.made ? ppl.find(p => p.token === String(req.query.made)) : null;
    return `<h2 class="dvd-h2 dvd-seth">How it is set <span>Each opens to change</span></h2><details class="dvd-set"><summary><h2 class="dvd-h2" id="terms">What it is <span>${r.proofs ? 'For them to look and choose' : `For them to keep · personal use, ${esc(keepSays(d))}`}</span></h2></summary><form method="post" action="/account/deliveries/${d.id}/terms" class="grp-desk"><div class="grp-doors"><label class="grp-dr"><input type="radio" name="terms" value="proofs"${r.proofs ? ' checked' : ''}><b>For them to look and choose</b><span>They see every photograph, mark the ones they want, and ask to license them. No file leaves the house; nothing says gift.</span></label><label class="grp-dr"><input type="radio" name="terms" value="gift"${r.proofs ? '' : ' checked'}><b>For them to keep</b><span>Free to download. Each photograph is licensed to them for personal use, your name and its number in the file.</span></label></div><p class="grp-keep" data-keep${r.proofs ? ' hidden' : ''}><label>Personal use lasts <select name="keep">${KEEPS.map(([k, n]) => `<option value="${k}"${(d.keep_months || 0) === k ? ' selected' : ''}>${n}${k ? ' from the day it was made' : ''}</option>`).join('')}</select></label> <span class="note">Now: ${esc(keepSays(d))}.</span></p><p><button class="buy-btn">Save</button></p></form></details>
${(() => { const ws = worksOf(d); const why = eventBar(d, ws); if (d.event_open && why.length) { eventShut(d, 'held'); d.event_open = 0; } if (d.event_open) eventSnap(d, ws); // what was added since may take it off the page
      return `<details class="dvd-set"><summary><h2 class="dvd-h2" id="page">On your page <span>${d.event_open ? 'Shown' : 'Off unless you turn it on'}</span></h2></summary><form method="post" action="/account/deliveries/${d.id}/page" class="grp-desk dvd-pg">${d.event_open ? `<p>This album is shown as an event on <a href="${esc(((byLine(d) || {}).href || '/') + '#events')}">your page</a>: its cover, the day, the place and the count, leading to the album. ${esc(d.event_yes_by || 'The host')} agreed, ${esc(date(d.event_yes_at))}.</p><p><button class="dvd-b" name="on" value="0">Take it off my page</button></p>` : why.length ? `<p>This album cannot be shown on your page yet: ${esc(why.join('; '))}. Take those out of the album, or leave it as it is: the link still works for the people you send it to.</p>` : `<p>Show this album as an event on your page: its cover, the day, the place and the count, leading to the album. Anyone may then find it. ${isProofs(d) ? 'It stays for looking and choosing: no file leaves the house.' : 'What people may do inside it does not change.'}</p><label class="dvd-pgf"><span>The host who agreed</span><input name="yes_by" required maxlength="120" value="${esc(d.host || d.client_name || '')}"></label><label class="dvd-pgc"><input type="checkbox" name="yes" value="1" required> <span>They have told me this album may be shown in public.</span></label><p><button class="buy-btn" name="on" value="1">Show it on my page</button></p>`}</form></details>`; })()}
<details class="dvd-set"><summary><h2 class="dvd-h2" id="door">Who can see it <span>${esc(DOORS[d.door || 'link'] ? DOORS[d.door || 'link'][0] : '')}${isPrivate(d) ? ` · ${ppl.filter(p => p.status === 'in').length} inside` : ''}</span></h2></summary><form method="post" action="/account/deliveries/${d.id}/door" class="grp-desk"><div class="grp-doors">${Object.entries(DOORS).map(([k, [n, l]]) => `<label class="grp-dr"><input type="radio" name="door" value="${k}"${(d.door || 'link') === k ? ' checked' : ''}><b>${n}</b><span>${l}</span></label>`).join('')}</div>
<fieldset class="grp-rules"><legend>Inside a private gallery, people may <button name="preset" value="look" class="link grp-look" title="Only look, and talk on the bench: no downloads, no posting, no passing it on">Look only</button></legend><p class="grp-r0"><b>See every photograph</b><span>Always</span></p>${RULES.map(([k, n, l]) => `<label class="grp-r"><input type="checkbox" name="r_${k}" value="1"${r[k] ? ' checked' : ''}${k === 'full' && !allowsFull(d) ? ' disabled' : ''}><b>${n}</b><span>${l}</span></label>`).join('')}</fieldset><p><button class="buy-btn">Save</button></p></form></details>
<script>(function(){function o(){var h=location.hash;if(!h)return;try{var e=document.querySelector(h),d=e&&e.closest('details');if(d){d.open=true;e.scrollIntoView();}}catch(x){}}o();addEventListener('hashchange',o);document.addEventListener('change',function(e){var t=e.target;if(t&&t.name==='terms'){var k=document.querySelector('[data-keep]');if(k)k.hidden=t.value!=='gift';}});})();</script>
${isPrivate(d) ? `<h2 class="dvd-h2" id="people">Who is inside <span>${ppl.filter(p => p.status === 'in').length} in${ppl.some(p => p.status === 'asked') ? ` · ${ppl.filter(p => p.status === 'asked').length} asking` : ''}</span></h2>
${made ? `<div class="grp-made"><p><b>${esc(first(made.name))} is invited.</b>${made.email ? ` A letter has gone to ${esc(made.email)}.` : ''}</p><p class="dvd-link"><input readonly value="${esc(inviteLink(made))}" onclick="this.select()"></p><p class="grp-acts"><a class="buy-btn" href="${esc(inviteSms(made, d, m))}">Text it${made.phone ? ` to ${esc(made.phone)}` : ''}</a> <button type="button" class="dvd-b" data-copy="${esc(inviteLink(made))}"><span>Copy link</span></button></p></div>` : ''}
<ul class="grp-list">${ppl.map(p => `<li class="grp-${p.status}"><b>${esc(p.name)}</b><span>${esc(p.email || p.phone || '')}</span><span>${p.status === 'asked' ? 'Asking to come in' : p.invited_by === 'client' ? 'Sent to' : p.invited_by === 'join' ? 'Joined by the link' : p.invited_by === 'patron' ? 'A patron' : p.invited_by === 'maker' ? 'Invited by you' : 'Invited by a member'}${p.visits ? ` · ${p.visits} visit${p.visits === 1 ? '' : 's'}` : ''}</span><span class="grp-la">${p.status === 'asked' ? `<form method="post" action="/account/deliveries/${d.id}/members/${p.id}/let"><button class="buy-btn">Let in</button></form>` : `<a class="link" href="${esc(inviteSms(p, d, m))}">Text</a> <button type="button" class="link" data-copy="${esc(inviteLink(p))}"><span>Copy link</span></button>`}${p.invited_by !== 'client' ? `<form method="post" action="/account/deliveries/${d.id}/members/${p.id}/out"><button class="link">${p.status === 'asked' ? 'No' : 'Take out'}</button></form>` : ''}</span></li>`).join('')}</ul>
<form method="post" action="/account/deliveries/${d.id}/members" class="grp-f"><input name="name" required maxlength="120" placeholder="Their name"><input name="email" type="email" maxlength="160" placeholder="Their email (the house writes)"><input name="phone" type="tel" inputmode="tel" maxlength="24" placeholder="Or their phone (you text it)"><button class="buy-btn">Invite</button></form>` : ''}
<div class="gps-al">${groupsOf(m).length ? `<form method="post" action="/account/deliveries/${d.id}/group" class="gps-alf"><label><span>Invite a group</span><select name="group" required><option value="">Choose…</option>${groupsOf(m).map(g => `<option value="${g.id}">${esc(g.name)} · ${g.n}</option>`).join('')}</select></label><button class="dvd-b">Invite them all</button></form>` : ''}${isPrivate(d) && ppl.filter(p => p.status === 'in').length > 1 ? `<form method="post" action="/account/groups" class="gps-alf"><input type="hidden" name="from" value="${d.id}"><label><span>Keep these people as a group</span><input name="name" required maxlength="80" placeholder="A name for them" value="${esc(d.title)}"></label><button class="dvd-b">Keep the group</button></form>` : ''} <a class="link" href="/account/groups">Your groups</a></div>`;
  }
  app.get('/deliver/:token', (req, res) => {
    const d = byToken.get(String(req.params.token)); if (!d) return res.sendStatus(404);
    if (app.locals.guestPlace) app.locals.guestPlace.remember(req, res, 'd', d.token); // (5 Dec) this device keeps the albums it was given
    albumPage(d, req, res, false);
  });
  // The album to pass on (31 Oct, Will: "they can share something but not the ability to download"; "virality"):
  // a second address that shows the photographs, the book and the thanks, never a file.
  app.get('/a/:share', (req, res) => { const d = byShare.get(String(req.params.share)); if (!d) return res.sendStatus(404); if (app.locals.guestPlace && live(d) && !isPrivate(d)) app.locals.guestPlace.remember(req, res, 's', d.share_token); albumPage(d, req, res, true); });
  // Keep it (Will, 23 Oct: "the collector must immediately be able to do something with the image"; a photograph of
  // yourself, given by the photographer, kept in a gallery of your own, then printed, framed and sent by the house):
  // a free license of the photograph to the person who keeps it, under the album's own use, no end; the holder's room
  // then offers the proof, prints and Instax. A signed-in collector keeps it as themselves; a stranger gives an email
  // (a new gallery opens for a new email; an email the house knows gets the piece in their gallery and a letter, never
  // a sign-in by typing an address).
  app.post(['/deliver/:token/:slug/keep', '/a/:share/:slug/keep'], (req, res) => {
    const d = albumOf(req); if (!d || !live(d)) return res.sendStatus(410);
    const can = capsOf(req, d, !!req.params.share); if (!can.see || !can.keep) return res.sendStatus(403);
    const w = worksOf(d).find(x => x.slug === String(req.params.slug)); if (!w) return res.sendStatus(404);
    const m = db.prepare('SELECT * FROM makers WHERE id=?').get(d.maker_id); const u = q.use.get(m.id, 'delivery'); if (!u) return res.sendStatus(409);
    let b = buyerOf(req); const x = req.body || {}; const email = String(x.email || '').trim().toLowerCase().slice(0, 160), name = String(x.name || '').trim().slice(0, 120);
    let known = false;
    if (!b) {
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.redirect(req.params.share ? `/a/${d.share_token}?keep=email` : `/deliver/${d.token}?keep=email`);
      b = db.prepare('SELECT * FROM buyers WHERE email=?').get(email);
      if (b) known = true; else { const id = db.prepare("INSERT INTO buyers (customer, email, name, typed) VALUES ('', ?, ?, 1)").run(email, name || null).lastInsertRowid; b = db.prepare('SELECT * FROM buyers WHERE id=?').get(id); setBuyer(res, b); }
    }
    const had = db.prepare("SELECT * FROM licenses WHERE work_id=? AND buyer_id=? AND status='active' AND intended_use LIKE 'Kept from %'").get(w.id, b.id);
    let ref = had && had.ref;
    if (!ref) {
      ref = nextRef();
      db.prepare("INSERT INTO licenses (ref,work_id,use_id,licensee_name,licensee_email,intended_use,price_cents,status,buyer_id,rights) VALUES (?,?,?,?,?,?,NULL,'requested',?,?)").run(ref, w.id, u.id, name || b.name || d.client_name, b.email || email || '', `Kept from ${d.title}`.slice(0, 400), b.id, JSON.stringify({ size: allowsFull(d) ? 'full' : 'share', strip: false }));
      grant(ref, { paid: false }); { const e = keepEnd(d); if (e) db.prepare('UPDATE licenses SET ends_at=? WHERE ref=?').run(e, ref); } // (10 Dec) a kept copy is personal use for the term the maker chose; it outlives the album's own close, as it always has
      try { ledger.append(db, 'license.kept', ref, { work: w.slug, from: d.token.slice(0, 6) }); } catch (e) { /* */ }
      if (app.locals.notify) try { app.locals.notify.tell('m:' + m.id, 'kept', { title: `${tidy(w.title)} was kept`, body: `${name || b.name || 'Someone'} kept it from ${d.title}.`, url: `/w/${w.slug}` }); } catch (e) { /* */ }
    }
    const l = db.prepare('SELECT * FROM licenses WHERE ref=?').get(ref);
    if (known) { mail.send({ to: b.email, subject: `${tidy(w.title)} is in your gallery`, text: `${first(name || b.name || 'there')},\n\n${tidy(w.title)}, by ${m.name}, from "${d.title}", now hangs in your gallery on Watermark, yours for personal use${keepEnd(d) ? ` until ${date(keepEnd(d))}` : ''}.\n\n${C.base}/signin?next=/yours\n\nWatermark`, feature: 'Kept', cta: { label: 'Your gallery', url: `${C.base}/signin?next=/yours` } }); }
    res.redirect(`/thanks/${ref}?k=${l.download_token || ''}`);
  });
  // One file of the album (21 Oct): the 2,400-pixel copy by default (marked within, the papers inside, no strip: a
  // couple of megabytes, right for a phone and for sharing), or the full file with ?full=1 when the album allows it.
  // Counted as a download of the photograph's own license. The full file leaves untouched (the master's own pixels).
  async function fileOf(d, w, m, full) {
    const l = licOf(w.ref); if (!l || l.status !== 'active' || (l.ends_at && new Date(l.ends_at) < new Date())) return null;
    const file = await originalPath(w);
    const fmt = full ? (/\.png$/i.test(file) ? 'png' : /\.tiff?$/i.test(file) ? 'tiff' : 'jpeg') : 'jpeg';
    const dlId = Number(db.prepare('INSERT INTO downloads (license_id, size) VALUES (?,?)').run(l.id, full ? 'full' : 'share').lastInsertRowid);
    ledger.append(db, 'file.delivered', l.ref, { work: w.slug, size: full ? 'full' : 'share' });
    // the copy: the house's own 2,400-pixel JPEG 94 from the master (the wall's 'large', cached, warmed when the album is made), so Download all streams at once
    const raw = full ? fs.readFileSync(file) : fs.readFileSync(await images.derivative(file, cache, w.slug, 'large', 'jpg'));
    const buf = full && !/\.(jpe?g|png|tiff?)$/i.test(file) ? raw : await marked(raw, { w, maker: m, ref: l.ref, licensee: d.client_name, use: 'Delivered', ends: l.ends_at, dlId, share: !full, strip: false, format: fmt });
    const fn = fileName(w, m, l.ref, full ? path.extname(w.original_file).toLowerCase() : '.jpg');
    return { buf, name: fn.utf8 || `${w.slug}.jpg`, ascii: fn.ascii || `${w.slug}.jpg`, type: fmt === 'png' ? 'image/png' : fmt === 'tiff' ? 'image/tiff' : 'image/jpeg' };
  }
  const allowsFull = d => d.size !== 'large';
  const fullSize = ws => { const b = ws.reduce((a, w) => a + (w.bytes || 0), 0); return b > 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.round(b / 1e6)} MB`; };
  app.get(['/deliver/:token/:slug/file', '/a/:share/:slug/file'], async (req, res) => {
    const d = albumOf(req); if (!d || !live(d)) return res.sendStatus(404);
    const can = capsOf(req, d, !!req.params.share); if (!can.see || !can.download) return res.sendStatus(403);
    const w = findIn(d, req.params.slug); if (!w) return res.sendStatus(404);
    const own = w.maker_id === d.maker_id; const full = req.query.full === '1' && can.full && own; const m = makerOfWork(w, db.prepare('SELECT * FROM makers WHERE id=?').get(d.maker_id)); // (#203) a guest's picture leaves with the guest's name inside it
    try { const f = await fileOf(d, w, m, full); if (!f) return res.sendStatus(410);
      res.set('Content-Type', f.type); res.set('Content-Disposition', `attachment; filename="${f.ascii.replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(f.name)}`); res.set('Cache-Control', 'private, no-store'); if (app.locals.guestPlace) app.locals.guestPlace.saved(req, d, w); res.send(f.buf); // (6 Dec) what a signed-in person downloads is listed for them
    } catch (e) { console.error('[delivery file]', w.slug, e.message); res.fault(e); }
  });
  // All of it as one zip: the copies by default, the full files with ?full=1; each file marked and counted as a
  // download of its own license; one file in memory at a time (the zip waits for each entry to be written).
  // A heart: the client's favorite, toggled; JSON back with the count of their own.
  app.post(['/deliver/:token/:slug/heart', '/a/:share/:slug/heart'], (req, res) => {
    const d = req.params.share ? byShare.get(String(req.params.share)) : byToken.get(String(req.params.token)); if (!d || !live(d)) return res.status(404).json({ ok: false });
    if (req.params.share && !capsOf(req, d, true).see) return res.status(403).json({ ok: false, why: 'private' }); // a private album's hearts are its members'
    const w = findIn(d, req.params.slug); if (!w) return res.status(404).json({ ok: false });
    const who = heartWho(req, res); const on = db.prepare('SELECT 1 FROM delivery_hearts WHERE delivery_id=? AND work_id=? AND who=?').get(d.id, w.id, who);
    if (on) db.prepare('DELETE FROM delivery_hearts WHERE delivery_id=? AND work_id=? AND who=?').run(d.id, w.id, who);
    else db.prepare('INSERT INTO delivery_hearts (delivery_id, work_id, who) VALUES (?,?,?) ON CONFLICT DO NOTHING').run(d.id, w.id, who);
    res.json({ ok: true, on: !on, n: heartsOf(d, who).size });
  });
  // (6 Dec) A photograph taken just before its person signed in is listed for them once they have (album.js asks).
  app.post(['/deliver/:token/:slug/saved', '/a/:share/:slug/saved'], (req, res) => {
    const d = albumOf(req); if (!d || !live(d)) return res.status(404).json({ ok: false });
    const can = capsOf(req, d, !!req.params.share); if (!can.see || !can.download) return res.status(403).json({ ok: false });
    const w = findIn(d, req.params.slug); if (!w) return res.status(404).json({ ok: false });
    if (app.locals.guestPlace) app.locals.guestPlace.saved(req, d, w); res.json({ ok: true });
  });
  app.get(['/deliver/:token/all.zip', '/a/:share/all.zip'], async (req, res) => {
    const d = albumOf(req); if (!d || !live(d)) return res.sendStatus(404);
    const can = capsOf(req, d, !!req.params.share); if (!can.see || !can.download) return res.sendStatus(403);
    const m = db.prepare('SELECT * FROM makers WHERE id=?').get(d.maker_id), full = req.query.full === '1' && can.full;
    let ws = worksOf(d); if (req.query.fav === '1') { const h = heartsOf(d, heartWho(req)); ws = ws.concat(G && !full ? G.shownOf(d) : []).filter(w => h.has(w.id)); if (!ws.length) return res.redirect(req.params.share ? `/a/${encodeURIComponent(d.share_token)}` : `/deliver/${encodeURIComponent(d.token)}#album`); }
    res.set('Content-Type', 'application/zip'); res.set('Content-Disposition', `attachment; filename="${d.title.replace(/[^\w .-]+/g, ' ').trim() || 'Delivery'}, ${m.name.replace(/[^\w .-]+/g, ' ')} (Watermark).zip"`); res.set('Cache-Control', 'private, no-store');
    const zip = archiver('zip', { zlib: { level: 1 } }); zip.on('error', () => { try { res.end(); } catch (e) { /* */ } }); zip.pipe(res);
    for (const w of ws) {
      try { const f = await fileOf(d, w, makerOfWork(w, m), full); if (!f) continue;
        const written = new Promise(r => zip.once('entry', r)); zip.append(f.buf, { name: f.name }); await written;
      } catch (e) { console.error('[delivery zip]', w.slug, e.message); }
    }
    zip.finalize();
  });
  // One photograph's page inside the delivery: the picture large, Download, back.
  // That's me / That's a friend, from either address of the album.
  const tagHits = new Map();
  const albumOf = req => req.params.share ? byShare.get(String(req.params.share)) : byToken.get(String(req.params.token));
  app.post(['/deliver/:token/:slug/me', '/a/:share/:slug/me'], (req, res) => {
    const d = albumOf(req); if (!d || !live(d)) return res.status(410).json({ ok: false });
    if (!capsOf(req, d, !!req.params.share).see) return res.status(403).json({ ok: false, why: 'private' });
    const w = worksOf(d).find(x => x.slug === String(req.params.slug)); if (!w) return res.status(404).json({ ok: false });
    const k = req.ip, now = Date.now(); const h = (tagHits.get(k) || []).filter(t => now - t < 600e3); if (h.length >= 12) return res.status(429).json({ ok: false, why: 'wait' }); h.push(now); tagHits.set(k, h);
    if (!app.locals.sitters) return res.status(503).json({ ok: false });
    const x = req.body || {}; const b = buyerOf(req);
    const friend = x.friend === '1' ? { name: String(x.friend_name || '').trim().slice(0, 120), email: String(x.friend_email || '').trim().toLowerCase().slice(0, 160) } : null;
    const r = app.locals.sitters.claim(w, { buyer: b && b.email ? b : null, email: String(x.email || '').trim().toLowerCase().slice(0, 160), name: String(x.name || '').trim().slice(0, 120), friend, where: d.title });
    res.json(r);
  });
  // The photograph sized for a story (1080 × 1920) or a post (1080 × 1350, 4:5, 2 Nov): the picture whole on the dark,
  // never cropped, the credit beneath it in the house's type, the maker's Instagram handle, the album's name and the
  // house's logo. Never the album's address: a card goes on a public feed. The picture is the album's own copy; the
  // credit is drawn into the card, never into the picture.
  app.get(['/deliver/:token/:slug/story.jpg', '/a/:share/:slug/story.jpg', '/deliver/:token/:slug/post.jpg', '/a/:share/:slug/post.jpg'], async (req, res) => {
    const post = req.path.endsWith('/post.jpg');
    const d = albumOf(req); if (!d || !live(d)) return res.sendStatus(404);
    { const can = capsOf(req, d, !!req.params.share); if (!can.see || !can.social) return res.sendStatus(403); }
    const w = findIn(d, req.params.slug); if (!w) return res.sendStatus(404);
    // (#210) The face is cardface.js's: the logo, Instagram's safe band, the maker's handle under the credit. The file is
    // named by what is drawn, so a new name, handle or album title makes a new card; "2" leaves the old cards behind.
    const m = db.prepare('SELECT name, instagram FROM makers WHERE id=?').get(w.maker_id) || {}; // the picture's own maker: a guest's is credited to the guest (#203)
    const key = crypto.createHash('sha1').update(`${m.name}|${m.instagram || ''}|${d.title}`).digest('hex').slice(0, 8);
    const out = path.join(cache, `${post ? 'post' : 'story'}2-${w.slug}-${d.id}-${key}.jpg`);
    try {
      if (!fs.existsSync(out)) {
        const CF = require('./cardface');
        const src = await images.derivativeOf(() => originalPath(w), cache, w.slug, 'large', 'jpg');
        await CF.draw({ kind: post ? 'post' : 'story', src, out, lines: [CF.L.credit(`Photograph by ${m.name || ''}`), CF.L.handle(CF.igOf(m.instagram)), CF.L.caps(d.title)] });
      }
      res.set('Cache-Control', 'private, max-age=3600'); res.type('image/jpeg').sendFile(out);
    } catch (er) { console.error('[story]', post ? 'post' : 'story', er.message); res.fault(er); }
  });
  // (#203) Guests add their own photographs: mounted before the one-photograph page below, which would take /add as a slug.
  G = require('./albumguests').mountAlbumGuests(app, { db, C, V, I, mail, ledger, grant, nextRef, q, D: { byTaken: (a, b) => byTaken(a, b), shareOf: d => shareOf(d), albumOf: req => albumOf(req), live: d => live(d), isHost: (req, d) => isHost(req, d), tagLine: ig => tagLine(ig), capsOf: (req, d, v) => capsOf(req, d, v), makerOf: req => makerOf(req), HEART } });
  app.get('/deliver/:token/:slug', (req, res) => {
    const d = byToken.get(String(req.params.token)); if (!d || !live(d)) return res.sendStatus(404);
    const w = worksOf(d).find(x => x.slug === String(req.params.slug)); if (!w) return res.sendStatus(404);
    const l = licOf(w.ref), m = db.prepare('SELECT * FROM makers WHERE id=?').get(d.maker_id);
    res.set('Cache-Control', 'private, no-store');
    res.send(withToken(V.layout({ title: `${tidy(w.title)} · ${d.title} · Watermark`, bare: true, body: `<main class="dv dv-one"><a class="dv-back" href="/deliver/${esc(d.token)}">${I.back || ''}<span>${esc(d.title)}</span></a><img class="dv-big" src="/img/${esc(w.slug)}/large" alt="${esc(tidy(w.title))}"><p class="dv-cap"><b>${esc(tidy(w.title))}</b> · ${esc(m.name)}${w.place ? ` · ${esc(w.place)}` : ''} · <a href="/deliver/${esc(d.token)}/${esc(w.slug)}/file" download>Download</a><button type="button" class="dv-keep" data-dv-keep="${esc(w.slug)}">Keep it</button>${allowsFull(d) ? ` · <a href="/deliver/${esc(d.token)}/${esc(w.slug)}/file?full=1" download>Full size</a>` : ''} · <a href="/wander?in=delivery:${esc(d.token)}&at=${esc(w.slug)}">Wander from here</a></p></main>` }), carry(d, false)));
  });
  // (6 Dec, Will: "lets get it up and running", after Patreon: the habit of a maker posting to their supporters) A
  // maker's patrons have one standing album of their own, by invitation: a patron who pays monthly is let in with their
  // own link and a letter, and let out when the patronage ends. Whatever the maker adds to it, chapter by chapter,
  // reaches them (addChapter tells the members). It is the maker's like any album: it lists among their albums and
  // takes the photographs they choose. A one-time gift does not let anyone in: the album is for the people who stay.
  const patronsAlbum = {
    of: m => db.prepare("SELECT * FROM deliveries WHERE maker_id = ? AND patrons = 1 AND status = 'open' ORDER BY id LIMIT 1").get(m.id) || null,
    ensure(m) {
      let d = patronsAlbum.of(m); if (d) return d;
      const token = crypto.randomBytes(18).toString('base64url');
      db.prepare("INSERT INTO deliveries (token, maker_id, title, client_name, size, door, patrons) VALUES (?,?,?,?,?,?,1)").run(token, m.id, `For ${first(m.name)}'s patrons`, 'Patrons', 'large', 'invited');
      d = byToken.get(token); try { ledger.append(db, 'gallery.patrons', m.handle, {}); } catch (e) { /* the register keeps what it can */ } return d;
    },
    admit(m, x) { const email = String(x.email || '').trim().toLowerCase(); if (!email) return null; const d = patronsAlbum.ensure(m); const was = db.prepare("SELECT * FROM delivery_members WHERE delivery_id = ? AND lower(email) = ? AND status = 'in'").get(d.id, email); if (was) return was; /* inside already: no second letter */ const r = invite(d, { name: x.name || email.split('@')[0], email }, 'patron'); return r && r.mm ? r.mm : null; },
    release(m, email, stillIn) {
      const e = String(email || '').trim().toLowerCase(); const d = patronsAlbum.of(m); if (!e || !d || stillIn) return 0;
      return Number(db.prepare("UPDATE delivery_members SET status = 'out' WHERE delivery_id = ? AND lower(email) = ? AND invited_by = 'patron' AND status = 'in'").run(d.id, e).changes) || 0;
    },
  };
  app.locals.deliveries = { patronsAlbum, coverOf, nOf, shareOf, heartWho, url, live, close, worksOf, holds, set, acts, guarded, mayView, passes, inLive, galleriesOf, isPrivate, byLine, guests: G };
  app.locals.albumGuests = G;
  return app.locals.deliveries;
}
module.exports = { mountDeliveries, SIZES };
