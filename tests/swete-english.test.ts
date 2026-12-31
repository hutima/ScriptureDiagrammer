import { afterEach, describe, expect, it, vi } from 'vitest';
import { bsbHebrewKeys } from '@/io/bsbVersification';
import { lxxToBsb, type LxxVerseMap } from '@/io/lxxVerseMap';
import { englishEdition, loadSweteEnglish } from '@/io/sweteEnglish';

const map: LxxVerseMap = {
  version: 1,
  works: {
    '027': { code: 'PSA', map: { '22': '1-6=23.1', '50': '1-3=51.1*' } },
    '019': { code: 'EST', none: { prologue: '1-17' } },
    '018': { code: 'EZR', map: { '11': '1=NEH:1.1' } },
  },
};

const bsb = { verses: { '23.1': ['The', 'LORD', '.'], '51.2': ['Title', '.'], '51.3': ['Mercy'] }, nosp: { '23.1': [1], '51.2': [0] }, links: {} };

afterEach(() => vi.unstubAllGlobals());

describe('lxxToBsb', () => {
  it('follows ranges, repeats, other books, pluses and unlisted verses', () => {
    expect(lxxToBsb(map, '027', '22', '3')).toEqual([{ code: 'PSA', chapter: 23, verse: 3 }]);
    expect(lxxToBsb(map, '027', '50', '3')).toEqual([{ code: 'PSA', chapter: 51, verse: 1 }]);
    expect(lxxToBsb(map, '018', '11', '1')).toEqual([{ code: 'NEH', chapter: 1, verse: 1 }]);
    expect(lxxToBsb(map, '019', 'prologue', '1')).toEqual([]);
    expect(lxxToBsb(map, '027', '1', '2')).toEqual([{ code: 'PSA', chapter: 1, verse: 2 }]);
  });
});

describe('bsbHebrewKeys', () => {
  it('converts English numbering to the Hebrew numbering of the bundled BSB', () => {
    expect(bsbHebrewKeys('PSA', 23, 1)).toEqual(['23.1']);
    expect(bsbHebrewKeys('PSA', 3, 1)).toEqual(['3.1', '3.2']);
    expect(bsbHebrewKeys('JOL', 3, 5)).toEqual(['4.5']);
    expect(bsbHebrewKeys('MAL', 4, 2)).toEqual(['3.20']);
  });
});

describe('loadSweteEnglish', () => {
  const stub = (files: Record<string, unknown>) =>
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const hit = Object.entries(files).find(([name]) => url.endsWith(name));
      return hit ? new Response(JSON.stringify(hit[1])) : new Response('', { status: 404 });
    }));

  it('can be retried, then shows mapped BSB verses once with the English reference', async () => {
    const verses = ['1', '2', '3'].map((verse) => ({ work: '027', chapter: '50', verse }));
    stub({});
    await expect(loadSweteEnglish(verses)).rejects.toThrow('Could not load');
    stub({ 'lxx-verse-map.json': map, '19-psalms.json': bsb });
    expect(await loadSweteEnglish(verses)).toEqual([
      { label: '50:1–3', english: 'Psalms 51:1', text: 'Title. Mercy' },
    ]);
    expect(await loadSweteEnglish([{ work: '027', chapter: '22', verse: '1' }])).toEqual([
      { label: '22:1', english: 'Psalms 23:1', text: 'The LORD.' },
    ]);
  });

  it('reads english-lxx by Swete labels and marks missing verses and machine text', async () => {
    stub({
      'english-lxx/022.json': { version: 1, chapters: [{ label: '1', pairs: [['1', [['The book', 'x'], ['of Tobit', 'y']]]] }] },
    });
    const verses = ['1', '2'].map((verse) => ({ work: '022', chapter: '1', verse }));
    expect(await loadSweteEnglish(verses)).toEqual([
      { label: '1:1', english: undefined, text: 'The book of Tobit' },
      { label: '1:2', english: undefined, text: undefined },
    ]);
    expect(englishEdition(verses[0]!)).toBe('machine');
    expect(englishEdition({ work: '034', chapter: '1', verse: '1' })).toBe('web');
    expect(englishEdition({ work: '027', chapter: '22', verse: '1' })).toBe('bsb');
  });
});
