'use strict';
// One catalogue across media (#373; Will, 8 Dec: he is a mixed-media artist, and his writing is "a part of my catalogue";
// "lets go sooner"). A written piece published on Krafft Studios is a work in its maker's catalogue, beside the
// photographs: its own entry, its own accession number, its fingerprint, its line in the register.
//   - The house pulls it on the run that already pulls the photographs (studios-sync.js); Studios builds nothing.
//   - What is kept: title, standfirst, the day it came out, its address, its lead picture (the work the house
//     already holds), the words, and the SHA-256 of the title and the words. The words are held so the entry is a
//     record of something, not a link; they are NEVER served to a visitor. The piece is read on Studios.
//   - A revised piece: the earlier words and fingerprint are kept (`piece_versions`), the entry carries the new
//     ones, and the register says so.
//   - A piece that leaves the magazine is withdrawn: the entry closes, the record stays. One that returns is held again.
//   - The register does not forget, so nothing enters it by accident: only pieces that came out on or after PIECES_SINCE
//     (default 2026-12-20, the day No. 1 is published) are taken. Earlier pieces are brought in by setting it earlier.
//   - A piece is filed under the maker whose name is its author's in Ghost; an author with no studio here is passed over
//     until they have one. A post with no author named is the house maker's.
//   - A placeholder is not a piece: a post whose slug or title says "placeholder", or that carries the tag
//     #no-catalogue, is passed over.
// Its own table, not `texts`: some thirty rooms read `texts` and serve the body (the Library, the reading room, the
// Bookshop, Find). A piece's words must not come out through any of them.
// Rooms: /piece/:slug (the entry). On a maker's page the pieces are the row 'From Studios', each opening its entry.
const crypto = require('crypto');

const strip = html => String(html || '').replace(/<(script|style|figure|figcaption)[\s\S]*?<\/\1>/gi, ' ').replace(/<\/(p|h\d|li|blockquote|div)>/gi, '\n').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&rsquo;|&lsquo;/g, '’').replace(/&ldquo;|&rdquo;/g, '"').replace(/&mdash;/g, ', ').replace(/&hellip;/g, '…');
const tidyText = s => String(s || '').replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
const fingerprint = (title, words) => crypto.createHash('sha256').update(`${String(title || '').trim()}\n\n${words}`).digest('hex');
const isPlaceholder = post => /placeholder/i.test(`${post.slug || ''} ${post.title || ''}`) || (post.tags || []).some(t => /^(hash-)?no-catalogue$/.test(t.slug || ''));
const COLS = 'p.id, p.slug, p.maker_id, p.title, p.standfirst, p.published_at, p.url, p.cover_work_id, p.sha256, p.words, p.accession, p.status, p.revised_at, p.created_at';

function createPieces({ db, ledger, houseMaker, log = console.log }) {
  const SINCE = /^\d{4}-\d\d-\d\d$/.test(process.env.PIECES_SINCE || '') ? process.env.PIECES_SINCE : '2026-12-20';
  db.exec(`CREATE TABLE IF NOT EXISTS pieces (id INTEGER PRIMARY KEY, slug TEXT UNIQUE NOT NULL, maker_id INTEGER, title TEXT NOT NULL, standfirst TEXT, published_at TEXT, url TEXT,
    cover_work_id INTEGER, sha256 TEXT NOT NULL, words INTEGER NOT NULL DEFAULT 0, body TEXT, accession TEXT, status TEXT NOT NULL DEFAULT 'held', revised_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
    CREATE TABLE IF NOT EXISTS piece_versions (id INTEGER PRIMARY KEY, piece_id INTEGER NOT NULL, sha256 TEXT NOT NULL, words INTEGER NOT NULL DEFAULT 0, title TEXT, body TEXT, seen_at TEXT NOT NULL DEFAULT (datetime('now')))`);
  db.exec('CREATE INDEX IF NOT EXISTS pieces_maker ON pieces (maker_id, status)');
  const makerOf = post => {
    const names = [post.primary_author, ...(post.authors || [])].filter(Boolean).map(a => String(a.name || '').trim()).filter(Boolean);
    for (const n of names) { const m = db.prepare('SELECT id, name, handle FROM makers WHERE lower(name)=lower(?) ORDER BY id LIMIT 1').get(n); if (m) return m; }
    // An author the house does not know is nobody's catalogue yet: the piece waits (it is taken on a later run, once
    // they have a studio under that name). Never filed under another maker; the register would keep the mistake.
    return names.length ? null : houseMaker();
  };
  // The lead picture, as the sync names it: the original, not a resized copy.
  const coverOf = post => { if (!post.feature_image) return null; const r = db.prepare('SELECT work_id FROM studios_imports WHERE src=? AND work_id IS NOT NULL').get(String(post.feature_image).replace(/\/size\/w\d+(\/format\/\w+)?\//, '/')); return r ? r.work_id : null; };
  const say = (kind, slug, d) => { try { ledger.append(db, kind, slug, d); } catch (e) { log('[pieces] register', e.message); } };

  // One post, taken. Returns 'new' | 'revised' | 'same' | 'passed'.
  function take(post) {
    if (!post || !post.slug || !post.title || isPlaceholder(post)) return 'passed';
    if (String(post.published_at || '').slice(0, 10) < SINCE) return 'passed'; // before the day the catalogue of words opens
    const words = tidyText(post.plaintext || strip(post.html)); if (words.length < 200) return 'passed'; // a picture story with a line of text is its photographs
    const slug = String(post.slug).slice(0, 160), title = String(post.title).trim().slice(0, 200), sha = fingerprint(title, words), n = words.split(/\s+/).length;
    const stand = String(post.custom_excerpt || '').trim().slice(0, 400) || null, day = String(post.published_at || '').slice(0, 10) || null, url = post.url || null;
    const m = makerOf(post); if (!m) return 'passed';
    const cover = coverOf(post), was = db.prepare(`SELECT ${COLS} FROM pieces p WHERE p.slug=?`).get(slug);
    if (!was) {
      const id = db.prepare("INSERT INTO pieces (slug, maker_id, title, standfirst, published_at, url, cover_work_id, sha256, words, body, status) VALUES (?,?,?,?,?,?,?,?,?,?,'held')").run(slug, m ? m.id : null, title, stand, day, url, cover, sha, n, words).lastInsertRowid;
      const acc = `WM.${(day || new Date().toISOString()).slice(0, 4)}.T${String(id).padStart(4, '0')}`; // the house's accession form; T, a text, so it never meets a picture's number
      db.prepare('UPDATE pieces SET accession=? WHERE id=?').run(acc, id);
      say('piece.held', slug, { title, maker: m ? m.name : null, accession: acc, sha256: sha, words: n, from: 'studios' });
      return 'new';
    }
    let out = 'same';
    if (was.sha256 !== sha) {
      const old = db.prepare('SELECT body FROM pieces WHERE id=?').get(was.id);
      db.prepare('INSERT INTO piece_versions (piece_id, sha256, words, title, body) VALUES (?,?,?,?,?)').run(was.id, was.sha256, was.words, was.title, old ? old.body : null);
      db.prepare("UPDATE pieces SET sha256=?, words=?, body=?, revised_at=datetime('now') WHERE id=?").run(sha, n, words, was.id);
      say('piece.revised', slug, { title, accession: was.accession, sha256: sha, was: was.sha256, words: n });
      out = 'revised';
    }
    if (was.title !== title || (was.standfirst || null) !== stand || (was.url || null) !== url || (was.cover_work_id || null) !== (cover || null) || was.status !== 'held' || (was.published_at || null) !== day) {
      if (was.status !== 'held') say('piece.held', slug, { title, accession: was.accession, sha256: sha, again: true, from: 'studios' });
      db.prepare("UPDATE pieces SET title=?, standfirst=?, url=?, cover_work_id=?, published_at=?, status='held' WHERE id=?").run(title, stand, url, cover, day, was.id);
    }
    return out;
  }

  // The whole feed, as the sync read it. A piece the magazine no longer carries is withdrawn; an empty feed withdraws nothing.
  function takeAll(posts) {
    const done = { new: 0, revised: 0, same: 0, passed: 0, withdrawn: 0 }; if (!Array.isArray(posts) || !posts.length) return done;
    const seen = new Set();
    for (const post of posts) { try { const r = take(post); done[r]++; if (r !== 'passed') seen.add(String(post.slug)); } catch (e) { log('[pieces] failed', post && post.slug, e.message); } }
    for (const p of db.prepare("SELECT id, slug, title, accession FROM pieces WHERE status='held' ORDER BY id LIMIT 5000").all()) {
      if (seen.has(p.slug)) continue;
      db.prepare("UPDATE pieces SET status='withdrawn' WHERE id=?").run(p.id); say('piece.withdrawn', p.slug, { title: p.title, accession: p.accession }); done.withdrawn++;
    }
    return done;
  }

  const one = slug => db.prepare(`SELECT ${COLS}, m.name AS maker, m.handle, w.slug AS cover, w.title AS cover_title, w.width, w.height FROM pieces p LEFT JOIN makers m ON m.id=p.maker_id LEFT JOIN works w ON w.id=p.cover_work_id AND w.status='held' WHERE p.slug=?`).get(String(slug || '').slice(0, 160));
  const by = (makerId, limit = 24) => db.prepare(`SELECT ${COLS}, w.slug AS cover FROM pieces p LEFT JOIN works w ON w.id=p.cover_work_id AND w.status='held' WHERE p.maker_id=? AND p.status='held' ORDER BY p.published_at DESC, p.id DESC LIMIT ?`).all(makerId, Math.min(60, limit));
  return { take, takeAll, one, by };
}

function mountPieces(app, { db, V, ledger, houseMaker }) {
  const P = createPieces({ db, ledger, houseMaker });
  app.locals.pieces = P;
  const { esc } = V; const day = d => { if (!d) return ''; const t = new Date(`${d}T12:00:00Z`); return isNaN(t) ? esc(d) : t.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }); };
  app.get('/piece/:slug', (req, res) => {
    const p = P.one(req.params.slug);
    if (!p || p.status !== 'held') return res.status(404).send(V.notFound({}));
    const mslug = p.maker ? V.makerSlug({ name: p.maker, handle: p.handle }) : null;
    const body = `<article class="narrow pce">
<p class="k">A written piece${p.accession ? ` &middot; ${esc(p.accession)}` : ''}</p>
<h1>${esc(V.tidy ? V.tidy(p.title) : p.title)}</h1>
${p.standfirst ? `<p class="pce-st">${esc(p.standfirst)}</p>` : ''}
<p class="pce-by">${p.maker ? `By <a href="/m/${esc(mslug)}">${esc(p.maker)}</a>` : ''}${p.published_at ? `${p.maker ? ' &middot; ' : ''}${day(p.published_at)}` : ''} &middot; ${Number(p.words).toLocaleString('en-US')} words</p>
${p.cover ? `<a class="pce-im" href="/w/${esc(p.cover)}"><img src="/img/${esc(p.cover)}/screen" alt="${esc(p.cover_title || p.title)}"${p.width && p.height ? ` width="${+p.width}" height="${+p.height}"` : ''} loading="lazy"></a>` : ''}
${p.url ? `<p class="pce-go"><a class="btn" href="${esc(p.url)}" rel="noopener">Read it on Krafft Studios</a></p>` : ''}
<dl class="pce-rec"><dt>The record</dt><dd>Held in ${esc(p.maker || 'the maker')}&rsquo;s catalogue${p.accession ? ` as ${esc(p.accession)}` : ''}. The words are fingerprinted and kept; the piece is read where it was published.</dd>
<dt>Fingerprint</dt><dd><code>${esc(p.sha256)}</code></dd>
${p.revised_at ? `<dt>Revised</dt><dd>${day(String(p.revised_at).slice(0, 10))}. The earlier words are kept with their fingerprint.</dd>` : ''}
<dt>Entered</dt><dd><a href="/ledger">The register</a></dd></dl>
</article>`;
    res.send(V.layout({ title: `${V.tidy ? V.tidy(p.title) : p.title}${p.maker ? ` · ${p.maker}` : ''} · Watermark`, path: `/piece/${p.slug}`, desc: p.standfirst || `A written piece${p.maker ? ` by ${p.maker}` : ''}, held on Watermark.`, body }));
  });
  return P;
}

module.exports = { mountPieces, createPieces, strip, tidyText, fingerprint, isPlaceholder };
