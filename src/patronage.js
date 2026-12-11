// Patronage, the Medici way: anyone can keep a maker working, monthly or once.
// Patrons come closer to the work, never to the person: their name on the maker's wall, a mark on
// their own collection, their name in the credits of new series, and for the Medici a signed print.
// Levels and prices are drafts until Will confirms them. 85% to the maker, as with everything else.
const LEVELS = [
  { key: 'friend', name: 'Friend', cents: 1000, gives: 'Your name on the wall of patrons, and the patron’s mark on your gallery.' },
  { key: 'patron', name: 'Patron', cents: 5000, gives: 'All of that, and your name in the credits of every new series: made possible by its patrons.' },
  { key: 'benefactor', name: 'Benefactor', cents: 25000, gives: 'All of that, and each year a signed print, chosen with the maker.' },
  // The Medici: a name on the work, not a subscription. Monthly or once a year. Above it, the maker takes letters.
  { key: 'medici', name: 'Medici', cents: 250000, year: 2500000, gives: 'All of that, your name at the head of the wall, and a photograph made in your name each year, where you choose.' },
];
const ONCE = [2000, 5000, 10000];

function mountPatronage(app, { db, C, stripe, maker, slugify, buyerOf, setBuyer, ledger, V }) {
  db.exec(`CREATE TABLE IF NOT EXISTS patrons (id INTEGER PRIMARY KEY, maker_id INTEGER NOT NULL, buyer_id INTEGER, level TEXT NOT NULL,
    amount_cents INTEGER NOT NULL, recurring INTEGER NOT NULL DEFAULT 1, status TEXT NOT NULL DEFAULT 'pending', name TEXT, public INTEGER NOT NULL DEFAULT 1,
    email TEXT, stripe_session TEXT, stripe_sub TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), started_at TEXT, ended_at TEXT)`);
  const slugOf = m => slugify(m.name);
  // Patronage pays the maker directly, so for now it is open only for the house's own maker; others once payouts exist.
  const makerBySlug = s => [maker, ...db.prepare('SELECT * FROM makers').all()].find(m => slugOf(m) === s || m.handle === s) || null;
  const open = m => !!(stripe && m && m.id === maker.id);
  const wall = m => db.prepare("SELECT name, level, started_at FROM patrons WHERE maker_id=? AND status IN ('active','ending') AND public=1 AND name IS NOT NULL ORDER BY CASE level WHEN 'medici' THEN 0 WHEN 'benefactor' THEN 1 WHEN 'patron' THEN 2 WHEN 'friend' THEN 3 ELSE 4 END, started_at").all(m.id);
  const count = m => db.prepare("SELECT COUNT(*) n FROM patrons WHERE maker_id=? AND status IN ('active','ending')").get(m.id).n;
  const credits = m => db.prepare("SELECT name FROM patrons WHERE maker_id=? AND status IN ('active','ending') AND public=1 AND name IS NOT NULL AND level IN ('patron','benefactor','medici') ORDER BY CASE level WHEN 'medici' THEN 0 WHEN 'benefactor' THEN 1 ELSE 2 END, started_at").all(m.id).map(p => p.name);
  const of = b => (b ? db.prepare("SELECT p.*, m.name AS maker_name FROM patrons p JOIN makers m ON m.id=p.maker_id WHERE p.buyer_id=? AND p.status IN ('active','ending') ORDER BY p.started_at").all(b.id) : []);

  // (9 Nov) A stranger's copy is kept a minute (app.js `minute`): the page reads up to 2,400 of the maker's works.
  const makerPageH = async (req, res) => {
    const m = makerBySlug(req.params.slug); if (!m) return res.sendStatus(404);
    if (app.locals.walk) app.locals.walk.set(res, `maker:${m.handle}`);
    const RG = require('./regard');
    const works = RG.byRegard(db, db.prepare(`SELECT ${app.locals.leanCols()} FROM works WHERE maker_id=? AND status='held' ORDER BY curated DESC, stars DESC, id DESC LIMIT ${Number(process.env.MAKER_PAGE_MAX || 2400)}`).all(m.id)); // (#76) id DESC: in the index's order (works_maker_best), no sort of the maker's whole archive; the page orders by regard, newest first among equals
    const years = RG.chronology(db, works);
    // Alongside their own work: what this maker collects, when their gallery is public.
    const mb = db.prepare('SELECT * FROM buyers WHERE (id=? OR (email IS NOT NULL AND lower(email)=lower(?))) AND public=1 ORDER BY CASE WHEN id=? THEN 0 ELSE 1 END LIMIT 1').get(m.buyer_id || 0, m.email || '', m.buyer_id || 0);
    const collects = mb ? { code: mb.code, n: db.prepare("SELECT COUNT(*) n FROM licenses l JOIN works w ON w.id=l.work_id WHERE l.buyer_id=? AND l.collector_no IS NOT NULL AND l.status='active' AND w.maker_id<>? AND w.status='held'").get(mb.id, m.id).n,
      works: db.prepare("SELECT w.slug, w.title, w.width, w.height, l.collector_no, mk.name AS maker, mk.handle FROM licenses l JOIN works w ON w.id=l.work_id JOIN makers mk ON mk.id=w.maker_id WHERE l.buyer_id=? AND l.collector_no IS NOT NULL AND l.status='active' AND w.maker_id<>? AND w.status='held' ORDER BY l.id DESC LIMIT 8").all(mb.id, m.id) } : null;
    const collectors = db.prepare("SELECT COUNT(DISTINCT l.buyer_id) n FROM licenses l JOIN works w ON w.id=l.work_id WHERE w.maker_id=? AND l.collector_no IS NOT NULL AND l.status IN ('active','expired')").get(m.id).n;
    const series = require('./series').filter(s => s.maker === m.name);
    const stories = app.locals.storiesBy ? await app.locals.storiesBy(m) : [];
    const lines = db.prepare("SELECT n.body, n.name, n.at, w.slug, w.title FROM notes n JOIN works w ON w.id=n.work_id WHERE w.maker_id=? AND n.removed_at IS NULL AND w.status='held' ORDER BY CASE WHEN n.seen_at IS NULL THEN 1 ELSE 0 END, n.id DESC LIMIT 3").all(m.id);
    const ap = db.prepare('SELECT COUNT(*) n FROM applause a JOIN works w ON w.id=a.work_id WHERE w.maker_id=?').get(m.id).n;
    // The maker's front page as shelves (25 Oct): sort by ?sort=; books, records, shows and stories as rows.
    const sort = ['regarded', 'newest', 'year', 'place'].includes(String(req.query.sort)) ? String(req.query.sort) : 'regarded';
    let rowsHtml = null;
    try {
      const texts = app.locals.press ? (() => { const sh = app.locals.press.shelves(m); return [...sh.books, ...sh.writing]; })() : [];
      const records = (() => { try { return db.prepare("SELECT slug, title, performer, composer, cover_slug, cover_url, at FROM recordings WHERE source='maker' AND maker_id=? AND status IN ('playing','shelved') ORDER BY id DESC LIMIT 12").all(m.id); } catch (e) { return []; } })();
      const hangs = (() => { try { return db.prepare("SELECT h.id, h.slug, h.title, h.venue, h.opens_at, b.code, (SELECT w.slug FROM hang_works hw JOIN works w ON w.id=hw.work_id WHERE hw.hang_id=h.id AND w.status='held' ORDER BY hw.pos LIMIT 1) AS cover FROM hangs h JOIN buyers b ON b.id=h.buyer_id WHERE h.public=1 AND EXISTS (SELECT 1 FROM hang_works hw JOIN works w ON w.id=hw.work_id WHERE hw.hang_id=h.id AND w.maker_id=?) ORDER BY h.id DESC LIMIT 12").all(m.id).map(h => ({ ...h, href: `/g/${h.code}/hang/${h.slug}`, line: h.opens_at ? `A show${h.venue ? ' · ' + h.venue : ''}` : 'A wall' })); } catch (e) { return []; } })();
      if (app.locals.rows && app.locals.rows.maker) rowsHtml = app.locals.rows.maker(req, { m, works, sort, years, texts, records, series, stories, collects, hangs });
    } catch (e) { console.error('[maker rows]', e.message); rowsHtml = null; }
    if (m.kind === 'company' && app.locals.companies) rowsHtml = app.locals.companies.page(m) || rowsHtml; // a company's page is its rooms
    // (#248) On a phone the page opens as a short header and a grid of squares (src/grid.js); all of the page below stays, behind About.
    let grid = '';
    try {
      const G = app.locals.grid, cap = Number(process.env.MAKER_PAGE_MAX || 2400);
      if (G && works.length && !['company', 'printer'].includes(String(m.kind || ''))) {
        const n = works.length < cap ? works.length : Number(db.prepare("SELECT COUNT(*) n FROM works WHERE maker_id=? AND status='held'").get(m.id).n); // a museum's count is read from the index (works_maker_best), once a minute for strangers
        const top = works.find(w => w.curated) || works[0];
        grid = G.head({ kind: 'maker', id: m.id, slug: slugOf(m), name: m.name, n, img: m.portrait ? `/portrait/${m.handle}` : `/img/${top.slug}/thumb`, round: !!m.portrait, follow: app.locals.museums ? app.locals.museums.button('maker:' + m.id) : '',
          line: V.esc([m.kind === 'institution' ? null : m.kind === 'gallery' ? 'Gallery' : m.estate_at ? 'Estate' : 'Artist', m.place].filter(Boolean).join(' · ')),
          // (4 Dec) A living maker's page, on a phone: one photograph whole under the name, one sentence of theirs, and the work in its own proportions.
          ...((!m.kind || m.kind === 'maker') ? { whole: true, lead: (app.locals.makerForm && app.locals.makerForm.leadOf(m)) || true, say: app.locals.makerForm ? app.locals.makerForm.lineOf(m) : '', commission: `/commission?to=${encodeURIComponent(m.handle)}`, second: 'Catalogue', extra: app.locals.albumEvents ? app.locals.albumEvents.strip(m, 'top') : '' } : {}) });
      }
    } catch (e) { console.error('[maker grid]', e.message); grid = ''; }
    res.send(V.makerPage({ form: app.locals.makerForm ? app.locals.makerForm.sheet(m, { slug: slugOf(m), n: works.length }) : '', grid, events: app.locals.albumEvents ? app.locals.albumEvents.strip(m) : '', onview: app.locals.onview ? app.locals.onview.strip(m, req) : '', rowsHtml, follow: app.locals.museums ? app.locals.museums.button('maker:' + m.id) : '', press: app.locals.press ? app.locals.press.block(m) : '', museum: (app.locals.institutions ? app.locals.institutions.museumStrip(m) : '') + (app.locals.companies ? app.locals.companies.strip(m) : '') + (app.locals.sitting ? app.locals.sitting.section(m, req) : ''), keys: app.locals.keys ? app.locals.keys.ofMaker(m) : [], rep: (() => { const G = app.locals.galleries; if (!G) return null; if (m.kind === 'gallery') { const b = G.galleryBuyer(m); return { artists: G.artists(m).filter(a => a.status === 'on'), shows: G.shows(m).filter(h => h.public).map(h => ({ ...h, href: `/g/${b.code}/hang/${h.slug}` })) }; } const r = G.galleryOf(m.id); return r ? { by: { name: r.gallery, handle: r.gallery_handle } } : null; })(), edit: require('./regard').editCounts(db, m.id), /* (#76) the page says only "shows n of held": two counts, not every work's regard */ introduced: app.locals.introductions ? app.locals.introductions.whoIntroduced(m.introduced_by) : null, m, slug: slugOf(m), works, collectors, patrons: count(m), wall: wall(m), series, levels: LEVELS, once: ONCE, open: open(m), mine: of(buyerOf(req)).filter(p => p.maker_id === m.id), stories, lines, applause: ap, years, collects }));
  };
  app.get('/m/:slug', (req, res, next) => { try { const m0 = makerBySlug(req.params.slug); if (m0 && app.locals.walk) app.locals.walk.set(res, `maker:${m0.handle}`); } catch (e) { /* the walk is a nicety */ } return (app.locals.minute && !req.query.ok ? app.locals.minute(makerPageH) : makerPageH)(req, res, next); });

  app.post('/m/:slug/patron', async (req, res) => {
    const m = makerBySlug(req.params.slug); if (!open(m)) return res.redirect(`/m/${req.params.slug}`);
    const x = req.body || {};
    const lv = LEVELS.find(l => l.key === x.level);
    const yearly = !!(lv && lv.year && x.interval === 'year');
    const onceCents = !lv ? Math.round(Number(String(x.once || x.amount || '').replace(/[^0-9.]/g, ''))) * 100 : 0;
    if (!lv && !(onceCents >= 500 && onceCents <= 1000000)) return res.redirect(`/m/${slugOf(m)}#patron`);
    const amount = lv ? (yearly ? lv.year : lv.cents) : onceCents;
    const b = buyerOf(req);
    const id = db.prepare('INSERT INTO patrons (maker_id, buyer_id, level, amount_cents, recurring) VALUES (?,?,?,?,?)').run(m.id, b ? b.id : null, lv ? lv.key : 'once', amount, lv ? 1 : 0).lastInsertRowid;
    const name = lv ? `Patron of ${m.name}: ${lv.name}` : `In support of ${m.name}`;
    try {
      const s = await stripe.checkout.sessions.create({
        mode: lv ? 'subscription' : 'payment', submit_type: lv ? undefined : 'donate',
        line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: amount, ...(lv ? { recurring: { interval: yearly ? 'year' : 'month' } } : {}), product_data: { name, description: lv ? `${lv.gives} 85% goes to ${m.name}. End it any time from Yours on Watermark.` : `Thank you. 85% goes to ${m.name}.` } } }],
        ...(b && b.customer ? { customer: b.customer } : lv ? {} : { customer_creation: 'always' }),
        metadata: { patron: String(id) }, ...(lv ? { subscription_data: { metadata: { patron: String(id) } } } : {}),
        success_url: `${C.base}/patron/${id}/thanks?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${C.base}/m/${slugOf(m)}#patron`,
      });
      db.prepare('UPDATE patrons SET stripe_session=? WHERE id=?').run(s.id, id);
      res.redirect(303, s.url);
    } catch (e) { console.error('[patron]', e.message); db.prepare("DELETE FROM patrons WHERE id=? AND status='pending'").run(id); res.redirect(`/m/${slugOf(m)}?unavailable=1#patron`); }
  });

  // (6 Dec) A monthly patron is let into the maker's patrons' album (deliveries.js); let out when the last patronage they
  // hold with that maker has ended.
  const albums = () => app.locals.deliveries && app.locals.deliveries.patronsAlbum;
  function inAlbum(p) { try { const A = albums(); if (!A || !p || p.status !== 'active' || !p.email) return; const m = db.prepare('SELECT * FROM makers WHERE id=?').get(p.maker_id); if (m) A.admit(m, { name: p.name, email: p.email }); } catch (e) { console.error('[patron] album', e.message); } }
  function outOfAlbum(p) { try { const A = albums(); if (!A || !p || !p.email) return; const m = db.prepare('SELECT * FROM makers WHERE id=?').get(p.maker_id); if (!m) return; const still = db.prepare("SELECT 1 FROM patrons WHERE maker_id=? AND lower(email)=? AND status IN ('active','ending') AND id<>?").get(p.maker_id, String(p.email).toLowerCase(), p.id); A.release(m, p.email, !!still); } catch (e) { console.error('[patron] album', e.message); } }
  // Patrons who joined before the album existed are let in once the house is up (each is invited once; invite() knows).
  setImmediate(() => { try { if (!albums()) return; for (const p of db.prepare("SELECT * FROM patrons WHERE status IN ('active','ending') AND recurring = 1 AND email IS NOT NULL ORDER BY id LIMIT 500").all()) { const A = albums(); const m = db.prepare('SELECT * FROM makers WHERE id=?').get(p.maker_id); const d = m && A.of(m); if (d && db.prepare("SELECT 1 FROM delivery_members WHERE delivery_id=? AND lower(email)=? AND status='in'").get(d.id, String(p.email).toLowerCase())) continue; inAlbum({ ...p, status: 'active' }); } } catch (e) { console.error('[patron] album catch-up', e.message); } });
  function activate(id, s) {
    const p = db.prepare('SELECT * FROM patrons WHERE id=?').get(id); if (!p || p.status !== 'pending' || p.stripe_session !== s.id) return p;
    if (s.status !== 'complete' && s.payment_status !== 'paid') return p;
    const d = s.customer_details || {};
    if (!db.prepare("UPDATE patrons SET status=?, stripe_sub=?, email=COALESCE(?, email), name=COALESCE(name, ?), started_at=datetime('now') WHERE id=? AND status='pending'")
      .run(p.recurring ? 'active' : 'given', s.subscription || null, d.email || null, d.name || null, id).changes) return db.prepare('SELECT * FROM patrons WHERE id=?').get(id); // (#123) the claim: once, whichever copy of the website comes first
    ledger.append(db, p.recurring ? 'patron.joined' : 'patron.gave', `patron-${id}`, { maker: db.prepare('SELECT handle FROM makers WHERE id=?').get(p.maker_id).handle, level: p.level });
    const fresh = db.prepare('SELECT * FROM patrons WHERE id=?').get(id); inAlbum(fresh); return fresh;
  }
  app.locals.patronAlbum = { inAlbum, outOfAlbum };
  app.locals.patronEvent = event => {
    const o = event.data.object;
    if (event.type === 'checkout.session.completed' && o.metadata && o.metadata.patron) activate(Number(o.metadata.patron), o);
    if (event.type === 'customer.subscription.deleted' && o.metadata && o.metadata.patron) { const pid = Number(o.metadata.patron); db.prepare("UPDATE patrons SET status='ended', ended_at=datetime('now') WHERE id=?").run(pid); outOfAlbum(db.prepare('SELECT * FROM patrons WHERE id=?').get(pid)); }
  };

  app.get('/patron/:id/thanks', async (req, res) => {
    let p = db.prepare('SELECT * FROM patrons WHERE id=?').get(Number(req.params.id));
    if (!p || !req.query.session_id || p.stripe_session !== req.query.session_id) return res.redirect('/');
    if (p.status === 'pending' && stripe) { try { p = activate(p.id, await stripe.checkout.sessions.retrieve(req.query.session_id)); } catch (e) { /* show pending */ } }
    let b = buyerOf(req);
    if (p.status !== 'pending' && !p.buyer_id) {
      if (!b) { const s = await stripe.checkout.sessions.retrieve(req.query.session_id).catch(() => ({})); const nid = db.prepare('INSERT INTO buyers (customer, email) VALUES (?,?)').run(s.customer || '', p.email || null).lastInsertRowid; b = db.prepare('SELECT * FROM buyers WHERE id=?').get(nid); setBuyer(res, b); }
      db.prepare('UPDATE patrons SET buyer_id=? WHERE id=?').run(b.id, p.id); p = db.prepare('SELECT * FROM patrons WHERE id=?').get(p.id);
    }
    const m = db.prepare('SELECT * FROM makers WHERE id=?').get(p.maker_id);
    res.send(V.patronThanks({ p, m, slug: slugOf(m), level: LEVELS.find(l => l.key === p.level), own: !!(b && b.id === p.buyer_id), session: req.query.session_id }));
  });
  // The patron chooses how their name appears on the wall, or keeps it off.
  app.post('/patron/:id/name', (req, res) => {
    const p = db.prepare('SELECT * FROM patrons WHERE id=?').get(Number(req.params.id)), b = buyerOf(req), x = req.body || {};
    if (!p || !b || p.buyer_id !== b.id) return res.redirect('/yours');
    db.prepare('UPDATE patrons SET name=?, public=? WHERE id=?').run(String(x.name || '').trim().slice(0, 60) || null, x.public === '1' ? 1 : 0, p.id);
    const m = db.prepare('SELECT * FROM makers WHERE id=?').get(p.maker_id);
    res.redirect(`/m/${slugOf(m)}#wall`);
  });
  // Ending is one press; it runs to the end of the month already paid.
  app.post('/patron/:id/end', async (req, res) => {
    const p = db.prepare('SELECT * FROM patrons WHERE id=?').get(Number(req.params.id)), b = buyerOf(req);
    if (!p || !b || p.buyer_id !== b.id || p.status !== 'active' || !p.stripe_sub) return res.redirect('/yours');
    try { await stripe.subscriptions.update(p.stripe_sub, { cancel_at_period_end: true }); } catch (e) { return res.redirect('/yours?patron=error#patronage'); }
    db.prepare("UPDATE patrons SET status='ending' WHERE id=?").run(p.id);
    ledger.append(db, 'patron.ending', `patron-${p.id}`, {});
    res.redirect('/yours#patronage');
  });

  return { of, credits: m => credits(m || maker), slugOf, levels: LEVELS };
}

module.exports = { mountPatronage, LEVELS };
