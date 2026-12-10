'use strict';
// The movement desk (Studio; Will, 8 Dec: "how do we categorize and make work findable by type or kind… impressionist,
// post"). A work stands on a movement's shelf by its artist's movement, unless it was placed by hand (facets.js). So
// the shelves are only as full as the artists' records, and most artists that arrive from a museum's open record
// arrive with no movement, or with words the house's vocabulary does not know. This desk is where a person fixes
// that in bulk, two ways:
//   1. By artist. The artists with the most works on view and no shelf, most first. Naming a movement for one places
//      every work of theirs at once (the chore reads them again; a work placed by hand keeps its place).
//   2. By work. One artist's works, with ticks: the ticked ones are placed on a movement by hand, or returned to
//      the artist's own. For the artist who changed (early and late), and for a work that belongs elsewhere.
// It reads the artists with the most works by one grouped statement over an indexed column, with a LIMIT; it never
// walks the collection, and nothing here runs for a visitor.
const F = require('./facets');

const TOP = 60;      // artists listed without a shelf
const PAGE = 120;    // works of one artist shown to tick

function mountMovementDesk(app, { db, V, studioOnly }) {
  const { esc } = V; const facets = app.locals.facets;
  const MOVES = F.MOVEMENTS.map(m => ({ slug: m.slug, name: m.name, from: m.from, to: m.to }));
  const nameOf = slug => (MOVES.find(m => m.slug === slug) || {}).name || null;
  const span = m => (m.from || m.to ? ` (${m.from || ''}–${m.to || ''})` : '');
  const options = (sel, none) => `<option value="">${esc(none)}</option>${MOVES.map(m => `<option value="${m.slug}"${m.slug === sel ? ' selected' : ''}>${esc(m.name)}${esc(span(m))}</option>`).join('')}`;
  const ON = "w.status='held'";
  try { if (!db.prepare("SELECT 1 FROM pragma_table_info('artists') WHERE name='movement_was'").get()) db.exec('ALTER TABLE artists ADD COLUMN movement_was TEXT'); } catch (e) { console.error('[movementdesk]', e.message); }
  try { db.exec('CREATE INDEX IF NOT EXISTS works_movement_artist ON works (movement, artist_id)'); } catch (e) { /* the desk still reads, slower */ }

  // The count, said plainly: how many works on view stand on a shelf, how many by hand.
  const tally = () => db.prepare(`SELECT COUNT(*) AS n, SUM(CASE WHEN w.movement IS NOT NULL THEN 1 ELSE 0 END) AS placed, SUM(CASE WHEN w.movement_by='hand' THEN 1 ELSE 0 END) AS hand FROM works w WHERE ${ON} AND w.artist_id IS NOT NULL`).get();
  // Artists with works on view and no shelf, most works first. An artist whose own movement the vocabulary knows is
  // not here: their works are placed, or will be on the chore's next turn.
  function unplaced() {
    const rows = db.prepare(`SELECT w.artist_id AS id, COUNT(*) AS n FROM works w WHERE ${ON} AND w.artist_id IS NOT NULL AND w.movement IS NULL AND w.facet_at IS NOT NULL GROUP BY w.artist_id ORDER BY COUNT(*) DESC, w.artist_id LIMIT 60`).all();
    const one = db.prepare('SELECT id, slug, name, born, died, movement FROM artists WHERE id=?');
    return rows.map(r => { const a = one.get(r.id); return a ? { ...a, n: Number(r.n) } : null; }).filter(Boolean);
  }
  const artistBy = slug => db.prepare('SELECT id, slug, name, born, died, movement FROM artists WHERE slug=?').get(String(slug || '').slice(0, 160));
  const worksOf = a => db.prepare(`SELECT w.id, w.slug, w.title, w.made_year, w.movement, w.movement_by FROM works w WHERE ${ON} AND w.artist_id=? ORDER BY w.made_year IS NULL, w.made_year, w.id LIMIT 120`).all(a.id);
  const years = a => (a.born || a.died ? ` (${a.born || ''}–${a.died || ''})` : '');

  app.get('/studio/movements', studioOnly, (req, res) => {
    const S = require('./studio-views'); const t = tally(); const list = unplaced();
    const a = req.query.artist ? artistBy(req.query.artist) : null; const ws = a ? worksOf(a) : [];
    const own = a ? F.movementOf(a.movement) : null;
    const byArtist = list.length ? `<table class="mvd-t"><thead><tr><th scope="col">Artist</th><th scope="col">Works on view</th><th scope="col">The record says</th><th scope="col">Place on</th></tr></thead><tbody>${list.map(x => `<tr>
<th scope="row"><a href="/studio/movements?artist=${esc(x.slug)}">${esc(x.name)}</a><span class="mvd-y">${esc(years(x))}</span></th><td>${x.n.toLocaleString('en-US')}</td><td>${x.movement ? esc(x.movement) : '<span class="mvd-y">nothing</span>'}</td>
<td><form method="post" action="/studio/movements/artist" class="mvd-f"><input type="hidden" name="artist" value="${esc(x.slug)}"><label class="vh" for="mv-${x.id}">Movement for ${esc(x.name)}</label><select id="mv-${x.id}" name="movement" required>${options('', 'Choose')}</select><button>Place</button></form></td></tr>`).join('')}</tbody></table>`
      : '<p class="note">Every artist with works on view stands on a shelf, or is still being read.</p>';
    const byWork = a ? `<section class="mvd-w" id="works"><h2>${esc(a.name)}${esc(years(a))}</h2>
<p class="note">The artist’s own shelf: <b>${own ? esc(nameOf(own)) : 'none'}</b>${a.movement && !own ? ` (the record says “${esc(a.movement)}”, which is not one of the house’s shelves)` : ''}. ${ws.length} work${ws.length === 1 ? '' : 's'} on view${ws.length === PAGE ? `, the first ${PAGE} shown` : ''}.</p>
<form method="post" action="/studio/movements/artist" class="mvd-f"><input type="hidden" name="artist" value="${esc(a.slug)}"><label for="mv-a">All of this artist’s works</label><select id="mv-a" name="movement">${options(own || '', 'No shelf')}</select><button>Set the artist’s shelf</button></form>
${ws.length ? `<form method="post" action="/studio/movements/works"><input type="hidden" name="artist" value="${esc(a.slug)}">
<ul class="mvd-g">${ws.map(w => `<li><label><input type="checkbox" name="w" value="${w.id}"><img src="/img/${esc(w.slug)}/thumb" alt="" loading="lazy" draggable="false"><span><b>${esc(V.tidy ? V.tidy(w.title) : w.title)}</b>${w.made_year ? `, ${w.made_year}` : ''}<i>${w.movement ? esc(nameOf(w.movement) || w.movement) : 'no shelf'}${w.movement_by === 'hand' ? ' · by hand' : ''}</i></span></label></li>`).join('')}</ul>
<div class="mvd-f mvd-bar"><label for="mv-w">The ticked works</label><select id="mv-w" name="movement">${options('', 'Back to the artist’s own')}</select><button>Place the ticked works</button></div></form>` : ''}</section>` : '';
    res.send(V.layout({ studio: true, title: 'Movements · Studio · Watermark', path: '/studio/movements', body: `<section class="studio-wrap mvd">${S.nav('/studio/movements')}
<p class="k">The hall · finding a work by what it is</p><h1>Movements.</h1>
<p class="lede">${Number(t.placed || 0).toLocaleString('en-US')} of ${Number(t.n || 0).toLocaleString('en-US')} works on view with a named artist stand on a movement’s shelf${Number(t.hand) ? `, ${Number(t.hand).toLocaleString('en-US')} of them placed by hand` : ''}. A work follows its artist unless it is placed by hand.</p>
${req.query.ok ? `<p class="ok" role="status">${esc(String(req.query.ok).slice(0, 200))}</p>` : ''}
${byWork}
<h2>Artists with no shelf, most works first</h2>
${byArtist}</section>` }));
  });

  // An artist's shelf: every work of theirs follows on the chore's next turn (works placed by hand keep their place).
  app.post('/studio/movements/artist', studioOnly, (req, res) => {
    const a = artistBy((req.body || {}).artist); if (!a) return res.redirect('/studio/movements?ok=' + encodeURIComponent('No such artist.'));
    const slug = MOVES.some(m => m.slug === (req.body || {}).movement) ? (req.body || {}).movement : null;
    // What the record said before is kept once (`movement_was`), so a museum's own words are never lost to a correction.
    db.prepare('UPDATE artists SET movement_was=COALESCE(movement_was, movement), movement=? WHERE id=?').run(slug ? nameOf(slug) : null, a.id);
    facets.again.artist(a.id); let read = 0; for (let i = 0; i < 5; i++) { const n = facets.tend(400); read += n; if (n < 400) break; } // at most 2,000 here; the chore takes the rest
    res.redirect('/studio/movements?ok=' + encodeURIComponent(`${a.name}: ${slug ? nameOf(slug) : 'no shelf'}. ${read.toLocaleString('en-US')} work${read === 1 ? '' : 's'} read again.`));
  });
  // Ticked works, placed by hand or returned to the artist's own.
  app.post('/studio/movements/works', studioOnly, (req, res) => {
    const a = artistBy((req.body || {}).artist); if (!a) return res.redirect('/studio/movements');
    const ids = [].concat((req.body || {}).w || []).slice(0, PAGE).map(Number).filter(n => Number.isInteger(n) && n > 0);
    const slug = MOVES.some(m => m.slug === (req.body || {}).movement) ? (req.body || {}).movement : null;
    const mine = db.prepare('SELECT id FROM works WHERE id=? AND artist_id=?'); let n = 0;
    for (const id of ids) { if (!mine.get(id, a.id)) continue; facets.setMovement(id, slug); if (!slug) facets.again.work(id); n++; }
    if (!slug && n) facets.tend(400);
    res.redirect(`/studio/movements?artist=${encodeURIComponent(a.slug)}&ok=` + encodeURIComponent(n ? `${n} work${n === 1 ? '' : 's'} ${slug ? `placed on ${nameOf(slug)}, by hand` : 'returned to the artist’s own shelf'}.` : 'Tick the works first.') + '#works');
  });
}

module.exports = { mountMovementDesk };
