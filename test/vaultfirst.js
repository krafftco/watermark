// The vault first (2 Dec, #290): three originals were lost because a record was made while its only copy sat on a box
// without a disk, and the box restarted. (1) With a bucket, the original is in the bucket before the record exists, with
// no setting asked of the host. (2) A loss is written to the log once, not every pass. (3) Waiting can still be asked for
// by name. (4) An import that meets its own lost work fetches the file again and it comes home; a different file is refused.
process.env.NODE_ENV = 'test'; delete process.env.VAULT_NOW; delete process.env.VAULT_LATER;
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { createApp } = require('../src/app');
const bucket = () => { const objs = {}; return { objs, store: { kind: 's3', async put(k, f) { objs[k] = fs.readFileSync(f); }, async get(k) { return objs[k] || null; }, async size(k) { return objs[k] ? objs[k].length : null; }, async del(k) { delete objs[k]; }, async list() { return Object.keys(objs); } } }; };
(async () => {
  const pic = async (dir, name, r) => { const f = path.join(dir, name); await sharp({ create: { width: 900, height: 600, channels: 3, background: { r, g: 110, b: 140 } } }).jpeg().toFile(f); return f; };
  // 1. No setting: the bucket has it before the record is made.
  let dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-vf-')); let B = bucket();
  let app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'vf', noTimers: true, store: B.store });
  let w = await app.locals.registerWork({ file: await pic(dir, 'a.jpg', 40), title: 'First', originalName: 'a.jpg' });
  assert.equal(w.vaulted, 1, 'held in the vault at once'); assert.ok(B.objs['originals/' + w.original_file], 'in the bucket before anything else');
  // 2. A loss is said once.
  app.locals.db.prepare('UPDATE works SET vaulted=0, vault_on=NULL WHERE id=?').run(w.id); delete B.objs['originals/' + w.original_file]; fs.unlinkSync(path.join(dir, 'originals', w.original_file));
  const said = []; const err = console.error; console.error = (...a) => { said.push(a.join(' ')); };
  for (let i = 0; i < 3; i++) await app.locals.vaultPending(); console.error = err;
  assert.equal(said.filter(x => /unvaulted original missing on disk/.test(x)).length, 1, 'once, not every pass: ' + said.length);
  assert.equal(app.locals.db.prepare('SELECT status FROM works WHERE id=?').get(w.id).status, 'restoring', 'off view for it');
  // 4. An import that meets its own lost work: the same file comes home; another file is refused and no second record is made.
  {
    const dir4 = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-vf-')); const B4 = bucket();
    const app4 = createApp({ dataDir: dir4, base: 'http://localhost', adminPassword: 'pw', secret: 'vf4', noTimers: true, store: B4.store }); const db4 = app4.locals.db, I = app4.locals.iiif;
    const mk = db4.prepare('SELECT id FROM makers ORDER BY id LIMIT 1').get(); const job = { id: 1, maker_id: mk.id, show: 1 };
    const src = await pic(dir4, 'src.jpg', 150); const keep = path.join(dir4, 'keep.jpg'); fs.copyFileSync(src, keep);
    const item = { id: 'https://museum.example/object/1', label: 'The Lost One', meta: [], file: keep };
    let r = await I.take(item, job); assert.ok(!r.skipped);
    let lw = db4.prepare('SELECT * FROM works WHERE source_url=?').get(item.id); assert.equal(lw.vaulted, 1);
    assert.ok((await I.take(item, job)).skipped, 'a work that is whole is skipped as before');
    db4.prepare("UPDATE works SET vaulted=0, vault_on=NULL WHERE id=?").run(lw.id); delete B4.objs['originals/' + lw.original_file]; try { fs.unlinkSync(path.join(dir4, 'originals', lw.original_file)); } catch (e) { /* not kept on disk */ }
    const q = console.error; console.error = () => {}; await app4.locals.vaultPending(); console.error = q;
    assert.equal(db4.prepare('SELECT status FROM works WHERE id=?').get(lw.id).status, 'restoring');
    const other = await pic(dir4, 'other.jpg', 200);
    await assert.rejects(I.take({ ...item, file: other }, job), /no longer the one/, 'a different file is refused');
    assert.equal(db4.prepare('SELECT COUNT(*) n FROM works WHERE source_url=?').get(item.id).n, 1, 'no second record');
    await I.take(item, job); for (let i = 0; i < 3; i++) await app4.locals.vaultPending();
    lw = db4.prepare('SELECT * FROM works WHERE id=?').get(lw.id);
    assert.equal(lw.vaulted, 1, 'home and vaulted'); assert.ok(B4.objs['originals/' + lw.original_file]); assert.notEqual(lw.status, 'restoring', 'back on view');
    assert.equal(db4.prepare('SELECT COUNT(*) n FROM works WHERE source_url=?').get(item.id).n, 1);
  }
  // 3. Waiting, asked for by name.
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-vf-')); B = bucket();
  app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'vf2', noTimers: true, store: B.store, vaultLater: true });
  w = await app.locals.registerWork({ file: await pic(dir, 'b.jpg', 90), title: 'Second', originalName: 'b.jpg' });
  assert.equal(w.vaulted, 0, 'the old way only when asked');
  console.log('ok: the vault first without a setting; a loss said once; a lost import comes home from its source; waiting only by name'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
