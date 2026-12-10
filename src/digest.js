// The digest (27 Oct, SECURITY.md 'error and health digests to the house'): nobody should have to open /healthz to know.
// Two letters. The morning digest, once a day at DIGEST_HOUR (13 UTC, nine in New York): the day before in numbers
// (visitors, collects and dollars, sign-ins, work arrived), what went wrong (5xx by status, the last few errors, faults,
// restarts), how fast (median and 95th), and the state of the house's own keeping (vault, backups, fixity,
// conservation, mail, the governor), with what needs the house. And the alarm, at most once an hour: sent when the
// hour just past had faults or more than ALARM_5XX errors, the register fails to verify, the backup is stale, the
// vault lost a file, or mail is failing; it says only what is wrong. Both to HOUSE_EMAIL. Nothing names a person.
'use strict';
const ROLE = require('./role');

function mountDigest(app, { db, C, mail, ledger }) {
  const HOUR = +process.env.DIGEST_HOUR || 13, ALARM_5XX = +process.env.ALARM_5XX || 20;
  const TO = require('./address').email();
  db.exec('CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT)');
  const get = k => { const r = db.prepare('SELECT v FROM settings WHERE k=?').get(k); return r ? r.v : null; };
  const set = (k, v) => db.prepare('INSERT INTO settings (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, String(v));
  const money = c => '$' + (c / 100).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const n = x => (x == null ? '–' : Number(x).toLocaleString('en-US'));
  const when = s => (s ? String(s).replace('T', ' ').slice(0, 16) + ' UTC' : 'never');
  const t = f => { try { return f(); } catch (e) { return null; } };

  // The letter's body, as plain words a person reads in a minute.
  function compose({ span = '7d' } = {}) {
    const A = app.locals.analytics; const R = A ? A.report(span) : null; const H = R ? R.health : (A ? A.health() : {}); // on the website, the worker's kept report (#114)
    const F = process.faults || { rejections: 0, exceptions: 0, last: null };
    const yesterday = R && R.byDay && R.byDay.length >= 2 ? R.byDay[R.byDay.length - 2] : null;
    const cur = R ? R.cur : {};
    const V = app.locals.vaultState || {};
    const G = app.locals.governor ? app.locals.governor.state() : null;
    const lines = [];
    lines.push(`Watermark, the morning digest · ${new Date().toUTCString().slice(0, 16)} · ${(process.env.RENDER_GIT_COMMIT || '').slice(0, 8) || 'dev'} · up ${Math.round(process.uptime() / 3600)} h`);
    lines.push('');
    const ST = app.locals.strangers ? app.locals.strangers() : null;
    lines.push('THE WEEK');
    if (ST) lines.push(`  THE NUMBER: ${n(ST.week)} collected by strangers this week · ${n(ST.last)} last week`);
    lines.push(`  ${n(cur.visitors)} visitors · ${n(cur.views)} pages · ${n(cur.stood)} stood · ${n(cur.hats)} hats · ${n(cur.bravos)} bravos`);
    lines.push(`  ${n(cur.collects)} collected for ${money(cur.cents || 0)} · ${n(cur.firstTimers)} first-time collectors · ${n(cur.signins)} sign-ins · ${n(cur.newMakers)} new makers · ${n(cur.asked)} asked`);
    if (yesterday) lines.push(`  yesterday: ${n(yesterday.visitors)} visitors, ${n(yesterday.views)} pages`);
    lines.push('');
    try { for (const l of require('./hostnumbers').lines(db, { days: 7 })) lines.push(l); } catch (e) { lines.push('ON OTHER SITES', '  not read: ' + e.message); }
    lines.push('');
    lines.push('WHAT WENT WRONG');
    const errs = (R && R.errs) || [];
    const five = errs.filter(e => e.status >= 500).reduce((a, e) => a + e.n, 0), four = errs.filter(e => e.status === 404).reduce((a, e) => a + e.n, 0);
    lines.push(`  ${n(five)} server errors · ${n(four)} not found · faults since start: ${F.exceptions} exceptions, ${F.rejections} rejections${F.last ? ` · last: ${F.last.kind} at ${when(F.last.at)}: ${String(F.last.message).slice(0, 120)}` : ''}`);
    for (const e of ((R && R.errors) || []).slice(0, 5)) lines.push(`  ${when(e.at)} ${e.status} ${e.path}${e.message ? ' · ' + String(e.message).slice(0, 100) : ''}`);
    lines.push('');
    lines.push('HOW FAST');
    if (R && R.speed) lines.push(`  pages: median ${n(R.speed.page.p50)} ms, 95th ${n(R.speed.page.p95)} ms · API: median ${n(R.speed.api.p50)} ms, 95th ${n(R.speed.api.p95)} ms`);
    for (const s of ((R && R.slow) || []).slice(0, 4)) lines.push(`  slow: ${s.path} · ${n(Math.round(s.avg))} ms over ${s.n}`);
    lines.push('');
    lines.push('THE KEEPING');
    lines.push(`  register ${H.register === false ? 'FAILS TO VERIFY' : 'sound'} · works held ${n(H.works)} · restoring ${n(H.restoring)}`);
    lines.push(`  vault: ${V.unvaulted != null ? `${n(V.unvaulted)} not yet in the vault` : 'n/a'} · ${V.lost && V.lost.length ? `${V.lost.length} LOST: ${V.lost.slice(0, 5).join(', ')}` : 'nothing lost'}${V.lastError ? ` · last error ${when(V.lastErrorAt)}: ${String(V.lastError).slice(0, 80)}` : ''} · cors ${app.locals.vaultCors || 'n/a'}`);
    const B = H.backup; lines.push(`  backups: ${B ? `${B.last ? `${B.last.ok ? 'good' : 'FAILED'} ${when(B.last.at)}` : 'NONE'}${(B.backupStale != null ? B.backupStale : B.stale) ? ' · STALE' : ''} · drill ${B.drill ? `${B.drill.ok ? 'passed' : B.drill.running ? 'under way since' : B.drill.notRun ? 'NOT RUN' : 'FAILED'} ${when(B.drill.at)}${!B.drill.ok && !B.drill.running ? ` at "${B.drill.step || 'a step not kept'}"${B.drill.error ? `: ${String(B.drill.error).slice(0, 120)}` : ''} · last passed ${B.drill.passed ? when(B.drill.passed) : 'never'}` : ''}` : 'never'}${B.drillStale ? ` · NO DRILL PASSED IN ${B.drillDays} DAYS` : ''}` : 'off'}`);
    const X = H.fixity; lines.push(`  fixity: ${X ? `${n(X.checked)} of ${n(X.works)} checked · ${X.failing ? `${X.failing} FAILING` : 'none failing'} · last ${when(X.last)}` : 'off'}`);
    const K = H.conservation; lines.push(`  conservation: ${K ? `${n(K.checked)} of ${n(K.works)} checked · ${K.unsound ? `${K.unsound} UNSOUND` : 'all sound'} · mirror ${K.mirror && K.mirror.on ? `${n(K.mirror.done)} mirrored` : 'off'}` : 'off'}`);
    const M = H.mail; lines.push(`  mail: ${M ? `${n(M.sent)} sent, ${n(M.failed)} failed${M.last && M.last.error ? ` · last error: ${String(M.last.error).slice(0, 80)}` : ''}` : (mail.on() ? 'on' : 'off')} · stripe ${H.stripe} · voice ${H.speech || 'off'} · guide ${H.closer ? 'on' : 'off'} · signing ${H.signing ? 'on' : 'off'}`);
    { const A = mail.state && mail.state.auto, max = mail.dayMax ? mail.dayMax() : 300, day = new Date().toISOString().slice(0, 10), y = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
      const nT = mail.autoCount ? mail.autoCount(day) : 0, nY = mail.autoCount ? mail.autoCount(y) : 0;
      const hit = (A && A.ceiling && A.day === day) || nT >= max || nY >= max;
      lines.push(`  letters the house sent by itself: ${n(nT)} today, ${n(nY)} yesterday, of ${n(max)} a day${hit ? ` · THE CEILING OF ${n(max)} WAS REACHED${A && A.skipped ? `: ${n(A.skipped)} letter${A.skipped === 1 ? '' : 's'} skipped` : ''}; sign-in codes and receipts still go` : ''}`); }
    if (app.locals.spend) { const A = app.locals.spend.today(), W = app.locals.spend.week(); lines.push(`  Al: ${A.background} background calls today of ${A.backgroundMax} · ${A.pressed} pressed of ${A.pressedMax}${A.refused ? ` · ${A.refused} refused at the line` : ''}${A.fills ? '' : ' · fills OFF'}${A.credit ? ` · OUT OF CREDIT since ${new Date(A.credit.since).toISOString().slice(0, 16).replace('T', ' ')} UTC (the API's answer; background calls wait)` : ''} · by module: ${Object.entries(A.by).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'} · the week: ${W.map(d => d.n).reverse().join(' ')}`); }
    if (G) lines.push(`  governor: rss ${n(G.rss)} MB of ${n(G.limit)} · load ${G.load != null ? G.load.toFixed(2) : '–'} · ${G.lane ? `lane: ${G.lane}` : 'lane free'}${G.booting ? ` · booting: ${G.booting}` : ''} · chores ${app.locals.governor.chores() ? 'on' : 'HELD'}`);
    if (H.disk) lines.push(`  disk: ${n(Math.round(H.disk.free / 1048576))} MB free of ${n(Math.round(H.disk.total / 1048576))} · db ${n(Math.round((H.db || 0) / 1048576))} MB`);
    lines.push('');
    lines.push('NEEDS THE HOUSE');
    const W = H.waiting || {};
    const needs = [];
    if (W.requests) needs.push(`${W.requests} license request${W.requests === 1 ? '' : 's'} waiting`);
    if (W.unpaid) needs.push(`${W.unpaid} licence${W.unpaid === 1 ? '' : 's'} awaiting payment (three days)`);
    const asks = t(() => db.prepare("SELECT COUNT(*) n FROM house_asks WHERE answered_at IS NULL").get().n); if (asks) needs.push(`${asks} asking to hang`);
    const apps = t(() => db.prepare("SELECT COUNT(*) n FROM applications WHERE status='new'").get().n); if (apps) needs.push(`${apps} application${apps === 1 ? '' : 's'}`);
    const prints = t(() => db.prepare("SELECT COUNT(*) n FROM print_orders WHERE status='asked'").get().n); if (prints) needs.push(`${prints} print${prints === 1 ? '' : 's'} asked for`);
    const claims = t(() => db.prepare("SELECT COUNT(*) n FROM disputes WHERE status='open'").get().n); if (claims) needs.push(`${claims} claim${claims === 1 ? '' : 's'} open`);
    const fb = t(() => db.prepare("SELECT COUNT(*) n FROM feedback WHERE done=0").get().n); if (fb) needs.push(`${fb} note${fb === 1 ? '' : 's'} from visitors`);
    lines.push(needs.length ? needs.map(x => '  ' + x).join('\n') : '  All clear.');
    lines.push('');
    lines.push(`The numbers: ${C.base}/studio/analytics · Health: ${C.base}/healthz`);
    lines.push('');
    lines.push('Watermark, a Krafft company');
    return lines.join('\n');
  }

  // The alarm: only what is wrong, at most once an hour, only when something is.
  function wrongs() {
    const A = app.locals.analytics; const H = A ? A.health() : {}; const F = process.faults || {}; const V = app.locals.vaultState || {};
    const out = [];
    // (#114) The hour's server errors: the kept health's count on the website (no statement over hits there); asked here
    // elsewhere. The hits keep seconds (this asked with milliseconds before, and always counted none).
    const five = H.fiveHour != null ? H.fiveHour : (t(() => db.prepare('SELECT COUNT(*) n FROM hits WHERE status>=500 AND at>=?').get(Math.floor(Date.now() / 1000) - 3600).n) || 0);
    if (five > ALARM_5XX) out.push(`${five} server errors in the last hour`);
    const lastFault = F.last && F.last.at && Date.now() - new Date(F.last.at).getTime() < 3600e3 ? F.last : null;
    if (lastFault) out.push(`a ${lastFault.kind} at ${when(lastFault.at)}: ${String(lastFault.message).slice(0, 160)}`);
    const G = app.locals.governor; if (ROLE.web && G && G.over && G.over()) out.push(`the website holds ${Math.round(process.memoryUsage().rss / 1048576)} MB, over its line of ${G.webLineMb} MB: restart the service and look at what grew`);
    if (H.register === false) out.push('the register fails to verify');
    // (27 Nov, #162) `stale` now also says a drill has not passed in time; each is named for what it is. A summary from
    // before that day (a kept health) has only `stale`, which meant the copy.
    if (H.backup && (H.backup.backupStale != null ? H.backup.backupStale : H.backup.stale)) out.push(`the last good backup is stale (${H.backup.last ? when(H.backup.last.at) : 'none'})`);
    if (H.backup && H.backup.drillStale) out.push(`no restore drill has passed in ${H.backup.drillDays} days (last passed ${H.backup.drill && H.backup.drill.passed ? when(H.backup.drill.passed) : 'never'}${H.backup.drill && !H.backup.drill.ok && H.backup.drill.error ? `; the last try: ${String(H.backup.drill.error).slice(0, 140)}` : ''})`);
    else { const D = t(() => app.locals.backup && app.locals.backup.drillFailedLately()); if (D) out.push(D.notRun ? `the restore drill was ${String(D.error || 'not run').slice(0, 200)} (asked again after tonight's copy)` : `the restore drill failed at "${D.step || 'a step not kept'}"${D.secs != null ? ` after ${D.secs} s` : ''}: ${String(D.error || '').slice(0, 160)} (tried again after tonight's copy)`); }
    if (V.lost && V.lost.length) out.push(`${V.lost.length} original${V.lost.length === 1 ? '' : 's'} not on disk and not in the vault: ${V.lost.slice(0, 5).join(', ')}`);
    if (H.fixity && H.fixity.failing) out.push(`${H.fixity.failing} fixity failure${H.fixity.failing === 1 ? '' : 's'}`);
    if (H.mail && H.mail.failed && H.mail.last && H.mail.last.error && H.mail.last.at && Date.now() - new Date(H.mail.last.at).getTime() < 3600e3) out.push(`mail failing: ${String(H.mail.last.error).slice(0, 120)}`);
    return out;
  }
  async function alarm({ force } = {}) {
    const w = wrongs(); if (!w.length && !force) return null;
    const last = +get('alarm_at') || 0; if (!force && Date.now() - last < 3600e3) return null;
    // (#362; Will, 7 Dec: "how do we make it where I don't get spammed") The same faults were told every hour for as
    // long as they stood: one standing fault was 24 letters a day. The same set is told once a day; a set that has
    // changed (a new fault, or one gone and another come) is still told within the hour.
    const sig = require('crypto').createHash('sha256').update(w.join('\n').replace(/\d+/g, '#')).digest('hex').slice(0, 16);
    if (!force && get('alarm_sig') === sig && Date.now() - last < 24 * 3600e3) return null;
    set('alarm_sig', sig);
    set('alarm_at', Date.now());
    const text = `Something is wrong at the house:\n\n${w.map(x => '  · ' + x).join('\n') || '  (nothing, a test)'}\n\nHealth: ${C.base}/healthz\n\nWatermark`;
    ledger.append(db, 'house.alarm', 'house', { n: w.length });
    if (mail.on()) await mail.send({ to: require('./address').alerts(), subject: `Watermark: ${w.length ? w[0] : 'the alarm, a test'}`, text }).catch(e => console.error('[digest] alarm', e.message));
    else console.log('[digest] alarm\n' + text);
    return w;
  }
  async function digest({ force } = {}) {
    const day = new Date().toISOString().slice(0, 10);
    if (!force) { if (new Date().getUTCHours() < HOUR) return null; if (get('digest_day') === day) return null; }
    set('digest_day', day);
    const text = compose();
    ledger.append(db, 'house.digest', 'house', {});
    if (mail.on()) await mail.send({ to: TO, subject: `Watermark, this morning: ${(text.split('\n').find(l => /THE NUMBER/.test(l)) || text.split('\n')[3]).trim().replace('THE NUMBER: ', '')}`, text }).catch(e => console.error('[digest]', e.message));
    else console.log('[digest]\n' + text);
    return text;
  }
  if (!app.locals.noTimers && ROLE.chores) {
    setInterval(() => digest().catch(() => {}), 10 * 60e3).unref();
    setInterval(() => alarm().catch(() => {}), 5 * 60e3).unref();
    setTimeout(() => digest().catch(() => {}), 120e3).unref();
  }
  app.locals.digest = { compose, digest, alarm, wrongs };
  return app.locals.digest;
}
module.exports = { mountDigest };
