// A company's own paper, and terms agreed in conversation (12 Dec): a company sends a brief to one artist; the artist
// answers with an offer that changes the terms; the company brings its own agreement as a PDF under a name; the
// artist answers with their own version, which replaces it; the company agrees under its name; the fee is agreed;
// the house's agreement carries the agreed terms and names the paper with its fingerprint. Strangers see nothing,
// nobody agrees to their own paper, and nothing changes once the work is paid for.
process.env.NODE_ENV = 'test';
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs'); const path = require('path'); const os = require('os');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-ppr-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'ppr', noTimers: true, vaultNow: true });
  const { db } = app.locals;
  const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  db.prepare("INSERT INTO makers (handle, name, email, kind, joined_at, door) VALUES ('ari','Ari Lens','ari@example.com','maker',datetime('now'),'house')").run();
  db.prepare("INSERT INTO makers (handle, name, email, kind, joined_at, door) VALUES ('bo','Bo Other','bo@example.com','maker',datetime('now'),'house')").run();
  const ari = db.prepare("SELECT * FROM makers WHERE handle='ari'").get();
  const mkJar = () => { const jar = {}; const go = (p, o = {}) => fetch(base + p, { redirect: 'manual', ...o, headers: { origin: base, cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(o.headers || {}) } }).then(r => { for (const c of (r.headers.getSetCookie ? r.headers.getSetCookie() : [])) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); } return r; }); const form = (p, b) => go(p, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(b).toString() }); return { go, form }; };
  const client = mkJar(); const artist = mkJar(); const other = mkJar();
  await artist.form('/studio/login', { password: 'pw' }); await artist.go('/account?maker=ari');
  await other.form('/studio/login', { password: 'pw' }); await other.go('/account?maker=bo');
  const pdf = s => Buffer.from(`%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n% ${s}\ntrailer<</Root 1 0 R>>\n%%EOF\n`);
  const send = (who, url, buf, name, sign, body = '') => { const fd = new FormData(); fd.append('body', body); fd.append('sign', sign); fd.append('paper', new Blob([buf], { type: 'application/pdf' }), name); return who.go(url, { method: 'POST', body: fd }); };

  // The brief: a company, to one artist, for a company's own channels in the United States for a year.
  let r = await client.form('/brands/brief', { to: 'ari', company: 'Northfield & Co', contact: 'Dana Reed', email: 'dana@example.com', title: 'Spring portraits', body: 'Six portraits.', kinds: 'photographs', n: '6', uses: 'commercial', territory: 'us', term: '12', budget: '5000' });
  assert.strictEqual(r.status, 302);
  const b0 = db.prepare('SELECT * FROM briefs').get(); assert.ok(b0.kind === 'brand' && b0.uses === 'commercial' && b0.territory === 'us' && +b0.term === 12, JSON.stringify(b0));
  const C = `/b/${b0.token}/t/${ari.id}`, A = `/account/briefs/${b0.ref}`;
  let t = await (await client.go(`/b/${b0.token}`)).text();
  assert.ok(/Bring your own agreement/.test(t) && /The terms, if they should change/.test(t) && /does not review your paper or give legal advice/.test(t), 'the company sees both doors');

  // The artist's offer changes the terms: a campaign too, worldwide, two years.
  const q = new URLSearchParams({ body: 'For worldwide I would need this.', fee: '6000', territory: 'world', term: '24' }); q.append('uses', 'commercial'); q.append('uses', 'campaign');
  await artist.go(`${A}/say`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: q.toString() });
  const offer = db.prepare("SELECT * FROM commission_msgs WHERE kind='offer'").get(); assert.deepStrictEqual(JSON.parse(offer.deal), { uses: 'commercial,campaign', territory: 'world', term: 24, exclusive: 0 });
  t = await (await client.go(`/b/${b0.token}`)).text(); assert.ok(/For a company and Before an audience, worldwide, for 2 years, not exclusively/.test(t), 'the offer says its terms in words');

  // The company's own paper: a PDF and a name; a picture is turned away; a paper with no name is turned away.
  r = await send(client, `${C}/paper`, Buffer.from('not a pdf at all'), 'terms.pdf', 'Dana Reed'); assert.ok(/Not sent|PDF/.test(decodeURIComponent(r.headers.get('location'))), 'a file that is not a PDF is turned away');
  r = await send(client, `${C}/paper`, pdf('v1'), 'terms.pdf', ''); assert.ok(/full name/.test(decodeURIComponent(r.headers.get('location'))), 'no name, no paper');
  assert.strictEqual(db.prepare("SELECT COUNT(*) n FROM commission_msgs WHERE kind='paper'").get().n, 0);
  const v1 = pdf('Northfield standard terms v1');
  r = await send(client, `${C}/paper`, v1, 'Northfield terms.pdf', 'Dana Reed', 'Our standard terms.'); assert.strictEqual(r.status, 302);
  let p1 = db.prepare("SELECT * FROM commission_msgs WHERE kind='paper'").get(); const f1 = JSON.parse(p1.files)[0];
  assert.ok(p1.status === 'open' && p1.signer === 'Dana Reed' && f1.sha256 === crypto.createHash('sha256').update(v1).digest('hex') && f1.mime === 'application/pdf', 'kept under its fingerprint');
  // Who may read it and who may agree.
  assert.strictEqual((await artist.go(`${A}/m/${p1.id}/0`)).status, 200, 'the artist reads it');
  assert.strictEqual((await other.go(`${A}/m/${p1.id}/0`)).status, 404, 'another artist does not');
  assert.strictEqual((await client.go(`/b/wrong/t/${ari.id}/f/${p1.id}/0`)).status, 404, 'a stranger does not');
  await client.form(`${C}/paper/${p1.id}/agree`, { sign: 'Dana Reed' }); assert.strictEqual(db.prepare('SELECT status FROM commission_msgs WHERE id=?').get(p1.id).status, 'open', 'nobody agrees to their own paper');
  await artist.form(`${A}/paper/${p1.id}/agree`, { sign: '' }); assert.strictEqual(db.prepare('SELECT status FROM commission_msgs WHERE id=?').get(p1.id).status, 'open', 'not without a name');
  t = await (await artist.go(A)).text(); assert.ok(/Northfield terms\.pdf/.test(t) && /Agree to this paper/.test(t) && new RegExp(f1.sha256.slice(0, 16)).test(t), 'the artist is shown the paper, its fingerprint and the way to agree');

  // The artist answers with their own version; it replaces the open one; the company agrees.
  const v2 = pdf('Northfield terms, marked by Ari, v2');
  await send(artist, `${A}/paper`, v2, 'Northfield terms (Ari).pdf', 'Ari Lens', 'Clause 4 changed: I keep the copyright.');
  const ps = db.prepare("SELECT * FROM commission_msgs WHERE kind='paper' ORDER BY id").all(); assert.deepStrictEqual(ps.map(x => x.status), ['replaced', 'open']);
  await client.form(`${C}/paper/${ps[0].id}/agree`, { sign: 'Dana Reed' }); assert.ok(!db.prepare('SELECT paper_hash FROM briefs').get().paper_hash, 'a replaced paper cannot be agreed');
  await client.form(`${C}/paper/${ps[1].id}/agree`, { sign: 'Dana Reed' });
  let b = db.prepare('SELECT * FROM briefs').get(); const h2 = crypto.createHash('sha256').update(v2).digest('hex');
  assert.ok(b.paper_hash === h2 && b.paper_by === 'Ari Lens' && b.paper_ok === 'Dana Reed' && b.paper_name === 'Northfield terms (Ari).pdf' && b.status === 'open', 'the brief takes the agreed paper: ' + JSON.stringify(b));
  assert.ok(db.prepare("SELECT 1 FROM commission_msgs WHERE side='house' AND body LIKE 'Agreed: the paper%'").get(), 'the house says so in the room');

  // The fee is agreed: the brief takes the offer's terms and the agreement names the paper.
  await client.form(`${C}/accept/${offer.id}`, {});
  b = db.prepare('SELECT * FROM briefs').get(); assert.ok(b.status === 'chosen' && b.fee_cents === 600000 && b.uses === 'commercial,campaign' && b.territory === 'world' && +b.term === 24, 'the terms agreed are the brief’s terms: ' + JSON.stringify(b));
  const a = db.prepare('SELECT * FROM brief_answers').get(); const text = app.locals.briefs.agreement(b, a, ari);
  assert.ok(/worldwide, for 2 years/.test(text) && /10\. The parties' own paper/.test(text) && text.includes(h2) && /The House is not a party to that paper/.test(text), text);
  assert.strictEqual(b.agreement_hash, crypto.createHash('sha256').update(text).digest('hex'), 'fingerprinted as written');
  t = await (await client.go(`/b/${b0.token}`)).text(); assert.ok(/The parties&#39; own paper|The parties' own paper/.test(t) && /Pay \$/.test(t), 'the company reads it before paying');

  // A paper agreed after the fee writes the agreement again; after payment nothing moves.
  const v3 = pdf('v3, one more change');
  await send(client, `${C}/paper`, v3, 'Northfield terms v3.pdf', 'Dana Reed'); const p3 = db.prepare("SELECT * FROM commission_msgs WHERE kind='paper' AND status='open'").get();
  await artist.form(`${A}/paper/${p3.id}/agree`, { sign: 'Ari Lens' });
  b = db.prepare('SELECT * FROM briefs').get(); assert.ok(b.paper_name === 'Northfield terms v3.pdf' && b.agreement_hash === crypto.createHash('sha256').update(app.locals.briefs.agreement(b, a, ari)).digest('hex'), 'the later paper is the one named, and the fingerprint follows');
  await client.form(`/b/${b0.token}/pay`, {}); assert.strictEqual(db.prepare('SELECT status FROM briefs').get().status, 'commissioned');
  r = await send(client, `${C}/paper`, pdf('v4'), 'late.pdf', 'Dana Reed'); assert.ok(/settled/.test(decodeURIComponent(r.headers.get('location'))), 'no paper once paid');
  t = await (await client.go(`/b/${b0.token}`)).text(); assert.ok(!/Bring your own agreement/.test(t), 'and the door is gone');

  // A collector's own commission has no company terms in its offer.
  await client.form('/brands/brief', { kind: 'personal', to: 'ari', contact: 'Amy Field', email: 'amy@example.com', title: 'Our house', kinds: 'photographs', n: '1' });
  const pb = db.prepare("SELECT * FROM briefs WHERE kind='personal'").get(); t = await (await client.go(`/b/${pb.token}`)).text(); assert.ok(!/The terms, if they should change/.test(t), 'a collector is not asked a company’s questions');
  srv.close(); console.log('ok: a company’s own paper, and terms agreed in conversation');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
