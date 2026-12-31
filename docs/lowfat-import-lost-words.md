# To investigate: the Lowfat import drops words in one kind of coordination

Status: open, not fixed. Found 2026-12-31 while importing machine-made Septuagint trees in the Lowfat format.

## What happens

`lowfatToDocuments` (`src/io/lowfat.ts`) returns fewer tokens than the sentence has `<w>` elements when a coordinated prepositional group
(`rule="PpaPp"`) has a **bare preposition word** as its second member instead of a `<wg class="pp">`. The conjunction between the members gets no token.
Nothing reports it: `validateConvertedDocument` finds no error, and all five layouts draw the sentence without the word.

Smallest case (all other words of the sentence arrive):

```xml
<wg class="pp" rule="PpaPp" role="adv">
  <wg class="pp" rule="PrepNp" head="true"><w class="prep">ἀπὸ</w><w class="noun" head="true">ἐχθρῶν</w></wg>
  <w class="conj">καὶ</w>            <!-- lost -->
  <w class="prep">ἀπὸ</w>            <!-- a bare word, not a wg -->
</wg>
```

With `<wg class="pp" rule="PrepNp">ἀπὸ φίλων</wg>` as the second member nothing is lost.

## How often

4 sentences in the 20 Septuagint books imported: Wisdom 10:12, Numbers 4:49 and Ezekiel 43:15 lose one καί; Ezekiel 45:15 loses four words (καὶ εἰς ὁλοκαυτώματα καὶ),
so there a whole member goes, not only the conjunction. Not checked: whether MACULA's own Greek files contain this shape.

## Where to look

- The coordination of prepositional phrases in `src/io/lowfat.ts`: members are collected as constituent PPs, and connectors are attached only on that path
  (`if (members.length < 2) return this.convertPhrase(el)`). Suspected, not confirmed: with a bare second member the count is 1, and `convertPhrase` then skips the conjunction.
- The conversion serves the rendering engine closely, so check the effect of any change on the layouts (snapshots) and not only on the token count.

## Suggested first steps

1. A test that every `<w>` of a sentence becomes a token, run over the bundled texts as well.
2. If the shape is judged invalid input, report it as a validation error rather than losing words silently.

The producer shares the blame: the trees should not leave a preposition without its object. GNTReader's exporter can be changed as well.
