'use strict';
// Who is in the house, counted honestly (Will, 8 Dec: "we have all of the makers from public domain, those count, and
// we have several museums works, so we need to figure how we communicate that"; "what ever is right and honest").
// Until now "N makers" counted accounts with work on view: a museum's whole collection was one, and every artist of
// the past was none, their work sitting under the house's own account. And "each held by the person who made it" was
// untrue of every such work. Three figures now, each one countable from the house's own tables:
//   artists: everyone whose work is on view: the makers who keep their own work here, and every artist named on a work;
//   own:     the makers (and estates) who keep their own work here;
//   past:    artists whose work is in the public domain (by the same rule the artist's page states it: art.js);
//   named:   artists named on a work who are neither: a living painter whose work someone photographed, say.
// Where an original is kept (8 Dec, later): a work the house has from the public catalogue's own photograph carries the
// collection that keeps the original (facets.js, `keeper_qid`), so that much is countable: `kept` is those works and
// the collections among them. A work whose keeper is only in its caption is not counted; the figure is a floor. Counted at most once in five minutes: grouped questions, never the collection walked.
let KEPT = { at: 0, v: null };
function census(db, { rights, fresh = false } = {}) {
  if (!fresh && KEPT.v && Date.now() - KEPT.at < 300e3) return KEPT.v;
  const one = (sql, ...a) => { try { return Number(db.prepare(sql).get(...a).n) || 0; } catch (e) { return 0; } };
  const works = one("SELECT COUNT(*) n FROM works WHERE status='held'");
  const own = one("SELECT COUNT(DISTINCT w.maker_id) n FROM works w JOIN makers m ON m.id=w.maker_id WHERE w.status='held' AND w.artist_id IS NULL AND COALESCE(m.kind,'maker') IN ('maker','estate')");
  let rows = []; try { rows = db.prepare("SELECT a.id, a.name, a.born, a.died FROM artists a JOIN (SELECT artist_id FROM works WHERE status='held' AND artist_id IS NOT NULL GROUP BY artist_id) c ON c.artist_id=a.id LIMIT 20000").all(); } catch (e) { /* no hall yet */ }
  const y = new Date().getUTCFullYear();
  const pd = a => (rights ? rights(a).state === 'pd' : (a.died && y - a.died > 70) || (!a.died && a.born && y - a.born > 170));
  const past = rows.filter(pd).length, named = rows.length - past;
  const kept = { works: one("SELECT COUNT(*) n FROM works WHERE status='held' AND keeper_qid IS NOT NULL"), collections: one("SELECT COUNT(DISTINCT keeper_qid) n FROM works WHERE status='held' AND keeper_qid IS NOT NULL") };
  KEPT = { at: Date.now(), v: { works, artists: own + rows.length, own, past, named, kept } };
  return KEPT.v;
}
const N = n => Number(n || 0).toLocaleString('en-US');
// The sentence. Nothing is said of a part that is empty.
function line(c) {
  if (!c || !c.artists) return '';
  const parts = [];
  if (c.own) parts.push(`${N(c.own)} ${c.own === 1 ? 'keeps' : 'keep'} their own work here`);
  if (c.past) parts.push(`${N(c.past)} ${c.past === 1 ? 'is an artist' : 'are artists'} of the past, whose work is in the public domain`);
  if (c.named) parts.push(`${N(c.named)} ${c.named === 1 ? 'is' : 'are'} named on photographs of their work`);
  // No collection is said to have any part in the house: the sentence says where the originals are, and by whose account.
  const k = c.kept && c.kept.works && c.kept.collections ? ` The original${c.kept.works === 1 ? '' : 's'} of ${N(c.kept.works)} ${c.kept.works === 1 ? 'is' : 'are'} kept in ${N(c.kept.collections)} collection${c.kept.collections === 1 ? '' : 's'}, by the public record.` : '';
  return `${N(c.works)} work${c.works === 1 ? '' : 's'} by ${N(c.artists)} artist${c.artists === 1 ? '' : 's'}${parts.length > 1 ? `: ${parts.join('; ')}.` : '.'}${k}`;
}
const short = c => (c && c.artists > 1 ? `${N(c.artists)} artists` : '');
module.exports = { census, line, short, forget: () => { KEPT = { at: 0, v: null }; } };
