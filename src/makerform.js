// The artist's form (Will, 4 Dec: "a recognizable and scalable artist page for the 21st century… what would every
// artist want if only someone built it for them"; "the cross between giving the right information and withholding,
// if it elevates the artist"). The rule: the page shows what the artist said and what is on record, and nothing the
// house would have to guess. The same parts, in the same order, for everyone; a part left empty is not shown, and the
// house never fills it.
//
//   line          one sentence, theirs, under the name (140)
//   lead_work     the photograph that opens the page (their choice; else the most regarded)
//   statement     in their words, under 150 words, dated the day it was last changed (statement_at)
//   since         the year they began (with `place` and, if they choose, `born`: the facts)
//   cv            { shows, pubs, held }: exhibitions, publications, collections; a line each, at most twelve
//   the doors     Commission, and the work itself (collect, license): the ways to approach them
//
// Kept on the maker's row; edited on /account/profile (src/account-views.js, saved from src/accounts.js by `save`);
// the lead is also set from the Library's menu. Shown by `sheet` on the page (views.js `makerPage`) and by `head`
// values on a phone (src/grid.js).
'use strict';

function mountMakerForm(app, { db, V, makerOf }) {
  const { esc } = V;
  for (const [c, t] of [['line', 'TEXT'], ['statement', 'TEXT'], ['statement_at', 'TEXT'], ['since', 'INTEGER'], ['cv', 'TEXT'], ['lead_work', 'TEXT']]) { if (!db.prepare("SELECT 1 FROM pragma_table_info('makers') WHERE name=?").get(c)) db.exec(`ALTER TABLE makers ADD COLUMN ${c} ${t}`); }
  const text = (v, n) => String(v == null ? '' : v).replace(/<[^>]*>/g, '').replace(/[ \t]+/g, ' ').trim().slice(0, n);
  const lines = v => String(v == null ? '' : v).split(/\r?\n/).map(l => text(l, 180)).filter(Boolean).slice(0, 12);
  const words = s => (String(s || '').trim().match(/\S+/g) || []).length;
  const WORDS = 150;
  const cvOf = m => { let c = {}; try { c = JSON.parse(m.cv || '{}') || {}; } catch (e) { c = {}; } return { shows: Array.isArray(c.shows) ? c.shows : [], pubs: Array.isArray(c.pubs) ? c.pubs : [], held: Array.isArray(c.held) ? c.held : [] }; };
  const first = n => String(n || '').trim().split(/\s+/)[0] || '';
  const monthOf = v => { const t = v ? new Date(String(v).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(v)) ? '' : 'Z')) : null; return t && !isNaN(t) ? t.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : ''; };

  // Saved with the profile. A statement over the length is kept to its first 150 words (the form says so and counts).
  function save(m, b) {
    const line = text(b.line, 140).replace(/\s*\n\s*/g, ' ');
    let st = String(b.statement == null ? '' : b.statement).replace(/<[^>]*>/g, '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    if (words(st) > WORDS) { let n = 0; st = st.replace(/\S+/g, w => (++n <= WORDS ? w : '')).replace(/[ \t]+\n/g, '\n').trim(); }
    st = st.slice(0, 1600);
    const was = db.prepare('SELECT statement FROM makers WHERE id=?').get(m.id) || {};
    const y = parseInt(b.since, 10), now = new Date().getFullYear();
    const cv = { shows: lines(b.cv_shows), pubs: lines(b.cv_pubs), held: lines(b.cv_held) };
    db.prepare('UPDATE makers SET line=?, statement=?, since=?, cv=? WHERE id=?').run(line || null, st || null, y >= 1900 && y <= now ? y : null, cv.shows.length || cv.pubs.length || cv.held.length ? JSON.stringify(cv) : null, m.id);
    if ((was.statement || '') !== st) db.prepare("UPDATE makers SET statement_at=? WHERE id=?").run(st ? new Date().toISOString().slice(0, 19).replace('T', ' ') : null, m.id);
  }
  // The fields, for the profile's form.
  function fields(m) {
    const c = cvOf(m), n = words(m.statement);
    return `<fieldset class="wide afm-f"><legend>Your page <small>the same parts for every artist; what you leave empty is not shown</small></legend>
<label>One sentence, under your name <small>yours, not a description of you; 140 characters</small><input name="line" maxlength="140" value="${esc(m.line || '')}" placeholder="I photograph…"></label>
<label>Your statement <small>in your words, up to ${WORDS}; it is dated the day you change it${n ? ` · ${n} now` : ''}</small><textarea name="statement" rows="7" maxlength="1600">${esc(m.statement || '')}</textarea></label>
<label>Working since <small>the year</small><input name="since" inputmode="numeric" maxlength="4" value="${esc(m.since || '')}" style="max-width:8em"></label>
<label>Exhibitions <small>a line each, the year first: 2026, title, the place</small><textarea name="cv_shows" rows="4">${esc(c.shows.join('\n'))}</textarea></label>
<label>Publications <small>a line each</small><textarea name="cv_pubs" rows="3">${esc(c.pubs.join('\n'))}</textarea></label>
<label>Collections that hold your work <small>a line each</small><textarea name="cv_held" rows="3">${esc(c.held.join('\n'))}</textarea></label>
<p class="note">The photograph that opens your page is the one you regard most. To choose another: in the Library, open a photograph’s menu and choose “Open my page with this”.${m.lead_work ? ' <label class="chk"><input type="checkbox" name="lead_clear" value="1"> Go back to the most regarded</label>' : ''}</p></fieldset>`;
  }
  // The lead: a work of the maker's own, on view.
  const leadOf = m => (m && m.lead_work ? db.prepare("SELECT id, slug, title, width, height FROM works WHERE slug=? AND maker_id=? AND status='held' AND COALESCE(keep_back,0)=0").get(String(m.lead_work), m.id) : null) || null;
  app.post('/account/profile/lead', require('express').urlencoded({ extended: false, limit: '4kb' }), (req, res) => {
    const m = makerOf(req); if (!m) return res.sendStatus(401);
    const slug = String((req.body || {}).slug || '').slice(0, 200);
    const w = slug ? db.prepare("SELECT slug, status FROM works WHERE slug=? AND maker_id=?").get(slug, m.id) : null;
    if (slug && !w) return res.status(404).json({ error: 'That photograph is not in your Library.' });
    if (w && w.status !== 'held') return res.status(409).json({ error: 'Only a photograph on view can open your page. Put it on view first.' });
    db.prepare('UPDATE makers SET lead_work=? WHERE id=?').run(w ? w.slug : null, m.id);
    res.json({ ok: true, lead: w ? w.slug : null });
  });

  // The page's form: the statement, the facts, the lists, the doors. '' when the maker has filled none of it.
  function sheet(m, { slug, n = 0 } = {}) {
    if (!m || (m.kind && m.kind !== 'maker')) return '';
    const c = cvOf(m), f = first(m.name), st = String(m.statement || '').trim();
    const facts = [m.born_show && m.born ? ['Born', esc(m.born)] : null, m.place ? ['Based', esc(m.place)] : null, m.since ? ['Working since', esc(m.since)] : null].filter(Boolean);
    const list = (title, l) => (l.length ? `<div class="afm-l"><h3>${title}</h3><ul>${l.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '');
    const lists = list('Exhibitions', c.shows) + list('Publications', c.pubs) + list('Collections', c.held);
    if (!st && !lists && !m.since) return ''; // a place alone is already said beside the name
    return `<section class="afm" aria-label="${esc(m.name)}: statement and biography"><div class="afm-w">
${st ? `<div class="afm-s"><p class="k">Statement</p>${st.split(/\n{2,}/).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('')}<p class="afm-by">${esc(m.name)}${monthOf(m.statement_at) ? `, ${esc(monthOf(m.statement_at))}` : ''}</p></div>` : ''}
${facts.length || lists ? `<div class="afm-b">${facts.length ? `<dl class="afm-d">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>` : ''}${lists}</div>` : ''}
<p class="afm-doors"><a href="/commission?to=${esc(m.handle)}">Commission ${esc(f)}</a>${n ? `<a href="/wander?maker=${encodeURIComponent(slug || m.handle)}">Collect or license the work</a>` : ''}</p>
</div></section>`;
  }
  // One sentence for the phone's header: theirs, or none.
  const lineOf = m => text(m && m.line, 140);

  app.locals.makerForm = { save, fields, sheet, leadOf, lineOf, cvOf, WORDS };
  return app.locals.makerForm;
}
module.exports = { mountMakerForm };
