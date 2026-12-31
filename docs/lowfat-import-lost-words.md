# Fixed — Lowfat dropped words in coordinated prepositional phrases

The smallest example lost καὶ before the final bare ἀπὸ. The regression
test wraps this group in a clause with the verb φεύγει.

```xml
<wg class="pp" rule="PpaPp" role="adv">
  <wg class="pp" rule="PrepNp" head="true"><w class="prep">ἀπὸ</w><w class="noun" head="true">ἐχθρῶν</w></wg>
  <w class="conj">καὶ</w>
  <w class="prep">ἀπὸ</w>
</wg>
```

## Confirmed cause and fix

In `src/io/lowfat.ts`, `PpaPp` reaches `convertPp`. The old code took
the bare preposition as governor and the first, head-marked PP as its
object. It visited only those two children. This skipped the conjunction
and could skip entire intervening phrases. With two complete PPs there
was no direct preposition, so the group already fell back to `convertPhrase`.

The suspected `members.length < 2` check belongs to `convertContrastivePp`
(e.g. `notPPbutPP`). It never ran here. Coordinated PPs now go directly
to `convertPhrase`, which visits every child and assigns coordinator and
conjunct relations. The renderer is unchanged.

## Safeguards and coverage

- The importer checks the number of tokens against the sentence's original
  word count, even without a saved source tree. A mismatch stops the import
  with the book, sentence number and counts. A sentence with words and no
  word group also raises an error.
- The old graph checks could only inspect tokens that existed.
  `validateConvertedDocument` now also checks the preserved source tree
  when available, catching words missing from both tokens and syntax nodes.
- Run `npm test -- tests/lowfat-word-coverage.test.ts`. Before the fix,
  all 26 bundled Greek Lowfat XML files passed (1,402 sentences, 22,846 word
  occurrences including overlapping fixtures). The test compares token IDs
  and surfaces in reading order using the positional source IDs. It also
  checks the small example in Kellogg-Reed, Phrase/Block, Dependency,
  Dependency Tree and Constituency.

The original report covered 20 machine-generated Septuagint books. Wisdom
10:12, Numbers 4:49 and Ezekiel 43:15 each lost one conjunction. Ezekiel
45:15 lost καὶ εἰς ὁλοκαυτώματα καὶ. Those XML files are outside this
repository. A synthetic three-member regression covers the reported
four-word omission without claiming to reproduce the full verse.

## Local Swete export check

A separate run against GNTReader’s 57 local trial exports checked 38,435
sentences in batches of 60. After the fix, all 601,851 words matched the
source IDs and surfaces in reading order. The original converter also
lost καὶ in five more passages (Swete numbering) — 4 Kingdoms 22:15–17,
2 Chronicles 34:28, Sirach 7:34, Malachi 2:12 and Jeremiah 42:17.

The nine affected sentences passed document validation with source
trees and produced layouts in all five modes. The local trial files are
outside the automated suite. These checks establish word preservation,
not the linguistic accuracy of the machine-generated analyses.
