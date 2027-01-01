import aramaicStrongs from '@/data/aramaicStrongs.json';

/**
 * Strong's numbers as the reader sees and types them. Hebrew and Aramaic share one list; MACULA Hebrew pads
 * its numbers ("0002") and adds letters ("1254a"). Stored numbers stay as the source has them.
 * `aramaicStrongs.json` comes from GNTReader (`npm run generate:aramaic-strongs`): the entries that the Open
 * Scriptures `LexicalIndex.xml` (CC BY 4.0) has in its Aramaic part only.
 */

const ARAMAIC: ReadonlySet<string> = new Set(aramaicStrongs.map(String));

/** MACULA's numbers for the ending "my"; the entry H2967 is another word. */
const ENDING_MY = /^2967[ab]$/;

/** "0002" → "2", "H1254a" → "1254a". */
export function plainStrong(strong: string): string {
  return strong.trim().replace(/^[gh]/i, '').replace(/^0+(?=\d)/, '');
}

/** Whether the entry of a Hebrew-list number is Aramaic ("Chaldee"), whatever text it is used in. */
export function isAramaicStrong(strong: string): boolean {
  const number = plainStrong(strong);
  return !ENDING_MY.test(number) && ARAMAIC.has(number.replace(/[a-z]$/, ''));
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
