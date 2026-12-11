// A page is a header and a grid (#248; Will, 28 Nov: "take from Instagram what people already know by hand. A name
// goes to a person; a person is a header and a grid; a square opens that picture with the rest behind it").
// On a phone a maker's page, a museum's (a maker of kind 'institution') and an artist's open with a short header
// (the portrait or a cover, the name, one line, how many works, Follow where the page has it, Wander as one button)
// and under it squares three across. A square opens Wander at that picture, in that one's own Wander. What the page
// held before is all still there, behind About (public/pagegrid.js); with no script it follows the first squares.
//
// The squares come a page at a time (PAGE), by keyset down works_maker_best / works_artist_best (… status, curated,
// stars, id): the best first, the newest among equals, named columns and a LIMIT. A museum of 30,000 works is never
// walked and never skipped over with OFFSET; the cursor is the last square's own (curated.stars.id).
'use strict';
const PAGE = 30;

function mountGrid(app, { db, V }) {
  const { esc, tidy } = V;
  const I = require('./icons');
  // One row more than a page says whether another page follows. The statements are plain, so scripts/sql-check.js reads
  // them; prepared when asked, as the house's other rooms do (works.keep_back is added after this room is mounted).
  // After a cursor the page is asked in two plain steps, each a range of the index read in its order: the rest of the
  // cursor's own grade (curated=? AND stars=? AND id<?), then, if that did not fill the page, the grades below it
  // ((curated, stars) < (?, ?)). One statement with ORs made SQLite gather every row below the cursor and sort it.
  const Q = {
    maker: {
      first: () => db.prepare("SELECT w.id, w.slug, w.title, w.curated, w.stars, w.width, w.height FROM works w WHERE w.maker_id=? AND w.status='held' AND COALESCE(w.keep_back,0)=0 AND COALESCE(w.zone,'all')<>'mature' ORDER BY w.curated DESC, w.stars DESC, w.id DESC LIMIT 31"),
      same: () => db.prepare("SELECT w.id, w.slug, w.title, w.curated, w.stars, w.width, w.height FROM works w WHERE w.maker_id=? AND w.status='held' AND w.curated=? AND w.stars=? AND w.id<? AND COALESCE(w.keep_back,0)=0 AND COALESCE(w.zone,'all')<>'mature' ORDER BY w.id DESC LIMIT 31"),
      below: () => db.prepare("SELECT w.id, w.slug, w.title, w.curated, w.stars, w.width, w.height FROM works w WHERE w.maker_id=? AND w.status='held' AND (w.curated, w.stars) < (?, ?) AND COALESCE(w.keep_back,0)=0 AND COALESCE(w.zone,'all')<>'mature' ORDER BY w.curated DESC, w.stars DESC, w.id DESC LIMIT 31"),
    },
    artist: {
      first: () => db.prepare("SELECT w.id, w.slug, w.title, w.curated, w.stars, w.width, w.height FROM works w WHERE w.artist_id=? AND w.status='held' AND COALESCE(w.keep_back,0)=0 AND COALESCE(w.zone,'all')<>'mature' ORDER BY w.curated DESC, w.stars DESC, w.id DESC LIMIT 31"),
      same: () => db.prepare("SELECT w.id, w.slug, w.title, w.curated, w.stars, w.width, w.height FROM works w WHERE w.artist_id=? AND w.status='held' AND w.curated=? AND w.stars=? AND w.id<? AND COALESCE(w.keep_back,0)=0 AND COALESCE(w.zone,'all')<>'mature' ORDER BY w.id DESC LIMIT 31"),
      below: () => db.prepare("SELECT w.id, w.slug, w.title, w.curated, w.stars, w.width, w.height FROM works w WHERE w.artist_id=? AND w.status='held' AND (w.curated, w.stars) < (?, ?) AND COALESCE(w.keep_back,0)=0 AND COALESCE(w.zone,'all')<>'mature' ORDER BY w.curated DESC, w.stars DESC, w.id DESC LIMIT 31"),
    },
  };
  const cursorOf = s => { const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,15})$/.exec(String(s || '')); return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null; };
  // A page of squares for one maker or one artist: { rows, next } (next: the address of the page after, or null).
  function page(kind, id, slug, after) {
    const q = Q[kind]; if (!q) return { rows: [], next: null };
    const c = cursorOf(after);
    let got = c ? q.same().all(id, c[0], c[1], c[2]) : q.first().all(id);
    if (c && got.length <= PAGE) got = got.concat(q.below().all(id, c[0], c[1]).slice(0, PAGE + 1 - got.length));
    const rows = got.slice(0, PAGE); const last = rows[rows.length - 1];
    return { rows, next: got.length > PAGE && last ? `/grid/${kind}/${encodeURIComponent(slug)}?after=${Number(last.curated)}.${Number(last.stars)}.${Number(last.id)}` : null };
  }
  // A square: the thumbnail cropped to it (docs/DESIGN.md: tiles in a grid may crop), opening Wander at that picture.
  const ratio = w => { const r = Number(w.width) > 0 && Number(w.height) > 0 ? Number(w.width) / Number(w.height) : 1.5; return Math.max(0.5, Math.min(2.6, r)).toFixed(3); };
  // (4 Dec; Will: "how can we make this sing… I just sent this to a gallerist") On a maker's page the tiles keep each
  // picture's own proportions, in rows (`whole`); a museum's and an artist's grids stay squares, as #248 set them.
  const square = (w, wander, whole) => `<a class="sqg-t" href="${esc(wander)}${wander.includes('?') ? '&' : '?'}at=${encodeURIComponent(w.slug)}" data-pgrid-sq="${esc(w.slug)}"${whole ? ` style="--r:${ratio(w)}"` : ''}><img src="/img/${esc(w.slug)}/thumb" alt="${esc(tidy(w.title))}" loading="lazy" decoding="async" draggable="false"></a>`;
  const wanderOf = (kind, slug) => (kind === 'artist' ? `/wander?in=artist:${encodeURIComponent(slug)}` : `/wander?maker=${encodeURIComponent(slug)}`);
  const squares = (kind, slug, rows, whole) => rows.map(w => square(w, wanderOf(kind, slug), whole)).join('');

  // The header and the first page, set at the top of the page it belongs to. `n` is how many works, said once;
  // `go` is the one Wander button's address; `follow` the page's own Follow button, when it has one.
  // `whole`: the tiles at their own proportions; `lead`: the first of them shown once, large and whole, under the name;
  // `say`: one sentence in the maker's words. All three are a living maker's page (src/patronage.js).
  function head({ kind, id, slug, name, line = '', n = 0, img = '', round = false, follow = '', go = '', whole = false, lead = false, say = '', commission = '', second = 'About', extra = '' }) {
    const p = page(kind, id, slug, null); if (!p.rows.length) return '';
    const L = lead && typeof lead === 'object' ? lead : lead ? p.rows[0] : null, wander = wanderOf(kind, slug); // the artist's chosen lead (src/makerform.js), else the first of the page
    const tiles = L ? p.rows.filter(w => w.slug !== L.slug) : p.rows;
    return `<section class="sqh" data-pgrid${whole ? ' data-pgrid-whole' : ''}${p.next ? ` data-pgrid-next="${esc(p.next)}${whole ? '&whole=1' : ''}"` : ''} aria-label="${esc(name)}">
<div class="sqh-h">${img ? `<img class="sqh-p${round ? ' sqh-r' : ''}" src="${esc(img)}" alt="">` : ''}<div class="sqh-w"><h1 class="sqh-n">${esc(name)}</h1>${line ? `<p class="sqh-l">${line}</p>` : ''}${n ? `<p class="sqh-c">${Number(n).toLocaleString('en-US')} work${Number(n) === 1 ? '' : 's'}</p>` : ''}</div></div>
${say ? `<p class="sqh-say">${esc(say)}</p>` : ''}
<p class="sqh-acts">${follow || ''}<a class="sqh-go" href="${esc(go || wander)}">${I.wave || ''}<span>Wander</span></a></p>
${commission ? `<p class="sqh-com"><a href="${esc(commission)}">Commission ${esc(String(name).trim().split(/\s+/)[0])}</a></p>` : ''}
${L ? `<figure class="sqh-lead"><a href="${esc(wander)}${wander.includes('?') ? '&' : '?'}at=${encodeURIComponent(L.slug)}" style="--r:${ratio(L)}"><img src="/img/${esc(L.slug)}/screen" alt="${esc(tidy(L.title))}" fetchpriority="high" decoding="async" draggable="false"></a><figcaption>${esc(tidy(L.title).replace(/[.\s]+$/, ''))}</figcaption></figure>` : ''}
${extra}<p class="sqh-tabs" hidden data-pgrid-tabs><button type="button" data-pgrid-tab="works" aria-pressed="true">Works</button><button type="button" data-pgrid-tab="about" aria-pressed="false">${esc(second)}</button></p>
<div class="sqg${whole ? ' sqg-wh' : ''}" data-pgrid-list>${squares(kind, slug, tiles, whole)}</div>
${p.next ? '<p class="sqh-more" data-pgrid-foot hidden><button type="button" data-pgrid-more>More</button><span data-pgrid-say role="status"></span></p>' : ''}
<script src="/static/pagegrid.js?v=${V.VER || ''}" defer></script></section>`;
  }

  // Who a page's address names. A maker's page is at the slug of the name; by handle first (one row), then a light
  // list kept a minute, as Wander finds them (src/stroll.js).
  let mkList = { at: 0, rows: [] };
  function makerBy(key) {
    const k = String(key || '').slice(0, 80); if (!k) return null;
    const h = db.prepare('SELECT id, name, handle FROM makers WHERE handle=?').get(k); if (h && V.makerSlug(h) === k) return h;
    if (Date.now() - mkList.at > (process.env.NODE_ENV === 'test' ? 0 : 60e3)) { try { mkList = { at: Date.now(), rows: db.prepare('SELECT id, name, handle FROM makers').all() }; } catch (e) { mkList = { at: Date.now(), rows: [] }; } }
    return mkList.rows.find(m => V.makerSlug(m) === k) || h || null;
  }
  // The pages after the first, for the page's own script: { html, next }. Asked for as a page (an address typed, a
  // link followed with no script), it is the page the squares belong to; a name the house does not know has no squares.
  app.get('/grid/:kind/:slug', (req, res) => {
    const kind = String(req.params.kind), slug = String(req.params.slug).slice(0, 80);
    const home = kind === 'artist' ? `/art/${encodeURIComponent(slug)}` : kind === 'maker' ? `/m/${encodeURIComponent(slug)}` : '/collection';
    if (!/json/.test(String(req.get('accept') || '')) && req.query.json !== '1') return res.redirect(home);
    let who = null;
    try { who = kind === 'artist' ? db.prepare('SELECT id, slug FROM artists WHERE slug=?').get(slug) : kind === 'maker' ? makerBy(slug) : null; } catch (e) { who = null; }
    res.set('Cache-Control', 'public, max-age=60');
    if (!who) return res.json({ html: '', next: null });
    const p = page(kind, who.id, slug, req.query.after);
    const whole = req.query.whole === '1';
    res.json({ html: squares(kind, slug, p.rows, whole), next: p.next ? p.next + (whole ? '&whole=1' : '') : null });
  });

  app.locals.grid = { head, page, PAGE };
  return app.locals.grid;
}

module.exports = { mountGrid, PAGE };
