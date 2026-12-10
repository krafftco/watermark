// The register's full check reads a page at a time (20 Nov: the whole register in memory ended the worker every seven
// minutes). The answer must be the one the single read gave: every entry counted, the head right, a tamper found
// wherever it sits, on a page's edge or inside one.
process.env.LEDGER_WALK_PAGE = '3'; process.env.LEDGER_PAGE = '4';
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-ledgerwalk-'));
const { createApp } = require('../src/app');
const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'ledgerwalk-secret', noTimers: true, vaultNow: true });
const db = app.locals.db, ledger = require('../src/ledger');
for (let i = 0; i < 10; i++) ledger.append(db, 'test.walk', 't' + i, { i });
const n = db.prepare('SELECT COUNT(*) n FROM ledger').get().n, head = db.prepare('SELECT hash FROM ledger ORDER BY seq DESC LIMIT 1').get().hash;
assert(n > 6, 'more than two pages');
let r = ledger.verifyAll(db);
assert.deepStrictEqual({ ok: r.ok, checked: r.checked, head: r.head }, { ok: true, checked: n, head }, 'the whole register, every page');
const seqs = db.prepare('SELECT seq FROM ledger ORDER BY seq').all().map(x => x.seq);
for (const at of [seqs[0], seqs[2], seqs[3], seqs[n - 1]]) { // first, a page's last, the next page's first, the head
  const was = db.prepare('SELECT data FROM ledger WHERE seq=?').get(at).data;
  db.prepare("UPDATE ledger SET data='{\"x\":1}' WHERE seq=?").run(at);
  r = ledger.verifyAll(db); assert.strictEqual(r.ok, false, 'tamper at ' + at); assert.strictEqual(r.broken_at, at, 'found where it is: ' + at);
  db.prepare('UPDATE ledger SET data=? WHERE seq=?').run(was, at);
}
assert.strictEqual(ledger.verifyAll(db).ok, true, 'whole again');
// (10 Dec) The open register file is the same register, a page at a time: no one read holds it all; `next` leads on
// until it is null; each page checks alone with the open checker and the pages end to end are the whole.
(async () => {
  const OV = require('../open/watermark-verify'); const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  const all = []; let url = base + '/ledger.json', pages = 0, key = null;
  while (url) { const j = await (await fetch(url)).json(); pages++; key = j.house; assert(j.entries.length <= 4, 'a page is a page: ' + j.entries.length); assert.strictEqual(j.head.hash, head, 'every page names the head');
    const pv = OV.register(j.entries, j.house); assert(pv.ok && pv.checked === j.entries.length && pv.unsigned === 0, 'a page checks alone: ' + JSON.stringify(pv)); assert.strictEqual(!!pv.page, pages > 1, 'and says when it is not the start');
    if (all.length) assert.strictEqual(j.entries[0].prev_hash, all[all.length - 1].hash, 'the last hash of one page is the first link of the next');
    all.push(...j.entries); url = j.next ? j.next.replace('http://localhost', base) : null; assert(pages < 50); }
  assert.strictEqual(all.length, n, 'every entry, once'); assert.strictEqual(pages, Math.ceil(n / 4)); const wv = OV.register(all, key); assert(wv.ok && wv.checked === n && wv.head === head && !wv.page && !wv.extract, 'joined, the whole register: ' + JSON.stringify(wv));
  const p2 = await (await fetch(base + '/ledger.json?after=' + all[3].seq)).json(); const bad = JSON.parse(JSON.stringify(p2.entries)); bad[1].data = bad[1].data + ' '; assert.strictEqual(OV.register(bad, key).ok, false, 'a changed entry in a later page is found');
  const big = await (await fetch(base + '/ledger.json?limit=100000')).json(); assert(big.entries.length <= 8, 'no one may ask for it all in one read: ' + big.entries.length);
  const none = await (await fetch(base + '/ledger.json?after=999999')).json(); assert(none.entries.length === 0 && none.next === null);
  srv.close(); console.log('ledgerwalk: ok,', n, 'entries in pages of 3; the open file in', pages, 'pages of 4');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
