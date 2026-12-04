// A living maker's page on a phone (4 Dec): the name, a sentence of theirs, one photograph whole, then the work in
// rows at each picture's own proportions; a museum's page keeps its squares.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { chromium, devices } = require('playwright');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-show-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'show', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  db.prepare("INSERT INTO makers (handle, name, email, kind, joined_at, door, bio) VALUES ('mira-kell','Mira Kell','mk@example.com','maker',datetime('now'),'house',?)").run('I photograph rivers and the towns that grew beside them. Second sentence, not shown in the header.');
  db.prepare("INSERT INTO makers (handle, name, email, kind, joined_at, door) VALUES ('the-museum','The Museum','mu@example.com','institution',datetime('now'),'house')").run();
  db.prepare("UPDATE makers SET line='I photograph rivers and the towns that grew beside them.' WHERE handle='mira-kell'").run(); // the sentence is the artist's own (src/makerform.js), never cut from their profile by the house
  const mk = db.prepare("SELECT * FROM makers WHERE handle='mira-kell'").get(), mu = db.prepare("SELECT * FROM makers WHERE handle='the-museum'").get();
  const sizes = [[2400, 1200], [1200, 1800], [1800, 1200], [1600, 1600], [1200, 1700], [2000, 1250], [1500, 1000], [1000, 1500], [2100, 1400], [1400, 1400]]; const slugs = [];
  for (let i = 0; i < sizes.length; i++) { const f = path.join(dir, `i${i}.jpg`); await sharp({ create: { width: sizes[i][0], height: sizes[i][1], channels: 3, background: { r: 30 + i * 22, g: 90 + i * 9, b: 200 - i * 17 } } }).jpeg().toFile(f); const w = await app.locals.registerWork({ file: f, title: `Frame ${i}`, place: 'Paris', originalName: `i${i}.jpg`, makerId: mk.id }); db.prepare("UPDATE works SET status='held', stars=?, curated=? WHERE slug=?").run(i === 0 ? 5 : 3, i === 0 ? 1 : 0, w.slug); slugs.push(w.slug); }
  for (let i = 0; i < 4; i++) { const f = path.join(dir, `m${i}.jpg`); await sharp({ create: { width: 1800, height: 1200, channels: 3, background: { r: 120, g: 100 + i * 20, b: 80 } } }).jpeg().toFile(f); const w = await app.locals.registerWork({ file: f, title: `Object ${i}`, originalName: `m${i}.jpg`, makerId: mu.id }); db.prepare("UPDATE works SET status='held' WHERE slug=?").run(w.slug); }
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const ctx = await browser.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(base + '/m/mira-kell', { waitUntil: 'load' }); await p.waitForSelector('.sqh .sqg-t');
  const r = await p.evaluate(() => { const q = s => document.querySelector(s); const lead = q('.sqh-lead img'), lb = lead.getBoundingClientRect(); const tiles = [...document.querySelectorAll('.sqh .sqg-t')].map(t => { const b = t.getBoundingClientRect(); return { r: +(b.width / b.height).toFixed(2), want: +(+t.style.getPropertyValue('--r')).toFixed(2), top: Math.round(b.top + scrollY), h: Math.round(b.height), slug: t.dataset.pgridSq }; }); return { say: q('.sqh-say') && q('.sqh-say').textContent, lead: { src: lead.getAttribute('src'), w: Math.round(lb.width), r: +(lb.width / lb.height).toFixed(2), fit: getComputedStyle(lead).objectFit }, cap: q('.sqh-lead figcaption').textContent, order: [...document.querySelectorAll('.sqh-n,.sqh-say,.sqh-acts,.sqh-com,.sqh-lead,.sqh-tabs,.sqg')].map(e => e.className.split(' ')[0]), tiles, over: document.documentElement.scrollWidth - document.documentElement.clientWidth }; });
  assert.strictEqual(r.say, 'I photograph rivers and the towns that grew beside them.', 'one sentence, the maker’s first');
  assert.deepStrictEqual(r.order, ['sqh-n', 'sqh-say', 'sqh-acts', 'sqh-com', 'sqh-lead', 'sqh-tabs', 'sqg'], 'the name, the sentence, the buttons, the commission, the photograph, then the work');
  assert(r.lead.src.includes(slugs[0]) && r.lead.fit === 'contain' && Math.abs(r.lead.r - 2) < 0.05 && r.lead.w >= 380, 'the lead is the most regarded work, whole and full width: ' + JSON.stringify(r.lead)); assert.strictEqual(r.cap, 'Frame 0');
  assert.strictEqual(r.tiles.length, sizes.length - 1); assert(!r.tiles.some(t => t.slug === slugs[0]), 'the lead is not shown twice');
  for (const t of r.tiles) assert(Math.abs(t.r - t.want) <= 0.12, `a tile keeps its picture's proportions: ${JSON.stringify(t)}`);
  const rows = {}; for (const t of r.tiles) (rows[t.top] = rows[t.top] || []).push(t.h); assert(Object.keys(rows).length >= 3, 'the tiles are set in rows'); for (const hs of Object.values(rows)) assert(Math.max(...hs) - Math.min(...hs) <= 2, 'a row is one height: ' + hs);
  assert(r.over <= 1, 'no sideways scroll');
  if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, 'makershow.png'), fullPage: true });
  // A tile opens Wander at that picture, in the maker's own Wander.
  assert(/\/wander\?maker=mira-kell&at=/.test(await p.locator('.sqh .sqg-t').first().getAttribute('href')));
  // The later pages keep the proportions; a museum keeps its squares, with no lead and no sentence.
  const j = await (await fetch(base + '/grid/maker/mira-kell?whole=1', { headers: { accept: 'application/json' } })).json(); assert(/style="--r:/.test(j.html));
  await p.goto(base + '/m/the-museum', { waitUntil: 'load' }); await p.waitForSelector('.sqh .sqg-t');
  const m = await p.evaluate(() => ({ lead: !!document.querySelector('.sqh-lead'), say: !!document.querySelector('.sqh-say'), sq: [...document.querySelectorAll('.sqh .sqg-t')].every(t => { const b = t.getBoundingClientRect(); return Math.abs(b.width - b.height) <= 1; }) }));
  assert.deepStrictEqual(m, { lead: false, say: false, sq: true }, 'a museum’s grid is as it was');
  assert.deepStrictEqual(errs, [], errs.join('; ')); await browser.close(); srv.close();
  console.log('ok: a maker’s page opens with their sentence and one photograph whole, and the work keeps its proportions'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
