// The tear sheet and the checklist (5 Dec): a work, or a group, set as a PDF from its record; the maker's own only.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp'); const zlib = require('zlib');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-sheet-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'sheet', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  const maker = (h, n) => { db.prepare("INSERT INTO makers (handle, name, email, kind, joined_at, door) VALUES (?,?,?,'maker',datetime('now'),'house')").run(h, n, `${h}@example.com`); return db.prepare('SELECT * FROM makers WHERE handle=?').get(h); };
  const mk = maker('mira-kell', 'Mira Kell'), other = maker('teo-marsh', 'Teo Marsh'); const slugs = [];
  const work = async (m, i) => { const f = path.join(dir, `${m.handle}${i}.jpg`); await sharp({ create: { width: 1500, height: 1000, channels: 3, background: { r: 40 + i * 30, g: 110, b: 180 } } }).jpeg().toFile(f); const w = await app.locals.registerWork({ file: f, title: `Frame ${i}.`, place: 'Lisbon', originalName: `${m.handle}${i}.jpg`, makerId: m.id }); db.prepare("UPDATE works SET status='held', taken_at=? WHERE slug=?").run(`202${i}-05-01 10:00:00`, w.slug); return w.slug; };
  for (let i = 0; i < 3; i++) slugs.push(await work(mk, i));
  const theirs = await work(other, 5);
  db.prepare("UPDATE works SET medium='Gelatin silver print', edition_size=12 WHERE slug=?").run(slugs[0]);
  const jar = {}; const go = (p, o = {}) => fetch(base + p, { redirect: 'manual', ...o, headers: { origin: base, accept: 'text/html', cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(o.headers || {}) } }).then(r => { for (const c of (r.headers.getSetCookie ? r.headers.getSetCookie() : [])) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); } return r; });
  // The words of a PDF: its streams inflated, the hex strings pdfkit writes turned back to text.
  const words = buf => { let out = ''; const s = buf.toString('latin1'); const re = /stream\r?\n/g; let m; while ((m = re.exec(s))) { const end = s.indexOf('endstream', m.index); if (end < 0) break; let body; try { body = zlib.inflateSync(Buffer.from(s.slice(m.index + m[0].length, end), 'latin1')).toString('latin1'); } catch (e) { continue; } for (const h of body.matchAll(/<([0-9a-fA-F]+)>/g)) out += Buffer.from(h[1], 'hex').toString('latin1'); out += ' '; } return out.replace(/\s+/g, ' '); };
  const pages = buf => (buf.toString('latin1').match(/\/Type \/Page\b/g) || []).length;

  // A stranger is sent to the door, with nothing set.
  let r = await go(`/account/sheet.pdf?slugs=${slugs[0]}`); assert([302, 303].includes(r.status) && /\/signin/.test(r.headers.get('location')), 'a stranger is sent to sign in');

  await go('/studio/login', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'password=pw' }); await go('/account?maker=mira-kell');

  // One work: the tear sheet, one page, the caption in the trade's order, from the record alone.
  r = await go(`/account/sheet.pdf?slugs=${slugs[0]}`); assert.strictEqual(r.status, 200); assert.strictEqual(r.headers.get('content-type'), 'application/pdf'); assert(/private/.test(r.headers.get('cache-control')));
  let buf = Buffer.from(await r.arrayBuffer()); assert(buf.slice(0, 5).toString() === '%PDF-', 'a PDF'); assert.strictEqual(pages(buf), 1, 'one work, one page'); assert(/\/Subtype \/Image/.test(buf.toString('latin1')), 'the picture is on the page');
  if (process.env.SHEET_OUT) fs.writeFileSync(path.join(process.env.SHEET_OUT, 'sheet.pdf'), buf);
  let t = words(buf); const w0 = db.prepare('SELECT accession FROM works WHERE slug=?').get(slugs[0]);
  for (const x of ['Mira Kell', 'Frame 0', '2020', 'Gelatin silver print', 'Edition of 12', 'Lisbon', `localhost/w/${slugs[0]}`, 'localhost/commission?to=mira-kell']) assert(t.includes(x), 'the sheet says ' + x + ' :: ' + t.slice(0, 400));
  if (w0.accession) assert(t.includes(w0.accession), 'the register number');
  assert(t.indexOf('Mira Kell') < t.indexOf('Frame 0') && t.indexOf('Frame 0') < t.indexOf('Gelatin silver print') && t.indexOf('Gelatin silver print') < t.indexOf('Edition of 12'), 'artist, title and year, medium, edition');
  assert(!/Frame 0\./.test(t) && !/\$|price/i.test(t), 'no full stop after the title, and no price');
  // A part not on the record is left out.
  r = await go(`/account/sheet.pdf?slugs=${slugs[1]}`); t = words(Buffer.from(await r.arrayBuffer())); assert(t.includes('Frame 1') && !/Edition of|Gelatin/.test(t), 'no medium, no edition: none written');

  // Several: a checklist, numbered, oldest made first.
  r = await go(`/account/sheet.pdf?slugs=${[slugs[2], slugs[0], slugs[1]].join(',')}`); assert.strictEqual(r.status, 200); buf = Buffer.from(await r.arrayBuffer()); t = words(buf); if (process.env.SHEET_OUT) fs.writeFileSync(path.join(process.env.SHEET_OUT, 'checklist.pdf'), buf);
  assert(/CHECKLIST/.test(t) && /3 WORKS/.test(t), 'a checklist of three :: ' + t.slice(0, 300)); assert(t.indexOf('Frame 0') < t.indexOf('Frame 1') && t.indexOf('Frame 1') < t.indexOf('Frame 2'), 'in the order made');
  assert((buf.toString('latin1').match(/\/Subtype \/Image/g) || []).length >= 3, 'a small picture for each');

  // Another maker's work is never set; alone, it answers with nothing.
  r = await go(`/account/sheet.pdf?slugs=${theirs}`); assert([302, 303].includes(r.status) && /\/account\/table/.test(r.headers.get('location')), 'another maker’s work: nothing set');
  r = await go(`/account/sheet.pdf?slugs=${slugs[0]},${theirs}`); t = words(Buffer.from(await r.arrayBuffer())); assert(t.includes('Frame 0') && !t.includes('Frame 5') && !t.includes('Teo Marsh'), 'only the maker’s own');

  // A series, in its own order.
  r = await go('/account/series/add', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `to=new&title=Low+Water&slugs=${slugs.join(',')}` }); assert.strictEqual(r.status, 303);
  const s = db.prepare("SELECT * FROM maker_series WHERE title='Low Water'").get(); const id = sl => db.prepare('SELECT id FROM works WHERE slug=?').get(sl).id;
  db.prepare('UPDATE maker_series_works SET pos=? WHERE series_id=? AND work_id=?').run(0, s.id, id(slugs[2])); db.prepare('UPDATE maker_series_works SET pos=? WHERE series_id=? AND work_id=?').run(1, s.id, id(slugs[0])); db.prepare('UPDATE maker_series_works SET pos=? WHERE series_id=? AND work_id=?').run(2, s.id, id(slugs[1]));
  r = await go(`/account/series/${s.slug}`); assert((await r.text()).includes(`/account/series/${s.slug}/checklist.pdf`), 'the series page offers its checklist');
  r = await go(`/account/series/${s.slug}/checklist.pdf`); assert.strictEqual(r.status, 200); t = words(Buffer.from(await r.arrayBuffer()));
  assert(/LOW WATER/.test(t) && t.indexOf('Frame 2') < t.indexOf('Frame 0') && t.indexOf('Frame 0') < t.indexOf('Frame 1'), 'the series’ own order, under its name :: ' + t.slice(0, 300));
  r = await go('/account/series/no-such/checklist.pdf'); assert([302, 303].includes(r.status), 'no such series: nothing set');

  // The Library's menu carries the two papers.
  const js = fs.readFileSync(path.join(__dirname, '../public/table.js'), 'utf8'); assert(js.includes("'Tear sheet (PDF)'") && js.includes('/account/sheet.pdf?slugs='), 'the menu offers them');
  srv.close(); console.log('tear sheet: holds'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
