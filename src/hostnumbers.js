'use strict';
// What a site's placements did (Studios, 8 Dec: "Numbers back. How many times the mark was pressed on Studios and how
// many readers reached a license page, weekly. It's a measure in the launch plan and I have no way to read it.").
// The house already counted, per work, per site, per day: a placement seen (`embed`) and the mark pressed (`open`).
// Two more are counted now, from the card's own links, which carry the site they were pressed on (?on=<host>):
// a reader who went through to the work (`through`) and one who reached its license page (`licence`).
// Read for the digest, by site and, where the house knows the story a picture came in with, by story. Counts only:
// no reader is named or followed, and a site's name is only ever the one the reader's browser was on.
const KINDS = ['embed', 'open', 'through', 'licence'];
const hostOf = s => { const h = String(s || '').toLowerCase().replace(/[^a-z0-9.\-:]/g, '').slice(0, 120); return /^[a-z0-9.-]+(:\d+)?$/.test(h) && h.length > 2 ? h : null; };
function numbers(db, { days = 7 } = {}) {
  try { db.exec('CREATE INDEX IF NOT EXISTS views_day ON views (day)'); } catch (e) { /* has it */ }
  const since = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  const hosts = new Map(); const at = h => { if (!hosts.has(h)) hosts.set(h, { host: h, embed: 0, open: 0, through: 0, licence: 0, stories: new Map() }); return hosts.get(h); };
  let rows = []; try { rows = db.prepare("SELECT v.host AS host, v.kind AS kind, SUM(v.count) AS n FROM views v WHERE v.day>=? AND v.host IS NOT NULL AND v.kind IN ('embed','open','through','licence') GROUP BY v.host, v.kind ORDER BY SUM(v.count) DESC LIMIT 400").all(since); } catch (e) { rows = []; }
  for (const r of rows) at(r.host)[r.kind] = Number(r.n) || 0;
  let st = []; try { st = db.prepare("SELECT v.host AS host, s.post_slug AS story, v.kind AS kind, SUM(v.count) AS n FROM views v JOIN (SELECT work_id, MIN(post_slug) AS post_slug FROM studios_imports WHERE work_id IS NOT NULL GROUP BY work_id) s ON s.work_id=v.work_id WHERE v.day>=? AND v.host IS NOT NULL AND v.kind IN ('embed','open','through','licence') GROUP BY v.host, s.post_slug, v.kind ORDER BY SUM(v.count) DESC LIMIT 600").all(since); } catch (e) { st = []; }
  for (const r of st) { const h = at(r.host); if (!h.stories.has(r.story)) h.stories.set(r.story, { story: r.story, embed: 0, open: 0, through: 0, licence: 0 }); h.stories.get(r.story)[r.kind] = Number(r.n) || 0; }
  return { days, since, hosts: [...hosts.values()].map(h => ({ ...h, stories: [...h.stories.values()].sort((a, b) => b.embed + b.open - a.embed - a.open).slice(0, 12) })).sort((a, b) => b.embed + b.open - a.embed - a.open).slice(0, 20) };
}
const N = n => Number(n || 0).toLocaleString('en-US');
const one = x => `${N(x.embed)} seen · ${N(x.open)} marks pressed · ${N(x.through)} went through to the work · ${N(x.licence)} reached a license page`;
function lines(db, o) {
  const R = numbers(db, o); if (!R.hosts.length) return [`ON OTHER SITES (${R.days} days)`, '  nothing seen on another site'];
  const out = [`ON OTHER SITES (${R.days} days, since ${R.since})`];
  for (const h of R.hosts) { out.push(`  ${h.host}: ${one(h)}`); for (const s of h.stories) out.push(`    ${s.story}: ${one(s)}`); }
  return out;
}
module.exports = { numbers, lines, hostOf, KINDS };
