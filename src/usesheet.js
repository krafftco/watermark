// The License sheet (11 Dec 2026). Will: "most people don't know to hit Watermark to toggle… tap a button and be able to
// see the different usage." One button on a picture opens this: every way the work may be used, each in plain words with
// its fee, and one press on to the license page with that use chosen. It is the wall label, not the picture: no price is
// shown on or over the photograph (Will, 22 Nov, #208); the prices are here, in plain figures, never "from".
// A fragment, not a page: public/license.js lays it over the picture so the picture stays in view. Without a script the
// button is an ordinary link to the work's record, where the same uses are.
// The uses and fees are the license page's own (app.js: `uses` listed by the work's rules, `priced` for this work), so the
// sheet can never offer what that page would refuse.
'use strict';
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const term = u => u.kind === 'print' ? 'Yours to keep' : u.term_months ? (u.term_months % 12 ? `${u.term_months} months` : `${u.term_months / 12} year${u.term_months > 12 ? 's' : ''}`) : 'For good';

// What the press on a row will do, said before it is pressed: license it, order it, ask for it, or it is already theirs.
function act(u, { approve, instant, held }) {
  if (held) return { word: 'Yours', kind: 'mine' };
  if (u.price_cents == null || u.needsMaster || !instant) return { word: 'Ask', kind: 'ask' };
  if (approve) return { word: 'Request', kind: 'ask' };
  if (u.price_cents === 0) return { word: 'License', kind: 'go' };
  return { word: u.kind === 'print' ? 'Order' : 'License', kind: 'go' };
}

function sheet({ excl = null, w, maker, uses, rules = { approve: false, never: [] }, mine = [], instant = false, record, money, tidy = s => s }) {
  const held = Object.fromEntries(mine.map(m => [m.key, m]));
  const first = String(maker.name || '').split(/\s+/)[0] || 'the maker';
  const rows = uses.map(u => { const a = act(u, { approve: rules.approve, instant, held: held[u.key] }); const fee = u.price_cents == null ? 'On request' : u.price_cents === 0 ? 'Credit only' : money(u.price_cents);
    const href = held[u.key] ? `/c/${esc(held[u.key].ref)}${held[u.key].download_token ? `?k=${esc(held[u.key].download_token)}` : ''}` : `/license/${esc(w.slug)}?use=${encodeURIComponent(u.key)}`;
    return `<li><a class="lcs-r lcs-${a.kind}" href="${href}"><span class="lcs-n"><b>${esc(u.name)}</b><small>${esc(u.description)} <i>${esc(term(u))}.</i>${u.needsMaster && !held[u.key] ? ` ${esc(first)} supplies the full file for this use.` : ''}</small></span><span class="lcs-f">${held[u.key] ? '' : esc(fee)}</span><span class="lcs-a">${esc(a.word)}</span></a></li>`; }).join('');
  return `<section class="lcs" aria-labelledby="lcs-h"><header class="lcs-hd"><img src="/img/${esc(w.slug)}/thumb" alt=""><div><p class="lcs-k">License</p><h2 id="lcs-h">${esc(tidy(w.title))}</h2><p class="lcs-by">${esc(maker.name)}</p></div></header>
${uses.length ? `<p class="lcs-l">How will you use it? ${rules.approve ? `${esc(first)} approves each license; you pay only once it is approved.` : 'Each fee is the maker’s own, paid to the maker.'}</p><ul class="lcs-u">${rows}</ul>` : `<p class="lcs-l">This work is not offered for license here.</p>`}
${excl ? `<p class="lcs-held">${esc(excl)}</p>` : ''}<p class="lcs-o"><a href="/buy/${esc(w.slug)}?ask=1">Something else? Ask ${esc(first)}</a>${maker.handle ? `<a href="/brands?to=${encodeURIComponent(maker.handle)}&amp;work=${encodeURIComponent(w.slug)}">A company with its own terms or its own paper? Agree them with ${esc(first)}</a>` : ''}${record ? `<a href="${esc(record)}">Its record: the number, the terms, the papers</a>` : ''}</p></section>`;
}
module.exports = { sheet, act };
