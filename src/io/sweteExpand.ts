/**
 * Expands one chapter of a compact Swete book file (GNTReader `public/lxx-trees/`,
 * written by its `publish-lxx-trees.ts`) to the Lowfat XML that `lowfatToDocuments`
 * reads. Pure: no fetching, no DOM.
 */

export interface SweteTrees {
  version: 1;
  work: string;
  name: string;
  /** A lemma, or [lemma, Strong's number]. */
  lemmas: (string | [string, string])[];
  /** `class|type|case|gender|number|person|tense|voice|mood`, trailing blanks dropped. */
  morphs: string[];
  /** `surface lemma morph gloss`; "?" after the morph number marks a low-confidence reading. */
  words: string[];
  /** `class|rule|role|head`, trailing blanks dropped. */
  labels: string[];
  /**
   * [sentence number, words in reading order (row number, then any punctuation),
   *  tree, verse ref or [first word index, ref][], milestone refs if they differ].
   */
  sentences: [number, (number | string)[], string, string | [number, string][], string[]?][];
}

export interface SweteSentence {
  /** Verse labels, e.g. "45:15", "iva:1", or "5" in a book without chapters. */
  refs: string[];
  /** Running Greek with the edition's punctuation. */
  text: string;
}

export function isSweteTrees(value: unknown): value is SweteTrees {
  if (!value || typeof value !== 'object') return false;
  const b = value as Record<string, unknown>;
  return b.version === 1 && typeof b.work === 'string'
    && [b.lemmas, b.morphs, b.words, b.labels, b.sentences].every(Array.isArray);
}

const MORPH = ['class', 'type', 'case', 'gender', 'number', 'person', 'tense', 'voice', 'mood'];
const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ESCAPES[c]!);
const attr = (name: string, value: string | undefined) => (value ? ` ${name}="${escape(value)}"` : '');

function must<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('The Septuagint book file is damaged.');
  return value;
}

/** The chapter label of a verse reference ('' in a book without chapters). */
export const sweteChapterOfRef = (ref: string) => (ref.includes(':') ? ref.split(':')[0]! : '');

/** A sentence's words in reading order, verse runs, and verse labels. */
export function readSweteSentence([, rows, , verses, explicit]: SweteTrees['sentences'][number]) {
  const runs: [number, string][] = typeof verses === 'string' ? [[0, verses]] : verses;
  const words = rows.map((packed, i) => {
    const [, row, punct] = must(/^(\d+)(.*)$/.exec(String(packed)) ?? undefined);
    let ref = '';
    for (const [from, value] of runs) if (from <= i) ref = value;
    return { row: Number(row), punct: punct ?? '', ref };
  });
  return { words, refs: explicit ?? runs.map(([, ref]) => ref) };
}

/** One row of the word table, with its lemma and morphology looked up. */
export function sweteWord(book: SweteTrees, row: number) {
  const [surface, lemmaAt, morph, ...gloss] = must(book.words[row]).split(' ');
  const entry = must(book.lemmas[Number(lemmaAt)]);
  const [lemma, strong] = Array.isArray(entry) ? entry : [entry, undefined];
  const values = must(book.morphs[Number.parseInt(must(morph), 10)]).split('|');
  return { surface: must(surface), lemma, strong, values, gloss: gloss.join(' '), provisional: must(morph).endsWith('?') };
}

/** Sentences with a verse in `chapterLabel` ('' for a book without chapters; null for all). */
export function expandSweteChapter(
  book: SweteTrees,
  chapterLabel: string | null,
): { xml: string; sentences: SweteSentence[] } {
  const sentences: SweteSentence[] = [];
  const xml: string[] = [`<book name="${escape(book.work)}">`];

  for (const sentence of book.sentences) {
    const [number, , tree] = sentence;
    const { words: read, refs } = readSweteSentence(sentence);
    if (chapterLabel !== null && !refs.some((ref) => sweteChapterOfRef(ref) === chapterLabel)) continue;

    const prefix = book.work + String(number).padStart(5, '0');
    const words = read.map((w) => ({ ...sweteWord(book, w.row), punct: w.punct, ref: w.ref }));

    const parts = must(tree.match(/[()]|[^()\s]+/g) ?? undefined);
    let cursor = 0;
    let previousWord = 0;
    let previousGroup = 0;
    const node = (): string => {
      const part = must(parts[cursor++]);
      if (part !== '(') {
        const [label, given] = part.split(':').map(Number);
        const at = given ?? previousWord + 1;
        previousWord = at;
        const word = must(words[at - 1]);
        const [, , role, head] = must(book.labels[label!]).split('|');
        return `<w${MORPH.map((key, i) => attr(key, word.values[i])).join('')}`
          + attr('n', prefix + String(at).padStart(4, '0'))
          + attr('lemma', word.lemma) + attr('role', role) + attr('head', head ? 'true' : undefined)
          + attr('gloss', word.gloss) + attr('strong', word.strong)
          + attr('osisId', `${book.work}.${word.ref}!${at}`)
          + attr('provisional', word.provisional ? 'true' : undefined)
          + `>${escape(word.surface)}</w>`;
      }
      const [label, given] = must(parts[cursor++]).split(':').map(Number);
      const n = given ?? previousGroup + 1;
      if (n) previousGroup = n;
      const [cls, rule, role, head] = must(book.labels[label!]).split('|');
      let children = '';
      while (must(parts[cursor]) !== ')') children += node();
      cursor++;
      return `<wg${attr('class', cls)}${attr('rule', rule)}${attr('role', role)}${attr('head', head ? 'true' : undefined)}`
        + `${attr('n', n ? `${prefix}g${String(n).padStart(4, '0')}` : undefined)}>${children}</wg>`;
    };

    const milestones = refs
      .map((ref) => `<milestone unit="verse" id="${escape(`${book.work}.${ref}`)}">${escape(ref)}</milestone>`)
      .join('');
    xml.push(`<sentence><p>${milestones}</p>${node()}</sentence>`);
    sentences.push({ refs, text: words.map((w) => w.surface + w.punct).join(' ') });
  }
  xml.push('</book>');
  return { xml: xml.join('\n'), sentences };
}

const REF = '(?:(?:prologue|iva|ivb|\\d+):)?\\d+[a-z]?';
const TITLE_REF = new RegExp(`(?:^|\\s)(${REF}(?:[–-]${REF})?)\\s*$`);

/** The reference ending a title made by `sweteTitle`, else ''. */
export function sweteRefOfTitle(title: string): string {
  return TITLE_REF.exec(title)?.[1] ?? '';
}

/** "Esther prologue:1", "Ezekiel 45:4–5", "Genesis 1:31–2:1". */
export function sweteTitle(bookName: string, refs: string[]): string {
  const first = refs[0]!;
  const last = refs[refs.length - 1]!;
  if (first === last) return `${bookName} ${first}`;
  const [chapter, verse] = last.split(':');
  return `${bookName} ${first}–${verse && first.startsWith(`${chapter}:`) ? verse : last}`;
}
