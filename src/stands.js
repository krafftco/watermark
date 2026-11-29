// Where it stands (Will, 28 Nov, #254: "real makers must be able to put their work on the platform, and the house must
// stay a place of great work"; the open Wander shows only the edit, and nothing told a new maker so). A maker is told,
// for her work as a whole and on each picture, where it is: in the vault, on her own page, in Discover's walks, in the
// house's Wander; with the one plain reason and what would bring it in. Never a score, a rank or a comparison.
//
// Nothing here decides anything. It reads the standard where the standard lives and says it back:
//   on her page          works.status='held' (hers to publish; a picture she keeps back, works.keep_back, is said so)
//   Discover's walks     the wall standard (wall.js `holds`: a file that fills a screen, not read as soft or blank)
//   the house's Wander   the wall standard, and the halls (museums.js `hallSql`: every work of a maker the house has
//                        invited; from a maker's own museum, door='record', a work that earned the hall), and the edit
//                        (ready.js `editSql`: three stars and up, or a jewel, once the house holds WANDER_FLOOR of it)
// `of(w, m)` is one picture, read from the row in hand (no question asked). `whole(m)` is her work: the counts the
// desk already asks (one grouped question, from an index), and one more over what is on view and graded, CAP rows at
// most, so no page walks her archive. `enter()` (the worker's chore) marks a picture the first time it passes into
// the open Wander (`works.wander_at`) and tells her once, by the bell; the studio shows that word once.
'use strict';
const WALL = require('./wall');
const CAP = Number(process.env.STANDS_CAP || 2000);
const ENTER_MIN = Number(process.env.STANDS_ENTER_MIN || 5);
const ENTER_MAX = 500;
// What a row must carry for `of` (a list names these; frick is asked as a flag, never whole).
const COLS = (a = 'w') => `${a}.keep_back, ${a}.hall, ${a}.wall, ${a}.vol_page, ${a}.copies_at, ${a}.zone, CASE WHEN COALESCE(${a}.frick,'') LIKE '%"verdict":"down"%' THEN 1 ELSE 0 END AS frick_down`;

function mountStands(app, { db, V }) {
  const { esc, tidy } = V;
  if (!db.prepare("SELECT 1 FROM pragma_table_info('works') WHERE name='wander_at'").get()) db.exec('ALTER TABLE works ADD COLUMN wander_at TEXT');
  const floor = () => (app.locals.ready && app.locals.ready.floor ? app.locals.ready.floor() : false);
  const ours = m => !!m && ['maker', 'estate'].includes(m.kind || 'maker'); // a photographer's or an estate's statement; a museum's wall is another matter
  const n = x => Number(x || 0).toLocaleString('en-US');
  const graded = w => Number(w.stars || 0) >= 3 || !!Number(w.curated || 0);

  // One picture. { key, page, discover, wander, short, line, next: { t, href } | null }, or null when it is not hers to hear
  // (a work in restoration, a work the house holds for a look).
  function of(w, m) {
    if (!w || !ours(m)) return null;
    const page = `/m/${V.makerSlug ? V.makerSlug(m) : m.handle}`;
    if (w.status === 'hidden') {
      if (Number(w.keep_back || 0)) return { key: 'kept', page: false, discover: false, wander: false, short: 'Kept back by you', line: 'Kept back by you. It stays in the vault and hangs nowhere until you let it go.', next: { t: 'Hang your best', href: '/account/hang' } };
      return { key: 'vault', page: false, discover: false, wander: false, short: 'In the vault', line: 'In the vault, private. It is not on view anywhere.', next: { t: 'Publish it and it is on your page', href: `/account/works/${encodeURIComponent(w.slug)}` } };
    }
    if (w.status !== 'held') return null;
    const out = (key, short, line, next = null, discover = false) => ({ key, page: true, discover, wander: false, short, line, next });
    if (w.wall === 'off') return out('house', 'On your page', 'On your page. The house keeps this one off its own walls.');
    const long = Math.max(Number(w.width || 0), Number(w.height || 0));
    if (w.wall !== 'on') {
      if (long < WALL.WALL_MIN_PX) return out('size', 'On your page', `On your page. Not yet on the house’s walls: its file is ${long ? `${n(long)} px` : 'of unknown size'} on the long side, and they need ${n(WALL.WALL_MIN_PX)} so a picture fills a screen.`, { t: 'Send the full file; it takes this one’s place', href: '/account/upload' });
      const down = w.frick_down != null ? !!Number(w.frick_down) : /"verdict":"down"/.test(String(w.frick || ''));
      if (down) { const h = WALL.holds({ ...w, frick: w.frick || '{"verdict":"down"}' }); const why = /^read by the standard: (.+)$/.exec(h.why || ''); return out('reading', 'On your page', `On your page. Not yet on the house’s walls: the file was read as ${why && why[1] !== 'below it' ? why[1] : 'short of what fills a screen cleanly'}.`, { t: 'Send a better file; it takes this one’s place', href: '/account/upload' }); }
    }
    if (Number(w.vol_page || 0)) return out('volume', 'On your page', 'On your page. A page of a bound volume: the house’s walls meet the volume once, at its first page.');
    const mature = (w.zone || 'all') !== 'all';
    const disc = !mature; // Discover's walks by place, time and kind hold to the wall standard alone (walk.js, look.js)
    const D = disc ? ' It can be met in Discover’s walks by place, time and kind.' : '';
    const needsGrade = floor() && !graded(w);
    const g = Number(w.stars || 0) ? `graded ${Number(w.stars)}` : 'not graded yet';
    if (m.door === 'record' && !Number(w.hall || 0)) return out('hall', 'On your page', `On your page. Not yet in the house’s Wander: it enters once someone collects it, a curator hangs it on a public wall, or two people call Bravo${needsGrade ? ', and you have graded it three stars or more' : ''}.${D}`, { t: 'Your page, to share', href: page }, disc);
    if (needsGrade) return out('grade', 'On your page', `On your page. Not yet in the house’s Wander: Wander draws from what you have graded three stars or more, and this one is ${g}.${D}`, { t: 'Grade it in the Library', href: '/account/table?pub=public' }, disc);
    if (WALL.gate() && !w.copies_at) return out('copies', 'On your page', 'On your page. Its display copies are being made; it enters the house’s Wander by itself when they are.');
    if (mature) return { key: 'mature', page: true, discover: false, wander: true, short: 'On your page · in Wander, adult rooms', line: 'On your page, and in the house’s Wander for visitors who have opened the adult rooms.', next: null };
    return { key: 'in', page: true, discover: true, wander: true, short: 'On your page · in Wander', line: 'On your page, in Discover and in the house’s Wander.', next: null };
  }
  // What a list carries for each row: the short words, and the sentence.
  const brief = (w, m) => { const s = of(w, m); return s ? { k: s.key, t: s.short, line: s.line + (s.next ? ` ${s.next.t}.` : '') } : null; };
  // On the picture's own record.
  function block(w, m) {
    const s = of(w, m); if (!s) return '';
    return `<section class="wis wis-one" id="stands"><h2>Where it stands</h2><p class="wis-l${s.wander ? ' wis-in' : ''}">${esc(s.line)}${s.next ? ` <a href="${esc(s.next.href)}">${esc(s.next.t)}</a>.` : ''}</p></section>`;
  }

  // Her work as a whole. `counted` is the desk's grouped count (stars, status, curated → n) when the page already asked it.
  function whole(m, { counted = null } = {}) {
    if (!ours(m)) return null;
    const rows = counted || db.prepare("SELECT COALESCE(stars,0) AS s, status, COALESCE(curated,0) AS c, COUNT(*) AS n FROM works WHERE maker_id=? GROUP BY COALESCE(stars,0), status, COALESCE(curated,0)").all(m.id);
    const tally = f => rows.reduce((a, r) => a + (f(r) ? Number(r.n) : 0), 0);
    const G = r => Number(r.s) >= 3 || Number(r.c) === 1;
    const vault = tally(r => r.status === 'hidden'), page = tally(r => r.status === 'held'), pageGraded = tally(r => r.status === 'held' && G(r));
    const fl = floor(); const pool = fl ? pageGraded : page; // what the second question may look at
    let seen = { n: 0, inw: 0, hall: 0, wallok: 0 };
    if (pool) {
      const edit = app.locals.editSql ? app.locals.editSql('w') : '';
      const r = db.prepare(`SELECT COUNT(*) AS n, SUM(CASE WHEN COALESCE(w.zone,'all')='all'${edit} THEN 1 ELSE 0 END) AS inw, SUM(CASE WHEN w.hall=1 THEN 1 ELSE 0 END) AS hall, SUM(CASE WHEN 1=1${WALL.sql('w')} THEN 1 ELSE 0 END) AS wallok
        FROM (SELECT id, maker_id, stars, curated, hall, wall, width, height, frick, vol_page, copies_at, zone FROM works WHERE maker_id=? AND status='held'${fl ? ' AND (stars>=3 OR curated=1)' : ''} LIMIT ${CAP}) w`).get(m.id);
      seen = { n: Number(r.n || 0), inw: Number(r.inw || 0), hall: Number(r.hall || 0), wallok: Number(r.wallok || 0) };
    }
    const more = pool > seen.n; // more on view and graded than one question reads: the count is "or more"
    const state = !page ? 'vault' : !seen.inw ? 'page' : 'wander';
    let why = null;
    if (state === 'page') why = m.door === 'record' && !seen.hall ? 'hall' : fl && !pageGraded ? 'grade' : seen.n && !seen.wallok ? 'file' : 'each';
    return { state, why, vault, page, pageGraded, wander: seen.inw, more, door: m.door || null };
  }
  const WHY = {
    hall: m => ['Your pictures enter the house’s Wander one at a time: each once someone collects it, a curator hangs it on a public wall, or two people call Bravo. Until then your page is its wall, and yours to share.', { t: 'Your page', href: `/m/${V.makerSlug ? V.makerSlug(m) : m.handle}` }],
    grade: () => ['The house’s Wander draws from what each maker has graded three stars or more. Nothing you have on view is graded that yet.', { t: 'Grade in the Library', href: '/account/table?pub=public' }],
    file: () => [`The house’s walls need a file of ${n(WALL.WALL_MIN_PX)} px on the long side, read as sharp, so a picture fills a screen. What you have graded is not there yet.`, { t: 'Send the full files', href: '/account/upload' }],
    each: () => ['Each picture says its own reason on its record.', { t: 'Open the Library', href: '/account/table?pub=public' }],
  };
  // The studio's panel. `tell` is the word said once (the bell's unread notice of a picture entering), or null.
  function panel(m, { counted = null, tell = null } = {}) {
    const W = whole(m, { counted }); if (!W || !(W.vault + W.page)) return ''; // nothing held yet: the first steps say what to do (#253)
    const fig = (b, i, href) => `<${href ? `a href="${esc(href)}"` : 'span'}><b>${b}</b><i>${i}</i></${href ? 'a' : 'span'}>`;
    let line, next;
    if (W.state === 'vault') { line = 'Nothing is on view yet. Your work is in the vault, private, until you publish it.'; next = { t: 'Publish from the Library', href: '/account/table?f=private' }; }
    else if (W.state === 'page') [line, next] = WHY[W.why](m);
    else if (W.wander < W.page || W.more) { line = 'The rest of what is on view says its own reason, each on its record.'; next = { t: 'Open the Library', href: '/account/table?pub=public' }; }
    else { line = 'All of what you have on view is in the house’s Wander.'; next = null; }
    return `<section class="wis" id="stands" aria-label="Where your work stands"><h2 class="wis-k">Where your work stands</h2>
<p class="wis-f">${fig(n(W.vault), 'in the vault, private', W.vault ? '/account/table?f=private' : null)}${fig(n(W.page), 'on your page', W.page ? `/m/${V.makerSlug ? V.makerSlug(m) : m.handle}` : null)}${fig(W.wander ? n(W.wander) + (W.more ? ' or more' : '') : 'None yet', 'in the house’s Wander', null)}</p>
${tell ? `<p class="wis-new" role="status">${esc(tell)}</p>` : ''}<p class="wis-l">${esc(line)}${next ? ` <a href="${esc(next.href)}">${esc(next.t)}</a>.` : ''}</p></section>`;
  }
  // The word waiting for her, said once: the newest unread notice of a picture entering, marked read as it is shown.
  function word(m) {
    try {
      const r = db.prepare("SELECT id, title FROM notices WHERE maker_id=? AND kind='wander' AND read_at IS NULL ORDER BY id DESC LIMIT 1").get(m.id); if (!r) return null;
      db.prepare("UPDATE notices SET read_at=datetime('now') WHERE maker_id=? AND kind='wander' AND read_at IS NULL").run(m.id);
      return r.title;
    } catch (e) { return null; }
  }

  // A picture's first day in the open Wander. The worker's chore: the first pass marks what is already there and says
  // nothing (no one is told about work that has hung for months); after it, each picture found passing is marked and
  // its maker told once, one notice a maker a pass. Only while the edit is the standard (the house holds its floor).
  const IN = "w.wander_at IS NULL AND w.status='held' AND COALESCE(w.zone,'all')='all' AND w.maker_id IN (SELECT id FROM makers WHERE COALESCE(kind,'maker') IN ('maker','estate'))";
  function enter() {
    if (!floor() || !app.locals.editSql) return { marked: 0, told: 0 };
    const begun = db.prepare("SELECT v FROM settings WHERE k='stands_begun'").get();
    if (!begun) {
      const marked = db.prepare(`UPDATE works SET wander_at=datetime('now') WHERE id IN (SELECT w.id FROM works w WHERE ${IN}${app.locals.editSql('w')})`).run().changes;
      db.prepare("INSERT INTO settings (k, v) VALUES ('stands_begun', ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(new Date().toISOString());
      return { marked, told: 0, first: true };
    }
    const rows = db.prepare(`SELECT w.id, w.slug, w.title, w.maker_id FROM works w WHERE ${IN}${app.locals.editSql('w')} ORDER BY w.id LIMIT ${ENTER_MAX}`).all();
    if (!rows.length) return { marked: 0, told: 0 };
    const mark = db.prepare("UPDATE works SET wander_at=datetime('now') WHERE id=? AND wander_at IS NULL"); const by = new Map(); let marked = 0;
    for (const w of rows) { if (!mark.run(w.id).changes) continue; marked++; const a = by.get(Number(w.maker_id)) || []; a.push(w); by.set(Number(w.maker_id), a); } // a second copy of the worker marks nothing twice
    let told = 0;
    for (const [maker_id, ws] of by) {
      const title = ws.length === 1 ? `${tidy(ws[0].title || 'A picture of yours')} is now in the house’s Wander` : `${n(ws.length)} of your pictures are now in the house’s Wander`;
      try { if (app.locals.notify && app.locals.notify.tell) { Promise.resolve(app.locals.notify.tell({ maker_id, kind: 'wander', title, body: 'Visitors walking the house will come upon ' + (ws.length === 1 ? 'it' : 'them') + '. Nothing else has changed: the work is yours, on your page as before.', href: '/account#stands', slug: ws.length === 1 ? ws[0].slug : null })).catch(() => {}); told++; } } catch (e) { /* the mark stands; the word is a nicety */ }
    }
    return { marked, told };
  }
  if (!app.locals.noTimers && require('./role').chores) setInterval(() => { try { enter(); } catch (e) { console.error('[stands] enter', e.message); } }, ENTER_MIN * 60000).unref();

  app.locals.stands = { of, brief, block, whole, panel, word, enter, COLS, CAP, ours };
  return app.locals.stands;
}
module.exports = { mountStands, COLS };
