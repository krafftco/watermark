// The sign-in door and addresses the house has never seen (#369, 8 Dec). A script was typing strangers' addresses into
// the form; each got a code from the house. What holds now:
//   1. a never-seen address needs the form's stamp: none, a forged one, or one a moment old is answered in words;
//   2. a person the house knows is never asked for it;
//   3. a never-seen address that uses no code is sent two in a day;
//   4. a ceiling, house-wide, on codes to never-seen addresses; then words, and people the house knows still get theirs.
process.env.NODE_ENV = 'test'; process.env.SIGNIN_NEW_PER_HOUR = '4'; process.env.SIGNIN_NEW_PER_DAY = '50';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const http = require('http');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-signindoor-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'door', noTimers: true, vaultNow: true, signinStamp: true });
  const { db } = app.locals; const srv = http.createServer(app); await new Promise(r => srv.listen(0, r)); const B = `http://127.0.0.1:${srv.address().port}`;
  let ip = 0;
  const post = (u, body) => fetch(B + u, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.9.${++ip % 250}.${ip % 199 + 1}` }, body: JSON.stringify(body) }).then(async r => ({ status: r.status, j: await r.json().catch(() => ({})) }));
  const stamp = async () => (await (await fetch(B + '/signin/stamp')).json()).st;
  const old = st => { const t = Number(st.split('.')[0]) - 3000; return `${t}.${require('crypto').createHmac('sha256', 'door').update(`signin-stamp:${t}`).digest('base64url').slice(0, 22)}`; }; // a stamp as it will be in three seconds
  const quiet = console.log, quietE = console.error; console.log = () => {}; console.error = () => {};
  try {
    // 1. the stamp
    let st = await stamp(); assert(/^\d{13}\.[\w-]{22}$/.test(st), 'the stamp is served, not taken for a one-tap link');
    let r = await post('/signin/code', { email: 'stranger1@example.com' });
    assert.strictEqual(r.status, 400); assert(r.j.stamp && /Reload/.test(r.j.why), 'no stamp: words, and the form is told why');
    r = await post('/signin/code', { email: 'stranger1@example.com', st: st.replace(/.$/, c => (c === 'a' ? 'b' : 'a')) }); assert.strictEqual(r.status, 400, 'a forged stamp');
    r = await post('/signin/code', { email: 'stranger1@example.com', st }); assert.strictEqual(r.status, 400, 'a stamp a moment old: a person takes longer to type an address');
    assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM signins').get().n, 0, 'and nothing was written or sent');
    r = await post('/signin/code', { email: 'stranger1@example.com', st: old(st) }); assert.strictEqual(r.status, 200, 'held open a moment: the code goes');
    assert.strictEqual(db.prepare('SELECT fresh FROM signins WHERE email=?').get('stranger1@example.com').fresh, 1);
    // 2. a person the house knows
    db.prepare("INSERT INTO buyers (customer, email) VALUES ('cus_known', 'known@example.com')").run();
    r = await post('/signin/code', { email: 'known@example.com' }); assert.strictEqual(r.status, 200, 'known: no stamp asked');
    assert.strictEqual(db.prepare('SELECT fresh FROM signins WHERE email=?').get('known@example.com').fresh, 0);
    // one who has used a code before is known too
    const c1 = app.locals.lastCode; r = await post('/signin/code', { email: 'stranger1@example.com', st: old(st) }); assert.strictEqual(r.status, 200);
    r = await post('/signin/verify', { email: 'stranger1@example.com', code: app.locals.lastCode.code }); assert(r.j.ok, 'they come in'); assert(c1);
    r = await post('/signin/code', { email: 'stranger1@example.com' }); assert.strictEqual(r.status, 200, 'and are not asked again');
    // 3. two in a day to an address that uses none
    db.prepare('UPDATE signins SET created_at=created_at-? WHERE fresh=1').run(2 * 3600e3); // the hour's count starts clean
    for (let i = 0; i < 2; i++) { r = await post('/signin/code', { email: 'victim@example.com', st: old(st) }); assert.strictEqual(r.status, 200); db.prepare("UPDATE signins SET created_at=created_at-? WHERE email='victim@example.com'").run(20 * 60e3); }
    r = await post('/signin/code', { email: 'victim@example.com', st: old(st) }); assert.strictEqual(r.status, 429); assert(/tomorrow/.test(r.j.why), 'the third is not sent');
    // 4. the ceiling (4 an hour here): victim's two are an hour-old-ish, so move them out of the hour
    db.prepare('UPDATE signins SET created_at=created_at-? WHERE fresh=1').run(2 * 3600e3);
    for (let i = 0; i < 4; i++) { r = await post('/signin/code', { email: `crowd${i}@example.com`, st: old(st) }); assert.strictEqual(r.status, 200, `new address ${i}`); }
    r = await post('/signin/code', { email: 'crowd9@example.com', st: old(st) }); assert.strictEqual(r.status, 429); assert(/busy/.test(r.j.why), 'the ceiling answers in words');
    r = await post('/signin/code', { email: 'known@example.com' }); assert.strictEqual(r.status, 200, 'a person the house knows still gets a code');
    // the page's script carries the stamp
    const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'signin.js'), 'utf8'), al = fs.readFileSync(path.join(__dirname, '..', 'public', 'album.js'), 'utf8');
    assert(/signin\/stamp/.test(js) && /st: st/.test(js) && /signin\/stamp/.test(al) && /st: st/.test(al), 'both forms fetch and send it');
  } finally { console.log = quiet; console.error = quietE; srv.close(); }
  console.log('signindoor: ok');
})().catch(e => { console.error(e); process.exit(1); });
