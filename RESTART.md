# RESTART — project state and reference

Last updated 2027-01-01. **The planned work is finished and live. Nothing is open, and there are no next steps.** Start new work only when the user asks for it. Earlier hand-off notes are in git: `git show 1fed442:RESTART.md`.

Checks before a change is done: typecheck, lint, tests (`npm test`), build, and a look in a real browser at phone and desktop size.

## Known, left as it is (2027-01-01)

Search tab: after changing the source or book while another book is still loading, the results can be from the first book under the second one's name (Genesis as "Daniel"). Choosing another book and then the wanted one again corrects it. `loadUnit` in `src/ui/panels/left/SearchPicker.tsx` stores whichever load ends last; it should ignore a load that is no longer the chosen one. The user decided that it is too small to fix on its own.

## Links to a passage (2027-01-01)

`#open=gnt:12:1:8` opens a passage; README.md has the format, which GNTReader writes. `src/io/passageLink.ts` reads the link and chooses the sentences, `src/ui/components/PassageOpener.tsx` decides at startup between link and last session, and `openSentences` (`src/state/openSentences.ts`) is the one open path for links and both pickers. It hands a single sentence over without its saved edits applied, because `loadDocument` applies them: before, editing a sentence reopened from a picker replaced its earlier saved edits.

Every WLC verse is one sentence, so the word never matters in Hebrew. In SBLGNT 1,486 of 7,939 verses lie in several sentences. In the Septuagint about 10,200 of 29,700 do, and GNTReader's word number is too high in 569 verses, after a detached mark (¶ § ;) that the trees leave out. A word past the verse's first sentence therefore opens them all.

A linked passage holds the first-run walkthrough back for that visit; it stays available in the Guide.

## Hebrew and Aramaic glosses, Aramaic Strong's numbers (2027-01-01)

MACULA Hebrew divides the English of a written word over its parts from left to right, so the ending often had the meaning: in Daniel 2:23 the word for "fathers" showed only "of". `placeGlosses` (`src/io/hebrewGlosses.ts`) puts each English word back at the part it translates. `macula-hebrew.ts` applies it to the parsed chapter before anything reads it. The downloaded XML is unchanged, so no cache key changes, and saved edits keep working because their fingerprint uses ids and surfaces only.

Strong's numbers of Aramaic entries are shown with (A), as in H2(A), and without padding zeros. `src/domain/model/strongNumbers.ts` is the only place that writes or reads this form; stored numbers stay as the source has them. Typing `H2(A)`, `H2A` or `2(A)` finds that entry. In the corpus search `H2` is that number alone and bare `2` is the start of a number; the add-a-word lexicon lists H2 first for both.

MACULA gives the article, prefixes and endings of Hebrew words numbers of its own with a letter (`0001b`, the Aramaic article), unrelated to the entry of the same number (H1 "father"). `strongEntryOf` tells them from real words with a letter (`1254a`) by part of speech: `H1` does not find them, and the word details show "Find …" in place of a number. In the add-a-word lexicon `H1254a` finds H1254.

Copied from GNTReader, change both together: `hebrewNumbersWithoutEntry.json`, `hebrewGlosses.ts`, `hebrewSilentStems.json`, `aramaicStrongs.json`, `aramaicGlosses.json` (99 meanings written by a model; GNTReader's `docs/review/aramaic-glosses.tsv` lists them with their sources).

## Swete LXX: compact source, glosses, parity (2026-12-31)

`src/io/swete.ts` reads one compact file per book from `https://hutima.github.io/GNTReader/lxx-trees/` (57 works, 14.5 MB, written by GNTReader's `scripts/generate/publish-lxx-trees.ts`) and `src/io/sweteExpand.ts` turns a chapter into Lowfat XML in memory. The old `lxx-lowfat/` chapter files are no longer read. Set `VITE_LXX_TREES_URL` to test against another copy.

Present: word glosses, Strong's numbers, provisional marks, lettered references (Esther prologue:1), retry after a failed load, Save offline, source credit in About and in exports. Document ids no longer carry the data revision; edits saved under older ids are moved over.

English: `src/io/sweteEnglish.ts` shows whole verses, not linked word by word. Books shared with the Hebrew Bible use the bundled BSB through GNTReader's `lxx-verse-map.json` and `src/io/bsbVersification.json` (the bundled files are numbered as the Hebrew; `scripts/build-bsb-versification.py` writes the table). The Greek-only books, Esther and Daniel use GNTReader's `english-lxx/`: World English Bible, or machine translation with a warning.

Search (`src/io/sweteSearch.ts`) matches the compact word tables, one book or all 57, three files at a time; a word's "find" link searches the Septuagint, with a second link to the NT. Discourse mode loads a whole book with numeric references (prologue = chapter 0, labelled Prologue; Odes iva/ivb = chapter 4 with ivb from verse 101; lettered verses are units of their own, keyed in text order as `c:v+n.label` and shown as `c:label`). Greek Esther's additions are lettered per addition (3:1a–7a after 3:13; 4:1a–30a and 4:1b–16b after 4:17), so a range ending at plain 3:13 stops before them; a project saved over such a range before this change opens unedited (its patch stays stored), as do verse-sized projects containing lettered verses. Odes keeps chapter 4 numbering. `SWETE_BOOK_NAMES` in `discourse-source.ts` repeats the published book list.

Split view (desktop switch in the Septuagint picker) shows the WLC sentences holding the same verses below the Greek (`src/io/sweteHebrew.ts`): verse map, then `bsbHebrewKeys`; verses without a counterpart are named, never paired by number alone. In both directions a psalm title that is a Hebrew verse of its own goes with verse 1 (Greek 50:1 shows Hebrew 51:1–3). The Hebrew loader drops unreadable features ("unknown: x", frequent in Aramaic), which otherwise stop sentences being combined.

A Hebrew passage has the reverse split view, its Septuagint below it (`loadHebrewSwete`): the Greek verses of the book are run forward through the same verse map and Hebrew numbering, so the two directions agree. Daniel is compared with Theodotion. Neither split view is offered on phones, by choice: two diagrams at once are too cramped there. The verse map is made by script and checked by sample: a Greek verse that covers two English ones may show only one, and in the reverse view the other Hebrew verse is then reported as having no Septuagint counterpart.

All comparisons (Hebrew/Septuagint, two Greek sources, base/alternate parse, before/after edits) stack one pane above the other by default, because diagrams grow sideways; a switch in the comparison bar sets them side by side (`comparePaneLayout`, remembered under `kr:comparePanes`). `left`/`right` in the code mean first and second pane. `useComparePanes` and `ComparePanes` hold what the comparisons share; Hebrew keeps its distance from the right edge when a pane changes size, and two linked Hebrew panes are matched from the right. The narrow Preview tab in Edit mode always stacks.

Each pane can be opened in its own window (not on touch devices). The window is a blank page filled by a React portal (`paneWindow.ts`), so the pane still runs in the main app and selection and word links need no syncing. It follows the open passage, and comes back when its window is closed or reloaded; closing the comparison, or closing or reloading the app, closes it. A blocked pop-up gives a message. Checked in Chrome only.

In the source comparison a word can be selected in either pane. The upper pane shows the open document, so its selection is the store's; the lower pane's stays in `SourceCompareView`, so editing cannot reach it. `StaticDiagramFrame` takes the word at pointer-down, because capturing the mouse retargets pointerup. The Hebrew direction toggle applies to every static frame (`useReadingEdge`). The Hebrew/Septuagint split and the alternate parses exclude each other; the split stays off until it is turned on again.

Word links (`src/io/lxxHebrewLinks.ts`, adapter `src/io/sweteLinks.ts`): selecting or pointing at a word marks its counterpart in the other pane. The evidence is the Septuagint word MACULA Hebrew tags each word with (`greek`, `greekstrong`). `correctTags` first repairs tags that slipped to the wrong part of a prefixed or suffixed word (Isaiah 53:7 "his mouth": "mouth" had τὸ, "his" had στόμα); `linkVerse` then matches within paired verses by form, by Strong's number, and for untagged words by how the chapter tags the same word elsewhere (`linkLexicon`). A Greek article with no Hebrew of its own joins its noun. Unclear words stay unlinked. The matcher imports nothing and uses ids from the source data, so GNTReader can copy it for a reverse interlinear; its input, output and limits are in the comment at its top.

Measured on Genesis 1, Psalm 23, Isaiah 53, Jeremiah 31 and 46, and on six chapters not used to write the rules (Exodus 20, Deuteronomy 6, Ruth 1, 1 Samuel 17, Proverbs 8, Jonah 2): 4268 of 5460 Hebrew and 4531 of 5550 Greek words are linked, and `correctTags` changed 257 Hebrew words. Links between unlike parts of speech fell from 97 to 43, most of those left being "this", which is no error. Jeremiah 46:1 and 46:26 have no Greek in the verse map. MACULA's Greek tags exchange χ and ξ, which the matcher allows for.

Genesis 1:1 (`iss_gen_1_1_construct`) is shown over verses 1–3: רֵאשִׁית governs the whole clause of v. 1, and the phrase hangs on the main clause of v. 3 (Rashi, NJPS) or v. 2 (Ibn Ezra). `npm run contested:check` warns when an overlay gives a word two heads or makes a loop (`structureFaults`). It fails when an overlay changes nothing. An issue whose overlays cannot touch the open document is not offered: SBLGNT Romans 9:5 shows only in its guide, where the sentences are merged.

> Fixed Lowfat word loss in coordinated prepositional phrases. See [cause, validation and regression tests](docs/lowfat-import-lost-words.md).

## Words left out of the diagrams (2027-01-01)

The Kellogg-Reed layout dropped 2,896 words in 1,214 of 8,010 SBLGNT sentences; it now draws every word once, as does Phrase/Block, in all 27 books of both Greek editions (also checked: 217 Hebrew and 362 Septuagint sentences). Causes: the infinitive fork marked its members seen and then gave up, leaving the spine nothing to draw (Acts 1:4); `drawPp` ignored everything on a preposition but its object and conjuncts (Colossians 2:11, Ephesians 2:7); connector labels were not written on subjects, prepositional objects, infinitives and fork members; coordinators no fork had claimed were always skipped. Phrase/Block never wrote connector labels (ἵνα in Titus 2:14). The rules are in CLAUDE.md section 8. After a change to `src/domain/layout/kr/`, download the SBLGNT folder and run `npm run undrawn -- <folder>` (about 20 seconds). The bundled John is an older copy than the upstream one and parses a few verses differently, so check both.

A clause standing in the predicate slot (17 SBLGNT sentences, e.g. 1 Corinthians 6:14) still shows "∅" for the verb, with its clauses drawn beneath; no word is missing.

## Rendering notes (Hebrews 2:8, 2:10 and 4:12, finished in PR #252 and its follow-up)

- The default Greek NT is the SBLGNT Lowfat edition (`src/io/gnt-sblgnt.ts`); `src/io/gnt.ts` (Nestle1904) is legacy. Diagnose against SBLGNT.
- All three renderers paint in layers: strokes, halo underlays, baselines again, then glyphs. `render.test.ts` pins the order.
- Raising `textRise` from 6 to 8 was tried and reverted: it changed 208 snapshots and broke `layout.spine-through-words`.
- `measure.ts` models descent as 4 px; real faces reach about 6.4 px.
