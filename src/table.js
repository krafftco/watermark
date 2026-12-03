// The Library (Will, 25 Oct: "make working with your photos and work so much easier, in terms of mass selecting
// and publishing"; "world class"; "how would Adobe do it; this needs to take from Lightroom Classic and mobile").
// Lightroom's Library module, brought to the house: a Grid of the maker's work with a Loupe (E, space), flags
// before acts (P pick · X reject · U unflag), stars on the keys (1–5, 0), a filter bar (flags, stars, public or
// private, a word), selection by click, shift-click, ⌘-click and a marquee; on a phone a tap selects and a press
// then a drag sweeps; caps-lock auto-advance for culling; and one act for the whole selection: Publish (the picks,
// or the selection; the attestation asked once a visit), Make private, Stars, Place, Kind; every act through JSON,
// nothing reloads, the tiles repaint, a toast says what happened, Undo takes it back.
//   `works.flag` pick | reject | null. GET /account/table (the room), GET /account/table.json (the works),
//   POST /account/works/batch with json=1 (batch.js answers {ok, msg, works}), do=flag with flag=pick|reject|none.
function mountTable(app, { db, V, C, images, originalPath, makerOf, KINDS }) {
  const { esc, tidy } = V;
  if (!db.prepare("SELECT 1 FROM pragma_table_info('works') WHERE name='flag'").get()) db.exec('ALTER TABLE works ADD COLUMN flag TEXT');
  // How a work on the walls is holding up (31 Oct, Will: "look through what is published and make private some
  // non-performing, non-interesting photos"): the grade (the maker's stars, else Al's), what people did before it
  // (hats, bravos, the time they stood), whether it sold or is curated. Lowest first under 'Weakest on view'.
  const alScore = w => { try { const g = JSON.parse(w.al_grade || 'null'); return g && !g.refused ? +g.score || 0 : 0; } catch (e) { return 0; } };
  const merit = w => {
    if (w.curated) return 99; if (w.sold) return 50 + w.sold;
    const grade = w.stars || alScore(w) || 2.5;
    const per = w.seen ? (w.secs || 0) / w.seen : 0;
    const looked = w.seen >= 5 ? Math.min(1.5, per / 20) : 0.6;
    return Math.round((grade + Math.min(2, (w.hats || 0) * 0.5 + (w.bravos || 0) * 1.5) + looked) * 100) / 100;
  };
  // (#81, the scale gate) The Library read every work of the maker, with three whole-table counts joined in (stood,
  // applause, bravos grouped over every work in the house): for a museum of 60,000, a 17 MB page. Now the grid holds one
  // page (deskpage.PAGE, the newest by id, then laid out by date as before); the filters (flag, stars, public or private,
  // a word) and Older / Newer ask the house when the maker has more than a page (`paged`), and the per-work counts are
  // asked for the rows shown. A maker with a page or less sees what they saw.
  const DP = require('./deskpage');
  const filters = (q = {}) => {
    if (q.f === 'private' || q.f === 'weak') q = { ...q, pub: q.pub || q.f }; if (q.f === 'picks') q = { ...q, flag: q.flag || 'pick' }; // the desk's links (?f=)
    const conds = ["w.maker_id=?", "w.status IN ('held','hidden','restoring')"], args = [];
    const flag = String(q.flag || ''); if (flag === 'pick' || flag === 'reject') { conds.push('w.flag=?'); args.push(flag); } else if (flag === 'unflagged') conds.push("COALESCE(w.flag,'')=''");
    const st = Math.floor(Number(q.stars) || 0); if (st >= 1 && st <= 5) { conds.push('w.stars >= ?'); args.push(st); }
    const pub = String(q.pub || ''); if (pub === 'private') conds.push("w.status='hidden'"); else if (pub === 'public' || pub === 'weak') conds.push("w.status='held'");
    // (1 Dec, #272) One batch: the works that came in with one send (an import), whatever day they were made.
    const batch = Math.floor(Number(q.batch) || 0); if (batch > 0) { conds.push('w.slug IN (SELECT a.slug FROM arrivals a WHERE a.import_id=? AND a.slug IS NOT NULL)'); args.push(batch); }
    return { base: conds.join(' AND '), args };
  };
  // The Library's three places (#272): what just came in (batches), the archive (everything held), what is on view.
  const dayOf = d => { const t = new Date(String(d || '').replace(' ', 'T') + 'Z'); return isNaN(t) ? '' : t.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }); };
  const batchOf = (m, id) => { const n = Math.floor(Number(id) || 0); if (!(n > 0)) return null; return db.prepare("SELECT id, label, n, created_at FROM imports WHERE id=? AND maker_id=? AND purpose='work'").get(n, m.id) || null; };
  function batches(m) {
    const list = db.prepare("SELECT id, label, place, n, created_at, finished_at FROM imports WHERE maker_id=? AND purpose='work' ORDER BY id DESC LIMIT 24").all(m.id);
    if (!list.length) return [];
    const counts = db.prepare(`SELECT import_id, COUNT(DISTINCT slug) AS held, SUM(CASE WHEN status='failed' THEN 1 ELSE 0 END) AS failed FROM arrivals WHERE import_id IN (${list.map(() => '?').join(',')}) GROUP BY import_id`).all(...list.map(i => i.id));
    const by = new Map(counts.map(c => [c.import_id, c]));
    const strip = db.prepare("SELECT w.slug FROM works w WHERE w.slug IN (SELECT a.slug FROM arrivals a WHERE a.import_id=? AND a.slug IS NOT NULL) AND w.maker_id=? AND w.status IN ('held','hidden') ORDER BY w.id LIMIT 6"); // a frame sent twice is shown once
    return list.map(i => { const c = by.get(i.id) || {}; return { id: i.id, label: i.label || 'Unnamed', place: i.place || '', n: i.n || 0, held: Number(c.held) || 0, failed: Number(c.failed) || 0, day: dayOf(i.created_at), open: !i.finished_at, thumbs: strip.all(i.id, m.id).map(r => r.slug) }; });
  }
  const placesNav = (at, m) => `<nav class="lib-pl" aria-label="The Library’s places"><a href="/account/table?at=in"${at === 'in' ? ' aria-current="page"' : ''}>Just in</a><a href="/account/table"${at === '' ? ' aria-current="page"' : ''}>The archive</a><a href="/account/table?at=view"${at === 'view' ? ' aria-current="page"' : ''}>On view</a><a href="/account/series">Series</a></nav>`;
  const shape = (w, m) => ({ words: w.words || '', stand: m && app.locals.stands ? app.locals.stands.brief(w, m) : null, id: w.id, slug: w.slug, title: tidy(w.title), place: w.place || '', status: w.status === 'held' ? 'public' : w.status === 'hidden' ? 'private' : w.status, stars: w.stars || 0, curated: !!w.curated, flag: w.flag || null, kind: w.kind || 'photograph', w: w.width || 0, h: w.height || 0, at: (w.taken_at || w.created_at || '').slice(0, 10), taken: w.taken_at || null, accession: w.accession || '', sold: w.sold || 0, merit: merit(w), seen: w.seen || 0, hats: w.hats || 0, bravos: w.bravos || 0 });
  const COLS = `w.id, w.slug, w.title, w.place, w.status, w.stars, w.curated, w.flag, w.kind, w.width, w.height, w.taken_at, w.created_at, w.accession, w.seen_words AS words,
      (SELECT COUNT(*) FROM licenses l WHERE l.work_id=w.id AND l.status IN ('active','expired') AND l.price_cents>0) AS sold,
      w.al_grade, w.created_at AS arrived, ${require('./stands').COLS('w')},
      (SELECT COUNT(*) FROM stood s WHERE s.work_id=w.id) AS seen, (SELECT COALESCE(SUM(s.seconds),0) FROM stood s WHERE s.work_id=w.id) AS secs,
      (SELECT COUNT(*) FROM applause a WHERE a.work_id=w.id) AS hats, (SELECT COUNT(*) FROM bravos b WHERE b.work_id=w.id) AS bravos`;
  const byDate = (a, b) => String(b.taken_at || b.created_at || '').localeCompare(String(a.taken_at || a.created_at || '')) || b.id - a.id;
  const MADE = 'COALESCE(w.taken_at, w.created_at)';
  // (#301) A word finds a work by what is written on it, and, in a living maker's own archive, by what the house saw in
  // it (`works.seen_words`). A museum's desk keeps to the written words: its list is read through the search index, which does
  // not hold the seen words (a second index is the next step, with Find's).
  const wordCond = m => (m && m.kind === 'maker'
    ? { sql: `(${DP.WORDS} LIKE ? OR lower(coalesce(w.seen_words,'')) LIKE ?)`, args: t => [`%${t}%`, `%${t}%`] }
    : { sql: `${DP.WORDS} LIKE ?`, args: t => [`%${t}%`] });
  try { db.exec('CREATE INDEX IF NOT EXISTS works_maker_made ON works (maker_id, (COALESCE(taken_at, created_at)) DESC, id DESC)'); } catch (e) { console.error('[library] the index by day made was not laid:', e.message); } // (#286) the Library's order, read in order
  const cursor = v => { const x = String(v || ''), i = x.lastIndexOf('~'); if (i < 1) return null; const id = Math.floor(Number(x.slice(i + 1))), k = x.slice(0, i).slice(0, 40); return id > 0 && /^[0-9T:. Z+-]+$/.test(k) ? { k, id } : null; };
  const curOf = w => `${w.taken_at || w.created_at || ''}~${w.id}`;
  function byMade(m, f, at, q) {
    const conds = [f.base], args = [m.id, ...f.args];
    for (const t of at.toks) { const c = wordCond(m); conds.push(c.sql); args.push(...c.args(t)); }
    const after = cursor(q.after), before = after ? null : cursor(q.before);
    if (before) { conds.push(`(${MADE} < ? OR (${MADE} = ? AND w.id < ?))`); args.push(before.k, before.k, before.id); }
    if (after) { conds.push(`(${MADE} > ? OR (${MADE} = ? AND w.id > ?))`); args.push(after.k, after.k, after.id); }
    const rows = db.prepare(`SELECT ${COLS} FROM works w WHERE ${conds.join(' AND ')} ORDER BY ${MADE} ${after ? 'ASC' : 'DESC'}, w.id ${after ? 'ASC' : 'DESC'} LIMIT ${DP.PAGE + 1}`).all(...args);
    const more = rows.length > DP.PAGE; if (more) rows.length = DP.PAGE;
    if (after) rows.reverse();
    const first = rows[0], last = rows[rows.length - 1];
    return { rows, newer: first && (after ? more : !!before) ? curOf(first) : null, older: last && (after ? true : more) ? curOf(last) : null };
  }
  // One page of the maker's Library: { works, total, older, newer, paged }.
  function page(m, q = {}) {
    const f = filters(q), at = DP.where(q);
    // (2 Dec, #286) Date made is asked of the house across the whole archive, not laid over a page of what came in last:
    // the page is the 200 most recently made, and Older and Newer walk by the day made (a keyset on the day and the id).
    const made = q.o !== 'in' && !q.batch;
    let pg;
    if (made) pg = byMade(m, f, at, q);
    else if (at.toks.length && m.kind === 'maker') { const c = wordCond(m); pg = DP.page(db, { cols: COLS, base: [f.base, ...at.toks.map(() => c.sql)].join(' AND '), params: [m.id, ...f.args, ...at.toks.flatMap(t => c.args(t))], at: { ...at, toks: [] } }); }
    else pg = DP.page(db, { cols: COLS, base: f.base, params: [m.id, ...f.args], at });
    const total = db.prepare("SELECT COUNT(*) n FROM works WHERE maker_id=? AND status IN ('held','hidden','restoring')").get(m.id).n;
    return { works: pg.rows.sort(byDate).map(w => shape(w, m)), total: Number(total), older: pg.older, newer: pg.newer, paged: Number(total) > DP.PAGE || !!(pg.older || pg.newer) };
  }
  const list = m => page(m).works;
  // The stars Lightroom wrote into each master, read again from the file (31 Oct, Will: "Garda, because that was a time
  // in Lightroom that I made 1's selects into 5s"; Al's edit had since graded over some). ?place= narrows it; one at a
  // time, from the original (the vault's copy fetched when the disk's was trimmed). Reading only; the Library grades.
  app.get('/account/table/lightroom.json', async (req, res) => {
    const m = makerOf(req); if (!m) return res.sendStatus(401);
    const word = String(req.query.place || '').trim().toLowerCase().slice(0, 60);
    const rows = db.prepare(`SELECT id, slug, title, place, stars, stars_by, status, original_file FROM works WHERE maker_id=? AND status IN ('held','hidden')${word ? " AND lower(COALESCE(place,'')) LIKE ?" : ''} ORDER BY id LIMIT 400`).all(m.id, ...(word ? [`%${word.replace(/[%_\\]/g, '')}%`] : [])); // (#81) the word asked in the database; 400 at most, as before
    const out = [];
    for (const w of rows) { let rating = null; try { const said = await images.saidOf(await originalPath(w)); rating = said.rating ?? null; } catch (e) { rating = null; } out.push({ slug: w.slug, title: tidy(w.title), place: w.place || '', stars: w.stars || 0, by: w.stars_by || null, status: w.status === 'held' ? 'public' : 'private', lightroom: rating }); }
    res.set('Cache-Control', 'private, no-store').json({ works: out });
  });
  app.get('/account/table.json', (req, res) => { const m = makerOf(req); if (!m) return res.sendStatus(401); const P = page(m, req.query); res.set('Cache-Control', 'private, no-store').json({ works: P.works, total: P.total, older: P.older, newer: P.newer, paged: P.paged, kinds: KINDS }); });
  app.get('/account/table', (req, res) => {
    const m = makerOf(req); if (!m) return res.redirect('/signin?next=/account/table');
    V.setDeskPath && V.setDeskPath('/account/table');
    const B = batchOf(m, req.query.batch);
    const at = B ? 'in' : req.query.at === 'in' ? 'in' : req.query.at === 'view' ? 'view' : '';
    if (at === 'in' && !B) { // Just in: the sends, newest first, each a row with its name, its count, its day and six of its frames
      const bs = batches(m);
      res.set('Cache-Control', 'private, no-store');
      return res.send(V.layout({ title: 'Just in · The Library', studio: true, bare: false, body: `<main class="lib lib-in">
<header class="lib-top"><div class="lib-tt"><p class="k">Your studio</p><h1>The Library.</h1></div>${placesNav('in', m)}</header>
${bs.length ? `<ol class="lib-bs">${bs.map(b => `<li class="lib-b" data-cm="${esc(JSON.stringify([{ t: 'Open this send', href: `/account/table?batch=${b.id}` }, { t: 'Go through it', href: `/account/cull?batch=${b.id}&see=1` }, { sep: true }, { t: 'The receipt', href: `/account/imports/${b.id}` }]))}"><a class="lib-b-a" href="/account/table?batch=${b.id}"><span class="lib-b-t"><b>${esc(b.label)}</b><span>${b.held.toLocaleString('en-US')} ${b.held === 1 ? 'photograph' : 'photographs'}${b.n > b.held ? ` of ${b.n.toLocaleString('en-US')} sent` : ''}${b.open ? ' · still coming in' : ''}${b.failed ? ` · ${b.failed} could not be read` : ''}</span><span>${esc([b.day, b.place].filter(Boolean).join(' · '))}</span></span><span class="lib-b-s">${b.thumbs.map(t => `<img src="/img/${esc(t)}/thumb" alt="" loading="lazy" decoding="async">`).join('')}</span></a><a class="lib-b-r" href="/account/imports/${b.id}">The receipt</a></li>`).join('')}</ol><script src="/static/cmenu.js?v=${esc(V.VER)}" defer></script>` : `<p class="lib-b-none">Nothing has come in yet. <a href="/account/upload">Add work</a>, or <a href="/lightroom">send from Lightroom</a>; each send is kept here under its name.</p>`}
</main>` }));
    }
    let q = at === 'view' ? { ...req.query, pub: req.query.pub || 'public' } : req.query;
    if (req.query.batch && !B) { q = { ...q }; delete q.batch; } // a number that is not this maker's batch is no batch
    const P = page(m, q); const works = P.works; // (#81) the places the maker uses most, asked as a grouped count
    const places = db.prepare("SELECT place, COUNT(*) n FROM works WHERE maker_id=? AND place IS NOT NULL AND place<>'' GROUP BY place ORDER BY COUNT(*) DESC, place LIMIT 200").all(m.id).map(r => r.place).sort();
    const DK = app.locals.darkroom; const looks = DK ? DK.LOOKS.map(([key, name]) => ({ key, name })).concat(DK.looksOf(m.handle).map(l => ({ key: 'mine:' + l.id, name: l.name + ' (yours)' }))) : [];
    const I = require('./icons');
    res.set('Cache-Control', 'private, no-store');
    res.send(V.layout({ title: 'The Library · Your studio', studio: true, bare: false, body: `<main class="lib" data-lib data-f="${esc(String(req.query.f || ''))}"${at === 'view' ? ' data-pub="public"' : ''}${B ? ` data-batch="${B.id}"` : ''}>
<header class="lib-top"><div class="lib-tt"><p class="k">Your studio</p><h1>The Library.</h1></div>${placesNav(at, m)}${B ? `<p class="lib-b-here"><a href="/account/table?at=in">&larr; Just in</a> <b>${esc(B.label || 'Unnamed')}</b> <span>${esc(dayOf(B.created_at))}</span> <a href="/account/imports/${B.id}">The receipt</a> <a class="lib-b-go" href="/account/cull?batch=${B.id}&see=1" title="See the whole send once, then choose what goes on view, one photograph at a time">Go through it</a> <a class="lib-b-go lib-b-dl" href="/account/deliveries/new?batch=${B.id}" title="An album of this send, for a person or a group">Deliver it</a></p>` : ''}
<nav class="lib-filt" aria-label="Filter"><div class="lib-fg" data-lib-flags><button type="button" data-f="all" aria-pressed="true">All</button><button type="button" data-f="pick" title="Flagged as picks (P)">Picks</button><button type="button" data-f="unflagged" title="Not yet flagged">Unflagged</button><button type="button" data-f="reject" title="Rejected (X)">Rejected</button></div>
<div class="lib-fg" data-lib-stars><button type="button" data-s="0" aria-pressed="true">Any stars</button>${[1, 2, 3, 4, 5].map(n => `<button type="button" data-s="${n}" title="${n} stars and up">${'★'.repeat(n)}<small>+</small></button>`).join('')}</div>
<div class="lib-fg" data-lib-pub><button type="button" data-p="all" aria-pressed="true">Public and private</button><button type="button" data-p="private">Private</button><button type="button" data-p="public">Public</button><button type="button" data-p="weak" title="Work on view, the weakest first: the grade, what people did before it, whether it sold">Weakest on view</button></div>
<div class="lib-fg" data-lib-sort aria-label="Order"><button type="button" data-o="made" aria-pressed="true" title="The newest photograph first, by the day it was made">Date made</button><button type="button" data-o="in" title="What came into the vault last, first: a send from Lightroom, an upload">Date in</button></div>
<label class="lib-q"><input type="search" placeholder="A word, a place, a title" data-lib-q></label>
<label class="lib-size" title="Thumbnail size"><input type="range" min="2" max="10" value="6" data-lib-size></label></nav>
<p class="lib-line"><span data-lib-count>${P.paged ? `${works.length} of ${P.total.toLocaleString('en-US')}` : `${works.length} works`}</span> · <span data-lib-sel>${works.some(w => w.status !== 'public') ? 'Select what to publish' : '0 selected'}</span> · <button type="button" class="link lib-look-all" data-lib-lookall title="Every work shown, one at a time, large: swipe or the arrows to walk, pinch or double-tap to look closer">Look through them</button> · <a class="lib-wan" href="/account/cull" title="One work at a time: swipe right to put it on view, left to keep it back">Cull by swiping</a> · <a class="lib-wan" href="/wander?in=studio" title="What is on view, as visitors walk it">Wander your work</a> · <label class="lib-auto"><input type="checkbox" data-lib-auto> Auto-advance after a grade</label> <a class="lib-help" href="#" data-lib-help>Keys</a>${app.locals.alEdit ? (() => { const st = app.locals.alEdit.state(m); return st.on ? ` · <form method="post" action="/account/edit/al" class="lib-al"><button class="link" title="Al looks at every frame you have not graded and gives it stars against the rest of your archive; your own grades of two and up are never touched">${st.job && st.job.running ? `Al is editing: ${st.job.done} of ${st.job.total}` : st.graded ? `Al’s edit: ${st.graded} of ${st.all} read · again for new work` : 'Al’s edit: grade the archive'}</button></form>` : ''; })() : ''}</p></header>
<div class="lib-grid" data-lib-grid tabindex="0" aria-label="The grid"></div>
<p class="lib-empty" data-lib-empty hidden>Nothing matches.${works.length ? '' : ' <a href="/account/upload">Add work</a>; it stays private until you publish it.'}</p>
<div class="lib-bar" data-lib-bar hidden><span class="lib-bn"><b data-lib-n>0</b> selected</span>
<span class="lib-acts">
<span class="lib-flags"><button type="button" data-act="flag" data-flag="pick" title="Pick (P)">${I.check} Pick</button><button type="button" data-act="flag" data-flag="reject" title="Reject (X)">${I.close} Reject</button><button type="button" data-act="flag" data-flag="none" title="Unflag (U)">Unflag</button></span>
<span class="lib-stars">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-act="stars" data-stars="${n}" title="${n} stars (${n})">${'★'.repeat(n)}</button>`).join('')}<button type="button" data-act="stars" data-stars="0" title="Clear the grade (0)">0</button></span>
<span class="lib-place"><input placeholder="A place for all of them" data-lib-place list="lib-places"><datalist id="lib-places">${places.map(p => `<option value="${esc(p)}">`).join('')}</datalist><button type="button" data-act="place">Set</button></span>
<select data-lib-kind title="Kind"><option value="">Kind…</option>${(KINDS || []).map(k => `<option value="${esc(k)}">${esc(k[0].toUpperCase() + k.slice(1))}</option>`).join('')}</select>
<span class="lib-look"><select data-lib-look title="A look from the darkroom, over all of them"><option value="">Look…</option>${(looks || []).map(l => `<option value="${esc(l.key)}">${esc(l.name)}</option>`).join('')}</select><button type="button" data-act="look" title="Develop every selected work with this look; each keeps its own crop and masks; the negative is kept">Develop</button></span>
<button type="button" class="link" data-act="hide">Make private</button>
<button type="button" class="buy-btn lib-pub" data-act="publish">Publish</button>
</span>
<button type="button" class="lib-none" data-lib-none title="Select none (Esc)">×</button></div>
<div class="lib-attest" data-lib-attest hidden><label><input type="checkbox" data-lib-attest-cb aria-describedby="lib-attest-say"><span>These are mine and I hold the rights (showing them needs no release; a company’s or a campaign’s use waits for one), and I accept <a href="/legal/makers" target="_blank">the Maker Agreement</a>.</span></label><p class="lib-attest-say" id="lib-attest-say" data-lib-attest-say role="alert" hidden>Tick the box first.</p><button type="button" class="buy-btn" data-lib-attest-go>Publish them</button><button type="button" class="link" data-lib-attest-no>Not now</button></div>
<div class="lib-loupe" data-lib-loupe hidden><img alt="" data-lib-lim><div class="lib-lplate"><b data-lib-lt></b><span data-lib-ll></span><span class="lib-lstars" data-lib-lstars></span><span class="lib-lw" data-lib-lw></span></div><button type="button" class="lib-lprev" data-lib-lprev aria-label="Previous">${I.back}</button><button type="button" class="lib-lnext" data-lib-lnext aria-label="Next">${I.next}</button><button type="button" class="lib-lclose" data-lib-lclose aria-label="Close">${I.close}</button><a class="lib-lopen" data-lib-lopen href="#">Edit this work</a></div>
<div class="lib-toast" data-lib-toast hidden><span data-lib-tmsg></span><button type="button" class="link" data-lib-undo hidden>Undo</button></div>
<div class="lib-keys" data-lib-keys hidden><h2>Keys</h2><dl><dt>P · X · U</dt><dd>Pick · Reject · Unflag</dd><dt>1–5 · 0</dt><dd>Stars · clear</dd><dt>E · Space</dt><dd>Loupe (the picture large); ← → walk; Esc back</dd><dt>Click · Shift · ⌘</dt><dd>Select · a run · add one; drag on the wall for a marquee</dd><dt>⌘A · Esc</dt><dd>All shown · none</dd><dt>Enter</dt><dd>Open the record</dd><dt>Caps lock</dt><dd>Auto-advance after a grade</dd></dl><p>On a phone: tap to select, press and drag to sweep, swipe in the loupe.</p><button type="button" class="link" data-lib-keys-close>Close</button></div>
<nav class="lib-more" data-lib-more aria-label="More works" hidden><button type="button" class="link" data-lib-newer>&larr; Newer</button><button type="button" class="link" data-lib-older>Older &rarr;</button></nav>
<script>window.__LIB=${JSON.stringify({ works, kinds: KINDS || [], total: P.total, older: P.older, newer: P.newer, paged: P.paged }).replace(/</g, '\\u003c')}</script>
<script src="/static/cmenu.js?v=${esc(V.VER)}" defer></script><script src="/static/table.js?v=${esc(V.VER)}" defer></script></main>` }));
  });
  app.locals.table = { list, page };
  return app.locals.table;
}
module.exports = { mountTable };
