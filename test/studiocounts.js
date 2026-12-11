// The house's own page opens without reading the house's works (11 Dec 2026). Will: "I click it, and it loads and then
// shows Watermark caught a cold… something on it is running and is requiring too much." /studio read up to five thousand
// whole rows of the house's works to count three things. The database counts them now. This holds the three counts to
// what the rows would have said, and holds the page to reading no row of `works` whole.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'), os = require('os'), path = require('path'), sharp = require('sharp');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-sc-')); const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'sc', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  const jar = {}; const go = (p, o = {}) => fetch(base + p, { redirect: 'manual', ...o, headers: { origin: base, accept: 'text/html', cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(o.headers || {}) } }).then(r => { for (const c of (r.headers.getSetCookie ? r.headers.getSetCookie() : [])) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); } return r; });
  await go('/studio/login', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'password=pw' });
  const hm = db.prepare('SELECT * FROM makers ORDER BY id LIMIT 1').get(); const slugs = [];
  // Seven of the house's own: five small (below full resolution), two at 6100 px wide (full).
  for (let i = 0; i < 7; i++) { const f = path.join(dir, `a${i}.jpg`); const big = i >= 5; await sharp({ create: { width: big ? 6100 : 900, height: big ? 4070 : 600, channels: 3, background: { r: 30 + i * 20, g: 110, b: 180 } } }).jpeg().toFile(f); const w = await app.locals.registerWork({ file: f, title: 'Frame ' + i, makerId: hm.id }); slugs.push(w.slug); }
  const set = (i, sql, ...a) => db.prepare(`UPDATE works SET ${sql} WHERE slug=?`).run(...a, slugs[i]);
  slugs.forEach((s, i) => set(i, "status='held'"));
  set(0, "status='hidden'");            // hidden: still to register; not public
  set(1, "open='pd'");                  // the public domain: nothing to register, number or master
  set(2, 'edition_size=10');            // numbered
  set(3, "copyright_reg='VA 1-234-567'"); // registered
  set(4, "status='restoring'");         // neither held nor hidden
  const rows = db.prepare('SELECT * FROM works WHERE maker_id=?').all(hm.id); const mp = w => (w.width || 0) * (w.height || 0);
  const want = { reg: rows.filter(w => ['held', 'hidden'].includes(w.status) && !w.copyright_reg && !w.copyright_group && !w.open && !w.artist_id).length,
    num: rows.filter(w => !w.open && !w.edition_size && w.status === 'held').length, low: rows.filter(w => !w.open && w.status === 'held' && mp(w) < 24e6).length };
  assert.deepStrictEqual(want, { reg: 4, num: 3, low: 2 }, JSON.stringify(want));
  // Every statement the page prepares is watched: none may read a work whole.
  const seen = []; const prep = db.prepare.bind(db); db.prepare = sql => { seen.push(String(sql)); return prep(sql); };
  const r = await go('/studio'); db.prepare = prep; assert.strictEqual(r.status, 200); const t = (await r.text()).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const whole = seen.filter(s => /SELECT\s+(w\.)?\*\s+FROM\s+works\b/i.test(s)); assert.deepStrictEqual(whole, [], 'no work is read whole to open the house');
  // The three counts, as the page asked the database for them, against what the rows say.
  const asked = seen.filter(q => /^SELECT COUNT\(\*\) n FROM works WHERE maker_id=\? AND /.test(q)); const count = re => { const q = asked.find(x => re.test(x)); assert(q, 'asked: ' + re); return db.prepare(q).get(hm.id).n; };
  assert.strictEqual(count(/copyright_reg/), want.reg, 'to register'); assert.strictEqual(count(/edition_size/), want.num, 'to number'); assert.strictEqual(count(/width/), want.low, 'to master');
  srv.close(); console.log('the house opens without its works: ok'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
