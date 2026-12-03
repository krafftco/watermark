// Where it stands (#254): a maker is told, for her work as a whole and on each picture, where it is (in the vault, on
// her page, in the house's Wander), with the one plain reason; a picture she keeps back is said to be kept back by
// her; and she is told once when a picture first enters the house's Wander. Each state, read from the studio's own pages.
process.env.NODE_ENV = 'test'; process.env.RECORD_MIN_MS = '0'; process.env.WANDER_FLOOR = '3';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-stands-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'stands', noTimers: true, vaultNow: true });
  const { db } = app.locals; const S = app.locals.stands; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  const jarOf = () => { const jar = {}; return (p, o = {}) => fetch(base + p, { redirect: 'manual', ...o, headers: { origin: base, cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(o.headers || {}) } }).then(r => { for (const c of (r.headers.getSetCookie ? r.headers.getSetCookie() : [])) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); } return r; }); };
  const form = (go, p, body) => go(p, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
  let seed = 7; const pic = async (w = 1600, h = 1100) => { seed++; let s = seed * 2654435761 >>> 0; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; const px = Buffer.alloc(8 * 8 * 3); for (let k = 0; k < px.length; k++) px[k] = Math.floor(rnd() * 256); return sharp(px, { raw: { width: 8, height: 8, channels: 3 } }).resize(w, h, { kernel: 'nearest', fit: 'fill' }).jpeg().toBuffer(); };
  const panelOf = html => (html.match(/<section class="wis" id="stands"[\s\S]*?<\/section>/) || [''])[0];
  const text = h => h.replace(/<[^>]+>/g, ' ').replace(/&rsquo;|’/g, "'").replace(/\s+/g, ' ').trim();

  // A maker the house invited, with a graded edit on view: the house holds its floor, so the edit is the standard.
  db.prepare("INSERT INTO makers (handle, name, email, kind, joined_at, door) VALUES ('mk','Mira Kell','mk@example.com','maker',datetime('now'),'house')").run();
  const mk = db.prepare("SELECT * FROM makers WHERE handle='mk'").get(); const mine = [];
  for (let i = 0; i < 5; i++) { const f = path.join(dir, `mk${i}.jpg`); fs.writeFileSync(f, i === 4 ? await pic(600, 400) : await pic()); const w = await app.locals.registerWork({ file: f, title: `Frame ${i}`, place: 'Paris', originalName: `mk${i}.jpg`, makerId: mk.id }); db.prepare(`UPDATE works SET status='held'${i < 3 ? ', stars=4' : ''} WHERE slug=?`).run(w.slug); mine.push(w.slug); }
  const row = slug => db.prepare(`SELECT w.slug, w.status, w.stars, w.curated, w.width, w.height, ${S.COLS('w')} FROM works w WHERE w.slug=?`).get(slug);
  assert.equal(S.of(row(mine[0]), mk).key, 'in', 'an invited maker\'s graded picture with a full file is in the house\'s Wander');
  { const s = S.of(row(mine[3]), mk); assert.equal(s.key, 'grade'); assert.ok(/not graded yet/.test(s.line) && s.page && !s.wander && s.discover, 'an ungraded picture: on her page, in Discover\'s walks, not yet in Wander, and why'); }
  { const s = S.of(row(mine[4]), mk); assert.equal(s.key, 'size'); assert.ok(/600 px on the long side/.test(s.line) && /Send the full file/.test(s.next.t), 'a small file says its size and what the walls need'); }
  db.prepare("UPDATE works SET wall='off' WHERE slug=?").run(mine[2]); assert.equal(S.of(row(mine[2]), mk).key, 'house', 'the house\'s own hand is said as the house\'s'); db.prepare("UPDATE works SET wall=NULL WHERE slug=?").run(mine[2]);
  db.prepare("UPDATE works SET zone='mature' WHERE slug=?").run(mine[1]); assert.equal(S.of(row(mine[1]), mk).key, 'mature'); db.prepare("UPDATE works SET zone='all' WHERE slug=?").run(mine[1]);
  assert.equal(S.of(row(mine[0]), { ...mk, kind: 'institution' }), null, 'a museum is not told this; its wall is another matter');
  { const W = S.whole(mk); assert.deepEqual([W.state, W.page, W.wander, W.vault], ['wander', 5, 3, 0], 'her work as a whole, counted by the database'); }
  // The first pass of the chore marks what already hangs there and tells no one.
  { const e = S.enter(); assert.ok(e.first && e.marked === 3 && e.told === 0, 'work already in Wander is marked, and nobody is told about it: ' + JSON.stringify(e)); }

  // State one: nothing on view. A maker opens her own museum and brings four pictures in.
  let r = await fetch(base + '/join'); let t = await r.text();
  const ana = jarOf(); r = await form(ana, '/record', { name: 'Ana Open', email: 'ana@example.com', adult: '1', t: (t.match(/name="t" value="([^"]+)"/) || [])[1] });
  const am = db.prepare("SELECT * FROM makers WHERE email='ana@example.com'").get(); assert.equal(am.door, 'record');
  t = await (await ana('/account')).text(); assert.equal(panelOf(t), '', 'with nothing held the studio says nothing here (the first steps speak)');
  const slugs = [];
  for (let i = 0; i < 4; i++) { const fd = new FormData(); fd.append('file', new Blob([await pic()], { type: 'image/jpeg' }), `ana-${i}.jpg`); fd.append('place', 'Lisbon'); const j = await (await ana('/account/works/one', { method: 'POST', body: fd })).json(); assert.ok(j.ok, JSON.stringify(j)); slugs.push(j.slug); }
  t = await (await ana('/account')).text(); let P = text(panelOf(t));
  assert.ok(/Where your work stands/.test(P) && /4 in the vault, private/.test(P) && /0 on your page/.test(P) && /None yet in the house's Wander/.test(P) && /Nothing is on view yet\./.test(P) && /Publish from the Library/.test(P), 'not on view: ' + P);
  assert.ok(new RegExp(`id="w-${slugs[0]}"[\\s\\S]{0,2500}?class="wis-w"[^>]*>In the vault<`).test(t), 'each row says it');
  let lib = await (await ana('/account/table.json')).json(); assert.ok(lib.works.every(w => w.stand && w.stand.k === 'vault'), 'the Library carries it for each picture');

  // State two: on her page only. She publishes two; the answer repaints each tile with where it now stands.
  let j = await (await form(ana, '/account/works/batch', { slugs: slugs.slice(0, 2).join(','), do: 'publish', attest: '1', json: '1' })).json();
  assert.ok(j.ok && j.works.length === 2 && j.works.every(w => w.status === 'public' && w.stand && w.stand.k === 'hall'), 'published: ' + JSON.stringify(j));
  assert.ok(/Not yet in the house's Wander: it enters once someone collects it, a curator hangs it on a public wall, or two people call Bravo, and you have graded it three stars or more\./.test(j.works[0].stand.line.replace(/’/g, "'")), 'the one reason, whole: ' + j.works[0].stand.line);
  t = await (await ana('/account')).text(); P = text(panelOf(t));
  assert.ok(/2 in the vault, private/.test(P) && /2 on your page/.test(P) && /None yet in the house's Wander/.test(P) && /one at a time: each once someone collects it, a curator hangs it on a public wall, or two people call Bravo/.test(P) && /Your page/.test(P), 'on her page only: ' + P);
  assert.ok(!/score|rank|better|other makers|\bof \d+ makers/i.test(P), 'never a score, a rank or a comparison');
  // Her own grade alone does not bring a picture from her own museum in: the standard as it is, said plainly.
  await form(ana, '/account/works/' + slugs[0] + '/stars', { n: '5' });
  { const s = S.of(row(slugs[0]), am); assert.equal(s.key, 'hall'); assert.ok(!/and you have graded/.test(s.line), 'graded now, the hall is the reason left'); }
  assert.deepEqual(S.enter(), { marked: 0, told: 0 }, 'nothing entered, nobody told');
  t = await (await ana('/account/works/' + slugs[0])).text(); assert.ok(/<section class="wis wis-one" id="stands"><h2>Where it stands<\/h2>/.test(t) && /Not yet in the house’s Wander/.test(t), 'the picture\'s own record says it');
  // A picture she keeps back is said to be kept back by her, never judged.
  r = await form(ana, '/account/hang/keep', { slug: slugs[3], on: '1' });
  lib = await (await ana('/account/table.json')).json(); { const w = lib.works.find(x => x.slug === slugs[3]); assert.ok(w.stand.k === 'kept' && /^Kept back by you\./.test(w.stand.line), 'kept back by her: ' + JSON.stringify(w.stand)); }

  // State three: in the house's Wander. The picture earns the hall (here by the house's hand); the chore finds it, marks it, tells her once.
  db.prepare("UPDATE works SET hall=1, hall_why='house' WHERE slug=?").run(slugs[0]);
  { const e = S.enter(); assert.deepEqual(e, { marked: 1, told: 1 }, 'entered: ' + JSON.stringify(e)); }
  await new Promise(z => setTimeout(z, 100));
  const notes = db.prepare("SELECT title, href, read_at FROM notices WHERE maker_id=? AND kind='wander'").all(am.id);
  assert.ok(notes.length === 1 && /is now in the house’s Wander$/.test(notes[0].title) && notes[0].href === '/account#stands' && !notes[0].read_at, 'one notice in the bell: ' + JSON.stringify(notes));
  assert.deepEqual(S.enter(), { marked: 0, told: 0 }, 'told once: the next pass finds nothing');
  // The Studio looking at her studio does not spend her word.
  const house = jarOf(); await form(house, '/studio/login', { password: 'pw' }); t = await (await house('/account?maker=' + am.handle)).text();
  if (/Where your work stands/.test(t)) assert.ok(!/class="wis-new"/.test(t), 'the Studio looking does not see or spend the word');
  t = await (await ana('/account')).text(); P = text(panelOf(t));
  assert.ok(/class="wis-new" role="status">[^<]+is now in the house’s Wander</.test(t), 'the studio says it');
  assert.ok(/1 in the house's Wander/.test(P) && /2 on your page/.test(P) && /The rest of what is on view says its own reason/.test(P), 'in the house\'s Wander: ' + P);
  assert.ok(new RegExp(`id="w-${slugs[0]}"[\\s\\S]{0,2500}?class="wis-w"[^>]*>On your page · in Wander<`).test(t), 'its row says so');
  t = await (await ana('/account')).text(); assert.ok(!/class="wis-new"/.test(t), 'and says it once');
  // Taken down and hung again, she is not told a second time.
  db.prepare("UPDATE works SET status='hidden' WHERE slug=?").run(slugs[0]); db.prepare("UPDATE works SET status='held' WHERE slug=?").run(slugs[0]);
  assert.deepEqual(S.enter(), { marked: 0, told: 0 }, 'a picture enters once');
  // The open Wander itself agrees with what she was told (the standard, untouched).
  { const edit = app.locals.editSql('w'); const inw = db.prepare(`SELECT w.slug FROM works w WHERE w.status='held'${edit}`).all().map(x => x.slug); assert.ok(inw.includes(slugs[0]) && !inw.includes(slugs[1]) && !inw.includes(mine[3]) && !inw.includes(mine[4]), 'what the statement says is what the open Wander draws'); }

  srv.close(); console.log('ok: a maker is told where her work stands, picture by picture, and once when one enters the house\'s Wander');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
