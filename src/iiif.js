// IIIF (Will, 19 Oct: build what museums need so they plug straight in; the Met should use this platform, not build
// its own). Museums already speak IIIF: every serious collection publishes Presentation manifests and serves
// pictures through the Image API. So Watermark takes a manifest URL and brings a collection in (every canvas
// becomes a held work, its full-size picture fetched once, fingerprinted, sealed in the vault, registered), and
// answers the Image API for every held work, so a museum's own viewers (Mirador, UV) can show what is kept here.
// Import: Studio → Accounts → an institution (or any maker) → 'Bring in a IIIF manifest'. Works arrive held back
// ('hidden') for the institution to review unless 'show at once' is ticked; an open licence (pd, cc0…) may be set
// on all of them. Image API out: /iiif/:slug/info.json (level 0: the sizes the house keeps) and
// /iiif/:slug/full/{max|full|w,}/0/default.jpg. The public page: /museums.
const fs = require('fs');
const path = require('path');
const os = require('os');

const str = v => { if (v == null) return ''; if (typeof v === 'string') return v; if (Array.isArray(v)) return str(v[0]); if (typeof v === 'object') { const k = Object.keys(v)[0]; return k ? str(v[k]) : ''; } return String(v); };
const lang = v => { if (v && typeof v === 'object' && !Array.isArray(v)) { const k = v.en || v.none || v[Object.keys(v)[0]]; return str(k); } return str(v); };

// Reads a Presentation 2 or 3 manifest into { label, summary, items: [{ id, label, summary, image, meta }] }.
// Rights, read from the item itself (27 Oct: record the per-item rights, never a feed's headline licence): a Creative Commons
// or rightsstatements.org address, or words, to the house's licence keys. 'closed' = NC, ND, in copyright, all rights
// reserved, or a statement the house cannot read as open: the work comes in as the maker's, nothing offered until a person says.
function rightsKey(s) {
  const x = String(s || '').trim().toLowerCase(); if (!x) return null;
  if (/creativecommons\.org\/publicdomain\/zero|\bcc0\b|cc zero/.test(x)) return 'cc0';
  if (/creativecommons\.org\/publicdomain\/mark|rightsstatements\.org\/vocab\/noc-us|no known copyright|no known restrictions|not in copyright|not_in_copyright|public domain|publicdomain\b|\bpdm\b|\bpd\b|domaine public|gemeinfrei/.test(x)) return 'pd';
  if (/licenses\/by-nc|\bby-nc\b|cc by-nc|non-?commercial/.test(x)) return 'cc-by-nc';
  if (/licenses\/by-nd|\bby-nd\b|no derivatives/.test(x)) return 'closed';
  if (/licenses\/by-sa|\bby-sa\b|cc by-sa|share-?alike/.test(x)) return 'cc-by-sa';
  if (/licenses\/by\/|\bcc-by\b|\bcc by\b|attribution(?! ?-)/.test(x)) return 'cc-by';
  if (/rightsstatements\.org\/vocab\/(inc|cne|und|nkc)|in copyright|all rights reserved|©|\(c\)|copyright|rights reserved|undetermined|unknown/.test(x)) return 'closed';
  return 'closed';
}
function parseManifest(m) {
  if (!m || typeof m !== 'object') throw new Error('Not a manifest.');
  const out = { label: lang(m.label), summary: lang(m.summary || m.description), items: [] };
  const imageOf = (svc, resource) => {
    const s = Array.isArray(svc) ? svc[0] : svc; const id = s && (s.id || s['@id']);
    if (id) { const profile = str(s.profile || s.type || s['@type']); const v3 = /ImageService3/.test(profile) || /ImageService3/.test(str(s.type)); return `${id.replace(/\/$/, '')}/full/${v3 ? 'max' : 'full'}/0/default.jpg`; }
    return resource && (resource.id || resource['@id']) || null;
  };
  const metaOf = md => (Array.isArray(md) ? md.map(x => ({ label: lang(x.label), value: lang(x.value) })).filter(x => x.label) : []);
  if (Array.isArray(m.items)) { // v3
    for (const c of m.items) {
      if (!c || (c.type && c.type !== 'Canvas')) continue;
      let body = null;
      for (const ap of (c.items || [])) for (const an of (ap.items || [])) { const b = Array.isArray(an.body) ? an.body[0] : an.body; if (b && (b.type === 'Image' || /image/i.test(str(b.format)))) { body = b; break; } }
      if (!body) continue;
      out.items.push({ id: c.id, label: lang(c.label) || lang(m.label), summary: lang(c.summary), image: imageOf(body.service, body), meta: metaOf(c.metadata), width: c.width, height: c.height, rights: str(c.rights || m.rights || m.license || (body.rights)) || null });
    }
  } else if (Array.isArray(m.sequences)) { // v2
    for (const c of (m.sequences[0].canvases || [])) {
      const im = (c.images || [])[0]; const r = im && im.resource; if (!r) continue;
      out.items.push({ id: c['@id'], label: str(c.label) || str(m.label), summary: str(c.description), image: imageOf(r.service, r), meta: metaOf(c.metadata), width: c.width, height: c.height, rights: str(c.license || m.license || m.rights) || null });
    }
  } else throw new Error('No canvases in this manifest.');
  out.items = out.items.filter(i => i.image);
  out.meta = metaOf(m.metadata);
  return out;
}

// The Met's Open Access API (Will, 21 Oct: "the Met? I know people there": a desk standing in their name, seeded with
// their own Open Access works, CC0, through their public API, so the first thing they see is their collection with one
// door on it). A search address from collectionapi.metmuseum.org is read as a source like a manifest: the search gives
// object ids; each object gives the full-size primary image (public domain only), title, artist, date, medium,
// dimensions, credit line, department, accession number and the object's page, shaped into the same items the manifest
// path takes. Only isPublicDomain objects are taken; anything else is skipped. The Met asks for no key and allows
// about 80 requests a second; the house takes one object at a time.
const MET = 'https://collectionapi.metmuseum.org/public/collection/v1/';
async function parseMet(url, doFetch, max) {
  // The search moved (the Met, 4 Sep 2026: /v1/search retired 1 Oct; /v1.1/search pages by offset and limit, 500 a page,
  // 10,000 a query at most). Any address given in the old form is read the new way.
  const u = new URL(url.replace('/collection/v1/search', '/collection/v1.1/search')); if (!u.searchParams.get('q')) u.searchParams.set('q', '*');
  u.searchParams.set('hasImages', 'true'); u.searchParams.set('isPublicDomain', 'true');
  const ids = []; let total = Infinity; const start = Math.max(0, +u.searchParams.get('offset') || 0); // the line asks for the next hundred (2 Nov)
  for (let off = start; ids.length < max && off < Math.min(total, 10000);) {
    u.searchParams.set('offset', String(off)); u.searchParams.set('limit', String(Math.min(500, max - ids.length)));
    let r = await doFetch(u.toString(), { headers: { accept: 'application/json' } });
    if (r.status === 400 && u.searchParams.has('isPublicDomain')) { u.searchParams.delete('isPublicDomain'); continue; } // each object is checked anyway
    if (!r.ok) throw new Error(`met search ${r.status}`);
    const j = await r.json(); const got = j.objectIDs || []; total = +j.total || 0;
    ids.push(...got); if (!got.length) break; off += got.length;
  }
  ids.length = Math.min(ids.length, max);
  const out = { label: `The Met · ${u.searchParams.get('q')}`, summary: '', items: [], meta: [] };
  for (const id of ids) {
    try {
      const o = await (await doFetch(`${MET}objects/${id}`, { headers: { accept: 'application/json' } })).json();
      if (!o || !o.isPublicDomain || !o.primaryImage) continue;
      // The Met's attribution qualifier ('Attributed to', 'Workshop of', 'Copy after': artistPrefix) is kept with the name, exactly
      // as they give it, and such a work is never hung as the master's own (#170; NGA's way, nga.js).
      const pre = String(o.artistPrefix || '').trim(); const shown = [pre, o.artistDisplayName].filter(Boolean).join(' ');
      const meta = [[pre ? 'Attribution' : 'Artist', shown], ['Date', o.objectDate], ['Medium', o.medium], ['Dimensions', o.dimensions], ['Credit line', o.creditLine], ['Department', o.department], ['Accession number', o.accessionNumber], ['Culture', o.culture], ['Place', [o.city, o.country].filter(Boolean).join(', ')]].filter(([, v]) => v).map(([label, value]) => ({ label, value: String(value) }));
      const yr = v => { const m = String(v || '').match(/^-?\d{3,4}$/); return m && +m[0] > 0 && +m[0] < 9999 ? +m[0] : null; };
      out.items.push({ id: o.objectURL || `${MET}objects/${id}`, label: o.title || 'Untitled', summary: [shown, o.objectDate].filter(Boolean).join(', '), image: o.primaryImage, meta, hand: pre ? shown : undefined, artist: o.artistDisplayName && !pre ? { name: o.artistDisplayName, born: yr(o.artistBeginDate), died: yr(o.artistEndDate), nationality: o.artistNationality || null } : null, kind: /paint|oil on|tempera|fresco|watercolou?r|gouache|on canvas|on panel/i.test(`${o.classification || ''} ${o.medium || ''}`) ? 'painting' : /sculpt/i.test(o.classification || '') ? 'sculpture' : /draw/i.test(o.classification || '') ? 'drawing' : /print/i.test(o.classification || '') ? 'print' : /textile/i.test(o.classification || '') ? 'textile' : null });
    } catch (e) { /* one object missed */ }
  }
  return out;
}
const isMet = url => /^https:\/\/collectionapi\.metmuseum\.org\//.test(url);

function mountIIIF(app, { db, V, C, registerWork, studioOnly, fetchImpl, images, ledger, DEFAULT_USES = [] }) {
  try { db.exec('ALTER TABLE works ADD COLUMN rights_note TEXT'); } catch (e) { /* has it */ }
  // (#188; docs/COUNSEL.md 36–37) A desk the house made under a museum's own name is not public until the museum claims it.
  // makers.house_desk=1 is its mark (set when the house makes one; the desks made before are marked once, here); a stranger
  // at its page is sent to /about; the Studio still sees it; the museum's works keep their own pages, credited to it.
  if (!db.prepare("SELECT 1 FROM pragma_table_info('makers') WHERE name='house_desk'").get()) { db.exec('ALTER TABLE makers ADD COLUMN house_desk INTEGER'); db.prepare("UPDATE makers SET house_desk=1 WHERE kind='institution' AND handle IN ('art-institute-of-chicago', 'cleveland-museum-of-art', 'museum-demo')").run(); }
  app.get(['/m/:slug', '/rights/:slug'], (req, res, next) => { const d = db.prepare('SELECT id FROM makers WHERE handle=? AND house_desk=1').get(String(req.params.slug)); if (!d || (app.locals.isStudio && app.locals.isStudio(req))) return next(); res.set('X-Robots-Tag', 'noindex, nofollow'); res.set('Cache-Control', 'private, no-store'); res.redirect(302, '/about'); });
  const { esc } = V;
  const doFetch = require('./asks').wrap((...a) => (fetchImpl || fetch)(...a), { noTimers: () => !!app.locals.noTimers }); // each source's asks (#170)
  db.exec(`CREATE TABLE IF NOT EXISTS iiif_imports (id INTEGER PRIMARY KEY, maker_id INTEGER NOT NULL, url TEXT NOT NULL, label TEXT, status TEXT NOT NULL DEFAULT 'queued',
    n INTEGER NOT NULL DEFAULT 0, done INTEGER NOT NULL DEFAULT 0, skipped INTEGER NOT NULL DEFAULT 0, failed INTEGER NOT NULL DEFAULT 0, open TEXT, show INTEGER NOT NULL DEFAULT 0,
    note TEXT, at TEXT NOT NULL DEFAULT (datetime('now')), finished_at TEXT)`);
  const MAX = Number(process.env.IIIF_MAX) || 300;
  if (!db.prepare("SELECT 1 FROM pragma_table_info('iiif_imports') WHERE name='max'").get()) db.exec('ALTER TABLE iiif_imports ADD COLUMN max INTEGER');
  const stage = path.join(C.dataDir, 'incoming'); fs.mkdirSync(stage, { recursive: true });
  const placeOf = meta => { const hit = meta.find(x => /^(place|location|geography|site|city)$/i.test(x.label)); return hit ? hit.value.slice(0, 120) : null; };
  const yearOf = (it) => { const hit = it.meta.find(x => /^(date|year|created|dated)$/i.test(x.label)); const m = hit && String(hit.value).match(/\b(1[0-9]\d\d|20\d\d)\b/); return m ? m[1] : null; };

  // One item through the door (shared with the feeds, feeds.js): the picture fetched, the work registered as the maker's, the licence and year set.
  // A picture from another house (31 Oct: Wikimedia answered 429 to 433 of the Van Gogh files): Wikimedia asks for a
  // User-Agent that names the caller and for a gentle pace; a 429 or 503 is waited out (Retry-After, else 15 s, 30 s, 60 s).
  const UA = `Watermark/1.17 (${require('./address').base()}; ${require('./address').email()})`; let wikiLast = 0;
  async function fetchPicture(url) {
    const wiki = /(^|\.)wikimedia\.org$/.test((() => { try { return new URL(url).hostname; } catch (e) { return ''; } })());
    for (let i = 0; ; i++) {
      if (wiki && !app.locals.noTimers) { const gap = 2000 - (Date.now() - wikiLast); if (gap > 0) await new Promise(x => setTimeout(x, gap)); wikiLast = Date.now(); }
      const r = await doFetch(url, wiki ? { headers: { 'User-Agent': UA } } : undefined);
      if (wiki && r.status >= 400 && r.status < 500 && r.status !== 429 && /\/7680px-/.test(url)) { url = url.replace('/7680px-', '/3840px-'); continue; } // a width Wikimedia will not render
      if (![429, 503].includes(r.status) || i >= 3) return r;
      const ra = +((r.headers && r.headers.get && r.headers.get('retry-after')) || 0); await new Promise(x => setTimeout(x, app.locals.noTimers ? 0 : Math.min(120, ra > 0 ? ra : 15 * 2 ** i) * 1000));
    }
  }
  // Commons' ObjectName carries a QuickStatements tail ('The Starry Night title QS:P1476,en:"The Starry Night" label QS:…').
  const cleanTitle = t => String(t || '').replace(/\s+(?:title|label)\s+QS:[\s\S]*$/i, '').replace(/\s+QS:[\s\S]*$/, '').trim() || 'Untitled';
  // The works already in with that tail, made right once at start (31 Oct).
  try { for (const w of db.prepare("SELECT id, title FROM works WHERE title LIKE '% QS:%'").all()) db.prepare('UPDATE works SET title=? WHERE id=?').run(cleanTitle(w.title), w.id); } catch (e) { /* */ }
  // A feed for one artist names its kind by its category (Paintings…, Drawings…, a codex or notebook).
  const kindOfJob = job => job && job.artist ? (/drawing|codex|notebook|sketch/i.test(job.name || job.url || '') ? 'drawing' : /print|etching|woodcut|lithograph/i.test(job.name || job.url || '') ? 'print' : 'painting') : undefined;
  async function take(it, job, man = { label: '', meta: [] }) {
    // (#290) A work already in is skipped, unless its only copy was lost (never vaulted, off view for it): then the item is
    // fetched again, and registerWork brings the same file home to its record (the same bytes; a different file is refused).
    const lostOne = db.prepare('SELECT vaulted, status, sha256, slug FROM works WHERE source_url=?').get(it.id); if (lostOne && !(Number(lostOne.vaulted) === 0 && lostOne.status === 'restoring')) return { skipped: true };
    const tmp = path.join(stage, `feed-${job.id || 0}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`);
    try {
        if (it.file) fs.copyFileSync(it.file, tmp); // a file already on the house's disk (an inbox)
        else { const r = await fetchPicture(it.image); if (!r.ok) throw new Error(`image ${r.status}`); fs.writeFileSync(tmp, Buffer.from(await r.arrayBuffer())); }
        if (lostOne && require('crypto').createHash('sha256').update(fs.readFileSync(tmp)).digest('hex') !== lostOne.sha256) throw new Error(`the source's file is no longer the one ${lostOne.slug} was made from`);
        const title = cleanTitle(it.label || man.label || 'Untitled').slice(0, 160);
        const caption = [it.summary, ...it.meta.filter(x => !/^(place|location|date|year)$/i.test(x.label)).slice(0, 6).map(x => `${x.label}: ${x.value}`)].filter(Boolean).join(' · ').slice(0, 1200) || null;
        const artistMeta = it.meta.find(x => /^(artist|creator|maker|author)$/i.test(x.label)); const artist = job.artist ? { name: job.artist } : it.artist || (artistMeta ? { name: artistMeta.value } : null);
        const w = await registerWork({ file: tmp, title, place: placeOf(it.meta) || placeOf(man.meta), caption, source_url: it.id, originalName: it.name || 'iiif.jpg', makerId: job.maker_id, kind: it.kind || kindOfJob(job), artist });
        const year = yearOf(it); // the object's own date wins over the file's (a museum scan's EXIF says 2011; the painting says 1889)
        // The item's own rights first (a feed mixes open and closed objects: Te Papa, Wellcome, Europeana); the feed's licence only when the item says nothing.
        const rk = it.rights ? rightsKey(it.rights) : (it.meta.find(x => /^(rights|licen[cs]e)$/i.test(x.label)) ? rightsKey(it.meta.find(x => /^(rights|licen[cs]e)$/i.test(x.label)).value) : null);
        const open = rk === 'closed' ? null : (rk || job.open || null);
        if (rk === 'closed') db.prepare("UPDATE works SET rights_note=? WHERE id=?").run(String(it.rights || (it.meta.find(x => /^(rights|licen[cs]e)$/i.test(x.label)) || {}).value || '').slice(0, 300), w.id);
        db.prepare("UPDATE works SET status=?, open=COALESCE(?, open), taken_at=COALESCE(?, taken_at), medium=COALESCE(?, medium), credit=COALESCE(credit, ?) WHERE id=?").run(job.show ? 'held' : 'hidden', open, year ? `${year}-01-01` : null, (it.meta.find(x => /^(medium|technique|materials?)$/i.test(x.label)) || {}).value || null, ((it.meta.find(x => /^credit ?line$/i.test(x.label)) || {}).value || '').slice(0, 400) || null, w.id); // the source's own credit line, whole (#170)
        if (it.hand) { try { db.prepare('UPDATE works SET hand=?, hand_why=? WHERE id=?').run(it.artist ? 'attributed' : 'not', String(it.hand).slice(0, 160), w.id); } catch (e) { /* before the hands pass */ } }
        if (open) { try { ledger.append(db, 'work.opened', w.slug, { licence: open, by: rk ? 'item' : 'iiif' }); } catch (e) { /* */ } }
        return { w };
    } catch (e) { try { fs.unlinkSync(tmp); } catch (x) { /* */ } if (/already held/.test(e.message)) return { skipped: true }; throw e; }
  }
  async function run(job) {
    db.prepare("UPDATE iiif_imports SET status='running' WHERE id=?").run(job.id);
    let man;
    try { if (isMet(job.url)) man = await parseMet(job.url, doFetch, Math.min(MAX, job.max || MAX)); else { const r = await doFetch(job.url, { headers: { accept: 'application/ld+json, application/json' } }); if (!r.ok) throw new Error(`manifest ${r.status}`); man = parseManifest(await r.json()); } }
    catch (e) { db.prepare("UPDATE iiif_imports SET status='failed', note=?, finished_at=datetime('now') WHERE id=?").run(String(e.message).slice(0, 300), job.id); return; }
    const LIM = Math.min(MAX, job.max || MAX); db.prepare('UPDATE iiif_imports SET label=?, n=? WHERE id=?').run(man.label.slice(0, 200), Math.min(man.items.length, LIM), job.id);
    let done = 0, skipped = 0, failed = 0;
    for (const it of man.items.slice(0, LIM)) {
      try { const r = await take(it, job, man); if (r.skipped) skipped++; else done++; } catch (e) { failed++; }
      db.prepare('UPDATE iiif_imports SET done=?, skipped=?, failed=? WHERE id=?').run(done, skipped, failed, job.id);
    }
    db.prepare("UPDATE iiif_imports SET status='done', done=?, skipped=?, failed=?, finished_at=datetime('now') WHERE id=?").run(done, skipped, failed, job.id);
    if (app.locals.findIndexDirty) app.locals.findIndexDirty();
    try { ledger.append(db, 'collection.imported', `iiif-${job.id}`, { maker: db.prepare('SELECT handle FROM makers WHERE id=?').get(job.maker_id).handle, n: done, skipped, failed, from: job.url }); } catch (e) { /* */ }
  }
  let running = null;
  function kick() { if (running) return; const job = db.prepare("SELECT * FROM iiif_imports WHERE status='queued' ORDER BY id LIMIT 1").get(); if (!job) return; running = run(job).catch(e => console.error('[iiif]', e.message)).finally(() => { running = null; setTimeout(kick, 50); }); }

  function enqueue(makerId, body, res) {
    const m = db.prepare('SELECT * FROM makers WHERE id=?').get(+makerId); if (!m) return res.sendStatus(404);
    const url = String((body || {}).url || '').trim(); if (!/^https?:\/\/\S+$/.test(url)) return res.redirect('/studio/iiif?ok=' + encodeURIComponent('That is not a manifest address.'));
    const open = ['pd', 'cc0', 'cc-by', 'cc-by-sa', 'cc-by-nc'].includes(body.open) ? body.open : (isMet(url) ? 'cc0' : null); // the Met's Open Access is CC0
    const id = db.prepare('INSERT INTO iiif_imports (maker_id, url, open, show, max) VALUES (?,?,?,?,?)').run(m.id, url, open, body.show ? 1 : 0, +body.max > 0 ? Math.min(+body.max, MAX) : null).lastInsertRowid;
    kick();
    res.redirect(`/studio/iiif/${id}`);
  }
  // The demo desk (Will, 21 Oct, for the Met's head of licensing: "do all of the back end stuff first"): one press stands up
  // a museum desk on the Met's open-access highlights, named plainly as a demonstration (never the Met's own door): the
  // institution 'museum-demo', its rights desk open with a note, a hundred CC0 highlights shown at once.
  function demoDesk() {
    let m = db.prepare("SELECT * FROM makers WHERE handle='museum-demo'").get();
    if (!m) {
      db.prepare("INSERT INTO makers (handle, name, kind, bio, email, share_pct, joined_at) VALUES ('museum-demo', 'A museum desk (demonstration)', 'institution', ?, ?, 85, datetime('now'))").run('A demonstration of a museum’s own house on Watermark, built on The Metropolitan Museum of Art’s Open Access objects (CC0). Not the Met’s own door: every object is credited to the museum and free to take, as the Met gives it.', require('./address').email());
      db.prepare("UPDATE makers SET house_desk=1 WHERE handle='museum-demo'").run();
      m = db.prepare("SELECT * FROM makers WHERE handle='museum-demo'").get();
      const ins = db.prepare('INSERT OR IGNORE INTO uses (maker_id,key,name,description,term_months,kind,sort,price_cents) VALUES (?,?,?,?,?,?,?,?)'); DEFAULT_USES.forEach(u => ins.run(m.id, ...u));
      try { db.prepare("UPDATE makers SET rights_open=1, rights_note=? WHERE id=?").run('A demonstration desk on open-access objects. Requests here reach the house, not the museum.', m.id); } catch (e) { /* before the rights desk */ }
    }
    return m;
  }
  // A museum's own desk for its open access (7 Nov): the Art Institute and Cleveland, each under its own name, made once.
  const DESKS = { aic: ['art-institute-of-chicago', 'The Art Institute of Chicago', 'https://www.artic.edu'], cma: ['cleveland-museum-of-art', 'The Cleveland Museum of Art', 'https://www.clevelandart.org'] };
  function museumDesk(src) {
    const d = DESKS[src]; if (!d) return demoDesk();
    let m = db.prepare('SELECT * FROM makers WHERE handle=?').get(d[0]);
    if (!m) {
      db.prepare("INSERT INTO makers (handle, name, kind, bio, site, share_pct, joined_at) VALUES (?, ?, 'institution', ?, ?, 85, datetime('now'))").run(d[0], d[1], `The open-access collection of ${d[1]}, brought in through its own public API (CC0). This is the house's reading of what the museum has made free to everyone; it is not the museum's own door, and the house is not connected with the museum.`, d[2]);
      db.prepare('UPDATE makers SET house_desk=1 WHERE handle=?').run(d[0]);
      m = db.prepare('SELECT * FROM makers WHERE handle=?').get(d[0]);
      const ins = db.prepare('INSERT OR IGNORE INTO uses (maker_id,key,name,description,term_months,kind,sort,price_cents) VALUES (?,?,?,?,?,?,?,?)'); DEFAULT_USES.forEach(u => ins.run(m.id, ...u));
    }
    return m;
  }
  app.post('/studio/iiif/demo', studioOnly, (req, res) => {
    const m = demoDesk();
    return enqueue(m.id, { url: 'https://collectionapi.metmuseum.org/public/collection/v1.1/search?isHighlight=true&hasImages=true&q=painting', open: 'cc0', show: '1', max: String(+(req.body || {}).max || 100) }, res);
  });
  app.post('/studio/accounts/:id/iiif', studioOnly, (req, res) => enqueue(req.params.id, req.body || {}, res));
  app.get('/studio/iiif', studioOnly, (req, res) => {
    const rows = db.prepare('SELECT i.*, m.name AS maker FROM iiif_imports i JOIN makers m ON m.id=i.maker_id ORDER BY i.id DESC LIMIT 100').all();
    const makers = db.prepare("SELECT id, name, kind FROM makers WHERE COALESCE(kind,'maker')!='writer' ORDER BY kind='institution' DESC, name").all();
    res.send(V.layout({ title: 'IIIF · Studio · Watermark', studio: true, path: '/studio/iiif', body: `<section class="studio-wrap"><p class="k">The house</p><h1>Collections, brought in.</h1>
<p class="lede">A museum’s collection comes in from its IIIF manifest: every canvas becomes a held work, the full picture fetched once, fingerprinted, sealed and registered. Works arrive held back for review unless shown at once.</p>
<p class="note"><b>To keep it coming:</b> <a href="/studio/line">the line</a> brings in the Met a hundred at a time and the masters one after another.</p><form method="post" action="/studio/iiif/demo" class="iif-demo"><button class="buy-btn">Stand up the demo desk</button> <small>A museum desk on a hundred of the Met’s open-access highlights, named as a demonstration: /m/museum-demo, /rights/museum-demo, /keys/at/museum-demo.</small></form>
<form method="post" action="/studio/iiif" class="iif-f"><label>Manifest address, or a Met Open Access search<input name="url" placeholder="https://…/manifest.json · https://collectionapi.metmuseum.org/public/collection/v1.1/search?artistOrCulture=true&q=Vermeer" required></label><label>For<select name="maker">${makers.map(x => `<option value="${x.id}">${esc(x.name)}${x.kind && x.kind !== 'maker' ? ` (${esc(x.kind)})` : ''}</option>`).join('')}</select></label><label>Licence on arrival<select name="open"><option value="">The institution’s terms (licensable)</option><option value="pd">Public domain</option><option value="cc0">CC0</option><option value="cc-by">CC BY</option><option value="cc-by-sa">CC BY-SA</option><option value="cc-by-nc">CC BY-NC</option></select></label><label class="iif-ck"><input type="checkbox" name="show" value="1"> Show at once (else held back for review)</label><button class="buy-btn">Bring it in</button></form>
<table class="tbl"><tr><th>When</th><th>For</th><th>Manifest</th><th>Status</th><th>Brought in</th></tr>${rows.map(r => `<tr><td>${esc(r.at.slice(0, 16))}</td><td>${esc(r.maker)}</td><td><a href="/studio/iiif/${r.id}">${esc(r.label || r.url.slice(0, 60))}</a></td><td>${esc(r.status)}${r.note ? ` · ${esc(r.note)}` : ''}</td><td>${r.done} of ${r.n}${r.skipped ? ` · ${r.skipped} already held` : ''}${r.failed ? ` · ${r.failed} failed` : ''}</td></tr>`).join('') || '<tr><td colspan="5">None yet.</td></tr>'}</table></section>` }));
  });
  app.post('/studio/iiif', studioOnly, (req, res) => enqueue((req.body || {}).maker, req.body || {}, res));
  app.get('/studio/iiif/:id', studioOnly, (req, res) => {
    const r = db.prepare('SELECT i.*, m.name AS maker, m.handle FROM iiif_imports i JOIN makers m ON m.id=i.maker_id WHERE i.id=?').get(+req.params.id); if (!r) return res.sendStatus(404);
    const works = db.prepare("SELECT slug, title, status FROM works WHERE maker_id=? AND source_url LIKE ? ORDER BY id DESC LIMIT 60").all(r.maker_id, '%');
    res.send(V.layout({ title: 'A collection, brought in · Studio · Watermark', studio: true, path: '/studio/iiif', body: `<section class="studio-wrap"><p class="k"><a href="/studio/iiif">Collections, brought in</a></p><h1>${esc(r.label || 'A manifest')}.</h1>
<p class="lede">For ${esc(r.maker)} · ${esc(r.status)} · ${r.done} of ${r.n} brought in${r.skipped ? `, ${r.skipped} already held` : ''}${r.failed ? `, ${r.failed} failed` : ''}.${r.note ? ` ${esc(r.note)}` : ''}</p>
<p class="note"><code>${esc(r.url)}</code>${r.status === 'running' || r.status === 'queued' ? ' · <a href="">Refresh</a>' : ''}</p>
${r.show ? '' : `<p>Arrived held back. <a href="/studio/works?maker=${esc(r.handle)}&status=hidden">Review and show them</a> from the works desk, or at the institution’s studio.</p>`}
<ul class="iif-list">${works.slice(0, 40).map(w => `<li><a href="/w/${esc(w.slug)}">${esc(w.title)}</a> · ${w.status}</li>`).join('')}</ul></section>` }));
  });

  // The Image API, level 0: a museum's own viewer can show what the house keeps.
  const SIZES = [{ k: 'thumb', w: 480 }, { k: 'screen', w: 1600 }, { k: 'large', w: 2400 }];
  app.get('/iiif/:slug/info.json', (req, res) => {
    const w = db.prepare("SELECT slug, width, height FROM works WHERE slug=? AND status='held'").get(req.params.slug); if (!w || !w.width) return res.status(404).json({ error: 'not held' });
    res.set({ 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/ld+json;profile="http://iiif.io/api/image/3/context.json"' });
    const sizes = SIZES.filter(s => s.w < w.width).map(s => ({ width: s.w, height: Math.round(w.height * s.w / w.width) }));
    res.json({ '@context': 'http://iiif.io/api/image/3/context.json', id: `${C.base}/iiif/${w.slug}`, type: 'ImageService3', protocol: 'http://iiif.io/api/image', profile: 'level0', width: Math.min(w.width, 2400), height: Math.round(w.height * Math.min(w.width, 2400) / w.width), sizes, rights: `${C.base}/w/${w.slug}` });
  });
  app.get('/iiif/:slug/:region/:size/:rotation/:quality', (req, res) => {
    const { slug, region, size, rotation } = req.params; const q = String(req.params.quality || '').split('.')[0];
    if (region !== 'full' || rotation !== '0' || !['default', 'color'].includes(q)) return res.status(400).json({ error: 'level 0: full region, rotation 0, default quality; sizes in info.json' });
    const w = db.prepare("SELECT slug, width FROM works WHERE slug=? AND status='held'").get(slug); if (!w) return res.status(404).json({ error: 'not held' });
    let k = 'large';
    if (size !== 'max' && size !== 'full') { const m = String(size).match(/^!?(\d*),(\d*)$/); const want = m ? Number(m[1] || 0) || (Number(m[2] || 0) * 1.5) : 0; k = want && want <= 480 ? 'thumb' : want && want <= 1600 ? 'screen' : 'large'; }
    res.set('Access-Control-Allow-Origin', '*');
    res.redirect(302, `/img/${encodeURIComponent(w.slug)}/${k}?f=jpg`);
  });

  // For museums: the public page.
  app.get('/museums', (req, res) => {
    const n = db.prepare("SELECT COUNT(*) n FROM makers WHERE kind='institution'").get().n;
    res.send(V.layout({ title: 'For museums · Watermark', path: '/museums', desc: 'Your collection, kept, shown and licensed on Watermark. It comes in from your IIIF manifest in an afternoon.', body: `<section class="mu"><header class="mu-h"><p class="k">For museums, libraries and archives</p><h1>Already built. Plug in.</h1>
<p class="lede">Watermark is the house a collection wants: a vault with a signed register, galleries people stroll through on a phone, a viewing room, a headset, a frame for the wall at home, a licensing desk for editors and companies, a print room, a members’ club. A museum does not have to build any of it. It brings its collection in and keeps the keys.</p></header>
<section class="mu-grid">
<div><p class="k">In an afternoon</p><h2>It comes in from your manifest.</h2><p>Every serious collection already publishes IIIF. Give the house a manifest address and each canvas becomes a held work: the full picture fetched once, fingerprinted, sealed in the vault, written to the register, with its label, date, place and medium. Works arrive held back until your registrar shows them.</p></div>
<div><p class="k">Your viewers keep working</p><h2>The Image API answers.</h2><p>Every held work answers <code>/iiif/&lt;work&gt;/info.json</code> and the standard size requests, so Mirador, the Universal Viewer and your own site keep showing the pictures from here. The read-only API gives the record, the credit line and the licence of every work; oEmbed gives an embed.</p></div>
<div><p class="k">For the public</p><h2>Seen as it deserves.</h2><p>The stroll (one work at a time, edge to edge, on a phone), the viewing room, the long gallery and the rotunda in a headset, a frame for the television at home, a guide read aloud, the study beneath it. Nothing social on the wall; the talk is on the benches, by the Keys’ rules.</p></div>
<div><p class="k">For the registrar</p><h2>Provenance you can check.</h2><p>A signed register, each entry bound to the one before; a fingerprint and an archival master for every work; Content Credentials on every file that leaves; fixity re-checked on a schedule; nightly backups with a restore drill; a U.S. Copyright Office bridge; claims handled by a written procedure.</p></div>
<div><p class="k">Rights and reproductions</p><h2>One door, not four addresses.</h2><p>Today a request to reproduce a work goes to one agency for North America and another for the rest of the world, archival audio to a third address, text permissions to a fourth, and the Archives’ permission form is a PDF to print, sign and post. On Watermark an institution has one door, <code>/rights/&lt;institution&gt;</code>: a work the house holds is licensed on the spot at the institution’s own terms, a public-domain work is free with the credit line, and everything else (archival material, installation views, text, film) is asked for through one form that carries every field the desk needs, with the conditions accepted by a tick, answered in writing from the institution’s own desk with a ticket the asker can follow. The Hans Richter clause still works: the desk’s answer names the further permission. Nothing of it is public.</p></div>
<div><p class="k">For the rights desk</p><h2>Licensing, done for you.</h2><p>Editors and companies license from a dense search built for the trade; the contract is assembled per order from counsel’s pattern; the money settles by Stripe; the delivered file carries its licence inside it. Open works (public domain, CC0) are given away, credited, with the original.</p></div>
<div><p class="k">For members</p><h2>The Keys.</h2><p>Your members hold keys: the benches under every work, the balcony in the evening, the dinner. Keys are earned, never bought; nothing said on the balcony is kept. A clubhouse the museum does not have to run.</p></div>
</section>
<p><a class="link" href="/museums/desk">How to open a rights desk, in an afternoon →</a></p>
<section class="mu-ways"><p class="k">Three ways in</p><h2>However much you want to move.</h2><ol><li><b>The desk only.</b> Keep your collection where it is; open a rights desk on Watermark in an afternoon and point your rights page at it. The house answers nothing itself; your people do, from one queue.</li><li><b>The manifest.</b> Give the house your IIIF manifest and the collection is held, fingerprinted and sealed, your viewers keep working against the Image API, and every work gains its page, its guide and its licence.</li><li><b>The platform.</b> The open API, the partner bridge and the Keys: your members, your shop, your archive on the house’s rails, under your name. We help you integrate; the engineering is ours, the collection is yours, and it leaves with you if you ever ask.</li></ol></section>
<section class="mu-ask"><h2>Bring a collection in.</h2><p>Write to the house with a manifest address and the name of the institution. ${n ? `${n} institution${n === 1 ? ' is' : 's are'} already here.` : 'Be the first.'} <a class="buy-btn" href="mailto:${esc(require('./address').email())}?subject=${encodeURIComponent('A collection for Watermark')}">By letter</a> <a class="mu-alt" href="/developers">The API</a> <a class="mu-alt" href="/legal">The agreements</a></p><p class="note">Terms for institutions are drawn up with counsel; what the house keeps is yours, and leaves with you, byte for byte, in the archival master.</p></section></section>` }));
  });

  app.locals.iiif = { parseManifest, parseMet, isMet, kick, run, take, doFetch, demoDesk, museumDesk, fetchPicture };
  return app.locals.iiif;
}
module.exports = { mountIIIF, parseManifest, parseMet, rightsKey };
