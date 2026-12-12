// A photograph that already exists, on a company's own terms (12 Dec). A company finds the picture, says how it
// would use it and what it would pay; the artist answers; they agree the fee and the terms in the room; the company
// pays once; the file is on its desk and the license runs that day, with nothing to deliver by hand or approve.
// The artist's fee is theirs for Friday; the license is on the company's rights desk. A photograph the artist has
// kept back, or one already licensed to another company when exclusivity is asked, is not paid for.
process.env.NODE_ENV = 'test';
const assert = require('assert'); const crypto = require('crypto');
const fs = require('fs'); const path = require('path'); const os = require('os'); const sharp = require('sharp');
const { createApp } = require('../src/app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wm-otm-'));
  const app = createApp({ dataDir: dir, base: 'http://localhost', adminPassword: 'pw', secret: 'otm', noTimers: true, vaultNow: true });
  const { db } = app.locals; const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  db.prepare("INSERT INTO makers (handle, name, email, kind, joined_at, door) VALUES ('ari','Ari Lens','ari@example.com','maker',datetime('now'),'house')").run();
  const ari = db.prepare("SELECT * FROM makers WHERE handle='ari'").get();
  let k = 0; const mk = async title => { const f = path.join(dir, `${++k}.jpg`); fs.writeFileSync(f, await sharp({ create: { width: 1500 + k, height: 1000, channels: 3, noise: { type: 'gaussian', mean: 60 + k * 9, sigma: 30 } } }).jpeg().toBuffer()); const w = await app.locals.registerWork({ file: f, title, makerId: ari.id, originalName: `${k}.jpg` }); db.prepare("UPDATE works SET status='held' WHERE id=?").run(w.id); return db.prepare('SELECT * FROM works WHERE id=?').get(w.id); };
  const w = await mk('Harbor at Dusk'), w2 = await mk('The Long Table'), w3 = await mk('Kept Back');
  const mkJar = () => { const jar = {}; const go = (p, o = {}) => fetch(base + p, { redirect: 'manual', ...o, headers: { origin: base, cookie: Object.entries(jar).map(([a, v]) => `${a}=${v}`).join('; '), ...(o.headers || {}) } }).then(r => { for (const c of (r.headers.getSetCookie ? r.headers.getSetCookie() : [])) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); } return r; }); const form = (p, b) => go(p, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(b).toString() }); return { go, form }; };
  const client = mkJar(); const artist = mkJar();
  await artist.form('/studio/login', { password: 'pw' }); await artist.go('/account?maker=ari');
  const ask = (work, more = {}) => client.form('/brands/brief', { to: 'ari', work: work.slug, company: 'Northfield & Co', contact: 'Dana Reed', email: 'dana@example.com', body: 'The spring campaign.', uses: 'commercial', territory: 'world', term: '24', budget: '3000', ...more });

  // The door: from the License sheet to a page about this photograph.
  let t = await (await client.go(`/use/${w.slug}`)).text(); assert(t.includes(`/brands?to=ari&amp;work=${w.slug}`), 'the License sheet leads to this photograph on your terms');
  t = await (await client.go(`/brands?to=ari&work=${w.slug}`)).text(); assert(/This photograph, on your terms\./.test(t) && t.includes(`/img/${w.slug}/thumb`) && !/How many/.test(t) && !/Needed by/.test(t), 'the page is about the photograph, and asks nothing about making');
  t = await (await client.go(`/brands?to=ari&work=nope`)).text(); assert(/Commission Ari Lens\./.test(t), 'a photograph that is not theirs falls back to a commission');

  // The sentence asked for is read back in the brief's own words, as the form changes.
  t = await (await client.go(`/brands?to=ari&work=${w.slug}`)).text(); assert(/class="brf-say"[^>]*aria-live="polite"/.test(t) && /class="brf-usd"/.test(t), 'the form reads the asking back, and the fee is a figure');
  t = await (await client.go('/brands/said?uses=commercial&uses=campaign&territory=world&term=24&exclusive=1&ch=instagram')).text(); assert.strictEqual(t, 'For a company and Before an audience, worldwide, for 2 years, exclusively, online only on Instagram.', t);
  t = await (await client.go('/brands/said?uses=%3Cb%3E&term=99')).text(); assert.strictEqual(t, 'For a company, in the United States, for a year, not exclusively.', 'nothing but the house’s own words comes back: ' + t);
  // Asked, answered, agreed.
  let r = await ask(w); assert.strictEqual(r.status, 302);
  let b = db.prepare('SELECT * FROM briefs').get(); assert(b.work_id === w.id && b.title === 'License: Harbor at Dusk' && b.to_maker === ari.id && b.territory === 'world' && +b.term === 24, JSON.stringify(b));
  const A = `/account/briefs/${b.ref}`, C = `/b/${b.token}`;
  t = await (await artist.go(A)).text(); assert(/They ask to license this photograph of yours, as it is/.test(t) && !/Up to six of your works/.test(t), 'the artist is shown which photograph, and is not asked for samples');
  t = await (await client.go(C)).text(); assert(/Waiting for the artist’s answer/.test(t) && /The photograph asked for/.test(t) && /Bring your own agreement/.test(t), 'the company’s desk: the photograph, the room, its own paper');
  await artist.form(`${A}/say`, { body: 'Worldwide for two years is this.', fee: '4200', uses: 'commercial', territory: 'world', term: '24' });
  const offer = db.prepare("SELECT * FROM commission_msgs WHERE kind='offer'").get();
  await client.form(`${C}/t/${ari.id}/accept/${offer.id}`, {});
  b = db.prepare('SELECT * FROM briefs').get(); assert(b.status === 'chosen' && b.fee_cents === 420000, 'agreed: ' + b.status);
  const a = db.prepare('SELECT * FROM brief_answers').get(); const text = app.locals.briefs.agreement(b, a, ari);
  assert(/^LICENCE · /.test(text) && text.includes(`"Harbor at Dusk"`) && text.includes(w.sha256) && /Nothing is made to order/.test(text) && /From the day of payment/.test(text) && !/held until approval|approves, or asks once/.test(text), text);
  assert.strictEqual(b.agreement_hash, crypto.createHash('sha256').update(text).digest('hex'), 'fingerprinted as written');
  assert(db.prepare("SELECT 1 AS x FROM commission_msgs WHERE side='house' AND body LIKE '%the license starts that day%'").get(), 'the house says in the room what paying does');
  t = await (await client.go(C)).text(); assert(!/Choose Ari/.test(t), 'no artist left to choose');
  t = await (await client.go(C)).text(); assert(/Agreed: waiting for payment/.test(t) && /The license starts, and the file is yours, on payment/.test(t) && !/and begin/.test(t), 'the company is told what paying does');

  // Paid: the file, the license, the money, with no step between.
  await client.form(`${C}/pay`, {});
  b = db.prepare('SELECT * FROM briefs').get(); assert(b.status === 'done' && b.paid === 1 && b.approved_at && b.delivered_at, 'paid is licensed: ' + b.status);
  const f = db.prepare('SELECT * FROM brief_files').all(); assert(f.length === 1 && f[0].work_id === w.id && f[0].sha256 === w.sha256, 'the file as held');
  t = await (await client.go(C)).text(); assert(/Licensed: the license runs/.test(t) && /Your file/.test(t) && !/Approve: the license starts today/.test(t), 'nothing to approve');
  r = await client.go(`${C}/f/${f[0].id}`); assert.strictEqual(r.status, 200, 'and it downloads'); await r.arrayBuffer();
  assert.strictEqual(app.locals.briefs.earned(ari.id).s, 420000, 'the fee is the artist’s');
  const desk = app.locals.rightsdesk.desk('dana@example.com'); assert(desk.length === 1 && desk[0].ref === b.ref && desk[0].state === 'in force', 'and the license is on the company’s rights desk: ' + JSON.stringify(desk.map(l => [l.ref, l.state])));
  await client.form(`${C}/pay`, {}); assert.strictEqual(db.prepare('SELECT COUNT(*) AS n FROM brief_files').get().n, 1, 'paid once');
  t = await (await artist.go(A)).text(); assert(/Licensed: your fee clears for Friday/.test(t));

  // Exclusively, when another company already holds it: said, and not paid for.
  const use = db.prepare("SELECT id FROM uses WHERE key='commercial' LIMIT 1").get().id;
  db.prepare("INSERT INTO licenses (ref, work_id, use_id, licensee_name, licensee_email, licensee_company, price_cents, status, starts_at, ends_at) VALUES ('WM-2026-000901',?,?,?,?,?,?,'active',datetime('now','-10 days'),datetime('now','+300 days'))").run(w2.id, use, 'Sam', 'sam@other.example', 'Other Co', 50000);
  await ask(w2, { exclusive: '1' }); const b2 = db.prepare('SELECT * FROM briefs WHERE work_id=?').get(w2.id);
  await artist.form(`/account/briefs/${b2.ref}/say`, { fee: '9000', uses: 'commercial', territory: 'world', term: '24', exclusive: '1' }); const o2 = db.prepare("SELECT * FROM commission_msgs WHERE brief_id=? AND kind='offer'").get(b2.id);
  await client.form(`/b/${b2.token}/t/${ari.id}/accept/${o2.id}`, {}); await client.form(`/b/${b2.token}/pay`, {});
  assert.strictEqual(db.prepare('SELECT status FROM briefs WHERE id=?').get(b2.id).status, 'chosen', 'not paid for while it cannot be exclusive');
  t = await (await client.go(`/b/${b2.token}`)).text(); assert(/cannot be yours exclusively/.test(t), 'and the company is told why');
  // An offer without exclusivity clears it.
  await client.form(`/b/${b2.token}/t/${ari.id}/say`, { fee: '5000', uses: 'commercial', territory: 'world', term: '24' }); const o3 = db.prepare("SELECT * FROM commission_msgs WHERE brief_id=? AND kind='offer' ORDER BY id DESC").get(b2.id);
  await artist.form(`/account/briefs/${b2.ref}/accept/${o3.id}`, {}); await client.form(`/b/${b2.token}/pay`, {});
  assert.strictEqual(db.prepare('SELECT status FROM briefs WHERE id=?').get(b2.id).status, 'done', 'agreed again without it, and licensed');

  // Exclusively, and kept by the house: a second photograph licensed exclusively is closed to every other company
  // while that runs, and stays open to collectors.
  { const house = db.prepare('SELECT id FROM makers ORDER BY id LIMIT 1').get().id; const cols = db.prepare("SELECT name FROM pragma_table_info('uses')").all().map(c => c.name).filter(c => c !== 'id' && c !== 'maker_id');
    if (!db.prepare('SELECT 1 AS x FROM uses WHERE maker_id=?').get(ari.id)) db.prepare(`INSERT INTO uses (maker_id, ${cols.join(', ')}) SELECT ?, ${cols.join(', ')} FROM uses WHERE maker_id=?`).run(ari.id, house); }
  const big = path.join(dir, 'big.jpg'); await sharp({ create: { width: 6100, height: 4070, channels: 3, background: { r: 90, g: 120, b: 140 } } }).jpeg().toFile(big);
  const w4 = await (async () => { const x = await app.locals.registerWork({ file: big, title: 'Held Alone', makerId: ari.id, originalName: 'big.jpg' }); db.prepare("UPDATE works SET status='held' WHERE id=?").run(x.id); return db.prepare('SELECT * FROM works WHERE id=?').get(x.id); })();
  t = await (await client.go(`/use/${w4.slug}`)).text(); const openBefore = /use=commercial/.test(t);
  await ask(w4, { exclusive: '1', term: '12' }); const b4 = db.prepare('SELECT * FROM briefs WHERE work_id=?').get(w4.id);
  await artist.form(`/account/briefs/${b4.ref}/say`, { fee: '7000', uses: 'commercial', territory: 'us', term: '12', exclusive: '1' }); const o5 = db.prepare("SELECT * FROM commission_msgs WHERE brief_id=? AND kind='offer'").get(b4.id);
  // a request from another company is already waiting when the exclusive begins
  db.prepare("INSERT INTO licenses (ref, work_id, use_id, licensee_name, licensee_email, licensee_company, status) VALUES ('WM-2026-000950',?,?,?,?,?,'requested')").run(w4.id, use, 'Sam', 'sam@other.example', 'Other Co');
  await client.form(`/b/${b4.token}/t/${ari.id}/accept/${o5.id}`, {}); await client.form(`/b/${b4.token}/pay`, {});
  assert.strictEqual(db.prepare('SELECT status FROM briefs WHERE id=?').get(b4.id).status, 'done', 'licensed exclusively');
  const full4 = db.prepare('SELECT * FROM works WHERE id=?').get(w4.id);
  assert(app.locals.briefHolds(full4, 'commercial') && app.locals.briefHolds(full4, 'campaign') && app.locals.briefHolds(full4, 'editorial') && !app.locals.briefHolds(full4, 'personal') && !app.locals.briefHolds(full4, 'print'), 'closed to companies, open to collectors and prints');
  assert(!app.locals.briefHolds(db.prepare('SELECT * FROM works WHERE id=?').get(w.id), 'commercial'), 'a license that is not exclusive closes nothing');
  t = await (await client.go(`/use/${w4.slug}`)).text(); assert(!/use=commercial/.test(t) && !/use=campaign/.test(t) && /holds this photograph exclusively until/.test(t), 'the License sheet no longer offers a company’s uses, and says why' + (openBefore ? '' : ' (it did not offer them before either)'));
  assert(openBefore, 'the sheet offered a company’s use before the exclusive');
  r = await client.go(`/license/${w4.slug}?use=commercial`); assert(r.status !== 200 || !/name="licensee_email"|Pay /.test(await r.text()), 'the license page does not sell it');
  t = await (await client.go(`/brands?to=ari&work=${w4.slug}`)).text(); assert(/This photograph is held\./.test(t) && !/id="brief"/.test(t), 'and another company is told at the door');
  r = await artist.form('/account/requests/WM-2026-000950/accept', { fee: '900' }); assert.strictEqual(db.prepare("SELECT status FROM licenses WHERE ref='WM-2026-000950'").get().status, 'requested', 'a request that was waiting cannot be accepted while it runs');
  // when the term has run, it opens again
  db.prepare("UPDATE briefs SET approved_at=datetime('now','-13 months') WHERE id=?").run(b4.id); await new Promise(z => setTimeout(z, 20)); db.prepare('UPDATE briefs SET status=status WHERE id=?').run(b4.id);
  app.locals.briefs.stops({ ...b4, id: -1, exclusive: 0 }); assert(!app.locals.briefHolds(full4, 'commercial'), 'and it opens again when the term has run');

  // Kept back after the asking: not paid for. And never offered at the door.
  await ask(w3); const b3 = db.prepare('SELECT * FROM briefs WHERE work_id=?').get(w3.id);
  await artist.form(`/account/briefs/${b3.ref}/say`, { fee: '800', uses: 'commercial', territory: 'us', term: '12' }); const o4 = db.prepare("SELECT * FROM commission_msgs WHERE brief_id=? AND kind='offer'").get(b3.id);
  await client.form(`/b/${b3.token}/t/${ari.id}/accept/${o4.id}`, {}); db.prepare('UPDATE works SET keep_back=1 WHERE id=?').run(w3.id); await client.form(`/b/${b3.token}/pay`, {});
  assert.strictEqual(db.prepare('SELECT status FROM briefs WHERE id=?').get(b3.id).status, 'chosen'); t = await (await client.go(`/b/${b3.token}`)).text(); assert(/no longer offers this photograph/.test(t), 'said plainly');
  t = await (await client.go(`/brands?to=ari&work=${w3.slug}`)).text(); assert(!/This photograph, on your terms/.test(t), 'a photograph kept back is not offered');
  srv.close(); console.log('ok: a photograph that exists, on a company’s own terms'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
