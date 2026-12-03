// Reading the agreement (Will, 2 Dec: "the license agreement isn't pulling up when you try to license a work and you add
// things to it"). The license page shows every use the maker lists, some of them only to be asked for (the master is
// short of the size, a sitter's word is waited on); the agreement for those answered 404. It is now read for any use
// shown, with any rights added, and no price is written into one that must be asked for.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { createApp } = require('../src/app'); const K = require('../src/contract');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-agr-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'agr', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  const f = path.join(dir, 'a.jpg'); await sharp({ create: { width: 3000, height: 2000, channels: 3, background: { r: 90, g: 120, b: 150 } } }).jpeg().toFile(f);
  const w = await app.locals.registerWork({ file: f, title: 'Seine', originalName: 'a.jpg' }); db.prepare("UPDATE works SET status='held' WHERE slug=?").run(w.slug);
  const page = await (await fetch(`${base}/license/${w.slug}`)).text();
  const uses = [...page.matchAll(/name="use" value="([^"]+)"/g)].map(m => m[1]).filter(u => u !== 'print');
  assert.ok(uses.length >= 2 && /data-rt-read/.test(page), 'the page lists uses and offers the agreement to read');
  const all = K.RIGHTS.map(r => '&add=' + r.key).join('') + K.EXTRAS.map(e => '&x=' + e.key).join('');
  for (const u of uses) for (const q of ['', '&add=' + K.RIGHTS[1].key, '&x=' + K.EXTRAS[0].key, '&where=US', all]) {
    const r = await fetch(`${base}/contract/${w.slug}?frag=1&use=${u}${q}`); const t = await r.text();
    assert.strictEqual(r.status, 200, `${u}${q}: the agreement is read`); assert.ok(t.length > 800 && /<h\d|<section|<li|<p/.test(t), `${u}${q}: it has its words`);
  }
  const full = await fetch(`${base}/contract/${w.slug}?use=${uses[0]}${all}`); assert.strictEqual(full.status, 200, 'and on its own page');
  assert.strictEqual((await fetch(`${base}/contract/no-such-work?use=${uses[0]}`)).status, 404, 'a work that is not here is still not here');
  srv.close(); console.log('ok: the agreement is read for every use the license page shows, with rights added'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
