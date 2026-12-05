// A name goes to a page, a page is a header and a grid, a double-tap is the Hat (#248; Will, 28 Nov: "a name goes to
// a person; a person is a header and a grid; a square opens that picture with the rest behind it; a double-tap is the
// heart"; and of zoom: "maybe we just make Study the place where you can zoom"). In a real browser at a phone's size,
// with touch: from Wander the plate's name opens the page (a maker's, a museum's, an artist's); the page opens on a
// short header and squares three across; more squares load as one scrolls; a square opens Wander at that picture in
// that one's Wander and the way back (Back, and Wander's ×) returns to the grid at that square; a double-tap gives
// the Hat and does not zoom; a pinch opens Study, where zoom lives; Find's rows open pages, with a small second
// control into Wander. SHOTS=<folder> keeps phone-size pictures of the pages.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { chromium, devices } = require('playwright');
const { createApp } = require('../src/app');
const SHOTS = process.env.SHOTS || '';
let dir;
(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-names-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'names', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  db.prepare("INSERT INTO makers (handle, name, email, kind, joined_at, door, place) VALUES ('mk','Mira Kell','mk@example.com','maker',datetime('now'),'house','Lisbon')").run();
  db.prepare("INSERT INTO makers (handle, name, email, kind, joined_at, door, place) VALUES ('the-old-hall','The Old Hall','hall@example.com','institution',datetime('now'),'house','Leiden')").run();
  db.prepare("INSERT INTO artists (slug, name, sort_name, born, died, movement) VALUES ('ada-verme','Ada Verme','Verme, Ada',1601,1668,'Baroque')").run();
  const mk = db.prepare("SELECT * FROM makers WHERE handle='mk'").get(), hall = db.prepare("SELECT * FROM makers WHERE handle='the-old-hall'").get(), ada = db.prepare("SELECT * FROM artists WHERE slug='ada-verme'").get();
  const mine = [], theirs = [], hers = [];
  const hang = async (m, i, artist) => {
    const f = path.join(dir, `${m.handle}${i}.jpg`);
    // Each its own picture (the house refuses the same photograph twice): an 8 by 8 board of its own, enlarged.
    let seed = (m.id * 1000 + i) * 2654435761 >>> 0; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296; const px = Buffer.alloc(8 * 8 * 3); for (let k = 0; k < px.length; k++) px[k] = Math.floor(rnd() * 256);
    await sharp(px, { raw: { width: 8, height: 8, channels: 3 } }).resize(i % 2 ? 1000 : 1600, i % 2 ? 1500 : 1000, { kernel: 'nearest', fit: 'fill' }).jpeg().toFile(f);
    const w = await app.locals.registerWork({ file: f, title: `${m.handle === 'mk' ? 'Frame' : 'Object'} ${i}`, place: 'Paris', originalName: `${m.handle}${i}.jpg`, makerId: m.id });
    db.prepare("UPDATE works SET status='held', stars=?, curated=?, artist_id=? WHERE slug=?").run(m.handle === 'mk' ? (i < 5 ? 5 : 4) : 0, m.handle === 'mk' && i < 5 ? 1 : 0, artist ? ada.id : null, w.slug);
    (artist ? hers : m.handle === 'mk' ? mine : theirs).push(w.slug);
  };
  for (let i = 0; i < 70; i++) await hang(mk, i, false);
  for (let i = 0; i < 40; i++) await hang(hall, i, i >= 32);
  // One of the maker's is kept back and one is for grown-ups: neither is a square.
  const kept = mine[20], grown = mine[21]; db.prepare('UPDATE works SET keep_back=1 WHERE slug=?').run(kept); db.prepare("UPDATE works SET zone='mature' WHERE slug=?").run(grown);
  if (app.locals.findIndexDirty) app.locals.findIndexDirty();

  // The squares' door, by itself: pages of thirty by keyset, every work once, best first, none kept back; a wrong
  // cursor or a name the house does not know is an empty answer or the page, never a bare status.
  { const seen = []; let next = '/grid/maker/mira-kell', n = 0;
    while (next && n++ < 10) { const j = await (await fetch(base + next, { headers: { accept: 'application/json' } })).json(); const got = [...j.html.matchAll(/data-pgrid-sq="([^"]+)"/g)].map(m => m[1]); assert.ok(got.length && got.length <= 30, `a page is at most thirty (${got.length})`); seen.push(...got); next = j.next; }
    assert.strictEqual(seen.length, 68, `every square once (${seen.length})`); assert.strictEqual(new Set(seen).size, 68, 'no square twice');
    assert.ok(!seen.includes(kept) && !seen.includes(grown), 'a picture kept back, or for grown-ups, is not a square');
    assert.deepStrictEqual(seen.slice(0, 5).sort(), mine.slice(0, 5).sort(), 'the best first');
    const odd = await fetch(`${base}/grid/maker/mira-kell?after=zzz`, { headers: { accept: 'application/json' } }); assert.ok(odd.status === 200 && (await odd.json()).html.includes('data-pgrid-sq'), 'a cursor that is not one is the first page');
    const none = await fetch(`${base}/grid/maker/nobody-here`, { headers: { accept: 'application/json' } }); assert.deepStrictEqual([none.status, await none.json()], [200, { html: '', next: null }], 'a name the house does not know has no squares');
    const typed = await fetch(`${base}/grid/artist/ada-verme`, { redirect: 'manual', headers: { accept: 'text/html' } }); assert.ok(typed.status === 302 && typed.headers.get('location') === '/art/ada-verme', 'the door, typed as an address, is the page'); }

  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const ctx = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: SHOTS ? 2 : devices['iPhone 13'].deviceScaleFactor, serviceWorkers: 'block' });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const vw = devices['iPhone 13'].viewport.width, vh = devices['iPhone 13'].viewport.height;
  const shot = async name => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, name + '.png') }); };
  const plate = () => p.evaluate(() => { const sc = document.querySelector('[data-st-scroll]'); const it = sc.querySelectorAll('.st-i')[Math.round(sc.scrollTop / sc.clientHeight)]; const a = it.querySelector('.st-by'); return { slug: it.getAttribute('data-slug'), name: a.textContent.trim(), href: a.getAttribute('href'), rail: it.querySelector('.st-rail').textContent, plate: it.querySelector('.st-plate').textContent, hat: it.querySelector('[data-st-hat]').getAttribute('aria-pressed'), hatWord: it.querySelector('[data-st-hat]').textContent.trim() }; });
  // What the page shows: the header's parts, and the squares' boxes.
  const page = () => p.evaluate(() => {
    const h = document.querySelector('.sqh'); if (!h) return null; const vis = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
    const sq = [...h.querySelectorAll('.sqg-t')]; const b = sq.slice(0, 4).map(a => { const r = a.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; });
    const im = h.querySelector('.sqh-p'); const go = h.querySelector('.sqh-go'); const fo = h.querySelector('.sqh-acts [data-follow]'); const box = el => { const r = el.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; };
    return { shown: vis(h), name: (h.querySelector('.sqh-n') || {}).textContent, h1s: [...document.querySelectorAll('h1')].filter(vis).map(x => x.textContent.trim()), line: (h.querySelector('.sqh-l') || {}).textContent || '', count: (h.querySelector('.sqh-c') || {}).textContent || '', img: im ? im.getAttribute('src') : '', imgOk: !!im && im.naturalWidth > 0, go: go ? go.getAttribute('href') : '', goWord: go ? go.textContent.trim() : '', goBox: go ? box(go) : null, follow: fo ? fo.textContent.trim() : '', followBox: fo && vis(fo) ? box(fo) : null,
      n: sq.length, b, top: Math.round(h.getBoundingClientRect().top + scrollY), gridTop: sq[0] ? Math.round(sq[0].getBoundingClientRect().top + scrollY) : -1, view: h.getAttribute('data-view'), rest: [...document.querySelectorAll('#main > section.mh, main.apl > header.apl-h')].some(vis), wide: document.documentElement.scrollWidth, tabs: [...h.querySelectorAll('[data-pgrid-tab]')].map(t => t.textContent.trim() + ':' + t.getAttribute('aria-pressed')).join(' ') };
  });
  const three = (g, who) => { assert.ok(g.n >= 3 && g.b[0].y === g.b[1].y && g.b[1].y === g.b[2].y && (!g.b[3] || g.b[3].y > g.b[0].y), `${who}: squares three across (${JSON.stringify(g.b)})`); assert.ok(g.b.every(x => Math.abs(x.w - x.h) <= 1 && Math.abs(x.w - (vw - 4) / 3) <= 2), `${who}: each a square, a third of the screen (${JSON.stringify(g.b)} of ${vw})`); assert.ok(g.wide <= vw, `${who}: the page is no wider than the screen (${g.wide})`); };
  const atSquare = slug => p.evaluate(s => { const a = document.querySelector(`[data-pgrid-sq="${s}"]`); if (!a) return null; const r = a.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight, n: document.querySelectorAll('.sqg-t').length }; }, slug);
  const first = () => p.evaluate(() => { const it = document.querySelector('.st-i'); const c = document.querySelector('.st-top .st-chip'); return { slug: it.getAttribute('data-slug'), chip: c ? c.textContent.trim() : '' }; });

  // 1. A living maker. From Wander, the name on the plate opens the maker's page.
  await p.goto(`${base}/wander?at=${mine[2]}`, { waitUntil: 'load' }); await p.waitForTimeout(900);
  let pl = await plate(); assert.deepStrictEqual([pl.name, pl.href], ['Mira Kell', '/m/mira-kell'], 'the plate names the maker and goes to the page, not to a Wander');
  await p.tap('.st-i .st-by'); await p.waitForURL(u => u.pathname === '/m/mira-kell', { timeout: 8000 }); await p.waitForTimeout(700);
  let g = await page(); assert.ok(g && g.shown, 'the maker\'s page opens on the short header');
  assert.deepStrictEqual([g.name, g.line, g.count, g.goWord, g.go, g.follow], ['Mira Kell', 'Photographer · Lisbon', '70 works', 'Wander', '/wander?maker=mira-kell', 'Follow'], `the header: the name, one line, the count, Follow, Wander (${JSON.stringify(g)})`);
  assert.ok(g.imgOk && g.goBox[1] >= 44 && g.followBox && g.followBox[1] >= 44, `a cover, and buttons a thumb can press (${JSON.stringify([g.img, g.goBox, g.followBox])})`);
  assert.deepStrictEqual(g.h1s, ['Mira Kell'], `the name is the page's one heading (${g.h1s.join(' | ')})`);
  // (4 Dec, #316) A living maker's page leads with one photograph whole; the tiles under it keep their proportions (test/makershow.js).
  const leadTop = await p.evaluate(() => { const l = document.querySelector('.sqh-lead'); return l ? Math.round(l.getBoundingClientRect().top + scrollY) : -1; });
  assert.ok(g.top < 120 && leadTop > 0 && leadTop < vh, `the header is short: the lead photograph begins on the first screen (${leadTop} of ${vh})`);
  assert.strictEqual(g.n, 29, `the first page is the lead and twenty-nine tiles (${g.n})`); assert.ok(g.wide <= vw, 'the page is no wider than the screen');
  assert.ok(g.view === 'works' && !g.rest && g.tabs === 'Works:true Catalogue:false', `the catalogue is behind the second tab (${g.tabs}; ${g.rest})`);
  await shot('maker');
  // More squares load as one scrolls, to the end and no further.
  const scrollEnd = async want => { const n0 = (await page()).n; await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await p.waitForFunction(n => document.querySelectorAll('.sqg-t').length > n, n0, { timeout: 8000 }).catch(() => {}); await p.waitForTimeout(500); }; // one scroll to the foot, one page
  await scrollEnd(); g = await page(); assert.ok(g.n === 59 || g.n === 67, `a scroll to the foot loads more, a page of thirty at a time (${g.n})`); // (the browser may keep the foot in view as the page grows, and so ask for the last page too)
  if (g.n < 67) await scrollEnd(); g = await page(); assert.strictEqual(g.n, 67, `and the rest (${g.n})`);
  await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await p.waitForTimeout(500); assert.strictEqual((await page()).n, 67, 'the end is the end');
  assert.ok(await p.evaluate(() => { const f = document.querySelector('[data-pgrid-foot]'); return !f || f.hidden; }), 'no More when there is no more');
  // A square opens Wander at that picture, in the maker's Wander; Back returns to the grid at that square.
  const sqSlug = await p.evaluate(() => document.querySelectorAll('.sqg-t')[64].getAttribute('data-pgrid-sq'));
  await p.evaluate(() => document.querySelectorAll('.sqg-t')[64].scrollIntoView({ block: 'center' })); await p.waitForTimeout(200);
  await p.tap(`[data-pgrid-sq="${sqSlug}"]`); await p.waitForURL(u => u.pathname === '/wander', { timeout: 8000 }); await p.waitForTimeout(900);
  let f0 = await first(); assert.deepStrictEqual([f0.slug, f0.chip], [sqSlug, 'Mira Kell'], 'the square opens Wander at that picture, in the maker\'s Wander');
  assert.ok(/[?&]maker=mira-kell/.test(await p.evaluate(() => location.search)), 'the address names the set');
  { const j = await (await fetch(`${base}/api/stroll?n=8&maker=mira-kell&seen=${sqSlug}`)).json(); assert.ok(j.items.length && j.items.every(w => mine.includes(w.slug)), 'the rest behind it is the maker\'s'); }
  await p.goBack({ waitUntil: 'load' }); await p.waitForFunction(s => { const a = document.querySelector(`[data-pgrid-sq="${s}"]`); if (!a) return false; const r = a.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }, sqSlug, { timeout: 8000 });
  let sq = await atSquare(sqSlug); assert.ok(sq && sq.top >= 0 && sq.bottom <= sq.vh && sq.n === 67, `Back returns to the grid at that square (${JSON.stringify(sq)})`);
  // Wander's own × is the same way back.
  await p.tap(`[data-pgrid-sq="${sqSlug}"]`); await p.waitForURL(u => u.pathname === '/wander', { timeout: 8000 }); await p.waitForTimeout(900);
  await p.evaluate(() => { const s = document.querySelector('[data-st-scroll]'); s.scrollBy({ top: s.clientHeight, behavior: 'instant' }); }); await p.waitForTimeout(900);
  await p.touchscreen.tap(Math.round(vw / 2), Math.round(vh / 3)); await p.waitForTimeout(700); // the chrome, if it had gone
  await p.evaluate(() => document.querySelector('[data-st-close]').click()); await p.waitForURL(u => u.pathname === '/m/mira-kell', { timeout: 8000 });
  await p.waitForFunction(s => { const a = document.querySelector(`[data-pgrid-sq="${s}"]`); if (!a) return false; const r = a.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }, sqSlug, { timeout: 8000 });
  // Catalogue holds the work in order (and, folded, what the page held); Works brings the squares back.
  await p.evaluate(() => scrollTo(0, 0)); await p.tap('[data-pgrid-tab="about"]'); await p.waitForTimeout(250); g = await page();
  assert.ok(g.view === 'about' && g.rest && g.tabs === 'Works:false Catalogue:true', `Catalogue shows the work in order (${JSON.stringify([g.view, g.rest, g.tabs])})`);
  assert.ok(await p.evaluate(() => { const el = document.querySelector('.mk-stats'), cat = document.querySelector('.mkc-cat'), more = document.querySelector('details.mkc-more'); return !!el && /works/.test(el.textContent) && !!more && more.contains(el) && !!cat && cat.getClientRects().length > 0 && document.querySelector('.sqg').getClientRects().length === 0; }), 'the catalogue shows, nothing of the page is removed (it is folded under More), and the squares step aside');
  assert.deepStrictEqual(g.h1s, ['Mira Kell'], 'the name is said once there too');
  await p.tap('[data-pgrid-tab="works"]'); await p.waitForTimeout(200); assert.strictEqual((await page()).view, 'works');

  // 2. A double-tap is the Hat; it does not zoom; nothing counts.
  await p.goto(`${base}/wander?maker=mira-kell&at=${mine[3]}`, { waitUntil: 'load' }); await p.waitForTimeout(900);
  const applause = () => Number(db.prepare('SELECT COUNT(*) n FROM applause').get().n);
  const imgBox = () => p.evaluate(() => { const im = document.querySelector('.st-i .st-im'); const r = im.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height), getComputedStyle(im).transform].join(' '); });
  // The picture is measured once it has settled: loaded, and its arrival over (on a slow machine 900 ms is not enough).
  const settled = async () => { await p.waitForFunction(() => { const im = document.querySelector('.st-i .st-im'); return im && (im.tagName !== 'IMG' || (im.complete && im.naturalWidth > 0)) && im.getAnimations().length === 0; }, null, { timeout: 15000 }); let a = await imgBox(); for (let i = 0; i < 20; i++) { await p.waitForTimeout(300); const b = await imgBox(); if (b === a) return b; a = b; } return a; };
  const box0 = await settled(), a0 = applause(); const tx = Math.round(vw * 0.4), ty = Math.round(vh * 0.42);
  const dtap = async () => { await p.touchscreen.tap(tx, ty); await p.waitForTimeout(90); await p.touchscreen.tap(tx, ty); await p.waitForTimeout(900); };
  await dtap(); pl = await plate();
  assert.strictEqual(pl.hat, 'true', 'a double-tap gives the Hat: the rail\'s Hat is pressed'); assert.strictEqual(applause(), a0 + 1, 'and it is the same act as the rail\'s: one hat kept');
  const fly = await p.evaluate(() => { const f = document.querySelector('.st-i .st-hat-fly'); const r = f.getBoundingClientRect(); return { go: f.classList.contains('go'), x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; });
  assert.ok(fly.go && Math.abs(fly.x - tx) < 30 && fly.y <= ty + 30 && fly.y > ty - 160, `its flourish rises from the place tapped (${JSON.stringify(fly)} for ${tx},${ty})`);
  assert.strictEqual(await settled(), box0, 'a double-tap does not zoom: the picture\'s box is what it was');
  assert.ok(pl.hatWord === 'Hat' && !/\d/.test(pl.rail.replace(/\$[\d.,]+/g, '')) && !/\d+\s*(hat|like|follow)/i.test(pl.plate), `the Hat reads Hat; no count on the rail or the plate (${pl.rail} | ${pl.plate})`);
  await shot('wander-double-tap');
  await dtap(); pl = await plate(); assert.ok(pl.hat === 'true' && applause() === a0 + 1, 'a second double-tap never takes the hat back');
  assert.strictEqual(await p.evaluate(() => location.pathname), '/wander', 'and the room is still Wander');
  // 3. A pinch opens Study at that picture (zoom lives there); the picture never zooms in place; Study's Back returns.
  const pinch = sel => p.evaluate(async sel => { const sc = document.querySelector(sel.on); const img = document.querySelector(sel.img);
    const T = (x, y, id) => new Touch({ identifier: id, target: img, clientX: x, clientY: y }); const fire = (type, ts, ct) => sc.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: ts, changedTouches: ct || ts, targetTouches: ts }));
    fire('touchstart', [T(150, 400, 3), T(250, 400, 4)]); for (let k = 1; k <= 3; k++) { fire('touchmove', [T(150 - k * 10, 400, 3), T(250 + k * 10, 400, 4)]); await new Promise(r => setTimeout(r, 16)); }
    const r = img.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height), getComputedStyle(img).transform].join(' '); }, sel);
  const [, mid] = await Promise.all([p.waitForURL(u => u.pathname === `/easel/${mine[3]}`, { timeout: 8000 }), pinch({ on: '[data-st-scroll]', img: '.st-i .st-im' }).catch(() => null)]);
  if (mid) assert.strictEqual(mid, box0, 'a pinch does not zoom the picture in place');
  await p.waitForLoadState('load'); await p.waitForTimeout(700);
  const ez = await p.evaluate(() => ({ im: !!document.querySelector('[data-ez-im]'), back: document.querySelector('.ez-back').getAttribute('href') }));
  assert.ok(ez.im && ez.back.startsWith('/wander?') && ez.back.includes(`at=${mine[3]}`), `a pinch opens Study at that picture, with the way back (${JSON.stringify(ez)})`);
  // Zoom lives in Study: a wheel there enlarges the picture's box.
  { const before = await p.evaluate(() => document.querySelector('[data-ez-im]').getBoundingClientRect().width);
    await p.evaluate(() => { const st = document.querySelector('[data-ez-stage]'); for (let i = 0; i < 4; i++) st.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -120, clientX: 195, clientY: 400 })); }); await p.waitForTimeout(500);
    const after = await p.evaluate(() => document.querySelector('[data-ez-im]').getBoundingClientRect().width); assert.ok(after > before * 1.2, `Study zooms (the picture's box ${Math.round(before)} → ${Math.round(after)})`); }
  await p.tap('.ez-back'); await p.waitForURL(u => u.pathname === '/wander', { timeout: 8000 }); await p.waitForTimeout(700);
  assert.strictEqual((await first()).slug, mine[3], 'Study\'s Back returns to the picture');
  // The rail's Study is the same door, for a keyboard.
  assert.strictEqual(await p.evaluate(() => document.querySelector('.st-i [data-st-easel]').getAttribute('href').split('?')[0]), `/easel/${mine[3]}`, 'Study on the rail goes to the same place');

  // 4. A museum. The plate of a work with no artist named names the museum, and the name opens the museum's page.
  await p.goto(`${base}/wander?at=${theirs[4]}`, { waitUntil: 'load' }); await p.waitForTimeout(900);
  pl = await plate(); assert.deepStrictEqual([pl.name, pl.href], ['The Old Hall', '/m/the-old-hall'], 'the plate names the museum and goes to its page');
  await p.tap('.st-i .st-by'); await p.waitForURL(u => u.pathname === '/m/the-old-hall', { timeout: 8000 }); await p.waitForTimeout(700);
  g = await page(); assert.ok(g && g.shown, 'the museum\'s page opens on the short header');
  assert.deepStrictEqual([g.name, g.line, g.count, g.goWord, g.go, g.follow], ['The Old Hall', 'Leiden', '40 works', 'Wander', '/wander?maker=the-old-hall', 'Follow'], `the museum's header (${JSON.stringify(g)})`);
  assert.strictEqual(g.n, 30); three(g, 'museum'); assert.deepStrictEqual(g.h1s, ['The Old Hall']); await shot('museum');
  await scrollEnd(); assert.strictEqual((await page()).n, 40, 'the museum\'s squares load on as one scrolls');
  const mSlug = await p.evaluate(() => document.querySelectorAll('.sqg-t')[35].getAttribute('data-pgrid-sq'));
  await p.evaluate(() => document.querySelectorAll('.sqg-t')[35].scrollIntoView({ block: 'center' })); await p.waitForTimeout(200);
  await p.tap(`[data-pgrid-sq="${mSlug}"]`); await p.waitForURL(u => u.pathname === '/wander', { timeout: 8000 }); await p.waitForTimeout(900);
  f0 = await first(); assert.deepStrictEqual([f0.slug, f0.chip], [mSlug, 'The Old Hall'], 'a museum\'s square opens Wander at that picture, in the museum');
  await p.goBack({ waitUntil: 'load' }); await p.waitForFunction(s => { const a = document.querySelector(`[data-pgrid-sq="${s}"]`); if (!a) return false; const r = a.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }, mSlug, { timeout: 8000 });

  // 5. An artist of the hall. The plate of a museum's work names the artist, and the name opens the artist's page.
  await p.goto(`${base}/wander?at=${hers[1]}`, { waitUntil: 'load' }); await p.waitForTimeout(900);
  pl = await plate(); assert.deepStrictEqual([pl.name, pl.href], ['Ada Verme', '/art/ada-verme'], 'the plate names the artist and goes to the artist\'s page');
  await p.tap('.st-i .st-by'); await p.waitForURL(u => u.pathname === '/art/ada-verme', { timeout: 8000 }); await p.waitForTimeout(700);
  g = await page(); assert.ok(g && g.shown, 'the artist\'s page opens on the short header');
  assert.deepStrictEqual([g.name, g.line, g.count, g.goWord, g.follow], ['Ada Verme', '1601–1668 · Baroque', '8 works', 'Wander', ''], `the artist's header; Follow only where it exists (${JSON.stringify(g)})`);
  assert.ok(/^\/wander(\/art\/ada-verme|\?in=artist:ada-verme)/.test(g.go), `Wander is one button (${g.go})`);
  assert.strictEqual(g.n, 8); three(g, 'artist'); assert.deepStrictEqual(g.h1s, ['Ada Verme']); assert.ok(!g.rest, 'the life and the work in order are behind About'); await shot('artist');
  const aSlug = await p.evaluate(() => document.querySelectorAll('.sqg-t')[5].getAttribute('data-pgrid-sq'));
  await p.tap(`[data-pgrid-sq="${aSlug}"]`); await p.waitForURL(u => u.pathname === '/wander', { timeout: 8000 }); await p.waitForTimeout(900);
  f0 = await first(); assert.deepStrictEqual([f0.slug, f0.chip], [aSlug, 'Ada Verme'], 'an artist\'s square opens Wander at that picture, in the artist\'s work');
  { const j = await (await fetch(`${base}/api/stroll?n=8&in=${encodeURIComponent('artist:ada-verme')}&seen=${aSlug}`)).json(); assert.ok(j.items.length && j.items.every(w => hers.includes(w.slug)), 'the rest behind it is the artist\'s'); }
  await p.goBack({ waitUntil: 'load' }); await p.waitForFunction(s => { const a = document.querySelector(`[data-pgrid-sq="${s}"]`); if (!a) return false; const r = a.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }, aSlug, { timeout: 8000 });
  // A link to a part of the page (#writings, a sort) opens on the page itself.
  await p.goto(`${base}/m/mira-kell?sort=newest`, { waitUntil: 'load' }); await p.waitForTimeout(400); assert.strictEqual((await page()).view, 'about', 'an address that asks for the page\'s own sort opens on the page');

  // 6. Find: a maker's, an artist's and a museum's row opens the page, and keeps a small second control into their Wander.
  await p.goto(base + '/wander', { waitUntil: 'load' }); await p.waitForTimeout(700);
  const find = async q => { await p.evaluate(q => window.WMFind.open({ mode: 'stroll', q }), q); await p.waitForFunction(() => document.querySelector('.fd-list .fd-wr'), null, { timeout: 8000 }); await p.waitForTimeout(300);
    return p.evaluate(() => [...document.querySelectorAll('.fd-list .fd-wr')].map(r => { const a = r.querySelector('a.fd-way'), w = r.querySelector('a.fd-wn'); const b = w.getBoundingClientRect(); return { name: a.querySelector('b').textContent, href: a.getAttribute('href'), wander: w.getAttribute('href'), label: w.getAttribute('aria-label'), box: [Math.round(b.width), Math.round(b.height)] }; })); };
  for (const [q, name, href, wander] of [['mira kell', 'Mira Kell', '/m/mira-kell', '/wander?maker=mira-kell'], ['ada verme', 'Ada Verme', '/art/ada-verme', '/wander/art/ada-verme'], ['old hall', 'The Old Hall', '/m/the-old-hall', '/wander?maker=the-old-hall']]) {
    const rows = await find(q); const r = rows.find(x => x.name === name);
    assert.ok(r && r.href === href && r.wander === wander && r.label === `Wander ${name}` && r.box[0] >= 44 && r.box[1] >= 44, `Find, in Wander: ${name}'s row opens the page; beside it, their Wander (${JSON.stringify(rows)})`);
    assert.ok(rows.every(x => !/^\/wander/.test(x.href)), 'no name in Find opens a Wander directly');
    await p.evaluate(() => window.WMFind.close()); }
  await find('mira kell'); await p.tap('.fd-list .fd-wr a.fd-way'); await p.waitForURL(u => u.pathname === '/m/mira-kell', { timeout: 8000 });
  { const html = await (await fetch(base + '/find')).text(); assert.ok(!/class="fd-chips">(?:(?!<\/div>).)*href="\/wander\?maker=/.test(html) && /href="\/m\/mira-kell">Mira Kell/.test(html), 'Find\'s opening page: a maker\'s name goes to the page'); }

  // 7. A desk keeps its page: no short header, the page's own heading.
  { const d = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' }); const dp = await d.newPage(); dp.on('pageerror', e => errs.push(e.message));
    for (const [u, name] of [['/m/mira-kell', 'Mira Kell'], ['/art/ada-verme', 'Ada Verme']]) { await dp.goto(base + u, { waitUntil: 'load' }); await dp.waitForTimeout(300);
      const s = await dp.evaluate(() => { const vis = el => !!el && el.getClientRects().length > 0; return { sqh: vis(document.querySelector('.sqh')), h1s: [...document.querySelectorAll('h1')].filter(vis).map(x => x.textContent.trim()), n: document.querySelectorAll('.sqg-t').length }; });
      assert.ok(!s.sqh && s.n <= 30, `${u} on a desk is the page as it was (${JSON.stringify(s)})`); assert.deepStrictEqual(s.h1s, [name], `${u} on a desk has its own heading`); }
    await d.close(); }
  // With no script the page is the header, the first squares and then everything it held.
  { const html = await (await fetch(base + '/m/mira-kell?ok=1')).text(); assert.ok(html.indexOf('class="sqh"') > 0 && html.indexOf('class="sqh"') < html.indexOf('class="mh mkc"') && /data-pgrid-tabs/.test(html) && /class="sqh-tabs" hidden/.test(html), 'with no script: the header and the squares, then the page'); }

  assert.deepStrictEqual(errs, [], 'no page errors');
  await browser.close(); srv.close();
  console.log('ok: a name goes to a page, a page is a header and a grid, a square opens Wander there and Back returns to it, a double-tap is the Hat, a pinch opens Study');
})().catch(e => { console.error(e); process.exitCode = 1; })
  .finally(() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* */ } setTimeout(() => process.exit(), 50); });
