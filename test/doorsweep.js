// The door, swept (3 Dec): an account opened at the open door, never proven and never used, can be cleared by the
// Studio; an account with a proven address, or with one work in it, or with anything written on it, is never touched.
// And the Studio can read who is here, by what they did.
process.env.NODE_ENV = 'test';
const assert = require('assert');
const fs = require('fs'); const path = require('path'); const os = require('os');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-door-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'door', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  const add = (handle, email, o = {}) => { const id = Number(db.prepare("INSERT INTO makers (handle, name, email, kind, joined_at, door) VALUES (?,?,?,'maker',datetime('now'),?)").run(handle, o.name || handle, email, o.door || 'record').lastInsertRowid); db.prepare('UPDATE makers SET email_ok=?, door_at=? WHERE id=?').run(o.ok ? 1 : 0, o.at === null ? null : (o.at || '2026-11-01 10:00:00'), id); return id; };
  const bots = []; for (let i = 0; i < 230; i++) bots.push(add(`bot-${i}`, `b${i}@mailbox.example`));
  db.prepare("INSERT INTO uses (maker_id,key,name,description,term_months,kind,sort,price_cents) VALUES (?,?,?,?,?,?,?,?)").run(bots[0], 'web', 'Web', 'x', 12, 'license', 1, 100);
  db.prepare("INSERT INTO devices (maker_id, token, how) VALUES (?,?,?)").run(bots[1], 'tok-bot-1', 'record');
  const proven = add('proven', 'p@real.example', { ok: true });
  const fresh = add('fresh', 'f@real.example', { at: new Date().toISOString().slice(0, 19).replace('T', ' ') });
  const withWork = add('with-work', 'w@real.example');
  db.prepare("INSERT INTO works (maker_id, slug, title, original_file, sha256, status) VALUES (?,?,?,?,?,'hidden')").run(withWork, 'a-work', 'A work', 'x.jpg', 'ab'.repeat(32));
  const written = add('written', 'wr@real.example'); db.prepare("UPDATE makers SET bio='I photograph rivers.' WHERE id=?").run(written);
  const partner = add('partner-made', 'pm@real.example', { at: null });
  const invited = add('invited', 'i@real.example', { door: 'house' });
  const makersBefore = db.prepare('SELECT COUNT(*) n FROM makers').get().n;

  const S = app.locals.doorSweep; assert.strictEqual(S.count(24), 230, 'only the unproven, empty door accounts are counted');
  const jar = {};
  const go = (p, o = {}) => fetch(base + p, { redirect: 'manual', ...o, headers: { origin: base, accept: 'text/html', cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(o.headers || {}) } }).then(r => { for (const c of (r.headers.getSetCookie ? r.headers.getSetCookie() : [])) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); } return r; });
  // A stranger cannot read who is here, or sweep.
  let r = await go('/studio/accounts/who'); assert.notStrictEqual(r.status, 200, 'the page is the Studio’s alone');
  r = await go('/studio/accounts/sweep', { method: 'POST' }); assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM makers').get().n, makersBefore, 'a stranger sweeps nothing');
  await go('/studio/login', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'password=pw' });
  r = await go('/studio/accounts'); let html = await r.text(); assert.strictEqual(r.status, 200); assert(/230 never proven, never used/.test(html), 'Accounts says how many'); assert(/\/studio\/accounts\/who/.test(html), 'and leads to who is here');
  r = await go('/studio/accounts/who'); html = await r.text(); assert.strictEqual(r.status, 200); assert(/no-store/.test(r.headers.get('cache-control') || ''));
  assert(/Brought work in · 1</.test(html) && /Door only, unproven · 234</.test(html), 'the sums: ' + (html.match(/Door only, unproven · \d+/) || [''])[0]); assert(/mailbox\.example<\/a><\/td><td>230<\/td><td>0</.test(html), 'domains are counted');
  r = await go('/studio/accounts/who?q=p@real'); html = await r.text(); assert(/p@real\.example/.test(html) && !/b1@mailbox/.test(html), 'an address is found');
  r = await go('/studio/accounts/who?show=used'); html = await r.text(); assert(/w@real\.example/.test(html) && !/p@real\.example/.test(html));

  r = await go('/studio/accounts/sweep', { method: 'POST' }); assert.strictEqual(r.status, 302); assert(/230/.test(decodeURIComponent(r.headers.get('location'))), r.headers.get('location'));
  assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM makers').get().n, makersBefore - 230);
  for (const id of [proven, fresh, withWork, written, partner, invited]) assert(db.prepare('SELECT 1 FROM makers WHERE id=?').get(id), 'a person stays: ' + id);
  assert(!db.prepare('SELECT 1 FROM uses WHERE maker_id=?').get(bots[0]) && !db.prepare('SELECT 1 FROM devices WHERE maker_id=?').get(bots[1]), 'what the door left goes with the account');
  assert(db.prepare("SELECT 1 FROM works WHERE slug='a-work'").get());
  const line = db.prepare("SELECT data FROM ledger WHERE type='door.swept' ORDER BY seq DESC LIMIT 1").get(); assert(line && JSON.parse(line.data).accounts === 230 && !/mailbox/.test(line.data), 'the register says how many, never who');
  r = await go('/studio/accounts/sweep', { method: 'POST' }); assert(/Nothing to clear/.test(decodeURIComponent(r.headers.get('location'))));
  // The daily sweep is off unless the host says how many days.
  add('late-bot', 'lb@mailbox.example'); S.daily(); assert(db.prepare("SELECT 1 FROM makers WHERE handle='late-bot'").get(), 'off by default');
  process.env.DOOR_SWEEP_DAYS = '7'; S.daily(); assert(!db.prepare("SELECT 1 FROM makers WHERE handle='late-bot'").get(), 'on when set'); assert(db.prepare("SELECT 1 FROM makers WHERE handle='fresh'").get());
  srv.close(); console.log('ok: the door is swept of accounts never proven and never used, people stay, and the Studio reads who is here'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
