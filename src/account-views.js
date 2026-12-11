// What a maker sees in their own Watermark account, and the Studio page that invites them.
const { layout, esc, money, date, setDeskPath, VER } = require('./views');

function signedOut() {
  return layout({ title: 'Your room · Watermark', studio: true, body: `<section class="narrow"><p class="k">For makers</p><h1>Sign in to your room.</h1>
<p class="lede">The email your studio is under, and a six-digit code comes back; or the passkey you saved. No password.</p>
<p><a class="buy-btn" href="/signin?next=/account">Sign in</a></p>
<p class="note">Not a maker here yet? <a href="/join">Open your studio</a>: it takes a minute.</p></section>` });
}

// Open a studio: a name and an email, and you are in.
// By invitation. Watermark shows work a curator has looked at; the door is an application, read by the house.
function join({ err = null, sent = false, name = '', email = '' }) {
  const msg = { name: 'Your name, as it would appear beside your work.', email: 'An email address we can write to.', known: 'There is already a studio under that email. <a href="/signin?next=/account">Sign in</a> and it opens.', work: 'Show us where the work can be seen: a site, a book, a gallery, an Instagram.' }[err];
  if (sent) return layout({ title: 'Received · Watermark', body: `<section class="narrow jn"><p class="k">For makers</p><h1>Received.</h1>
<p class="lede">Thank you. Every application is read by the house, in the order it arrives, with the work in front of us. If the work is ready, an invitation comes by mail; if not yet, a word on why. We do not hurry this.</p>
<p class="sr-also"><a href="/artists">The artists whose work hangs here</a> · <a href="/collection">The collection</a></p></section>` });
  return layout({ title: 'By invitation · Watermark', desc: 'Watermark holds work a curator has looked at. Apply with yours.', path: '/join', body: `<section class="narrow jn"><p class="k">For makers</p><h1>By invitation.</h1>
<p class="lede">Watermark is not a place to upload. It is a house that holds work the way a gallery or a museum does: looked at first, then kept, shown, collected and licensed at the source, with the maker's copyright intact and ${require('./fee').yours(85, 'theirs')}. An invitation means a curator has stood in front of your work and said it is ready to be shown. You have to work for it; that is the point.</p>
<p class="lede">What hangs here is work worth presenting, at the level of thought of a great museum. The beautiful rises; the body of work is kept whole. Nothing pornographic; a nude is a thoughtful nude or it does not hang. No identifiable people without their consent.</p>
<h2>Open your studio</h2>
${msg ? `<p class="err">${msg}</p>` : ''}
<form method="post" action="/apply" class="form">
<label>Your name<input name="name" value="${esc(name)}" required autocomplete="name" autofocus></label>
<label>Email<input name="email" type="email" value="${esc(email)}" required autocomplete="email"></label>
<label>Where the work can be seen<input name="portfolio" placeholder="A site, a book, a gallery, an Instagram" required></label>
<label>Your practice <small>a few words</small><input name="practice" placeholder="Documentary; architecture; the street; an estate"></label>
<label>What you would bring<textarea name="note" rows="4" placeholder="What the work is, how much of it there is, and why it should be kept."></textarea></label>
<button class="buy-btn">Apply</button>
<p class="note">Applications are read by people. If an invitation comes, your studio opens from the letter; nothing is public until you publish it, and each publication is your word that the work is yours. <a href="/terms">The terms</a>.</p></form>
<p class="sr-also">Already a maker? <a href="/account">Sign in</a>.</p></section>` });
}
// The maker's profile: what their page says about them.
function profile({ m, saved = null, slug, intros = '', form = '' }) {
  setDeskPath('/account/profile');
  return layout({ title: 'Your profile · Watermark', studio: true, body: `<section class="narrow pf-ed"><p class="k">Your studio</p><h1>Your page.</h1>
<p class="lede">This is what people find at <a href="/m/${esc(slug)}">${esc(require('./address').host())}/m/${esc(slug)}</a>: who you are, where you work, and your work.</p>
${saved ? '<p class="ok">Saved.</p>' : ''}
<form method="post" action="/account/profile" enctype="multipart/form-data" class="form">
<div class="pf-por">${m.portrait ? `<img src="/portrait/${esc(m.handle)}?v=${esc(m.portrait)}" alt="">` : '<span class="pf-none"></span>'}<label class="pf-up"><input type="file" name="portrait" accept="image/*"><span>${m.portrait ? 'Change the portrait' : 'Add a portrait'}</span></label>${m.portrait ? '<label class="chk"><input type="checkbox" name="remove_portrait" value="1"> Remove it</label>' : ''}</div>
<label>Name<input name="name" value="${esc(m.name)}" required></label>
<label>Studio or house<input name="house" value="${esc(m.house || '')}"></label>
<label>Where you work<input name="place" value="${esc(m.place || '')}" placeholder="New York"></label>
<label>The year you were born <small>shown beside your name only if you choose, the way a museum label reads (b. 1991)</small><input name="born" inputmode="numeric" maxlength="4" value="${esc(m.born || '')}" style="max-width:8em"></label><label class="cr-att"><input type="checkbox" name="born_show" value="1"${m.born_show ? ' checked' : ''}> Show it beside my name</label>
<label>About you <small>a few lines, in your words</small><textarea name="bio" rows="5" maxlength="700">${esc(m.bio || '')}</textarea></label>
${form || ''}
<label>Website<input name="site" value="${esc(m.site || '')}" placeholder="yourname.com"></label>
<label>Instagram<input name="instagram" value="${esc(m.instagram || '')}" placeholder="@yourname"></label>
<label>Other addresses that open your studio<input name="emails" value="${esc(m.emails || '')}" placeholder="you@gmail.com, you@work.com" inputmode="email"><small>Sign in with any of them and both your studio and your gallery open.</small></label>
<fieldset class="wide pf-links"><legend>Elsewhere <small>writing, film, music, a shop; up to six</small></legend>${(() => { let L = []; try { L = JSON.parse(m.links || '[]'); } catch (e) { /* none */ } return [0, 1, 2, 3, 4, 5].map(i => `<div class="pf-link"><input name="link_label" value="${esc((L[i] || {}).label || '')}" placeholder="${['Writing', 'Film', 'Music', 'Shop', 'Books', 'Talks'][i]}" maxlength="40"><input name="link_url" value="${esc((L[i] || {}).url || '')}" placeholder="https://" maxlength="300"></div>`).join(''); })()}</fieldset>
<button class="btn">Save</button></form>
<p class="sr-also"><a href="/account">Your studio</a> &middot; <a href="/account/upload">Add work</a></p></section>${intros}` });
}
function gone() {
  return layout({ title: 'Link used · Watermark', studio: true, body: `<section class="narrow"><p class="k">Your account</p><h1>This link has been used.</h1>
<p class="lede">Each sign-in link works once. If this is your device, you are probably already signed in: <a href="/account">open your account</a>. On another device, sign in with the same address and the house sends a code.</p><p><a class="buy-btn" href="/signin?next=/account">Sign in with your email</a></p></section>` });
}

function studioAccounts({ list, base, notice, intros = '', asks = '', week = null }) {
  const rows = list.map(m => `<tr><td><b>${esc(m.name)}</b>${m.house ? `<br><small>${esc(m.house)}</small>` : ''}</td><td>${m.kind === 'estate' ? 'Estate' : m.kind === 'institution' ? 'Institution' : m.kind === 'company' ? 'Company' : m.kind === 'gallery' ? 'Gallery' : m.kind === 'writer' ? 'Writer' : 'Maker'}</td><td>${m.works}</td><td>${m.joined_at ? 'Joined ' + date(m.joined_at) : 'Invited'}${week && m.kind === 'maker' && m.joined_at ? `<br><small class="ac-week">${esc(week(m))}</small>` : ''}</td>
<td>${m.door === 'record' ? `<form method="post" action="/studio/accounts/${m.id}/invite" class="inline"><button class="link">Invite to the house</button></form> ` : ''}${m.invite_token ? `<input class="copy" readonly value="${esc(base)}/account/join/${esc(m.invite_token)}" onclick="this.select()">` : `<form method="post" action="/studio/accounts/${m.id}/link" class="inline"><button class="link">New sign-in link</button></form>`}</td>
<td class="ac-doors"><a href="/account?maker=${esc(m.handle)}">Studio</a> <a href="/account/requests?maker=${esc(m.handle)}">Requests</a> <a href="/account/payouts?maker=${esc(m.handle)}">Statement</a> <a href="/account/prices?maker=${esc(m.handle)}">Prices</a> <a href="/m/${esc(m.handle)}">Page</a> <form method="post" action="/studio/accounts/${m.id}/standing" class="inline"><button class="link">${m.standing === 'held' ? 'Release' : 'Hold'}</button></form></td></tr>`).join('');
  return layout({ studio: true, title: 'Accounts · Watermark', body: `<section class="studio-wrap">${require('./studio-views').nav('/studio/accounts')}
<p class="k">Accounts</p><h1>Every maker, their own Watermark.</h1>${asks}
${notice ? `<p class="ok">${esc(notice)}</p>` : ''}
<p class="lede">Watermark is by invitation: applications arrive at Studio → Makers; approving one opens an account here and mails the invitation. You can also invite a maker or an estate with a sign-in link. Hold a maker and their work goes private until you release them. ${require('./fee').on() ? 'The price of every sale is theirs.' : 'They keep 85% of every sale.'}</p>
<p class="note">Every door of a maker's studio opens for you from this table: their dashboard, their requests, their statement, their prices, their public page. You are shown as the Studio while you are in it; looking changes nothing.</p>
<table class="tbl"><thead><tr><th>Account</th><th>Kind</th><th>Works</th><th>Status</th><th>Sign-in link</th><th>Their doors</th></tr></thead><tbody>${rows}</tbody></table>
<h2>Invite a maker or an estate</h2>
<form method="post" action="/studio/accounts" class="form inline-form"><label>Name<input name="name" required placeholder="Greg Williams"></label><label>Email<input name="email" type="email" placeholder="Optional"></label><label>Studio or estate<input name="house" placeholder="Optional"></label>
<label>Kind<select name="kind"><option value="maker">Maker</option><option value="estate">Estate</option><option value="institution">Institution: a museum, a library, an archive</option><option value="company">Company: its archive, its products and its collection</option><option value="custodian">Custodian: a freeport, an art store, a registrar who holds works for owners</option><option value="gallery">Gallery: represents makers, mounts shows</option></select></label><button>Create the account</button></form></section>${intros}` });
}

const I = require('./icons');
const quietNow = () => { try { return require('./views').isQuiet(); } catch (e) { return false; } }; // the maker's week (8 Nov): the desk shows the path to a first sale
function dashboard({ shared = null, sharedLine = null, keys = [], role = null, m, pct, works, jewels, byUse, recent, totals, toMaker, multiple, viewing, need, keyed = true, welcome = false, stars = null, starCounts = [], at = null, older = null, newer = null, maker = null, culled = null, keeping = null, asks = 0, prints = null, owed = 0, claims = 0, pairs = 0, edit = null, rep = null, steps = null, batch = '', ok = null, almanack = null, stands = '', standOf = null }) {
  setDeskPath('/account');
  // (#78) `works` is one page of the holdings (the newest, or what a search found); the counts are the database's.
  const DP = require('./deskpage');
  const grade = w => `<form method="post" action="/account/works/${esc(w.slug)}/stars" class="st" data-stars="${w.stars}" data-slug="${esc(w.slug)}">${viewing ? `<input type="hidden" name="maker" value="${esc(m.handle)}">` : ''}${[1, 2, 3, 4, 5].map(n => `<button name="n" value="${n}" class="${w.stars >= n ? 'on' : ''}" aria-label="${n} star${n === 1 ? '' : 's'}" title="${n}">&#9733;</button>`).join('')}</form>`;
  const counts = starCounts; const shownOf = stars ? (counts.find(([n]) => n === stars) || [0, 0])[1] : totals.works;
  const hidden = viewing ? `<input type="hidden" name="maker" value="${esc(m.handle)}">` : '';
  const star = w => `<form method="post" action="/account/works/${esc(w.slug)}/jewel" class="inline">${hidden}<button class="jw${w.curated ? ' on' : ''}" title="${w.curated ? 'Remove from your jewels' : 'Mark as a jewel'}" aria-pressed="${w.curated ? 'true' : 'false'}">${w.curated ? '&#9733;' : '&#9734;'}</button></form>`;
  const jewel = w => `<a class="ac-j" id="j-${esc(w.slug)}" href="/w/${esc(w.slug)}"><span class="ac-jf"><img src="/img/${esc(w.slug)}/thumb" alt="${esc(w.title)}" loading="lazy" draggable="false"></span><b>${esc(w.title)}</b><span>${money(toMaker(w.gross))} &middot; ${w.seen30} seen</span></a>`;
  const pub = w => viewing ? `<span class="ac-st">${w.status === 'held' ? 'Public' : 'Private'}</span>` : w.status === 'held'
    ? `<form method="post" action="/account/works/${esc(w.slug)}/show" class="inline"><button class="link ac-st">Public</button></form>`
    : `<details class="ac-pub"><summary>Private &middot; <u>Publish</u></summary><form method="post" action="/account/works/${esc(w.slug)}/show"><label><input type="checkbox" name="attest" value="1" required> I hold the rights, and releases for anyone identifiable, and I accept <a href="/legal/makers" target="_blank">the Maker Agreement</a></label><button>Publish</button></form></details>`;
  const row = w => `<div class="hd-row ac-row${viewing ? '' : ' ac-row-bt'}" id="w-${esc(w.slug)}">${viewing ? '' : `<label class="bt-ck"><input type="checkbox" form="batchForm" name="slugs" value="${esc(w.slug)}" aria-label="Select"></label>`}<a href="/w/${esc(w.slug)}"><img src="/img/${esc(w.slug)}/thumb" alt="${esc(w.title || 'A work')}" loading="lazy" draggable="false"></a>
<span class="hd-t"><b><a href="${viewing ? `/w/${esc(w.slug)}` : `/account/works/${esc(w.slug)}`}"${viewing ? '' : ' title="Its record: title, terms, prints and prices"'}>${esc(w.title)}</a></b><small>${esc(w.place || '')}${viewing ? '' : `${w.place ? ' &middot; ' : ''}<a href="/voices/${esc(w.slug)}">Add your voice</a>`}</small>${shared && sharedLine && shared[w.id] ? sharedLine(w, shared[w.id]) : ''}</span>
<span>${pub(w)}${(s => (s ? `<a class="wis-w" href="${viewing ? `/w/${esc(w.slug)}` : `/account/works/${esc(w.slug)}#stands`}" title="${esc(s.line)}">${esc(s.t)}</a>` : ''))(standOf ? standOf(w) : null)}</span><span class="hd-c">${w.shares + w.licenses}</span><span class="hd-c">${w.seen30}</span><span class="hd-v">${money(toMaker(w.gross))}</span><span class="ac-star">${grade(w)}</span></div>`;
  const collected = byUse.filter(u => u.key === 'social').reduce((a, u) => a + u.gross, 0), licensed = byUse.filter(u => u.key !== 'social').reduce((a, u) => a + u.gross, 0);
  const share = c => (collected + licensed ? Math.round(100 * c / (collected + licensed)) : 0);
  const privateN = totals.private || 0;
  const needs = viewing ? [] : [
    asks ? `<li><a href="/account/requests"><b>${asks}</b> request${asks === 1 ? '' : 's'} waiting for your answer<span>&rarr;</span></a></li>` : '',
    rep ? `<li><a href="/account/representation"><b>${esc(rep)}</b> offers to represent you<span>&rarr;</span></a></li>` : '',
    claims ? `<li><a href="/account/claims"><b>${claims}</b> claim${claims === 1 ? '' : 's'} about your work waiting for your answer<span>&rarr;</span></a></li>` : '',
    keeping && keeping.over ? `<li><a href="/account/keeping"><b>${keeping.works}</b> works held, above the ${esc(keeping.tier.name)} line; see Keeping<span>&rarr;</span></a></li>` : '',
    owed >= 100 ? `<li><a href="/account/payouts"><b>${money(owed)}</b> owed to you; see the statement, add your bank<span>&rarr;</span></a></li>` : '',
    privateN ? `<li><a href="#holdings"><b>${privateN}</b> photograph${privateN === 1 ? '' : 's'} waiting to be published<span>&rarr;</span></a></li>` : '',
    !totals.jewels && totals.works ? `<li><a href="#holdings"><b>&#9734;</b> Star the works that matter most; collectors see them first<span>&rarr;</span></a></li>` : '',
  ].filter(Boolean);
  // The desk (Will, 23 Oct: "the back of house as beautifully designed as the front; one screen; anybody could manage it"):
  // the line (today, this month, what needs you), then three columns of rows with one verb each (Needs you · The work ·
  // Money); the figures that were paragraphs are rows; everything else is in the rail. No paragraphs on the desk.
  const bank = totals.bank;
  const needRows = viewing ? [] : [
    prints && prints.n ? [`/account/works/${esc(prints.slug)}#prints`, 'See the order', `${prints.n} print${prints.n === 1 ? '' : 's'} sold, waiting with you to hand over or send`] : null,
    asks ? ['/account/requests', 'Answer', `${asks} request${asks === 1 ? '' : 's'} waiting`] : null,
    pairs ? ['/account/pairs', 'Confirm', `${pairs} picture${pairs === 1 ? '' : 's'} that look${pairs === 1 ? 's' : ''} like one${pairs === 1 ? '' : 's'} you hold`] : null,
    claims ? ['/account/claims', 'Answer', `${claims} claim${claims === 1 ? '' : 's'} about your work`] : null,
    rep ? ['/account/representation', 'Decide', `${rep} offers to represent you`] : null,
    owed >= 100 && !bank ? ['/account/payouts', 'Add your bank', `${money(owed)} is owed to you`] : null,
    privateN ? ['/account/table?f=private', 'Publish', `${privateN} work${privateN === 1 ? '' : 's'} waiting in the vault`] : null,
    keeping && keeping.over ? ['/account/keeping', 'See Keeping', `${keeping.works} works held, above the ${keeping.tier.name} line`] : null,
    !totals.jewels && totals.works ? ['/account/table', 'Grade', 'Star the works that matter most'] : null,
  ].filter(Boolean);
  const G = role && role.kind === 'gallery' ? role : null, N = role && role.kind === 'institution' ? role : null;
  if (G && G.offered && !viewing) needRows.unshift(['/account/gallery', 'Waiting', `${G.offered} offer${G.offered === 1 ? '' : 's'} of representation awaiting the maker`]);
  if (N && N.rights && !viewing) needRows.unshift(['/account/rights', 'Answer', `${N.rights} rights request${N.rights === 1 ? '' : 's'} waiting`]);
  const workRows = G ? [
    ['/account/gallery', 'Represents', `${G.represents} maker${G.represents === 1 ? '' : 's'}`],
    ['/yours?tab=walls', 'Shows', `${G.shows} wall${G.shows === 1 ? '' : 's'} hung`],
    ['/account/gallery', 'Offer representation', 'By handle, or your standing link'],
    [`/m/${esc(m.handle)}`, 'Your page', 'Represents and Shows, as the public sees them'],
    ['#holdings', 'The holdings', `${totals.works} held · ${totals.public} public`],
  ] : N ? [
    ['#holdings', 'The collection', `${totals.works} held · ${totals.public} public · ${N.open} open access`],
    ['/account/rights', 'The rights desk', N.rightsOpen ? 'Open: one door for every request' : 'Closed: open it in settings'],
    ['/account/staff', 'The team', `${N.team} seat${N.team === 1 ? '' : 's'}`],
    viewing ? null : ['/account/upload', 'Add work', 'Into the vault'],
    ['/account/house', 'Your own house', m.white_on ? m.white_domain || 'On' : 'A white label on your domain'],
    [`/m/${esc(m.handle)}`, 'Your page', 'As the public sees it'],
  ] : [
    viewing ? null : ['/account/upload', 'Add work', 'Into the vault'],
    viewing ? null : ['/account/hang', 'Hang your best', 'Your graded work, sorted into what can hang now and what wants one look'],
    ['/account/table', 'The Library', `${totals.works} held · ${totals.public} public · ${totals.jewels} jewel${totals.jewels === 1 ? '' : 's'}: select, grade, publish`],
    ['/account/prices', 'Your prices', byUse.filter(u => u.key !== 'delivery').map(u => u.name).slice(0, 3).join(', ')],
    [`/m/${esc(m.handle)}`, 'Your page', m.bio ? 'As the public sees it' : 'Add a portrait and a line'],
    edit && totals.works >= 5 ? ['/account#holdings', 'The edit', `Standing ${edit.now.standing}${edit.best && edit.best.from ? ` · culling from ${'★'.repeat(edit.best.from)} would give ${edit.best.standing}` : ''}`] : null,
    viewing ? null : ['/account/deliveries', 'Deliver an album', 'To a client or a friend'],
    viewing || quietNow() ? null : ['/account/desk', 'The Writer’s Desk', 'A manuscript: the binder, the drafts, the press'],
    viewing || quietNow() ? null : ['/draw/mine', 'Draw', 'A sheet with real brushes, layers and the easel’s tools; your drawings'],
    viewing || !almanack || quietNow() ? null : ['/account/almanack', almanack.has ? `${almanack.y}’s almanack` : 'The almanack', almanack.has ? 'Set; remake it as the year goes on' : `Your ${almanack.y} as one book, in one press`],
  ].filter(Boolean);
  const moneyRows = [
    G ? ['/account/payouts', 'Representation', `${money(G.cutsMonth)} this month · ${money(G.cuts)} in all`] : null,
    ['/account/payouts', 'This month', `${money(totals.month)} · ${totals.monthN} sale${totals.monthN === 1 ? '' : 's'}`],
    ['/account/payouts', 'All time', `${money(totals.earned + (totals.tips || 0) + (totals.royalties || 0))} · ${totals.shares} collected`],
    ['/account/payouts', owed >= 100 ? 'Owed to you' : 'The statement', owed >= 100 ? money(owed) : 'Every sale, line by line'],
    viewing ? null : ['/account/payouts', bank ? 'Your bank' : 'Add your bank', bank ? 'Connected' : 'Paid by hand until then'],
    totals.royalties ? ['/account/payouts', 'Royalties', `${money(totals.royalties)} from ${totals.resales} resale${totals.resales === 1 ? '' : 's'}`] : null,
    ['/share', 'The split', require('./fee').on ? 'The price is yours; the house’s share is on top' : `You keep ${pct}% of every sale`],
  ].filter(Boolean);
  const col = (title, rows0, empty) => { const rows = (rows0 || []).filter(Boolean); return `<section class="dk2-col"><h2>${title}</h2>${rows.length ? `<ul>${rows.map(([href, verb, line]) => `<li><a href="${href}"><b>${esc(verb)}</b><span>${esc(line)}</span></a></li>`).join('')}</ul>` : `<p class="dk2-empty">${empty}</p>`}</section>`; };
  // (11 Dec, the desk walk) When someone is waiting on the maker (a request, a print to hand over, a claim), the desk comes
  // before the first steps: what waits is said first, once.
  const urgent = !viewing && !!(asks || (prints && prints.n) || claims);
  const desk = () => `<section class="dk2" aria-label="The desk">
<header class="dk2-line"><span><b>${money(totals.today)}</b><i>today${totals.todayN ? ` · ${totals.todayN}` : ''}</i></span><span><b>${money(totals.month)}</b><i>this month</i></span><span><b>${needRows.length}</b><i>need${needRows.length === 1 ? 's' : ''} you</i></span>${keys.length && !quietNow() ? `<a href="/keys" class="dk2-key">${I.key}<i>No. ${keys[0].no}</i></a>` : ''}</header>
<div class="dk2-cols">${col('Needs you', needRows, 'All clear.')}${col('The work', workRows, '')}${col('Money', moneyRows, '')}</div>
${recent.length ? `<p class="dk2-late">Lately: ${recent.slice(0, 3).map(l => `<a href="/w/${esc(l.slug)}">${esc(l.title)}</a>, ${esc(l.use_name.toLowerCase())}, ${money(require('./fee').makerOf(l, pct))}`).join(' · ')}</p>` : ''}
</section>`;
  return layout({ title: `${m.name} · Watermark`, studio: true, body: `<section class="studio-wrap hd ac">
${viewing ? `<p class="ok">You are viewing ${esc(m.name)}'s studio as they see it. <a href="/studio/accounts">Back to accounts</a></p>` : ''}
<header class="ac-bar"><div><p class="k">${m.kind === 'estate' ? 'The estate' : m.kind === 'gallery' ? 'The gallery' : m.kind === 'institution' ? 'The institution' : m.kind === 'company' ? 'The company' : 'Your studio'}${m.house ? ' &middot; ' + esc(m.house) : ''}</p><h1>${esc(m.name)}.</h1></div>
${viewing ? '' : `<nav><a class="buy-btn ac-up" href="/account/upload">Add work</a><a class="ac-hand" href="/signin/hand?next=/account" title="Open your studio on your phone">Your phone</a><form method="post" action="/signout" class="ac-out"><button>Sign out</button></form></nav>`}</header>
${(list => list.length ? `<nav class="dk2-strip" aria-label="${jewels.length ? 'Your jewels' : 'Your newest work'}">${list.map(w => `<a href="/account/works/${esc(w.slug)}" title="${esc(w.title)}"><img src="/img/${esc(w.slug)}/thumb" alt="${esc(w.title)}" loading="lazy" draggable="false"></a>`).join('')}<a class="dk2-strip-all" href="/account/table">${jewels.length ? 'Your jewels' : 'Your newest'}<b>The Library &rarr;</b></a></nav>` : '')((jewels.length ? jewels : (works || [])).slice(0, 10))}
${urgent ? desk() : ''}
${steps ? `<section class="fs" aria-label="First steps"><header class="fs-h"><p class="k">First steps &middot; ${steps.done} of ${steps.total}</p><h2>${steps.done ? 'Nearly open.' : 'Your studio, opened.'}</h2><p>Each step ticks itself when it is done. Next: <a href="${steps.next.href}">${esc(steps.next.title.toLowerCase())}</a>.</p><form method="post" action="/account/steps/away" class="fs-away"><button class="link">Put this away</button></form></header>
<ol class="fs-l">${steps.steps.map((s, i) => `<li class="${s.done ? 'fs-done' : ''}${s === steps.next ? ' fs-next' : ''}"><span class="fs-n">${s.done ? '&#10003;' : i + 1}</span><span class="fs-t"><b>${esc(s.title)}</b><small>${esc(s.line)}</small></span>${s.done ? '<span class="fs-ok">Done</span>' : s.copy ? `<button type="button" class="fs-go" data-fs-copy="${esc(s.copy)}">${esc(s.go)}</button>` : `<a class="fs-go" href="${s.href}">${esc(s.go)}</a>`}</li>`).join('')}</ol>
<script>(function(){var b=document.querySelector('[data-fs-copy]');if(!b)return;b.addEventListener('click',function(){var u=b.getAttribute('data-fs-copy');function done(){b.textContent='Copied';fetch('/account/steps/shared',{method:'POST',headers:{Accept:'application/json'},credentials:'same-origin'});}if(navigator.share&&matchMedia('(pointer:coarse)').matches){navigator.share({url:u}).then(done).catch(function(){});}else if(navigator.clipboard){navigator.clipboard.writeText(u).then(done);}else{prompt('Your page',u);done();}});})();</script></section>` : ''}
${urgent ? '' : desk()}
${!viewing && !keyed ? `<div class="pk" id="passkey" data-passkey-box><div><b>Save your sign-in.</b><p>A passkey (Face ID, Touch ID or your phone) brings you back to your studio from any device, with no link and no password.</p><button class="pk-go" data-passkey="maker-save">Save with a passkey</button><p class="pk-msg" data-passkey-msg></p></div></div><script src="/static/webauthn.js" defer></script><script src="/static/auth.js" defer></script>` : ''}
${stands}
${jewels.length ? `<section class="hd-list" id="jewels"><div class="hd-h"><h2>Your jewels</h2>${totals.jewels > jewels.length ? `<span class="hd-n">The newest ${jewels.length} of ${totals.jewels.toLocaleString('en-US')}</span>` : ''}</div><div class="ac-js">${jewels.map(jewel).join('')}</div></section>` : ''}
<section class="hd-list" id="holdings"><div class="hd-h"><h2>The holdings</h2>${viewing ? '' : '<a class="hd-lib" href="/account/table">Open the Library: select, grade and publish as in Lightroom &rarr;</a>'}${totals.works ? `<span class="hd-n">${!stars ? `${totals.works.toLocaleString('en-US')} work${totals.works === 1 ? '' : 's'}` : `${shownOf.toLocaleString('en-US')} of ${totals.works.toLocaleString('en-US')}`}</span>` : ''}</div>${totals.works && !viewing ? `<p class="hd-fold-bar"><a class="buy-btn" href="/account/table">Open the Library</a><button type="button" class="link" data-hd-show>Or grade them here</button></p>` : ''}<div class="hd-fold${stars || maker ? ' on' : ''}" data-hd-fold>
${totals.works ? `<div class="st-bar"><nav class="st-f" aria-label="By stars"><a href="/account#holdings"${stars ? '' : ' aria-current="page"'}>All</a>${counts.map(([n, c]) => `<a href="/account?stars=${n}#holdings"${stars === n ? ' aria-current="page"' : ''}${c ? '' : ' class="is-0"'}>${n ? '&#9733;'.repeat(n) : 'Ungraded'}<small>${c}</small></a>`).join('')}</nav>
${viewing ? '' : `<form method="post" action="/account/cull" class="st-cull"><span>Keep public from</span><select name="from" aria-label="Stars"><option value="3">&#9733;&#9733;&#9733;</option><option value="4">&#9733;&#9733;&#9733;&#9733;</option><option value="5">&#9733;&#9733;&#9733;&#9733;&#9733;</option><option value="2">&#9733;&#9733;</option></select><button class="link">Cull</button></form>`}</div>
${culled ? `<p class="ok">Culled from ${'&#9733;'.repeat(culled.from)}: ${culled.down} made private, ${culled.up} brought back. Nothing is deleted; every photograph stays fingerprinted and registered, and culled work weighs a quarter toward Keeping.</p>` : ''}
<p class="st-help">1 to 5 on a row grades it; five is a jewel. Culled work stays held, out of the way. ${keeping ? ` Held: ${keeping.works} photograph${keeping.works === 1 ? '' : 's'}, weighing ${keeping.weighed} toward the free line of ${keeping.terms.freeWorks}. <a href="/account/keeping">Keeping</a>.` : ''}</p>
${at ? DP.controls({ esc, path: '/account', at, older, newer, keep: { maker, stars }, hash: '#holdings', shown: works.length, total: shownOf }) : ''}` : ''}
${welcome ? `<p class="ok" data-welcome>Your studio is open. <a href="/account/upload">Add your first works</a>, then <a href="/account/profile">tell people who you are</a>.</p>` : ''}${m.standing === 'held' ? '<p class="err">Your studio is held by Watermark while we look at something. Your work is private until it is released; write to us if you have questions.</p>' : ''}${need === 'attest' ? '<p class="err">To publish, confirm the work is yours and you hold its rights. Showing it needs no release; a company’s or a campaign’s use waits for one.</p>' : need === 'kept' ? '<p class="err">You keep this one back. Let it go at <a href="/account/hang">Hang your best</a> first.</p>' : need === 'held' ? '<p class="err">Your studio is held; nothing can be published until it is released.</p>' : need === 'invited' || need === 'wall' ? '<p class="err">Your walls are full: 36 works on view at a time. Take one down to hang another; everything else stays in storage, deeded as yours.</p>' : ''}
${ok && !/^(cull|attest|held|invited)/.test(ok) && !culled ? `<p class="ok">${esc(ok)}</p>` : ''}
${works.length ? `${viewing ? '' : `<form method="post" action="/account/works/batch" id="batchForm" data-batch>${batch}</form>`}<div class="hd-head ac-row${viewing ? '' : ' ac-row-bt'}">${viewing ? '' : '<span></span>'}<span></span><span>Work</span><span>On Watermark</span><span class="hd-c">Sold</span><span class="hd-c">Seen, 30d</span><span class="hd-v">To you</span><span></span></div>${works.map(row).join('')}${viewing ? '' : `<script src="/static/batch.js?v=${VER}" defer></script>`}` : totals.works ? '' : `<p class="hd-calm">Nothing here yet. ${viewing ? '' : '<a href="/account/upload">Add your first works</a>; they stay private until you publish them.'}</p>`}</div><script>(function(){var f=document.querySelector('[data-hd-fold]'),b=document.querySelector('[data-hd-show]');if(!f)return;function on(){f.classList.add('on');var p=b&&b.parentNode;if(p)p.hidden=true;}if(location.hash==='#holdings'||/[?&](stars|before|after|q)=/.test(location.search))on();if(b)b.addEventListener('click',on);})();</script></section>
${recent.length ? `<section class="hd-list"><div class="hd-h"><h2>Lately</h2></div>${recent.map(l => `<a class="hd-ev" href="/w/${esc(l.slug)}"><span>${date(l.starts_at)}</span><b>${esc(l.title)}</b><span>${esc(l.use_name)}</span><span class="hd-v">${money(toMaker(l.price_cents))}</span></a>`).join('')}</section>` : ''}
</section><script src="/static/stars.js?v=2" defer></script>` });
}

// Into the vault. Putting finished work here should feel like hanging it: each photograph is shown as it
// arrives, fingerprinted, given its accession number and its entry on the register, one plate after another.
// Only the best belongs here; the page says so.
function upload({ m, welcome = false, signLine = '', onView = 0 }) {
  setDeskPath('/account/upload');
  return layout({ title: 'Into the vault · Watermark', studio: true, body: `<section class="studio-wrap vt" data-vault>${welcome ? '<p class="ok own-wel" data-welcome>Your studio is open. Bring in what you made: each file is fingerprinted, written to the register with the day you made it, and given a deed. Nothing is shown until you say so.</p>' : ''}
<div class="vt-head"><div><p class="k"><a href="/account">&larr; Your studio</a> &middot; ${esc(m.name)} &middot; The vault</p><h1>Put your work in the vault.</h1>
<p class="lede">This is where your finished work lives: fingerprinted the moment it arrives, sealed with its master, numbered, written to the register, and held for as long as there is a Watermark. Bring what you want kept; nothing is shown until you hang it.</p></div>
</div>
<form class="vt-form" onsubmit="return false"><label class="vt-door"><input type="file" id="aFiles" accept="image/jpeg,image/png,image/tiff" multiple><span class="vt-door-in"><b>Open the vault</b><span>Choose files. Titles come from the file names; you refine them after.</span></span></label>
<p class="vt-folder" id="aFolderP" hidden><button type="button" class="link" id="aFolderGo">Choose a folder</button><input type="file" id="aFolder" webkitdirectory multiple hidden tabindex="-1" aria-hidden="true"><span>, or drop files or a folder anywhere on this page. Pictures only; anything else in it is left where it is.</span></p>
<div class="vt-row"><label class="vt-place">Place, for all<input id="aPlace" placeholder="Florence, Italy"></label><label class="vt-kind">Kind, for all<select id="aKind"><option value="photograph">Photographs</option><option value="painting">Paintings (the file is the photograph of record)</option><option value="drawing">Drawings</option><option value="print">Prints</option><option value="sculpture">Sculpture</option><option value="textile">Textiles</option><option value="mixed">Mixed media</option><option value="film">Film stills</option><option value="design">Designs: products and objects</option><option value="other">Other works</option></select></label><label class="vt-artist">By another artist? Their name<input id="aArtist" placeholder="Jackson Pollock" title="If these are photographs of someone else’s work (a painting, a sculpture), name the artist: the work hangs under their name with you as the photographer of record. Leave empty for your own work."></label><button type="button" class="buy-btn vt-go" id="aGo" disabled>Choose files</button></div></form>
${signLine}<ul class="vt-rules"><li><b>The master, never an export for the web.</b> A JPEG at full size and quality 100 with its color profile, straight from your edit (TIFF and PNG are taken too). The house keeps it byte for byte, makes every smaller copy itself, and never re-encodes what it delivers as the original. A better file for a work already held takes its place: same record, same number. 12 MP and up licenses for stories and companies; 24 for campaigns and walls; 40 earns the Reference.</li><li><b>A whole archive?</b> Send it from your computer instead: a folder or a drive, overnight, culled by your Lightroom stars, picking up where it stopped. <a href="/account/push">Send from your computer</a>, or <a href="/lightroom">publish straight from Lightroom Classic or Capture One</a>. Titles, captions, keywords, places and stars you gave it there come in with it.</li><li><b>Private until you hang it.</b> Every arrival is held privately; you publish each one from your studio when it is ready.</li><li><b>Your word stands behind it.</b> Publishing is your attestation that you made it, hold the rights, and have releases for anyone identifiable.</li></ul>
<p class="vt-left" id="aLeft" role="alert" hidden></p>
<p class="vt-status" id="aStatus" aria-live="polite">Nothing chosen yet.</p>
<ol class="vt-list" id="aList"></ol>
<div class="vt-done" id="aDone" data-onview="${Number(onView) || 0}" hidden><p class="k">Held</p><h2 id="aDoneT"></h2><p class="lede vt-told"><span data-told="happened" id="aToldH"></span> <span data-told="visitor" id="aToldV"></span> <span data-told="next" id="aToldN"></span></p><p class="vt-acts"><a class="buy-btn" id="aNext" href="/account/cull">Choose what to show</a><a class="vt-more" id="aSend" href="/account/deliveries/new">Send these as an album</a><a class="vt-more" href="/account/upload">Add more</a><a class="vt-more" href="/account">Your studio</a></p></div>
<script src="/static/arrivals.js?v=${VER}"></script><script>(function(){var inp=document.getElementById('aFiles'),go=document.getElementById('aGo'),status=document.getElementById('aStatus'),list=document.getElementById('aList'),done=document.getElementById('aDone'),doneT=document.getElementById('aDoneT'),files=[],A=window.WMArrivals;
function esc(s){return String(s).replace(/[<>&]/g,function(c){return {'<':'&lt;','>':'&gt;','&':'&amp;'}[c]})}
// (#223) What is chosen is sorted before anything is sent: pictures go on; a raw file is named and left out with what to bring
// instead (the vault's page takes finished work: JPEG, TIFF, PNG); anything else is named and left out. A folder can be
// chosen, or dropped with files anywhere on the page; only its pictures are read, FOLDER_MAX at most.
var RAW=/\\.(dng|cr2|cr3|crw|nef|nrw|arw|srf|sr2|raf|orf|rw2|pef|srw|3fr|fff|iiq|x3f|erf|mrw|dcr|kdc|rwl|gpr|raw)$/i,FOLDER_MAX=500,left=document.getElementById('aLeft'),sec=document.querySelector('[data-vault]'),fold=document.getElementById('aFolder'),foldGo=document.getElementById('aFolderGo');
function names(a){return a.slice(0,3).map(function(f){return f.name}).join(', ')+(a.length>3?' and '+(a.length-3)+' more':'')}
function take(all,folder){if(go.dataset.sent)return;var raws=[],others=[],over=0;files=[];
all.forEach(function(f){if(/^\\./.test(f.name)||/^(thumbs\\.db|desktop\\.ini)$/i.test(f.name))return;if(RAW.test(f.name))raws.push(f);else if(/^image\\//.test(f.type)||/\\.(jpe?g|tiff?|png)$/i.test(f.name))files.push(f);else others.push(f)});
if(folder){files.sort(function(a,b){var x=a.webkitRelativePath||a.name,y=b.webkitRelativePath||b.name;return x<y?-1:x>y?1:0});if(files.length>FOLDER_MAX){over=files.length-FOLDER_MAX;files=files.slice(0,FOLDER_MAX)}}
var say=[];if(raws.length===1)say.push(raws[0].name+' was left out: it is a raw file. Export it from your edit as a full-size JPEG or TIFF, and bring that.');else if(raws.length)say.push('Left out, '+raws.length+' raw files: '+names(raws)+'. Export them from your edit as full-size JPEGs or TIFFs, and bring those.');
if(!folder){if(others.length===1)say.push(others[0].name+' was left out: the vault takes JPEG, TIFF and PNG.');else if(others.length)say.push('Left out, '+others.length+' files that are not pictures: '+names(others)+'. The vault takes JPEG, TIFF and PNG.')}
if(over)say.push('The first '+FOLDER_MAX+' pictures of the folder are chosen; '+over+' more are left for the next round. For a whole archive, send it from your computer (below).');
if(folder&&!files.length&&!raws.length)say.push('No pictures were found in that folder. The vault takes JPEG, TIFF and PNG.');
left.textContent=say.join(' ');left.hidden=!say.length;
go.disabled=!files.length;go.form.classList.toggle('vt-ready',!!files.length);go.textContent=files.length?'Put '+files.length+' work'+(files.length===1?'':'s')+' in the vault':'Choose files';status.textContent=files.length?files.length+' file'+(files.length===1?'':'s')+' chosen, '+(files.reduce(function(a,f){return a+f.size},0)/1048576).toFixed(0)+' MB. Nothing has been sent yet: press the button.':'Nothing chosen yet.';list.innerHTML='';files.forEach(function(f){var li=document.createElement('li');li.className='vt-i';li._f=f;li.innerHTML='<span class="vt-pl"></span><span class="vt-t"><b>'+esc(f.name.replace(/\\.[a-z0-9]+$/i,'').replace(/[_-]+/g,' '))+'</b><span class="vt-s"><i data-s="0">Sent</i><i data-s="1">Verified</i><i data-s="2">Sealed</i><i data-s="3">Register</i></span><small class="vt-m"></small><span class="vt-bar"><i></i></span></span>';list.appendChild(li);f._li=li;if(io)io.observe(li);else{thq.push(li);thumbs()}})};
inp.onchange=function(){take([].slice.call(inp.files),false)};
if(fold&&('webkitdirectory' in fold)){document.getElementById('aFolderP').hidden=false;foldGo.onclick=function(){if(!go.dataset.sent)fold.click()};fold.onchange=function(){take([].slice.call(fold.files),true)}}
function walkIn(en,out){return new Promise(function(done){if(en.isFile)en.file(function(f){out.push(f);done()},function(){done()});else if(en.isDirectory){var rd=en.createReader();(function more(){rd.readEntries(function(es){if(!es.length)return done();Promise.all(es.map(function(e){return walkIn(e,out)})).then(more)},function(){done()})})()}else done()})}
sec.addEventListener('dragover',function(e){if(e.dataTransfer&&[].indexOf.call(e.dataTransfer.types||[],'Files')>=0)e.preventDefault()});
sec.addEventListener('drop',function(e){if(!e.dataTransfer||[].indexOf.call(e.dataTransfer.types||[],'Files')<0)return;e.preventDefault();if(go.dataset.sent)return;var ents=[].map.call(e.dataTransfer.items||[],function(i){return i.webkitGetAsEntry?i.webkitGetAsEntry():null}).filter(Boolean),dir=ents.some(function(en){return en.isDirectory}),out=[];if(!dir){take([].slice.call(e.dataTransfer.files||[]),false);return}status.textContent='Reading the folder…';Promise.all(ents.map(function(en){return walkIn(en,out)})).then(function(){take(out,true)})});
// (29 Oct) Small pictures, one at a time: the list once laid an <img> of the whole file for every file chosen, and 363 sixty-megapixel masters
// asked the browser to hold every pixel at once (Chrome's 'Aw, Snap'). Now each picture is decoded straight down to 160 px, only when its row
// comes near the screen, one after another, and the full decode is let go at once.
var thq=[],thBusy=false,io=('IntersectionObserver' in window)?new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){io.unobserve(e.target);thq.push(e.target);thumbs()}})},{rootMargin:'800px'}):null;
function thumbs(){if(thBusy||!thq.length||!window.createImageBitmap)return;thBusy=true;var li=thq.shift(),f=li._f;createImageBitmap(f,{resizeWidth:160,resizeQuality:'low'}).then(function(b){var c=document.createElement('canvas'),h=Math.max(1,Math.round(b.height*160/b.width));c.width=160;c.height=h;c.getContext('2d').drawImage(b,0,0,160,h);if(b.close)b.close();li.querySelector('.vt-pl').appendChild(c)}).catch(function(){}).then(function(){thBusy=false;setTimeout(thumbs,0)})}
function settle(f,j){var li=f._li,st=li.querySelectorAll('[data-s]'),m=li.querySelector('.vt-m');li.classList.remove('busy');if(j.ok){li.classList.add('held');if(j.verified)st[1].classList.add('on');st[2].classList.add('on');setTimeout(function(){st[3].classList.add('on')},300);if(j.yours){var y=document.createElement('p');y.className='vt-yours';y.innerHTML=esc(j.yours)+' <a href="'+j.deed+'">The deed</a>';li.appendChild(y)}m.innerHTML=(j.accession?'<code>'+esc(j.accession)+'</code> &middot; ':'')+(j.mp?j.mp+' MP &middot; ':'')+(j.fingerprint?'sha256 '+esc(j.fingerprint)+'&hellip;':'')+(j.entry?' &middot; entry '+j.entry:'');li.querySelector('b').textContent=j.title;if(j.width&&j.height&&j.width*j.height<12e6){var sm=document.createElement('p');sm.className='vt-small';sm.textContent='Under 12 MP: held, and it can be shown and collected. Licensing for stories and companies needs 12 MP; a larger file of the same picture takes its place when you bring one.';li.appendChild(sm)}if(j.slug){var a=document.createElement('a');a.className='vt-rec';a.href='/account/works/'+encodeURIComponent(j.slug);a.textContent='Open its record';li.appendChild(a)}}else{li.classList.add('skip');m.textContent=j.error||'Not held.'}}
go.onclick=async function(){if(go.dataset.sent)return;go.dataset.sent='1';go.disabled=true;inp.disabled=true;go.textContent='Sending\u2026';var ok=0,ids={},pending=0,sending=true;window.onbeforeunload=function(){return sending?'Files are still being sent. If you leave now, the ones not yet sent will not reach the vault.':undefined};
  // 1. (29 Oct) One import for the batch (its page and receipt open on any device), then the files three at a time, each
  // fingerprinted on this computer a file ahead of its sending; the house asks first whether it holds those bytes, and
  // checks what lands against the fingerprint before keeping it.
  var imp=null;try{var ir=await fetch('/account/imports',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/x-watermark-import+json'},body:JSON.stringify({label:document.getElementById('aPlace').value||'',place:document.getElementById('aPlace').value||'',kind:document.getElementById('aKind').value,files:files.map(function(f){return[f.name,f.size]})})}).then(function(r){return r.json()});if(ir&&ir.ok)imp=ir}catch(e){}
  if(imp){var lk=document.createElement('p');lk.className='vt-imp';lk.innerHTML='Follow this import on any device, and keep its receipt: <a href="'+imp.href+'">'+location.host+imp.href+'</a>';status.parentNode.insertBefore(lk,status.nextSibling)}
  var following=follow(),hashes={},next=0,sentN=0;
  function ahead(k){if(k<files.length&&!hashes[k])hashes[k]=A.hash?A.hash(files[k]):Promise.resolve(null)}
  async function one(k){var f=files[k],li=f._li,st=li.querySelectorAll('[data-s]'),m=li.querySelector('.vt-m'),bar=li.querySelector('.vt-bar i'),sent=0;li.classList.add('busy');ahead(k);ahead(k+1);ahead(k+2);ahead(k+3);
    m.textContent='Taking its fingerprint…';var sha=await hashes[k];delete hashes[k];m.textContent='';
    try{var id=await A.send(f,{base:'/account',sha256:sha,importId:imp&&imp.id,lanes:3,meta:{kind:document.getElementById('aKind').value,place:document.getElementById('aPlace').value,artist:document.getElementById('aArtist').value},onBytes:function(b){sent+=b;bar.style.width=Math.min(100,sent/f.size*100)+'%'},onAlready:function(w){m.textContent=w==='held'?'Already in the vault, byte for byte: nothing sent.':'Already sent from here; not sent twice.'},onVia:function(v){if(v==='house')status.textContent='The vault is taking the files through the house (a little slower).';}});st[0].classList.add('on');bar.style.width='100%';if(!/Already/.test(m.textContent))m.textContent='In the vault; being read…';ids[id]=f;pending++}
    catch(e){li.classList.remove('busy');li.classList.add('skip');m.textContent=e==='signed-out'?'Signed out: sign in and choose the same files again; only what is missing goes.':(e.message||'Could not be sent.')}
    sentN++;go.textContent=sentN+' of '+files.length+' sent';status.textContent='Sent '+sentN+' of '+files.length+' · held '+ok+' so far. Stay until every file says Sent; after that the house keeps reading them on its own.'}
  async function lane(){while(next<files.length){var k=next++;await one(k)}}
  await Promise.all([lane(),lane(),lane()]);
  sending=false;window.onbeforeunload=null;status.textContent='All '+files.length+' sent. Held '+ok+' of '+files.length+' so far; the house is reading the rest. You can leave now: your studio shows each work as it is held.';
  // 2. the house reads them in its own time; the page follows
  async function follow(){while(sending||pending>0){await new Promise(function(r){setTimeout(r,2000)});if(!Object.keys(ids).length)continue;try{var s=await (await fetch('/account/arrivals/state?ids='+Object.keys(ids).join(','),{credentials:'same-origin'})).json();(s.asked||[]).forEach(function(a){var f=ids[a.id];if(!f)return;if(a.status==='done'||a.status==='failed'){delete ids[a.id];pending--;var j=a.result||{ok:false,error:a.error};if(a.status==='failed')j={ok:false,error:a.error||'Could not be read as a photograph.'};settle(f,j);if(j.ok)ok++;status.textContent='All '+files.length+' sent. Held '+ok+' of '+files.length+'; '+pending+' still being read.'+(sending?'':' You can leave now: your studio shows each work as it is held.')}else if(a.status==='working'){f._li.querySelector('.vt-m').textContent='Fingerprinting\u2026'}})}catch(e){status.textContent='The house is busy (a deploy, perhaps); still waiting for '+pending+'. Your files are in the vault.'}}}
  await following;go.form.classList.remove('vt-ready');go.textContent=ok+' held';status.textContent=ok+' of '+files.length+' held. '+(ok<files.length?(files.length-ok)+' could not be taken; the reason is under each one.':'All in.');done.hidden=false;(function(){var sd=document.getElementById('aSend');if(sd&&imp&&imp.id)sd.href='/account/deliveries/new?batch='+imp.id})();doneT.textContent=ok===files.length?(ok===1?'One work is in the vault.':'All '+ok+' works are in the vault.'):ok+' of '+files.length+' works are in the vault.';
  /* (#253) what happened, what a visitor sees now, the one next thing: a sentence each, and one button */
  var told=function(i,t){document.getElementById(i).textContent=t},nx=document.getElementById('aNext'),on=Number(done.getAttribute('data-onview'))||0;
  if(!ok){told('aToldH','None of these files could be taken; the reason is under each one.');told('aToldV',on?'A visitor to your page sees what was on view before, and nothing else.':'A visitor to your page sees no pictures yet.');told('aToldN','Next, read the reason under each one and bring them again.');nx.textContent='Choose files again';nx.href='/account/upload'}
  else{told('aToldH',(ok===1?'Your picture is kept as you sent it, with its number and its entry on the register':'Your '+ok+' pictures are kept as you sent them, each with its number and its entry on the register')+(ok<files.length?'; '+(files.length-ok)+' could not be taken, and the reason is under each.':'.'));told('aToldV',on?'A visitor to your page sees the '+(on===1?'one picture':on+' pictures')+' you had on view, and none of these yet.':'A visitor to your page sees none of them yet: nothing is on view until you put it there.');told('aToldN','Next, go through them and put the ones you would show on view.')}
  done.scrollIntoView({behavior:'smooth',block:'start'})};})();</script></section>` });
}

module.exports = { join, profile, signedOut, gone, studioAccounts, dashboard, upload };
