'use strict';
// Folders (#250; Will, 28 Nov: "Save should work as people know it: a bookmark that can drop into a named collection").
// One press on Save saves, as it did: the work goes on the person's wall "From my wandering" (src/hangs.js). A folder
// is a name the person gives to some of what they saved, and nothing else: no line, no address of its own, never
// public, never counted anywhere. It belongs to one person (buyers.id, the same person a wall belongs to: a stranger
// has one by a cookie from their first Save, and it is carried into their account when they sign in, `carry` below).
// "Folder" is the working word, a draft for Will: "collect" and "collection" mean owning a piece and the house's
// collection, a "wall" is a curator's and may be opened to the street, "Kept" is the notebook.
// Every door here asks whose the folder is before anything else; anyone else gets the house's own "not here", the
// same answer as for a folder that never was.
const I = require('./icons');

const NAME_MAX = 60, FOLDERS_MAX = 200, WORKS_MAX = 1200; // a folder holds what one Wander walks (walk.js WALK_MAX); the two LIMITs below say the same numbers

function mountFolders(app, { db, V, buyerOf }) {
  const { esc } = V;
  db.exec(`CREATE TABLE IF NOT EXISTS save_folders (id INTEGER PRIMARY KEY, buyer_id INTEGER NOT NULL, name TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
    CREATE TABLE IF NOT EXISTS save_folder_works (folder_id INTEGER NOT NULL, work_id INTEGER NOT NULL, at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (folder_id, work_id))`);

  // Who is asking, without making anyone: the person's own row, or a signed-in maker's.
  const me = req => {
    const b = buyerOf(req); if (b) return b;
    const m = app.locals.accounts && app.locals.accounts.makerOf ? app.locals.accounts.makerOf(req) : null; if (!m) return null;
    return (m.buyer_id && db.prepare('SELECT * FROM buyers WHERE id=?').get(m.buyer_id)) || (m.email && db.prepare('SELECT * FROM buyers WHERE email=?').get(m.email)) || null;
  };
  // The one question every door asks: this folder, only if it is this person's.
  const own = (req, id) => { const b = me(req); if (!b || !/^\d{1,12}$/.test(String(id))) return null; return db.prepare('SELECT id, buyer_id, name FROM save_folders WHERE id=? AND buyer_id=?').get(Number(id), b.id) || null; };
  // (Plain statements, so scripts/sql-check.js reads each: named columns, a LIMIT on every list.)
  const mine = b => (b ? db.prepare("SELECT f.id, f.name, (SELECT COUNT(*) FROM save_folder_works x JOIN works w ON w.id=x.work_id WHERE x.folder_id=f.id AND w.status='held') AS n, (SELECT w.slug FROM save_folder_works x JOIN works w ON w.id=x.work_id WHERE x.folder_id=f.id AND w.status='held' ORDER BY x.at DESC, w.id DESC LIMIT 1) AS first FROM save_folders f WHERE f.buyer_id=? ORDER BY f.updated_at DESC, f.id DESC LIMIT 200").all(b.id) : []);
  const worksOf = f => db.prepare("SELECT w.id, w.slug, w.title, w.width, w.height, w.maker_id FROM save_folder_works x JOIN works w ON w.id=x.work_id WHERE x.folder_id=? AND w.status='held' ORDER BY x.at DESC, w.id DESC LIMIT 1200").all(f.id);
  const touch = id => db.prepare("UPDATE save_folders SET updated_at=datetime('now') WHERE id=?").run(id);
  const tidyName = s => String(s || '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
  const count = n => `${n} work${n === 1 ? '' : 's'}`;
  // For the sheet in Wander: the person's folders, and whether this work is in each.
  const sheet = (b, w) => {
    const has = new Set(b && w ? db.prepare('SELECT x.folder_id FROM save_folder_works x JOIN save_folders f ON f.id=x.folder_id WHERE f.buyer_id=? AND x.work_id=?').all(b.id, w.id).map(r => Number(r.folder_id)) : []);
    return mine(b).map(f => ({ id: Number(f.id), name: f.name, n: Number(f.n), has: has.has(Number(f.id)) }));
  };
  // The set Wander walks (walk.js `folder:<id>`): the owner's, or nothing.
  const set = (req, id) => { const f = own(req, id); if (!f) return null; return { label: f.name, href: `/yours/folder/${f.id}`, works: worksOf(f) }; };

  const wantsJSON = req => !!((req.body || {}).json) || /json/.test(String(req.get('accept') || ''));
  const noStore = res => res.set('Cache-Control', 'private, no-store').set('X-Robots-Tag', 'noindex');

  app.get('/api/folders', (req, res) => {
    const b = me(req); const slug = String(req.query.work || '').slice(0, 200);
    const w = b && slug ? db.prepare("SELECT id FROM works WHERE slug=? AND status='held'").get(slug) : null;
    noStore(res).json({ ok: true, folders: sheet(b, w) });
  });

  // Into a folder of mine, or a new one by name. The work is saved as well (the wall Save uses), so a folder taken
  // away later leaves it saved.
  app.post('/yours/folders/add', (req, res) => {
    const x = req.body || {}; const json = wantsJSON(req); noStore(res);
    const w = db.prepare("SELECT id, slug FROM works WHERE slug=? AND status='held'").get(String(x.work || '').slice(0, 200)); if (!w) return res.sendStatus(404);
    let f = null, b = null;
    if (x.folder) { f = own(req, x.folder); if (!f) return res.sendStatus(404); b = db.prepare('SELECT * FROM buyers WHERE id=?').get(f.buyer_id); }
    else {
      const name = tidyName(x.name); if (!name) return json ? res.status(400).json({ ok: false, why: 'name' }) : res.redirect(`/wander?at=${encodeURIComponent(w.slug)}`);
      b = app.locals.hangs.ensure(req, res); // as Save does: a stranger is given a row of their own, kept by a cookie
      f = db.prepare('SELECT id, buyer_id, name FROM save_folders WHERE buyer_id=? AND lower(name)=lower(?) ORDER BY id LIMIT 1').get(b.id, name) || null;
      if (!f) {
        if (db.prepare('SELECT COUNT(*) AS n FROM save_folders WHERE buyer_id=?').get(b.id).n >= FOLDERS_MAX) return json ? res.status(400).json({ ok: false, why: 'many' }) : res.redirect('/yours?k=folders');
        const id = db.prepare('INSERT INTO save_folders (buyer_id, name) VALUES (?,?)').run(b.id, name).lastInsertRowid;
        f = { id: Number(id), buyer_id: b.id, name };
      }
    }
    if (db.prepare('SELECT COUNT(*) AS n FROM save_folder_works WHERE folder_id=?').get(f.id).n >= WORKS_MAX) return json ? res.status(400).json({ ok: false, why: 'full' }) : res.redirect(`/yours/folder/${f.id}`);
    db.prepare('INSERT OR IGNORE INTO save_folder_works (folder_id, work_id) VALUES (?,?)').run(f.id, w.id); touch(f.id);
    try { app.locals.hangs.saved(b, w); } catch (e) { /* the folder holds it either way */ }
    if (json) return res.json({ ok: true, folder: { id: Number(f.id), name: f.name }, folders: sheet(b, w) });
    res.redirect(`/yours/folder/${f.id}`);
  });
  // Out of the folder. The work stays saved.
  app.post('/yours/folder/:id/take', (req, res) => {
    const f = own(req, req.params.id); noStore(res); if (!f) return res.sendStatus(404);
    const w = db.prepare('SELECT id FROM works WHERE slug=?').get(String((req.body || {}).work || '').slice(0, 200));
    if (w) { db.prepare('DELETE FROM save_folder_works WHERE folder_id=? AND work_id=?').run(f.id, w.id); touch(f.id); }
    if (wantsJSON(req)) return res.json({ ok: true, folders: sheet(me(req), w) });
    res.redirect(`/yours/folder/${f.id}`);
  });
  app.post('/yours/folder/:id/rename', (req, res) => {
    const f = own(req, req.params.id); noStore(res); if (!f) return res.sendStatus(404);
    const name = tidyName((req.body || {}).name);
    if (name) db.prepare("UPDATE save_folders SET name=?, updated_at=datetime('now') WHERE id=?").run(name, f.id);
    res.redirect(`/yours/folder/${f.id}`);
  });
  // The folder goes; what was in it stays saved (on the wall Save uses) and in any other folder.
  app.post('/yours/folder/:id/delete', (req, res) => {
    const f = own(req, req.params.id); noStore(res); if (!f) return res.sendStatus(404);
    db.transaction(() => { db.prepare('DELETE FROM save_folder_works WHERE folder_id=?').run(f.id); db.prepare('DELETE FROM save_folders WHERE id=?').run(f.id); })();
    res.redirect('/yours?k=folders');
  });

  // One folder: a grid of squares; a square opens Wander in the folder, at that work.
  app.get('/yours/folder/:id', (req, res) => {
    noStore(res);
    if (!me(req)) return res.redirect('/signin?next=' + encodeURIComponent('/yours')); // signed out: the door, and then You (never a word about the folder)
    const f = own(req, req.params.id); if (!f) return res.sendStatus(404);
    const works = worksOf(f); const key = encodeURIComponent(`folder:${f.id}`);
    const body = `<section class="fld">
<p class="fld-back"><a href="/yours?k=folders">${I.back || ''}<span>You</span></a></p>
<header class="fld-h"><p class="k">Folder · private to you</p><h1>${esc(f.name)}</h1><p class="fld-n">${count(works.length)}</p></header>
<div class="fld-acts">${works.length ? `<a class="fld-a" href="/wander?in=${key}">Wander them</a>` : ''}<details class="fld-d"><summary class="fld-a">Rename</summary><form method="post" action="/yours/folder/${f.id}/rename" class="fld-f"><label for="fld-name">Name</label><input id="fld-name" name="name" value="${esc(f.name)}" maxlength="${NAME_MAX}" required autocomplete="off"><button>Save the name</button></form></details><details class="fld-d"><summary class="fld-a">Delete</summary><form method="post" action="/yours/folder/${f.id}/delete" class="fld-f"><p>The folder goes. The works in it stay saved.</p><button>Delete this folder</button></form></details></div>
${works.length ? `<ul class="fld-grid">${works.map(w => `<li><a href="/wander?in=${key}&amp;at=${encodeURIComponent(w.slug)}"><img src="/img/${esc(w.slug)}/thumb" alt="${esc(w.title || 'Untitled')}" loading="lazy" draggable="false"></a><form method="post" action="/yours/folder/${f.id}/take"><input type="hidden" name="work" value="${esc(w.slug)}"><button aria-label="Remove ${esc(w.title || 'this work')} from this folder">Remove</button></form></li>`).join('')}</ul>` : '<p class="fld-none">Nothing in this folder yet. In Wander, hold Save to put a work in it.</p>'}
</section>`;
    res.send(V.layout({ title: `${f.name} · You · Watermark`, path: '/yours', body }));
  });

  // A stranger who saved and then signs in to an account they already had: their folders come with them. A folder of
  // the same name is joined to the account's own.
  function carry(fromId, toId) {
    if (!fromId || !toId || fromId === toId) return;
    for (const f of db.prepare('SELECT id, name FROM save_folders WHERE buyer_id=? ORDER BY id LIMIT 200').all(fromId)) {
      const to = db.prepare('SELECT id FROM save_folders WHERE buyer_id=? AND lower(name)=lower(?) ORDER BY id LIMIT 1').get(toId, f.name);
      if (!to) { db.prepare('UPDATE save_folders SET buyer_id=? WHERE id=?').run(toId, f.id); continue; }
      db.prepare('INSERT OR IGNORE INTO save_folder_works (folder_id, work_id, at) SELECT ?, work_id, at FROM save_folder_works WHERE folder_id=?').run(to.id, f.id);
      db.prepare('DELETE FROM save_folder_works WHERE folder_id=?').run(f.id); db.prepare('DELETE FROM save_folders WHERE id=?').run(f.id);
    }
  }

  app.locals.folders = { me, own, mine, worksOf, sheet, set, carry, count, NAME_MAX, FOLDERS_MAX, WORKS_MAX };
  return app.locals.folders;
}

module.exports = { mountFolders };
