// Discover's grid (#249; Will, 28 Nov: "search on top, things to thumb through below, tap in, swipe on"). A house with
// a graded maker and a museum; in a real browser at a phone's size, with touch:
//   1. the doors: /look carries its rows as they were and, under them, the grid's first page; /look/grid pages through
//      the whole list with no work twice, nothing mature, hidden, kept back or taken off the walls, about one square in
//      three a museum's (WANDER_PAST_SHARE), and one statement on the works a page;
//   2. on the phone: the search box and the rows, the grid three across, more pages as one scrolls, no square twice,
//      every square a link named by its work's title around a lazy thumbnail with its size set, nothing counted;
//   3. a square opens the open Wander at that picture (a museum's work too: no room named), the walk goes on as the
//      open Wander, and Back returns to the grid with the same squares, at that square;
//   4. on a desk the grid is wider and the rows are the same.
// GRID_SHOTS=/a/folder keeps phone-size pictures of Discover's top and of the grid.
process.env.NODE_ENV = 'test'; process.env.WANDER_FLOOR = '3';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { chromium, devices } = require('playwright');
const { createApp } = require('../src/app');
const SHOTS = process.env.GRID_SHOTS || '';
let dir;
(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-discovergrid-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'discovergrid', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  db.prepare("INSERT INTO makers (handle, name, email, kind, joined_at, door) VALUES ('mk','Mira Kell','mk@example.com','maker',datetime('now'),'house')").run();
  db.prepare("INSERT INTO makers (handle, name, email, kind, joined_at, door, place) VALUES ('the-old-hall','The Old Hall','hall@example.com','institution',datetime('now'),'house','Leiden')").run();
  const mk = db.prepare("SELECT * FROM makers WHERE handle='mk'").get(), hall = db.prepare("SELECT * FROM makers WHERE handle='the-old-hall'").get();
  const whose = new Map(); const mine = [], theirs = [];
  const hang = async (m, i, grade) => {
    const f = path.join(dir, `${m.handle}${i}.jpg`);
    // Each its own picture (the house refuses the same photograph twice): an 8 by 8 board of its own, enlarged.
    let seed = (m.id * 1000 + i) * 2654435761 >>> 0; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296; const px = Buffer.alloc(8 * 8 * 3); for (let k = 0; k < px.length; k++) px[k] = Math.floor(rnd() * 256);
    await sharp(px, { raw: { width: 8, height: 8, channels: 3 } }).resize(i % 2 ? 1000 : 1600, i % 2 ? 1500 : 1000, { kernel: 'nearest', fit: 'fill' }).jpeg().toFile(f);
    const w = await app.locals.registerWork({ file: f, title: `${m.handle === 'mk' ? 'Frame' : 'Object'} ${i}`, place: 'Paris', originalName: `${m.handle}${i}.jpg`, makerId: m.id });
    db.prepare(`UPDATE works SET status='held'${grade ? ', stars=5, curated=1' : ''} WHERE slug=?`).run(w.slug);
    whose.set(w.slug, m.handle); (m.handle === 'mk' ? mine : theirs).push(w.slug);
  };
  for (let i = 0; i < 76; i++) await hang(mk, i, true);
  for (let i = 0; i < 72; i++) await hang(hall, i, false);
  // What never hangs in the grid: an adult room's work, one put away, one its maker keeps back, one the house took off the walls.
  const never = { mature: mine[70], hidden: mine[71], kept: mine[72], off: mine[73] };
  db.prepare("UPDATE works SET zone='mature' WHERE slug=?").run(never.mature);
  db.prepare("UPDATE works SET status='hidden' WHERE slug=?").run(never.hidden);
  db.prepare('UPDATE works SET keep_back=1 WHERE slug=?').run(never.kept);
  db.prepare("UPDATE works SET wall='off' WHERE slug=?").run(never.off);
  const out = new Set(Object.values(never));
  if (app.locals.findIndexDirty) app.locals.findIndexDirty();
  const slugsOf = html => [...html.matchAll(/class="sqg-t" href="\/wander\?at=([^"&]+)&amp;all=1" data-s="([^"]+)"/g)].map(m => { assert.strictEqual(decodeURIComponent(m[1]), m[2]); return m[2]; });

  // 1. The doors.
  let t = await (await fetch(base + '/look')).text();
  const rowsOf = h => [...h.matchAll(/<section class="rw" id="([^"]+)"/g)].map(m => m[1]);
  const ids = rowsOf(t);
  assert.ok(ids[0] === 'collections' && ids.includes('museums') && ids.includes('arrived'), `Discover keeps its rows (${ids.join(', ')})`);
  assert.ok(t.includes('data-dsc-q') && t.includes('What would you like to see?'), 'and its search');
  const gi = t.indexOf('data-sqg '), last = t.lastIndexOf('<section class="rw"');
  assert.ok(gi > last && last > 0, 'the grid stands under the rows');
  { const strip = h => h.slice(h.indexOf('<div class="rws rws-dsc"'), h.indexOf('<section class="sqg-w"')); const again = await (await fetch(base + '/look')).text(); assert.strictEqual(strip(again), strip(t), 'the rows are the same from one visit to the next, whatever the grid holds'); }
  const v0 = /data-sqg data-v="([^"]+)" data-next="1"/.exec(t); assert.ok(v0, 'the grid names its list and its next page');
  const first = slugsOf(t.slice(gi)); assert.strictEqual(first.length, 24, `the first page is in the page: ${first.length} squares`);
  assert.ok(/<h2 class="sqg-h" id="sqg-h">On the walls<\/h2>/.test(t) && /<a class="skip" href="#sqg-end">/.test(t) && t.includes('id="sqg-end"'), 'a heading, and a way past the pictures for a keyboard');
  // Every page of that list: one statement on the works a page, with a LIMIT; no work twice; nothing that may not hang.
  const asked = []; const prep = db.prepare.bind(db); db.prepare = sql => { asked.push(String(sql)); return prep(sql); };
  const all = [...first]; let next = 1, pages = 1, v = v0[1];
  while (next != null) {
    asked.length = 0;
    const j = await (await fetch(`${base}/look/grid?v=${v}&p=${next}`)).json(); pages++;
    const onWorks = asked.filter(s => /\bworks\b/.test(s));
    assert.ok(onWorks.length === 1 && /^SELECT w\.id, w\.slug, w\.title FROM works w WHERE w\.id IN \(/.test(onWorks[0]) && /LIMIT 24$/.test(onWorks[0]), `a page is one statement on the works, named columns and a LIMIT (${onWorks.length}: ${onWorks.map(s => s.slice(0, 80)).join(' | ')})`);
    assert.strictEqual(j.v, v, 'a scroll stays in the list it began in');
    all.push(...slugsOf(j.html)); next = j.next; assert.ok(pages < 40, 'the list ends');
  }
  db.prepare = prep;
  assert.strictEqual(new Set(all).size, all.length, 'no work twice in the grid');
  assert.ok(all.every(s => whose.has(s) && !out.has(s)), `nothing mature, hidden, kept back or off the walls (${all.filter(s => out.has(s)).join(',')})`);
  const living = all.filter(s => whose.get(s) === 'mk').length, past = all.length - living;
  assert.strictEqual(living, mine.length - out.size, `every living work that may hang is in the grid (${living} of ${mine.length - out.size})`);
  const mix = all.slice(0, 60).map(s => (whose.get(s) === 'mk' ? 'L' : 'P')).join(''), pastN = mix.split('P').length - 1;
  console.log(`   the grid: ${all.length} squares in ${pages} pages (${living} a living maker's, ${past} the museum's)`);
  console.log(`   the mix over the first 60 squares: ${mix} (L a living maker's, P a museum's): ${pastN} of 60 from the museum`);
  assert.ok(pastN >= 15 && pastN <= 25, `about one square in three is the past's (${pastN} of 60)`);
  // A work kept back after the list was laid is gone from the next page asked for.
  { const j0 = await (await fetch(`${base}/look/grid?v=${v}&p=1`)).json(); const s = slugsOf(j0.html)[0]; db.prepare('UPDATE works SET keep_back=1 WHERE slug=?').run(s);
    const j1 = await (await fetch(`${base}/look/grid?v=${v}&p=1`)).json(); assert.ok(!slugsOf(j1.html).includes(s) && slugsOf(j1.html).length === slugsOf(j0.html).length - 1, 'kept back since: not shown');
    db.prepare('UPDATE works SET keep_back=0 WHERE slug=?').run(s); }
  // A list this process never had (another copy of the website laid it, or it is long gone): the one now standing.
  { const j = await (await fetch(`${base}/look/grid?v=zzzz&p=1`)).json(); assert.ok(j.v && j.v !== 'zzzz' && slugsOf(j.html).length >= 23, 'an unknown list is answered from the one standing'); }
  { const j = await (await fetch(`${base}/look/grid?v=${v}&p=99999999`)).json(); assert.ok(j.html === '' || j.p === 0, 'far past the end: nothing, or the new list from its top'); }

  // 2. On a phone.
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const ctx = await browser.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const gridReq = []; p.on('request', r => { if (/\/look\/grid\?/.test(r.url())) gridReq.push(r.url()); });
  await p.goto(base + '/look', { waitUntil: 'load' }); await p.waitForTimeout(400);
  if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, 'discover-top-phone.png') }); }
  const top = await p.evaluate(() => { const q = document.querySelector('[data-dsc-q]').getBoundingClientRect(); const r = [...document.querySelectorAll('.rw')].map(x => x.id); return { q: q.width > 100 && q.top >= 0 && q.bottom < innerHeight, rows: r, vw: innerWidth, sw: document.documentElement.scrollWidth }; });
  assert.ok(top.q, 'the search box is on the first screen'); assert.deepStrictEqual(top.rows, ids, 'the rows, in their order');
  assert.ok(top.sw <= top.vw + 1, `the page does not scroll sideways (${top.sw} of ${top.vw})`);
  const count = () => p.evaluate(() => document.querySelectorAll('.sqg .sqg-t').length);
  assert.ok(gridReq.length <= 1, `at the top of Discover the grid has asked for a page at most (${gridReq.length})`);
  await p.evaluate(() => document.querySelector('.sqg-w').scrollIntoView()); await p.waitForTimeout(300);
  const lay = await p.evaluate(() => { const s = [...document.querySelectorAll('.sqg .sqg-t')].slice(0, 6).map(a => { const r = a.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; }); return { s, vw: innerWidth }; });
  assert.ok(lay.s[0].y === lay.s[1].y && lay.s[1].y === lay.s[2].y && lay.s[3].y > lay.s[0].y && lay.s[3].x === lay.s[0].x, `three across on a phone (${JSON.stringify(lay.s.slice(0, 4))})`);
  assert.ok(lay.s.every(b => Math.abs(b.w - b.h) <= 1 && b.w > lay.vw / 3 - 6 && b.w <= lay.vw / 3), `squares, a third of the screen each (${JSON.stringify(lay.s[0])} of ${lay.vw})`);
  if (SHOTS) { await p.waitForTimeout(900); await p.screenshot({ path: path.join(SHOTS, 'discover-grid-phone.png') }); }
  // A page at a time as one scrolls: three more pages at least, each asked for once.
  let n = await count();
  for (let i = 0; i < 40 && n < 96; i++) { await p.evaluate(() => scrollBy(0, innerHeight * 1.5)); await p.waitForTimeout(250); n = await count(); }
  assert.ok(n >= 96, `scrolling loads three more pages at least (${n} squares)`);
  assert.strictEqual(new Set(gridReq).size, gridReq.length, 'no page is asked for twice'); assert.ok(gridReq.length >= 3 && gridReq.length <= 6, `a page at a time (${gridReq.length} asked for ${n} squares)`);
  const sq = await p.evaluate(() => [...document.querySelectorAll('.sqg .sqg-t')].map(a => { const im = a.querySelector('img'); return { s: a.getAttribute('data-s'), tag: a.tagName, href: a.getAttribute('href'), kids: a.children.length, text: a.textContent.trim(), alt: im && im.getAttribute('alt'), src: im && im.getAttribute('src'), w: im && im.getAttribute('width'), h: im && im.getAttribute('height'), lazy: im && im.getAttribute('loading') }; }));
  assert.strictEqual(new Set(sq.map(x => x.s)).size, sq.length, 'no square twice on the phone');
  assert.ok(sq.every(x => x.tag === 'A' && x.href === `/wander?at=${encodeURIComponent(x.s)}&all=1`), 'each square is a link into the open Wander at its picture');
  assert.ok(sq.every(x => /^(Frame|Object) \d+$/.test(x.alt)), 'each square is named by its work\'s title');
  assert.ok(sq.every(x => x.src === `/img/${x.s}/thumb` && x.w && x.h && x.lazy === 'lazy'), 'each a lazy thumbnail with its size set');
  assert.ok(sq.every(x => x.kids === 1 && x.text === ''), 'nothing is counted on a square: the picture alone');
  assert.ok(sq.every(x => !out.has(x.s)), 'nothing that may not hang');
  { const done = await p.evaluate(async () => { const im = [...document.querySelectorAll('.sqg .sqg-t img')].filter(i => { const r = i.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; }); await Promise.all(im.map(i => i.decode().catch(() => {}))); return im.map(i => i.naturalWidth); }); assert.ok(done.length >= 9 && done.every(w => w > 0 && w <= 600), `the squares on screen are thumbnails, drawn (${done.join(',')})`); }

  // 3. A square opens the open Wander at its picture; Back returns to the grid at that square.
  const at = () => p.evaluate(() => new URLSearchParams(location.search).get('at'));
  const swipe = async () => { const was = await at(); await p.evaluate(() => { const s = document.querySelector('[data-st-scroll]'); s.scrollBy({ top: s.clientHeight, behavior: 'instant' }); }); for (let i = 0; i < 30; i++) { await p.waitForTimeout(100); const now = await at(); if (now && now !== was) return now; } return null; };
  const press = async want => {
    // A square on screen now, of the kind wanted (a museum's, or a living maker's), pressed with a finger.
    const pick = await p.evaluate(want => { const a = [...document.querySelectorAll('.sqg .sqg-t')].filter(x => { const r = x.getBoundingClientRect(); return r.top > 80 && r.bottom < innerHeight - 120; }); const k = a.filter(x => (x.querySelector('img').alt.startsWith('Object')) === want)[0]; if (!k) return null; const r = k.getBoundingClientRect(); return { s: k.getAttribute('data-s'), x: r.left + r.width / 2, y: r.top + r.height / 2, top: Math.round(r.top), n: document.querySelectorAll('.sqg .sqg-t').length, i: [...document.querySelectorAll('.sqg .sqg-t')].indexOf(k) }; }, want);
    assert.ok(pick, `a ${want ? 'museum\'s' : 'living maker\'s'} square is on screen`);
    await p.touchscreen.tap(pick.x, pick.y); await p.waitForURL(u => u.pathname === '/wander', { timeout: 5000 }); await p.waitForTimeout(700);
    return pick;
  };
  for (const museum of [true, false]) {
    const pick = await press(museum); const kind = museum ? 'a museum\'s square' : 'a living maker\'s square';
    assert.strictEqual(whose.get(pick.s), museum ? 'the-old-hall' : 'mk');
    const r = await p.evaluate(() => { const m = document.querySelector('main.st'); return { first: document.querySelector('.st-i').getAttribute('data-slug'), maker: m.getAttribute('data-maker') || '', chip: (document.querySelector('.st-top .st-chip') || {}).textContent || '', arrived: m.getAttribute('data-arrived') || '' }; });
    assert.strictEqual(r.first, pick.s, `${kind} opens Wander at that picture`);
    assert.ok(!r.maker && !r.chip && !r.arrived, `${kind}: the open Wander, no room named (${JSON.stringify(r)})`);
    const from = []; for (let i = 0; i < 9; i++) { const s = await swipe(); if (s) from.push(whose.get(s)); }
    assert.ok(from.length >= 8 && from.includes('mk') && from.includes('the-old-hall'), `${kind}: swiping on is the open Wander, the living and the past (${from.join(',')})`);
    assert.ok(!(await p.evaluate(() => document.querySelector('.st-top .st-chip'))), `${kind}: still no room named after nine swipes`);
    const before = gridReq.length;
    await p.goBack({ waitUntil: 'load' }); await p.waitForTimeout(500);
    const back = await p.evaluate(s => { const a = [...document.querySelectorAll('.sqg .sqg-t')]; const k = a.find(x => x.getAttribute('data-s') === s); const r = k ? k.getBoundingClientRect() : null; return { path: location.pathname, n: a.length, uniq: new Set(a.map(x => x.getAttribute('data-s'))).size, i: a.indexOf(k), top: r ? Math.round(r.top) : null, vh: innerHeight }; }, pick.s);
    assert.strictEqual(back.path, '/look', `${kind}: Back returns to Discover`);
    assert.ok(back.n >= pick.n && back.uniq === back.n && back.i === pick.i, `${kind}: with the squares it had, each once (${back.n} of ${pick.n}; the square at ${back.i} of ${pick.i})`);
    assert.ok(back.top != null && Math.abs(back.top - pick.top) <= 4, `${kind}: at that square (it stood ${pick.top}px down the screen; it stands ${back.top}px)`);
    console.log(`   ${kind}: /wander?at=…&all=1 → next ${from.length}: ${from.filter(h => h === 'mk').length} a living maker's, ${from.filter(h => h !== 'mk').length} the museum's → Back: ${back.n} squares, the square ${back.top}px down (was ${pick.top}px), ${gridReq.length - before} page${gridReq.length - before === 1 ? '' : 's'} asked again`);
  }
  // And the scroll goes on from there.
  { const n0 = await count(); let n1 = n0; for (let i = 0; i < 30 && n1 === n0; i++) { await p.evaluate(() => scrollBy(0, innerHeight * 2)); await p.waitForTimeout(250); n1 = await count(); }
    const a = await p.evaluate(() => { const s = [...document.querySelectorAll('.sqg .sqg-t')].map(x => x.getAttribute('data-s')); return { n: s.length, u: new Set(s).size }; });
    assert.ok(a.n > n0 || a.n >= all.length - 1, `after coming back the grid carries on (${n0} → ${a.n})`); assert.strictEqual(a.u, a.n, 'still no square twice'); }
  // A fresh visit starts at the top again, with the first page alone.
  await p.goto(base + '/look', { waitUntil: 'load' }); await p.waitForTimeout(300);
  assert.ok((await count()) <= 48 && (await p.evaluate(() => scrollY)) === 0, 'a fresh visit to Discover starts at the top');
  // The whole of a small house: the grid ends, and says where to go on.
  { let prev = -1, n2 = await count(); for (let i = 0; i < 80 && (n2 !== prev || i < 3); i++) { prev = n2; await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await p.waitForTimeout(350); n2 = await count(); }
    const end = await p.evaluate(() => { const a = document.querySelector('[data-sqg-on]'); const r = a.getBoundingClientRect(); return { n: document.querySelectorAll('.sqg .sqg-t').length, u: new Set([...document.querySelectorAll('.sqg .sqg-t')].map(x => x.getAttribute('data-s'))).size, shown: !a.hidden && r.height >= 44, text: a.textContent, href: a.getAttribute('href'), again: !document.querySelector('[data-sqg-again]').hidden, busy: document.querySelector('[data-sqg]').getAttribute('aria-busy'), next: document.querySelector('[data-sqg]').getAttribute('data-next'), y: scrollY, sh: document.documentElement.scrollHeight }; });
    assert.ok(end.n === end.u && end.n >= living && end.shown && end.text === 'Wander' && end.href === '/wander', `at the end of a small house: every square once, then the way on (${JSON.stringify(end)}; ${gridReq.slice(-3).join(' ')})`); }
  await ctx.close();

  // 4. On a desk: wider, and the rows the same.
  const desk = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  const d = await desk.newPage(); d.on('pageerror', e => errs.push(e.message));
  await d.goto(base + '/look', { waitUntil: 'load' });
  const dl = await d.evaluate(() => { const a = [...document.querySelectorAll('.sqg .sqg-t')]; const y = a[0].getBoundingClientRect().top; return { across: a.filter(x => x.getBoundingClientRect().top === y).length, rows: [...document.querySelectorAll('.rw')].map(x => x.id), sw: document.documentElement.scrollWidth, vw: innerWidth }; });
  assert.ok(dl.across > 3, `more across on a desk (${dl.across})`); assert.deepStrictEqual(dl.rows, ids, 'the rows are the same on a desk'); assert.ok(dl.sw <= dl.vw + 1, 'no sideways scroll on a desk');
  // A keyboard: a square takes the focus and Enter opens it; the way past the pictures is the grid's first stop.
  await d.focus('.sqg .sqg-t'); const f = await d.evaluate(() => { const a = document.activeElement; return { s: a.getAttribute('data-s'), ring: getComputedStyle(a).boxShadow !== 'none' }; });
  await d.keyboard.press('Enter'); await d.waitForURL(u => u.pathname === '/wander', { timeout: 5000 });
  assert.ok(f.s && new URL(d.url()).searchParams.get('at') === f.s, 'Enter on a square opens Wander at it');
  await desk.close();
  assert.deepStrictEqual(errs, [], 'no page errors');
  await browser.close(); srv.close();
  console.log(`ok: Discover carries an endless grid under its rows (${dl.across} across on a desk, 3 on a phone)`);
})().catch(e => { console.error(e); process.exitCode = 1; })
  .finally(() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* */ } setTimeout(() => process.exit(), 50); });
