// Folders on a phone (#250). In a real browser at a phone's size, with touch, signed in: one press on Save saves and
// shows a confirmation; pressing the confirmation opens the folders; a new folder by its name; a held press on Save
// opens them too (and the press that ends the hold saves nothing more); You shows the folder as a cover with its name
// and count; it opens as a grid; a square opens Wander in the folder; remove, rename, delete; the works stay saved.
// SHOTS=<dir> keeps three pictures of it.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { chromium, devices } = require('playwright');
const { createApp } = require('../src/app');
let dir;
(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-folderswander-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'folderswander', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  db.prepare("INSERT INTO makers (handle, name, email, kind, joined_at, door) VALUES ('mk','Mira Kell','mk@example.com','maker',datetime('now'),'house')").run();
  const mk = db.prepare("SELECT * FROM makers WHERE handle='mk'").get();
  for (let i = 0; i < 6; i++) {
    const f = path.join(dir, `i${i}.jpg`);
    await sharp({ create: { width: i % 2 ? 1000 : 1600, height: i % 2 ? 1500 : 1000, channels: 3, background: { r: 40 + i * 30, g: 110, b: 190 - i * 25 } } }).jpeg().toFile(f);
    const w = await app.locals.registerWork({ file: f, title: `Frame ${i}`, place: 'Paris', originalName: `i${i}.jpg`, makerId: mk.id });
    db.prepare("UPDATE works SET status='held', stars=5, curated=1 WHERE slug=?").run(w.slug);
  }
  // Cole signs in (the code by the house's own door), and the browser carries his cookies.
  const jar = {};
  const go = (p, o = {}) => fetch(base + p, { redirect: 'manual', ...o, headers: { origin: base, cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(o.headers || {}) } }).then(r => { for (const c of r.headers.getSetCookie ? r.headers.getSetCookie() : []) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); } return r; });
  const form = (p, body) => go(p, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
  app.locals.lastCode = null; await form('/signin/code', { email: 'cole@example.com' }); await form('/signin/verify', { email: 'cole@example.com', code: app.locals.lastCode.code });
  const cb = db.prepare("SELECT * FROM buyers WHERE email='cole@example.com'").get();
  const saved = () => db.prepare("SELECT COUNT(*) n FROM hang_works hw JOIN hangs h ON h.id=hw.hang_id WHERE h.buyer_id=? AND h.title='From my wandering'").get(cb.id).n;
  const folders = () => db.prepare('SELECT f.id, f.name, (SELECT COUNT(*) FROM save_folder_works x WHERE x.folder_id=f.id) n FROM save_folders f WHERE f.buyer_id=? ORDER BY f.id').all(cb.id);

  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const ctx = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2, serviceWorkers: 'block' });
  await ctx.addCookies(Object.entries(jar).map(([name, value]) => ({ name, value, url: base })));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const shot = async name => { if (process.env.SHOTS) { fs.mkdirSync(process.env.SHOTS, { recursive: true }); await p.screenshot({ path: path.join(process.env.SHOTS, name) }); } };
  const box = sel => p.evaluate(s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; }, sel);
  const cur = () => p.evaluate(() => { const s = document.querySelector('[data-st-scroll]'), its = [...document.querySelectorAll('.st-i')]; const i = Math.round(s.scrollTop / s.clientHeight); return its[i] ? its[i].getAttribute('data-slug') : null; });
  // axe-core, as test/a11y.js runs it: nothing serious or critical in what this room adds.
  const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
  const axe = async (what, within) => { await p.addScriptTag({ content: AXE }); const r = await p.evaluate(([tags, sel]) => window.axe.run(sel ? document.querySelector(sel) : document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations'] }), [['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'], within || null]); const bad = r.violations.filter(v => ['serious', 'critical'].includes(v.impact)).map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).slice(0, 3).join(', ')}`); assert.deepStrictEqual(bad, [], `${what}: axe finds ${bad.join(' | ')}`); };
  const SAVE = slug => `.st-i[data-slug="${slug}"] [data-st-hang]`;

  await p.goto(base + '/wander', { waitUntil: 'load' }); await p.waitForTimeout(900);
  const first = await cur(); assert.ok(first, 'a work on the screen');
  // One press saves, as it did, and says so; the confirmation carries a way into the folders.
  let b = await box(SAVE(first)); assert.ok(b && b.w >= 36 && b.h >= 44, `Save is on the rail, as it was (${JSON.stringify(b)})`);
  await p.touchscreen.tap(b.x, b.y); await p.waitForSelector('.st-toast.on .st-fldgo', { timeout: 4000 });
  assert.strictEqual(saved(), 1, 'one press saves'); assert.strictEqual(folders().length, 0, 'and makes no folder');
  assert.ok(/^Saved\./.test(await p.textContent('.st-toast')), 'the confirmation says Saved');
  b = await box('.st-fldgo'); assert.ok(b.h >= 44, `the confirmation can be pressed by a thumb (${b.h}px high)`);
  await p.touchscreen.tap(b.x, b.y); await p.waitForSelector('.st-flds:not([hidden]) [role="dialog"]', { timeout: 3000 });
  assert.ok(await p.evaluate(() => { const d = document.querySelector('.st-flds [role="dialog"]'); return d.getAttribute('aria-modal') === 'true' && !!d.getAttribute('aria-label') && d.contains(document.activeElement); }), 'the sheet is a dialog, named, and holds the focus');
  await p.waitForFunction(() => /No folders yet/.test(document.querySelector('[data-st-fldl]').textContent));
  // A new folder: a name, nothing else.
  await p.fill('[data-st-fldname]', 'Blue hours'); b = await box('.st-fldn button'); assert.ok(b.h >= 44 && b.w >= 44); await p.touchscreen.tap(b.x, b.y);
  await p.waitForSelector('[data-st-fld][aria-pressed="true"]', { timeout: 3000 });
  assert.deepStrictEqual(folders().map(f => [f.name, f.n]), [['Blue hours', 1]], 'the folder is made with the work in it');
  assert.ok(/Added to Blue hours\./.test(await p.textContent('[data-st-fldmsg]')), 'and says so');
  await shot('1-save-sheet.png'); await axe('the folders sheet', '.st-flds');
  // Pressing the folder takes the work out; pressing again puts it back.
  b = await box('[data-st-fld]'); assert.ok(b.h >= 44); await p.touchscreen.tap(b.x, b.y); await p.waitForSelector('[data-st-fld][aria-pressed="false"]'); assert.strictEqual(folders()[0].n, 0); assert.strictEqual(saved(), 1, 'out of the folder, still saved');
  await p.touchscreen.tap(b.x, b.y); await p.waitForSelector('[data-st-fld][aria-pressed="true"]'); assert.strictEqual(folders()[0].n, 1);
  // Escape closes it and the focus goes back to Save.
  await p.keyboard.press('Escape'); await p.waitForSelector('.st-flds', { state: 'hidden' });
  assert.ok(await p.evaluate(() => document.activeElement && document.activeElement.hasAttribute('data-st-hang')), 'closing gives the focus back to Save');
  // The next work: a held press opens the folders without a press on anything else; the hold alone saves nothing.
  await p.evaluate(() => { const s = document.querySelector('[data-st-scroll]'); s.scrollBy({ top: s.clientHeight, behavior: 'instant' }); }); await p.waitForTimeout(1200);
  const second = await cur(); assert.ok(second && second !== first, 'on to the next work');
  // Wait for the room to go still, then one tap calls the rail back with its full four seconds: a press begun on a rail
  // about to leave lands on the picture (next's run went red on that race, 28 Nov).
  await p.waitForFunction(() => /st-still|st-arr/.test(document.querySelector('[data-stroll]').className), null, { timeout: 9000 }); await p.touchscreen.tap(195, 300); await p.waitForTimeout(600);
  b = await box(SAVE(second));
  const cdp = await ctx.newCDPSession(p); const pt = [{ x: Math.round(b.x), y: Math.round(b.y) }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt }); await p.waitForTimeout(750); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await p.waitForSelector('.st-flds:not([hidden]) [data-st-fld]', { timeout: 3000 }); await p.waitForTimeout(800);
  assert.strictEqual(saved(), 1, 'a held press saves nothing until a folder is chosen');
  assert.ok(await p.isVisible('.st-flds [role="dialog"]'), 'the sheet stays open after the finger lifts');
  b = await box('[data-st-fld]'); await p.touchscreen.tap(b.x, b.y); await p.waitForSelector('[data-st-fld][aria-pressed="true"]');
  assert.strictEqual(folders()[0].n, 2); assert.strictEqual(saved(), 2, 'into a folder is saved as well');
  b = await box('[data-st-fldx]'); assert.ok(b.w >= 30); await p.touchscreen.tap(b.x, b.y); await p.waitForSelector('.st-flds', { state: 'hidden' });
  // By the keyboard: Save, then Save again while the confirmation shows, opens the folders.
  await p.waitForSelector('.st-toast .st-fldgo', { state: 'detached', timeout: 1000 }).catch(() => p.evaluate(() => { const b = document.querySelector('.st-toast .st-fldgo'); if (b) b.remove(); }));
  await p.focus(SAVE(second)); await p.keyboard.press('Enter'); await p.waitForSelector('.st-toast.on .st-fldgo'); await p.waitForTimeout(150); await p.keyboard.press('Enter');
  await p.waitForSelector('.st-flds:not([hidden]) [data-st-fld]'); await p.keyboard.press('Escape'); await p.waitForSelector('.st-flds', { state: 'hidden' });

  // You: the folder as a cover with its name and count.
  const fid = folders()[0].id;
  await p.goto(base + '/yours', { waitUntil: 'load' });
  const tile = await p.evaluate(id => { const a = document.querySelector(`a[href="/yours/folder/${id}"]`); return a ? { t: a.textContent, img: !!a.querySelector('img') } : null; }, fid);
  assert.ok(tile && tile.img && /Blue hours/.test(tile.t) && /2 works/.test(tile.t), `the cover, the name and the count on You (${JSON.stringify(tile)})`);
  await p.goto(base + '/yours?k=folders', { waitUntil: 'load' }); await p.waitForTimeout(process.env.SHOTS ? 1500 : 300); await shot('2-yours-folders.png');
  // The grid: squares; one opens Wander in the folder at that work.
  await p.tap(`.yu-grid a[href="/yours/folder/${fid}"]`); await p.waitForURL(`**/yours/folder/${fid}`); await p.waitForTimeout(400);
  const grid = await p.evaluate(() => [...document.querySelectorAll('.fld-grid li')].map(li => { const a = li.querySelector('a').getBoundingClientRect(), bt = li.querySelector('button').getBoundingClientRect(); return { w: Math.round(a.width), h: Math.round(a.height), bh: bt.height, alt: li.querySelector('img').alt, label: li.querySelector('button').getAttribute('aria-label') }; }));
  assert.strictEqual(grid.length, 2); assert.ok(grid.every(g => Math.abs(g.w - g.h) <= 1 && g.w >= 100), `squares (${JSON.stringify(grid)})`); assert.ok(grid.every(g => g.bh >= 44 && /^Remove Frame \d from this folder$/.test(g.label) && /^Frame \d$/.test(g.alt)), 'each square names its work; Remove is large enough and says what it removes');
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'the page does not run off the side');
  await shot('3-folder-grid.png'); await axe('the folder’s page');
  const at = await p.evaluate(() => new URL(document.querySelector('.fld-grid li:nth-child(2) a').href).searchParams.get('at'));
  await p.tap('.fld-grid li:nth-child(2) a'); await p.waitForURL('**/wander?**', { waitUntil: 'domcontentloaded', timeout: 8000 }).catch(e => { throw new Error('no Wander after the square: at ' + p.url()); }); await p.waitForTimeout(900);
  assert.strictEqual(await cur(), at, 'Wander opens at the square pressed'); assert.ok(new URL(p.url()).searchParams.get('in') === `folder:${fid}`, 'in the folder');
  const inset = await p.evaluate(() => [...document.querySelectorAll('.st-i')].map(e => e.getAttribute('data-slug')).filter(Boolean)); assert.deepStrictEqual(inset.sort(), [first, second].sort(), 'only the folder’s works are walked');
  assert.ok((await p.content()).includes('Blue hours'), 'Wander names the folder');
  // Back in the folder: remove one, rename, delete.
  await p.goto(base + `/yours/folder/${fid}`, { waitUntil: 'load' });
  await Promise.all([p.waitForNavigation(), p.tap('.fld-grid li:first-child button')]);
  assert.strictEqual(folders()[0].n, 1, 'a work taken out'); assert.strictEqual(saved(), 2, 'it stays saved');
  b = await box('.fld-d:nth-of-type(1) summary'); assert.ok(b.h >= 44, 'Rename is large enough to press'); await p.tap('.fld-d:nth-of-type(1) summary'); await p.fill('#fld-name', 'Blue hour');
  await Promise.all([p.waitForNavigation(), p.tap('.fld-d[open] button')]);
  assert.strictEqual(folders()[0].name, 'Blue hour', 'renamed'); assert.strictEqual(await p.textContent('.fld-h h1'), 'Blue hour');
  await p.tap('.fld-d:nth-of-type(2) summary'); await p.waitForSelector('.fld-d[open] button');
  assert.ok(/stay saved/.test(await p.textContent('.fld-d[open]')), 'deleting says the works stay saved');
  await Promise.all([p.waitForNavigation(), p.tap('.fld-d[open] button')]);
  assert.strictEqual(folders().length, 0, 'the folder is deleted'); assert.strictEqual(saved(), 2, 'the works stay saved');
  assert.ok(/\/yours/.test(p.url()), 'and the person is back in You');
  assert.deepStrictEqual(errs, [], 'no script error on the way: ' + errs.join(' | '));

  await browser.close(); srv.close(); fs.rmSync(dir, { recursive: true, force: true });
  console.log('folderswander: holds'); process.exit(0);
})().catch(e => { console.error(e); console.log(`::error title=folderswander::${String(e && e.message || e).slice(0, 1500)}`); try { if (dir) fs.rmSync(dir, { recursive: true, force: true }); } catch (x) { /* */ } process.exit(1); });
