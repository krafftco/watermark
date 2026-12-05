// Who follows you (Will, 4 Dec: "there isn't a clarity around following people… the galleries and the curators want to
// know who is selling"). A follow stays private on the wall (museums.js: no counts in public; a page shows its
// collectors). This is the maker's own reading of it, at /account/following, and nobody else's:
//   - how many follow, and how many began in the last thirty days; the last six months, month by month;
//   - how many have collected the work, and how many of those also follow;
//   - who: a follower is named only where their own page is already public (a maker, or a collector who has opened
//     their gallery); anyone else is "a collector", with the day they began. Never an address.
// Nothing here is shown on the maker's public page.
'use strict';
function mountFollowing(app, { db, V, makerOf }) {
  const { esc } = V;
  try { db.exec('CREATE INDEX IF NOT EXISTS follows_target ON follows (kind, target)'); } catch (e) { console.error('[following] index', e.message); }
  const ago = days => new Date(Date.now() - days * 864e5).toISOString().slice(0, 19).replace('T', ' ');
  function read(m) {
    const n = Number(db.prepare("SELECT COUNT(*) AS n FROM follows WHERE kind = 'maker' AND target = ?").get(m.id).n) || 0;
    const recent = n ? Number(db.prepare("SELECT COUNT(*) AS n FROM follows WHERE kind = 'maker' AND target = ? AND at >= ?").get(m.id, ago(30)).n) || 0 : 0;
    const months = n ? db.prepare("SELECT substr(at, 1, 7) AS ym, COUNT(*) AS n FROM follows WHERE kind = 'maker' AND target = ? AND at >= ? GROUP BY substr(at, 1, 7) ORDER BY substr(at, 1, 7) LIMIT 12").all(m.id, ago(183)).map(r => ({ ym: r.ym, n: Number(r.n) })) : [];
    const collectors = Number(db.prepare("SELECT COUNT(DISTINCT l.buyer_id) AS n FROM licenses l JOIN works w ON w.id = l.work_id WHERE w.maker_id = ? AND l.collector_no IS NOT NULL AND l.status IN ('active','expired')").get(m.id).n) || 0;
    const both = n && collectors ? Number(db.prepare("SELECT COUNT(DISTINCT l.buyer_id) AS n FROM licenses l JOIN works w ON w.id = l.work_id WHERE w.maker_id = ? AND l.collector_no IS NOT NULL AND l.status IN ('active','expired') AND l.buyer_id IN (SELECT CAST(substr(f.who, 3) AS INTEGER) FROM follows f WHERE f.kind = 'maker' AND f.target = ? AND f.who LIKE 'b:%')").get(m.id, m.id).n) || 0 : 0;
    const rows = n ? db.prepare("SELECT who, at FROM follows WHERE kind = 'maker' AND target = ? ORDER BY at DESC, id DESC LIMIT 100").all(m.id) : [];
    const who = rows.map(r => {
      const id = Number(String(r.who).slice(2)) || 0; const day = String(r.at || '').slice(0, 10);
      if (String(r.who).startsWith('m:')) { const x = db.prepare('SELECT name, handle FROM makers WHERE id = ?').get(id); return x ? { name: x.name, href: `/m/${x.handle}`, day } : { name: 'An artist', day }; }
      const b = db.prepare('SELECT name, code, public FROM buyers WHERE id = ?').get(id);
      return b && Number(b.public) === 1 && b.name ? { name: b.name, href: b.code ? `/collector/${b.code}` : null, day } : { name: 'A collector', day };
    });
    return { n, recent, months, collectors, both, who };
  }
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const monthName = ym => { const [y, mo] = String(ym).split('-'); return `${MONTHS[Number(mo) - 1] || ''} ${y}`; };
  const dayName = d => { const [y, mo, dd] = String(d).split('-'); return y && mo && dd ? `${Number(dd)} ${MONTHS[Number(mo) - 1] || ''} ${y}` : ''; };
  const num = x => Number(x).toLocaleString('en-US');

  app.get('/account/following', (req, res) => {
    const m = makerOf(req); if (!m) return res.redirect('/signin?next=' + encodeURIComponent('/account/following'));
    const f = read(m); const first = String(m.name || '').split(/\s+/)[0] || 'you';
    const stat = (n, label) => `<li><b>${num(n)}</b><span>${label}</span></li>`;
    res.set('Cache-Control', 'private, no-store');
    res.send(V.layout({ title: 'Who follows you · Watermark', path: '/account/following', studio: true, body: `<section class="studio-wrap dvd fwr">
<header class="dvd-h"><div><p class="k">Your page</p><h1>Who follows you.</h1><p class="dvd-l">Only you see this. Your page shows no count of followers; it shows who has collected your work. Someone who follows you is shown your new work as it goes on view.</p></div></header>
<ul class="fwr-n">${stat(f.n, f.n === 1 ? 'follows you' : 'follow you')}${stat(f.recent, 'began in the last thirty days')}${stat(f.collectors, f.collectors === 1 ? 'has collected your work' : 'have collected your work')}${f.collectors ? stat(f.both, f.both === 1 ? 'of them also follows you' : 'of them also follow you') : ''}</ul>
${f.n ? `${f.months.length ? `<h2 class="fwr-h">By month</h2><ul class="fwr-m">${f.months.map(x => `<li><span>${esc(monthName(x.ym))}</span><b>${num(x.n)}</b></li>`).join('')}</ul>` : ''}
<h2 class="fwr-h">${f.n > f.who.length ? `The latest ${f.who.length}` : 'Everyone'}</h2><p class="fwr-note">A name is shown where that person&rsquo;s own page is public. Otherwise the house says only that a collector follows you.</p>
<ul class="fwr-l">${f.who.map(x => `<li>${x.href ? `<a href="${esc(x.href)}">${esc(x.name)}</a>` : `<span>${esc(x.name)}</span>`}<small>since ${esc(dayName(x.day))}</small></li>`).join('')}</ul>` : `<p class="dvd-empty">No one follows you yet. Follow sits under your name on <a href="/m/${esc(m.handle)}">your page</a>; when you send someone the page, this is where it shows.</p>`}
</section>` }));
  });
  app.locals.following = { read };
  return app.locals.following;
}
module.exports = { mountFollowing };
