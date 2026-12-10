// The editions room (Will, 20 Oct: "we also want our art to be sold"; "this should work perfectly with actual
// prints and real shows, like a curator's best friend"; the first time the work is shown is on Watermark and at
// the Leica gallery in Meatpacking). A print edition is a product on a work: a size, a paper, an edition of N,
// a price, a framed option, signed and numbered. A guest at the show taps the QR on the wall label, sees
// 'Edition of 12 on Hahnemühle Photo Rag, 16 × 24, $650, 4 remain', pays in one tap with their address (or takes it
// home from the show), and holds No. 5 of 12: the print, the papers, and the piece in their gallery on Watermark
// are one object. The maker is told; the print room gets the order; the show's desk lists what sold, to whom, and
// what to pack.
//   `print_editions` (work_id, label, long_in, paper, edition_n, price_cents, framed_cents, active, sort). The
//   house's sizes (EDITION_DEFAULTS, drafts) open with one click on the work's record (maker or Studio); each row is
//   edited there (POST /account|studio/works/:slug/editions). A print is sold only when the master meets the print
//   standard (`meets(w, 'print')`) and the maker lists 'On a wall'.
//   The work page: `.pe` (sizes with price and what remains, framed, take it home at the show or shipped) →
//   POST /w/:slug/print → a license of the 'print' use (price = size + framed; rights.print = {edition, label,
//   paper, framed, pickup, show}) → Checkout with the address (unless pickup) → on payment `onGrant`: the edition
//   number allotted (never reused), a `print_orders` row (kind 'edition', the address, 'asked' for the print room),
//   `print.sold` on the register ('A print of X, No. 5 of 12, 16 × 24, was acquired'), the maker told.
//   The show (a public hang with an opening): /hang/:id/labels (the curator or the Studio): one wall label a work
//   with the QR to /w/:slug?show=<hang slug> (which remembers the show for thirty days, so every sale is the show's),
//   the editions and prices, sold dots; /hang/:id/sales (+ .csv): what sold through the show, the addresses, pickup
//   or ship, totals, the packing list. The hang page shows 'N remain' or 'Sold' under each work of a show.
//   Studio → Prints moves each print order Asked → Printing → Sent → Delivered as before.
const qr = require('./qr');

const EDITION_DEFAULTS = [
  { label: '11 × 14', long_in: 14, paper: 'Hahnemühle Photo Rag', edition_n: 12, price_cents: 25000, framed_cents: 15000 },
  { label: '16 × 24', long_in: 24, paper: 'Hahnemühle Photo Rag', edition_n: 12, price_cents: 65000, framed_cents: 30000 },
  { label: '24 × 36', long_in: 36, paper: 'Hahnemühle Photo Rag', edition_n: 8, price_cents: 140000, framed_cents: 45000 },
];
const VIA_DAYS = 30;

const FEE = require('./fee');
const TR = require('./rules-of-trade');
function mountEditions(app, X) {
  const { db, C, V, stripe, q, mk, R, K, nextRef, meets, listed, priced, buyerOf, ledger, studioOnly, isStudio, makerOf, notify } = X;
  const { esc, money } = V;
  db.exec(`CREATE TABLE IF NOT EXISTS print_editions (id INTEGER PRIMARY KEY, work_id INTEGER NOT NULL, label TEXT NOT NULL, long_in REAL, paper TEXT, edition_n INTEGER NOT NULL DEFAULT 12,
    price_cents INTEGER NOT NULL, framed_cents INTEGER, active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')))`);
  db.exec('CREATE INDEX IF NOT EXISTS print_editions_work ON print_editions (work_id, sort)');
  if (!db.prepare("SELECT 1 FROM pragma_table_info('print_editions') WHERE name='made_by'").get()) db.exec('ALTER TABLE print_editions ADD COLUMN made_by TEXT');
  for (const col of ['edition_id', 'edition_no', 'framed', 'pickup', 'show_id', 'work_id', 'mounted', 'by_maker']) if (!db.prepare("SELECT 1 FROM pragma_table_info('print_orders') WHERE name=?").get(col)) db.exec(`ALTER TABLE print_orders ADD COLUMN ${col} INTEGER`);
  const tidy = t => String(t || '').replace(/[.\s]+$/, '');
  const rowsOf = w => db.prepare('SELECT * FROM print_editions WHERE work_id=? AND active=1 ORDER BY sort, id').all(w.id);
  const allOf = w => db.prepare('SELECT * FROM print_editions WHERE work_id=? ORDER BY sort, id').all(w.id);
  const soldOf = ed => db.prepare("SELECT COUNT(*) n FROM print_orders WHERE edition_id=? AND paid=1 AND status!='declined'").get(ed.id).n;
  const withLeft = rows => rows.map(e => { const sold = soldOf(e); return { ...e, sold, left: Math.max(0, e.edition_n - sold) }; });
  // Who makes the print (#193), chosen per edition: 'house' (the house's print room or a shop near the collector, from the
  // master), 'maker' (the maker prints, signs and sends it), 'hand' (the print exists, signed, in the maker's hands; the
  // collector takes it from them, nothing is sent). A print the house makes needs the master at the print standard; one
  // the maker makes does not, since the house never prints it.
  // (#224, item 8) Where an edition's print is sent: one list, read by the page's sentence and by checkout, so the two cannot differ.
  const SHIP_TO = [['US', 'the United States'], ['CA', 'Canada'], ['GB', 'the United Kingdom'], ['FR', 'France'], ['DE', 'Germany'], ['IT', 'Italy'], ['CH', 'Switzerland'], ['ES', 'Spain'], ['NL', 'the Netherlands'], ['AU', 'Australia']];
  const shipNames = () => { const n = SHIP_TO.map(c => c[1]); return `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`; };
  const MADE = { maker: 'I print, sign and send it', hand: 'I have it: they take it from me', house: 'The house’s print room' };
  const madeBy = e => (e && (e.made_by === 'maker' || e.made_by === 'hand') ? e.made_by : 'house');
  const offerable = (w, rows) => { const ok = meets(w, 'print'); return rows.filter(e => ok || madeBy(e) !== 'house'); };
  const forWork = w => withLeft(offerable(w, rowsOf(w)));
  const sizeOf = (w, e) => { if (e && (e.made_by === 'maker' || e.made_by === 'hand')) return `${e.label} in`; /* (#193) the maker's own print is the size they say */ if (!w.width || !w.height || !e.long_in) return e.label; const r = Math.min(w.width, w.height) / Math.max(w.width, w.height); const s = +(e.long_in * r).toFixed(1); return w.width >= w.height ? `${s} × ${e.long_in} in` : `${e.long_in} × ${s} in`; };
  const printUse = m => { const u = q.use.get(m.id, 'print'); return u || null; };
  const canSell = (w, m) => { const u = printUse(m); return !!(u && stripe && listed(R.parse(w.rules), 'print', w) && !w.open && (meets(w, 'print') || rowsOf(w).some(e => madeBy(e) !== 'house'))); };

  // The show the visitor came from: ?show=<hang slug> on a work page remembers it, as a wall does.
  const showOf = slug => db.prepare('SELECT * FROM hangs WHERE slug=? AND public=1').get(String(slug));
  const showOn = h => h && h.opens_at && (!h.closes_at || new Date(h.closes_at + 'T23:59:59') >= new Date());
  app.locals.rememberShow = (req, res, next) => {
    if (req.method === 'GET' && req.query.show) { const h = showOf(req.query.show); if (h) res.cookie('wm_via', `hang:${h.id}`, { httpOnly: true, sameSite: 'lax', secure: C.base.startsWith('https'), maxAge: VIA_DAYS * 864e5 }); }
    next();
  };
  const viaShow = req => { if (req.query && req.query.show) { const h = showOf(req.query.show); if (showOn(h)) return h; } const v = (req.cookies && req.cookies.wm_via) || ''; const m = v.match(/^hang:(\d+)$/); if (!m) return null; const h = db.prepare('SELECT * FROM hangs WHERE id=?').get(+m[1]); return showOn(h) ? h : null; };

  // ---- the block on the work page
  function block(w, m, req) {
    if (!canSell(w, m)) return '';
    const rows = forWork(w); if (!rows.length) return '';
    const show = viaShow(req); const any = rows.some(r => r.left > 0);
    return `<section class="pe" id="print"><p class="k">The print</p><h2>${any ? 'Have it on your wall.' : 'The editions are sold.'}</h2>
<p class="pe-lede">${rows.every(r => madeBy(r) === 'house') ? `An archival pigment print from the house's print room, signed and numbered by ${esc(m.name)}` : `A print signed and numbered by ${esc(m.name)}`}, with its papers; the piece joins your gallery on Watermark the moment it is yours.</p>
${any ? `<form method="post" action="/w/${esc(w.slug)}/print" class="pe-f" data-pe data-house-tiers="${esc(JSON.stringify(FEE.on() ? FEE.TIERS.map(t => [t.pct, t.upto === Infinity ? null : t.upto]) : []))}">
<div class="pe-sizes">${rows.map((e, i) => `<label class="pe-s${e.left ? '' : ' pe-out'}"><input type="radio" name="edition" value="${e.id}"${e.left ? (i === rows.findIndex(x => x.left) ? ' checked' : '') : ' disabled'} data-price="${e.price_cents}" data-framed="${e.framed_cents || 0}"><span class="pe-l"><b>${esc(e.label)} in</b><i>${madeBy(e) === 'house' ? `${esc(sizeOf(w, e))} on ` : 'On '}${esc(e.paper || 'archival paper')}</i><i>Edition of ${e.edition_n} · ${e.left ? `${e.left} remain` : 'sold out'}</i>${madeBy(e) === 'hand' ? `<i>Made and signed; you take it from ${esc(m.name.split(' ')[0])} by hand</i>` : madeBy(e) === 'maker' ? `<i>Printed, signed and sent by ${esc(m.name.split(' ')[0])}</i>` : ''}</span><span class="pe-p">${money(FEE.total('print', e.price_cents))}</span></label>`).join('')}</div>
<div class="pe-opts">${rows.some(r => r.framed_cents) ? `<label class="pe-o"><input type="checkbox" name="framed" value="1"><span>Framed, museum glass<i data-pe-framed></i></span></label>` : ''}
${rows.every(r => madeBy(r) === 'hand') ? `<p class="pe-ship">You take it from ${esc(m.name.split(' ')[0])} by hand; nothing is sent.</p>` : show ? `<label class="pe-o"><input type="radio" name="how" value="pickup" checked><span>Take it home from the show<i>${esc(show.title)}${show.venue ? ` · ${esc(show.venue)}` : ''}</i></span></label><label class="pe-o"><input type="radio" name="how" value="ship"><span>Have it sent<i>Two to three weeks; the address at payment</i></span></label>` : `<p class="pe-ship">${rows.some(r => madeBy(r) === 'maker') ? `Sent by ${esc(m.name.split(' ')[0])}` : 'Sent in two to three weeks'}, to the address you give at payment. Sending is included in the price; nothing is added for it at payment. Sent to ${shipNames()}.${rows.some(r => madeBy(r) === 'hand') ? ` A print marked as taken by hand is not sent: you take it from ${esc(m.name.split(' ')[0])}.` : ''}</p>`}</div>
<button class="buy-btn pe-go"><span>Acquire it</span><em data-pe-total>${money(FEE.total('print', rows.find(x => x.left).price_cents))}</em></button>
<p class="pe-fine">${FEE.on() ? `The price is ${esc(m.name.split(' ')[0])}’s, every dollar; the house’s share (${FEE.schedule()}) is on top, in the total shown.` : `${m.share_pct != null ? m.share_pct : 85}% of it is ${esc(m.name.split(' ')[0])}'s.`}</p>${require('./holds').block({ use: printUse(m), maker: m.name, will: true })}</form>
<script>(function(){var f=document.querySelector('[data-pe]');if(!f)return;var t=f.querySelector('[data-pe-total]'),fr=f.querySelector('[data-pe-framed]');function up(){var e=f.querySelector('input[name=edition]:checked');if(!e)return;var p=+e.dataset.price,x=+e.dataset.framed,c=f.querySelector('input[name=framed]');if(fr)fr.textContent=x?'+$'+(x/100).toLocaleString('en-US'):'';if(c&&c.checked)p+=x;var T=JSON.parse(f.dataset.houseTiers||'[]'),left=p,from=0,sum=0;for(var i=0;i<T.length&&left>0;i++){var up=T[i][1]==null?Infinity:T[i][1],band=Math.max(0,Math.min(left,up-from));sum+=band*T[i][0]/100;left-=band;from=up}p=p+Math.ceil(sum);t.textContent='$'+(p/100).toLocaleString('en-US')}f.addEventListener('change',up);up()})();</script>` : ''}</section>`;
  }
  app.locals.editions = { forWork, canSell, block, sizeOf, EDITION_DEFAULTS, viaShow, madeBy };

  // ---- the purchase
  const slow = new Map();
  app.post('/w/:slug/print', async (req, res) => {
    const w = q.work.get(req.params.slug); if (!w || w.status !== 'held') return res.sendStatus(404);
    const m = mk(w); if (!canSell(w, m)) return res.redirect(`/w/${w.slug}`);
    const e = forWork(w).find(x => x.id === +req.body.edition); if (!e || !e.left) return res.redirect(`/w/${w.slug}?ok=printgone#print`);
    const n = (slow.get(req.ip) || 0) + 1; slow.set(req.ip, n); if (n > 20) return res.sendStatus(429);
    const framed = req.body.framed === '1' && e.framed_cents ? 1 : 0; const made = madeBy(e); const show = made === 'hand' ? null : viaShow(req); const pickup = made === 'hand' || (show && req.body.how === 'pickup') ? 1 : 0;
    const u = priced(printUse(m), w); const makerPrice = e.price_cents + (framed ? e.framed_cents : 0); const price = FEE.total('print', makerPrice);
    const rules = R.parse(w.rules);
    const t = K.terms({ use: u, add: [], extras: [], never: rules.never, base: price, transfer: rules.transfer || null });
    t.price = price; t.maker = makerPrice; t.house = price - makerPrice; t.print = { edition: e.id, label: e.label, size: sizeOf(w, e), paper: e.paper, edition_n: e.edition_n, framed, pickup, show: show ? show.id : null }; if (made !== 'house') t.print.made = made; // absent for the house's own, so its terms read as before
    const ref = nextRef();
    t.version = 'standard-2021-counsel/v0'; t.hash = require('crypto').createHash('sha256').update(JSON.stringify(K.assemble({ t, work: w.title, maker: m.name, ref }))).digest('hex');
    db.prepare("INSERT INTO licenses (ref,work_id,use_id,licensee_name,licensee_email,intended_use,price_cents,status,conditions,rights) VALUES (?,?,?,?,?,?,?,'awaiting_payment',?,?)")
      .run(ref, w.id, u.id, 'Collector', '', `A print: ${e.label} in on ${e.paper || 'archival paper'}${framed ? ', framed' : ''}${made === 'hand' ? `, taken from ${m.name} by hand` : pickup ? `, taken from the show (${show.title})` : ''}`, price, R.conditions(rules) || null, JSON.stringify(t));
    if (FEE.on()) db.prepare('UPDATE licenses SET house_cents=? WHERE ref=?').run(price - makerPrice, ref);
    if (show) db.prepare('UPDATE licenses SET via=? WHERE ref=?').run(`hang:${show.id}`, ref);
    const b = buyerOf(req); if (b) db.prepare('UPDATE licenses SET buyer_id=?, licensee_name=?, licensee_email=? WHERE ref=?').run(b.id, b.name || 'Collector', b.email || '', ref);
    ledger.append(db, 'license.checkout', ref, { work: w.slug, use: 'print', edition: e.label });
    try {
      const s = await stripe.checkout.sessions.create({
        mode: 'payment', submit_type: 'pay', ...(b && b.customer ? { customer: b.customer } : b && b.email ? { customer_email: b.email } : {}),
        line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: price, product_data: { name: `${tidy(w.title)}: the print, ${e.label} in`, description: `${made === 'house' ? 'Archival pigment print' : 'Print'} on ${e.paper || 'archival paper'}, edition of ${e.edition_n}, signed and numbered by ${m.name}${framed ? ', framed' : ''}. ${made === 'hand' ? `Taken from ${m.name} by hand; nothing is sent.` : pickup ? `Taken home from ${show.title}.` : made === 'maker' ? `Sent by ${m.name}.` : 'Sent in two to three weeks.'} Watermark ${ref}.` } } }],
        ...(pickup ? {} : { shipping_address_collection: { allowed_countries: SHIP_TO.map(c => c[0]) } }),
        phone_number_collection: { enabled: true },
        metadata: { ref, print: '1' }, payment_intent_data: { metadata: { ref } },
        custom_text: { submit: { message: `By paying you accept the Standard Content License Agreement for this print (${ref}) and the terms of the house: ${C.base}/terms, and the prints agreement: ${C.base}/legal/prints.` } },
        success_url: `${C.base}/thanks/${ref}?session_id={CHECKOUT_SESSION_ID}`, cancel_url: `${C.base}/w/${w.slug}#print`,
      });
      db.prepare("UPDATE licenses SET stripe_session=? WHERE ref=?").run(s.id, ref);
      res.redirect(303, s.url);
    } catch (err) { console.error('[print]', err.message); db.prepare('DELETE FROM licenses WHERE ref=? AND status=\'awaiting_payment\'').run(ref); res.redirect(`/w/${w.slug}?ok=printoff#print`); }
  });

  // ---- Prints of open works (Will, 4 Nov: "people want to live with this stuff"; a master painting in the public
  // domain, or CC0, CC BY, CC BY-SA, may be printed and sold; the file stays free for everyone, what is sold is the
  // object). No maker is paid; the house keeps the price, gives OPEN_GIVE_PCT of it back to the museum that keeps the
  // original (recorded on the order, paid by hand), and never implies the museum's endorsement. NC works are never sold.
  const OPEN_SIZES = [
    { k: '5x7', label: '5 × 7', long_in: 7, cents: 2500, framed: 9500 },
    { k: '8x10', label: '8 × 10', long_in: 10, cents: 4500, framed: 12500 },
    { k: '11x14', label: '11 × 14', long_in: 14, cents: 7500, framed: 17500 },
    { k: '16x20', label: '16 × 20', long_in: 20, cents: 12500, framed: 25000 },
    { k: '20x30', label: '20 × 30', long_in: 30, cents: 19500, framed: 35000 },
  ];
  // The piece (Will, 5 Nov, after Anclude: "take the concept, make it our own"): one house object for any open work at
  // one price: a print mounted on a rigid board, no glass, a magnet on the back, so it stands on a shelf, leans on a
  // desk or hangs on a nail; boxed with its card; the Watermark number on the back. PIECE_CENTS a draft.
  const PIECE = { k: 'piece', label: 'The piece', long_in: +(process.env.PIECE_LONG_IN || 12), cents: +(process.env.PIECE_CENTS || 7000), mounted: 1 };
  const OPEN_OK = ['pd', 'cc0', 'cc-by', 'cc-by-sa'];
  const PPI = +(process.env.OPEN_PRINT_PPI || 150);
  const GIVE = () => Math.max(0, Math.min(50, +(process.env.OPEN_GIVE_PCT == null ? 10 : process.env.OPEN_GIVE_PCT)));
  const artistOf = w => { try { return w.artist_id ? db.prepare('SELECT name, slug FROM artists WHERE id=?').get(w.artist_id) : null; } catch (e) { return null; } };
  const longOf = (w, d = null) => (d ? Math.max((w.width || 0) * d.w, (w.height || 0) * d.h) : Math.max(w.width || 0, w.height || 0));
  const openSizes = (w, d = null) => { const L = longOf(w, d); return OPEN_SIZES.filter(z => L >= z.long_in * PPI); };
  const canPiece = (w, d = null) => longOf(w, d) >= PIECE.long_in * PPI;
  const canPrintOpen = (w, d = null) => !!(stripe && w && w.status === 'held' && OPEN_OK.includes(w.open) && w.zone !== 'mature' && openSizes(w, d).length);
  function openBlock(w, d = null) {
    if (!canPrintOpen(w, d)) return '';
    const sizes = openSizes(w, d); const a = artistOf(w); const by = a ? a.name : mk(w).name; const give = GIVE(); const piece = canPiece(w, d);
    const dim = d ? { width: (w.width || 0) * d.w, height: (w.height || 0) * d.h } : w;
    return `<section class="pe opp" id="print"><p class="k">Live with it</p><h2>${piece ? 'Have it in the room.' : 'Have it on your wall.'}</h2>
<p class="pe-lede">${d ? 'This detail of ' : ''}${esc(tidy(w.title))}, by ${esc(by)}, printed for you in archival pigment on Hahnemühle Photo Rag, a cotton paper made to last, and sent to your door. The file stays free for everyone; this is the object.</p>
<form method="post" action="/w/${esc(w.slug)}/openprint" class="pe-f" data-pe>${d ? `<input type="hidden" name="detail" value="${d.n}">` : ''}
${piece ? `<label class="pe-s pe-piece"><input type="radio" name="size" value="piece" checked data-price="${PIECE.cents}" data-framed="0" data-piece="1"><span class="pe-l"><b>The piece</b><i>${esc(sizeOf(dim, PIECE))}, mounted on a board; no glass; a magnet on the back. Stands on a shelf, leans on a desk, hangs on a nail. Boxed with its card and its number.</i></span><span class="pe-p">${money(PIECE.cents)}</span></label><p class="pe-or">Or on paper, to frame yourself</p>` : ''}
<div class="pe-sizes">${sizes.map((z, i) => `<label class="pe-s"><input type="radio" name="size" value="${z.k}"${i === 0 && !piece ? ' checked' : ''} data-price="${z.cents}" data-framed="${z.framed - z.cents}"><span class="pe-l"><b>${esc(z.label)} in</b><i>${esc(sizeOf(dim, z))}, on a white border</i></span><span class="pe-p">${money(z.cents)}</span></label>`).join('')}</div>
<div class="pe-opts"><label class="pe-o" data-pe-frameopt><input type="checkbox" name="framed" value="1"><span>Framed by hand, museum glass<i data-pe-framed></i></span></label><p class="pe-ship">The piece and unframed prints in about a week, framed in about three, to the address you give at payment. United States for now.</p></div>
<button class="buy-btn pe-go"><span data-pe-verb>${piece ? 'Make it mine' : 'Print it'}</span><em data-pe-total>${money(piece ? PIECE.cents : sizes[0].cents)}</em></button>
${give && app.locals.gifts ? app.locals.gifts.field(w, give) : ''}<p class="pe-fine">The painting is in the public domain${w.open !== 'pd' && w.open !== 'cc0' ? ' and shared under an open license, credited on the papers' : ''}; Watermark is not connected with the museum that keeps it.</p>${require('./holds').block({ use: { key: 'print', kind: 'print' }, open: w.open, will: true })}</form>
<script>(function(){var f=document.querySelector('form[action$="/openprint"]');if(!f)return;var t=f.querySelector('[data-pe-total]'),fr=f.querySelector('[data-pe-framed]');var fo=f.querySelector('[data-pe-frameopt]'),vb=f.querySelector('[data-pe-verb]');function up(){var e=f.querySelector('input[name=size]:checked');if(!e)return;var p=+e.dataset.price,x=+e.dataset.framed,c=f.querySelector('input[name=framed]'),pc=e.dataset.piece==='1';if(fo)fo.hidden=pc;if(vb)vb.textContent=pc?'Make it mine':'Print it';if(fr)fr.textContent='+$'+(x/100).toLocaleString('en-US');if(c&&c.checked&&!pc)p+=x;t.textContent='$'+(p/100).toLocaleString('en-US')}f.addEventListener('change',up);up()})();</script></section>`;
  }
  app.locals.openPrints = { block: openBlock, can: canPrintOpen, sizes: openSizes, OPEN_SIZES, PIECE, canPiece };
  // The pieces (5 Nov): the shop. Every open work the house can make a piece of, the best first, by artist; each
  // standing as the object on a shelf. One price. Linked from Discover and the papers; cached a minute.
  let pcache = { at: 0, html: '' };
  app.get('/pieces', (req, res) => {
    if (!stripe) return res.redirect('/look');
    const a = String(req.query.artist || '').slice(0, 80);
    if (!a && !req.query.ok && Date.now() - pcache.at < 60000) return res.send(pcache.html);
    const rows = db.prepare(`SELECT w.slug, w.title, w.width, w.height, w.taken_at, w.curated, w.stars, ar.name AS artist, ar.slug AS aslug, ar.born, ar.died FROM works w LEFT JOIN artists ar ON ar.id=w.artist_id WHERE w.status='held' AND COALESCE(w.zone,'all')!='mature' AND w.open IN ('pd','cc0','cc-by','cc-by-sa') AND MAX(w.width, w.height) >= ? ${a ? 'AND ar.slug=?' : ''} ORDER BY w.curated DESC, w.stars DESC, w.id DESC LIMIT 600`).all(...(a ? [PIECE.long_in * PPI, a] : [PIECE.long_in * PPI]));
    const by = new Map(); for (const w of rows) { const k = w.aslug || '_'; if (!by.has(k)) by.set(k, { name: w.artist || 'The house', slug: w.aslug, dates: w.born && w.died ? `${w.born}–${w.died}` : '', list: [] }); by.get(k).list.push(w); }
    const groups = [...by.values()].sort((x, y) => y.list.length - x.list.length);
    const tile = w => `<div class="pcs-t"><a href="/w/${esc(w.slug)}#print"><span class="pcs-b" style="--r:${w.width && w.height ? (w.width / w.height).toFixed(3) : 1.3}"><img src="/img/${esc(w.slug)}/screen" alt="${esc(tidy(w.title))}" loading="lazy" draggable="false"></span><b>${esc(tidy(w.title))}</b><small>${esc(w.artist || '')}${w.taken_at ? ` · ${esc(String(w.taken_at).slice(0, 4))}` : ''}</small></a><label class="pcs-tk"><input type="checkbox" value="${esc(w.slug)}" data-pcs-tk aria-label="Choose ${esc(tidy(w.title))}"><span>Choose</span></label></div>`;
    const total = a ? rows.length : db.prepare(`SELECT COUNT(*) n FROM works w WHERE w.status='held' AND COALESCE(w.zone,'all')!='mature' AND w.open IN ('pd','cc0','cc-by','cc-by-sa') AND MAX(w.width, w.height) >= ?`).get(PIECE.long_in * PPI).n;
    const hero = rows[0];
    const body = `<section class="pcs">
<header class="pcs-h">${hero ? `<div class="pcs-hero"><span class="pcs-b pcs-big" style="--r:${hero.width && hero.height ? (hero.width / hero.height).toFixed(3) : 1.3}"><img src="/img/${esc(hero.slug)}/large" alt="" fetchpriority="high"></span></div>` : ''}<div class="pcs-ht"><p class="k">The pieces</p><h1>${a && groups[0] ? `${esc(groups[0].name)}, as pieces.` : 'A masterpiece, on your shelf.'}</h1>
<p class="lede">A piece is a museum-quality print of a work in the public domain, mounted on a rigid board: no glass, no frame, a magnet on the back. Stand it on a shelf, lean it on a desk, hang it on a nail, hold it. Each comes boxed with its card and carries its Watermark number on the back, so the object itself opens its record. ${money(PIECE.cents)}, sent to your door.</p>
<p class="pcs-facts">Two together 5% off, three or more 10% off · ${total.toLocaleString('en-US')} works${!a ? ` · ${groups.filter(g => g.slug).length} artist${groups.filter(g => g.slug).length === 1 ? '' : 's'}` : ''} · pigment on Hahnemühle Photo Rag · ${esc(String(PIECE.long_in))} inches on the long side · a tenth of each to the museum that keeps the original</p>${a ? '<p><a href="/pieces">Every piece</a></p>' : ''}</div></header>
${groups.map(g => `<section class="pcs-g"><header class="rw-h"><h2>${g.slug ? `<a href="/art/${esc(g.slug)}">${esc(g.name)}</a>` : esc(g.name)}</h2>${g.dates ? `<span class="rw-l">${esc(g.dates)}</span>` : ''}${g.list.length > 12 && !a && g.slug ? `<a href="/pieces?artist=${esc(g.slug)}">All ${g.list.length}</a>` : ''}</header><div class="pcs-grid">${(a ? g.list : g.list.slice(0, 12)).map(tile).join('')}</div></section>`).join('')}
<form method="post" action="/pieces/collect" class="pcs-bar" data-pcs-bar hidden><input type="hidden" name="slugs" data-pcs-slugs><span data-pcs-say></span><button class="buy-btn">Make them mine <em data-pcs-total></em></button></form>
<script>(function(){var f=document.querySelector('[data-pcs-bar]');if(!f)return;var say=f.querySelector('[data-pcs-say]'),tot=f.querySelector('[data-pcs-total]'),inp=f.querySelector('[data-pcs-slugs]'),P=${PIECE.cents},O2=${+(process.env.PIECE_OFF2 || 5)},O3=${+(process.env.PIECE_OFF3 || 10)};function up(){var c=[].slice.call(document.querySelectorAll('[data-pcs-tk]:checked'));var n=c.length;f.hidden=!n;if(!n)return;var off=n>=3?O3:n===2?O2:0;var each=Math.round(P*(100-off)/100);inp.value=c.map(function(x){return x.value}).join(',');say.textContent=n+' piece'+(n===1?'':'s')+(off?' · '+off+'% off each':n===1?' · a second is 5% off, three are 10% off':'');tot.textContent='$'+((each*n)/100).toLocaleString('en-US')}document.addEventListener('change',function(e){if(e.target.matches('[data-pcs-tk]'))up()});up()})();</script>
${req.query.ok ? `<p class="ok">${esc(String(req.query.ok))}</p>` : ''}
<p class="note pcs-note">Every piece is of a work in the public domain or shared under an open license; the file is free to everyone, the object is what is made. Watermark is not connected with the museums that keep the originals; a tenth of each piece is given to them. The works of living makers are collected, not pieced.</p></section>`;
    const html = V.layout({ title: `The pieces · Watermark`, path: '/pieces', desc: 'A masterpiece on your shelf: museum-quality prints of public-domain works, mounted on a board, no glass, a magnet on the back, the Watermark number behind.', body });
    if (!a && !req.query.ok) pcache = { at: Date.now(), html };
    res.send(html);
  });
  // One license for one print or piece of an open work, awaiting payment; shared by the work's page and the shop.
  function openLicense(w, { det = null, z, isPiece = false, framed = 0, price, give = 0, giveTo = null, b = null, by, u, t, setRef = null }) {
    t.print = { open: true, label: z.label, size: sizeOf(det ? { width: (w.width || 0) * det.w, height: (w.height || 0) * det.h } : w, z), detail: det ? { n: det.n, x: det.x, y: det.y, w: det.w, h: det.h } : undefined, paper: 'Hahnemühle Photo Rag', framed, mounted: isPiece ? 1 : 0, pickup: 0, by, give_cents: give, give_to: giveTo };
    const ref = nextRef();
    db.prepare("INSERT INTO licenses (ref,work_id,use_id,licensee_name,licensee_email,intended_use,price_cents,status,conditions,rights,set_ref) VALUES (?,?,?,?,?,?,?,'awaiting_payment',?,?,?)")
      .run(ref, w.id, u.id, 'Collector', '', isPiece ? `The piece${det ? ` of a detail (No. ${det.n})` : ''}: a print mounted on a board, ${sizeOf(det ? { width: (w.width || 0) * det.w, height: (w.height || 0) * det.h } : w, z)}` : `A print${det ? ` of a detail (No. ${det.n})` : ''}: ${z.label} in on Hahnemühle Photo Rag${framed ? ', framed' : ''}`, price, null, JSON.stringify(t), setRef);
    db.prepare('UPDATE licenses SET house_cents=? WHERE ref=?').run(price, ref);
    if (b) db.prepare('UPDATE licenses SET buyer_id=?, licensee_name=?, licensee_email=? WHERE ref=?').run(b.id, b.name || 'Collector', b.email || '', ref);
    ledger.append(db, 'license.checkout', ref, { work: w.slug, use: 'print', open: true, size: z.label, set: setRef || undefined });
    return ref;
  }
  // Pieces together (5 Nov): two or more pieces in one payment, PIECE_OFF2 (5) off for two, PIECE_OFF3 (10) off for
  // three or more, drafts; each its own license and order, one parcel's address; the set is granted by the webhook.
  const OFF = n => (n >= 3 ? +(process.env.PIECE_OFF3 || 10) : n === 2 ? +(process.env.PIECE_OFF2 || 5) : 0);
  app.post('/pieces/collect', async (req, res) => {
    if (!stripe) return res.redirect('/pieces');
    const slugs = [...new Set(String((req.body || {}).slugs || '').split(',').map(x => x.trim()).filter(x => /^[a-z0-9-]{1,120}$/.test(x)))].slice(0, 12);
    const ws = slugs.map(sl => q.work.get(sl)).filter(w => w && canPrintOpen(w) && canPiece(w));
    if (!ws.length) return res.redirect('/pieces?ok=' + encodeURIComponent('Choose a piece or two first.'));
    const n = (slow.get(req.ip) || 0) + 1; slow.set(req.ip, n); if (n > 20) return res.sendStatus(429);
    const off = OFF(ws.length); const each = Math.round(PIECE.cents * (100 - off) / 100); const b = buyerOf(req);
    const setRef = `pieces:${nextRef()}`;
    const refs = ws.map(w => { const m = mk(w); const a = artistOf(w); const by = a ? a.name : m.name; const u = printUse(m); const rules = R.parse(w.rules);
      const t = K.terms({ use: u, add: [], extras: [], never: rules.never, base: each, transfer: true }); t.price = each; t.maker = 0; t.house = each; t.open = w.open; t.transferable = true; t.set = setRef;
      const give = Math.round(each * GIVE() / 100); const giveTo = give && app.locals.gifts ? app.locals.gifts.choose({}, w) : null;
      return openLicense(w, { z: PIECE, isPiece: true, price: each, give, giveTo, b, by, u, t, setRef }); });
    try {
      const s = await stripe.checkout.sessions.create({
        mode: 'payment', submit_type: 'pay', ...(b && b.customer ? { customer: b.customer } : b && b.email ? { customer_email: b.email } : {}),
        line_items: ws.map(w => { const a = artistOf(w); return { quantity: 1, price_data: { currency: 'usd', unit_amount: each, product_data: { name: `${tidy(w.title)}, by ${a ? a.name : mk(w).name}: the piece`, description: `An archival pigment print mounted on a board, no glass, a magnet on the back; boxed with its card and its number.${off ? ` ${ws.length} pieces together: ${off}% off each.` : ''}`, images: [`${C.base}/img/${w.slug}/thumb`] } } }; }),
        shipping_address_collection: { allowed_countries: ['US'] }, phone_number_collection: { enabled: true },
        metadata: { ref: refs[0], set: setRef, print: '1' }, payment_intent_data: { metadata: { ref: refs[0] } },
        custom_text: { submit: { message: `By paying you accept the terms of the house (${C.base}/terms) and the prints agreement (${C.base}/legal/prints).` } },
        success_url: `${C.base}/thanks/${refs[0]}?session_id={CHECKOUT_SESSION_ID}&basket=1`, cancel_url: `${C.base}/pieces`,
      });
      db.prepare('UPDATE licenses SET stripe_session=? WHERE set_ref=?').run(s.id, setRef);
      res.redirect(303, s.url);
    } catch (err) { console.error('[pieces]', err.message); db.prepare("DELETE FROM licenses WHERE set_ref=? AND status='awaiting_payment'").run(setRef); res.redirect('/pieces?ok=' + encodeURIComponent('Checkout could not open just now. Try again in a moment.')); }
  });
  app.post('/w/:slug/openprint', async (req, res) => {
    const w = q.work.get(req.params.slug); if (!w) return res.sendStatus(404);
    if (!canPrintOpen(w)) return res.redirect(`/w/${w.slug}`);
    const det = req.body.detail && app.locals.details ? app.locals.details.get(w, req.body.detail) : null; const back = det ? `/w/${w.slug}/d/${det.n}` : `/w/${w.slug}`;
    if (det && !canPrintOpen(w, det)) return res.redirect(back);
    const isPiece = String(req.body.size || '') === 'piece' && canPiece(w, det);
    const z = isPiece ? PIECE : openSizes(w, det).find(x => x.k === String(req.body.size || '')); if (!z) return res.redirect(`${back}#print`);
    const n = (slow.get(req.ip) || 0) + 1; slow.set(req.ip, n); if (n > 20) return res.sendStatus(429);
    const m = mk(w); const a = artistOf(w); const by = a ? a.name : m.name; const framed = !isPiece && req.body.framed === '1' ? 1 : 0;
    const price = framed ? z.framed : z.cents; const give = Math.round(price * GIVE() / 100);
    // (10 Dec, #404) Once, on Postgres, the maker's print use came back without its id and the order was refused by the
    // table with a bare error. The cause is not found. The use is read again after a moment; if it is still not whole,
    // the person is told the press is not taking orders, and the house's log says why.
    let u = printUse(m); if (!u || u.id == null) { await new Promise(r => setTimeout(r, 250)); u = printUse(m); }
    if (!u || u.id == null) { console.error('[openprint] the print use of maker', m.id, 'is not whole:', JSON.stringify(u)); return res.redirect(`/w/${w.slug}?ok=printoff#print`); }
    const rules = R.parse(w.rules);
    const t = K.terms({ use: u, add: [], extras: [], never: rules.never, base: price, transfer: true });
    t.price = price; t.maker = 0; t.house = price; t.open = w.open; t.transferable = true;
    const giveTo = give && app.locals.gifts ? app.locals.gifts.choose(req.body, w) : null;
    const b = buyerOf(req);
    const ref = openLicense(w, { det, z, isPiece, framed, price, give, giveTo, b, by, u, t });
    try {
      const s = await stripe.checkout.sessions.create({
        mode: 'payment', submit_type: 'pay', ...(b && b.customer ? { customer: b.customer } : b && b.email ? { customer_email: b.email } : {}),
        line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: price, product_data: { name: isPiece ? `${det ? 'A detail of ' : ''}${tidy(w.title)}, by ${by}: the piece` : `${det ? 'A detail of ' : ''}${tidy(w.title)}, by ${by}: a print, ${z.label} in`, description: isPiece ? `An archival pigment print mounted on a board, no glass, a magnet on the back; boxed with its card and its number. Sent to your door. Watermark ${ref}.` : `Archival pigment print on Hahnemühle Photo Rag${framed ? ', framed by hand' : ''}. Sent to your door. Watermark ${ref}.` } } }],
        shipping_address_collection: { allowed_countries: ['US'] }, phone_number_collection: { enabled: true },
        metadata: { ref, print: '1' }, payment_intent_data: { metadata: { ref } },
        custom_text: { submit: { message: `By paying you accept the terms of the house (${C.base}/terms) and the prints agreement (${C.base}/legal/prints).` } },
        success_url: `${C.base}/thanks/${ref}?session_id={CHECKOUT_SESSION_ID}`, cancel_url: `${C.base}${back}#print`,
      });
      db.prepare('UPDATE licenses SET stripe_session=? WHERE ref=?').run(s.id, ref);
      res.redirect(303, s.url);
    } catch (err) { console.error('[openprint]', err.message); db.prepare("DELETE FROM licenses WHERE ref=? AND status='awaiting_payment'").run(ref); res.redirect(`/w/${w.slug}?ok=printoff#print`); }
  });

  // On payment: the number, the order for the print room, the register, the maker.
  function onGrant(l, extra) {
    let t = null; try { t = l.rights ? JSON.parse(l.rights) : null; } catch (e) { t = null; }
    if (!t || !t.print || !extra.paid) return;
    if (db.prepare("SELECT 1 FROM print_orders WHERE license_id=? AND kind IN ('edition','open')").get(l.id)) return;
    const w = db.prepare('SELECT * FROM works WHERE id=?').get(l.work_id); const m = mk(w); const p = t.print;
    const no = p.open ? null : db.prepare("SELECT COALESCE(MAX(edition_no),0)+1 n FROM print_orders WHERE edition_id=?").get(p.edition).n;
    const s = extra.session || null; const sd = s && ((s.collected_information && s.collected_information.shipping_details) || s.shipping_details || s.customer_details) || {}; /* (#193) Stripe's API since 2025 keeps the address under collected_information */ const a = sd.address || {};
    const address = p.pickup ? null : [a.line1, a.line2, [a.city, a.state, a.postal_code].filter(Boolean).join(' '), a.country].filter(Boolean).join('\n') || null;
    const email = (s && s.customer_details && s.customer_details.email) || l.licensee_email || null; const name = sd.name || (s && s.customer_details && s.customer_details.name) || l.licensee_name || null;
    const phone = s && s.customer_details && s.customer_details.phone ? s.customer_details.phone : null;
    db.prepare("INSERT INTO print_orders (license_id, buyer_id, kind, size, paper, email, ship_name, address, cents, paid, status, edition_id, edition_no, framed, pickup, show_id, work_id, mounted, by_maker, note) VALUES (?,?,?,?,?,?,?,?,?,1,'asked',?,?,?,?,?,?,?,?,?)")
      .run(l.id, l.buyer_id || null, p.open ? 'open' : 'edition', p.mounted ? `The piece (${p.size})` : p.made ? `${p.label} in` : `${p.label} in (${p.size})`, p.paper || null, email, name, address, l.price_cents, p.edition || null, no, p.framed ? 1 : 0, p.pickup ? 1 : 0, p.show || null, w.id, p.mounted ? 1 : 0, p.made ? 1 : 0, [phone ? `Phone ${phone}` : null, p.made === 'hand' ? 'Taken from the maker by hand' : p.made === 'maker' ? 'Made and sent by the maker' : p.pickup ? 'Taken home from the show' : null, p.open ? `An open work, by ${p.by}${p.detail ? `; a detail (No. ${p.detail.n}), cut from the original` : ''}` : null, p.mounted ? 'The piece: mounted on a board, a magnet on the back, boxed with its card; the number on the back' : null, p.give_cents ? `A gift of ${money(p.give_cents)} to ${p.give_to ? p.give_to.name : 'the museum that keeps the original'}` : null].filter(Boolean).join(' · ') || null);
    t.print.no = no; db.prepare('UPDATE licenses SET rights=? WHERE id=?').run(JSON.stringify(t), l.id);
    if (p.open && p.detail && app.locals.details) { try { app.locals.details.reward(l, w, p.detail.n); } catch (e) { console.error('[details]', e.message); } }
    if (p.open && p.give_cents && app.locals.gifts) { try { app.locals.gifts.record(l, w, p.give_cents, p.give_to || app.locals.gifts.choose({}, w)); } catch (e) { console.error('[gifts]', e.message); } }
    if (p.open) { ledger.append(db, 'print.sold', w.slug, { maker: m.handle, edition: p.label, open: true, piece: !!p.mounted, by: p.by, framed: !!p.framed, amount: l.price_cents, give: p.give_cents || 0 }); return; }
    ledger.append(db, 'print.sold', w.slug, { maker: m.handle, edition: p.label, no, of: p.edition_n, framed: !!p.framed, show: p.show || undefined, amount: l.price_cents });
    const toMaker = FEE.makerOf(l, m.share_pct); const who = name || 'A collector';
    const nf = notify || app.locals.notify; if (nf && m) { try { nf.tell({ maker_id: m.id, kind: 'sold', slug: w.slug, href: `/account/works/${w.slug}${p.made ? '#prints' : ''}`, title: `A print of ${tidy(w.title)} was acquired`, body: `${p.label} in, No. ${no} of ${p.edition_n}${p.framed ? ', framed' : ''}${p.made === 'hand' ? `. ${who} takes it from you by hand` : p.made === 'maker' ? `. Yours to make, sign and send to ${who}` : p.pickup ? ', taken from the show' : ''} · ${money(toMaker)} to you` }); } catch (e) { /* quiet */ } }
    // (#193) The maker makes it, or has it: told by letter too, with what to write in pencil and where it goes.
    if (p.made && m && m.email && X.mail) { try { Promise.resolve(X.mail.send({ to: m.email, subject: `A print of ${tidy(w.title)} was acquired`, cta: { label: 'The order', url: `${C.base}/account/works/${encodeURIComponent(w.slug)}#prints` }, text: `${m.name.split(' ')[0]},\n\n${who} has acquired a print of ${tidy(w.title)}: ${p.label} in${p.paper ? ` on ${p.paper}` : ''}, No. ${no} of ${p.edition_n}. ${money(toMaker)} is yours; ${p.made === 'hand' ? `it clears ${app.locals.payouts ? app.locals.payouts.HOLD_DAYS : 7} days after the payment and goes to your bank on the Friday after. You may keep the print until it has reached you.` : 'it clears once the print is sent, and goes to your bank on the Friday after.'}\n\nIn pencil: No. ${no}/${p.edition_n}, and your signature.\n${p.made === 'hand' ? `${who} takes it from you by hand. When it is in their hands, mark it handed over.` : `Send it to:\n${name || ''}\n${address || ''}\n\nWhen it is on its way, mark it sent (with the tracking, if there is one).`}\n\n${C.base}/account/works/${encodeURIComponent(w.slug)}#prints\n\nWatermark` })).catch(() => {}); } catch (e) { /* quiet */ } }
  }
  app.locals.onGrant = onGrant;

  // ---- the record: the maker's or the Studio's editions on a work
  // (#223) From a master under the print standard the house's print room is not a choice: it is shown, greyed, with the
  // reason, and a save that asks for it is refused with the reason (HOUSE_NO), never answered 'saved' and then not offered.
  const madeSelect = (v, maker, ok = true) => { const sel = v || (maker || !ok ? 'maker' : 'house'); return `<select name="made_by" aria-label="Who makes the print">${['maker', 'hand', 'house'].map(k => `<option value="${k}"${sel === k ? ' selected' : ''}${k === 'house' && !ok && sel !== k ? ' disabled' : ''}>${esc(MADE[k])}${k === 'house' && !ok ? ' (needs a 24 MP master)' : ''}</option>`).join('')}</select>`; };
  // (#193) The prints the maker makes or has in hand, on the maker's own desk: where each goes, the number for the pencil
  // line, the press that moves it on, and when the money for it goes out.
  const ordersOf = w => db.prepare("SELECT o.id, o.status, o.size, o.paper, o.framed, o.pickup, o.ship_name, o.address, o.edition_no, o.edition_id, o.note, o.at, l.ref, l.created_at AS paid_at, l.price_cents, l.house_cents, e.edition_n FROM print_orders o JOIN licenses l ON l.id=o.license_id LEFT JOIN print_editions e ON e.id=o.edition_id WHERE o.work_id=? AND o.by_maker=1 AND o.paid=1 AND o.kind='edition' ORDER BY o.id DESC LIMIT 50").all(w.id);
  const day = t => { try { return new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'long', month: 'long', day: 'numeric' }).format(new Date(String(t).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(t)) ? '' : 'Z'))); } catch (e) { return String(t || '').slice(0, 10); } };
  function moneyLine(o, m) {
    const P = app.locals.payouts; if (!P) return '';
    const mine = FEE.makerOf(o, m.share_pct); const held = P.HOLD_DAYS;
    const clears = o.pickup ? new Date(new Date(String(o.paid_at).replace(' ', 'T') + 'Z').getTime() + held * 864e5) : null;
    const out = db.prepare("SELECT at, how FROM maker_payouts WHERE maker_id=? AND status='paid' AND how IN ('stripe','hand') AND at >= ? ORDER BY id LIMIT 1").get(m.id, clears ? clears.toISOString().slice(0, 19).replace('T', ' ') : '9999');
    if (out) return `${money(mine)} is yours. ${out.how === 'stripe' ? `Sent to your bank through Stripe on ${day(out.at)}; Stripe says when it lands.` : `Paid to you by hand on ${day(out.at)}.`}`;
    if (!o.pickup) return `${money(mine)} is yours. It clears once you mark the print sent, and goes out on the Friday after.`;
    if (clears > new Date()) return `${money(mine)} is yours. It clears on ${day(clears.toISOString())}, ${held} days after the payment, and goes out on the Friday after${m.stripe_account ? '' : ': <a href="/account/payouts">add your bank</a> first'}. You may keep the print until it has reached you.`;
    return `${money(mine)} is yours and has cleared. It goes out on ${esc(P.nextFriday())}${m.stripe_account ? '' : ', once your bank is added: <a href="/account/payouts">add your bank</a>'}.`;
  }
  function printsDesk(w, base, m) {
    const rows = ordersOf(w); if (!rows.length) return '';
    const open = rows.filter(o => o.status === 'asked' || o.status === 'making' || o.status === 'sent');
    const one = o => {
      const no = `No. ${o.edition_no || '?'}${o.edition_n ? ` of ${o.edition_n}` : ''}`;
      const where = o.pickup ? `<b>Kept by you.</b> ${esc(o.ship_name || 'The collector')} takes it from you by hand; nothing is sent.` : `<b>Send it to</b><br>${esc(o.ship_name || '')}<br>${esc(o.address || '').replace(/\n/g, '<br>')}`;
      const acts = o.status === 'done' ? `<p class="small">${o.pickup ? 'Handed over' : 'Delivered'}. The collector has been told.</p>`
        : o.status === 'declined' ? '<p class="small">Declined.</p>'
        : o.pickup ? `<form method="post" action="${base}/prints/${o.id}" class="pe-o-f"><input type="hidden" name="do" value="handed"><label><span>The number on the print</span><input name="no" inputmode="numeric" value="${o.edition_no || ''}" size="3"></label><button class="buy-btn">It is in their hands</button></form>`
        : o.status === 'sent' ? `<form method="post" action="${base}/prints/${o.id}" class="pe-o-f"><input type="hidden" name="do" value="delivered"><button class="buy-btn">It has arrived</button></form>`
        : `<form method="post" action="${base}/prints/${o.id}" class="pe-o-f"><input type="hidden" name="do" value="sent"><label><span>The number on the print</span><input name="no" inputmode="numeric" value="${o.edition_no || ''}" size="3"></label><label><span>Tracking, if any</span><input name="tracking" maxlength="80" autocomplete="off"></label><button class="buy-btn">It is on its way</button></form>`;
      return `<li class="pe-o-r"><p><b>${esc(o.size || '')}</b>${o.paper ? `, ${esc(o.paper)}` : ''}${o.framed ? ', framed' : ''} · <b>${esc(no)}</b> · ${esc(day(o.paid_at))}</p><p class="small">In pencil: ${esc(no.replace(/^No\. /, '').replace(' of ', '/'))}, and your signature.</p><p>${where}</p><p class="small">${moneyLine(o, m)}</p>${acts}</li>`;
    };
    return `<h2 id="prints">Prints to hand over or send${open.length ? ` (${open.length})` : ''}</h2><ul class="pe-o-l">${rows.map(one).join('')}</ul>`;
  }
  // From the few orders waiting with makers, never from the maker's works (a museum holds 60,000): CROSS JOIN keeps SQLite's order.
  app.locals.printsToSend = m => { try { return db.prepare("SELECT COUNT(*) n, MIN(w.slug) slug FROM print_orders o CROSS JOIN works w WHERE w.id=o.work_id AND w.maker_id=? AND o.by_maker=1 AND o.paid=1 AND o.status IN ('asked','making')").get(m.id); } catch (e) { return { n: 0 }; } };
  function recordBlock(w, base) {
    const rows = allOf(w).map(e => ({ ...e, sold: soldOf(e) }));
    const m = mk(w); const desk = base.startsWith('/account');
    const ok = meets(w, 'print'), lst = listed(R.parse(w.rules), 'print', w);
    return `${printsDesk(w, base, m)}<h2 id="editions">The print editions</h2><section class="pe-rec">
<p class="note">${ok ? '' : 'The master is under the print standard (24 MP), so the house’s print room cannot make this one; a print you make yourself, or one you have already, can be offered now. '}${!ok && rows.some(r => madeBy(r) === 'house') ? `${rows.filter(r => madeBy(r) === 'house').map(r => esc(r.label)).join(', ')}: set to the house’s print room, so not offered. Choose who makes it, and save. ` : ''}${lst ? '' : "'On a wall' is not listed for this work in its terms; list it to sell prints. "}${rows.length ? `${rows.length} size${rows.length === 1 ? '' : 's'}; ${rows.reduce((a, r) => a + r.sold, 0)} sold.` : 'No editions yet.'}</p>
${rows.length ? `<table class="tbl pe-t"><tr><th>Size</th><th>Long edge</th><th>Paper</th><th>Edition</th><th>Price</th><th>Framed +</th><th>Who makes it</th><th>Sold</th><th>On</th><th></th></tr>${rows.map(e => `<tr><form method="post" action="${base}/editions"><input type="hidden" name="id" value="${e.id}"><td data-l="Size, inches"><input name="label" value="${esc(e.label)}" size="8"></td><td data-l="Long edge, inches"><input name="long_in" value="${e.long_in || ''}" size="4"></td><td data-l="Paper" class="pe-t-w"><input name="paper" value="${esc(e.paper || '')}" size="18"></td><td data-l="Edition of"><input name="edition_n" value="${e.edition_n}" size="3"></td><td data-l="Price, $" class="pe-t-m">$<input name="price" value="${(e.price_cents / 100).toFixed(0)}" size="6"></td><td data-l="Framed, + $" class="pe-t-m">$<input name="framed" value="${e.framed_cents ? (e.framed_cents / 100).toFixed(0) : ''}" size="5"></td><td data-l="Who makes it" class="pe-t-w">${madeSelect(madeBy(e), false, ok || !desk)}</td><td data-l="Sold">${e.sold} of ${e.edition_n}</td><td data-l="Offered" class="pe-t-on"><input type="checkbox" name="active" value="1"${e.active ? ' checked' : ''}></td><td><button class="link">Save</button></td></form></tr>`).join('')}</table>` : ''}
<form method="post" action="${base}/editions" class="pe-new"><input type="hidden" name="new" value="1"><p class="k">A print to sell</p><label><span>Size, inches</span><input name="label" placeholder="16 × 24" size="8" required></label><label><span>Paper</span><input name="paper" placeholder="Hahnemühle Photo Rag" size="18"></label><label><span>Edition of</span><input name="edition_n" inputmode="numeric" placeholder="12" size="3"></label><label><span>Your price, $</span><input name="price" inputmode="decimal" placeholder="300" size="6" required></label><label class="pe-new-w"><span>Who makes it</span>${madeSelect(null, desk, ok || !desk)}</label><input type="hidden" name="long_in" value=""><button class="buy-btn">Offer this print</button></form>
<form method="post" action="${base}/editions" class="inline"><input type="hidden" name="open" value="1"><button class="link">${rows.length ? 'Add the house\'s sizes' : 'Or open editions with the house\'s sizes'}</button> <span class="small">11 × 14 $250 · 16 × 24 $650 · 24 × 36 $1,400, editions of 12 (8 for the largest), framed +$150/$300/$450. Drafts: set your own.</span></form>
${rows.some(r => r.sold) ? '<p class="small">Once a print of a size has sold, its edition can stay or be made smaller, down to what is sold, never larger; its price and its framed price can stay or rise, never fall.</p>' : ''}
${rows.length ? `<p class="small"><a href="/w/${esc(w.slug)}#print">See it as a collector does</a></p>` : ''}</section>`;
  }
  app.locals.editionsBlock = recordBlock;
  const save = (w, body, by) => {
    const made = ['maker', 'hand', 'house'].includes(body.made_by) ? body.made_by : (by === 'studio' ? 'house' : 'maker'); // (#193) a maker's own editions are theirs to make unless they say otherwise
    const noHouse = by !== 'studio' && made === 'house' && !meets(w, 'print'); // (#223) the print room cannot make it: a maker is told, nothing is saved. The Studio may still set a size ahead of a larger master; its desk says it is not offered.
    if (body.open === '1') { if (noHouse) return 'editionhouse'; const have = allOf(w).map(e => e.label); let i = allOf(w).length; for (const d of EDITION_DEFAULTS) if (!have.includes(d.label)) db.prepare('INSERT INTO print_editions (work_id, label, long_in, paper, edition_n, price_cents, framed_cents, sort, made_by) VALUES (?,?,?,?,?,?,?,?,?)').run(w.id, d.label, d.long_in, d.paper, d.edition_n, d.price_cents, d.framed_cents, i++, made); return 'editions'; }
    const cents = v => Math.round(parseFloat(String(v || '').replace(/[$,]/g, '')) * 100);
    const label = String(body.label || '').trim().slice(0, 40), long_in = parseFloat(body.long_in) || null, paper = String(body.paper || '').trim().slice(0, 80) || null, edition_n = Math.max(1, Math.min(1000, parseInt(body.edition_n, 10) || 12)), price = cents(body.price), framed = body.framed ? cents(body.framed) : null;
    if (body.new === '1') { if (!label || !(price > 0)) return 'editioncheck'; if (noHouse) return 'editionhouse'; db.prepare('INSERT INTO print_editions (work_id, label, long_in, paper, edition_n, price_cents, framed_cents, sort, made_by) VALUES (?,?,?,?,?,?,?,?,?)').run(w.id, label, long_in || (parseFloat(String(label).split(/[×x]/i).pop()) || null), paper, edition_n, price, framed, allOf(w).length, made); return 'editions'; }
    const e = db.prepare('SELECT * FROM print_editions WHERE id=? AND work_id=?').get(+body.id, w.id); if (!e) return 'editioncheck';
    if (!label || !(price > 0)) return 'editioncheck';
    if (noHouse && body.made_by && madeBy(e) !== 'house') return 'editionhouse'; // a size already the print room's is left as it was
    // (#165) The trade's rules: with a sale, the edition may stay or come down to what is sold, never go up; its price
    // and its framed price may stay or rise, never fall. The same for the maker and the Studio.
    const sold = soldOf(e), n = TR.size(e.edition_n, edition_n, sold), p = TR.price(e.price_cents, price, sold), f = TR.price(e.framed_cents, framed, sold);
    db.prepare('UPDATE print_editions SET label=?, long_in=?, paper=?, edition_n=?, price_cents=?, framed_cents=?, active=?, made_by=? WHERE id=?').run(label, long_in, paper, n, p, f, body.active === '1' ? 1 : 0, body.made_by ? made : e.made_by, e.id);
    if (n !== e.edition_n) changed.push({ edition: e.label, from: e.edition_n, to: n });
    return sold && (n !== edition_n || p !== price || f !== framed) ? 'editionheld' : 'editions';
  };
  let changed = [];
  // One save changes one size at most; a change of size goes on the register with what it was and what it is.
  const saved = (w, body, by) => { changed = []; const ok = save(w, body, by); ledger.append(db, 'work.editions', w.slug, changed.length ? { by, ...changed[0] } : { by }); return ok; };
  app.post('/studio/works/:slug/editions', studioOnly, (req, res) => { const w = q.work.get(req.params.slug); if (!w) return res.sendStatus(404); const ok = saved(w, req.body || {}, 'studio'); res.redirect(`/studio/works/${encodeURIComponent(w.slug)}?ok=${ok}#editions`); });
  app.post('/account/works/:slug/editions', (req, res) => { const m = makerOf(req); if (!m) return res.sendStatus(401); const w = db.prepare('SELECT * FROM works WHERE slug=? AND maker_id=?').get(req.params.slug, m.id); if (!w) return res.sendStatus(404); const ok = saved(w, req.body || {}, m.handle); res.redirect(`/account/works/${encodeURIComponent(w.slug)}?ok=${ok}#editions`); });

  // (#193) The maker moves a print they make or hold: handed over (taken by hand), sent (with the number on the print and
  // any tracking), arrived. The collector is told by letter and notice; the register records each step. The Studio may
  // do the same from the work's record. The number on the print may be set while it is still in the maker's hands: any
  // number of the edition no other sold print carries.
  const movePrint = (w, req, res, base, by) => {
    const o = db.prepare("SELECT o.*, l.ref, l.buyer_id AS lb, l.rights, l.id AS lid FROM print_orders o JOIN licenses l ON l.id=o.license_id WHERE o.id=? AND o.work_id=? AND o.by_maker=1 AND o.paid=1").get(+req.params.id, w.id);
    if (!o) return res.sendStatus(404);
    const b = req.body || {}; const d = String(b.do || '');
    const to = { handed: o.pickup && ['asked', 'making'].includes(o.status) ? 'done' : null, sent: !o.pickup && ['asked', 'making'].includes(o.status) ? 'sent' : null, delivered: !o.pickup && o.status === 'sent' ? 'done' : null }[d];
    if (!to) return res.redirect(`${base}?ok=printmoved#prints`);
    const ed = o.edition_id ? db.prepare('SELECT * FROM print_editions WHERE id=?').get(o.edition_id) : null;
    const want = parseInt(b.no, 10);
    if (d !== 'delivered' && ed && want && want !== o.edition_no) {
      if (want < 1 || want > ed.edition_n || db.prepare("SELECT 1 FROM print_orders WHERE edition_id=? AND edition_no=? AND paid=1 AND status<>'declined' AND id<>?").get(ed.id, want, o.id)) return res.redirect(`${base}?ok=printno#prints`);
      db.prepare('UPDATE print_orders SET edition_no=? WHERE id=?').run(want, o.id);
      try { const t = JSON.parse(o.rights || '{}'); if (t.print) { t.print.no = want; db.prepare('UPDATE licenses SET rights=? WHERE id=?').run(JSON.stringify(t), o.lid); } } catch (e) { /* the terms stay */ }
      ledger.append(db, 'print.numbered', w.slug, { ref: o.ref, from: o.edition_no, no: want, of: ed.edition_n, by });
      o.edition_no = want;
    }
    const tracking = String(b.tracking || '').trim().slice(0, 80);
    if (!db.prepare('UPDATE print_orders SET status=?, note=? WHERE id=? AND status=?').run(to, tracking ? [o.note, `Tracking ${tracking}`].filter(Boolean).join(' · ') : o.note, o.id, o.status).changes) return res.redirect(`${base}#prints`);
    ledger.append(db, d === 'handed' ? 'print.handed' : d === 'sent' ? 'print.sent' : 'print.delivered', d === 'delivered' ? w.slug : o.ref, { ref: o.ref, no: o.edition_no, by });
    const m = mk(w); const title = tidy(w.title); const no = `No. ${o.edition_no}${ed ? ` of ${ed.edition_n}` : ''}`;
    const words = { handed: `is in your hands. ${m.name} handed it over; it is ${no}, and its papers are with your piece.`, sent: `is on its way to you from ${m.name}${tracking ? `. Tracking: ${tracking}` : ''}. It is ${no}.`, delivered: `has arrived, ${m.name} tells us. Record it on your piece so it stays with the number.` }[d];
    if (o.email && X.mail) { try { Promise.resolve(X.mail.send({ to: o.email, subject: `Your print of ${title}`, text: `Your print of ${title} (${o.size || ''}${o.paper ? `, ${o.paper}` : ''}) ${words}\n\nYour piece: ${C.base}/yours/p/${o.ref}\n\nWatermark` })).catch(() => {}); } catch (e) { /* quiet */ } }
    const nf = notify || app.locals.notify; if (nf && o.lb) { try { nf.tell({ buyer_id: o.lb, kind: 'print', slug: w.slug, href: `/yours/p/${o.ref}`, title: `Your print of ${title}`, body: words }); } catch (e) { /* quiet */ } }
    res.redirect(`${base}?ok=print${d}#prints`);
  };
  app.post('/account/works/:slug/prints/:id', (req, res) => { const m = makerOf(req); if (!m) return res.sendStatus(401); const w = db.prepare('SELECT * FROM works WHERE slug=? AND maker_id=?').get(req.params.slug, m.id); if (!w) return res.sendStatus(404); movePrint(w, req, res, `/account/works/${encodeURIComponent(w.slug)}`, m.handle); });
  app.post('/studio/works/:slug/prints/:id', studioOnly, (req, res) => { const w = q.work.get(req.params.slug); if (!w) return res.sendStatus(404); movePrint(w, req, res, `/studio/works/${encodeURIComponent(w.slug)}`, 'studio'); });

  // ---- the show: wall labels, and the desk of what sold
  const hangOf = id => db.prepare('SELECT * FROM hangs WHERE id=?').get(+id);
  const hangWorks = h => db.prepare('SELECT w.*, hw.pos, hw.note FROM hang_works hw JOIN works w ON w.id=hw.work_id WHERE hw.hang_id=? ORDER BY hw.pos, w.id').all(h.id);
  const curates = (req, h) => { if (isStudio(req)) return true; const b = buyerOf(req); return !!(b && h.buyer_id === b.id); };
  app.get('/hang/:id/labels', (req, res) => {
    const h = hangOf(req.params.id); if (!h || !curates(req, h)) return res.sendStatus(404);
    const works = hangWorks(h).filter(w => w.status === 'held');
    const labels = works.map(w => { const m = mk(w); const eds = canSell(w, m) ? forWork(w) : []; const yr = (w.taken_at || '').slice(0, 4); const sold = eds.length && eds.every(e => !e.left);
      const url = `${C.base}/w/${w.slug}?show=${encodeURIComponent(h.slug)}`;
      return `<div class="wl" data-url="${esc(url)}"><div class="wl-q">${qr.svg(url, { size: 150 })}</div><div class="wl-t"><h2>${esc(tidy(w.title))}</h2><p class="wl-m">${esc(m.name)}${yr ? `, ${esc(yr)}` : ''}${w.place ? ` · ${esc(w.place)}` : ''}</p><p class="wl-md">${esc(w.medium || 'Archival pigment print')}${eds.length ? ` on ${esc(eds[0].paper || 'Hahnemühle Photo Rag')}` : ''}</p>
${eds.length ? `<ul class="wl-e">${eds.map(e => `<li><b>${esc(e.label)} in</b> · edition of ${e.edition_n} · ${money(e.price_cents)}${e.left ? (e.left < e.edition_n ? ` · ${e.left} remain` : '') : ' · <i>sold</i>'}</li>`).join('')}</ul>` : `<p class="wl-e">Collect it on Watermark</p>`}
<p class="wl-u">${esc(C.base.replace(/^https?:\/\//, ''))}/w/${esc(w.slug)}${sold ? ' <span class="wl-dot" title="Sold"></span>' : ''}</p></div></div>`; }).join('');
    res.send(`<!doctype html><html><head><meta charset="utf-8"><title>Wall labels · ${esc(h.title)}</title><style>
body{font-family:Georgia,'Times New Roman',serif;color:#0b0a09;margin:0;background:#fff}.wl{display:grid;grid-template-columns:150px 1fr;gap:18px;width:5.5in;height:3.4in;padding:.3in;box-sizing:border-box;border:1px solid #ddd;break-inside:avoid;page-break-inside:avoid;margin:0 0 .25in}.wl-q svg{width:150px;height:150px}.wl h2{font:400 20px/1.15 Georgia,serif;margin:0 0 4px}.wl-m{margin:0 0 2px;font-size:13px}.wl-md{margin:0 0 8px;font-size:12px;color:#555;font-style:italic}.wl-e{list-style:none;padding:0;margin:0 0 8px;font:12px/1.5 Helvetica,Arial,sans-serif}.wl-e i{color:#a0323a;font-style:normal}.wl-u{font:11px Helvetica,Arial,sans-serif;color:#666;margin:0}.wl-dot{display:inline-block;width:9px;height:9px;border-radius:50%;background:#c0272d;vertical-align:middle;margin-left:6px}
.top{font:13px Helvetica,Arial,sans-serif;padding:14px 20px;border-bottom:1px solid #ddd;display:flex;gap:16px;align-items:center}.top a{color:#0b0a09}.sheet{padding:.4in;display:grid;grid-template-columns:1fr 1fr;gap:.25in}@media print{.top{display:none}.sheet{padding:0;gap:.2in}@page{margin:.4in}}
</style></head><body><div class="top"><b>Wall labels · ${esc(h.title)}</b><span>${works.length} works · 5.5 × 3.4 in each, two to a letter sheet; the QR opens the work with the show remembered, so each sale is the show's.</span><a href="/hang/${h.id}/sales">What sold</a><a href="javascript:print()">Print</a></div><div class="sheet">${labels}</div></body></html>`);
  });
  const salesOf = h => db.prepare(`SELECT l.ref, l.price_cents, l.starts_at, l.licensee_name, l.licensee_email, l.rights, w.title, w.slug, u.key AS use_key, u.name AS use_name, po.id AS order_id, po.size, po.paper, po.framed, po.pickup, po.ship_name, po.address, po.status AS order_status, po.edition_no, po.note AS order_note
    FROM licenses l JOIN works w ON w.id=l.work_id JOIN uses u ON u.id=l.use_id LEFT JOIN print_orders po ON po.license_id=l.id AND po.kind='edition' WHERE l.via=? AND l.status IN ('active','expired') AND l.price_cents>0 ORDER BY l.starts_at DESC`).all(`hang:${h.id}`);
  app.get('/hang/:id/sales', (req, res) => {
    const h = hangOf(req.params.id); if (!h || !curates(req, h)) return res.sendStatus(404);
    const rows = salesOf(h); const total = rows.reduce((a, r) => a + (r.price_cents || 0), 0); const prints = rows.filter(r => r.order_id);
    res.send(V.layout({ title: `What sold · ${h.title} · Watermark`, path: '/hangs', body: `<section class="narrow op-l"><p class="k">The show</p><h1>${esc(h.title)}: what sold.</h1>
<p class="lede">${rows.length} sale${rows.length === 1 ? '' : 's'} through this show, ${money(total)} in all; ${prints.length} print${prints.length === 1 ? '' : 's'} (${prints.filter(r => r.pickup).length} taken home, ${prints.filter(r => !r.pickup).length} to send). <a href="/hang/${h.id}/sales.csv">The packing list (CSV)</a> · <a href="/hang/${h.id}/labels">Wall labels</a>${isStudio(req) ? ' · <a href="/studio/prints">The print room</a>' : ''}</p>
${rows.length ? `<table class="tbl"><tr><th>When</th><th>Work</th><th>What</th><th>Who</th><th>Where</th><th>Paid</th><th>State</th></tr>${rows.map(r => `<tr><td>${esc(String(r.starts_at || '').slice(0, 16).replace('T', ' '))}</td><td><a href="/w/${esc(r.slug)}">${esc(tidy(r.title))}</a></td><td>${r.order_id ? `Print ${esc(r.size)}${r.edition_no ? `, No. ${r.edition_no}` : ''}${r.framed ? ', framed' : ''}` : esc(r.use_name)}</td><td>${esc(r.ship_name || r.licensee_name || '')}<br><small>${esc(r.licensee_email || '')}</small></td><td>${r.order_id ? (r.pickup ? '<b>Taken home</b>' : esc(r.address || '').replace(/\n/g, '<br>')) : ''}</td><td>${money(r.price_cents)}</td><td>${r.order_id ? esc(r.order_status) : 'granted'}</td></tr>`).join('')}</table>` : '<p class="hd-calm">Nothing sold through the show yet. The wall labels carry the QR that makes a sale the show\'s.</p>'}</section>` }));
  });
  app.get('/hang/:id/sales.csv', (req, res) => {
    const h = hangOf(req.params.id); if (!h || !curates(req, h)) return res.sendStatus(404);
    const rows = salesOf(h); const c = v => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
    res.type('text/csv').set('Content-Disposition', `attachment; filename="${h.slug}-sales.csv"`).send(['when,work,what,edition_no,framed,how,name,email,address,paid,state,ref'].concat(rows.map(r => [r.starts_at, tidy(r.title), r.order_id ? `Print ${r.size}` : r.use_name, r.edition_no || '', r.framed ? 'framed' : '', r.order_id ? (r.pickup ? 'pickup' : 'ship') : '', r.ship_name || r.licensee_name, r.licensee_email, (r.address || '').replace(/\n/g, ', '), (r.price_cents / 100).toFixed(2), r.order_status || 'granted', r.ref].map(c).join(','))).join('\n'));
  });
  // Under each work on a show's page: what remains.
  app.locals.editionLine = w => { const m = mk(w); if (!canSell(w, m)) return ''; const eds = forWork(w); if (!eds.length) return ''; const left = eds.reduce((a, e) => a + e.left, 0); const from = Math.min(...eds.map(e => e.price_cents)); return left ? `<span class="hg-ed">Prints from ${money(from)} · ${left} remain</span>` : '<span class="hg-ed hg-sold">Prints sold</span>'; };
  return { forWork, canSell, block, onGrant };
}
const HOUSE_NO = 'The house’s print room needs a master of 24 MP or more, and this one is smaller. Offer a print you make yourself, or one you have already; or bring a larger master and choose the print room then.';
module.exports = { mountEditions, EDITION_DEFAULTS, HOUSE_NO };
