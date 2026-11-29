// The walk (Will, 17 Oct): moving from one photograph to the next inside whatever you came from, the way you walk a
// room. The list you arrived through (the collection, a maker's archive, a gallery, a wall, a series) is remembered;
// the photograph page knows its place in it: 12 of 48, the one before and the one after, arrows, swipe, keys.
const RG = require('./regard');
const I = require('./icons');
const { esc } = require('./views');

function mountWalk(app, { db, V, SERIES }) {
  const TTL = 60e3, cache = new Map();
  // (16 Nov, #74) Every list is read through `sel`, with a LIMIT: a walk holds at most WALK_MAX works (the collection's
  // and a maker's are the best of them by the maker's grade, then by regard), so no list reads the whole wall (the
  // collection was 93,650 rows at the scale gate's size, read for /vr and every work page walked from it). A work past
  // the first WALK_MAX of a list has no walk bar, as a work outside any list has none.
  const WALK_MAX = Number(process.env.WALK_MAX || 1200);
  const sel = (rest, ...a) => { const m = /\sLIMIT (\d+)$/.exec(rest); return db.prepare(`SELECT w.id, w.slug, w.title, w.width, w.height, w.maker_id FROM works w ${m ? rest.slice(0, m.index) : rest} LIMIT ${Math.min(WALK_MAX, m ? +m[1] : WALK_MAX)}`).all(...a); };
  const SAFE = { toString: () => "w.status='held' AND COALESCE(w.zone,'all')!='mature'" + require('./wall').sql('w') }; // the open walls hold to the wall standard (7 Nov)
  const ORD = 'ORDER BY w.curated DESC, w.stars DESC, w.id DESC';
  const dec = s => { try { return decodeURIComponent(s); } catch (e) { return s; } };
  const DSC = {
    year: y => (/^-?\d{1,4}$/.test(y) ? { label: `The year ${y}`, href: `/look?time=${y}`, works: sel(`WHERE ${SAFE} AND w.taken_at LIKE ? ORDER BY w.taken_at, w.id`, `${y}-%`) } : null),
    century: y => { if (!/^\d{1,4}00$/.test(y)) return null; const c = Math.floor(+y / 100) + 1; const sfx = [11, 12, 13].includes(c % 100) ? 'th' : ['th', 'st', 'nd', 'rd'][c % 10] || 'th'; return { label: `The ${c}${sfx} century`, href: '/look#time', works: sel(`WHERE ${SAFE} AND w.taken_at >= ? AND w.taken_at < ? ORDER BY w.taken_at, w.id LIMIT 600`, `${String(+y).padStart(4, '0')}-`, `${String(+y + 100).padStart(4, '0')}-`) }; },
    decade: y => (/^\d{3}0$/.test(y) ? { label: `The ${y}s`, href: `/look?time=${y}s`, works: sel(`WHERE ${SAFE} AND w.taken_at >= ? AND w.taken_at < ? ORDER BY w.taken_at, w.id`, `${y}-`, `${+y + 10}-`) } : null),
    place: p => { const name = dec(p); return { label: name, href: `/look?q=${encodeURIComponent(name)}`, works: sel(`WHERE ${SAFE} AND w.place=? ${ORD}`, name) }; },
    movement: m => { const name = dec(m); return { label: name, href: `/art?movement=${encodeURIComponent(name)}`, works: sel(`JOIN artists a ON a.id=w.artist_id WHERE ${SAFE} AND a.movement=? ORDER BY w.taken_at, w.id`, name) }; },
    kind: k => { const K = require('./object').KINDS; if (!K[k]) return null; return { label: `${K[k]}s`, href: `/art?kind=${encodeURIComponent(k)}`, works: sel(`WHERE ${SAFE} AND COALESCE(w.kind,'photograph')=? ${ORD} LIMIT 400`, k) }; },
    artist: s => { const a = db.prepare('SELECT id, name FROM artists WHERE slug=?').get(s); return a ? { label: a.name, href: `/art/${s}`, works: sel(`WHERE ${SAFE} AND w.artist_id=? ORDER BY w.taken_at, w.id`, a.id) } : null; },
    arrived: () => ({ label: 'Just arrived', href: '/look#arrived', works: sel(`JOIN makers m ON m.id=w.maker_id WHERE ${SAFE}${app.locals.museums ? app.locals.museums.hallSql('w') : ''} ORDER BY w.created_at DESC, w.id DESC LIMIT 120`) }),
    open: () => ({ label: 'The public domain', href: '/look#open', works: sel(`WHERE ${SAFE} AND w.open IN ('pd','cc0','cc-by','cc-by-sa') ${ORD} LIMIT 400`) }),
    stood: () => ({ label: 'Longest stood before', href: '/look#stood', works: sel(`JOIN (SELECT work_id, SUM(seconds) s FROM stood GROUP BY work_id) st ON st.work_id=w.id WHERE ${SAFE} ORDER BY st.s DESC, w.id DESC LIMIT 120`) }),
    living: () => ({ label: 'Living makers', href: '/collection', works: sel(`JOIN makers m ON m.id=w.maker_id WHERE ${SAFE} AND COALESCE(m.kind,'maker') IN ('maker','estate') AND (w.curated=1 OR w.stars>=4) ${ORD} LIMIT 200`) }),
  };
  const hangSet = k => { const h = db.prepare('SELECT h.*, b.code FROM hangs h JOIN buyers b ON b.id=h.buyer_id WHERE h.slug=?').get(k); return h ? { label: h.title, href: `/g/${h.code}/hang/${h.slug}`, works: sel(`JOIN hang_works hw ON hw.work_id=w.id WHERE hw.hang_id=? AND w.status='held' ORDER BY hw.pos, w.id`, h.id) } : null; };
  function list(key, req) {
    // (#250) A person's folder is theirs alone: asked for with the request, answered only to its owner, never kept here.
    if (/^folder:/.test(String(key || ''))) return req && app.locals.folders ? app.locals.folders.set(req, String(key).slice(7)) : null;
    // (#250) A wall not opened to the street (what Save keeps is one: "From my wandering") answers only to its owner,
    // and is not kept here; it answered to anyone who had its address in Wander until now. An open wall is as it was.
    if (/^hang:/.test(String(key || ''))) { const h0 = db.prepare('SELECT id, public FROM hangs WHERE slug=?').get(String(key).slice(5)); if (h0 && !Number(h0.public)) return req && app.locals.hangs && app.locals.hangs.own(req, h0.id) ? hangSet(String(key).slice(5)) : null; }
    const hit = cache.get(key); if (hit && Date.now() - hit.at < TTL) return hit.v;
    let v = null; const [kind, ...rest] = String(key || '').split(':'); const k = rest.join(':');
    try {
      if (kind === 'collection') v = { label: 'The collection', href: '/collection', works: RG.byRegard(db, sel(`WHERE w.status='held'${app.locals.museums ? app.locals.museums.hallSql('w') : ''} ${ORD}`)) };
      else if (kind === 'maker') { const m = db.prepare('SELECT * FROM makers WHERE handle=?').get(k) || [...db.prepare('SELECT * FROM makers').all()].find(x => V.makerSlug(x) === k); if (m) v = { label: `${m.name}'s archive`, href: `/m/${V.makerSlug(m)}`, works: RG.byRegard(db, sel(`WHERE w.maker_id=? AND w.status='held' ${ORD}`, m.id)) }; }
      else if (kind === 'gallery') { const b = db.prepare('SELECT * FROM buyers WHERE code=?').get(k); if (b) v = { label: `${b.name ? b.name + "'s" : 'a'} gallery`, href: `/g/${b.code}`, works: sel(`JOIN licenses l ON l.work_id=w.id AND l.buyer_id=? AND l.status='active' WHERE w.status='held' GROUP BY w.id ORDER BY MIN(l.gallery_pos) IS NULL, MIN(l.gallery_pos), MIN(l.collector_no) IS NULL, MIN(l.collector_no), MIN(l.starts_at)`, b.id) }; }
      else if (kind === 'hang') v = hangSet(k);
      else if (kind === 'series') { const s = (SERIES || []).find(x => x.slug === k); if (s) { const slugs = s.chapters.flatMap(c => c.works); const rows = sel(`WHERE w.slug IN (${slugs.map(() => '?').join(',')}) AND w.status='held'`, ...slugs); const by = new Map(rows.map(r => [r.slug, r])); v = { label: s.title, href: `/series/${s.slug}`, works: slugs.map(x => by.get(x)).filter(Boolean) }; } }
      // Discover's sets (5 Nov): a year, a decade, a place, a movement, a medium, an artist; what arrived, what is open,
      // what held people longest. Each is a Wander in that set, with the way back to Discover. Mature work never.
      else if (DSC[kind]) v = DSC[kind](k);
    } catch (e) { v = null; }
    cache.set(key, { at: Date.now(), v }); return v;
  }
  const ctxOf = req => { const q = req.query && req.query.in; if (q) return String(q).slice(0, 80); const m = /(?:^|;\s*)wm_in=([^;]+)/.exec(req.headers.cookie || ''); return m ? decodeURIComponent(m[1]).slice(0, 80) : null; };
  const set = (res, key) => res.cookie('wm_in', key, { httpOnly: true, sameSite: 'lax', maxAge: 2 * 3600e3, path: '/' });
  const brief = w => (w ? { slug: w.slug, title: w.title, href: `/w/${w.slug}`, thumb: `/img/${w.slug}/thumb`, screen: `/img/${w.slug}/screen` } : null);
  function walk(req, slug) {
    const key = ctxOf(req); if (!key) return null;
    const v = list(key, req); if (!v || !v.works.length) return null;
    const i = v.works.findIndex(w => w.slug === slug); if (i < 0) return null;
    const n = v.works.length;
    return { key, label: v.label, href: v.href, i: i + 1, n, prev: brief(v.works[(i - 1 + n) % n]), next: brief(v.works[(i + 1) % n]), wrap: n > 1 };
  }
  app.locals.walk = { walk, set, ctxOf, list, forget: key => cache.delete(key) };
  return app.locals.walk;
}

// The bar on the photograph page.
function walkBar(k) {
  if (!k || k.n < 2) return ''; // one of one has nowhere to walk (#19: it pushed Collect under the phone's tab bar)
  return `<nav class="wk" aria-label="Walk" data-walk><a class="wk-go wk-prev" href="${esc(k.prev.href)}" title="${esc(k.prev.title)}">${I.back}<span>Before</span></a><p class="wk-where"><a href="${esc(k.href)}">${esc(k.label)}</a><b>${k.i} of ${k.n}</b></p><a class="wk-go wk-next" href="${esc(k.next.href)}" title="${esc(k.next.title)}"><span>Next</span>${I.next}</a></nav>
<script>window.__WM_WALK=${JSON.stringify({ prev: k.prev, next: k.next, i: k.i, n: k.n, label: k.label, href: k.href }).replace(/</g, '\\u003c')};</script>`;
}

module.exports = { mountWalk, walkBar };
