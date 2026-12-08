// A photographer's first ten minutes (issues #12, #253): a stranger on an iPhone 13, from the first screen (`/`) by the
// bar's You to "Open your studio", her first photographs in, one on view, her page as a visitor sees it; then prices,
// a bank and the Instagram room. To her page the walk presses only what the pages show; where a page offers no way on,
// the walk says so (a soft fault) and goes by the address.
// CHROME=/path/to/chrome node scripts/first-ten.js   (PW=/path/to/playwright; SHOTS=/dir for the screenshots, default
// ../12-shots beside the repo). Exits non-zero on a hard fault: a 5xx, a script error, a page wider than the screen, a
// step that cannot be done, more than two presses to "Open your studio" or a press there not named for it, an upload
// that does not end in the three sentences (what happened, what a visitor sees, the next thing).
'use strict';
process.env.NODE_ENV = 'test';
const fs = require('fs'); const path = require('path'); const os = require('os');
const PW = process.env.PW || '/opt/npm-tools/node_modules/playwright';
const { chromium, devices } = require(PW);
const sharp = require('sharp');
const { createApp } = require('../src/app');

const SHOTS = process.env.SHOTS || path.join(__dirname, '..', '..', '12-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const steps = [], faults = [], notes = [];
let taps = 0, fields = 0;
const hard = (where, what) => faults.push({ hard: true, where, what });
const soft = (where, what) => faults.push({ hard: false, where, what });

async function pictures(dir) {
  const out = [];
  for (let i = 0; i < 5; i++) {
    const f = path.join(dir, `IMG_40${i}2.jpg`);
    const w = i === 2 ? 2400 : 3600, h = i === 2 ? 3600 : 2400; // one upright
    const svg = `<svg width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="hsl(${i * 70},45%,${30 + i * 8}%)"/>` +
      `<circle cx="${w * (0.2 + i * 0.15)}" cy="${h * 0.4}" r="${300 + i * 120}" fill="hsl(${i * 70 + 180},60%,70%)"/>` +
      `<rect x="${w * 0.1}" y="${h * (0.6 + i * 0.05)}" width="${w * 0.6}" height="${120 + i * 40}" fill="#111"/></svg>`;
    await sharp(Buffer.from(svg)).jpeg({ quality: 92 }).toFile(f);
    out.push(f);
  }
  return out;
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-first-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'first-ten', noTimers: true, vaultNow: true });
  const { db } = app.locals;
  const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  const files = await pictures(dir);
  // The house she arrives at is not empty: a living maker's photographs and a museum's old work are on view, so the
  // first screen is Wander on a picture, as on the live house (an invented museum: the house never speaks for a real one).
  {
    let k = 0;
    const put = async (title, makerId, cols = {}) => { const f = path.join(dir, `seed-${++k}.jpg`); const wd = k % 2 ? 1600 : 1000, ht = k % 2 ? 1000 : 1500; await sharp(Buffer.from(`<svg width="${wd}" height="${ht}"><rect width="${wd}" height="${ht}" fill="hsl(${k * 47 % 360},35%,${28 + k * 6}%)"/><circle cx="${wd * 0.6}" cy="${ht * 0.45}" r="${ht * 0.2}" fill="hsl(${(k * 47 + 180) % 360},50%,72%)"/></svg>`)).jpeg({ quality: 88 }).toFile(f); const w = await app.locals.registerWork({ file: f, title, makerId, originalName: path.basename(f) }); db.prepare("UPDATE works SET status='held', stars=5, curated=1 WHERE slug=?").run(w.slug); for (const [c, v] of Object.entries(cols)) db.prepare(`UPDATE works SET ${c}=? WHERE slug=?`).run(v, w.slug); };
    db.prepare("INSERT INTO makers (handle, name, email, kind, joined_at, door) VALUES ('mira-kell','Mira Kell','mira@example.com','maker',datetime('now'),'house')").run();
    db.prepare("INSERT INTO makers (handle, name, kind, place, joined_at, door) VALUES ('harbour-museum', 'The Harbour Museum', 'institution', 'Rotterdam', datetime('now'), 'house')").run();
    const mira = db.prepare("SELECT id FROM makers WHERE handle='mira-kell'").get().id, mus = db.prepare("SELECT id FROM makers WHERE handle='harbour-museum'").get().id;
    await put('The Tram at Dusk', mira); await put('A Stair in Alfama', mira); await put('Washing Lines', mira);
    await put('The Harbour, an etching', mus, { open: 'pd', taken_at: '1874-01-01' }); await put('A View of the Quay', mus, { open: 'pd', taken_at: '1891-01-01' });
  }

  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const ctx = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  // Chromium's iPhone emulation leaves (pointer:coarse) false; a real phone has it, and the house's phone layout keys on it.
  let cdp = null; const coarse = async () => { try { cdp = cdp || await ctx.newCDPSession(p); await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); } catch (e) { notes.push('coarse pointer not emulated'); } };
  await coarse(); // re-sent before each page: a file chooser resets it
  let errs = [], bad = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('response', r => { if (r.status() >= 400 && !/favicon|fonts\.g/.test(r.url())) bad.push(r.status() + ' ' + r.url().replace(base, '')); });
  await p.route(/fonts\.googleapis|fonts\.gstatic/, r => r.abort());

  const tap = async (sel, opt) => { await p.locator(sel).first().click(opt); taps++; };
  const fill = async (sel, v) => { await p.locator(sel).first().fill(v); fields++; };
  const look = async (name, extra = {}) => {
    await p.waitForTimeout(400);
    const m = await p.evaluate(() => {
      const unl = [].filter.call(document.querySelectorAll('a[href], button'), e => {
        const r = e.getBoundingClientRect(); if (!r.width || !r.height || getComputedStyle(e).visibility === 'hidden') return false;
        const t = (e.textContent || '').trim() || e.getAttribute('aria-label') || e.getAttribute('title') || (e.querySelector('img[alt]:not([alt=""])') ? 'img' : '');
        return !t;
      }).map(e => e.outerHTML.slice(0, 90));
      const wide = [].filter.call(document.querySelectorAll('body *'), e => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 && r.width > 0 && getComputedStyle(e).position !== 'fixed'; }).slice(0, 3).map(e => e.tagName.toLowerCase() + '.' + String(e.className).split(' ')[0]);
      const kh = document.querySelector('.kh'); const khr = kh && kh.getBoundingClientRect();
      const khOn = !!(kh && khr.height && khr.bottom > 0 && getComputedStyle(kh).visibility !== 'hidden' && getComputedStyle(kh).display !== 'none' && !kh.classList.contains('kh-m'));
      const sk = document.querySelector('a.skip'); const skOn = !!(sk && sk.getBoundingClientRect().top >= 0 && sk.getBoundingClientRect().top < innerHeight && getComputedStyle(sk).clip === 'auto' && sk.getBoundingClientRect().width > 2);
      return { sw: document.documentElement.scrollWidth, iw: innerWidth, title: document.title, path: location.pathname + location.search, unl, wide, khOn, khCls: kh ? kh.className : '', skOn, coarse: matchMedia('(pointer:coarse)').matches };
    });
    const shot = path.join(SHOTS, String(steps.length + 1).padStart(2, '0') + '-' + name.replace(/[^a-z0-9]+/gi, '-').toLowerCase() + '.png');
    await p.screenshot({ path: shot, fullPage: !!extra.full });
    const s = { name, path: m.path, title: m.title, errs: errs.slice(), bad: bad.slice(), taps, fields };
    steps.push(s);
    if (errs.length) hard(name, 'script error: ' + errs.join(' | '));
    for (const b of bad) (/^5/.test(b) ? hard : soft)(name, 'failed request ' + b);
    if (m.sw > m.iw) hard(name, `page wider than the screen: ${m.sw} > ${m.iw} (${m.wide.join(', ')})`);
    if (m.unl.length) soft(name, `unlabelled control: ${m.unl.slice(0, 2).join(' / ')}`);
    if (!m.coarse) notes.push(`${name}: pointer not coarse (emulation)`);
    if (m.khOn) notes.push(`${name}: the house bar is showing (${m.khCls}; coarse ${m.coarse})`);
    if (m.skOn) notes.push(`${name}: 'Skip to the content' is showing`);
    errs = []; bad = [];
    return m;
  };
  const go = async (url, name) => { await coarse(); const r = await p.goto(base + url, { waitUntil: 'load' }); if (r.status() >= 500) hard(name, `${url} answered ${r.status()}`); else if (r.status() >= 400) hard(name, `${url} answered ${r.status()}`); return r; };
  const step = async (name, fn) => { try { await fn(); } catch (e) { hard(name, 'could not be completed: ' + String(e.message).split('\n')[0]); try { await look(name + ' (failed)'); } catch (e2) {} } };

  // 1. The first screen, and the two presses to the door (#253). The bar on a phone is Wander · Discover · Find · You;
  // in Wander it keeps away on arrival and when the room is still, and a touch on the picture brings it back.
  let presses = 0, touches = 0;
  const onScreen = sel => p.evaluate(s => { const e = [].find.call(document.querySelectorAll(s), x => { const r = x.getBoundingClientRect(); return r.width && r.height; }); if (!e) return null; const r = e.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height / 2; const top = document.elementFromPoint(cx, cy); const cs = getComputedStyle(e); return { whole: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth, hit: !!top && (top === e || e.contains(top)), shown: cs.visibility !== 'hidden' && Number(cs.opacity) > 0.5, text: (e.innerText || '').replace(/\s+/g, ' ').trim(), head: ((e.querySelector('b') || e).innerText || '').replace(/\s+/g, ' ').trim() }; }, sel);
  await step('first screen', async () => {
    await go('/', 'first screen'); await p.waitForTimeout(900);
    const m = await look('first screen');
    const bar = await p.evaluate(() => [].filter.call(document.querySelectorAll('nav.tb > a, nav.tb > button'), e => !e.hidden).map(e => e.innerText.trim()));
    notes.push(`the first screen is ${m.path}; the bar reads ${bar.join(' · ')}`);
    if (bar.join(' ') !== 'Wander Discover You') hard('first screen', `the bar is not Wander · Discover · You (${bar.join(' · ') || 'no bar'})`); // (8 Dec) Find is Discover's and the top bar's; Albums shows on a device that has one
    let you = await onScreen('nav.tb [data-tb-you]');
    if (!you || !you.hit || !you.shown) { // the bar is away: one touch on the picture asks for it
      const v = p.viewportSize(); await p.touchscreen.tap(v.width / 2, v.height * 0.42); touches++; await p.waitForTimeout(700);
      you = await onScreen('nav.tb [data-tb-you]');
      if (!you || !you.hit || !you.shown) throw new Error('a touch on the picture did not bring the bar back');
      notes.push('the bar was away on arrival; one touch on the picture brought it back'); await look('first screen, the bar');
    }
  });
  await step('you', async () => {
    await Promise.all([p.waitForURL(/\/yours/), p.locator('nav.tb [data-tb-you]').tap()]); presses++; taps++;
    await look('you, a stranger');
    const door = await onScreen('main a[href="/join"]');
    if (!door) throw new Error('nothing on You leads to /join');
    if (!door.whole) { presses++; soft('you, a stranger', 'the way to the studio has to be scrolled to'); }
    if (!/^open your studio\b/i.test(door.head)) hard('you, a stranger', `the press that opens a studio is named “${door.head}”, not for what it does`);
    notes.push(`You: the press to /join reads “${door.text}”`);
  });
  await step('join', async () => {
    const door = p.locator('main a[href="/join"]').first();
    await door.scrollIntoViewIfNeeded(); await Promise.all([p.waitForURL(/\/join/), door.tap()]); presses++; taps++;
    const m = await look('join');
    const h1 = await p.evaluate(() => (document.querySelector('main h1') || {}).innerText || '');
    if (!/open your studio/i.test(h1)) soft('join', `the page a press named "Open your studio" lands on is headed “${h1}”`);
    if (presses > 2) hard('join', `"Open your studio" is ${presses} presses from the first screen, not two`);
    notes.push(`"Open your studio" reached in ${presses} presses${touches ? ` (and ${touches} touch to bring the bar back)` : ''}`);
    const form = await p.evaluate(() => { const f = document.querySelector('form[action="/record"]'); const b = f && f.querySelector('button'); const r = b && b.getBoundingClientRect(); return f ? { button: b ? b.innerText.trim() : '', whole: !!r && r.bottom <= innerHeight, inputs: [].filter.call(f.querySelectorAll('input:not([type=hidden]),select,textarea'), e => e.getBoundingClientRect().height > 0).length } : null; });
    if (!form) throw new Error('no form to /record on /join');
    notes.push(`join: ${form.inputs} things to give; the button reads “${form.button}”${form.whole ? '' : ' and sits below the first screen'}`);
    // typed as a person types, a key at a time (#24: the door turns away a form posted faster than a person can fill it)
    await p.locator('form[action="/record"] [name="name"]').first().pressSequentially('Ada Lumen', { delay: 70 }); fields++;
    await p.locator('form[action="/record"] [name="email"]').first().pressSequentially('ada@example.com', { delay: 70 }); fields++;
    await tap('form[action="/record"] [name="adult"]');
    await look('join, filled');
    await Promise.all([p.waitForNavigation(), tap('form[action="/record"] button')]);
    const m2 = await look('after join');
    if (!/\/account/.test(m2.path)) throw new Error('landed on ' + m2.path + ', not signed in');
    // #21: the door is whole on the first screen, the welcome said once and never over the door
    const v = await p.evaluate(() => {
      const r = e => { if (!e) return null; const b = e.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, h: b.height }; };
      const hi = document.querySelector('.wm-hi'); const on = hi && getComputedStyle(hi).opacity !== '0';
      return { door: r(document.querySelector('.vt-door')), hi: on ? r(hi) : null, banners: document.querySelectorAll('[data-welcome]').length, vh: innerHeight };
    });
    if (!v.door) hard('after join', 'no vault door');
    else if (v.door.top < 0 || v.door.bottom > v.vh) hard('after join', `the vault door is not whole on the first screen (${Math.round(v.door.top)}–${Math.round(v.door.bottom)} of ${v.vh})`);
    if (v.hi && v.door && v.hi.top < v.door.bottom && v.hi.bottom > v.door.top && v.hi.left < v.door.right && v.hi.right > v.door.left) hard('after join', 'the welcome toast lies over the vault door');
    if (v.hi && v.banners) hard('after join', 'the welcome is said twice (banner and toast)');
  });
  const maker = db.prepare("SELECT * FROM makers WHERE email='ada@example.com'").get();
  if (!maker) { hard('join', 'no maker made'); return finish(); }

  // 2. The vault: her first photographs in, and what she is told (#253: what happened, what a visitor sees, the next thing)
  let nextHref = null;
  await step('upload', async () => {
    if (!/\/account\/upload/.test(p.url())) { soft('after join', 'joining does not land on the vault; the walk went there by its address'); await go('/account/upload', 'upload'); }
    await p.setInputFiles('#aFiles', files); taps++;
    await look('vault, chosen');
    const sd = await p.evaluate(() => { const b = document.querySelector('#aGo').getBoundingClientRect(); return { top: b.top, bottom: b.bottom, vh: innerHeight, word: document.querySelector('#aGo').innerText.trim() }; });
    if (sd.top < 0 || sd.bottom > sd.vh) hard('vault, chosen', `Send is off the screen once files are chosen (${Math.round(sd.top)}–${Math.round(sd.bottom)} of ${sd.vh})`);
    notes.push(`vault: the button reads “${sd.word}” once files are chosen`);
    const go1 = p.locator('#aGo'); if (await go1.isDisabled()) throw new Error('Send stayed disabled after choosing files');
    await go1.click(); taps++;
    const t0 = Date.now(); let said = new Set(), silent = 0;
    while (Date.now() - t0 < 120000) {
      const w = await p.evaluate(() => { const on = e => { const r = e && e.getBoundingClientRect(); return !!r && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight; }; const s = document.querySelector('#aStatus'), g = document.querySelector('#aGo'); /* the word she can see: the status line, or the button that stays at the foot of the screen */ return { t: on(s) ? s.innerText.trim() : on(g) ? g.innerText.trim() : '', on: on(s) || on(g), done: !document.querySelector('#aDone').hidden }; });
      if (w.done) break; if (w.t) said.add(w.t.replace(/\d+/g, 'n')); if (!w.t || !w.on) silent++;
      await p.waitForTimeout(500);
    }
    await p.waitForTimeout(1500);
    const held = db.prepare('SELECT COUNT(*) n FROM works WHERE maker_id=?').get(maker.id).n;
    notes.push(`vault: ${held} of ${files.length} held in ${Math.round((Date.now() - t0) / 1000)} s; while she waited the page said: ${[...said].join(' / ') || 'nothing'}`);
    if (!said.size) soft('vault, sending', 'a wait with no word: nothing is said while the files are sent and read');
    else if (silent > 1) soft('vault, sending', 'the word on the wait is not on the screen she is looking at');
    if (held < files.length) throw new Error(`only ${held} of ${files.length} held after two minutes`);
    const told = await p.evaluate(() => { const d = document.querySelector('#aDone'); if (!d || d.hidden) return null; const r = d.getBoundingClientRect(); const lines = [].map.call(d.querySelectorAll('[data-told]'), e => ({ k: e.getAttribute('data-told'), t: e.innerText.replace(/\s+/g, ' ').trim() })); const main = d.querySelectorAll('a.buy-btn'); const b = main[0] && main[0].getBoundingClientRect(); return { text: d.innerText.replace(/\s+/g, ' ').trim(), lines, mains: main.length, next: main[0] ? { href: main[0].getAttribute('href'), word: main[0].innerText.trim(), whole: b.top >= 0 && b.bottom <= innerHeight } : null, top: r.top, vh: innerHeight }; });
    await look('vault, held');
    await p.screenshot({ path: path.join(SHOTS, String(steps.length).padStart(2, '0') + '-vault-held-whole.png'), fullPage: true });
    if (!told) throw new Error('nothing is said when the upload ends');
    notes.push(`after the upload she is told: ${told.text}`);
    const want = { happened: 'what happened to her pictures', visitor: 'what a visitor can see now', next: 'the one next thing to do' };
    for (const k of Object.keys(want)) { const l = told.lines.filter(x => x.k === k); if (l.length !== 1) hard('vault, held', `after the first upload she is not told ${want[k]} in a sentence of its own`); else if ((l[0].t.match(/[.?!](\s|$)/g) || []).length !== 1) hard('vault, held', `${want[k]} is not one sentence: “${l[0].t}”`); }
    if (told.mains !== 1) hard('vault, held', `${told.mains} main buttons after the upload, not the one next thing`);
    if (told.next && !told.next.whole) soft('vault, held', 'the next thing sits off the screen when the upload ends');
    if (told.next && /\/account\/?$/.test(told.next.href)) soft('vault, held', `the one button (“${told.next.word}”) leads to the whole desk, where the next thing has to be found again`);
    nextHref = told.next && told.next.href;
  });
  const works = db.prepare('SELECT slug, status FROM works WHERE maker_id=? ORDER BY id').all(maker.id);

  // 3. One on view, by the next thing the vault names
  await step('on view', async () => {
    const nx = p.locator('#aDone a.buy-btn').first();
    if (await nx.count() && await nx.isVisible()) { await Promise.all([p.waitForNavigation(), nx.tap()]); taps++; }
    if (!/\/account\/cull/.test(p.url())) {
      const m = await look('after the next thing');
      const way = await onScreen('main a[href^="/account/cull"]');
      soft('after the next thing', `the next thing led to ${m.path}; ${way ? `the way to putting a picture on view there reads “${way.text}”${way.whole ? '' : ' and has to be scrolled to'}` : 'nothing on it leads to putting a picture on view'}; the walk went to the cull by its address`);
      await go('/account/cull', 'cull');
    }
    await p.waitForSelector('[data-cll-acts]:not([hidden])', { timeout: 8000 }); await p.waitForTimeout(600);
    await look('cull');
    const right = p.locator('[data-cll-do="show"]');
    if (!(await right.count())) throw new Error('no On view button in the cull');
    await right.first().tap(); taps++;
    await p.waitForTimeout(500);
    if (await p.locator('[data-cll-attest]').isVisible()) { await look('cull, the word'); await tap('[data-cll-attest-cb]'); await tap('[data-cll-attest-go]'); }
    await p.waitForTimeout(700);
    const after = await p.evaluate(() => { const s = document.querySelector('[data-cll-say]'); const r = e => { const b = e.getBoundingClientRect(); return { top: b.top, bottom: b.bottom }; }; const img = document.querySelector('.cll-card.cll-in img, .cll-card img'); const plate = document.querySelector('[data-cll-plate]'); const acts = document.querySelector('[data-cll-acts]'); const n = {}; document.querySelectorAll('.cll-decks a').forEach(a => { n[a.childNodes[0].textContent.trim()] = Number((a.querySelector('small') || {}).textContent); }); return { say: s && !s.hidden ? s.innerText.trim() : '', sayLinks: s && !s.hidden ? [].map.call(s.querySelectorAll('a'), a => a.getAttribute('href')) : [], img: img ? r(img) : null, plate: plate ? r(plate) : null, acts: acts ? r(acts) : null, n }; });
    await look('cull, one on view');
    const n = db.prepare("SELECT COUNT(*) n FROM works WHERE maker_id=? AND status='held'").get(maker.id).n;
    if (n < 1) throw new Error('the press put nothing on view');
    notes.push(`cull: after the first one went on view the room said “${after.say || 'nothing'}”; the counts read ${JSON.stringify(after.n)}`);
    if (!after.say) soft('cull, one on view', 'nothing says the picture went on view: the next picture simply arrives');
    if (after.n['On view'] !== n) soft('cull, one on view', `the counts at the top are stale: “On view ${after.n['On view']}” with ${n} on view`);
      });

  // 4. Her page, as she reaches it and as a visitor sees it
  await step('her page', async () => {
    const mine = '/m/' + maker.handle;
    const way = await onScreen(`a[href="${mine}"]`);
    if (way && way.hit) { await Promise.all([p.waitForURL(u => u.pathname === mine), p.locator(`a[href="${mine}"]:visible`).first().tap()]); taps++; notes.push(`her page reached from the cull by “${way.text}”`); }
    else { soft('cull, one on view', 'a dead end: with a picture on view, nothing in the room leads to her page; the walk went there by its address'); await go(mine, 'her page'); }
    await look('her page, as she sees it', { full: true });
    const v = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2 }); const q = await v.newPage();
    try {
      await q.route(/fonts\.googleapis|fonts\.gstatic/, r => r.abort());
      const r = await q.goto(base + mine, { waitUntil: 'load' }); await q.waitForTimeout(600);
      await q.screenshot({ path: path.join(SHOTS, String(steps.length + 1).padStart(2, '0') + '-her-page-as-a-visitor.png'), fullPage: true });
      const on = db.prepare("SELECT slug FROM works WHERE maker_id=? AND status='held'").all(maker.id).map(x => x.slug), off = db.prepare("SELECT slug FROM works WHERE maker_id=? AND status<>'held'").all(maker.id).map(x => x.slug);
      const s = await q.evaluate(() => ({ html: document.documentElement.innerHTML, text: document.body.innerText, sw: document.documentElement.scrollWidth, iw: innerWidth }));
      steps.push({ name: 'her page, a visitor', path: mine, title: '', errs: [], bad: [], taps, fields });
      if (r.status() >= 400) hard('her page, a visitor', `${mine} answered ${r.status()} to a visitor`);
      if (!s.text.includes('Ada Lumen')) hard('her page, a visitor', 'her name is not on her page');
      for (const x of on) if (!s.html.includes(x)) hard('her page, a visitor', `the picture on view (${x}) is not on her page`);
      for (const x of off) if (s.html.includes(x)) hard('her page, a visitor', `a picture not on view (${x}) is on her page`);
      if (s.sw > s.iw) hard('her page, a visitor', `page wider than the screen: ${s.sw} > ${s.iw}`);
    } finally { await v.close(); }
  });

  // The rest of the ten minutes, opened by address as before (#12, #223): the desk, the Library, her words, prices, a bank.
  await step('desk', async () => {
    await go('/account', 'desk'); await look('desk', { full: true });
    // #20 (Will, 12 Nov): one checklist; the by-invitation 'way in' is gone from the desk of the open door
    const d = await p.evaluate(() => ({ way: !!document.querySelector('.hd-way'), words: /The way in|Ask the house to look|hanging there is by invitation/.test(document.body.innerText), lists: document.querySelectorAll('.fs, .hd-way').length, h: document.documentElement.scrollHeight }));
    if (d.way || d.words) hard('desk', 'the way in (by invitation) is still on the desk');
    if (d.lists > 1) hard('desk', `${d.lists} checklists on the desk`);
    notes.push(`desk ${d.h} px tall`);
  });
  await step('library', async () => { await go('/account/table', 'library'); await look('library'); });
  await step('cull, an upright', async () => {
    const up = db.prepare("SELECT slug FROM works WHERE maker_id=? AND height>width AND status='hidden' LIMIT 1").get(maker.id); if (!up) return;
    await go('/account/cull?deck=private&at=' + up.slug, 'cull, an upright'); await p.waitForSelector('.cll-card.cll-in', { timeout: 8000 }); await p.waitForTimeout(500);
    const g = await p.evaluate(() => { const r = e => { const b = e.getBoundingClientRect(); return { top: b.top, bottom: b.bottom }; }; return { img: r(document.querySelector('.cll-card img')), plate: r(document.querySelector('[data-cll-plate]')), title: (document.querySelector('[data-cll-plate] b') || {}).innerText || '' }; });
    await look('cull, an upright');
    if (g.img.bottom > g.plate.top + 2) soft('cull, an upright', `an upright picture lies over its own title (the picture ends at ${Math.round(g.img.bottom)}, the title “${g.title}” starts at ${Math.round(g.plate.top)})`);
  });

  await step('profile', async () => {
    await go('/account/profile', 'profile'); await look('profile');
    await fill('textarea[name="bio"]', 'I make photographs of cities at the edges of the day.');
    await p.setInputFiles('input[name="portrait"]', files[2]); taps++;
    await Promise.all([p.waitForNavigation(), p.locator('form:has(textarea[name="bio"]) button.btn').first().click()]); taps++;
    await look('profile, saved');
    if (!db.prepare('SELECT portrait FROM makers WHERE id=?').get(maker.id).portrait) soft('profile', 'the portrait did not save');
  });
  await step('public page', async () => { await go('/m/' + maker.handle, 'public page'); await look('maker page', { full: true }); });
  await step('link in bio', async () => { await go('/@' + maker.handle, 'link in bio'); await look('link in bio'); });

  // 5. Prices and getting paid
  await step('prices', async () => { await go('/account/prices', 'prices'); await look('prices', { full: true }); });
  await step('payouts', async () => {
    await go('/account/payouts', 'payouts'); await look('payouts');
    const bank = p.locator('form[action="/account/payouts/connect"] button, form[action="/account/payouts/connect"] [type=submit]');
    if (!(await bank.count())) soft('payouts', 'no bank button (form to /account/payouts/connect)');
  });

  // 6. A work's public page
  const pub = db.prepare("SELECT slug FROM works WHERE maker_id=? AND status='held' LIMIT 1").get(maker.id);
  await step('work page', async () => {
    if (!pub) throw new Error('no work on view to open');
    await go('/w/' + pub.slug, 'work page'); await look('work page');
    const col = await p.evaluate(() => { const b = document.querySelector('.ap-col, [data-collect-now]'); if (!b) return null; const r = b.getBoundingClientRect(); const tb = document.querySelector('.tb'); const t = tb && getComputedStyle(tb).display !== 'none' ? tb.getBoundingClientRect().top : innerHeight; return { top: r.top, bottom: r.bottom, vh: innerHeight, tb: t }; });
    if (!col) notes.push('work page: no Collect in the act row (Collect is retired, #208; a test house has no Stripe, so no print is offered)');
    else if (col.bottom > col.vh) hard('work page', `Collect sits below the first screen (bottom ${Math.round(col.bottom)} of ${col.vh})`);
    else if (col.bottom > col.tb) hard('work page', `Collect sits under the tab bar (bottom ${Math.round(col.bottom)}, the bar from ${Math.round(col.tb)})`);
    else notes.push(`work page: Collect ends at ${Math.round(col.bottom)}, the tab bar starts at ${Math.round(col.tb)}`);
    const send = p.locator('[data-wm-send]').first();
    if (!(await send.count())) throw new Error('no Send button');
    await send.click(); taps++; await p.waitForTimeout(900);
    await look('send sheet');
    const ig = await p.evaluate(() => [].map.call(document.querySelectorAll('.snd-ig button, .snd-ig a'), b => b.textContent.trim()));
    for (const w of ['Post', 'Story', 'Placard']) if (!ig.some(x => x.includes(w))) soft('send sheet', `no ${w} button in the sheet (saw: ${ig.join(', ') || 'none'})`);
  });

  // 7. Instagram and an album
  await step('billboard', async () => { await go('/account/billboard', 'billboard'); await look('billboard'); });
  await step('album', async () => { await go('/account/deliveries/new', 'album'); await look('album form', { full: true }); });

  finish();
  async function finish() {
    await browser.close(); srv.close();
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {}
    console.log(`taps ${taps}, fields ${fields}; ${notes.join('; ')}`);
    for (const s of steps) console.log(`  ${s.name.padEnd(18)} ${s.path}  (taps ${s.taps}, fields ${s.fields})`);
    console.log(`first ten minutes: ${steps.length} steps, ${faults.length} faults`);
    for (const f of faults) console.log(`  ${f.hard ? 'HARD' : 'soft'} ${f.where}: ${f.what}`);
    process.exit(faults.some(f => f.hard) ? 1 : 0);
  }
})().catch(e => { console.error(e); process.exit(1); });
