// The order of a work's page (6 Dec, Will: "the license stuff… should be at the top… sleek and actually converts"):
// the picture, its name, then what a person can do with it; the gestures and the record follow.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-word-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'word', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  let ck = ''; await fetch(base + '/studio/login', { method: 'POST', redirect: 'manual', headers: { origin: base, 'content-type': 'application/x-www-form-urlencoded' }, body: 'password=pw' }).then(r => { ck = r.headers.getSetCookie().map(c => c.split(';')[0]).join('; '); });
  await fetch(base + '/studio/accounts', { method: 'POST', redirect: 'manual', headers: { origin: base, cookie: ck, 'content-type': 'application/x-www-form-urlencoded' }, body: 'name=Mira+Kell&email=mira%40example.com' });
  const mk = db.prepare("SELECT * FROM makers WHERE email='mira@example.com'").get(); assert(mk, 'the maker is opened');
  const f = path.join(dir, 'a.jpg'); await sharp({ create: { width: 1500, height: 1000, channels: 3, background: { r: 60, g: 110, b: 150 } } }).jpeg().toFile(f);
  const w = await app.locals.registerWork({ file: f, title: 'Low Water', place: 'Lisbon', originalName: 'a.jpg', makerId: mk.id }); db.prepare("UPDATE works SET status='held' WHERE slug=?").run(w.slug);
  const t = await (await fetch(`${base}/w/${w.slug}`)).text(); const at = x => { const i = t.indexOf(x); assert(i >= 0, 'the page has ' + x); return i; };
  // The name, then the uses, then the gestures, then the record.
  assert(at('<h1 class="lot-t">') < at('<div class="lot-act" id="use">') && at('<div class="lot-act" id="use">') < at('<div class="uses">') && at('<div class="uses">') < at('class="ap" id="applause"'), 'what a person can do comes straight after the name, before the gestures');
  assert(at('class="ap" id="applause"') < at('<section class="lot-rec">') && at('<div class="uses">') < at('id="thanks"'), 'the gestures, the thank-you and the record follow');
  const uses = t.slice(at('<div class="uses">'), at('class="ap" id="applause"')); assert((uses.match(/<a class="use/g) || []).length >= 3 && /href="\/license\/low-water\?use=/.test(uses), 'the uses are there, each a door');
  // Less to read: the hats do not explain themselves in a paragraph; the medium and pixels are in the record's fold.
  assert(!t.includes('class="ap-why"') && !/Hat<\/b> is a nod/.test(t) && t.includes('title="A tip of the hat: I saw it. Free."'), 'the hat says what it is on the button, not in a paragraph');
  assert(at('<details class="lot-fold" id="record">') < at('<p class="lot-md">') && at('<p class="lot-md">') < at('<dl class="facts">'), 'the medium is in the record');
  const words = t.slice(at('<h1 class="lot-t">'), at('<div class="uses">')).replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length; assert(words < 20, 'nothing to read between the name and the uses: ' + words + ' words');
  // (#357, #358; a first visitor, 7 Dec) the uses are named by a heading a person can read; what each is, is not cut
  // off; nothing about the maker's years or a background stands between a stranger and the uses; the hat says its name.
  assert(/<div class="lot-act" id="use">[\s\S]{0,200}<h2>Use this work<\/h2>/.test(t) || t.includes('class="more-uses"'), 'the uses have their heading');
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'style.css'), 'utf8'); const ud = (css.match(/\.lot-act \.use \.ud\{[^}]*\}/) || [''])[0]; assert(ud && !/ellipsis|nowrap/.test(ud), 'what a use is, is read whole: ' + ud);
  assert(!t.includes('class="lfl"') && !t.includes('id="backgrounds"'), 'no life line and no background offer for a stranger');
  assert(t.includes('>Tip your hat<') && !t.includes('ap-frame') && t.includes('class="lot-hint-f"'), 'the hat is named; Frame is a plain line after the gestures, not a button among them');
  srv.close(); console.log('work order: holds'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
