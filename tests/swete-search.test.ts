import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadSweteChapter } from '@/io/swete';
import { searchSwete, searchSweteTrees } from '@/io/sweteSearch';
import type { SweteTrees } from '@/io/sweteExpand';
import { loadDiscourseRange } from '@/io/discourse-source';
import { loadSourcePassage } from '@/io/sources';
import { rangeOfTitle } from '@/domain/discourse';

const book = { num: 28, name: 'Odes', abbr: 'Od', code: '028', chapters: 3, chapterLabels: ['1', 'iva', 'ivb'], revision: 'abcdef123456' };
/** Invented sentences; no corpus text. The second spans two chapters. */
const trees: SweteTrees = {
  version: 1, work: '028', name: 'Odes',
  lemmas: [['θεός', '2316'], 'λέγω'],
  morphs: ['noun|common|nominative|masculine|singular', 'verb|||||third|present|active|indicative'],
  words: ['θεὸς 0 0 god', 'λέγει 1 1? says'],
  labels: ['||cl', 'np|||', '|||', 'vp|||', 'cl|||'],
  sentences: [
    [1, ['0', '1.'], '(4(1:1 2)(3:2 2))', '1:1'],
    [2, ['1', '0·'], '(4(3:1 2)(1:2 2))', [[0, 'iva:9'], [1, 'ivb:2']]],
  ],
};
const serve = () => {
  const fetchMock = vi.fn(async (url: string) =>
    new Response(JSON.stringify(url.includes('index.json') ? { version: 1, books: [book] } : trees)));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};
afterEach(() => vi.unstubAllGlobals());

describe('Septuagint search', () => {
  it('matches word (without accents), lemma, Strong’s and morphology', () => {
    const count = (q: Parameters<typeof searchSweteTrees>[2]) => searchSweteTrees(book, trees, q).total;
    expect(count({ text: 'θεος' })).toBe(2);
    expect(count({ text: 'λεγω' })).toBe(2);
    expect(count({ text: 'G2316' })).toBe(2);
    expect(count({ pos: 'verb', tense: 'present', person: 'third' })).toBe(2);
    expect(count({ text: 'θεος', case: 'genitive' })).toBe(0);
    expect(searchSweteTrees(book, trees, { text: 'god' }, 1)).toMatchObject({ total: 2, capped: true });
  });

  it('places each hit at the word it opens', async () => {
    serve();
    const { hits } = searchSweteTrees(book, trees, { text: 'θεος' });
    expect(hits.map((h) => [h.chapter, h.sentence, h.word])).toEqual([[1, 0, 0], [3, 0, 1]]);
    for (const hit of hits) {
      const docs = await loadSweteChapter(book, hit.chapter);
      expect(docs[hit.sentence]!.title).toBe(hit.title);
      expect(docs[hit.sentence]!.tokens[hit.word]!.surface).toBe(hit.token.surface);
    }
  });

  it('searches all books, names those that fail, and stops when cancelled', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(trees)))
      .mockResolvedValueOnce(new Response(null, { status: 404 }));
    vi.stubGlobal('fetch', fetchMock);
    const other = { ...book, num: 29, code: '029', name: 'Proverbs' };
    const result = await searchSwete([book, other], { text: 'θεος' });
    expect(result).toMatchObject({ total: 2, failed: ['Proverbs'] });
    const stopped = new AbortController();
    stopped.abort();
    expect((await searchSwete([book], { text: 'θεος' }, { signal: stopped.signal })).total).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe('Septuagint elsewhere', () => {
  it('loads a discourse range from the Septuagint only, with numeric references', async () => {
    const fetchMock = serve();
    const doc = await loadDiscourseRange({ sourceId: 'swete-lxx-lowfat', bookNum: 28, startRef: '4:1', endRef: '4:110' });
    expect(doc.editionId).toBe('swete');
    expect(doc.tokens.map((t) => t.surface)).toEqual(['λέγει', 'θεὸς']);
    expect(rangeOfTitle(doc.title)).toEqual({ start: '4:9', end: '4:102' });
    for (const [url] of fetchMock.mock.calls) expect(url).toContain('/lxx-trees/');
  });

  it('never pairs a Septuagint passage with another source', async () => {
    serve();
    const [doc] = await loadSweteChapter(book, 1);
    expect(await loadSourcePassage('macula-greek-sblgnt-lowfat', doc!)).toBeNull();
  });
});
