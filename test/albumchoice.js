process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-chc-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'chc', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  const log = () => app.locals.mailLog || []; let mark = 0; const sent = { get list() { return log().slice(mark); } }; const clear = () => { mark = log().length; };
  const jar = {}; const go = (p, o = {}) => fetch(base + p, { redirect: 'manual', ...o, headers: { origin: base, accept: 'text/html', cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(o.headers || {}) } }).then(r => { for (const c of (r.headers.getSetCookie ? r.headers.getSetCookie() : [])) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); } return r; });
  const form = o => { const b = new URLSearchParams(); for (const [k, v] of Object.entries(o)) [].concat(v).forEach(x => b.append(k, x)); return { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: b.toString() }; };
  await go('/studio/login', form({ password: 'pw' })); await go('/studio/accounts', form({ name: 'Mira Kell', email: 'mira@example.com' })); const mk = db.prepare("SELECT * FROM makers WHERE email='mira@example.com'").get(); await go('/account?maker=' + mk.handle);
  const slugs = []; for (let i = 0; i < 6; i++) { const f = path.join(dir, `a${i}.jpg`); await sharp({ create: { width: 900, height: 600, channels: 3, background: { r: 30 + i * 30, g: 110, b: 180 } } }).jpeg().toFile(f); const w = await app.locals.registerWork({ file: f, title: `Frame ${i}`, originalName: `a${i}.jpg`, makerId: mk.id }); db.prepare("UPDATE works SET status='held' WHERE slug=?").run(w.slug); slugs.push(w.slug); }
  // A visitor with their own cookies (the heart is theirs).
  const vj = {}; const vis = (p, o = {}) => fetch(base + p, { redirect: 'manual', ...o, headers: { origin: base, accept: 'text/html', cookie: Object.entries(vj).map(([k, v]) => `${k}=${v}`).join('; '), ...(o.headers || {}) } }).then(r => { for (const c of (r.headers.getSetCookie ? r.headers.getSetCookie() : [])) { const [kv] = c.split(';'); const i = kv.indexOf('='); vj[kv.slice(0, i)] = kv.slice(i + 1); } return r; });
  let r = await go('/account/deliveries', form({ title: 'The office', client: 'Glenn', email: 'glenn@example.com', days: '0', size: 'large', terms: 'proofs', works: slugs })); assert([302, 303].includes(r.status));
  let d = db.prepare("SELECT * FROM deliveries WHERE title='The office'").get(); await go('/account/deliveries/' + d.id); d = db.prepare('SELECT * FROM deliveries WHERE id=?').get(d.id);
  const lics = () => db.prepare("SELECT COUNT(*) n FROM licenses WHERE status IN ('active','awaiting_payment')").get().n; const lic0 = lics(); const paid = () => db.prepare("SELECT COUNT(*) n FROM ledger WHERE type LIKE 'license.paid%' OR type='license.granted' OR type='license.checkout'").get().n; const paid0 = paid();
  for (const b of [`/deliver/${d.token}`, `/a/${d.share_token}`]) {
    for (const k of Object.keys(vj)) delete vj[k]; db.exec('DELETE FROM delivery_asks'); clear();
    // 1. The album offers it; with nothing chosen the page says so and there is nothing to send.
    let t = await (await vis(b)).text(); assert(new RegExp(`href="${b}/choice"`).test(t) && /title="Ask to license the photographs you marked/.test(t), b + ': the way to the choice');
    t = await (await vis(`${b}/choice`)).text(); assert(/Nothing is chosen yet/.test(t) && !/<form/.test(t), 'nothing chosen: no form');
    r = await vis(`${b}/choice`, form({ name: 'Glenn', email: 'glenn@example.com', use: 'commercial' })); assert.strictEqual(r.status, 303); assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM delivery_asks').get().n, 0, 'nothing chosen: nothing kept');
    // 2. Three hearts: the three are shown, each working use with the maker's listed fee, and the sum.
    for (const s of slugs.slice(0, 3)) { r = await vis(`${b}/${s}/heart`, { method: 'POST' }); assert.strictEqual(r.status, 200); }
    t = await (await vis(`${b}/choice`)).text(); assert(/3 photographs, marked with your heart/.test(t) && (t.match(/<li><img src="\/img\//g) || []).length === 3, 'the three');
    assert(/<b>In a story<\/b>[^]*?\$350 a photograph, a year/.test(t) && /<b>For a company<\/b>[^]*?\$750 a photograph, a year/.test(t) && /<b>Before an audience<\/b>[^]*?\$2,500 a photograph/.test(t) && /Something else/.test(t), 'the uses and their listed fees');
    assert(/listed fee: \$1,050 for all 3\./.test(t) && /Nothing is charged here/.test(t), 'the sum at the first use, and no charge'); assert(!/Collect|On a wall|Delivered/.test(t.match(/<fieldset[^]*?<\/fieldset>/)[0]), 'only working uses');
    // 3. A name and a true address are needed.
    r = await vis(`${b}/choice`, form({ name: '', email: 'glenn@example.com', use: 'commercial' })); assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM delivery_asks').get().n, 0);
    r = await vis(`${b}/choice`, form({ name: 'Glenn', email: 'nope', use: 'commercial' })); assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM delivery_asks').get().n, 0);
    // 4. Asked: one request kept, one letter to the maker with the three and the sum; nothing licensed, nothing charged.
    r = await vis(`${b}/choice`, form({ name: 'Glenn Lo', email: 'Glenn@Example.com', company: 'Natora', use: 'commercial', note: 'The website, a year' })); assert.strictEqual(r.status, 303); assert(/choice\?sent=1$/.test(r.headers.get('location')));
    const a = db.prepare('SELECT * FROM delivery_asks').all(); assert.strictEqual(a.length, 1); assert(a[0].n === 3 && a[0].use_key === 'commercial' && a[0].each_cents === 75000 && a[0].email === 'glenn@example.com' && a[0].company === 'Natora', JSON.stringify(a[0]));
    assert.deepStrictEqual(JSON.parse(a[0].slugs).sort(), slugs.slice(0, 3).sort());
    const ml = sent.list.filter(x => x.to === 'mira@example.com'); assert.strictEqual(ml.length, 1, 'one letter, not three'); assert(/Glenn Lo asks to license 3 photographs from The office/.test(ml[0].subject) && /\$750 each\): \$2,250/.test(ml[0].text) && /Nothing has been charged/.test(ml[0].text) && slugs.slice(0, 3).every(s => ml[0].text.includes(`/account/works/${s}`)), ml[0].text);
    assert.strictEqual(lics(), lic0, 'no license is made'); assert.strictEqual(paid(), paid0, 'no money, no grant, no checkout on the register');
    t = await (await vis(`${b}/choice?sent=1`)).text(); assert(/Asked\./.test(t) && /Nothing has been charged/.test(t));
    // "Something else" carries no fee. The same address cannot send it over and over.
    r = await vis(`${b}/choice`, form({ name: 'Glenn Lo', email: 'glenn@example.com', use: 'nonsense' })); const o = db.prepare('SELECT * FROM delivery_asks ORDER BY id DESC').get(); assert(o.use_key === 'other' && o.each_cents == null);
    await vis(`${b}/choice`, form({ name: 'Glenn Lo', email: 'glenn@example.com', use: 'editorial' })); await vis(`${b}/choice`, form({ name: 'Glenn Lo', email: 'glenn@example.com', use: 'editorial' })); assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM delivery_asks').get().n, 3, 'three in ten minutes, then no more');
    // The single ask shows the fees and the way to ask for many.
    t = await (await vis(`${b}/${slugs[0]}/ask`)).text(); assert(/class="chc-fees"/.test(t) && /\$750 a photograph/.test(t) && new RegExp(`href="${b}/choice"`).test(t), 'the single ask shows the fees');
  }
  // 5. The desk keeps it: who, how many, the use, the sum; marked answered by the maker only.
  let t = await (await go(`/account/deliveries/${d.id}`)).text(); assert(/id="asks">Asked for <span>3 to answer/.test(t) && /<b>Glenn Lo<\/b> of Natora · 3 photographs · For a company · \$2,250 at your listed fee/.test(t) && /The website, a year/.test(t), 'the desk keeps it');
  const first = db.prepare("SELECT id FROM delivery_asks WHERE use_key='commercial'").get().id; r = await vis(`/account/deliveries/${d.id}/asks/${first}/answered`, { method: 'POST' }); assert.strictEqual(r.status, 401, 'only the maker');
  r = await go(`/account/deliveries/${d.id}/asks/${first}/answered`, { method: 'POST' }); assert.strictEqual(r.status, 303); t = await (await go(`/account/deliveries/${d.id}`)).text(); assert(/Asked for <span>2 to answer/.test(t) && /class="dvd-ask-done"/.test(t));
  // 5a. The desk is in the order of the work (docs/DESIGN.md, Forms and desks): what was asked, the photographs, then how the
  // album is set, each setting folded to one line that says how it stands; a setting that does not apply is not shown.
  { const x = await (await go(`/account/deliveries/${d.id}`)).text(); const at = k => x.indexOf(k); assert(at('id="asks"') > 0 && at('id="asks"') < at('id="photographs"') && at('id="photographs"') < at('How it is set') && at('How it is set') < at('id="terms"'), 'asked, the photographs, then the settings');
    assert.strictEqual((x.match(/<details class="dvd-set">/g) || []).length, 3, 'three settings, folded'); assert(!/<details class="dvd-set" open/.test(x));
    assert(/id="terms">What it is <span>For them to look and choose</.test(x), 'says how it stands'); assert(/id="door">Who can see it <span>Anyone with the link</.test(x));
    assert(/class="grp-keep" data-keep hidden/.test(x), 'the term of personal use is not asked of an album that gives none'); }
  // 5c. The Studio page (the desk walk): the maker's own work is under their name; what waits is said first and counts the
  // choices from albums; on a phone the holdings table gives way to the Library, one press from being shown.
  { const x = await (await go('/account')).text(); const at = k => x.indexOf(k); assert((x.match(/<nav class="dk2-strip"[^]*?<\/nav>/) || [''])[0].split('<img ').length - 1 === 6, 'six of her photographs on the desk');
    assert(at('class="dk2-strip"') > 0 && at('class="dk2-strip"') < at('aria-label="The desk"'), 'the work before the figures'); assert(/<b>Answer<\/b><span>2 requests waiting<\/span>/.test(x), 'the two choices are counted as waiting');
    if (at('aria-label="First steps"') > 0) assert(at('aria-label="The desk"') < at('aria-label="First steps"'), 'someone is waiting: the desk comes before the first steps');
    assert(/class="hd-fold-bar"><a class="buy-btn" href="\/account\/table">Open the Library<\/a>/.test(x) && /data-hd-fold/.test(x), 'the holdings fold on a phone'); }
  // 5b. The maker's Requests: the photographs of a look-and-choose album do not wait there (nobody asked for them);
  // each choice still to answer is one row, with the sum; the count says two.
  t = await (await go('/account/requests')).text(); assert(!/Delivered · Glenn/.test(t), 'a shown photograph is not a request'); assert(/<dt>Waiting<\/dt><dd>2<\/dd>/.test(t), 'two choices wait: ' + (t.match(/<dt>Waiting<\/dt><dd>\d+/) || [''])[0]);
  assert(new RegExp(`class="rq rq-set" href="/account/deliveries/${d.id}#asks"`).test(t) && /3 photographs from The office/.test(t) && /\$1,050<i>at your listed fee/.test(t) && /Answer the choice/.test(t), 'the choice, as one row');
  assert.strictEqual(db.prepare("SELECT COUNT(*) n FROM licenses WHERE status='requested'").get().n, 0); assert.strictEqual(db.prepare("SELECT COUNT(*) n FROM licenses WHERE status='proof'").get().n, 6);
  // An album made before this (its photographs kept as 'requested') is mended when the house next starts; a true request is left alone.
  db.prepare("UPDATE licenses SET status='requested' WHERE status='proof'").run(); const real = db.prepare("SELECT ref FROM licenses LIMIT 1").get().ref; db.prepare("UPDATE licenses SET intended_use='The website', price_cents=NULL WHERE ref=?").run(real);
  { const app2 = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'chc', noTimers: true, vaultNow: true }); const n = app2.locals.db.prepare("SELECT status, COUNT(*) n FROM licenses GROUP BY status").all(); assert.deepStrictEqual(Object.fromEntries(n.map(x => [x.status, x.n])), { proof: 5, requested: 1 }, JSON.stringify(n)); }
  // 6. An album to keep that does not take requests has no choice page... and a private album's stranger is refused.
  await go(`/account/deliveries/${d.id}/door`, form({ door: 'invited' })); r = await fetch(`${base}/a/${d.share_token}/choice`, { redirect: 'manual' }); assert.strictEqual(r.status, 403, 'a stranger at a private door: ' + r.status);
  srv.close(); console.log('the choice: ok'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
