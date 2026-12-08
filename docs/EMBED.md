# The embed, and the embed on a host site

Written 7 Dec 2026 (#353, #354). What a site does to show the house's work, and what the house does in return.

## One work, anywhere

The line is on every work's page under "For publishers", and in `/api/v1/works/:slug` as `embed.html`:

    <script src="https://watermark.world/embed.js" defer></script>
    <watermark-image work="SLUG" width="W" height="H"><a href="https://watermark.world/w/SLUG">Title, photograph by Maker. Held on Watermark.</a></watermark-image>

It shows the house's screen-size copy (never more), the mark, and the card. The link inside is what a reader has if the script never arrives, or if the maker has since said the work is not for other sites (the terms' "On other sites" switch; `rules.embed === false`). `src/embedline.js` is the one place that decides.

## A whole site (first host: Krafft Studios)

One line, in the site's page template:

    <script src="https://watermark.world/host.js" defer></script>

Nothing is set per picture: no selector, no key. The script reads the page's `<img>` addresses, asks the house once which it holds and may show (`GET /api/host/match?p=…`), and lays the house's copy over each, in the same box. The site's own `<img>` is left exactly as it was: for search engines, sharing cards, screen readers, and as the fallback.

- A click on the picture is still the site's click (its link, its viewer). Only the mark opens the card.
- Pictures smaller than 160 px across are left alone. Pictures added later (a gallery, a viewer) are found.
- To try it before readers see it: `<script src="…/host.js" defer data-preview></script>` runs only on addresses with `?wm=1`.
- A site that drew its own mark before removes that drawing code, or the mark is drawn twice. For Studios (theme 1.30.0): `assets/js/wm-mark.js`, and the licence lookup in `viewer.js`.

## How the house knows a picture on a site

By its address, from the Studios sync (`studios_imports`). Two ways an address is tied to a work:

1. The file on the site is the very file the house holds (the sync fetches it and finds it already held).
2. The file is the house's own copy for a site, named `wm-SLUG.jpg` (a maker takes it from the work's terms page: "the house's copy for your site"). The sync knows it by its name and fetches nothing.

The second is the order of work to move to: master to the house first; the house's copy to the site. A master uploaded to a site is on the open web at that site's address, whatever the embed does.

## What this is and is not

Layers that deter, not a wall (Will, 7 Dec). The master stays in the house; every copy served carries the maker's name and copyright inside it; each placement is counted for the maker; a work withdrawn stops being served. A browser cannot stop a screenshot, and nothing here says it can. Public words never say "DRM" or "protected".

Not here yet: where a work is shown, for its maker, and going dark on one site (#355); sightings answered against embeds and licences (#356); the terms beside the line (counsel).

## The closing line under a story (8 Dec 2026, #373)

On a story's page (one segment in the address, inside an `<article>`), the host script writes one line at the end of the
story when the house has something to say: who made it, a tip, the room, patronage, and "The record of this piece" with
its accession number when the house holds the story's words. `k.js` wrote this line before; `k.js` draws the old seal and
should be removed from a site that loads `host.js`. While both are loaded, only `k.js`'s line is written.

## Checking a page before it is published (8 Dec 2026, #375)

Open the page, or a draft's preview address, with `?wm=check`. A panel lists every picture of a story's size: how many are
held, and for each that is not, its file name and why (held privately, kept back by its maker, showing turned off, no work
of that name, not on Watermark). Those pictures are outlined on the page. Nothing of this is shown without `?wm=check`.
The same answer as data: `GET /api/host/check?p=<picture address>&p=…` (up to 80).

The house's own copy, `wm-<slug>.jpg`, is known by its name: it carries the mark the moment it is on a page.

## A site's numbers (8 Dec 2026, #382)

The house counts, per work, per site, per day: a placement seen, the mark pressed, a reader gone through to the work, and
a reader who reached its licence page. The last two come from the card's own links, which carry `?on=<the site>`. Counts
only. They are read in the digest, by site and by story, for the last seven days.

## The house bar, deferred (8 Dec 2026, #382)

`<script src="https://watermark.world/house.js" defer data-bar="strip"></script>`. `data-bar="strip"` keeps the strip above
the site's header whenever the script runs. So nothing jumps, the theme holds the strip's height until the bar is in:
`html:not(.kh-on) body::before{content:"";display:block;height:30px;background:#111}`.
