// The artist's form (4 Dec): a sentence, a chosen lead, a dated statement, the facts, the lists and the doors; the same
// parts for every artist; a part left empty is not shown, and the house writes nothing in its place.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-form-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'form', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  db.prepare("INSERT INTO makers (handle, name, email, kind, joined_at, door, place) VALUES ('mira-kell','Mira Kell','mk@example.com','maker',datetime('now'),'house','Lisbon')").run();
  const mk = db.prepare("SELECT * FROM makers WHERE handle='mira-kell'").get(); const slugs = [];
  for (let i = 0; i < 4; i++) { const f = path.join(dir, `i${i}.jpg`); await sharp({ create: { width: 1800, height: 1200, channels: 3, background: { r: 40 + i * 40, g: 110, b: 190 - i * 30 } } }).jpeg().toFile(f); const w = await app.locals.registerWork({ file: f, title: `Frame ${i}`, place: 'Lisbon', originalName: `i${i}.jpg`, makerId: mk.id }); db.prepare("UPDATE works SET status=?, stars=?, curated=? WHERE slug=?").run(i === 3 ? 'hidden' : 'held', i === 0 ? 5 : 3, i === 0 ? 1 : 0, w.slug); slugs.push(w.slug); }
  const jar = {}; const go = (p, o = {}) => fetch(base + p, { redirect: 'manual', ...o, headers: { origin: base, accept: 'text/html', cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(o.headers || {}) } }).then(r => { for (const c of (r.headers.getSetCookie ? r.headers.getSetCookie() : [])) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); } return r; });
  const PHONE = { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' };
  const pub = async () => (await (await fetch(base + '/m/mira-kell?ok=1', { headers: PHONE })).text());

  // Nothing said: nothing shown, and the house writes nothing in the artist's place.
  let html = await pub();
  assert(!/class="afm"/.test(html), 'no statement, no facts beyond the place: no form'); assert(!/holds \d+ works? on Watermark/.test(html) && !/class="lede"/.test(html.slice(html.indexOf('class="mh-who"'), html.indexOf('class="mh-stats"'))), 'the house does not fill the introduction');
  assert(/class="sqh-com"><a href="\/commission\?to=mira-kell">Commission Mira<\/a>/.test(html), 'the door to commission is on the phone’s header'); assert(!/class="sqh-say"/.test(html));
  assert(new RegExp(`class="sqh-lead"><a href="[^"]*at=${slugs[0]}"`).test(html), 'the lead is the most regarded until one is chosen');

  // The artist fills the form.
  await go('/studio/login', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'password=pw' }); await go('/account?maker=mira-kell');
  let r = await go('/account/profile'); html = await r.text(); assert.strictEqual(r.status, 200); for (const f of ['name="line"', 'name="statement"', 'name="since"', 'name="cv_shows"', 'name="cv_pubs"', 'name="cv_held"']) assert(html.includes(f), 'the profile asks for ' + f);
  const long = Array.from({ length: 170 }, (_, i) => 'word' + i).join(' ');
  const fd = new FormData(); for (const [k, v] of Object.entries({ name: 'Mira Kell', place: 'Lisbon', born: '1988', born_show: '1', line: 'I photograph rivers and the towns beside them.', statement: 'The river first.\n\nThen the town. <b>No tags.</b>', since: '2011', cv_shows: '2026, Low Water, Galeria Um, Lisbon\n2024, Rivers, Porto\n\n', cv_pubs: 'Low Water (2026)', cv_held: 'A private collection, Lisbon' })) fd.append(k, v);
  r = await go('/account/profile', { method: 'POST', body: fd }); assert([302, 303].includes(r.status), 'saved: ' + r.status);
  let m = db.prepare("SELECT * FROM makers WHERE id=?").get(mk.id); assert.strictEqual(m.line, 'I photograph rivers and the towns beside them.'); assert.strictEqual(m.statement, 'The river first.\n\nThen the town. No tags.'); assert(m.statement_at, 'the statement is dated'); assert.strictEqual(m.since, 2011); assert.deepStrictEqual(JSON.parse(m.cv), { shows: ['2026, Low Water, Galeria Um, Lisbon', '2024, Rivers, Porto'], pubs: ['Low Water (2026)'], held: ['A private collection, Lisbon'] });
  const at0 = m.statement_at;

  html = await pub(); const sheet = html.slice(html.indexOf('<section class="afm"'), html.indexOf('</section>', html.indexOf('<section class="afm"')));
  assert(sheet.length > 100, 'the form is on the page'); assert(/<p class="k">Statement<\/p><p>The river first\.<\/p><p>Then the town\. No tags\.<\/p><p class="afm-by">Mira Kell, [A-Z][a-z]+ 20\d\d<\/p>/.test(sheet), 'the statement, in paragraphs, signed and dated: ' + sheet.slice(0, 400));
  assert(/<dt>Born<\/dt><dd>1988<\/dd>/.test(sheet) && /<dt>Based<\/dt><dd>Lisbon<\/dd>/.test(sheet) && /<dt>Working since<\/dt><dd>2011<\/dd>/.test(sheet), 'the facts');
  assert(/<h3>Exhibitions<\/h3><ul><li>2026, Low Water, Galeria Um, Lisbon<\/li><li>2024, Rivers, Porto<\/li><\/ul>/.test(sheet) && /<h3>Publications<\/h3>/.test(sheet) && /<h3>Collections<\/h3>/.test(sheet), 'the lists');
  assert(!/afm-doors/.test(html) && /<p class="mkc-acts"><a class="mkc-go" href="\/wander\?maker=mira-kell">/.test(html) && /<a class="fo-b mh-com" href="\/commission\?to=mira-kell">Commission Mira<\/a>/.test(html), 'the doors are in the header: wander, follow, commission');
  assert(/<p class="sqh-say">I photograph rivers and the towns beside them\.<\/p>/.test(html) && /<p class="mkc-line">I photograph rivers and the towns beside them\.<\/p>/.test(html), 'the sentence, on a phone and at a desk');
  assert(html.indexOf('class="afm"') > html.indexOf('class="mh mkc"') && html.indexOf('class="afm"') < html.indexOf('class="mkc-cat"') && html.indexOf('class="mkc-cat"') < html.indexOf('class="mkc-more"') && html.indexOf('class="mkc-more"') < html.indexOf('class="mh-stats"'), 'the header, the form, the catalogue, then the rest folded away');

  // A statement over the length is kept to its first 150 words; saving the same statement does not redate it; clearing it removes the part.
  const post = async over => { const f = new FormData(); for (const [k, v] of Object.entries({ name: 'Mira Kell', place: 'Lisbon', line: m.line, statement: m.statement, since: '2011', ...over })) f.append(k, v); return go('/account/profile', { method: 'POST', body: f }); };
  await new Promise(r2 => setTimeout(r2, 1100)); await post({}); assert.strictEqual(db.prepare('SELECT statement_at a FROM makers WHERE id=?').get(mk.id).a, at0, 'unchanged words keep their date');
  await post({ statement: long }); m = db.prepare("SELECT * FROM makers WHERE id=?").get(mk.id); assert.strictEqual(m.statement.split(/\s+/).length, 150, 'kept to 150 words'); assert.notStrictEqual(m.statement_at, at0, 'changed words are redated');
  await post({ statement: '', since: '' }); html = await pub(); assert(!/class="afm"/.test(html), 'emptied, the part is gone');

  // The lead: chosen from the Library; only a work on view, only the maker's own; and undone from the profile.
  r = await go('/account/profile/lead', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: 'slug=' + slugs[2] }); assert.deepStrictEqual(await r.json(), { ok: true, lead: slugs[2] });
  html = await pub(); assert(new RegExp(`class="sqh-lead"><a href="[^"]*at=${slugs[2]}"`).test(html), 'the phone opens with the chosen photograph'); assert(!new RegExp(`data-pgrid-sq="${slugs[2]}"`).test(html), 'and does not show it twice'); assert(new RegExp(`data-pgrid-sq="${slugs[0]}"`).test(html));
  assert(new RegExp(`class="mkc-lead"><a href="/w/${slugs[2]}"`).test(html), 'and so does the desk');
  r = await go('/account/profile/lead', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: 'slug=' + slugs[3] }); assert.strictEqual(r.status, 409, 'a work off view cannot open the page');
  r = await fetch(base + '/account/profile/lead', { method: 'POST', headers: { origin: base, 'content-type': 'application/x-www-form-urlencoded' }, body: 'slug=' + slugs[1] }); assert.strictEqual(r.status, 401, 'a stranger chooses nothing');
  await post({ lead_clear: '1' }); assert.strictEqual(db.prepare('SELECT lead_work l FROM makers WHERE id=?').get(mk.id).l, null);
  srv.close(); console.log('ok: the artist’s form is theirs: a sentence, a lead, a dated statement, the facts and the doors; empty parts are not shown'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
