import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadSweteBooks, loadSweteChapter, sweteLocation } from '@/io/swete';
import { sourceIdForCorpus } from '@/io/sources';
import { applyStoredPatch, savePatch, loadPatch } from '@/persistence';
import { diffDocuments, hashBase } from '@/domain/patch';

const base = 'https://hutima.github.io/GNTReader/lxx-trees/';
const book = { num: 53, name: 'Ezekiel', abbr: 'Ezek', code: '053', chapters: 48, revision: 'abcdef123456' };
/** Invented words; no corpus text. */
const trees = {
  version: 1, work: '053', name: 'Ezekiel',
  lemmas: ['θεός', 'λέγω'], morphs: ['noun', 'verb'], words: ['θεός 0 0 god', 'λέγει 1 1 says'],
  labels: ['||cl', 'np|||', '|||', 'vp|||', 'cl|||'],
  sentences: [[1, ['0', '1.'], '(4(1:1 2)(3:2 2))', '45:1']],
};

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('Swete loader', () => {
  it('rejects a missing index, then loads on the next try', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(new Response(JSON.stringify({ version: 1, books: [book] }))));
    await expect(loadSweteBooks()).rejects.toThrow('Check your connection');
    await expect(loadSweteBooks()).resolves.toEqual([book]);
  });

  it('rejects malformed index data', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      version: 1, books: [{ ...book, revision: 'bad' }],
    }))));
    await expect(loadSweteBooks()).rejects.toThrow();
  });

  it('retries a failed book and then reads chapters from memory', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(trees)));
    vi.stubGlobal('fetch', fetchMock);
    await expect(loadSweteChapter(book, 45)).rejects.toThrow('error 404');
    const docs = await loadSweteChapter(book, 45);
    await loadSweteChapter(book, 45);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenLastCalledWith(`${base}053.json?v=abcdef123456`);
    expect(docs[0]!.id).toBe('swete_053_45_ezekiel_0');
    expect(docs[0]!.title).toBe('Ezekiel 45:1');
    expect(docs[0]!.text).toBe('θεός λέγει.');
    expect(sourceIdForCorpus(docs[0]!, 'ot')).toBe('swete-lxx-lowfat');
    await expect(loadSweteChapter(book, 44)).rejects.toThrow('No documents');
  });

  it('reads old and new ids, and adopts edits saved under an old one', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(trees))));
    const [doc] = await loadSweteChapter({ ...book, revision: '000000000001' } as typeof book, 45);
    const oldId = 'swete_053_45_abcdef123456_ezekiel_0';
    expect(sweteLocation(oldId)).toEqual({ book: 53, chapter: 45 });
    expect(sweteLocation(doc!.id)).toEqual({ book: 53, chapter: 45 });
    savePatch(oldId, diffDocuments(
      doc!,
      doc!,
      { corpus: 'ot', passageId: oldId, sourceId: 'swete-lxx-lowfat', baseHash: hashBase(doc!) },
      '2026-01-01T00:00:00.000Z',
    ));
    localStorage.setItem(`kr:notes:${oldId}`, 'note');
    applyStoredPatch(doc!);
    expect(loadPatch(oldId)).toBeNull();
    expect(loadPatch(doc!.id)).not.toBeNull();
    expect(localStorage.getItem(`kr:notes:${doc!.id}`)).toBe('note');
  });
});
