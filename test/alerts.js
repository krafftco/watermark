// The house's alarms (#362; Will, 7 Dec: "how do we make it where I don't get spammed... I still need to answer
// emails from regular people"). One standing fault was told every hour, 24 letters a day, to the letterbox.
//   1. ALERT_EMAIL is where alarms go; unset, the letterbox as before.
//   2. The same faults are told once a day; a changed set is told within the hour; a number that moves is not a change.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os');
const ADDR = require('../src/address');
delete process.env.ALERT_EMAIL; process.env.HOUSE_EMAIL = 'house@example.com';
assert.strictEqual(ADDR.alerts(), 'house@example.com', 'unset: alarms go to the letterbox');
process.env.ALERT_EMAIL = 'alerts@example.com';
assert.strictEqual(ADDR.alerts(), 'alerts@example.com', 'set: alarms have their own address'); assert.strictEqual(ADDR.email(), 'house@example.com', 'and the letterbox is still the letterbox');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-alerts-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'alerts', noTimers: true, vaultNow: true });
  const { db } = app.locals; const D = app.locals.digest; assert(D && D.alarm, 'the digest is there');
  const ago = h => db.prepare("INSERT INTO settings (k, v) VALUES ('alarm_at', ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(String(Date.now() - h * 3600e3));
  const fault = (kind, message) => { process.faults = { ...(process.faults || {}), last: { at: new Date().toISOString(), kind, message } }; };
  const sent = async () => { const w = await D.alarm(); return !!(w && w.length); };
  const quiet = console.log; console.log = () => {};
  try {
    fault('crash', 'the cellar door, try 1');
    assert.strictEqual(await sent(), true, 'a fault is told');
    assert.strictEqual(await sent(), false, 'not twice in an hour');
    ago(2); fault('crash', 'the cellar door, try 2');
    assert.strictEqual(await sent(), false, 'the same fault two hours on is not told again (it was, every hour)');
    ago(2); fault('timeout', 'the kitchen');
    assert.strictEqual(await sent(), true, 'a different fault is told within the hour');
    ago(25); fault('timeout', 'the kitchen');
    assert.strictEqual(await sent(), true, 'the same fault a day on is told again');
  } finally { console.log = quiet; }
  console.log('alerts: hold'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
