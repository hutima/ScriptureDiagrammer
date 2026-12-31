import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadSweteBooks, loadSweteChapter } from '@/io/swete';
import { sourceIdForCorpus } from '@/io/sources';

const book = { num: 53, name: 'Ezekiel', abbr: 'Ezek', code: '053', chapters: 48, revision: 'abcdef123456' };
const indexUrl = 'https://hutima.github.io/GNTReader/lxx-lowfat/index.json';
const xml = `<book name="Ezekiel"><sentence><wg class="cl" n="1">
  <wg class="np" role="s" n="2"><w class="noun" n="3" lemma="θεός">θεός</w></wg>
  <wg class="vp" role="v" n="4"><w class="verb" n="5" lemma="λέγω">λέγει</w></wg>
</wg></sentence></book>`;

afterEach(() => vi.unstubAllGlobals());

describe('Swete loader', () => {
  it('loads the revisioned chapter and retains source identity', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ version: 1, books: [book] })))
      .mockResolvedValueOnce(new Response(xml));
    vi.stubGlobal('fetch', fetchMock);
    const books = await loadSweteBooks();
    expect(books).toEqual([book]);
    expect(fetchMock).toHaveBeenNthCalledWith(1, indexUrl, { cache: 'no-cache' });
    const docs = await loadSweteChapter(books[0], 45);
    expect(fetchMock).toHaveBeenNthCalledWith(2, 'https://hutima.github.io/GNTReader/lxx-lowfat/053/45.xml?v=abcdef123456');
    expect(docs).toHaveLength(1);
    expect(docs[0].id).toContain('swete_053_45_abcdef123456');
    expect(sourceIdForCorpus(docs[0], 'ot')).toBe('swete-lxx-lowfat');
  });

  it('rejects a missing index', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 404 })));
    await expect(loadSweteBooks()).rejects.toThrow();
  });

  it('rejects malformed index data', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      version: 1, books: [{ ...book, revision: 'bad' }],
    }))));
    await expect(loadSweteBooks()).rejects.toThrow();
  });

  it('rejects an empty chapter', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<book/>')));
    await expect(loadSweteChapter(book, 45)).rejects.toThrow();
  });
});
