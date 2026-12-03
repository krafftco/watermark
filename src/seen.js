// What the house sees (Will, 2 Dec: "how can we make search better, for both the archive and for Wander"; he could not
// find his own picture of the Seine, because nothing about a river was ever written on it). A photograph that comes in
// from a camera has a file name, a day and sometimes a place: no words to find it by. The house looks at each one once
// and writes down, plainly, what is in the frame: the things, the place as it appears, the light, the weather, colour or
// black and white, the way it is held. Those words are for finding only (`works.seen_words`): they are never shown on the
// work as fact, never sent out in a file, and the maker can read and correct them (/account/works/:slug/seen).
//
// What it never does: say who anyone is. No names, no likeness to anyone, nothing of a person's race, faith, health or
// standing; a person is "a man in a red tie", "two children", and no more (docs/CHILD-SAFETY.md; no face recognition,
// ever). The reading is asked through the meter (src/spend.js, module `seen`), living makers' work first, newest first,
// and stops at the day's line. SEEN_FILL=0 turns the background reading off; AL_FILLS=0 turns off every such job.
'use strict';
const ROLE = require('./role');
const MODEL = () => process.env.SEEN_MODEL || 'claude-haiku-5-5';
const on = () => !!process.env.ANTHROPIC_API_KEY;
const SYSTEM = `You write search words for a photograph in a photographer's private archive, so they can find it again later by describing it.
Return one line of 18 to 30 short lower-case words or two-word phrases, separated by commas, and nothing else.
Say only what is plainly in the frame: the things and creatures, the setting (street, river, kitchen, mountain), architecture, weather, time of day, the light, the main colours, whether it is colour or black and white, whether the frame is horizontal or vertical, and what is happening.
People: say only what anyone could see (a man, two women, a child, a crowd; a red tie, a wedding dress, a uniform). Never name a person, never guess who someone is or resembles, and never say anything of race, ethnicity, religion, health, disability, sexuality or wealth.
Do not name a place unless a sign or a landmark in the frame makes it certain. No opinions, no praise, no sentences.`;

// The model's line, made safe to keep: words and commas only, each short, no more than forty of them.
function tidyWords(text) {
  const seenW = new Set(); const out = [];
  for (const raw of String(text || '').toLowerCase().replace(/[\r\n]+/g, ',').split(/[,;]+/)) {
    const w = raw.replace(/[^a-z0-9' -]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!w || w.length > 48 || w.split(' ').length > 6 || seenW.has(w)) continue;
    seenW.add(w); out.push(w); if (out.length >= 40) break;
  }
  return out.join(', ');
}

function mountSeen(app, { db, V, imageOf, makerOf, isStudio, fetchImpl = (...a) => fetch(...a) }) {
  const { esc, tidy } = V;
  if (!db.prepare("SELECT 1 FROM pragma_table_info('works') WHERE name='seen_words'").get()) db.exec('ALTER TABLE works ADD COLUMN seen_words TEXT');
  if (!db.prepare("SELECT 1 FROM pragma_table_info('works') WHERE name='seen_by'").get()) db.exec('ALTER TABLE works ADD COLUMN seen_by TEXT'); // 'house' | 'maker': a maker's own words are never written over

  async function read(w) {
    if (!on() || !w) return null;
    const img = await imageOf(w);
    const r = await fetchImpl('https://api.anthropic.com/v1/messages', {
      method: 'POST', signal: AbortSignal.timeout(45000),
      headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: MODEL(), max_tokens: 220, system: SYSTEM, messages: [{ role: 'user', content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: img.toString('base64') } },
        { type: 'text', text: 'The search words for this photograph.' },
      ] }] }),
    });
    if (!r.ok) throw new Error(`seen ${r.status}: ${(await r.text()).slice(0, 160)}`);
    const j = await r.json();
    const words = tidyWords((j.content || []).filter(b => b.type === 'text').map(b => b.text).join(' '));
    if (!words) return null;
    db.prepare("UPDATE works SET seen_words=?, seen_by='house' WHERE id=? AND COALESCE(seen_by,'')<>'maker'").run(words, w.id);
    return words;
  }

  // Living makers' work that has no words yet, newest first, a few at a time, each through the meter.
  let running = false;
  async function fill(limit = 200) {
    if (running || !on()) return 0; running = true; let n = 0;
    try {
      const ids = db.prepare("SELECT w.id FROM works w JOIN makers m ON m.id=w.maker_id WHERE w.seen_words IS NULL AND w.status IN ('held','hidden') AND m.kind='maker' ORDER BY w.id DESC LIMIT ?").all(Math.max(1, Math.min(500, Number(limit) || 200)));
      for (const { id } of ids) {
        const w = db.prepare('SELECT id, slug, original_file, maker_id, seen_words FROM works WHERE id=?').get(id); if (!w || w.seen_words) continue;
        if (app.locals.spend && !app.locals.spend.ok('seen')) break;
        try { if (await read(w)) n++; } catch (e) { if (app.locals.spend && app.locals.spend.heard && app.locals.spend.heard(e, 'seen')) break; console.error('[seen]', w.slug, e.message); if (/^seen (400|401|403|404|429|5\d\d)\b/.test(e.message)) break; }
        if (!app.locals.noTimers) await new Promise(r => setTimeout(r, 800));
      }
    } finally { running = false; }
    return n;
  }
  if (on() && process.env.SEEN_FILL !== '0' && process.env.NODE_ENV !== 'test' && ROLE.chores && app.locals.governor) { app.locals.governor.boot('seen fill', () => fill()); setInterval(() => fill().catch(() => {}), 20 * 60000).unref(); }

  // The maker reads what the house wrote for a photograph, and corrects it. Their words stand from then on.
  const own = (req, slug) => { const m = makerOf(req); const w = db.prepare('SELECT id, slug, title, maker_id, seen_words AS seen, seen_by FROM works WHERE slug=?').get(String(slug)); return w && ((m && m.id === w.maker_id) || isStudio(req)) ? w : null; };
  app.get('/account/works/:slug/seen', (req, res) => {
    const w = own(req, req.params.slug); if (!w) return res.redirect('/account');
    res.set('Cache-Control', 'private, no-store');
    res.send(V.layout({ title: `What the house sees · ${tidy(w.title)}`, bare: true, body: `<main class="dv dv-one seenp"><a class="dv-back" href="/account/table"><span>The Library</span></a><img class="dv-big" src="/img/${esc(w.slug)}/screen" alt="${esc(tidy(w.title))}"><section class="grp-dc seenp-c"><p class="k">For finding it again</p><h1>What the house sees.</h1><p class="dv-lede">${w.seen ? (w.seen_by === 'maker' ? 'These are your words. Search reads them; nobody else sees them.' : 'The house looked at this photograph once and wrote these words so you can find it by describing it. Search reads them; nobody else sees them. Change anything that is wrong.') : 'The house has not looked at this photograph yet. Write your own words, or leave it and they will come.'}</p>
<form method="post" class="seenp-f"><label for="seenp-w">Words, separated by commas</label><textarea id="seenp-w" name="seen" rows="5" maxlength="1200">${esc(w.seen || '')}</textarea><button class="buy-btn">Keep these words</button>${req.query.ok ? '<p class="seenp-ok" role="status">Kept.</p>' : ''}</form></section></main>` }));
  });
  app.post('/account/works/:slug/seen', require('express').urlencoded({ extended: false, limit: '8kb' }), (req, res) => {
    const w = own(req, req.params.slug); if (!w) return res.redirect('/account');
    const words = tidyWords(req.body && req.body.seen);
    db.prepare("UPDATE works SET seen_words=?, seen_by=? WHERE id=?").run(words || null, words ? 'maker' : null, w.id);
    res.redirect(`/account/works/${encodeURIComponent(w.slug)}/seen?ok=1`);
  });

  app.locals.seen = { read, fill, tidyWords, on };
  return app.locals.seen;
}
module.exports = { mountSeen, tidyWords };
