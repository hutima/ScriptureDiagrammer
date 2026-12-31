/**
 * Word search over the compact Septuagint book files: the word table is matched
 * directly, so nothing is expanded to XML until a result is opened.
 */
import type { Morphology, Token } from '@/domain/schema';
import { matchToken, SEARCH_RESULT_CAP, type CorpusProgress, type SearchQuery } from '@/domain/model';
import { lowfatPos } from './lowfat';
import { fetchSweteTrees, type SweteBook } from './swete';
import { readSweteSentence, sweteChapterOfRef, sweteTitle, sweteWord, type SweteTrees } from './sweteExpand';

export interface SweteHit {
  book: SweteBook;
  title: string;
  /** `loadSweteChapter` number, the sentence's place in it, and the word's place in that. */
  chapter: number;
  sentence: number;
  word: number;
  token: Token;
}

export interface SweteResult {
  hits: SweteHit[];
  total: number;
  capped: boolean;
  /** Books that could not be loaded, so were not searched. */
  failed: string[];
}

/** How many book files a whole-Septuagint search holds at once. */
const AT_ONCE = 3;

function tokenOf(trees: SweteTrees, row: number): Token {
  const w = sweteWord(trees, row);
  const [cls = '', type, ...features] = w.values;
  const morphology: Record<string, unknown> = {};
  ['case', 'gender', 'number', 'person', 'tense', 'voice', 'mood'].forEach((key, i) => {
    if (features[i]) morphology[key] = features[i];
  });
  morphology.extra = {
    ...(w.strong ? { strong: w.strong } : {}),
    ...(w.provisional ? { provisional: 'true' } : {}),
  };
  return {
    id: '',
    index: 0,
    surface: w.surface,
    language: 'grc',
    pos: lowfatPos(cls, type, features[6]),
    lemma: w.lemma,
    gloss: w.gloss || undefined,
    morphology: morphology as Morphology,
    provenance: { source: 'given', confidence: 'high' },
  };
}

export function searchSweteTrees(
  book: SweteBook,
  trees: SweteTrees,
  q: SearchQuery,
  cap = SEARCH_RESULT_CAP,
): SweteResult {
  const rows = new Map<number, Token | null>();
  const match = (row: number) => {
    let token = rows.get(row);
    if (token === undefined) {
      const candidate = tokenOf(trees, row);
      token = matchToken(candidate, q) ? candidate : null;
      rows.set(row, token);
    }
    return token;
  };
  const hits: SweteHit[] = [];
  let total = 0;
  /** Sentences seen per chapter label: a sentence may belong to two chapters. */
  const seen = new Map<string, number>();
  for (const raw of trees.sentences) {
    const { words, refs } = readSweteSentence(raw);
    const labels = [...new Set(refs.map(sweteChapterOfRef))];
    words.forEach((w, i) => {
      const token = match(w.row);
      if (!token) return;
      total += 1;
      if (hits.length >= cap) return;
      const own = sweteChapterOfRef(w.ref);
      const label = labels.includes(own) ? own : labels[0]!;
      const at = book.chapterLabels?.indexOf(label) ?? -1;
      hits.push({
        book,
        title: sweteTitle(book.name, refs),
        chapter: at >= 0 ? at + 1 : Number(label) || 1,
        sentence: seen.get(label) ?? 0,
        word: i,
        token,
      });
    });
    for (const label of labels) seen.set(label, (seen.get(label) ?? 0) + 1);
  }
  return { hits, total, capped: total > hits.length, failed: [] };
}

/** Search every book in order, a few files at a time, keeping only the hits. */
export async function searchSwete(
  books: SweteBook[],
  q: SearchQuery,
  opts: {
    signal?: AbortSignal;
    onProgress?: (p: CorpusProgress) => void;
    onPartial?: (r: SweteResult) => void;
  } = {},
): Promise<SweteResult> {
  const result: SweteResult = { hits: [], total: 0, capped: false, failed: [] };
  for (let i = 0; i < books.length && !opts.signal?.aborted; i += AT_ONCE) {
    const batch = books.slice(i, i + AT_ONCE);
    opts.onProgress?.({ done: i, total: books.length, current: batch[0]!.name, matches: result.total });
    const found = await Promise.all(batch.map((book) =>
      fetchSweteTrees(book, opts.signal)
        .then((trees) => searchSweteTrees(book, trees, q))
        .catch(() => book.name)));
    if (opts.signal?.aborted) break;
    for (const r of found) {
      if (typeof r === 'string') {
        result.failed.push(r);
        continue;
      }
      result.total += r.total;
      result.hits.push(...r.hits.slice(0, SEARCH_RESULT_CAP - result.hits.length));
    }
    result.capped = result.total > result.hits.length;
    opts.onPartial?.({ ...result, hits: [...result.hits], failed: [...result.failed] });
  }
  return result;
}
