// Signing in, the way a good house does it. One field: your email. We send a six-digit code (and a link
// that does the same); you type the code or tap the link and you are in: your gallery, and your
// room if you are a maker, by the same email. A passkey, when you have one, is offered in the same
// field by the browser, so nothing is ever janky and nothing is ever remembered. No passwords.
// Codes live ten minutes, five tries, three a quarter-hour per address. Without a mail service the
// code is logged in development (tests read app.locals.lastCode); never in production (#65).
const crypto = require('crypto');

const LIFE = 10 * 60 * 1000, TRIES = 5, PER = 3;
const hash = (code, salt) => crypto.createHash('sha256').update(`${salt}:${code}`).digest('hex');
const mask = e => { const [u, d] = String(e).split('@'); return `${u.slice(0, 1)}${'•'.repeat(Math.max(2, Math.min(6, u.length - 1)))}@${d}`; };
const okEmail = e => /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(e) && e.length <= 160;

function mountSignin(app, { db, C, buyerOf, setBuyer, makerOf, setMaker, mail, ledger, V }) {
  db.exec(`CREATE TABLE IF NOT EXISTS signins (id INTEGER PRIMARY KEY, email TEXT NOT NULL, code_hash TEXT NOT NULL, salt TEXT NOT NULL, link TEXT UNIQUE NOT NULL,
    tries INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, used_at INTEGER)`);
  if (!db.prepare("SELECT 1 FROM pragma_table_info('buyers') WHERE name='name'").get()) db.exec('ALTER TABLE buyers ADD COLUMN name TEXT');
  const recent = email => db.prepare('SELECT COUNT(*) n FROM signins WHERE email=? AND created_at>?').get(email, Date.now() - 15 * 60 * 1000).n;
  // (#369, 8 Dec) Codes to addresses the house has never seen. A script was typing strangers' addresses into the form,
  // one each from a new place, under both rates. Three layers, none of them in front of a person the house knows:
  //   the stamp: the form fetches a signed stamp when its page opens and sends it back; a post straight to the door has none;
  //   the ceiling: so many codes to never-seen addresses an hour and a day, house-wide, then words and one alarm a day;
  //   the pair: a never-seen address that has used no code is sent two in a day, no more.
  if (!db.prepare("SELECT 1 FROM pragma_table_info('signins') WHERE name='fresh'").get()) db.exec('ALTER TABLE signins ADD COLUMN fresh INTEGER NOT NULL DEFAULT 0');
  const T = process.env.NODE_ENV === 'test' ? 1e6 : 0; // a test house signs in a crowd in a minute; test/signindoor.js sets its own
  const NEW_HOUR = Number(process.env.SIGNIN_NEW_PER_HOUR || T || 20), NEW_DAY = Number(process.env.SIGNIN_NEW_PER_DAY || T || 60), PAIR = 2, STAMP_MIN = 2000, STAMP_LIFE = 12 * 3600e3;
  const STAMP = C.signinStamp != null ? !!C.signinStamp : process.env.NODE_ENV !== 'test'; // settled as the house opens: the tests post straight to the door; test/signindoor.js turns it on
  const stampOn = () => STAMP;
  const sign = t => crypto.createHmac('sha256', String(C.secret)).update(`signin-stamp:${t}`).digest('base64url').slice(0, 22);
  const stamp = () => { const t = Date.now(); return `${t}.${sign(t)}`; };
  const stampAge = st => { const m = /^(\d{13})\.([\w-]{22})$/.exec(String(st || '')); if (!m) return null; const want = Buffer.from(sign(m[1])), got = Buffer.from(m[2]); if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null; return Date.now() - Number(m[1]); };
  const freshSince = ms => db.prepare('SELECT COUNT(*) n FROM signins WHERE fresh=1 AND created_at>?').get(Date.now() - ms).n;
  const unusedTo = email => db.prepare('SELECT COUNT(*) n FROM signins WHERE email=? AND fresh=1 AND used_at IS NULL AND created_at>?').get(email, Date.now() - 24 * 3600e3).n;
  const everUsed = email => !!db.prepare('SELECT 1 FROM signins WHERE email=? AND used_at IS NOT NULL LIMIT 1').get(email);
  let told = 0;
  const tell = n => { if (Date.now() - told < 24 * 3600e3) return; told = Date.now(); console.error(`[signin] the ceiling on codes to new addresses was reached (${n})`);
    if (mail.on()) mail.send({ to: require('./address').alerts(), subject: 'Watermark: sign-in codes to new addresses reached their ceiling', text: `The sign-in form has sent ${n} codes to addresses the house has never seen, and is now answering new addresses with "try again in an hour". People the house knows are not affected.\n\nIf this is a crowd arriving, raise SIGNIN_NEW_PER_HOUR and SIGNIN_NEW_PER_DAY. If not, a script is typing addresses into the form (#369).\n\nWatermark` }).catch(e => console.error('[signin] alarm', e.message)); };
  app.get('/signin/stamp', (req, res) => { res.set('Cache-Control', 'no-store'); res.json({ st: stamp() }); });
  app.locals.lastCode = null; // tests read it; never set outside NODE_ENV=test

  // Who this email is on Watermark: a collector (buyers.email), a maker (makers.email), or new.
  const whois = email => ({
    buyer: db.prepare('SELECT * FROM buyers WHERE lower(email)=lower(?) ORDER BY CASE WHEN customer<>\'\' THEN 0 ELSE 1 END, id LIMIT 1').get(email) || null,
    maker: db.prepare('SELECT * FROM makers WHERE lower(email)=lower(?) ORDER BY id LIMIT 1').get(email) || db.prepare("SELECT * FROM makers WHERE emails IS NOT NULL AND emails<>'' AND (',' || replace(lower(emails), ' ', '') || ',') LIKE ('%,' || lower(?) || ',%') ORDER BY id LIMIT 1").get(email) || null,
  });

  // Let them in: the collection on this device joins the one the email names; a maker opens their room too.
  app.locals.admit = (...a) => admit(...a);
  if (!db.prepare("SELECT 1 FROM pragma_table_info('makers') WHERE name='email_ok'").get()) db.exec('ALTER TABLE makers ADD COLUMN email_ok INTEGER NOT NULL DEFAULT 1'); // 0 only for an address typed at the open door and not yet proven
  // Once (12 Nov): addresses typed at the open door before this day, with nothing brought in, are unproven too, so the
  // first-week letters stop going to addresses a form-filler typed.
  try { if (!db.prepare("SELECT 1 FROM settings WHERE k='email_ok_1112'").get()) { db.prepare("UPDATE makers SET email_ok=0 WHERE door='record' AND NOT EXISTS (SELECT 1 FROM works w WHERE w.maker_id=makers.id)").run(); db.prepare("INSERT INTO settings (k, v) VALUES ('email_ok_1112','1') ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(); } } catch (e) { console.error('[signin] email_ok', e.message); }
  try { if (!db.prepare("SELECT 1 FROM pragma_table_info('buyers') WHERE name='typed'").get()) db.exec('ALTER TABLE buyers ADD COLUMN typed INTEGER NOT NULL DEFAULT 0'); } catch (e) { console.error('[signin] typed', e.message); }
  // (5 Dec) Proof of an address. A gallery can be opened on an address that was only typed (keeping a photograph from
  // an album: buyers.typed 1). What was SENT to an address opens only for a person who has proven it is theirs: a
  // maker whose address is proven, or a device that signed in to the gallery with a code, a link or a passkey (the
  // cookie wm_bp, signed for that gallery, that address and its session generation).
  const PROOF = 'wm_bp'; const proofOf = b => crypto.createHmac('sha256', String(C.secret || '')).update(`bp.${b.id}.${String(b.email || '').toLowerCase()}.${b.sess || 0}`).digest('base64url').slice(0, 32);
  app.locals.provenEmail = req => { const m = makerOf(req); if (m && m.email && Number(m.email_ok) !== 0) return String(m.email).toLowerCase(); const b = buyerOf(req); return b && b.email && (req.cookies || {})[PROOF] === proofOf(b) ? String(b.email).toLowerCase() : null; };
  function admit(req, res, email, how = 'code') {
    let { maker } = whois(email); let { buyer } = whois(email);
    // (12 Nov) The open door lets a new address in unproven. The first time that address is proven (a code, a link,
    // a passkey), it becomes its owner's: every device let in before is signed out.
    if (how !== 'record' && maker && maker.email_ok === 0) {
      db.prepare('UPDATE makers SET email_ok=1, sess=COALESCE(sess,0)+1 WHERE id=?').run(maker.id);
      if (buyer) db.prepare('UPDATE buyers SET sess=COALESCE(sess,0)+1 WHERE id=?').run(buyer.id);
      maker = db.prepare('SELECT * FROM makers WHERE id=?').get(maker.id); if (buyer) buyer = db.prepare('SELECT * FROM buyers WHERE id=?').get(buyer.id);
      try { ledger.append(db, 'maker.proven', maker.handle, {}); } catch (e) { /* quiet */ }
    }
    const cur = buyerOf(req);
    if (!buyer) {
      if (cur && !cur.email) { db.prepare('UPDATE buyers SET email=? WHERE id=?').run(email, cur.id); buyer = db.prepare('SELECT * FROM buyers WHERE id=?').get(cur.id); }
      else { const id = db.prepare("INSERT INTO buyers (customer, email) VALUES ('', ?)").run(email).lastInsertRowid; buyer = db.prepare('SELECT * FROM buyers WHERE id=?').get(id); }
    }
    if (cur && cur.id !== buyer.id) {
      db.prepare('UPDATE licenses SET buyer_id=? WHERE buyer_id=?').run(buyer.id, cur.id);
      for (const t of ['patrons', 'seats', 'applause', 'friends', 'market_offers']) { try { db.prepare(`UPDATE ${t} SET buyer_id=? WHERE buyer_id=?`).run(buyer.id, cur.id); } catch (e) { /* table may not exist */ } }
      if (!cur.email) { try { if (app.locals.hangs) app.locals.hangs.carry(cur.id, buyer.id); if (app.locals.folders) app.locals.folders.carry(cur.id, buyer.id); if (app.locals.sawit) app.locals.sawit.carry(cur.id, buyer.id); } catch (e) { console.error('[signin] carry', e.message); } } // (#250) a stranger's saves and folders come into the account
      if (!buyer.customer && cur.customer) db.prepare('UPDATE buyers SET customer=?, pm=COALESCE(pm, ?) WHERE id=?').run(cur.customer, cur.pm, buyer.id);
    }
    if (maker && !buyer.name) db.prepare('UPDATE buyers SET name=? WHERE id=?').run(maker.name, buyer.id);
    // (5 Dec) A gallery opened on a typed address becomes its owner's the first time the address is proven: every
    // device let in on the typed address alone is signed out.
    if (how !== 'record') { const bb = db.prepare('SELECT typed FROM buyers WHERE id=?').get(buyer.id); if (bb && Number(bb.typed) === 1) db.prepare('UPDATE buyers SET typed=0, sess=COALESCE(sess,0)+1 WHERE id=?').run(buyer.id); }
    const fresh = db.prepare('SELECT * FROM buyers WHERE id=?').get(buyer.id);
    setBuyer(res, fresh, !!fresh.pm);
    if (how !== 'record' && fresh.email) { const v = proofOf(fresh); res.cookie(PROOF, v, { maxAge: 365 * 864e5, httpOnly: true, sameSite: 'lax', secure: /^https:/.test(C.base || '') }); if (req.cookies) req.cookies[PROOF] = v; }
    if (how !== 'record' && app.locals.guestPlace) { try { app.locals.guestPlace.fold(req, fresh); } catch (e) { console.error('[signin] albums', e.message); } } // (6 Dec) the albums this device opened are theirs now, on any device
    if (maker) setMaker(res, maker);
    if (app.locals.claimStood) app.locals.claimStood(res, req, fresh);
    const first = ((maker && maker.name) || fresh.name || '').split(' ')[0];
    const ago = x => { if (!x) return 1e12; const d = x instanceof Date ? x : new Date(String(x).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(x)) ? '' : 'Z')); return Date.now() - d.getTime(); };
    const isNew = ago(fresh.created_at) < 6e5 || (maker && ago(maker.joined_at) < 6e5); // 3 Nov: a first visit is welcomed, not welcomed back
    res.cookie('wm_hi', (isNew ? '+' : '') + (first || '·'), { sameSite: 'lax', secure: C.base.startsWith('https'), maxAge: 60 * 1000 });
    ledger.append(db, 'signin.email', `buyer-${fresh.id}`, { maker: !!maker });
    if (app.locals.devices) app.locals.devices.seen(req, res, { buyer: fresh, maker, how }); // your devices (27 Oct): remembered, and a letter when new
    if (app.locals.studioFactor) { try { app.locals.studioFactor(req, res, email, 'code'); } catch (e) { console.error('[door]', e.message); } } // a named person's first factor at the Studio door
    const name = (maker && maker.name) || fresh.name || null;
    return { name: name ? name.split(' ')[0] : null, to: maker ? '/account' : '/yours', maker: !!maker, fresh: !cur || cur.id !== fresh.id ? !fresh.customer && !maker : false };
  }

  app.get('/signin', (req, res) => {
    const b = buyerOf(req), m = makerOf(req);
    res.send(V.signin({ b, m, has: (app.locals.passkeysOf ? app.locals.passkeysOf(b) : []).length > 0, mailOn: mail.on(), out: !!req.query.out, next: safeNext(req.query.next), known: req.query.known === '1' }));
  });
  const safeNext = n => (typeof n === 'string' && /^\/[a-z0-9/_?=&#.%-]*$/i.test(n) && !n.startsWith('//') ? n : null);

  // Step one: the code goes out.
  app.post('/signin/code', async (req, res) => {
    const email = String((req.body || {}).email || '').trim().toLowerCase();
    if (!okEmail(email)) return res.status(400).json({ ok: false, why: 'That does not look like an email address.' });
    if (recent(email) >= PER) return res.status(429).json({ ok: false, why: 'We have sent a few already. Look in your mail, or try again in a little while.' });
    const who = whois(email), first = who.maker ? who.maker.name.split(' ')[0] : null;
    const fresh = !who.buyer && !who.maker && !everUsed(email); // (#369) never seen: no gallery, no room, no code ever used
    if (fresh) {
      if (stampOn()) { const age = stampAge((req.body || {}).st); if (age == null || age > STAMP_LIFE || age < STAMP_MIN) return res.status(400).json({ ok: false, stamp: true, why: 'This page needs a fresh start. Reload it and try once more.' }); }
      if (unusedTo(email) >= PAIR) return res.status(429).json({ ok: false, why: 'We have sent a few already. Look in your mail, or try again tomorrow.' });
      const h = freshSince(3600e3), d = freshSince(24 * 3600e3);
      if (h >= NEW_HOUR || d >= NEW_DAY) { tell(h >= NEW_HOUR ? `${h} in the last hour` : `${d} in the last day`); return res.status(429).json({ ok: false, why: 'The door is busy just now. Try again in an hour; if you already have a gallery here, use the email it is under.' }); }
    }
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0'), salt = crypto.randomBytes(8).toString('hex'), link = crypto.randomBytes(24).toString('base64url');
    db.prepare('INSERT INTO signins (email, code_hash, salt, link, created_at, fresh) VALUES (?,?,?,?,?,?)').run(email, hash(code, salt), salt, link, Date.now(), fresh ? 1 : 0);
    const spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
    await mail.send({ to: email, subject: `${spaced} is your Watermark code`, feature: spaced, cta: { label: 'Sign in with one tap', url: `${C.base}/signin/${link}` },
      text: `${first ? `${first},\n\n` : ''}Your code to sign in to Watermark is\n\n    ${spaced}\n\nIt is good for ten minutes. Or open this link on the device you are signing in on:\n\n${C.base}/signin/${link}\n\nIf you did not ask for it, nothing happens; ignore this message.\n\nWatermark, a Krafft company` });
    if (process.env.NODE_ENV === 'test') app.locals.lastCode = { email, code, link };
    // (#65) The code and the link prove the address: on a house in production (NODE_ENV=production, the Dockerfile's)
    // they are never written to the host's logs; a machine in development still prints them, mail being off there.
    if (!mail.on()) console.log(process.env.NODE_ENV === 'production' ? `[signin] mail is off: no code sent to ${mask(email)}` : `[signin] code for ${email}: ${code}  link: ${C.base}/signin/${link}`);
    res.json({ ok: true, to: mask(email), known: !!(who.buyer || who.maker), maker: !!who.maker, sent: mail.on() });
  });

  // Step two: the code comes back.
  app.post('/signin/verify', (req, res) => {
    const x = req.body || {}, email = String(x.email || '').trim().toLowerCase(), code = String(x.code || '').replace(/\D/g, '');
    const row = db.prepare('SELECT * FROM signins WHERE email=? AND used_at IS NULL ORDER BY id DESC LIMIT 1').get(email);
    if (!row || Date.now() - row.created_at > LIFE) return res.status(400).json({ ok: false, why: 'That code has expired. We can send another.', again: true });
    if (row.tries >= TRIES) return res.status(400).json({ ok: false, why: 'Too many tries. We can send a new code.', again: true });
    if (code.length !== 6 || hash(code, row.salt) !== row.code_hash) { db.prepare('UPDATE signins SET tries=tries+1 WHERE id=?').run(row.id); return res.status(400).json({ ok: false, why: 'Not that one. Look again.' }); }
    if (!db.prepare('UPDATE signins SET used_at=? WHERE id=? AND used_at IS NULL').run(Date.now(), row.id).changes) return res.status(400).json({ ok: false, why: 'That code has been used. We can send another.', again: true }); // (#123) once, on any copy
    const r = admit(req, res, email);
    res.json({ ok: true, ...r, to: safeNext(x.next) || r.to });
  });

  // Hand it to another device (Will, 17 Oct: seamless between phone and computer). A signed-in person asks for a
  // code to scan: one link, ten minutes, once; the phone that opens it is signed in as them, nothing typed.
  const myEmail = req => { const m = makerOf(req), b = buyerOf(req); return (m && m.email) || (b && b.email) || null; };
  app.get('/signin/hand', (req, res) => {
    const email = myEmail(req); if (!email) return res.redirect('/signin?next=/signin/hand');
    const link = crypto.randomBytes(24).toString('base64url'), salt = crypto.randomBytes(8).toString('hex');
    db.prepare('INSERT INTO signins (email, code_hash, salt, link, created_at, tries) VALUES (?,?,?,?,?,?)').run(email, hash(crypto.randomBytes(8).toString('hex'), salt), salt, link, Date.now(), TRIES); // no code: the link alone
    const url = `${C.base}/signin/${link}`;
    if (req.query.json) return res.json({ ok: true, url, svg: require('./qr').svg(url, { size: 240 }) });
    res.send(V.handPage({ url, svg: require('./qr').svg(url, { size: 260 }), mailOn: mail.on(), email: mask(email), next: safeNext(req.query.next) }));
  });
  app.post('/signin/hand/mail', async (req, res) => {
    const email = myEmail(req); if (!email) return res.redirect('/signin');
    const link = crypto.randomBytes(24).toString('base64url'), salt = crypto.randomBytes(8).toString('hex');
    db.prepare('INSERT INTO signins (email, code_hash, salt, link, created_at, tries) VALUES (?,?,?,?,?,?)').run(email, hash(crypto.randomBytes(8).toString('hex'), salt), salt, link, Date.now(), TRIES);
    await mail.send({ to: email, subject: 'Open Watermark on your other device', cta: { label: 'Open Watermark here', url: `${C.base}/signin/${link}` }, text: `Open this on the phone or computer you want signed in:\n\n${C.base}/signin/${link}\n\nGood for ten minutes, once.\n\nWatermark` });
    if (!mail.on()) console.log(process.env.NODE_ENV === 'production' ? '[hand] mail is off: the link was not sent' : `[hand] ${C.base}/signin/${link}`); // (#65) as above
    res.redirect('/signin/hand?ok=mailed');
  });
  // The link in the message does the same, on whatever device opens it.
  app.get('/signin/:link', (req, res) => {
    const row = db.prepare('SELECT * FROM signins WHERE link=?').get(String(req.params.link));
    if (!row || row.used_at || Date.now() - row.created_at > LIFE) return res.status(410).send(V.signin({ b: buyerOf(req), m: makerOf(req), has: false, mailOn: mail.on(), gone: true }));
    if (!db.prepare('UPDATE signins SET used_at=? WHERE id=? AND used_at IS NULL').run(Date.now(), row.id).changes) return res.status(410).send(V.signin({ b: buyerOf(req), m: makerOf(req), has: false, mailOn: mail.on(), gone: true })); // (#123) once, on any copy
    const r = admit(req, res, row.email, 'a link');
    res.redirect(r.to);
  });

  // Leaving: the house says goodbye the way a good host does, at the door.
  app.post('/signout', (req, res) => {
    const b = buyerOf(req), m = makerOf(req); const name = ((m && m.name) || (b && b.name) || '').split(' ')[0] || null;
    if (req.cookies && req.cookies.wm_d) { try { db.prepare("UPDATE devices SET ended_at=datetime('now') WHERE token=?").run(String(req.cookies.wm_d)); } catch (e) { /* no devices table */ } }
    for (const c of ['wm_b', 'wm_tap', 'wm_m', 'wm_as', 'wm_s', 'wm_d']) res.clearCookie(c);
    res.redirect(`/farewell${name ? `?to=${encodeURIComponent(name)}` : ''}`);
  });
  app.get('/farewell', (req, res) => {
    const name = String(req.query.to || '').slice(0, 40).replace(/[^\p{L}\p{M}' .-]/gu, '') || null;
    const cover = db.prepare("SELECT slug, title, place, width, height FROM works WHERE status='held' AND width > height * 1.3 ORDER BY curated DESC, stars DESC, RANDOM() LIMIT 1").get();
    res.send(V.farewell({ name, cover }));
  });
  setInterval(() => db.prepare('DELETE FROM signins WHERE created_at<?').run(Date.now() - 24 * 60 * 60 * 1000), 60 * 60 * 1000).unref();
  return { admit, whois };
}

module.exports = { mountSignin, mask };
