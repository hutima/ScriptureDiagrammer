## Swete LXX: compact source, glosses, parity (2026-12-31)

`src/io/swete.ts` reads one compact file per book from `https://hutima.github.io/GNTReader/lxx-trees/` (57 works, 14.5 MB, written by GNTReader's `scripts/generate/publish-lxx-trees.ts`) and `src/io/sweteExpand.ts` turns a chapter into Lowfat XML in memory. The old `lxx-lowfat/` chapter files are no longer read. Set `VITE_LXX_TREES_URL` to test against another copy.

Present: word glosses, Strong's numbers, provisional marks, lettered references (Esther prologue:1), retry after a failed load, Save offline, source credit in About and in exports. Document ids no longer carry the data revision; edits saved under older ids are moved over.

English: `src/io/sweteEnglish.ts` shows whole verses, not linked word by word. Books shared with the Hebrew Bible use the bundled BSB through GNTReader's `lxx-verse-map.json` and `src/io/bsbVersification.json` (the bundled files are numbered as the Hebrew; `scripts/build-bsb-versification.py` writes the table). The Greek-only books, Esther and Daniel use GNTReader's `english-lxx/`: World English Bible, or machine translation with a warning.

Search (`src/io/sweteSearch.ts`) matches the compact word tables, one book or all 57, three files at a time; a word's "find" link searches the Septuagint, with a second link to the NT. Discourse mode loads a whole book with numeric references (prologue = chapter 0, labelled Prologue; Odes iva/ivb = chapter 4 with ivb from verse 101; lettered verses are units of their own, keyed in text order as `c:v+n.label` and shown as `c:label`). Greek Esther's additions are lettered per addition (3:1a–7a after 3:13; 4:1a–30a and 4:1b–16b after 4:17), so a range ending at plain 3:13 stops before them; a project saved over such a range before this change opens unedited (its patch stays stored), as do verse-sized projects containing lettered verses. Odes keeps chapter 4 numbering. `SWETE_BOOK_NAMES` in `discourse-source.ts` repeats the published book list.

Split view (desktop switch in the Septuagint picker) shows the WLC sentences holding the same verses beside the Greek (`src/io/sweteHebrew.ts`): verse map, then `bsbHebrewKeys`; verses without a counterpart are named, never paired by number alone. In both directions a psalm title that is a Hebrew verse of its own goes with verse 1 (Greek 50:1 shows Hebrew 51:1–3). The Hebrew loader drops unreadable features ("unknown: x", frequent in Aramaic), which otherwise stop sentences being combined.

A Hebrew passage has the reverse split view, its Septuagint beside it (`loadHebrewSwete`): the Greek verses of the book are run forward through the same verse map and Hebrew numbering, so the two directions agree. Daniel is compared with Theodotion. Still missing compared with the Greek NT and Hebrew: neither split view is offered on phones. The verse map is made by script and checked by sample: a Greek verse that covers two English ones may show only one, and in the reverse view the other Hebrew verse is then reported as having no Septuagint counterpart.

> Fixed Lowfat word loss in coordinated prepositional phrases. See [cause, validation and regression tests](docs/lowfat-import-lost-words.md).

# RESTART — KR rendering clashes: Hebrews 2:8 / 2:10 / 4:12  (COMPLETE — incl. 2:10 follow-up)

Branch: `claude/kr-rendering-clashes-7ic377`

PR #252 merged (squash f9a06a5); branch RESTARTED from main for a follow-up.
USER CONFIRMED 2:10 IS STILL BROKEN after the halo fix — new screenshot shows
the REAL defect: the MAIN-LINE segment between the subject block's drawn y=0
end (right after ἀρχηγὸν, at the σωτηρίας stem, x≈374) and the
subject|predicate divider before Ἔπρεπεν (x≈560) is NEVER EMITTED — a hollow
y=0 strip over the τῆς σωτηρίας αὐτῶν cascade (the Col 1:13 class; see
drawnZeroEnd machinery clause.ts ~930-1024). Reproduced headlessly in
scratchpad/repro/heb-2-10.png. The halo layering fix from #252 was real but
orthogonal. FIXED in `3a06f2f`: the subject→divider bridge (clause.ts ~691) was gated on
`wordRight < divX`, but a clause-valued subject's wordRight counts the hollow
strip over its below-hanging cascade, so it never fired. The bridge now starts
from the subject's DRAWN y=0 end (drawnZeroEnd idiom; fork subjects exempt,
tuck honoured). Regression test fails pre-fix with the exact 195.6px hole.
Suite 2357/134 green, zero snapshot churn, typecheck + build clean.

Everything below is the SHIPPED #252 record. Full suite green
(2355 tests / 133 files), typecheck clean, lint clean (one pre-existing
warning in an untouched test), production build succeeds.

Important context discovered on the way: the app's default GNT is the
**SBLGNT lowfat** edition (`src/io/gnt-sblgnt.ts`, `sblgntDialect`) —
`src/io/gnt.ts` (Nestle1904) is legacy. Diagnose against SBLGNT.

## What shipped (commits on this branch)
1. `227a273` **Heb 2:8** (doc 19/241) — packSlice drift-tracking: a packed
   baseline complement no longer inherits a sibling's slide that is unsafe for
   its own deeper footprint (reclaim treats a pre-existing clash as
   grandfathered and can only tighten, never repair). The rotated ἀνυπότακτον
   diagonal under αὐτῷ was drawn through the ἐν τῷ ὑποτάξαι sub-baseline and
   the word πάντα; it now lands clear. Healthy documents are byte-identical
   (reclaim is translation-covariant).
2. `75a177b` **Heb 4:12** (doc 55/241) — per-join coordinator marks ride the
   OPEN side of a fork's dashed bar (word fork, open predicate fork, compound
   predicate): with 3+ members the fan arms sweep the whole throat, so throat
   marks are guaranteed strikes (all three καὶ were crossed). Single-on-bar
   and correlative treatments unchanged. The 5-member stack/fan shape itself
   is the convention and was deliberately left alone.
3. `bc75cef` + `5fc27d6` regression tests for both, each verified to FAIL on
   the pre-fix code (fixtures: tests/fixtures-sblgnt-lowfat-heb-{2-8,4-12}.xml).
4. (final commit) **Heb 2:10** — the baseline under ἀρχηγὸν was always
   EMITTED (verified in layout output, SVG markup, and the live app DOM on
   desktop + iPhone viewports); what erased it visually is the word's white
   halo: with real Greek serifs (Gentium Plus ≈ 6.4px descender ink at
   font-size 18, past the 6px textRise) a descender row's halo bit through
   the 1.6px baseline stroke — worst case exactly ἀρχηγὸν (ρχηγ in a row),
   fatal on iOS WebKit. All three renderers (svg.ts serializer,
   DiagramCanvas, StaticDiagramFrame) now paint in layers: strokes → stroke-
   only halo underlays → solid baseline-role lines REPAINTED → glyph ink.
   Verified with injected Gentium: stroke band 100% continuous after (white
   notches up to 3.3px before). render.test.ts pins the layer order.

## Notes for follow-up
- A naive `textRise` 6→8 lift was tried and REVERTED: it churned 208
  characterization snapshots and broke layout.spine-through-words (glyph tops
  reached stem ends at −22). The layered repaint fixes the symptom without
  moving any geometry.
- Latent nicety not addressed: `measure.ts` models descent as 4px; real
  faces reach ~6.4px. Only matters if some future feature needs true ink
  extents.
- Users on the installed PWA may need a service-worker refresh before they
  see the fixes after the Pages deploy.
