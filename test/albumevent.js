process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-evt-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'evt', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  const jar = {}; const go = (p, o = {}) => fetch(base + p, { redirect: 'manual', ...o, headers: { origin: base, accept: 'text/html', cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(o.headers || {}) } }).then(r => { for (const c of (r.headers.getSetCookie ? r.headers.getSetCookie() : [])) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); } return r; });
  const form = o => { const b = new URLSearchParams(); for (const [k, v] of Object.entries(o)) [].concat(v).forEach(x => b.append(k, x)); return { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: b.toString() }; };
  await go('/studio/login', form({ password: 'pw' })); await go('/studio/accounts', form({ name: 'Mira Kell', email: 'mira@example.com' })); const mk = db.prepare("SELECT * FROM makers WHERE email='mira@example.com'").get(); await go('/account?maker=' + mk.handle);
  const slugs = []; for (let i = 0; i < 6; i++) { const f = path.join(dir, `a${i}.jpg`); await sharp({ create: { width: 900, height: 600, channels: 3, background: { r: 30 + i * 30, g: 110, b: 180 } } }).jpeg().toFile(f); const w = await app.locals.registerWork({ file: f, title: `Frame ${i}`, originalName: `a${i}.jpg`, makerId: mk.id }); db.prepare("UPDATE works SET status='held' WHERE slug=?").run(w.slug); slugs.push(w.slug); }
  const anon = (p, o = {}) => fetch(base + p, { redirect: 'manual', ...o }); const id = s => db.prepare('SELECT id FROM works WHERE slug=?').get(s).id;
  // The pictures were shot on the evening of 9 Dec in New York (after midnight UTC; the last a quarter past midnight there: still that night), four of them at The Shed.
  slugs.forEach((s, i) => db.prepare('UPDATE works SET taken_at=?, place=? WHERE slug=?').run(`2026-12-10 0${i}:15:00`, i < 4 ? 'The Shed, New York' : null, s));
  let r = await go('/account/deliveries', form({ title: 'The opening', client: 'Glenn', email: 'glenn@example.com', days: '0', size: 'large', terms: 'proofs', works: slugs })); assert([302, 303].includes(r.status));
  let d = db.prepare("SELECT * FROM deliveries WHERE title='The opening'").get(); await go('/account/deliveries/' + d.id); d = db.prepare('SELECT * FROM deliveries WHERE id=?').get(d.id); assert(d.share_token);
  // 1. (#408) The event line: the day shot in New York, never the day sent; the place most of the pictures carry.
  let t = await (await anon(`/a/${d.share_token}`)).text();
  assert(/class="dv-ev"><time>Wed, Dec 9, 2026<\/time>/.test(t), 'the day shot, in New York: ' + (t.match(/class="dv-ev">[^]*?<\/p>/) || [''])[0]);
  assert(/<span>The Shed, New York<\/span>/.test(t), 'the place most of them carry'); assert(/class="dvc-ev">Wed, Dec 9, 2026 · The Shed, New York</.test(t), 'and on the cover'); assert(!/Hosted by|Edited by/.test(t), 'nothing is shown for what is not known');
  // The album's own word wins; host and editor are shown once given; the desk shows the line too.
  r = await go(`/account/deliveries/${d.id}/event`, form({ venue: 'Park Avenue Armory', city: 'NYC', host: 'Natora <b>', editor: 'Ana Ruiz' })); assert.strictEqual(r.status, 303);
  t = await (await anon(`/deliver/${d.token}`)).text(); assert(/<span>Park Avenue Armory, NYC<\/span>/.test(t) && /Hosted by Natora &lt;b&gt;/.test(t) && /Edited by Ana Ruiz/.test(t), 'venue, host, editor, escaped');
  t = await (await go(`/account/deliveries/${d.id}`)).text(); assert(/dvd-evl">Wed, Dec 9, 2026 · Park Avenue Armory, NYC · Hosted by/.test(t) && /name="venue"[^>]*value="Park Avenue Armory"/.test(t), 'the desk shows and keeps it');
  r = await anon(`/account/deliveries/${d.id}/event`, form({ venue: 'x' })); assert.strictEqual(r.status, 401, 'only the maker sets it');
  // Two days: both ends are said. No day, no place: no line at all.
  db.prepare("UPDATE works SET taken_at='2026-12-11 20:00:00' WHERE slug=?").run(slugs[5]); db.prepare('UPDATE deliveries SET venue=NULL, city=NULL, host=NULL, editor=NULL WHERE id=?').run(d.id);
  t = await (await anon(`/a/${d.share_token}`)).text(); assert(/<time>Wed, Dec 9 to Fri, Dec 11, 2026<\/time>/.test(t), 'two days: ' + (t.match(/<time>[^<]*/) || [''])[0]);
  db.prepare(`UPDATE works SET taken_at=NULL, place=NULL WHERE slug IN (${slugs.map(() => '?').join(',')})`).run(...slugs); t = await (await anon(`/a/${d.share_token}`)).text(); assert(!/class="dv-ev"/.test(t), 'no empty line');
  // 2. (#407) People: only those credited by their own hand, each with a count; ?who= narrows.
  assert(!/class="dv-ppl"/.test(t), 'no people, no line');
  const sit = (email, name, credit) => { db.prepare("INSERT INTO buyers (customer, email) VALUES ('', ?)").run(email); const b = db.prepare('SELECT id FROM buyers WHERE email=?').get(email); db.prepare('INSERT INTO sitters (buyer_id, name, credit) VALUES (?,?,?)').run(b.id, name, credit); return db.prepare('SELECT id FROM sitters WHERE buyer_id=?').get(b.id).id; };
  const on = (sid, slug, status = 'on', credit = 1) => db.prepare("INSERT INTO sittings (sitter_id, maker_id, work_id, status, by, credit) VALUES (?,?,?,?,'self',?)").run(sid, mk.id, id(slug), status, credit);
  const tay = sit('tay@example.com', 'Taylor Hale', 1), sie = sit('sie@example.com', 'Sierra Joyce', 1), off = sit('off@example.com', 'Quiet Person', 0), ask = sit('ask@example.com', 'Asked Only', 1);
  [0, 1, 2].forEach(i => on(tay, slugs[i])); [2, 3].forEach(i => on(sie, slugs[i])); on(off, slugs[4]); on(ask, slugs[5], 'asked'); on(sie, slugs[5], 'on', 0);
  t = await (await anon(`/a/${d.share_token}`)).text(); const nav = (t.match(/<nav class="dv-ppl"[^]*?<\/nav>/) || [''])[0];
  assert(/Taylor Hale <b>3<\/b>/.test(nav) && /Sierra Joyce <b>2<\/b>/.test(nav), 'both, with their counts: ' + nav); assert(nav.indexOf('Taylor') < nav.indexOf('Sierra'), 'the most pictures first');
  assert(!/Quiet Person|Asked Only/.test(t), 'a credit switched off, or a link not yet answered, is never listed'); assert(!/Show them all/.test(nav));
  const figs = x => (x.match(/<figure class="dv-w"[^>]*data-dv-slug="([^"]+)"/g) || []).map(s => s.match(/data-dv-slug="([^"]+)"/)[1]).sort();
  assert.strictEqual(figs(t).length, 6);
  for (const u of [`/a/${d.share_token}`, `/deliver/${d.token}`]) { const x = await (await anon(`${u}?who=${sie.toString(36)}`)).text();
    assert.deepStrictEqual(figs(x), [slugs[2], slugs[3]].sort(), u + ': narrowed to hers'); assert(/aria-current="true">Sierra Joyce/.test(x) && /Show them all/.test(x), 'marked, with the way back');
    assert(!/>Download<|data-dv-keep/.test(x), 'look and choose stays look and choose'); }
  t = await (await anon(`/a/${d.share_token}?who=zzzz`)).text(); assert.strictEqual(figs(t).length, 6, 'an unknown key shows everything'); t = await (await anon(`/a/${d.share_token}?who=${off.toString(36)}`)).text(); assert.strictEqual(figs(t).length, 6, 'nor can a hidden person be reached by key');
  srv.close(); console.log('album event line and people: ok'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
