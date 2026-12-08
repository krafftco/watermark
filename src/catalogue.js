'use strict';
// The catalogue (Will, 2 Nov: "the single greatest art history resource of all time"; "imagine seeing whole bodies
// of artist work chronologically documented"; "can we get every work of Van Gogh loaded in"; "can we get da Vinci").
// Wikidata is the index: every work it knows by the artist (creator, P170), with its date, kind, medium, size, the
// collection that keeps it and its number there, and, when one exists, the photograph on Wikimedia Commons (P18).
// The house reads it into `catalogue`, one row a work, and the artist's page then shows the whole life's work in
// the order it was made: the works the house holds as pictures, the rest named in their place (where the original
// is; 'no open photograph' when there is none), so the gaps are honest. 'Bring in the pictures' queues every open
// photograph as a feed through the one door (the bag check, the deed, the register), for an artist in the public
// domain only; a living artist's work is listed, never copied.
const UA = `Watermark (${require('./address').host()}; ${require('./address').email()})`;
const SPARQL = process.env.WIKIDATA_SPARQL || 'https://query.wikidata.org/sparql';
const WD_API = process.env.WIKIDATA_API || 'https://www.wikidata.org/w/api.php';
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const qidOf = s => (String(s || '').match(/\bQ\d+\b/) || [])[0] || null;
// The medium as a museum label says it (Will, 2 Nov: "this needs to say oil on canvas"): Wikidata gives the materials one
// by one (oil paint, canvas); the label joins them, the paint first, the support after 'on'.
const PAINTS = [[/^oil paint$|^oil$/, 'Oil'], [/tempera/, 'Tempera'], [/watercolou?r/, 'Watercolour'], [/gouache/, 'Gouache'], [/pastel/, 'Pastel'], [/charcoal/, 'Charcoal'], [/graphite|pencil/, 'Pencil'], [/black chalk|red chalk|chalk/, 'Chalk'], [/ink|bistre/, 'Ink'], [/metalpoint|silverpoint/, 'Silverpoint'], [/fresco/, 'Fresco'], [/acrylic/, 'Acrylic'], [/bronze/, 'Bronze'], [/marble/, 'Marble']];
const SUPPORTS = [[/canvas|linen/, 'canvas'], [/panel|wood|oak|poplar|walnut|lime/, 'panel'], [/cardboard|board/, 'board'], [/paper|vellum|parchment/, 'paper'], [/plaster|wall/, 'plaster'], [/copper/, 'copper']];
function mediumLabel(list) {
  const ms = [...new Set((list || []).map(x => String(x || '').toLowerCase().trim()).filter(Boolean))]; if (!ms.length) return null;
  const paints = [], supports = [], other = [];
  for (const m of ms) { const p = PAINTS.find(([re]) => re.test(m)); const s = SUPPORTS.find(([re]) => re.test(m)); if (p && !paints.includes(p[1])) paints.push(p[1]); else if (s && !supports.includes(s[1])) supports.push(s[1]); else if (!p && !s) other.push(m); }
  if (paints.length || supports.length) { const head = paints.length ? paints.map((p, i) => i ? p.toLowerCase() : p).join(' and ') : (other[0] ? other[0][0].toUpperCase() + other[0].slice(1) : 'Painted'); return supports.length ? `${head} on ${supports.join(' and ')}` : head; }
  return ms[0][0].toUpperCase() + ms[0].slice(1);
}
const KIND = t => { t = String(t || '').toLowerCase(); return /painting|portrait|landscape|still life|triptych|altarpiece|fresco|mural/.test(t) ? 'painting' : /drawing|sketch|cartoon|study/.test(t) ? 'drawing' : /print|etching|lithograph|woodcut|engraving/.test(t) ? 'print' : /sculpture|statue|bust|relief/.test(t) ? 'sculpture' : /codex|notebook|manuscript|letter/.test(t) ? 'drawing' : /textile|tapestry/.test(t) ? 'textile' : t ? 'other' : null; };

function mountCatalogue(app, { db, V, C, ledger, studioOnly }) {
  const { esc } = V;
  const doFetch = (u, o) => (app.locals.iiif && app.locals.iiif.doFetch ? app.locals.iiif.doFetch(u, o) : fetch(u, o));
  db.exec(`CREATE TABLE IF NOT EXISTS catalogue (id INTEGER PRIMARY KEY, artist_id INTEGER NOT NULL, qid TEXT NOT NULL, title TEXT NOT NULL, year INTEGER, year_end INTEGER, kind TEXT, type TEXT, medium TEXT,
    collection TEXT, inventory TEXT, place TEXT, image TEXT, size TEXT, wiki TEXT, read_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE (artist_id, qid));
    CREATE INDEX IF NOT EXISTS catalogue_artist ON catalogue(artist_id, year)`);
  // Where the originals can be seen (Will, 2 Nov: "how can we link to the foundations and the places that own these works,
  // where they can be seen in person; people want to go see these things; they just don't know"): each catalogued work
  // carries the collection that keeps it, and `keepers` the collection's own name, city, country, website and place on
  // the map, read from Wikidata. The work's page says where to see it; /art/visit lists every house that keeps one,
  // by city, nearest first when the visitor allows it; /art/visit/:qid is one museum's works.
  db.exec(`CREATE TABLE IF NOT EXISTS keepers (qid TEXT PRIMARY KEY, name TEXT NOT NULL, city TEXT, country TEXT, site TEXT, lat REAL, lon REAL, read_at TEXT NOT NULL DEFAULT (datetime('now')))`);
  for (const [c, t] of [['collection_qid', 'TEXT'], ['object_url', 'TEXT']]) if (!db.prepare(`SELECT 1 FROM pragma_table_info('catalogue') WHERE name='${c}'`).get()) db.exec(`ALTER TABLE catalogue ADD COLUMN ${c} ${t}`);
  db.exec('CREATE INDEX IF NOT EXISTS catalogue_image ON catalogue(image)'); db.exec('CREATE INDEX IF NOT EXISTS catalogue_keeper ON catalogue(collection_qid)');
  if (!db.prepare("SELECT 1 FROM pragma_table_info('artists') WHERE name='qid'").get()) db.exec('ALTER TABLE artists ADD COLUMN qid TEXT');
  if (!db.prepare("SELECT 1 FROM pragma_table_info('artists') WHERE name='catalogue_at'").get()) db.exec('ALTER TABLE artists ADD COLUMN catalogue_at TEXT');
  const A = () => app.locals.art;
  const ukey = u => { try { return decodeURIComponent(String(u || '')).replace(/ /g, '_'); } catch (e) { return String(u || ''); } };
  const commonsId = file => file ? `https://commons.wikimedia.org/wiki/${encodeURIComponent(('File:' + String(file).replace(/^File:/, '')).replace(/ /g, '_'))}` : null;
  const filePath = (file, w) => `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(String(file).replace(/^File:/, '').replace(/ /g, '_'))}${w ? `?width=${w}` : ''}`;
  async function sparql(q) {
    const r = await doFetch(`${SPARQL}?format=json&query=${encodeURIComponent(q)}`, { headers: { 'User-Agent': UA, accept: 'application/sparql-results+json' } });
    if (!r.ok) throw new Error(`wikidata ${r.status}`); const j = await r.json(); return (j.results && j.results.bindings) || [];
  }
  // The artist's Wikidata item: the one set by hand, else a person with this English name who made art, the best known first.
  async function findQid(a) {
    if (a.qid) return a.qid;
    const name = String(a.name).replace(/"/g, '').trim();
    // Wikidata's own search first (fast, forgives accents and hyphens), then a light question: which of these is a person, and who made the most.
    let cands = [];
    for (const q of [name, name.normalize('NFD').replace(/[\u0300-\u036f]/g, '')]) {
      try {
        const r = await doFetch(`${WD_API}?action=wbsearchentities&format=json&language=en&type=item&limit=10&search=${encodeURIComponent(q)}`, { headers: { 'User-Agent': UA } });
        if (r.ok) { const j = await r.json(); for (const x of (j.search || [])) if (x.id && !cands.includes(x.id)) cands.push(x.id); }
      } catch (e) { /* the search may be down; the label question below still asks */ }
      if (cands.length) break;
    }
    let rows = [];
    if (cands.length) rows = await sparql(`SELECT ?p ?born (COUNT(?w) AS ?n) WHERE { VALUES ?p { ${cands.map(c => 'wd:' + c).join(' ')} } ?p wdt:P31 wd:Q5. OPTIONAL { ?p wdt:P569 ?born } OPTIONAL { ?w wdt:P170 ?p } } GROUP BY ?p ?born ORDER BY DESC(?n) LIMIT 5`);
    if (!rows.length) rows = await sparql(`SELECT ?p ?born (COUNT(?w) AS ?n) WHERE { ?p wdt:P31 wd:Q5; rdfs:label "${name}"@en. OPTIONAL { ?p wdt:P569 ?born } OPTIONAL { ?w wdt:P170 ?p } } GROUP BY ?p ?born ORDER BY DESC(?n) LIMIT 5`);
    const pick = rows.find(r => !a.born || !r.born || +String(r.born.value).slice(0, 4) === +a.born || +String(r.born.value).slice(0, 4) === +a.born - 1) || rows[0];
    return pick ? qidOf(pick.p.value) : null;
  }
  // The artist's own dates from the item, kept when the house has none (so the public-domain rule has something to read).
  async function lifeOf(a, qid) {
    if (a.born && a.died) return;
    const r = (await sparql(`SELECT ?born ?died WHERE { OPTIONAL { wd:${qid} wdt:P569 ?born } OPTIONAL { wd:${qid} wdt:P570 ?died } } LIMIT 1`))[0];
    const y = v => { const m = v && String(v.value).match(/^(-?\d{1,4})-/); return m ? +m[1] : null; };
    const born = a.born || (r && y(r.born)), died = a.died || (r && y(r.died));
    if (born !== a.born || died !== a.died) { db.prepare('UPDATE artists SET born=?, died=? WHERE id=?').run(born || null, died || null, a.id); a.born = born; a.died = died; }
  }
  // Every work Wikidata knows by the artist, a row each (several values for one work are folded into the first).
  async function read(a, { qid } = {}) {
    qid = qidOf(qid) || await findQid(a); if (!qid) throw new Error(`no Wikidata item for ${a.name}`);
    try { await lifeOf(a, qid); } catch (e) { console.error('[catalogue] life', e.message); }
    const rows = await sparql(`SELECT ?w ?wLabel ?date ?end ?image ?coll ?collLabel ?described ?inv ?medLabel ?typeLabel ?locLabel ?h ?wd ?article WHERE {
  ?w wdt:P170 wd:${qid} .
  OPTIONAL { ?w wdt:P571 ?date } OPTIONAL { ?w wdt:P582 ?end } OPTIONAL { ?w wdt:P18 ?image } OPTIONAL { ?w wdt:P195 ?coll } OPTIONAL { ?w wdt:P217 ?inv }
  OPTIONAL { ?w wdt:P186 ?med } OPTIONAL { ?w wdt:P31 ?type } OPTIONAL { ?w wdt:P1071 ?loc } OPTIONAL { ?w wdt:P2048 ?h } OPTIONAL { ?w wdt:P2049 ?wd } OPTIONAL { ?w wdt:P973 ?described }
  OPTIONAL { ?article schema:about ?w; schema:isPartOf <https://en.wikipedia.org/> }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,fr,de,it,nl,es". } } LIMIT 20000`);
    const by = new Map();
    for (const r of rows) {
      const q = qidOf(r.w.value); if (!q) continue; const v = k => r[k] ? String(r[k].value) : null;
      const title = v('wLabel'); if (!title || /^Q\d+$/.test(title)) continue;
      let o = by.get(q); if (!o) { o = { qid: q, media: [], collection_qid: null, object_url: null, title, year: null, year_end: null, image: null, collection: null, inventory: null, medium: null, type: null, place: null, size: null, wiki: null }; by.set(q, o); }
      const y = s => { const m = String(s || '').match(/^(-?\d{1,4})-/); return m ? +m[1] : null; };
      if (o.year == null && v('date')) o.year = y(v('date'));
      if (o.year_end == null && v('end')) o.year_end = y(v('end'));
      if (!o.image && v('image')) o.image = decodeURIComponent(v('image').replace(/^.*Special:FilePath\//, '')).replace(/_/g, ' ');
      if (!o.collection && v('collLabel') && !/^Q\d+$/.test(v('collLabel'))) o.collection = v('collLabel');
      if (!o.collection_qid && v('coll')) o.collection_qid = qidOf(v('coll'));
      if (!o.object_url && v('described') && /^https:\/\//.test(v('described'))) o.object_url = v('described');
      if (!o.inventory && v('inv')) o.inventory = v('inv');
      if (v('medLabel') && !/^Q\d+$/.test(v('medLabel'))) o.media.push(v('medLabel'));
      if (!o.type && v('typeLabel') && !/^Q\d+$/.test(v('typeLabel'))) o.type = v('typeLabel');
      if (!o.place && v('locLabel') && !/^Q\d+$/.test(v('locLabel'))) o.place = v('locLabel');
      if (!o.size && v('h') && v('wd')) o.size = `${(+v('h')).toFixed(1).replace(/\.0$/, '')} × ${(+v('wd')).toFixed(1).replace(/\.0$/, '')} cm`;
      if (!o.wiki && v('article')) o.wiki = v('article');
    }
    for (const o of by.values()) o.medium = mediumLabel(o.media);
    const items = [...by.values()].filter(o => !/^(exhibition|written work|literary work|letter|book|edition)$/i.test(o.type || ''));
    const up = db.prepare(`INSERT INTO catalogue (artist_id, qid, title, year, year_end, kind, type, medium, collection, inventory, place, image, size, wiki, collection_qid, object_url) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT (artist_id, qid) DO UPDATE SET collection_qid=excluded.collection_qid, object_url=excluded.object_url, title=excluded.title, year=excluded.year, year_end=excluded.year_end, kind=excluded.kind, type=excluded.type, medium=excluded.medium, collection=excluded.collection, inventory=excluded.inventory, place=excluded.place, image=excluded.image, size=excluded.size, wiki=excluded.wiki, read_at=datetime('now')`);
    db.transaction(() => { for (const o of items) up.run(a.id, o.qid, o.title.slice(0, 300), o.year, o.year_end, KIND(o.type), o.type, o.medium, o.collection, o.inventory, o.place, o.image, o.size, o.wiki, o.collection_qid, o.object_url); })();
    try { settle(a); } catch (e) { console.error('[catalogue] settle', e.message); }
    try { await readKeepers([...new Set(items.map(o => o.collection_qid).filter(Boolean))]); } catch (e) { console.error('[catalogue] keepers', e.message); }
    db.prepare("UPDATE artists SET qid=?, catalogue_at=datetime('now') WHERE id=?").run(qid, a.id);
    try { A().uncache(a.slug); } catch (e) { /* */ }
    try { ledger.append(db, 'artist.catalogued', a.slug, { qid, n: items.length, pictures: items.filter(o => o.image).length }); } catch (e) { /* */ }
    if (app.locals.facets) app.locals.facets.again.artist(a.id); // their works learn where the originals are kept (facets.js)
    return { qid, n: items.length, pictures: items.filter(o => o.image).length };
  }
  // The house's own photographs of an artist's work take Wikidata's English title and the medium as a label says it
  // (Commons' file titles run 'German: Quittenstillleben Still Life with Quinces'); the old title stays in title_given.
  function settle(a) {
    const held = db.prepare("SELECT w.* FROM works w JOIN makers m ON m.id=w.maker_id WHERE w.artist_id=? AND m.kind='institution'").all(a.id);
    for (const r of of(a, held)) { const w = r.work; if (!w) continue;
      db.prepare("UPDATE works SET title_given=COALESCE(title_given, title), title=?, medium=COALESCE(?, medium), taken_at=COALESCE(taken_at, ?) WHERE id=?").run(r.title.slice(0, 160), r.medium || null, r.year ? `${r.year}-01-01` : null, w.id); }
    try { A().uncache(a.slug); } catch (e) { /* */ }
  }
  // The collections themselves: name, city, country, website, coordinates; two hundred to a question.
  async function readKeepers(qids) {
    const up = db.prepare(`INSERT INTO keepers (qid, name, city, country, site, lat, lon) VALUES (?,?,?,?,?,?,?) ON CONFLICT (qid) DO UPDATE SET name=excluded.name, city=excluded.city, country=excluded.country, site=excluded.site, lat=excluded.lat, lon=excluded.lon, read_at=datetime('now')`);
    for (let i = 0; i < qids.length; i += 200) {
      const rows = await sparql(`SELECT ?c ?cLabel ?site ?cityLabel ?countryLabel ?coord WHERE { VALUES ?c { ${qids.slice(i, i + 200).map(q => 'wd:' + q).join(' ')} } OPTIONAL { ?c wdt:P856 ?site } OPTIONAL { ?c wdt:P131 ?city } OPTIONAL { ?c wdt:P17 ?country } OPTIONAL { ?c wdt:P625 ?coord } SERVICE wikibase:label { bd:serviceParam wikibase:language "en,fr,de,it,nl,es". } }`);
      const seen = new Set();
      db.transaction(() => { for (const r of rows) { const q = qidOf(r.c.value); if (!q || seen.has(q)) continue; seen.add(q); const v = k => r[k] ? String(r[k].value) : null; const name = v('cLabel'); if (!name || /^Q\d+$/.test(name)) continue;
        const m = String(v('coord') || '').match(/Point\(([-\d.]+) ([-\d.]+)\)/); const lab = x => x && !/^Q\d+$/.test(x) ? x : null;
        up.run(q, name, lab(v('cityLabel')), lab(v('countryLabel')), /^https?:\/\//.test(v('site') || '') ? v('site') : null, m ? +m[2] : null, m ? +m[1] : null); } })();
    }
  }
  const keeper = q => q ? db.prepare('SELECT * FROM keepers WHERE qid=?').get(q) : null;
  // Where a work of the house can be seen in person: the catalogue row whose photograph is the work's own.
  function rowOfWork(w) {
    if (!w || !/^https:\/\/commons\.wikimedia\.org\/wiki\//.test(w.source_url || '')) return null;
    const file = ukey(w.source_url).replace(/^.*\/wiki\/File:/, '').replace(/_/g, ' ');
    return db.prepare('SELECT * FROM catalogue WHERE image=? LIMIT 1').get(file) || null;
  }
  function inPerson(w) {
    const r = rowOfWork(w); if (!r || !r.collection) return '';
    const k = keeper(r.collection_qid); const where = [k && k.city, k && k.country].filter(Boolean).join(', ');
    return `<aside class="ipn"><p class="k">See it in person</p><p class="ipn-w"><b>${esc(r.collection)}</b>${where ? `<span>${esc(where)}</span>` : ''}</p><p class="ipn-a">${k && k.site ? `<a href="${esc(k.site)}" rel="noopener" target="_blank">Plan a visit</a>` : ''}${r.object_url ? `<a href="${esc(r.object_url)}" rel="noopener" target="_blank">The museum’s page for it</a>` : ''}${r.collection_qid ? `<a href="/art/visit/${esc(r.collection_qid)}">More you can see there</a>` : ''}</p><p class="ipn-n">The original is kept there${r.inventory ? `, no. ${esc(r.inventory)}` : ''}. Works travel and rest: check before you go.</p>${app.locals.sawit ? app.locals.sawit.door(w) : ''}</aside>`;
  }
  // The houses that keep the work, by city; nearest first when the visitor allows it.
  function keepersAll() {
    return db.prepare(`SELECT k.*, COUNT(c.id) n, COUNT(DISTINCT c.artist_id) artists FROM keepers k JOIN catalogue c ON c.collection_qid=k.qid GROUP BY k.qid, k.name, k.city, k.country, k.site, k.lat, k.lon, k.read_at ORDER BY COALESCE(k.country, 'zz'), COALESCE(k.city, 'zz'), k.name`).all();
  }
  app.get('/art/visit', (req, res) => {
    const ks = keepersAll(); const by = new Map(); ks.forEach(k => { const c = [k.city, k.country].filter(Boolean).join(', ') || 'Elsewhere'; if (!by.has(c)) by.set(c, []); by.get(c).push(k); });
    const total = ks.reduce((s, k) => s + k.n, 0);
    res.send(V.layout({ title: 'See it in person · Watermark', path: '/art/visit', desc: 'Where the originals hang: every museum, foundation and library that keeps a work in the hall, by city.', body: `<main class="ipv"><header class="ipv-h"><p class="k"><a href="/art">The hall</a></p><h1>See it in person.</h1><p class="ipv-l">${ks.length ? `${total} works in the hall are kept in ${ks.length} museums, foundations and libraries you can walk into. Find the ones near you.` : 'When the hall reads an artist’s catalogue, the houses that keep the originals appear here.'}</p>${ks.length ? '<p><button type="button" class="buy-btn" data-ipv-near>Nearest to me</button> <span class="ipv-say" data-ipv-say></span></p>' : ''}</header>
<div class="ipv-list" data-ipv-list>${[...by.entries()].map(([city, list]) => `<section class="ipv-city" data-ipv-city><h2>${esc(city)}</h2>${list.map(k => `<a class="ipv-k" href="/art/visit/${esc(k.qid)}" data-lat="${k.lat == null ? '' : k.lat}" data-lon="${k.lon == null ? '' : k.lon}"><b>${esc(k.name)}</b><span>${k.n} work${k.n === 1 ? '' : 's'} by ${k.artists} artist${k.artists === 1 ? '' : 's'}</span><i data-ipv-d></i></a>`).join('')}</section>`).join('')}</div>
<script>(function(){var b=document.querySelector('[data-ipv-near]');if(!b)return;b.addEventListener('click',function(){var s=document.querySelector('[data-ipv-say]');if(!navigator.geolocation){s.textContent='This device will not say where it is.';return;}s.textContent='Asking where you are…';navigator.geolocation.getCurrentPosition(function(p){var la=p.coords.latitude,lo=p.coords.longitude,R=Math.PI/180;function d(a,o){var x=Math.sin((a-la)*R/2),y=Math.sin((o-lo)*R/2);return 7918*Math.asin(Math.sqrt(x*x+Math.cos(la*R)*Math.cos(a*R)*y*y));}var ks=[].slice.call(document.querySelectorAll('.ipv-k')).filter(function(k){return k.getAttribute('data-lat')!=='';});ks.forEach(function(k){k._d=d(+k.getAttribute('data-lat'),+k.getAttribute('data-lon'));k.querySelector('[data-ipv-d]').textContent=k._d<1?'Under a mile':Math.round(k._d).toLocaleString()+' miles';});ks.sort(function(a,b){return a._d-b._d});var l=document.querySelector('[data-ipv-list]');var sec=document.createElement('section');sec.className='ipv-city';sec.innerHTML='<h2>Nearest to you</h2>';ks.forEach(function(k){sec.appendChild(k)});l.innerHTML='';l.appendChild(sec);s.textContent='Nothing of where you are is kept.';},function(){s.textContent='Not shared; the list stays by city.';},{timeout:10000,maximumAge:600000});});})();</script></main>` }));
  });
  app.get('/art/visit/:qid', (req, res) => {
    const k = keeper(qidOf(req.params.qid)); if (!k) return res.sendStatus(404);
    // A great collection (MoMA's 150,000) is told in parts, never in one page: what is on view now, then each artist's
    // first dozen with the way to the rest (5 Nov: the whole list was 33 MB).
    const total = db.prepare('SELECT COUNT(*) n FROM catalogue WHERE collection_qid=?').get(k.qid).n, BIG = total > 600;
    const SEL = 'SELECT c.id, c.title, c.year, c.medium, c.image, c.object_url, c.on_view, a.name AS artist, a.slug AS artist_slug FROM catalogue c JOIN artists a ON a.id=c.artist_id';
    const tops = BIG ? db.prepare('SELECT a.id, a.slug, a.name, COUNT(*) n FROM catalogue c JOIN artists a ON a.id=c.artist_id WHERE c.collection_qid=? GROUP BY a.id, a.slug, a.name ORDER BY COUNT(*) DESC LIMIT 60').all(k.qid) : [];
    const counts = new Map(tops.map(t => [t.slug, t.n]));
    const rows = BIG ? tops.flatMap(t => db.prepare(`${SEL} WHERE c.collection_qid=? AND c.artist_id=? ORDER BY (c.on_view IS NULL), COALESCE(c.year, 99999), c.title LIMIT 12`).all(k.qid, t.id)).sort((x, y) => x.artist.localeCompare(y.artist))
      : db.prepare(`${SEL} WHERE c.collection_qid=? ORDER BY a.name, COALESCE(c.year, 99999), c.title`).all(k.qid);
    const onView = BIG ? db.prepare(`${SEL} WHERE c.collection_qid=? AND c.on_view IS NOT NULL ORDER BY c.on_view, a.name LIMIT 120`).all(k.qid) : [];
    const held = new Map(); for (const w of db.prepare("SELECT w.slug, w.source_url, w.width, w.height, m.handle FROM works w JOIN makers m ON m.id=w.maker_id WHERE w.status='held' AND w.source_url LIKE 'https://commons.wikimedia.org/%'").all()) held.set(ukey(w.source_url).replace(/^.*\/wiki\/File:/, '').replace(/_/g, ' '), w);
    const by = new Map(); rows.forEach(r => { if (!by.has(r.artist_slug)) by.set(r.artist_slug, { name: r.artist, list: [] }); by.get(r.artist_slug).list.push(r); });
    const where = [k.city, k.country].filter(Boolean).join(', ');
    const tile = r => { const w = r.image ? held.get(r.image) : null; return w ? `<a class="ipv-w" href="/m/${esc(w.handle)}/${esc(w.slug)}"><img src="/img/${esc(w.slug)}/screen" alt="${esc(r.title)}" loading="lazy"${w.width && w.height ? ` width="${w.width}" height="${w.height}"` : ''}><span><b>${esc(r.title)}</b>${r.year ? ` · ${r.year}` : ''}</span></a>` : `<div class="ipv-w ipv-g"><b>${esc(r.title)}</b>${r.year ? `<span>${r.year}</span>` : ''}${r.medium ? `<i>${esc(r.medium)}</i>` : ''}${r.object_url ? `<a href="${esc(r.object_url)}" rel="noopener" target="_blank">The museum’s page</a>` : ''}</div>`; };
    res.send(V.layout({ title: `${k.name} · See it in person · Watermark`, path: `/art/visit/${k.qid}`, desc: `${total} works in the hall are kept at ${k.name}${where ? `, ${where}` : ''}.`, body: `<main class="ipv"><header class="ipv-h"><p class="k"><a href="/art/visit">See it in person</a>${where ? ` · ${esc(where)}` : ''}</p><h1>${esc(k.name)}</h1><p class="ipv-l">${total.toLocaleString()} work${total === 1 ? '' : 's'} from the hall ${total === 1 ? 'is' : 'are'} kept here. Works travel and rest in storage: check with them before you go.</p><p class="ipv-a">${k.site ? `<a class="buy-btn" href="${esc(k.site)}" rel="noopener" target="_blank">Plan a visit</a>` : ''}${k.lat != null ? ` <a href="https://www.openstreetmap.org/?mlat=${k.lat}&mlon=${k.lon}#map=16/${k.lat}/${k.lon}" rel="noopener" target="_blank">On the map</a>` : ''}</p></header>
${onView.length ? `<section class="ipv-art"><h2>On view now <small>${onView.length}${onView.length === 120 ? '+' : ''}</small></h2><div class="ipv-grid">${onView.map(r => tile(r).replace('</b>', `</b><em>${esc(r.artist)} · ${esc(r.on_view)}</em>`)).join('')}</div></section>` : ''}
${BIG ? `<p class="ipv-l">${total.toLocaleString()} works in all. The sixty artists with the most works here, a dozen each; every artist's page has the rest.</p>` : ''}
${[...by.entries()].map(([slug, g]) => `<section class="ipv-art"><h2><a href="/art/${esc(slug)}">${esc(g.name)}</a> <small>${(counts.get(slug) || g.list.length).toLocaleString()}</small></h2><div class="ipv-grid">${g.list.map(tile).join('')}</div>${counts.get(slug) > g.list.length ? `<p><a href="/art/${esc(slug)}">All ${counts.get(slug).toLocaleString()} →</a></p>` : ''}</section>`).join('')}
<p class="ipv-n">Where each work is kept comes from Wikidata, the open record the world’s museums share, and from the museums' own open data. The house has no connection with ${esc(k.name)}.</p></main>` }));
  });
  // The rows, each matched to a held work when the house has it (by the photograph's own address, else the title).
  function of(a, held = [], { limit = 0 } = {}) {
    // An archive of sixteen thousand (Mies at MoMA) is sampled evenly across the years for the page, never cut at a year.
    let rows;
    const n = limit ? db.prepare('SELECT COUNT(*) n FROM catalogue WHERE artist_id=?').get(a.id).n : 0;
    if (limit && n > limit) {
      const ids = db.prepare('SELECT id, on_view FROM catalogue WHERE artist_id=? ORDER BY COALESCE(year, 99999), title').all(a.id);
      const step = ids.length / limit, pick = new Set(ids.filter(r => r.on_view).map(r => r.id)); for (let i = 0; pick.size < limit && i < ids.length; i += step) pick.add(ids[Math.floor(i)].id);
      const list = [...pick]; rows = [];
      for (let i = 0; i < list.length; i += 500) rows.push(...db.prepare(`SELECT * FROM catalogue WHERE id IN (${list.slice(i, i + 500).map(() => '?').join(',')})`).all(...list.slice(i, i + 500)));
      rows.sort((x, y) => (x.year || 99999) - (y.year || 99999) || String(x.title).localeCompare(String(y.title)));
    } else rows = db.prepare('SELECT * FROM catalogue WHERE artist_id=? ORDER BY COALESCE(year, 99999), title').all(a.id);
    const bySrc = new Map(held.filter(w => w.source_url).map(w => [ukey(w.source_url), w])); const byTitle = new Map(); held.forEach(w => { const k = norm(w.title); if (k && !byTitle.has(k)) byTitle.set(k, w); });
    const used = new Set();
    return rows.map(r => { let w = r.image ? bySrc.get(ukey(commonsId(r.image))) : null; if (!w) { const t = byTitle.get(norm(r.title)); if (t && !used.has(t.id)) w = t; } if (w) used.add(w.id); return { ...r, work: w || null }; });
  }
  const count = a => db.prepare('SELECT COUNT(*) n, SUM(CASE WHEN image IS NOT NULL THEN 1 ELSE 0 END) p FROM catalogue WHERE artist_id=?').get(a.id);
  // Bring in every open photograph the catalogue names that the house does not hold: one feed, through the one door.
  function bring(a, { max = 2000 } = {}) {
    const F = app.locals.feeds; if (!F) throw new Error('feeds are not on');
    const r = A().rights(a); if (r.state !== 'pd') throw new Error(`${a.name}'s work is not in the public domain: the catalogue lists it, the house does not copy it`);
    const shelf = db.prepare("SELECT * FROM makers WHERE handle='the-public-domain'").get(); if (!shelf) throw new Error('the public domain shelf is not set up (open the hall once)');
    if (!a.qid) throw new Error('read the catalogue first');
    const live = db.prepare("SELECT id FROM feeds WHERE kind='catalogue' AND url=? AND status IN ('queued','running')").get(`https://www.wikidata.org/wiki/${a.qid}`); if (live) return live.id;
    return F.enqueue({ maker: shelf.id, kind: 'catalogue', url: `https://www.wikidata.org/wiki/${a.qid}`, name: `${a.name}: the catalogue`, open: 'pd', show: '1', max: String(max), artist: a.name });
  }
  // The feed's reader asks for the items: every catalogued work with a photograph the house does not yet hold.
  function items(qid, { cursor = 0, limit = 2000 } = {}) {
    const a = db.prepare('SELECT * FROM artists WHERE qid=?').get(qid); if (!a) return [];
    const held = new Set(db.prepare("SELECT source_url FROM works WHERE source_url LIKE 'https://commons.wikimedia.org/%'").all().map(w => ukey(w.source_url)));
    return db.prepare('SELECT * FROM catalogue WHERE artist_id=? AND image IS NOT NULL ORDER BY COALESCE(year, 99999), id').all(a.id).filter(r => !held.has(ukey(commonsId(r.image)))).slice(cursor, cursor + limit).map(r => ({
      id: commonsId(r.image), label: r.title, image: filePath(r.image, 3840), name: r.image, kind: r.kind || 'painting', artist: { name: a.name, born: a.born, died: a.died },
      date: r.year ? String(r.year) : null, summary: null,
      meta: [r.year ? { label: 'Date', value: r.year_end && r.year_end !== r.year ? `${r.year}–${r.year_end}` : String(r.year) } : null, r.medium ? { label: 'Medium', value: r.medium } : null, r.size ? { label: 'Dimensions', value: r.size } : null, r.collection ? { label: 'Collection', value: r.collection } : null, r.inventory ? { label: 'Accession', value: r.inventory } : null, r.place ? { label: 'Place', value: r.place } : null, { label: 'Wikidata', value: `https://www.wikidata.org/wiki/${r.qid}` }].filter(Boolean),
      rights: 'https://creativecommons.org/publicdomain/mark/1.0/' }));
  }
  // The Studio's hand, on the artist's own desk.
  function desk(a) {
    const c = count(a);
    return `<form method="post" action="/studio/art/${esc(a.slug)}/catalogue" class="ax-edit"><h2>The catalogue</h2><p class="note">Every work Wikidata knows by ${esc(a.name)}, in the order it was made, with where each is kept. ${a.catalogue_at ? `Read ${esc(V.date(a.catalogue_at))}: ${c.n || 0} works, ${c.p || 0} with an open photograph.` : 'Not read yet.'}</p>
<label><span>Wikidata item</span><input name="qid" value="${esc(a.qid || '')}" placeholder="Found by name if left empty, e.g. Q5582"></label><p><button class="buy-btn" name="do" value="read">Read the catalogue</button>${a.catalogue_at && c.p ? ` <button class="buy-btn" name="do" value="bring">Bring in the pictures</button> <span class="note">Public domain only; one at a time, through the bag check.</span>` : ''}</p></form>`;
  }
  app.post('/studio/art/:slug/catalogue', studioOnly, async (req, res) => {
    const a = A().bySlug(req.params.slug); if (!a) return res.sendStatus(404); const x = req.body || {};
    try {
      if (x.qid && qidOf(x.qid) !== a.qid) db.prepare('UPDATE artists SET qid=? WHERE id=?').run(qidOf(x.qid), a.id);
      const fresh = A().bySlug(a.slug);
      if (x.do === 'bring') { const id = bring(fresh); if (x.json) return res.json({ ok: true, feed: id }); return res.redirect(`/studio/feeds/${id}?ok=` + encodeURIComponent(`${a.name}: every open photograph in the catalogue is coming in.`)); }
      const r = await read(fresh, { qid: x.qid });
      if (x.json) return res.json({ ok: true, ...r });
      res.redirect(`/studio/art/${a.slug}?ok=` + encodeURIComponent(`The catalogue: ${r.n} works by ${a.name}, ${r.pictures} with an open photograph.`));
    } catch (e) { if (x.json) return res.status(400).json({ ok: false, error: e.message }); res.redirect(`/studio/art/${a.slug}?ok=` + encodeURIComponent(e.message)); }
  });
  app.locals.catalogue = { read, of, count, bring, items, desk, findQid, commonsId, inPerson, rowOfWork, keeper, keepersAll, readKeepers };
  return app.locals.catalogue;
}
module.exports = { mountCatalogue, KIND, qidOf, mediumLabel };
