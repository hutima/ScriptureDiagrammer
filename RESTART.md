# RESTART — project state and reference

Last updated 2026-12-31. **The planned work is finished and live. Nothing is open, and there are no next steps.** Start new work only when the user asks for it. Earlier hand-off notes are in git: `git show 1fed442:RESTART.md`.

Checks before a change is done: typecheck, lint, tests (on Node 26 with `NODE_OPTIONS=--no-experimental-webstorage npm test`), build, and a look in a real browser at phone and desktop size.

## Swete LXX: compact source, glosses, parity (2026-12-31)

`src/io/swete.ts` reads one compact file per book from `https://hutima.github.io/GNTReader/lxx-trees/` (57 works, 14.5 MB, written by GNTReader's `scripts/generate/publish-lxx-trees.ts`) and `src/io/sweteExpand.ts` turns a chapter into Lowfat XML in memory. The old `lxx-lowfat/` chapter files are no longer read. Set `VITE_LXX_TREES_URL` to test against another copy.

Present: word glosses, Strong's numbers, provisional marks, lettered references (Esther prologue:1), retry after a failed load, Save offline, source credit in About and in exports. Document ids no longer carry the data revision; edits saved under older ids are moved over.

English: `src/io/sweteEnglish.ts` shows whole verses, not linked word by word. Books shared with the Hebrew Bible use the bundled BSB through GNTReader's `lxx-verse-map.json` and `src/io/bsbVersification.json` (the bundled files are numbered as the Hebrew; `scripts/build-bsb-versification.py` writes the table). The Greek-only books, Esther and Daniel use GNTReader's `english-lxx/`: World English Bible, or machine translation with a warning.

Search (`src/io/sweteSearch.ts`) matches the compact word tables, one book or all 57, three files at a time; a word's "find" link searches the Septuagint, with a second link to the NT. Discourse mode loads a whole book with numeric references (prologue = chapter 0, labelled Prologue; Odes iva/ivb = chapter 4 with ivb from verse 101; lettered verses are units of their own, keyed in text order as `c:v+n.label` and shown as `c:label`). Greek Esther's additions are lettered per addition (3:1a–7a after 3:13; 4:1a–30a and 4:1b–16b after 4:17), so a range ending at plain 3:13 stops before them; a project saved over such a range before this change opens unedited (its patch stays stored), as do verse-sized projects containing lettered verses. Odes keeps chapter 4 numbering. `SWETE_BOOK_NAMES` in `discourse-source.ts` repeats the published book list.

Split view (desktop switch in the Septuagint picker) shows the WLC sentences holding the same verses beside the Greek (`src/io/sweteHebrew.ts`): verse map, then `bsbHebrewKeys`; verses without a counterpart are named, never paired by number alone. In both directions a psalm title that is a Hebrew verse of its own goes with verse 1 (Greek 50:1 shows Hebrew 51:1–3). The Hebrew loader drops unreadable features ("unknown: x", frequent in Aramaic), which otherwise stop sentences being combined.

A Hebrew passage has the reverse split view, its Septuagint beside it (`loadHebrewSwete`): the Greek verses of the book are run forward through the same verse map and Hebrew numbering, so the two directions agree. Daniel is compared with Theodotion. Neither split view is offered on phones, by choice: two diagrams side by side are too cramped there. The verse map is made by script and checked by sample: a Greek verse that covers two English ones may show only one, and in the reverse view the other Hebrew verse is then reported as having no Septuagint counterpart.

> Fixed Lowfat word loss in coordinated prepositional phrases. See [cause, validation and regression tests](docs/lowfat-import-lost-words.md).

## Rendering notes (Hebrews 2:8, 2:10 and 4:12, finished in PR #252 and its follow-up)

- The default Greek NT is the SBLGNT Lowfat edition (`src/io/gnt-sblgnt.ts`); `src/io/gnt.ts` (Nestle1904) is legacy. Diagnose against SBLGNT.
- All three renderers paint in layers: strokes, halo underlays, baselines again, then glyphs. `render.test.ts` pins the order.
- Raising `textRise` from 6 to 8 was tried and reverted: it changed 208 snapshots and broke `layout.spine-through-words`.
- `measure.ts` models descent as 4 px; real faces reach about 6.4 px.
