# How the house looks and speaks

Will, 2 Nov 2026: "simplify and clean it where it makes sense; improve it in both function and beauty." Learned
from Pic-Time's app (one promise a screen, the photograph doing the explaining, a row of plain verbs) without
taking its look. A draft for Will.

## Two registers, kept apart

**The rooms** are where people look: Wander, a work's page, the collection, the museum, the Keys, the reading
room, the letters, the album as the client sees it. They speak in the house's voice: the serif, the dark wall,
restraint, a sentence where a label would do. The picture is the largest thing on the screen.

**The tools** are where people work: the album desk, the Library, the vault, the stand, Getting paid, the Writer's
Desk, the darkroom, the back office. They speak plainly, like a good camera menu: one verb a button, an icon over
the word, the same verbs everywhere. A photographer sending a wedding at eleven at night must never read a
paragraph to find Send.

The client's album sits on the line: the room around the pictures, the tools in a toolbar of plain verbs.

## The verbs

Use these words for these acts, everywhere, and no others:

| Verb | Means |
|---|---|
| Share | hand a link or a file to the phone's own sheet (Messages, Mail, Instagram) |
| Send | the house writes to someone (a letter, a delivery) |
| Text | open the maker's own Messages with the link written in |
| Copy link | the address on the clipboard |
| Preview | see it as the person receiving it will |
| Download | the file to this device |
| Print | the holder's room: a print, a proof, Instax |
| Select | start choosing several |
| Add | put more in |
| Remove | take out (never deletes a work) |
| Close | end an album or a link |
| Edit | change words |
| Play | the album or a set as a film |
| Favourite (the heart) | a client's mark, seen only by them and as a count by the maker |
| Post · Story | the picture sized for a feed (1080 × 1350) or a story (1080 × 1920), credited |

House words stay in the rooms (the register, the vault, a wall, the holdings, Collect, Keep it, Wander) and are
never used as a tool's button where a plain verb exists.

## One screen, one job

- A screen has one headline that says what it is for, at most one line under it, then the work.
- On a grid, a picture carries one control at most (the heart, the tick). Everything else lives in the one
  photograph's view, reached by a tap.
- Actions sit in one row, icon over word, at the top of a tool or under a picture; never scattered through
  paragraphs.
- Explanations are a single short line in the muted colour, or behind a ⓘ; never a paragraph above a form.
- Long forms are split: the few things that must be given now, the rest editable afterwards.

## Forms and desks

Will, 10 Dec: "companies do a shit job with forms, we should make them beautiful. Easy to use and delightful… Our back end should look as good as the front end. Because we want makers living in there… I want makers to fall in love with their craft again."

A desk is held to the standard of the public rooms: the same type, the same space, the maker's own pictures in view. Each of these can be checked on a page:

- **The work is on the desk.** A row about a photograph shows the photograph. A desk with no picture on it is a spreadsheet.
- **One thing waits, said once.** A desk opens on what needs the maker, with one button to begin, and says "all clear" when nothing does. Nothing is listed as waiting that nobody asked for.
- **A form asks only what it cannot know.** What the house holds is filled in (the client's name, the day from the photographs, the listed fee). Three fields before the button, or it is split.
- **Every field has a name a person can read aloud**, a visible label or an `aria-label`; a choice of few is shown as the choices, with what each costs or means beside it, never as a bare menu.
- **The answer is one press away from the question**, and the page says what will happen before it is pressed ("nothing is charged here").
- **Sums are worked out for the person**, in the house's hand, and change as they choose.
- **After the press, the page says what happened and what comes next**, in a sentence; never a bare "Saved."
- **Dates are the maker's day** (New York until a maker sets their own), never the server's.
- **On a phone every control is 44 px and nothing scrolls sideways.**

Will, 12 Dec, of the forms a company fills: "super boring and basic… We want these things to look like Apple designed them." A first set was built that morning (soft fields, tiles, segments, chips). The same day the design chat's Handoff 01 replaced it with the ruled style, and Will's word was to build what moves the house forward. The pattern for every form from here (public/style.css, "Design Handoff 01"):

- **White ground. No boxes, no tint, no shadow, no radius.**
- **A field is a label and a line.** The label above in the small sans; the value in the reading serif; a 1 px rule beneath, 2 px ink under the hand.
- **A choice is a ruled row** with its meaning in a second line and a round mark at the right: outlined, or solid in the accent with a white check.
- **Two or three of a kind, and short lists, are plain words**: the chosen one in ink with a 2 px underline, the rest muted.
- **Money is a figure**, in the reading serif at 56 px, lining and tabular, its sign beside it.
- **The page reads the asking back** as a document block: a 2 px ink rule, then the sentence in italic, in the words the agreement will use (`/brands/said`).
- **A desk opens on its figures**, each a way in.
- **The act that costs money is the accent**; every other button is ink.
- The native control stays in the page for the keyboard and the reader; only its look is replaced, and only where the browser can show the state (`:has`).

## The design language (Handoff 01, first pass, 12 Dec 2026)

The tokens live once, at the foot of public/style.css, named by role. A later face or color changes there and nowhere else.

- **Color.** `--ink #0c1a2b` (text, weight-bearing rules, solid buttons), `--mu #56606e`, `--ln #dfe3e8`, `--rule #8b94a0` (field underlines, unchosen marks), `--accent #1f4e8c` (a chosen mark, the paid act), `--wave #1c75bc` (the wave only, never text), `--plate #eceef1`. Gold is retired from the system.
- **Type.** Newsreader and Archivo. Roles: `--t-display`, `--t-display-lg`, `--t-title`, `--t-read`, `--t-body`, `--t-figure`, `--t-control`, `--t-label`, `--t-small`. Numbers are lining; in tables and figures, tabular. Labels are sentence case.
- **Space and line.** 8 px unit; 1 px `--ln` between rows; 2 px ink over a document block and under the active field; radius 0; no shadows; motion 150 to 200 ms.
- **Moved so far:** the tokens house-wide (ink, muted, line, the display face, the page title's size, the kicker, lining figures); every `.brf-f` form; the rights desk.
- **Not moved yet** (each in the handoff's issue): the dark wall to graphite; a work's page, the rights desk's opening flow and the maker's desk for one work as drawn; capitals in labels beyond the kicker; tinted panels and shadows outside the forms; the rooms with a look of their own (the Keys, the placard); the wave as the register's mark; the room's own forms and the listed-use license page.

## The look

- The picture is shown whole, never cropped to fill a tile on a page about that picture; tiles in a grid may crop.
- Rooms: the dark wall `#0b0a09`, the serif for titles, small capitals for kickers.
- Tools: the paper ground, the house's sans for controls, the serif only for the page's title.
- No pill buttons, no generic SaaS chrome: the house's own square buttons in ink, the accent kept for the one act
  that costs money (gold was retired on 12 Dec, Handoff 01).
- Every new class prefix is checked against style.css (test/classes.js).

## The word that elevates the maker (Will, 4 Dec 2026)
- The house chooses the word that makes the maker an artist someone seeks out, not a service someone books: "Commission", never "hire" or "book"; never a line that names the work by the occasion it was made at.
- Show what the artist said and what is on record. Withhold what the house would have to guess or interpret. Where the artist has said nothing, the page says nothing.
- An artist's page has the same parts in the same order for everyone; a part left empty is not shown, and the house never fills it.

## The words of the house (6 Dec 2026)
Will, 6 Dec: "we want to make this a platform that isn't just for business… the next social media platform that puts people's work and ownership at the center… rewire people's thinking of how work gets paid for and distributed and who gets ownership over what." What people read follows these:
- **Four roles, one account.** Maker, collector, curator, guest. One person can be all four. Nobody is a user, a customer or a client in anything a person reads.
- **Work, not content.** What someone made and owns is their work. "Content" is what a platform calls what it does not pay for.
- **Send and album, not deliver and delivery.** A maker sends an album; it is how a friend shares pictures, not how a vendor hands over a job. A commission from a company is still a maker's work sent to someone.
- **Ownership said one way:** credited to the person who made it, kept by the people it was made for.
- **Legal papers keep legal words.** The licence agreement's "licensee" and its title are the terms of a contract; changing them is for counsel, not a copy edit.
- **Money said plainly.** "Getting paid" stays.
These words are drafts until Will confirms them on the page.

