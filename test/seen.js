// What the house sees (Will, 2 Dec: search for the archive; he could not find his picture of the Seine). The house
// reads each photograph once and keeps plain words for finding it. Here, with a stand-in for the model: (1) a living
// maker's works are read, a museum's are not; (2) what comes back is kept as words only (no sentence, nothing long);
// (3) the Library finds a work by what is in it, in either order, and still by its title; (4) the maker reads the words
// and corrects them, and the house never writes over a maker's words; (5) the request tells the model never to say who
// anyone is, and sends no name, title or place of ours with the picture.
process.env.NODE_ENV = 'test'; process.env.ANTHROPIC_API_KEY = 'test-key-not-real';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { request } = require('playwright'); const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-seen-'));
  const asked = []; const answers = ['bridge, river, dusk, stone arches, lamplight, colour, horizontal, A very long sentence that goes on and on about how beautiful this is and should not be kept at all', 'man in a red tie, wood panelling, portrait, vertical, warm light', 'guitar, stage, black and white, spotlight'];
  const fetchImpl = async (u, o) => { if (!/api\.anthropic\.com/.test(String(u))) return fetch(u, o); const b = JSON.parse(o.body); asked.push(b); return new Response(JSON.stringify({ model: b.model, content: [{ type: 'text', text: answers[(asked.length - 1) % answers.length] }] }), { status: 200, headers: { 'content-type': 'application/json' } }); };
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'seen', noTimers: true, vaultNow: true, fetchImpl });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  db.prepare("INSERT INTO makers (handle, name, email, kind, joined_at, door) VALUES ('mk','Mira Kell','mk@example.com','maker',datetime('now'),'house')").run();
  db.prepare("INSERT INTO makers (handle, name, email, kind, joined_at, door) VALUES ('mu','A Museum','mu@example.com','institution',datetime('now'),'house')").run();
  const mk = db.prepare("SELECT * FROM makers WHERE handle='mk'").get(), mu = db.prepare("SELECT * FROM makers WHERE handle='mu'").get(); const slugs = [];
  for (let i = 0; i < 4; i++) { const f = path.join(dir, `i${i}.jpg`); await sharp({ create: { width: 1500, height: 1000, channels: 3, background: { r: 40 + i * 50, g: 100, b: 160 } } }).jpeg().toFile(f); const w = await app.locals.registerWork({ file: f, title: `JOE_${1000 + i}`, originalName: `i${i}.jpg`, makerId: i === 3 ? mu.id : mk.id }); db.prepare("UPDATE works SET status='hidden' WHERE slug=?").run(w.slug); slugs.push(w.slug); }
  const n = await app.locals.seen.fill();
  assert.strictEqual(n, 3, 'the living maker\'s three are read'); assert.strictEqual(asked.length, 3, 'and the museum\'s is not asked about');
  const rows = db.prepare('SELECT slug, seen_words AS seen, seen_by FROM works WHERE maker_id=? ORDER BY id DESC').all(mk.id);
  assert.ok(rows.every(r => r.seen && r.seen_by === 'house'));
  const bridge = rows.find(r => /bridge/.test(r.seen)); assert.ok(bridge && !/beautiful/.test(bridge.seen) && /stone arches/.test(bridge.seen), 'words are kept, a sentence is not: ' + bridge.seen);
  assert.strictEqual(db.prepare('SELECT seen_words FROM works WHERE maker_id=?').get(mu.id).seen_words, null);
  // the request: the picture and the rule, nothing of ours
  const b0 = asked[0]; assert.ok(/Never name a person/.test(b0.system) && /never say anything of race/.test(b0.system), 'the rule goes with every request');
  const sent = JSON.stringify(b0.messages); assert.ok(!/Mira|Kell|JOE_/.test(sent), 'no name or title of ours is sent'); assert.strictEqual(b0.messages[0].content[0].type, 'image');
  // the Library finds by what is in it
  const ctx = await request.newContext({ extraHTTPHeaders: { origin: base } }); await ctx.post(base + '/studio/login', { form: { password: 'pw' } }); await ctx.get(base + '/account?maker=mk');
  const get = async qs => (await ctx.get(base + '/account/table.json' + qs)).json();
  for (const o of ['', '&o=in']) {
    let r = await get('?q=bridge' + o); assert.deepStrictEqual(r.works.map(w => w.slug), [bridge.slug], 'a word of what is in it finds it' + o);
    r = await get('?q=red+tie' + o); assert.strictEqual(r.works.length, 1, 'two words, both in it' + o);
    r = await get('?q=JOE_1001' + o); assert.strictEqual(r.works.length, 1, 'and its title still finds it' + o);
    r = await get('?q=submarine' + o); assert.strictEqual(r.works.length, 0);
  }
  assert.ok((await get('')).works.every(w => typeof w.words === 'string'), 'the page carries the words for its own search');
  // the maker reads and corrects; the house never writes over a maker's words
  let pg = await ctx.get(`${base}/account/works/${bridge.slug}/seen`); let html = await pg.text(); assert.strictEqual(pg.status(), 200); assert.ok(/stone arches/.test(html) && /nobody else sees them/.test(html));
  await ctx.post(`${base}/account/works/${bridge.slug}/seen`, { form: { seen: 'The Seine, Pont Neuf, dusk' } });
  let now = db.prepare('SELECT seen_words AS seen, seen_by FROM works WHERE slug=?').get(bridge.slug); assert.deepStrictEqual(now, { seen: 'the seine, pont neuf, dusk', seen_by: 'maker' });
  await app.locals.seen.read(db.prepare('SELECT * FROM works WHERE slug=?').get(bridge.slug));
  now = db.prepare('SELECT seen_words AS seen, seen_by FROM works WHERE slug=?').get(bridge.slug); assert.strictEqual(now.seen, 'the seine, pont neuf, dusk', 'the maker\'s words stand');
  assert.strictEqual((await get('?q=seine')).works.length, 1);
  // not the maker's: no page
  const other = await request.newContext(); const no = await other.get(`${base}/account/works/${bridge.slug}/seen`, { maxRedirects: 0 }); assert.ok([302, 303].includes(no.status()), 'a stranger is sent away: ' + no.status());
  // and nothing of it is public
  db.prepare("UPDATE works SET status='held' WHERE slug=?").run(bridge.slug);
  const pub = await (await other.get(`${base}/api/v1/works/${bridge.slug}`)).text(); assert.ok(!/pont neuf/i.test(pub), 'the words are not in the public record');
  srv.close(); console.log('ok: the house reads a living maker\'s photographs into finding words; the Library finds by them; the maker corrects them; nobody is named'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
