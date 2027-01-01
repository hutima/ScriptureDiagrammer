import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import glosses from '@/data/aramaicGlosses.json';
import numbers from '@/data/aramaicStrongs.json';
import { askedAramaicStrong, askedLetteredStrong, describeFunction, isAramaicStrong, matchToken, strongEntryOf, strongLabel } from '@/domain/model';
import type { KrDocument, PartOfSpeech, Token } from '@/domain/schema';
import { loadStrongs, searchStrongs, type StrongsEntry } from '@/io/strongs';

const file = readFileSync('public/lexicon/strongs-hebrew.json', 'utf8');
const raw = JSON.parse(file) as Record<string, { l: string; t?: string; g?: string; k?: string }>;
const entries = Object.entries(raw).map(([strong, { l, t, g, k }]): StrongsEntry => ({ strong, language: 'hbo', lemma: l, translit: t, gloss: g, kjv: k }));
const token = (strong: string, language: 'hbo' | 'grc' = 'hbo') =>
  ({ id: 't', index: 0, surface: 'x', language, morphology: { extra: { strong } } }) as Token;

describe('strongLabel', () => {
  it('marks the numbers of Aramaic entries and drops the padding', () => {
    expect(['2', '0002', '426', '576', '1799a', '4430'].map((n) => strongLabel('hbo', n))).toEqual(['H2(A)', 'H2(A)', 'H426(A)', 'H576(A)', 'H1799a(A)', 'H4430(A)']);
  });

  it('leaves Hebrew and Greek entries, shared names and the numbers of endings', () => {
    expect(['1', '0430', '746', '1254a', '2967b', '0001b'].map((n) => strongLabel('hbo', n))).toEqual(['H1', 'H430', 'H746', 'H1254a', 'H2967b', 'H1b']);
    expect(strongLabel('grc', '2')).toBe('G2');
  });
});

describe('searching by number', () => {
  it.each(['H2(A)', 'h2(a)', '2(A)', 'H2A', '2a', 'H0002 (A)'])('finds H2 alone by %s', (text) => {
    expect(searchStrongs(entries, text).map(({ strong }) => strong)).toEqual(['2']);
    expect(matchToken(token('0002'), { text })).toBe(true);
    expect(matchToken(token('0020'), { text })).toBe(false);
    expect(matchToken(token('2', 'grc'), { text })).toBe(false);
  });

  it.each(['H2', '2', 'H0002'])('finds H2 by %s', (text) => {
    expect(searchStrongs(entries, text)[0]!.strong).toBe('2');
    expect(matchToken(token('0002'), { text })).toBe(true);
  });

  it('takes H2 as that number, and bare digits as its start', () => {
    expect(['H2', '2'].map((text) => matchToken(token('2000'), { text }))).toEqual([false, true]);
    expect(matchToken(token('1254a'), { text: 'H1254' })).toBe(true);
  });

  it('reads lettered numbers, and not the ending "my" as H2967', () => {
    expect(matchToken(token('1799a'), { text: '1799(A)' })).toBe(true);
    expect(matchToken(token('2967b'), { text: '2967(A)' })).toBe(false);
    expect(['H1(A)', 'H1254a', 'G2(A)', 'H2', 'aba'].map(askedAramaicStrong)).toEqual(Array(5).fill(undefined));
  });
});

describe('numbers of grammatical parts', () => {
  const word = (strong: string, pos: PartOfSpeech) => ({ ...token(strong), pos }) as Token;

  it.each([
    ['0001b', 'article', ''], ['2050b', 'conjunction', ''], ['0871b', 'preposition', ''], ['1886c', 'unknown', ''],
    ['4445a', 'pronoun', ''], ['4445a', 'noun', '4445'], ['3820b', 'propernoun', ''], ['1254a', 'verb', '1254'],
    ['0859a', 'pronoun', '859'], ['1931b', 'pronoun', '1932'], ['0870a', 'preposition', '870'], ['0001', 'noun', '1'],
  ] as const)('%s (%s) has the entry "%s"', (strong, pos, entry) => expect(strongEntryOf(word(strong, pos))).toBe(entry));

  it('are not found as the word of the same number', () => {
    const [father, article] = [word('0001', 'noun'), word('0001b', 'article')];
    expect([father, article].map((t) => matchToken(t, { text: 'H1' }))).toEqual([true, false]);
    expect([father, article].map((t) => matchToken(t, { text: 'H1b' }))).toEqual([false, true]);
    expect([word('1254a', 'verb'), word('1254b', 'verb')].map((t) => matchToken(t, { text: 'H1254a' }))).toEqual([true, false]);
  });

  it('open no entry, and a word with a letter opens its own', () => {
    const found = (text: string) => searchStrongs(entries, text).map(({ strong }) => strong);
    expect([found('H1254a'), found('H1b'), found('H1931b')]).toEqual([['1254'], [], ['1932']]);
    expect(['H1254a', 'H1b', 'H1254'].map(askedLetteredStrong)).toEqual(['1254', '', undefined]);
  });

  it('have no number in the word details', () => {
    const strongOf = (t: Token) => describeFunction({
      tokens: [t], relations: [], syntax: { nodes: [{ id: 'n', kind: 'word', tokenIds: ['t'] }], relations: [] },
    } as unknown as KrDocument, 'n')?.strong;
    expect([strongOf(word('0001', 'noun')), strongOf(word('0001b', 'article'))]).toEqual(['0001', undefined]);
  });
});

describe('the Aramaic lists', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('has each number in the dictionary, and meanings for Aramaic entries only', () => {
    expect(numbers).toHaveLength(683);
    expect(numbers.filter((n) => !raw[n])).toEqual([]);
    expect(Object.keys(glosses).filter((n) => !isAramaicStrong(n))).toEqual([]);
  });

  it('leaves no Aramaic entry without a meaning', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(file)));
    const loaded = await loadStrongs('hbo');
    expect(loaded.filter(({ strong, gloss }) => isAramaicStrong(strong) && !gloss)).toEqual([]);
  });
});
