'use strict';
// Finding a work by what it is (#380; Will, 8 Dec: "this needs to be the best art history resource the world has ever seen";
// "someone wants to find a work, they go to watermark"; "think about categories, impressionist, post, etc. How do we
// categorize and make work findable by type or kind"; "lets go, build it").
//
// Until now a work could be found by words, and the hall could sort ARTISTS by kind and movement. A work itself had no
// movement (it was its artist's, so every Picasso was one thing), no year the house could sort by (the year sat in a
// text field, a title or a caption), and no address for "Impressionist paintings of the 1870s". Three things here:
//
//   1. Fixed lists. KINDS is the house's own (object.js). MOVEMENTS is one vocabulary: a slug, a name, the years it
//      ran (for the page's line, never for sorting works into it), and the other ways it is written, so
//      "Impressionist", "French Impressionism" and "impressionism" are one shelf. A word the list does not know is
//      not a movement here; it stays on the artist as written and is counted in `unsorted`, so the list can be grown
//      on purpose. PERIODS are centuries, counted from the year a work was made.
//   2. Each work carries its own: `made_year` (an integer the house can sort and range by) and `movement` (a slug),
//      first taken from its artist and its own dates, and kept when the artist's changes unless it was set by hand
//      (`movement_by`). They are filled a few hundred at a time by the chores (tend), never by walking the collection
//      on the website; a work not yet tended is simply not on a shelf yet.
//   3. Addresses. /art/works is every work on view, cut by kind, movement, century, a span of years and artist, in
//      any combination; /art/kind/:kind, /art/movement/:slug and /art/century/:n are the same page from one cut.
//      /api/v1/categories gives another site the lists with their counts; /api/v1/works takes the same cuts.
//
// Not here yet, and said so on the page rather than guessed: where the original is kept (read from captions today,
// not countable), and rights as a cut.
const OB = require('./object');

const MOVEMENTS = [
  ['ancient', 'Ancient', null, null, /\bancient\b|\bantiquit|\bclassical (greek|roman|antiquity)|\begyptian\b|\bhellenistic\b/i],
  ['medieval', 'Medieval', 500, 1400, /\bmedi(a)?eval\b|\bgothic\b|\bromanesque\b|\bbyzantine\b/i],
  ['renaissance', 'Renaissance', 1400, 1600, /\brenaissance\b|\bmannerism\b|\bquattrocento\b|\bcinquecento\b/i],
  ['baroque', 'Baroque', 1600, 1750, /\bbaroque\b|\bcaravaggis/i],
  ['dutch-golden-age', 'Dutch Golden Age', 1588, 1672, /\bdutch golden age\b|\bgolden age\b.*\bdutch\b/i],
  ['rococo', 'Rococo', 1730, 1780, /\brococo\b/i],
  ['neoclassicism', 'Neoclassicism', 1760, 1830, /\bneo-?classic/i],
  ['romanticism', 'Romanticism', 1800, 1850, /\bromantic(ism)?\b|\bhudson river school\b/i],
  ['realism', 'Realism', 1840, 1880, /\brealis[mt]\b|\bbarbizon\b|\bnaturalis[mt]\b/i],
  ['impressionism', 'Impressionism', 1867, 1886, /\bimpressionis[mt]\b/i],
  ['post-impressionism', 'Post-Impressionism', 1886, 1905, /\bpost[- ]?impressionis[mt]\b|\bneo[- ]?impressionis[mt]\b|\bpointillis[mt]\b|\bles nabis\b|\bnabis\b|\bcloisonnis/i],
  ['symbolism', 'Symbolism', 1880, 1910, /\bsymbolis[mt]\b|\bart nouveau\b|\bjugendstil\b|\bvienna secession\b|\bpre-?raphaelite/i],
  ['expressionism', 'Expressionism', 1905, 1930, /\bexpressionis[mt]\b|\bfauv(ism|e|ist)\b|\bdie br(ü|u)cke\b|\bder blaue reiter\b/i],
  ['cubism', 'Cubism', 1907, 1925, /\bcubis[mt]\b|\bfuturis[mt]\b|\bconstructivis[mt]\b|\bde stijl\b|\bsuprematis/i],
  ['surrealism', 'Surrealism', 1920, 1950, /\bsurrealis[mt]\b|\bdada(ism|ist)?\b/i],
  ['abstract-expressionism', 'Abstract Expressionism', 1943, 1965, /\babstract expressionis[mt]\b|\bnew york school\b|\bcolou?r field\b|\baction painting\b/i],
  ['pop-art', 'Pop Art', 1955, 1975, /\bpop art\b|\bpop artist\b/i],
  ['minimalism', 'Minimalism', 1960, 1980, /\bminimalis[mt]\b|\bconceptual art\b/i],
  ['contemporary', 'Contemporary', 1970, null, /\bcontemporary\b/i],
  ['photography', 'Photography', 1839, null, /\bphotograph(y|ic)\b|\bpictorialis[mt]\b|\bstraight photography\b/i],
  ['folk-art', 'Folk art', null, null, /\bfolk art\b|\bna(ï|i)ve art\b|\boutsider art\b/i],
  ['asian-art', 'Asian art', null, null, /\basian art\b|\bukiyo-?e\b|\bjapanese (art|print)|\bchinese (art|painting)|\bindian (art|painting)\b|\bmughal\b/i],
  ['african-art', 'African art', null, null, /\bafrican art\b/i],
  ['islamic-art', 'Islamic art', null, null, /\bislamic art\b|\bottoman\b|\bpersian (art|miniature)/i],
  ['indigenous-art', 'Indigenous art', null, null, /\bindigenous\b|\bnative american art\b|\baboriginal art\b/i],
].map(([slug, name, from, to, re]) => ({ slug, name, from, to, re }));
const BY_SLUG = new Map(MOVEMENTS.map(m => [m.slug, m]));
// The order matters twice: "Post-Impressionism" must not land on Impressionism, nor "Abstract Expressionism" on Expressionism.
const FIRST = ['post-impressionism', 'abstract-expressionism', 'dutch-golden-age'];
const ORDERED = [...FIRST.map(s => BY_SLUG.get(s)), ...MOVEMENTS.filter(m => !FIRST.includes(m.slug))];
const movementOf = text => { const t = String(text || '').trim(); if (!t) return null; if (BY_SLUG.has(t)) return t; for (const m of ORDERED) if (m.re.test(t)) return m.slug; return null; };
const yearOf = s => { const m = String(s == null ? '' : s).match(/\b(1[0-9]{3}|20[0-9]{2})\b/); return m ? +m[1] : null; };
const ordinal = n => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
const centuryName = c => `${ordinal(c)} century`; // c: 19 is 1800 to 1899
const N = n => Number(n || 0).toLocaleString('en-US');

function createFacets({ db, log = console.log, catalogue = () => null }) {
  for (const [c, t] of [['made_year', 'INTEGER'], ['movement', 'TEXT'], ['movement_by', 'TEXT'], ['facet_at', 'TEXT'], ['keeper_qid', 'TEXT'], ['keeper_at', 'TEXT']]) { try { if (!db.prepare("SELECT 1 FROM pragma_table_info('works') WHERE name=?").get(c)) db.exec(`ALTER TABLE works ADD COLUMN ${c} ${t}`); } catch (e) { /* has it */ } }
  for (const ix of ['CREATE INDEX IF NOT EXISTS works_movement ON works (movement, made_year)', 'CREATE INDEX IF NOT EXISTS works_made ON works (made_year)', 'CREATE INDEX IF NOT EXISTS works_kind_made ON works (kind, made_year)', 'CREATE INDEX IF NOT EXISTS works_facet_at ON works (facet_at)', 'CREATE INDEX IF NOT EXISTS works_keeper ON works (keeper_qid, made_year)', 'CREATE INDEX IF NOT EXISTS works_keeper_at ON works (keeper_at)']) { try { db.exec(ix); } catch (e) { log('[facets] index', e.message); } }
  let AP = null; try { AP = require('./artistpage'); } catch (e) { /* */ }

  // One work, read: the year it was made and its movement. Its own made-date first, then the year the artist's page
  // would give it (within the life), then the year it was taken, for a photograph.
  function read(w, a) {
    const own = yearOf(w.obj_made); let y = own;
    if (!y && a && AP) { try { y = AP.madeIn(w, a); } catch (e) { y = null; } }
    if (!y && !a) y = yearOf(w.taken_at);
    if (y && (y < 1000 || y > new Date().getUTCFullYear() + 1)) y = null;
    const mv = w.movement_by === 'hand' ? w.movement : (a ? movementOf(a.movement) : null);
    return { made_year: y || null, movement: mv || null };
  }
  // The chores' turn: a few hundred works not yet read. Returns how many it did; 0 when there is nothing left.
  // (8 Dec, where the original is kept) A work the house has from the catalogue's own photograph carries the collection
  // that keeps the original (`keeper_qid`, from its catalogue row), and takes the catalogue's year when it has none of
  // its own. Read on the same turn; a work read before this was built is read once more (`keeper_at`).
  function tend(limit = 400) {
    const rows = db.prepare('SELECT id, taken_at, obj_made, title, caption, artist_id, movement, movement_by, source_url FROM works WHERE facet_at IS NULL OR keeper_at IS NULL ORDER BY id LIMIT ?').all(Math.min(2000, limit));
    if (!rows.length) return 0;
    const arts = new Map(); const artist = id => { if (!id) return null; if (!arts.has(id)) arts.set(id, db.prepare('SELECT id, name, born, died, movement FROM artists WHERE id=?').get(id) || null); return arts.get(id); };
    const up = db.prepare("UPDATE works SET made_year=?, movement=?, keeper_qid=?, facet_at=datetime('now'), keeper_at=datetime('now') WHERE id=?");
    const cat = catalogue();
    for (const w of rows) {
      let a = null; try { a = artist(w.artist_id); } catch (e) { a = null; } const r = read(w, a);
      let row = null; try { row = cat && w.source_url ? cat.rowOfWork(w) : null; } catch (e) { row = null; }
      if (!r.made_year && row && row.year && row.year >= 1000) r.made_year = row.year;
      up.run(r.made_year, r.movement, row && row.collection_qid ? row.collection_qid : null, w.id);
    }
    forget(); return rows.length;
  }
  // An artist's movement or dates changed, or a work's own dates: its works are read again on the next turn.
  const again = { artist: id => { try { db.prepare('UPDATE works SET facet_at=NULL, keeper_at=NULL WHERE artist_id=?').run(id); } catch (e) { /* */ } }, work: id => { try { db.prepare('UPDATE works SET facet_at=NULL, keeper_at=NULL WHERE id=?').run(id); } catch (e) { /* */ } } };
  // A work's movement, set by hand (the Studio, or its maker): it stays when the artist's changes.
  function setMovement(workId, slug) { const s = slug ? movementOf(slug) : null; db.prepare("UPDATE works SET movement=?, movement_by=? WHERE id=?").run(s, s ? 'hand' : null, workId); forget(); return s; }

  // The lists with their counts, kept five minutes: four grouped questions, each bounded by its own list.
  let KEPT = { at: 0, v: null }; const forget = () => { KEPT.at = 0; };
  const ON = "w.status='held' AND COALESCE(w.zone,'all')<>'mature'";
  function lists() {
    if (KEPT.v && Date.now() - KEPT.at < 300e3) return KEPT.v;
    const q = (sql) => { try { return db.prepare(sql).all(); } catch (e) { log('[facets] lists', e.message); return []; } };
    const kinds = q(`SELECT COALESCE(w.kind,'photograph') AS k, COUNT(*) AS n FROM works w WHERE ${ON} GROUP BY COALESCE(w.kind,'photograph')`).filter(r => OB.KINDS[r.k]).map(r => ({ slug: r.k, name: OB.KINDS[r.k], n: Number(r.n) })).sort((a, b) => b.n - a.n);
    const mv = new Map(q(`SELECT w.movement AS m, COUNT(*) AS n FROM works w WHERE ${ON} AND w.movement IS NOT NULL GROUP BY w.movement`).map(r => [r.m, Number(r.n)]));
    const movements = MOVEMENTS.filter(m => mv.get(m.slug)).map(m => ({ slug: m.slug, name: m.name, from: m.from, to: m.to, n: mv.get(m.slug) }));
    const centuries = q(`SELECT w.made_year / 100 AS c, COUNT(*) AS n FROM works w WHERE ${ON} AND w.made_year IS NOT NULL GROUP BY w.made_year / 100`).map(r => ({ c: Math.floor(Number(r.c)) + 1, n: Number(r.n) })).filter(r => r.c > 10).sort((a, b) => a.c - b.c).map(r => ({ slug: String(r.c), name: centuryName(r.c), from: (r.c - 1) * 100, to: (r.c - 1) * 100 + 99, n: r.n }));
    // Where the originals are kept: the collections with the most works on view here, and how many there are in all.
    const kq = q(`SELECT w.keeper_qid AS k, COUNT(*) AS n FROM works w WHERE ${ON} AND w.keeper_qid IS NOT NULL GROUP BY w.keeper_qid ORDER BY COUNT(*) DESC LIMIT 400`);
    const kname = new Map(); for (let i = 0; i < Math.min(kq.length, 60); i++) { try { const k = db.prepare('SELECT qid, name, city, country FROM keepers WHERE qid=?').get(kq[i].k); if (k) kname.set(k.qid, k); } catch (e) { /* not read yet */ } }
    const keepers = kq.filter(r => kname.has(r.k)).slice(0, 40).map(r => ({ slug: r.k, name: kname.get(r.k).name, city: kname.get(r.k).city || null, country: kname.get(r.k).country || null, n: Number(r.n) }));
    const kept = { collections: kq.length, works: kq.reduce((t, r) => t + Number(r.n), 0) };
    const tot = q(`SELECT COUNT(*) AS n, SUM(CASE WHEN w.made_year IS NULL THEN 1 ELSE 0 END) AS undated, SUM(CASE WHEN w.facet_at IS NULL THEN 1 ELSE 0 END) AS unread FROM works w WHERE ${ON}`)[0] || {};
    // Movements written on artists that the list does not know: not shelved, and named so the list can be grown.
    const unsorted = q("SELECT a.movement AS m, COUNT(*) AS n FROM artists a WHERE a.movement IS NOT NULL AND a.movement<>'' GROUP BY a.movement ORDER BY COUNT(*) DESC LIMIT 400").filter(r => !movementOf(r.m)).slice(0, 40).map(r => ({ name: r.m, artists: Number(r.n) }));
    KEPT = { at: Date.now(), v: { kinds, movements, centuries, keepers, kept, works: Number(tot.n) || 0, undated: Number(tot.undated) || 0, unread: Number(tot.unread) || 0, unsorted } };
    return KEPT.v;
  }

  // The cuts asked for, made safe: only what the lists know.
  function cuts(x = {}) {
    const c = {};
    const kind = String(x.kind || '').toLowerCase(); if (OB.KINDS[kind]) c.kind = kind;
    const mv = movementOf(String(x.movement || '').replace(/-/g, ' ')) || (BY_SLUG.has(String(x.movement || '')) ? String(x.movement) : null); if (mv) c.movement = mv;
    const cen = parseInt(x.century, 10); if (cen >= 11 && cen <= 21) { c.from = (cen - 1) * 100; c.to = c.from + 99; c.century = cen; }
    const from = parseInt(x.from, 10), to = parseInt(x.to, 10);
    if (from >= 1000 && from <= 2100) { c.from = from; delete c.century; } if (to >= 1000 && to <= 2100) { c.to = to; delete c.century; }
    if (c.from != null && c.to != null && c.from > c.to) { const t = c.from; c.from = c.to; c.to = t; }
    const kq = /^Q\d{1,12}$/.test(String(x.kept || '')) ? String(x.kept) : null; if (kq) { try { const k = db.prepare('SELECT qid, name, city FROM keepers WHERE qid=?').get(kq); if (k) c.kept = k; } catch (e) { /* */ } }
    const artist = String(x.artist || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 80); if (artist) { try { const a = db.prepare('SELECT id, slug, name FROM artists WHERE slug=?').get(artist); if (a) c.artist = a; } catch (e) { /* */ } }
    return c;
  }
  // A page of works for the cuts, in the order they were made (the undated last), and how many there are in all.
  const COLS = 'w.id, w.slug, w.title, w.width, w.height, w.kind, w.movement, w.made_year, w.medium, w.artist_id, w.maker_id, w.accession, w.keeper_qid';
  // Two questions, each answered from an index in order and stopped at the page's end: the dated works by the year they
  // were made, then (only when no span of years is asked) the undated, by their number. Never the collection sorted.
  function find(c, { limit = 60, offset = 0 } = {}) {
    const where = [ON], args = [];
    if (c.kind) { where.push('w.kind=?'); args.push(c.kind); }
    if (c.movement) { where.push('w.movement=?'); args.push(c.movement); }
    if (c.artist) { where.push('w.artist_id=?'); args.push(c.artist.id); }
    if (c.kept) { where.push('w.keeper_qid=?'); args.push(c.kept.qid); }
    const span = [], sargs = []; if (c.from != null) { span.push('w.made_year>=?'); sargs.push(c.from); } if (c.to != null) { span.push('w.made_year<=?'); sargs.push(c.to); }
    const W = where.join(' AND '); const lim = Math.min(100, Math.max(1, Number(limit) || 60)), off = Math.min(6000, Math.max(0, Number(offset) || 0));
    const page = (more, order) => `SELECT ${COLS}, a.name AS artist, a.slug AS artist_slug, m.name AS maker FROM works w LEFT JOIN artists a ON a.id=w.artist_id LEFT JOIN makers m ON m.id=w.maker_id WHERE ${W} AND ${more} ORDER BY ${order} LIMIT ? OFFSET ?`;
    const plain = !args.length && !span.length, L = plain ? lists() : null;
    const dated = plain ? L.works - L.undated : Number(db.prepare(`SELECT COUNT(*) AS n FROM works w WHERE ${W} AND w.made_year IS NOT NULL${span.length ? ` AND ${span.join(' AND ')}` : ''}`).get(...args, ...sargs).n) || 0;
    const undated = span.length ? 0 : plain ? L.undated : Number(db.prepare(`SELECT COUNT(*) AS n FROM works w WHERE ${W} AND w.made_year IS NULL`).get(...args).n) || 0;
    let rows = off < dated ? db.prepare(page(`w.made_year IS NOT NULL${span.length ? ` AND ${span.join(' AND ')}` : ''}`, 'w.made_year, w.id')).all(...args, ...sargs, lim, off) : [];
    if (rows.length < lim && undated) rows = rows.concat(db.prepare(page('w.made_year IS NULL', 'w.id')).all(...args, lim - rows.length, Math.max(0, off - dated)));
    return { total: dated + undated, rows, limit: lim, offset: off };
  }
  return { tend, read, again, setMovement, lists, cuts, find, forget };
}

// What someone typed, read as cuts when it names a shelf: "impressionist paintings 1870s", "baroque", "19th century
// drawings". Null when it names none; a word left over (a subject, a name) means it is a search, not a shelf.
const KIND_WORDS = { photograph: /\bphotographs?\b|\bphotos?\b/i, painting: /\bpaintings?\b/i, drawing: /\bdrawings?\b|\bsketch(es)?\b/i, print: /\bprints?\b|\betchings?\b|\blithographs?\b|\bwoodcuts?\b|\bengravings?\b/i, sculpture: /\bsculptures?\b/i, textile: /\btextiles?\b|\btapestr(y|ies)\b/i, film: /\bfilms?\b/i };
function parse(q) {
  let t = ` ${String(q || '').toLowerCase().slice(0, 120)} `; const c = {};
  const mv = movementOf(t); if (mv) { c.movement = mv; const m = BY_SLUG.get(mv); t = t.replace(m.re, ' '); }
  for (const [k, re] of Object.entries(KIND_WORDS)) if (re.test(t)) { c.kind = k; t = t.replace(re, ' '); break; }
  let m; if ((m = /\b(1[0-9]|20)(?:th|st|nd|rd)[- ]century\b/.exec(t))) { c.century = +m[1]; t = t.replace(m[0], ' '); }
  else if ((m = /\b(1[0-9]{2}0|20[0-2]0)s\b/.exec(t))) { c.from = +m[1]; c.to = +m[1] + 9; t = t.replace(m[0], ' '); }
  else if ((m = /\b(1[0-9]{3}|20[0-2][0-9])\s*(?:-|–|to)\s*(1[0-9]{3}|20[0-2][0-9])\b/.exec(t))) { c.from = +m[1]; c.to = +m[2]; t = t.replace(m[0], ' '); }
  const rest = t.replace(/\b(art|artists?|works?|of|the|from|in|and|by|style|movement|period|era|paintings?)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
  if (!c.movement && !c.kind) return null; // a year alone is a year (Find has its own answer), not a shelf
  return rest ? null : c;
}

// The address of a set of cuts: the short form when there is one cut, the long form otherwise.
function hrefOf(c, extra = {}) {
  const x = { ...c, ...extra }; const keys = ['kind', 'movement', 'century', 'from', 'to', 'artist', 'kept'].filter(k => x[k] != null && x[k] !== '');
  const val = k => (k === 'artist' ? (x.artist.slug || x.artist) : k === 'kept' ? (x.kept.qid || x.kept) : x[k]);
  const only = keys.filter(k => !(x.century && (k === 'from' || k === 'to')));
  if (only.length === 1 && !x.offset) { const k = only[0]; if (k === 'kind') return `/art/kind/${val(k)}`; if (k === 'movement') return `/art/movement/${val(k)}`; if (k === 'century') return `/art/century/${val(k)}`; if (k === 'kept') return `/art/kept/${val(k)}`; }
  const qs = only.map(k => `${k}=${encodeURIComponent(val(k))}`); if (x.offset) qs.push(`offset=${x.offset}`);
  return `/art/works${qs.length ? `?${qs.join('&')}` : ''}`;
}
// What a set of cuts is called: "Impressionist paintings, 1870 to 1879", "Drawings by Edgar Degas", "Every work".
const ADJ = { impressionism: 'Impressionist', 'post-impressionism': 'Post-Impressionist', expressionism: 'Expressionist', cubism: 'Cubist', surrealism: 'Surrealist', realism: 'Realist', romanticism: 'Romantic', symbolism: 'Symbolist', 'abstract-expressionism': 'Abstract Expressionist', minimalism: 'Minimalist', neoclassicism: 'Neoclassical' };
const PLURAL = { photograph: 'photographs', painting: 'paintings', drawing: 'drawings', print: 'prints', sculpture: 'sculptures', textile: 'textiles', mixed: 'mixed-media works', film: 'films', design: 'designs', other: 'works' };
function titleOf(c) {
  const what = c.kind ? PLURAL[c.kind] : 'works'; const m = c.movement ? BY_SLUG.get(c.movement) : null;
  let t = m ? `${ADJ[m.slug] || m.name} ${what}` : what;
  if (c.artist) t += ` by ${c.artist.name}`;
  if (c.century) t += `, ${centuryName(c.century)}`; else if (c.from != null && c.to != null) t += c.from === c.to ? `, ${c.from}` : `, ${c.from} to ${c.to}`; else if (c.from != null) t += `, from ${c.from}`; else if (c.to != null) t += `, to ${c.to}`;
  if (c.kept) t += `${c.century || c.from != null || c.to != null ? ',' : ''} whose originals are kept in ${/^the /i.test(c.kept.name) ? c.kept.name : (/museum|gallery|institute|library|collection|foundation|academy/i.test(c.kept.name) ? 'the ' : '') + c.kept.name}`;
  if (!c.kind && !m && !c.artist && !c.kept && !c.century && c.from == null && c.to == null) return 'Every work';
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function mountFacets(app, { db, V, C }) {
  const F = createFacets({ db, catalogue: () => app.locals.catalogue || null }); app.locals.facets = F;
  const { esc } = V; const tidy = V.tidy || (s => s);
  function room(req, res, fixed) {
    const c = F.cuts({ ...req.query, ...fixed }); const L = F.lists(); const offset = Math.max(0, parseInt(req.query.offset, 10) || 0);
    const r = F.find(c, { limit: 60, offset }); const title = titleOf(c);
    const chip = (label, href, n, on) => `<a class="fct-c${on ? ' is-on' : ''}" href="${esc(href)}"${on ? ' aria-current="true"' : ''}>${esc(label)}${n != null ? `<i>${N(n)}</i>` : ''}</a>`;
    const without = k => { const x = { ...c }; delete x[k]; if (k === 'century') { delete x.from; delete x.to; } return x; };
    const row = (name, k, items) => items.length ? `<div class="fct-r"><p class="k">${name}</p><div class="fct-cs">${items.map(i => chip(i.name, i.on ? hrefOf(without(k)) : hrefOf({ ...without(k), [k]: k === 'kept' ? { qid: i.slug } : i.slug }), i.n, i.on)).join('')}</div></div>` : '';
    const menus = row('Kind', 'kind', L.kinds.map(k => ({ ...k, name: PLURAL[k.slug] ? PLURAL[k.slug].replace(/^./, x => x.toUpperCase()) : k.name, on: c.kind === k.slug })))
      + row('Movement', 'movement', L.movements.map(m => ({ ...m, on: c.movement === m.slug })))
      + row('Made in', 'century', L.centuries.map(x => ({ ...x, on: c.century === Number(x.slug) })))
      + (L.keepers.length ? row('Original kept in', 'kept', [...(c.kept && !L.keepers.slice(0, 12).some(k => k.slug === c.kept.qid) ? [{ slug: c.kept.qid, name: c.kept.name, n: null, on: true }] : []), ...L.keepers.slice(0, 12).map(k => ({ slug: k.slug, name: k.name, n: k.n, on: !!c.kept && c.kept.qid === k.slug }))]).replace('</div></div>', `<a class="fct-c fct-all" href="/art/visit">All ${N(L.kept.collections)}</a></div></div>`) : '');
    const tile = w => { const by = w.artist || w.maker || ''; const href = w.artist_slug ? `/wander/art/${w.artist_slug}?all=1&at=${w.slug}` : `/w/${w.slug}`;
      return `<a class="fct-t" href="${esc(href)}"><img src="/img/${esc(w.slug)}/thumb" alt="${esc(tidy(w.title))}"${w.width && w.height ? ` width="${+w.width}" height="${+w.height}"` : ''} loading="lazy"><span><b>${esc(tidy(w.title))}</b><small>${esc([by, w.made_year].filter(Boolean).join(' · '))}</small></span></a>`; };
    const m = c.movement ? BY_SLUG.get(c.movement) : null;
    const lede = [m && m.from ? `${m.name}: about ${m.from}${m.to ? ` to ${m.to}` : ' onward'}.` : null, c.artist ? `<a href="/art/${esc(c.artist.slug)}">${esc(c.artist.name)}’s page</a> has the life and every known work.` : null].filter(Boolean).join(' ');
    const more = r.offset + r.rows.length < r.total && r.offset + r.limit <= 6000 ? `<p class="fct-more"><a class="btn" href="${esc(hrefOf(c, { offset: r.offset + r.limit }))}">The next ${Math.min(r.limit, r.total - r.offset - r.rows.length)}</a></p>` : '';
    const honest = [L.unread ? `${N(L.unread)} ${L.unread === 1 ? 'work is' : 'works are'} still being read onto these shelves.` : null, !c.kind && !c.movement && !c.artist && c.from == null && L.undated ? `${N(L.undated)} ${L.undated === 1 ? 'has no date the house can read yet; it comes last' : 'have no date the house can read yet; they come last'}.` : null, c.movement ? 'A work is shelved by its artist’s movement unless it has been placed by hand.' : null, c.kept ? `Where an original is kept is read from the public catalogue of the artist’s work; ${esc(c.kept.name)} has no part in this page. <a href="/art/visit/${esc(c.kept.qid)}">See it in person</a>.` : null].filter(Boolean).join(' ');
    const canon = hrefOf(c, offset ? { offset } : {});
    res.set('Cache-Control', 'public, max-age=120').send(V.layout({ title: `${title} · Watermark`, path: canon, desc: `${title}: ${N(r.total)} on Watermark, in the order they were made.`, body: `<section class="fct">
<header class="fct-h"><p class="k"><a href="/art">The art</a></p><h1>${esc(title)}</h1><p class="fct-n">${N(r.total)} work${r.total === 1 ? '' : 's'}${r.total > r.rows.length ? `, ${N(r.offset + 1)} to ${N(r.offset + r.rows.length)}` : ''}, in the order they were made.${lede ? ` ${lede}` : ''}</p></header>
<nav class="fct-m" aria-label="Cut the collection">${menus}${Object.keys(c).length ? `<p class="fct-x"><a href="/art/works">Every work</a></p>` : ''}</nav>
${r.rows.length ? `<div class="fct-g">${r.rows.map(tile).join('')}</div>${more}` : `<p class="fct-none">Nothing on view fits all of that. Take one cut away, or <a href="/find">find by a word</a>.</p>`}
${honest ? `<p class="fct-note">${honest}</p>` : ''}</section>` }));
  }
  app.get('/art/works', (req, res) => room(req, res, {}));
  app.get('/art/kind/:kind', (req, res, next) => (OB.KINDS[String(req.params.kind).toLowerCase()] ? room(req, res, { kind: req.params.kind }) : next()));
  app.get('/art/movement/:slug', (req, res, next) => (BY_SLUG.has(String(req.params.slug)) ? room(req, res, { movement: req.params.slug }) : next()));
  app.get('/art/kept/:qid', (req, res, next) => (/^Q\d{1,12}$/.test(req.params.qid) && F.cuts({ kept: req.params.qid }).kept ? room(req, res, { kept: req.params.qid }) : next()));
  app.get('/art/century/:n', (req, res, next) => (/^(1[1-9]|2[01])$/.test(req.params.n) ? room(req, res, { century: req.params.n }) : next()));
  return F;
}

module.exports = { mountFacets, createFacets, MOVEMENTS, movementOf, hrefOf, titleOf, centuryName, yearOf, parse };
