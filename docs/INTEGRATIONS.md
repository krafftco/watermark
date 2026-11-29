# Where the work is made: Lightroom, Capture One, Leica, Adobe

*29 October 2026. Will: "whatever is best for artists and the world, and adoption from Leica and Lightroom"; "how can we someday integrate with Adobe and Capture One". A draft for Will.*

The rule under all of it: the house meets the maker where they already work, takes the file exactly as they made it, and asks them to type nothing twice. Open standards only (XMP, IPTC, C2PA), so no partner can switch us off.

## Built (1.8)

| | |
|---|---|
| **The record rides in.** Title, caption, keywords, place (city, sublocation) and stars that Lightroom, Capture One, Photo Mechanic or Leica FOTOS write into XMP/IPTC come in with the file. What the maker types in the vault wins; a reject (−1) arrives flagged; the file name is the last resort. | `images.saidOf` |
| **Lightroom Classic Publish Service.** `lightroom/watermark.lrplugin` (Lua, SDK 6+), served at `/lightroom/watermark.lrplugin.zip`; the page `/lightroom`. Signs in by the same code as the command line (a key held in Lightroom's password store, ended from /account/push). Sends full size, JPEG 100 or TIFF, all metadata, no output sharpening. Re-publishing an edited photograph makes it the master of the same work (`replaces` on the arrival → `app.locals.newEdit`; `work.edited` on the register); every earlier master stays in the vault under its own name. Removing from the collection never removes from the vault. | `test/lightroom.js` runs it under Lua 5.1 |
| **Capture One, today.** An Export Recipe into a folder, sent by `watermark push`. Its metadata rides in the file. | `/lightroom` |
| **Leica's signature.** A camera's Content Credentials are read through the chain on arrival and said on the work's page ("Signed at capture"); the master is never touched, so the signature stays whole. | 1.7.2 |

## Run on a real catalogue (29 Nov 2026, plug-in 1.1 then 1.2)

Will's catalogue, Lightroom Classic on his Mac: 73 raw files (Leica M11 and SL3-S) selected in the grid, File → Export → Export To: Watermark, named by his own template, a full-size copy kept in a folder on his drive. Two runs.

- **1.1, sRGB as his dialog had it:** 73 new works in his vault (the house's arrivals record: outcome `work`), 73 copies on disk, about 22 minutes. Each file waited for the house to read it.
- **1.2, the house's settings:** the same 73 again in Display P3. Lightroom obeyed the plug-in's colour space (the profile was read out of the exported file). The house recorded each as outcome `master` on the same work: a re-send replaces, it does not duplicate. Every file was sent first and asked after together (`A.settle`): about 12 minutes.

What the plug-in gained to make it one press: it is in Export as well as Publish (`supportsIncrementalPublish = true`); File Naming is no longer hidden; "Keep a full-size copy in" copies each rendered file to the maker's folder whether or not the send succeeded; "Send it the way Watermark recommends" (on by default) sets JPEG 100 in Display P3, or a 16-bit ZIP TIFF in the maker's own colour space; Lightroom's own overlay is always off. The dialog code had not run in a real Lightroom before this day; `test/lightroom.js` covers the calls to the house, not the dialog.

Found on those runs and not yet built: the maker could not find what he had just sent (the Library shows its first 200 of 2,721, by date made); an empty Title arrives as the file's name; a collection or an export does not become a set; a file is read whole into memory before it is sent; Lightroom shows nothing of what became of a work afterwards; the 16-bit TIFF path is untried.

## Next, in order

1. **The Lightroom plug-in, signed and listed.** Test it on Will's Mac with his catalogue; then Adobe Exchange (free listing; Adobe reviews it). The plug-in's own Content Credentials export setting checked against a Leica file end to end.
2. **Capture One, watched.** `watermark push --watch <folder>`: a folder the command keeps an eye on, so an Export Recipe is a publish button. Capture One's plug-in SDK (Publishing plug-ins, C#/.NET) is the native door after that; it needs a developer account with Capture One.
3. **Lightroom (cloud) and mobile.** Adobe's Lightroom Partner APIs (developer.adobe.com/lightroom) read a maker's cloud catalogue with their consent (OAuth through Adobe; partner approval required). A "Connect Lightroom" door on the vault: choose an album, the house takes the originals or full-size renditions, keeps watching it.
4. **Leica, as a partner.** Leica FOTOS shares to an app on the phone; Wander installed as an app could receive a share (Web Share Target in the manifest) straight into the vault. Then the conversation with Leica (Will's): the house as where a Leica photograph is kept, licensed and sold with its signature intact; never claimed publicly until signed.
5. **The house signs too.** A C2PA certificate (Will's to buy) so every copy the house makes carries the house's signed credentials with the maker's original as its parent ingredient.
6. **Adobe Content Authenticity.** Adobe's Content Authenticity app lets a maker attach their identity and a "do not train" preference; the house reads both on arrival (they are C2PA assertions) and honours the second everywhere.

## What we never do

Rewrite a maker's metadata in their file; strip a camera's signature; ask for an Adobe or Capture One password; send anything of a maker's catalogue the maker did not choose.
