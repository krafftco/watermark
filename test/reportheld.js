// A report's slow statement is held for half an hour; a quick one is always asked again (3 Dec).
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os');
const { createApp } = require('../src/app');
(async () => {
  const app = createApp({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'wm-held-')), base: 'http://localhost', adminPassword: 'pw', secret: 'held', noTimers: true, vaultNow: true });
  const { db } = app.locals; const A = app.locals.analytics;
  // Count how often the health's whole-log count is asked, and make it slow or quick at will.
  const prep = db.prepare.bind(db); let asked = 0, slow = true;
  db.prepare = sql => { const st = prep(sql); if (!/COUNT\(\*\) n, MIN\(at\) first FROM hits/.test(sql)) return st; return { get: (...a) => { asked++; if (slow) { const t = Date.now(); while (Date.now() - t < 450) { /* a slow statement */ } } return st.get(...a); }, all: (...a) => st.all(...a) }; };
  A.healthDb(); A.healthDb(); A.healthDb(); assert.strictEqual(asked, 1, 'a slow answer is held: asked ' + asked);
  // A quick statement is never held.
  slow = false; asked = 0; let other = 0;
  const prep2 = db.prepare; db.prepare = sql => { const st = prep2(sql); if (!/FROM works WHERE status='held'/.test(sql)) return st; return { get: (...a) => { other++; return st.get(...a); }, all: (...a) => st.all(...a) }; };
  A.healthDb(); A.healthDb(); assert(other >= 2, 'a quick answer is asked each time: ' + other); assert.strictEqual(asked, 0, 'the held one is still held');
  console.log('ok: a slow report statement is held, a quick one is always fresh'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
