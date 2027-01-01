import type { KrDocument } from '@/domain/schema';

/**
 * Links that open a passage, written by GNTReader:
 *
 *   #open=<source>:<book>:<chapter>:<verse>[:<word>]
 *
 * README.md ("Links to a passage") documents the format. Pure: no fetching, no DOM.
 */
export type LinkSource = 'gnt' | 'ot' | 'lxx';

export interface PassageLink {
  source: LinkSource;
  /** GNT_BOOKS / OT_BOOKS number, or the Swete work number. */
  book: number;
  /** From 1; in the Septuagint the position among the book's chapters. */
  chapter: number;
  /** Verse label without the chapter: "9", or "1a" in the Septuagint. */
  verse: string;
  /** The word's place in the verse, from 1, as the source counts it. */
  word?: number;
}

const LINK = /^(gnt|ot|lxx):([1-9]\d{0,2}):([1-9]\d{0,2}):([1-9]\d{0,2}(?:[a-z][a-z0-9]*)?)(?::([1-9]\d{0,2}))?$/;

/** The link in a location hash; null when the hash is not such a link at all. */
export function parsePassageLink(hash: string): PassageLink | 'invalid' | null {
  const raw = /^#open=(.*)$/s.exec(hash)?.[1];
  if (raw === undefined) return null;
  let text: string;
  try {
    text = decodeURIComponent(raw);
  } catch {
    return 'invalid';
  }
  const match = LINK.exec(text);
  if (!match) return 'invalid';
  const source = match[1] as LinkSource;
  const verse = match[4]!;
  if (source !== 'lxx' && /\D/.test(verse)) return 'invalid';
  return {
    source,
    book: Number(match[2]),
    chapter: Number(match[3]),
    verse,
    ...(match[5] ? { word: Number(match[5]) } : {}),
  };
}

/** Word refs are "COL 1:8!3", "GEN 1:1!3" and, in the Septuagint, "001.3:6!12". */
const WORD_REF = /^(?:\S+ |\d+\.)(.+)!(\d+)$/;

/**
 * The sentences a link opens, as positions in `docs`; empty when the verse is not
 * there. `verseRef` is the verse as the source writes it ("1:8", "prologue:1", or "5"
 * in a book without chapters).
 *
 * In a verse of several sentences the word chooses one:
 *  - Greek NT and Hebrew: every word carries its own number, so it is looked up.
 *  - Septuagint: the trees number words per sentence. The link counts the verse's real
 *    words, as the trees do, so the verse's words are counted through its sentences.
 * A number that is not there opens every sentence of the verse.
 */
export function sentencesForLink(
  docs: KrDocument[],
  source: LinkSource,
  verseRef: string,
  word?: number,
): number[] {
  const found: { at: number; words: number[] }[] = [];
  docs.forEach((doc, at) => {
    const words: number[] = [];
    for (const token of doc.tokens) {
      const [, ref, n] = WORD_REF.exec(token.morphology?.extra?.ref ?? '') ?? [];
      if (ref === verseRef) words.push(Number(n));
    }
    if (words.length) found.push({ at, words });
  });
  const all = found.map((f) => f.at);
  if (word === undefined || found.length < 2) return all;
  if (source === 'lxx') {
    let before = 0;
    for (const { at, words } of found) {
      before += words.length;
      if (word <= before) return [at];
    }
    return all;
  }
  const holding = found.filter((f) => f.words.includes(word));
  return holding.length === 1 ? [holding[0]!.at] : all;
}
