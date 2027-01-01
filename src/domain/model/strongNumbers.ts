import aramaicStrongs from '@/data/aramaicStrongs.json';
import numbersWithoutEntry from '@/data/hebrewNumbersWithoutEntry.json';
import type { PartOfSpeech, Token } from '@/domain/schema';

/**
 * Strong's numbers as the reader sees and types them. Hebrew and Aramaic share one list; MACULA Hebrew pads
 * its numbers ("0002") and adds letters ("1254a"). Stored numbers stay as the source has them.
 * `aramaicStrongs.json` comes from GNTReader (`npm run generate:aramaic-strongs`): the entries that the Open
 * Scriptures `LexicalIndex.xml` (CC BY 4.0) has in its Aramaic part only. `hebrewNumbersWithoutEntry.json` and the
 * rules for grammatical parts come from there too (`src/io/strongs.ts`): change both together.
 */

const ARAMAIC: ReadonlySet<string> = new Set(aramaicStrongs.map(String));

/** "0002" → "2", "H1254a" → "1254a". */
export function plainStrong(strong: string): string {
  return strong.trim().replace(/^[gh]/i, '').replace(/^0+(?=\d)/, '');
}

/**
 * MACULA numbers the article, the prefixes and the endings itself: a number with a letter (`0001b`, the
 * Aramaic article) that has nothing to do with the entry of the same number (H1 "father"). All other words
 * with a letter belong to that entry (`1254a`). The part of speech tells them apart, but for these words.
 */
const PART_POS: ReadonlySet<PartOfSpeech> = new Set<PartOfSpeech>(['article', 'conjunction', 'preposition', 'pronoun', 'particle', 'unknown']);
const WHOLE_WORDS = /^(?:859[abc]|870a|1931[ab]|3861a|4478a)$/;
const WITHOUT_ENTRY: ReadonlySet<string> = new Set(numbersWithoutEntry);
/** The Aramaic "she, it" has the number of the Hebrew pronoun; its entry is H1932. */
const ENTRY_OF: Readonly<Partial<Record<string, string>>> = { '1931b': '1932' };

/** The dictionary entry of a Hebrew-list number ("1254a" → "1254"); empty for one that only MACULA has ("0001b"). */
export function hebrewEntryNumber(strong: string): string {
  const number = plainStrong(strong);
  return WITHOUT_ENTRY.has(number) ? '' : ENTRY_OF[number] ?? number.replace(/[a-z]$/, '');
}

/** The dictionary entry of a word; empty for the article, prefixes and endings of Hebrew words. */
export function strongEntryOf(token: Pick<Token, 'language' | 'pos' | 'morphology'>): string {
  const number = plainStrong(token.morphology?.extra?.strong ?? '');
  if (token.language !== 'hbo') return number.replace(/[a-z]$/, '');
  const part = /^\d+[a-z]$/.test(number) && !!token.pos && PART_POS.has(token.pos) && !WHOLE_WORDS.test(number);
  return part ? '' : hebrewEntryNumber(number);
}

/** Whether the entry of a Hebrew-list number is Aramaic ("Chaldee"), whatever text it is used in. */
export function isAramaicStrong(strong: string): boolean {
  return ARAMAIC.has(hebrewEntryNumber(strong));
}

/** A number as the reader sees it: "H2(A)" for the Hebrew-list number "0002". For display only, never a key. */
export function strongLabel(language: 'grc' | 'hbo', strong: string): string {
  if (language === 'grc') return `G${plainStrong(strong)}`;
  return `H${plainStrong(strong)}${isAramaicStrong(strong) ? '(A)' : ''}`;
}

/** The Aramaic entry that "H2(A)", "2(a)" or "H2A" asks for; undefined for any other text. */
export function askedAramaicStrong(text: string): string | undefined {
  const number = /^h?0*([1-9]\d*)(?:a|\s*\(a\))$/i.exec(text.trim())?.[1];
  return number && ARAMAIC.has(number) ? number : undefined;
}

/**
 * The Hebrew entry that a number with a letter asks for ("H1254a", "H2(A)"): empty when it has none ("H1b"),
 * undefined for a plain number or any other text.
 */
export function askedLetteredStrong(text: string): string | undefined {
  return askedAramaicStrong(text) ?? (/^h?0*[1-9]\d*[a-z]$/i.test(text.trim()) ? hebrewEntryNumber(text.trim().toLowerCase()) : undefined);
}
