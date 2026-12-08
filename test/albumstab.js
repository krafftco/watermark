// Albums in reach (5 Dec, Will: "put delivery on the tab bar for creators… constantly searching for it"): on the desk's
// row after Add work, on a maker's phone bar, and offered the moment an upload is in.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-atab-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'atab', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  db.prepare("INSERT INTO makers (handle, name, email, kind, joined_at, door) VALUES ('mira-kell','Mira Kell','m@example.com','maker',datetime('now'),'house')").run();
  const jar = {}; const go = (p, o = {}) => fetch(base + p, { redirect: 'manual', ...o, headers: { origin: base, accept: 'text/html', cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(o.headers || {}) } }).then(r => { for (const c of (r.headers.getSetCookie ? r.headers.getSetCookie() : [])) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); } return r; });
  const bar = t => (t.match(/<nav class="tb[^"]*"[^>]*>.*?<\/nav>/s) || [''])[0];

  // A stranger's bar is the four it was.
  // (8 Dec) A stranger's bar: Wander, Discover, You; Find is in Discover and the top bar. Albums is there but hidden,
  // leading to Your albums, and shown only on a device the house has marked as having one.
  let b = bar(await (await fetch(base + '/library')).text()); assert(/class="tb tb-n"/.test(b) && !/<span>Find<\/span>/.test(b) && !/account\/deliveries/.test(b), 'a stranger: no Find, no maker\u2019s room');
  assert(/<a href="\/yours\/albums" data-tb-albums hidden[^>]*>/.test(b) && /wm_al=1/.test(b), 'Albums waits, hidden, for a device that has one');

  // A maker's bar carries Albums, before You.
  await go('/studio/login', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'password=pw' }); await go('/account?maker=mira-kell');
  b = bar(await (await go('/library')).text()); assert(/<nav class="tb tb-n"/.test(b)); assert((b.match(/<span>/g) || []).length === 4, 'four tabs: Wander, Discover, Albums, You');
  assert(b.indexOf('<span>Discover</span>') < b.indexOf('href="/account/deliveries"') && b.indexOf('<span>Albums</span>') < b.indexOf('<span>You</span>') && !/data-tb-albums hidden/.test(b), 'a maker\u2019s Albums, shown, between Discover and You');
  // A stranger asking next is still a stranger (the bar is asked per request, never remembered).
  b = bar(await (await fetch(base + '/library')).text()); assert(/class="tb tb-n"/.test(b) && !/account\/deliveries/.test(b) && /data-tb-albums hidden/.test(b), 'and a stranger after a maker');

  // A copy prepared for strangers is a stranger's, even when a maker's request makes it.
  const V = require('../src/views'); assert(!/account\/deliveries/.test(V.REQ.run({ path: '/library', req: { preparing: true, cookies: jar } }, () => V.layout({ title: 't', body: '<p>x</p>', path: '/library' }))), 'a prepared copy never carries the maker’s tab');
  // The desk's row: Albums after Add work.
  const desk = await (await go('/account')).text(); const row = (desk.match(/<nav class="dh-rooms"[^>]*>.*?<\/nav>/s) || [''])[0];
  assert(row.indexOf('>Add work</a>') > 0 && row.indexOf('>Add work</a>') < row.indexOf('<a href="/account/deliveries"') && row.indexOf('>Albums</a>') < row.indexOf('>Requests</a>'), 'the row: Add work, Albums, Requests');
  const al = await (await go('/account/deliveries')).text(); assert(/<nav class="dh-rooms"[^>]*>.*?<a href="\/account\/deliveries" aria-current="page">Albums<\/a>/s.test(al), 'the room marks itself on the row');

  // The upload page offers an album of what just came in.
  const up = await (await go('/account/upload')).text();
  assert(up.includes('id="aSend" href="/account/deliveries/new">Send these as an album</a>') && up.includes("sd.href='/account/deliveries/new?batch='+imp.id"), 'an upload ends with the way to send it');
  srv.close(); console.log('albums tab: holds'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
