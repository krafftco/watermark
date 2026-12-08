// The rights desk (#391): every license held at one address, in one place.
//   1. A signed-out person is shown the door, never a bare status.
//   2. The desk lists the licenses held at the signed-in address and no one else's: use, where, until, days left.
//   3. What ends within thirty days comes first and offers a renewal; what has ended says so; a print is not a license of a use.
//   4. The same list as a file, with a value that looks like a formula written as text.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http'); const sharp = require('sharp');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-rgd-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'rgd', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = http.createServer(app); await new Promise(r => srv.listen(0, r)); const B = `http://127.0.0.1:${srv.address().port}`;
  const house = db.prepare('SELECT id FROM makers ORDER BY id LIMIT 1').get().id;
  let k = 0; const mk = async t => { const f = path.join(dir, `${++k}.jpg`); fs.writeFileSync(f, await sharp({ create: { width: 900 + k * 9, height: 600, channels: 3, noise: { type: 'gaussian', mean: 30 + k * 7, sigma: 40 } } }).jpeg().toBuffer()); const w = await app.locals.registerWork({ file: f, title: t, originalName: `${k}.jpg`, makerId: house }); db.prepare("UPDATE works SET status='held' WHERE slug=?").run(w.slug); return db.prepare('SELECT * FROM works WHERE slug=?').get(w.slug); };
  const a = await mk('Harbor at Dusk'), b = await mk('The Long Table'), c = await mk('Winter Field'), d = await mk('=Formula Title');
  const use = key => db.prepare('SELECT id FROM uses WHERE maker_id=? AND key=?').get(house, key).id;
  const day = n => new Date(Date.now() + n * 864e5).toISOString();
  const lic = db.prepare('INSERT INTO licenses (ref, work_id, use_id, licensee_name, licensee_email, licensee_company, price_cents, status, starts_at, ends_at, rights) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
  lic.run('WM-2026-000101', a.id, use('commercial'), 'Dana Reyes', 'Dana@Lumen.example', 'Lumen Goods', 75000, 'active', day(-200), day(165), null);
  lic.run('WM-2026-000102', b.id, use('campaign'), 'Dana Reyes', 'dana@lumen.example', 'Lumen Goods', 250000, 'active', day(-350), day(12), JSON.stringify({ territory: { code: 'FR', name: 'France' }, channels: { on: ['instagram', 'tiktok'], paid: false } }));
  lic.run('WM-2026-000103', c.id, use('commercial'), 'Dana Reyes', 'dana@lumen.example', 'Lumen Goods', 75000, 'expired', day(-500), day(-135), null);
  lic.run('WM-2026-000104', d.id, use('commercial'), 'Dana Reyes', 'dana@lumen.example', 'Lumen Goods', null, 'requested', null, null, null);
  lic.run('WM-2026-000105', a.id, use('print'), 'Dana Reyes', 'dana@lumen.example', null, 40000, 'active', day(-10), null, null);
  lic.run('WM-2026-000201', a.id, use('commercial'), 'Someone Else', 'other@elsewhere.example', 'Elsewhere', 75000, 'active', day(-10), day(355), null);
  const cookieOf = email => { const id = db.prepare("INSERT INTO buyers (customer, email, code) VALUES (?,?,?)").run('cus_' + email, email, 'c' + (++k)).lastInsertRowid; const jar = {}; app.locals.setBuyer({ cookie: (n, v) => { jar[n] = v; } }, db.prepare('SELECT * FROM buyers WHERE id=?').get(id)); return Object.entries(jar).map(([n, v]) => `${n}=${encodeURIComponent(v)}`).join('; '); };
  const get = async (u, cookie) => { const r = await fetch(B + u, { redirect: 'manual', headers: cookie ? { cookie } : {} }); return { status: r.status, loc: r.headers.get('location'), type: r.headers.get('content-type'), cc: r.headers.get('cache-control'), body: await r.text() }; };
  // 1
  let r = await get('/rights'); assert(r.status === 302 && r.loc === '/signin?next=%2Frights', 'signed out, the door: ' + r.status + ' ' + r.loc);
  r = await get('/rights.csv'); assert(r.status === 302 && /^\/signin/.test(r.loc));
  // 2
  const dana = cookieOf('dana@lumen.example');
  r = await get('/rights', dana); assert.strictEqual(r.status, 200); assert(/no-store/.test(r.cc), 'never kept by a cache');
  assert(/2 licenses in force, 1 ending within 30 days, 1 ended, 1 waiting\./.test(r.body), 'the count: ' + (r.body.match(/<p class="rgd-n">[^<]*/) || [])[0]);
  assert(r.body.includes('Harbor at Dusk') && r.body.includes('The Long Table') && r.body.includes('Winter Field') && !r.body.includes('WM-2026-000201') && !r.body.includes('Elsewhere'), 'its own licenses, whatever the case of the address, and no one else’s');
  assert(!r.body.includes('WM-2026-000105'), 'a print is the person’s own, not a license of a use');
  assert(/France only; online only on Instagram and TikTok; not as paid advertising/.test(r.body) && /Worldwide/.test(r.body) && /For a company/.test(r.body) && /Before an audience/.test(r.body), 'the use and where');
  // 3
  const order = [...r.body.matchAll(/href="\/c\/(WM-2026-\d+)"/g)].map(m => m[1]); assert.deepStrictEqual(order, ['WM-2026-000102', 'WM-2026-000101', 'WM-2026-000104', 'WM-2026-000103'], 'what ends soonest first, what has ended last');
  assert(/1[12] days left/.test(r.body) && /16[45] days left/.test(r.body) && /Ended [A-Z][a-z]{2} \d+, \d{4}/.test(r.body) && /Asked of the maker/.test(r.body), 'until when, said plainly');
  assert(r.body.includes(`href="/license/${b.slug}?use=campaign&amp;renews=WM-2026-000102"`) && r.body.includes(`href="/license/${c.slug}?use=commercial&amp;renews=WM-2026-000103"`) && !r.body.includes('renews=WM-2026-000101'), 'a renewal is offered where one is due, through the license’s own door');
  r = await get('/rights', cookieOf('nobody@nowhere.example')); assert(r.status === 200 && /No license is held at this address yet/.test(r.body), 'an address with none is told so');
  // 4
  r = await get('/rights.csv', dana); assert(r.status === 200 && /text\/csv/.test(r.type)); const lines = r.body.replace(/^﻿/, '').trim().split('\r\n');
  assert.strictEqual(lines.length, 5); assert(lines[0].startsWith('"Reference","Work","Maker","Use","Where","Held by","From","Until","State","Days left","Record"'));
  assert(lines[1].startsWith('"WM-2026-000102","The Long Table"') && lines[1].includes('"France only; online only on Instagram and TikTok; not as paid advertising","Lumen Goods"') && lines[1].endsWith('"http://localhost/c/WM-2026-000102"'), lines[1]);
  assert(lines.some(l => l.includes('"\'=Formula Title"')), 'a title that looks like a formula is text');
  srv.close(); console.log('rightsdesk: holds');
})().catch(e => { console.error(e); process.exit(1); });
