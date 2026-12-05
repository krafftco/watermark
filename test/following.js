// Who follows you (5 Dec): the maker's own reading of their following; nothing of it in public; a follower is named
// only where their own page is already public.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-fol-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'fol', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  const maker = (h, n) => { db.prepare("INSERT INTO makers (handle, name, email, kind, joined_at, door) VALUES (?,?,?,'maker',datetime('now'),'house')").run(h, n, `${h}@example.com`); return db.prepare('SELECT * FROM makers WHERE handle=?').get(h); };
  const mk = maker('mira-kell', 'Mira Kell'), teo = maker('teo-marsh', 'Teo Marsh');
  const buyer = (email, name, pub, code) => Number(db.prepare('INSERT INTO buyers (customer, email, name, public, code) VALUES (?,?,?,?,?)').run('cus_' + code, email, name, pub, code).lastInsertRowid);
  const open = buyer('ines@example.com', 'Ines Vale', 1, 'ines'), shut = buyer('quiet@example.com', 'Quiet Person', 0, 'quiet');
  const jar = {}; const go = (p, o = {}) => fetch(base + p, { redirect: 'manual', ...o, headers: { origin: base, accept: 'text/html', cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(o.headers || {}) } }).then(r => { for (const c of (r.headers.getSetCookie ? r.headers.getSetCookie() : [])) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); } return r; });

  let r = await go('/account/following'); assert([302, 303].includes(r.status) && /\/signin/.test(r.headers.get('location')), 'a stranger is sent to sign in');
  await go('/studio/login', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'password=pw' }); await go('/account?maker=mira-kell');

  r = await go('/account/following'); let html = await r.text(); assert.strictEqual(r.status, 200); assert(/private/.test(r.headers.get('cache-control')));
  assert(html.includes('No one follows you yet') && html.includes('<b>0</b><span>follow you</span>'), 'nobody yet, said plainly');

  const ins = db.prepare("INSERT INTO follows (who, kind, target, at) VALUES (?,?,?,?)"); const day = d => new Date(Date.now() - d * 864e5).toISOString().slice(0, 19).replace('T', ' ');
  ins.run('b:' + open, 'maker', mk.id, day(2)); ins.run('b:' + shut, 'maker', mk.id, day(50)); ins.run('m:' + teo.id, 'maker', mk.id, day(100)); ins.run('b:' + open, 'maker', teo.id, day(1));
  const f = app.locals.following.read(mk); assert.strictEqual(f.n, 3); assert.strictEqual(f.recent, 1); assert.strictEqual(f.months.reduce((a, x) => a + x.n, 0), 3); assert.strictEqual(f.collectors, 0);
  r = await go('/account/following'); html = await r.text();
  assert(html.includes('<b>3</b><span>follow you</span>') && html.includes('<b>1</b><span>began in the last thirty days</span>'), 'the counts');
  assert(html.includes('<a href="/collector/ines">Ines Vale</a>') && html.includes('<a href="/m/teo-marsh">Teo Marsh</a>'), 'a public page is named');
  assert(!html.includes('Quiet Person') && html.includes('<span>A collector</span>'), 'a private collector is not named'); assert(!/@example\.com/.test(html), 'never an address');
  assert(html.indexOf('Ines Vale') < html.indexOf('A collector</span>') && html.indexOf('A collector</span>') < html.indexOf('Teo Marsh'), 'the latest first');

  // Nothing of it in public: the page carries no count of followers.
  const pub = await (await fetch(base + '/m/mira-kell?ok=1')).text(); assert(!/follow you|followers/i.test(pub) && !pub.includes('/account/following'), 'no count on the public page');
  // The room is on the maker's menu.
  const V = require('../src/views'); assert(JSON.stringify(V.ROOMS.maker).includes('/account/following'), 'listed among the maker’s rooms');
  srv.close(); console.log('following: holds'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
