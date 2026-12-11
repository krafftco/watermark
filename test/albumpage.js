process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-evp-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'evp', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  const jar = {}; const go = (p, o = {}) => fetch(base + p, { redirect: 'manual', ...o, headers: { origin: base, accept: 'text/html', cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(o.headers || {}) } }).then(r => { for (const c of (r.headers.getSetCookie ? r.headers.getSetCookie() : [])) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); } return r; });
  const form = o => { const b = new URLSearchParams(); for (const [k, v] of Object.entries(o)) [].concat(v).forEach(x => b.append(k, x)); return { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: b.toString() }; };
  await go('/studio/login', form({ password: 'pw' })); await go('/studio/accounts', form({ name: 'Mira Kell', email: 'mira@example.com' })); const mk = db.prepare("SELECT * FROM makers WHERE email='mira@example.com'").get(); await go('/account?maker=' + mk.handle);
  const slugs = []; for (let i = 0; i < 6; i++) { const f = path.join(dir, `a${i}.jpg`); await sharp({ create: { width: 900, height: 600, channels: 3, background: { r: 30 + i * 30, g: 110, b: 180 } } }).jpeg().toFile(f); const w = await app.locals.registerWork({ file: f, title: `Frame ${i}`, originalName: `a${i}.jpg`, makerId: mk.id }); db.prepare("UPDATE works SET status='held' WHERE slug=?").run(w.slug); slugs.push(w.slug); }
  const anon = (p, o = {}) => fetch(base + p, { redirect: 'manual', ...o }); const READ = JSON.stringify({ people: { recognisable: 2, minors: false }, safety: {} });
  slugs.forEach((s, i) => db.prepare('UPDATE works SET taken_at=?, place=?, attribution=? WHERE slug=?').run(`2026-12-10 0${i}:15:00`, 'The Shed, New York', READ, s));
  const D = () => db.prepare("SELECT * FROM deliveries WHERE title='The opening'").get(); const shown = () => db.prepare("SELECT COUNT(*) n FROM ledger WHERE type='delivery.shown'").get().n;
  let r = await go('/account/deliveries', form({ title: 'The opening', client: 'Glenn', email: 'glenn@example.com', days: '0', size: 'large', terms: 'proofs', works: slugs.slice(0, 5) })); assert([302, 303].includes(r.status));
  let d = D(); const page = (byName => `/m/${byName}?ok=1`)('mira-kell'); const strip = async () => { const t = await (await anon(page)).text(); return (t.match(/<section class="evs"[^]*?<\/section>/) || [''])[0]; };
  r = await anon(page); assert.strictEqual(r.status, 200, 'the maker’s page');
  // 1. Off by default: nothing on the page; the desk offers it, with the host's name asked for.
  assert.strictEqual(d.event_open, 0); assert.strictEqual(await strip(), '', 'not on the page');
  let t = await (await go(`/account/deliveries/${d.id}`)).text(); assert(/id="page">On your page <span>Off unless you turn it on/.test(t) && /name="yes_by"[^>]*value="Glenn"/.test(t) && /It stays for looking and choosing/.test(t), 'the desk offers it');
  // 2. Not without the host's yes: the name and the tick, both.
  for (const b of [{ on: '1' }, { on: '1', yes_by: 'Glenn' }, { on: '1', yes: '1', yes_by: '  ' }]) { r = await go(`/account/deliveries/${d.id}/page`, form(b)); assert.strictEqual(r.status, 303); assert.strictEqual(D().event_open, 0, 'not opened: ' + JSON.stringify(b)); }
  r = await anon(`/account/deliveries/${d.id}/page`, form({ on: '1', yes: '1', yes_by: 'x' })); assert.strictEqual(r.status, 401, 'only the maker');
  // 3. With it: on the page, the day shot, the place, the count, leading to the album; the yes is kept; the register says so.
  r = await go(`/account/deliveries/${d.id}/page`, form({ on: '1', yes: '1', yes_by: 'Glenn Lo' })); d = D(); assert.strictEqual(d.event_open, 1); assert(d.event_yes_by === 'Glenn Lo' && d.event_yes_at, 'the yes is kept');
  assert.strictEqual(d.event_day, '2026-12-09', 'the day shot, a night counted to the day it began'); assert.strictEqual(d.event_n, 5); assert.strictEqual(shown(), 1);
  let s = await strip(); assert(new RegExp(`<a href="/a/${d.share_token}">`).test(s) && /Wed, Dec 9, 2026/.test(s) && /<b>The opening<\/b>/.test(s) && /The Shed, New York · 5 photographs/.test(s), 'listed: ' + s);
  const img = (s.match(/<img src="([^"]+)"/) || [])[1]; assert(img, 'a cover'); r = await anon(img.replace(/&amp;/g, '&')); assert.strictEqual(r.status, 200, 'the cover is served to a stranger: ' + img);
  // Look and choose stays look and choose for whoever comes from the page.
  t = await (await anon(`/a/${d.share_token}`)).text(); assert(/for you to look through/.test(t) && !/>Download<|data-dv-keep|all\.zip/.test(t), 'look only'); r = await anon(`/a/${d.share_token}/${slugs[0]}/file`); assert.strictEqual(r.status, 403, 'no file leaves');
  t = await (await go(`/account/deliveries/${d.id}`)).text(); assert(/On your page <span>Shown/.test(t) && /Glenn Lo agreed/.test(t) && /Take it off my page/.test(t), 'the desk says so');
  // 4. A second, older album sits after it: the newest first.
  db.prepare("UPDATE works SET taken_at='2026-11-02 18:00:00', attribution=? WHERE slug=?").run(READ, slugs[5]);
  await go('/account/deliveries', form({ title: 'The dinner', client: 'Ana', email: 'ana@example.com', days: '0', size: 'large', terms: 'gift', works: [slugs[5]] })); const d2 = db.prepare("SELECT * FROM deliveries WHERE title='The dinner'").get();
  await go(`/account/deliveries/${d2.id}/page`, form({ on: '1', yes: '1', yes_by: 'Ana' })); s = await strip(); assert(s.indexOf('The opening') > -1 && s.indexOf('The opening') < s.indexOf('The dinner'), 'the newest first'); assert(/1 photograph</.test(s));
  // 5. Closed again at once: by the maker; by a private door; by closing the album.
  r = await go(`/account/deliveries/${d2.id}/page`, form({ on: '0' })); s = await strip(); assert(!/The dinner/.test(s) && /The opening/.test(s), 'taken off');
  await go(`/account/deliveries/${d2.id}/page`, form({ on: '1', yes: '1', yes_by: 'Ana' })); await go(`/account/deliveries/${d2.id}/door`, form({ door: 'invited' })); assert.strictEqual(db.prepare('SELECT event_open FROM deliveries WHERE id=?').get(d2.id).event_open, 0, 'a private door takes it off');
  r = await go(`/account/deliveries/${d2.id}/page`, form({ on: '1', yes: '1', yes_by: 'Ana' })); assert.strictEqual(db.prepare('SELECT event_open FROM deliveries WHERE id=?').get(d2.id).event_open, 0, 'and it cannot be shown from behind one');
  // 6. Children, the unread, the kept back: an album with any of them is not shown, and one added later takes it off.
  const kid = JSON.stringify({ people: { recognisable: 1, minors: true }, safety: {} });
  for (const [set, word] of [[['attribution', kid], /may show a child/], [['attribution', null], /not been read yet/], [['keep_back', 1], /kept back/]]) {
    db.prepare(`UPDATE works SET ${set[0]}=? WHERE slug=?`).run(set[1], slugs[1]);
    t = await (await go(`/account/deliveries/${d.id}`)).text(); assert(word.test(t) && /cannot be shown on your page yet/.test(t), 'the desk says why: ' + word); assert.strictEqual(D().event_open, 0, 'taken off the page: ' + word); assert(!/The opening/.test(await strip()));
    r = await go(`/account/deliveries/${d.id}/page`, form({ on: '1', yes: '1', yes_by: 'Glenn Lo' })); assert.strictEqual(D().event_open, 0, 'and cannot be put back: ' + word);
    db.prepare('UPDATE works SET attribution=?, keep_back=0 WHERE slug=?').run(READ, slugs[1]); await go(`/account/deliveries/${d.id}/page`, form({ on: '1', yes: '1', yes_by: 'Glenn Lo' })); assert.strictEqual(D().event_open, 1, 'shown again once it is out'); }
  await go(`/account/deliveries/${d.id}/close`, form({})); assert(!/The opening/.test(await strip()), 'a closed album is not listed');
  srv.close(); console.log('album on the page: ok'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
