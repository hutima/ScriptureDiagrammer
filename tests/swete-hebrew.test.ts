import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import type { KrDocument } from '@/domain/schema';
import { loadHebrewSwete, loadSweteHebrew } from '@/io/sweteHebrew';
import { maculaHebrewToDocuments } from '@/io/macula-hebrew';
import { combinePassage } from '@/io/passage';

const map = {
  version: 1,
  works: {
    '001': { code: 'GEN', map: { '31': '1=1.1' }, none: { '1': '2' } },
    '027': { code: 'PSA', map: { '3': '2-9=3.1', '50': '1-3=51.1*', '9': '2-21=9.1 22-39=10.1', '10': '1-7=11.1' } },
  },
};
const xml = readFileSync('tests/fixtures-macula-hebrew-gen-1-1.xml', 'utf8');

const passage = (work: string, refs: string[], title: string) =>
  ({
    id: `swete_${work}_1_0`,
    title,
    tokens: refs.map((ref) => ({ morphology: { extra: { ref: `${work}.${ref}!1` } } })),
  }) as unknown as KrDocument;

afterEach(() => vi.unstubAllGlobals());

const stub = (chapterOk = true) =>
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url.endsWith('lxx-verse-map.json')) return new Response(JSON.stringify(map));
    return chapterOk && url.includes('Gen-001') ? new Response(xml) : new Response('', { status: 404 });
  }));

describe('loadSweteHebrew', () => {
  it('can be retried, then loads the mapped verse under its Hebrew reference', async () => {
    const doc = passage('001', ['31:1'], 'Genesis 31:1');
    stub(false);
    await expect(loadSweteHebrew(doc)).rejects.toThrow('Could not load');
    stub();
    const found = await loadSweteHebrew(doc);
    expect(found.reference).toBe('Genesis 1:1');
    expect(found.doc?.language).toBe('hbo');
    expect(found.note).toBeUndefined();
  });

  it('names what has no Hebrew and shows nothing in its place', async () => {
    stub();
    expect(await loadSweteHebrew(passage('001', ['1:2'], 'Genesis 1:2'))).toEqual({
      doc: null, reference: '', note: 'No Hebrew counterpart for Genesis 1:2.',
    });
    expect((await loadSweteHebrew(passage('001', ['1:1', '1:2'], 'Genesis 1:1–2'))).note)
      .toBe('No Hebrew counterpart for Genesis 1:2.');
    expect((await loadSweteHebrew(passage('034', ['1:1'], 'Sirach 1:1'))).note)
      .toBe('Sirach has no Hebrew text to compare.');
  });
});

const count = (to: number, chapter: number) => Array.from({ length: to }, (_, i) => `${chapter}:${i + 1}`);
// One sentence to a verse, numbered as each edition numbers these Psalms.
const greek = [...count(9, 3), ...count(39, 9), ...count(7, 10), ...count(3, 50)];
const psalms = {
  version: 1, work: '027', name: 'Psalms', lemmas: ['λόγος'], morphs: ['noun'], words: ['λόγος 0 0 word'],
  labels: ['cl', '||s'], sentences: greek.map((ref, i) => [i + 1, [0], '(0 1)', ref]),
};
const books = {
  version: 1,
  books: [{ num: 27, code: '027', name: 'Psalms', abbr: 'Ps', chapters: 151, revision: 'aaaaaaaaaaaa' }],
};
const verseCounts: Record<number, number> = { 3: 9, 9: 21, 10: 18, 11: 7, 51: 3 };
const wlc = (chapter: number) => `<chapter id="PSA ${chapter}">${count(verseCounts[chapter]!, chapter).map((ref, i) =>
  `<sentence><p><milestone unit="verse" id="PSA ${ref}">PSA ${ref}</milestone>א</p><wg class="cl">`
  + `<w role="v" class="verb" xml:id="o${chapter}-${i}" ref="PSA ${ref}!1">א</w></wg></sentence>`).join('')}</chapter>`;

const stubPsalms = () =>
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url.endsWith('lxx-verse-map.json')) return new Response(JSON.stringify(map));
    if (url.endsWith('index.json')) return new Response(JSON.stringify(books));
    if (url.includes('027.json')) return new Response(JSON.stringify(psalms));
    const chapter = /Psa-(\d+)/.exec(url)?.[1];
    return chapter ? new Response(wlc(Number(chapter))) : new Response('', { status: 404 });
  }));

const refsOf = (doc: KrDocument | null) =>
  (doc?.tokens ?? []).map((t) => /(\d+:\d+)!/.exec(t.morphology?.extra?.ref ?? '')![1]!);
const hebrewPassage = (...refs: string[]) =>
  combinePassage(refs.flatMap((ref) => {
    const [chapter, verse] = ref.split(':').map(Number) as [number, number];
    return maculaHebrewToDocuments(wlc(chapter), { book: 'Psalms' }).slice(verse - 1, verse);
  }));

describe('psalm titles', () => {
  it('goes with verse 1 from the Greek side too', async () => {
    stubPsalms();
    for (const ref of ['50:1', '50:3']) {
      const found = await loadSweteHebrew(passage('027', [ref], `Psalms ${ref}`));
      expect(found.reference).toBe('Psalms 51:1–3');
    }
  });
});

describe('loadHebrewSwete', () => {
  it('finds the Greek verses under their own numbers', async () => {
    stubPsalms();
    const found = await loadHebrewSwete(hebrewPassage('11:1'));
    expect(found.reference).toBe('Psalms 10:1');
    expect(found.doc?.language).toBe('grc');
    expect(found.doc?.id).toContain('swete_027_10_');
    expect((await loadHebrewSwete(hebrewPassage('10:1'))).reference).toBe('Psalms 9:22');
  });

  it('gives a psalm title that English leaves unnumbered its Greek verses', async () => {
    stubPsalms();
    expect((await loadHebrewSwete(hebrewPassage('51:1'))).reference).toBe('Psalms 50:1–3');
  });

  it('keeps every sentence of a verse', async () => {
    stubPsalms();
    const fetchPsalms = globalThis.fetch;
    const twice = { ...psalms, sentences: [...psalms.sentences, [99, [0], '(0 1)', '10:1']] };
    vi.stubGlobal('fetch', async (url: string) =>
      url.includes('027.json') ? new Response(JSON.stringify(twice)) : fetchPsalms(url));
    vi.resetModules();
    const fresh = await import('@/io/sweteHebrew');
    expect((await fresh.loadHebrewSwete(hebrewPassage('11:1'))).doc?.tokens).toHaveLength(2);
  });

  it('returns every verse to where the other direction started', async () => {
    stubPsalms();
    for (const ref of greek) {
      const hebrew = await loadSweteHebrew(passage('027', [ref], `Psalms ${ref}`));
      expect(refsOf((await loadHebrewSwete(hebrew.doc!)).doc), ref).toContain(ref);
    }
    for (const [chapter, verses] of Object.entries(verseCounts)) {
      for (const ref of count(verses, Number(chapter))) {
        const found = await loadHebrewSwete(hebrewPassage(ref));
        // Nothing may be shown that does not lead back.
        if (found.doc) expect(refsOf((await loadSweteHebrew(found.doc)).doc), ref).toContain(ref);
        else expect(found.note).toContain(`No Septuagint counterpart for Psalms ${ref}`);
      }
    }
  }, 30_000);
});
