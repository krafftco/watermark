// A maker's series (Will, 2–3 Dec: "I think series is good, Journey Out East has several chapters"; "someday we want
// someone to build what would be a book on Watermark"; "a way to flip through a curated and paced set"). The Library's
// unit is the work; a series is the first thing made of works: a named body of work, in chapters, in an order. A work
// may be in many series and stays where it is in the archive: a series holds no copy, moves nothing in the vault and
// changes nothing about what is on view. It is the maker's alone (nothing here is public; the house's own published
// series are src/series.js, unchanged). What a series is the ground for comes after it: a sequence set by hand, a
// show, a digital zine, a book.
//
//   maker_series           one series: its maker, its name, a note in the maker's words
//   maker_series_chapters  its chapters, in order (`pos`)
//   maker_series_works     its works: the chapter each is in (NULL: not yet in a chapter) and its place (`pos`)
//
// Rooms: /account/series (every series; begin one), /account/series/:slug (the series: chapters, works, the acts).
// From the Library, a selection is put into a series (POST /account/series/pick shows the choice, /add does it).
// Looking through one is Wander over the set `myseries:<slug>`, which answers only to its maker (or the Studio): works
// in the archive are in it as well as works on view, in chapter order.
'use strict';

function mountMakerSeries(app, { db, V, I = {}, makerOf, isStudio }) {
  const { esc, tidy } = V;
  db.exec(`CREATE TABLE IF NOT EXISTS maker_series (id INTEGER PRIMARY KEY, maker_id INTEGER NOT NULL, slug TEXT UNIQUE NOT NULL, title TEXT NOT NULL, note TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
    CREATE TABLE IF NOT EXISTS maker_series_chapters (id INTEGER PRIMARY KEY, series_id INTEGER NOT NULL, title TEXT NOT NULL, note TEXT, pos INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS maker_series_works (series_id INTEGER NOT NULL, work_id INTEGER NOT NULL, chapter_id INTEGER, pos INTEGER NOT NULL DEFAULT 0, at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (series_id, work_id));
    CREATE INDEX IF NOT EXISTS maker_series_maker ON maker_series (maker_id);
    CREATE INDEX IF NOT EXISTS maker_series_chapters_series ON maker_series_chapters (series_id, pos);
    CREATE INDEX IF NOT EXISTS maker_series_works_place ON maker_series_works (series_id, pos);
    CREATE INDEX IF NOT EXISTS maker_series_works_work ON maker_series_works (work_id);`);

  const MOST = 2000; // works in one series; a book has fewer
  const slugify = s => String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'series';
  const text = (v, n) => String(v == null ? '' : v).replace(/<[^>]*>/g, '').trim().slice(0, n);
  const many = v => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]);
  const ids = v => [...new Set(many(v).map(Number).filter(n => Number.isInteger(n) && n > 0))].slice(0, MOST);
  const touch = id => db.prepare("UPDATE maker_series SET updated_at=datetime('now') WHERE id=?").run(id);

  const seriesOf = m => db.prepare(`SELECT s.id, s.slug, s.title, s.note, s.updated_at,
      (SELECT COUNT(*) FROM maker_series_works x WHERE x.series_id = s.id) AS n,
      (SELECT COUNT(*) FROM maker_series_chapters c WHERE c.series_id = s.id) AS chapters,
      (SELECT w.slug FROM maker_series_works x JOIN works w ON w.id = x.work_id WHERE x.series_id = s.id ORDER BY x.pos, w.id LIMIT 1) AS cover
      FROM maker_series s WHERE s.maker_id = ? ORDER BY s.updated_at DESC, s.id DESC LIMIT 200`).all(m.id);
  const one = (m, slug) => db.prepare('SELECT id, maker_id, slug, title, note FROM maker_series WHERE slug = ? AND maker_id = ?').get(String(slug || ''), m.id);
  const chaptersOf = s => db.prepare('SELECT id, title, note, pos FROM maker_series_chapters WHERE series_id = ? ORDER BY pos, id LIMIT 200').all(s.id);
  // The works, in the series' order: chapter by chapter, then what is not yet in a chapter.
  const worksOf = s => db.prepare(`SELECT w.id, w.slug, w.title, w.status, w.taken_at, w.created_at, x.chapter_id, x.pos
      FROM maker_series_works x JOIN works w ON w.id = x.work_id WHERE x.series_id = ? AND w.maker_id = ? AND w.status IN ('held','hidden') ORDER BY x.pos, w.id LIMIT ${MOST}`).all(s.id, s.maker_id);
  function inOrder(s) {
    const chs = chaptersOf(s), ws = worksOf(s), by = new Map(chs.map(c => [c.id, []])), loose = [];
    for (const w of ws) { const l = w.chapter_id != null && by.get(Number(w.chapter_id)); if (l) l.push(w); else loose.push(w); }
    return { chs: chs.map(c => ({ ...c, works: by.get(c.id) })), loose, n: ws.length };
  }

  // Put works (the maker's own, by id) at the end of a series, in the order given; what is already in it stays put.
  function add(s, workIds, chapterId = null) {
    const had = Number(db.prepare('SELECT COUNT(*) AS n FROM maker_series_works WHERE series_id = ?').get(s.id).n) || 0;
    let pos = Number(db.prepare('SELECT COALESCE(MAX(pos), 0) AS p FROM maker_series_works WHERE series_id = ?').get(s.id).p) || 0, n = 0;
    const ins = db.prepare('INSERT INTO maker_series_works (series_id, work_id, chapter_id, pos) VALUES (?,?,?,?) ON CONFLICT (series_id, work_id) DO NOTHING');
    for (const id of workIds) { if (had + n >= MOST) break; const r = ins.run(s.id, id, chapterId, ++pos); if (Number(r.changes)) n++; }
    if (n) touch(s.id);
    return n;
  }
  // The maker's own works among these slugs, oldest made first (a selection has no order of its own).
  function ownBySlugs(m, slugs) {
    const list = [...new Set(String(slugs || '').split(',').map(x => x.trim()).filter(Boolean))].slice(0, 500); if (!list.length) return [];
    return db.prepare(`SELECT w.id, w.slug, w.title FROM works w WHERE w.maker_id = ? AND w.status IN ('held','hidden') AND w.slug IN (${list.map(() => '?').join(',')}) ORDER BY COALESCE(w.taken_at, w.created_at), w.id LIMIT 500`).all(m.id, ...list);
  }
  function create(m, title) {
    const t = text(title, 120); if (!t) return null;
    let slug = slugify(t), i = 2; while (db.prepare('SELECT 1 FROM maker_series WHERE slug = ?').get(slug)) slug = `${slugify(t)}-${i++}`;
    db.prepare('INSERT INTO maker_series (maker_id, slug, title) VALUES (?,?,?)').run(m.id, slug, t);
    return one(m, slug);
  }

  // ---------- the pages ----------
  const count = (n, a, b) => `${Number(n).toLocaleString('en-US')} ${Number(n) === 1 ? a : b}`;
  const page = (res, title, body) => { res.set('Cache-Control', 'private, no-store'); res.send(V.layout({ title: `${title} · Watermark`, path: '/account/series', studio: true, body })); };
  const need = (req, res) => { const m = makerOf(req); if (!m) { if (req.method === 'GET') res.redirect('/signin?next=' + encodeURIComponent('/account/series')); else res.sendStatus(401); return null; } return m; };

  app.get('/account/series', (req, res) => {
    const m = need(req, res); if (!m) return; V.setDeskPath && V.setDeskPath('/account/table');
    const list = seriesOf(m), ok = req.query.ok ? String(req.query.ok).slice(0, 200) : '';
    page(res, 'Your series', `<section class="studio-wrap dvd msr"><a class="dvd-back" href="/account/table">${I.back || ''}<span>The Library</span></a>
<header class="dvd-h"><div><p class="k">The Library</p><h1>Series.</h1><p class="dvd-l">A body of work with a name, in chapters, in an order. A photograph can be in more than one, and stays where it is in the archive. Only you see a series.</p></div></header>${ok ? `<p class="dvd-ok" role="status">${esc(ok)}</p>` : ''}
<form method="post" action="/account/series" class="gps-new"><label><span>Begin a series</span><input name="title" required maxlength="120" placeholder="Its name"></label><button class="buy-btn">Begin</button></form>
${list.length ? `<ul class="msr-list">${list.map(s => `<li><a href="/account/series/${esc(s.slug)}">${s.cover ? `<img src="/img/${esc(s.cover)}/thumb" alt="" loading="lazy" decoding="async">` : '<span class="msr-none" aria-hidden="true"></span>'}<span><b>${esc(s.title)}</b><small>${count(s.n, 'photograph', 'photographs')}${Number(s.chapters) ? ` · ${count(s.chapters, 'chapter', 'chapters')}` : ''}</small></span></a></li>`).join('')}</ul>` : '<p class="dvd-empty">No series yet. Begin one here, or select photographs in the archive and add them to a series from the menu.</p>'}</section>`);
  });
  app.post('/account/series', (req, res) => {
    const m = need(req, res); if (!m) return;
    const s = create(m, (req.body || {}).title); if (!s) return res.redirect('/account/series?ok=' + encodeURIComponent('A series needs a name.'));
    res.redirect(303, `/account/series/${s.slug}`);
  });

  // From the Library: a selection, and the choice of where it goes.
  app.post('/account/series/pick', (req, res) => {
    const m = need(req, res); if (!m) return;
    const ws = ownBySlugs(m, (req.body || {}).slugs); if (!ws.length) return res.redirect(303, '/account/table');
    const list = seriesOf(m), carry = `<input type="hidden" name="slugs" value="${esc(ws.map(w => w.slug).join(','))}">`;
    page(res, 'Into a series', `<section class="studio-wrap dvd msr"><a class="dvd-back" href="/account/table">${I.back || ''}<span>The archive</span></a><header class="dvd-h"><div><p class="k">The Library · Series</p><h1>Into a series.</h1><p class="dvd-l">${count(ws.length, 'photograph', 'photographs')} selected. Nothing moves in the archive.</p></div></header>
<p class="msr-strip">${ws.slice(0, 12).map(w => `<img src="/img/${esc(w.slug)}/thumb" alt="" loading="lazy" decoding="async">`).join('')}${ws.length > 12 ? `<span>and ${ws.length - 12} more</span>` : ''}</p>
${list.length ? `<ul class="msr-pick">${list.map(s => `<li><form method="post" action="/account/series/add">${carry}<input type="hidden" name="to" value="${s.id}"><button class="dvd-b">${esc(s.title)} <small>${count(s.n, 'photograph', 'photographs')}</small></button></form></li>`).join('')}</ul>` : ''}
<form method="post" action="/account/series/add" class="gps-new">${carry}<input type="hidden" name="to" value="new"><label><span>${list.length ? 'Or a new series' : 'A new series'}</span><input name="title" required maxlength="120" placeholder="Its name"></label><button class="buy-btn">Begin it with these</button></form></section>`);
  });
  app.post('/account/series/add', (req, res) => {
    const m = need(req, res); if (!m) return; const b = req.body || {};
    const ws = ownBySlugs(m, b.slugs); if (!ws.length) return res.redirect(303, '/account/series');
    const s = b.to === 'new' ? create(m, b.title) : db.prepare('SELECT id, maker_id, slug, title FROM maker_series WHERE id = ? AND maker_id = ?').get(Number(b.to) || 0, m.id);
    if (!s) return res.redirect(303, '/account/series?ok=' + encodeURIComponent('That series could not be found.'));
    const n = add(s, ws.map(w => w.id));
    res.redirect(303, `/account/series/${s.slug}?ok=` + encodeURIComponent(n ? `${count(n, 'photograph', 'photographs')} added.${n < ws.length ? ' The rest were already here.' : ''}` : 'Those were already in this series.'));
  });

  app.get('/account/series/:slug', (req, res) => {
    const m = need(req, res); if (!m) return; V.setDeskPath && V.setDeskPath('/account/table');
    const s = one(m, req.params.slug); if (!s) return res.redirect('/account/series');
    const { chs, loose, n } = inOrder(s), ok = req.query.ok ? String(req.query.ok).slice(0, 200) : '', act = `/account/series/${esc(s.slug)}`;
    const tile = w => `<li><label><input type="checkbox" name="w" value="${w.id}" form="msr-acts" aria-label="${esc(tidy(w.title))}"><img src="/img/${esc(w.slug)}/thumb" alt="" loading="lazy" decoding="async"></label><a href="/wander?in=${encodeURIComponent('myseries:' + s.slug)}&amp;at=${encodeURIComponent(w.slug)}" title="Look at it large">${esc(tidy(w.title))}</a>${w.status === 'hidden' ? '<small>In the archive</small>' : '<small>On view</small>'}</li>`;
    const grid = ws => (ws.length ? `<ul class="msr-grid">${ws.map(tile).join('')}</ul>` : '<p class="note">Nothing in this chapter yet. Tick photographs below or in another chapter and move them here.</p>');
    page(res, s.title, `<section class="studio-wrap dvd msr"><a class="dvd-back" href="/account/series">${I.back || ''}<span>Series</span></a>
<header class="dvd-h"><div><p class="k">The Library · A series</p><h1>${esc(s.title)}</h1>${s.note ? `<p class="dvd-l">${esc(s.note)}</p>` : ''}<p class="msr-sum">${count(n, 'photograph', 'photographs')}${chs.length ? ` · ${count(chs.length, 'chapter', 'chapters')}` : ''}</p></div>${n ? `<p class="msr-look"><a class="buy-btn" href="/wander?in=${encodeURIComponent('myseries:' + s.slug)}">Look through it</a> <a class="link" href="/account/series/${encodeURIComponent(s.slug)}/checklist.pdf">Checklist (PDF)</a></p>` : ''}</header>${ok ? `<p class="dvd-ok" role="status">${esc(ok)}</p>` : ''}
${n ? '' : '<p class="dvd-empty">Nothing in this series yet. In <a href="/account/table">the archive</a>, select photographs and choose &ldquo;Add to a series&rdquo; from the menu.</p>'}
${chs.map((c, i) => `<section class="msr-ch" id="c${c.id}"><h2>${esc(c.title)} <span>${count(c.works.length, 'photograph', 'photographs')}</span></h2>${c.note ? `<p class="msr-note">${esc(c.note)}</p>` : ''}${grid(c.works)}
<details class="gps-more"><summary>This chapter: its name, its words, its place</summary><form method="post" action="${act}" class="gps-alf"><input type="hidden" name="do" value="chapter-save"><input type="hidden" name="chapter" value="${c.id}"><label><span>Its name</span><input name="title" required maxlength="120" value="${esc(c.title)}"></label><label><span>A few words, in your voice</span><textarea name="note" rows="3" maxlength="1200">${esc(c.note || '')}</textarea></label><button class="dvd-b">Keep</button></form>
<p class="msr-move">${i > 0 ? `<form method="post" action="${act}" class="inline"><input type="hidden" name="do" value="chapter-up"><input type="hidden" name="chapter" value="${c.id}"><button class="link">Move it earlier</button></form>` : ''}${i < chs.length - 1 ? `<form method="post" action="${act}" class="inline"><input type="hidden" name="do" value="chapter-down"><input type="hidden" name="chapter" value="${c.id}"><button class="link">Move it later</button></form>` : ''}<form method="post" action="${act}" class="inline"><input type="hidden" name="do" value="chapter-drop"><input type="hidden" name="chapter" value="${c.id}"><button class="link">Take the chapter away (its photographs stay in the series)</button></form></p></details></section>`).join('')}
${loose.length ? `<section class="msr-ch" id="c0"><h2>${chs.length ? 'Not yet in a chapter' : 'The photographs'} <span>${count(loose.length, 'photograph', 'photographs')}</span></h2>${grid(loose)}</section>` : ''}
${n ? `<form method="post" action="${act}" id="msr-acts" class="msr-acts"><p class="k">With the photographs you ticked</p>${chs.length ? `<label><span>Move to</span><select name="chapter">${chs.map(c => `<option value="${c.id}">${esc(c.title)}</option>`).join('')}<option value="0">No chapter</option></select></label><button class="dvd-b" name="do" value="move">Move</button>` : ''}<button class="link" name="do" value="remove">Take out of the series</button></form>` : ''}
<form method="post" action="${act}" class="gps-new"><input type="hidden" name="do" value="chapter-new"><label><span>A new chapter</span><input name="title" required maxlength="120" placeholder="Its name"></label><button class="dvd-b">Add the chapter</button></form>
<details class="gps-more"><summary>The series: its name, its words, its order</summary><form method="post" action="${act}" class="gps-alf"><input type="hidden" name="do" value="details"><label><span>Its name</span><input name="title" required maxlength="120" value="${esc(s.title)}"></label><label><span>A few words, in your voice</span><textarea name="note" rows="4" maxlength="2000">${esc(s.note || '')}</textarea></label><button class="dvd-b">Keep</button></form>
<form method="post" action="${act}" class="gps-alf"><input type="hidden" name="do" value="byday"><button class="link">Set every chapter in order of the day each photograph was made</button></form>
<form method="post" action="${act}" class="gps-alf"><input type="hidden" name="do" value="drop"><label class="gps-sure"><input type="checkbox" name="sure" value="1" required> Take this series apart. Every photograph stays in the archive, as it is.</label><button class="link">Take it apart</button></form></details></section>`);
  });

  app.post('/account/series/:slug', (req, res) => {
    const m = need(req, res); if (!m) return; const s = one(m, req.params.slug); if (!s) return res.redirect(303, '/account/series');
    const b = req.body || {}, back = (msg, hash = '') => res.redirect(303, `/account/series/${s.slug}${msg ? '?ok=' + encodeURIComponent(msg) : ''}${hash}`);
    const chapter = () => db.prepare('SELECT id, title, pos FROM maker_series_chapters WHERE id = ? AND series_id = ?').get(Number(b.chapter) || 0, s.id);
    if (b.do === 'details') { const t = text(b.title, 120); if (t) db.prepare("UPDATE maker_series SET title = ?, note = ?, updated_at = datetime('now') WHERE id = ?").run(t, text(b.note, 2000) || null, s.id); return back('Kept.'); }
    if (b.do === 'chapter-new') { const t = text(b.title, 120); if (!t) return back(''); const p = Number(db.prepare('SELECT COALESCE(MAX(pos), 0) AS p FROM maker_series_chapters WHERE series_id = ?').get(s.id).p) || 0; const id = Number(db.prepare('INSERT INTO maker_series_chapters (series_id, title, pos) VALUES (?,?,?)').run(s.id, t, p + 1).lastInsertRowid); touch(s.id); return back(`“${t}” is added. Tick photographs and move them into it.`, `#c${id}`); }
    if (b.do === 'chapter-save') { const c = chapter(), t = text(b.title, 120); if (c && t) { db.prepare('UPDATE maker_series_chapters SET title = ?, note = ? WHERE id = ?').run(t, text(b.note, 1200) || null, c.id); touch(s.id); } return back('Kept.', c ? `#c${c.id}` : ''); }
    if (b.do === 'chapter-up' || b.do === 'chapter-down') {
      const c = chapter(); if (!c) return back('');
      const list = chaptersOf(s), i = list.findIndex(x => x.id === c.id), j = b.do === 'chapter-up' ? i - 1 : i + 1;
      if (j >= 0 && j < list.length) { [list[i], list[j]] = [list[j], list[i]]; const up = db.prepare('UPDATE maker_series_chapters SET pos = ? WHERE id = ?'); list.forEach((x, k) => up.run(k + 1, x.id)); touch(s.id); }
      return back('', `#c${c.id}`);
    }
    if (b.do === 'chapter-drop') { const c = chapter(); if (c) { db.prepare('UPDATE maker_series_works SET chapter_id = NULL WHERE series_id = ? AND chapter_id = ?').run(s.id, c.id); db.prepare('DELETE FROM maker_series_chapters WHERE id = ?').run(c.id); touch(s.id); } return back(c ? `“${c.title}” is taken away; its photographs are still in the series.` : ''); }
    if (b.do === 'move' || b.do === 'remove') {
      const w = ids(b.w); if (!w.length) return back('Tick the photographs first.');
      const q = w.map(() => '?').join(',');
      if (b.do === 'remove') { const n = Number(db.prepare(`DELETE FROM maker_series_works WHERE series_id = ? AND work_id IN (${q})`).run(s.id, ...w).changes) || 0; touch(s.id); return back(`${count(n, 'photograph', 'photographs')} taken out. ${n === 1 ? 'It is' : 'They are'} still in the archive.`); }
      const c = Number(b.chapter) ? chapter() : null; if (Number(b.chapter) && !c) return back('');
      // Moved photographs go to the end of where they are going, in the order they were in.
      let pos = Number(db.prepare('SELECT COALESCE(MAX(pos), 0) AS p FROM maker_series_works WHERE series_id = ?').get(s.id).p) || 0;
      const rows = db.prepare(`SELECT work_id FROM maker_series_works WHERE series_id = ? AND work_id IN (${q}) ORDER BY pos, work_id LIMIT ${MOST}`).all(s.id, ...w), up = db.prepare('UPDATE maker_series_works SET chapter_id = ?, pos = ? WHERE series_id = ? AND work_id = ?');
      for (const r of rows) up.run(c ? c.id : null, ++pos, s.id, r.work_id);
      touch(s.id); return back(`${count(rows.length, 'photograph', 'photographs')} moved${c ? ` to “${c.title}”` : ' out of any chapter'}.`, c ? `#c${c.id}` : '#c0');
    }
    if (b.do === 'byday') { const up = db.prepare('UPDATE maker_series_works SET pos = ? WHERE series_id = ? AND work_id = ?'); [...worksOf(s)].sort((x, y) => String(x.taken_at || x.created_at || '').localeCompare(String(y.taken_at || y.created_at || '')) || x.id - y.id).forEach((w, k) => up.run(k + 1, s.id, w.id)); touch(s.id); return back('Set in order of the day made.'); }
    if (b.do === 'drop' && b.sure === '1') { db.prepare('DELETE FROM maker_series_works WHERE series_id = ?').run(s.id); db.prepare('DELETE FROM maker_series_chapters WHERE series_id = ?').run(s.id); db.prepare('DELETE FROM maker_series WHERE id = ?').run(s.id); return res.redirect(303, '/account/series?ok=' + encodeURIComponent(`“${s.title}” is taken apart. Every photograph is still in the archive.`)); }
    back('');
  });

  // Wander's set: the series in its order, for its maker (or the Studio) and nobody else.
  function set(req, slug) {
    const s = db.prepare('SELECT id, maker_id, slug, title FROM maker_series WHERE slug = ?').get(String(slug || '')); if (!s) return null;
    const me = makerOf(req); if (!(me && me.id === s.maker_id) && !(isStudio && isStudio(req))) return null;
    const { chs, loose } = inOrder(s);
    return { label: s.title, href: `/account/series/${s.slug}`, works: [...chs.flatMap(c => c.works), ...loose].map(w => ({ slug: w.slug })) };
  }

  app.locals.makerSeries = { set, create, add, seriesOf, one, inOrder };
  return app.locals.makerSeries;
}
module.exports = { mountMakerSeries };
