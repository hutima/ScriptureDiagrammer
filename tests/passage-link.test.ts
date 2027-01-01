// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import type { KrDocument } from '@/domain/schema';
import { lowfatToDocuments, sblgntDialect } from '@/io/lowfat';
import { maculaHebrewToDocuments } from '@/io/macula-hebrew';
import { expandSweteChapter } from '@/io/sweteExpand';
import { parsePassageLink, sentencesForLink } from '@/io/passageLink';

describe('parsePassageLink', () => {
  it('reads the three sources, with and without a word', () => {
    expect(parsePassageLink('#open=gnt:12:1:8')).toEqual({ source: 'gnt', book: 12, chapter: 1, verse: '8' });
    expect(parsePassageLink('#open=ot:1:1:3:2')).toEqual({ source: 'ot', book: 1, chapter: 1, verse: '3', word: 2 });
    expect(parsePassageLink('#open=lxx:19:3:1a')).toEqual({ source: 'lxx', book: 19, chapter: 3, verse: '1a' });
    expect(parsePassageLink('#open=gnt%3A12%3A1%3A8')).toMatchObject({ book: 12 });
  });

  it('leaves other hashes alone', () => {
    for (const hash of ['', '#', '#top', '#reopen=gnt:1:1:1']) expect(parsePassageLink(hash)).toBeNull();
  });

  it('rejects anything malformed', () => {
    for (const text of ['', 'gnt', 'gnt:12:1', 'nt:12:1:8', 'gnt:0:1:8', 'gnt:12:0:8', 'gnt:12:1:0', 'gnt:12:1:8a',
      'ot:1:1:1b', 'gnt:12:1:8:0', 'gnt:12:1:8:x', 'gnt:12:1:8:1:1', 'gnt:12:1:8 ', 'gnt:-1:1:1', 'gnt:12:1:%E0%A4']) {
      expect(parsePassageLink(`#open=${text}`), text).toBe('invalid');
    }
  });
});

describe('sentencesForLink', () => {
  const john = lowfatToDocuments(readFileSync('public/sblgnt/04-john.xml', 'utf8'), {
    book: 'John', dialect: sblgntDialect, docIdPrefix: 'sblgnt', sourceId: 'macula-greek-sblgnt-lowfat',
  });
  const wordsIn = (doc: KrDocument, verse: string) => doc.tokens
    .map((t) => t.morphology!.extra!.ref!).filter((r) => r.startsWith(`JHN ${verse}!`)).map((r) => Number(r.split('!')[1]));

  it('finds the Greek NT sentence that holds the word, else every sentence of the verse', () => {
    const all = sentencesForLink(john, 'gnt', '1:21');
    expect(all.length).toBeGreaterThan(2);
    for (const at of all) {
      for (const word of wordsIn(john[at]!, '1:21')) expect(sentencesForLink(john, 'gnt', '1:21', word)).toEqual([at]);
    }
    expect(sentencesForLink(john, 'gnt', '1:21', 999)).toEqual(all);
    expect(sentencesForLink(john, 'gnt', '1:99')).toEqual([]);
    // "1:2" must not match 1:21, nor 11:2.
    for (const at of sentencesForLink(john, 'gnt', '1:2')) expect(wordsIn(john[at]!, '1:2').length).toBeGreaterThan(0);
  });

  it('finds a Hebrew verse, and keeps it for an unknown word', () => {
    const docs = maculaHebrewToDocuments(readFileSync('tests/fixtures-macula-hebrew-gen-1-1-3.xml', 'utf8'), { book: 'Genesis' });
    const at = docs.findIndex((d) => d.title === 'Genesis 1:3');
    expect(at).toBeGreaterThanOrEqual(0);
    expect(sentencesForLink(docs, 'ot', '1:3')).toEqual([at]);
    expect(sentencesForLink(docs, 'ot', '1:3', 2)).toEqual([at]);
    expect(sentencesForLink(docs, 'ot', '1:3', 99)).toEqual([at]);
  });

  /** Invented words: verse 1a has two words in the first sentence and two in the second. */
  const swete = (chapter: string) => lowfatToDocuments(expandSweteChapter({
    version: 1, work: '053', name: 'Ezekiel',
    lemmas: ['θεός', 'λέγω'], morphs: ['noun', 'verb'], words: ['θεός 0 0 god', 'λέγει 1 1 says'],
    labels: ['||cl', 'np|||', '|||', 'vp|||', 'cl|||'],
    sentences: [1, 2].map((n) => [n, [0, '1.'], '(4(1:1 2)(3:2 2))', `${chapter}1a`] as [number, (number | string)[], string, string]),
  }, chapter.replace(':', '')).xml, { book: 'Ezekiel' });

  it('counts a Septuagint word through the sentences of its verse', () => {
    for (const chapter of ['45:', '']) { // '' is a book without chapters
      const docs = swete(chapter);
      const ref = `${chapter}1a`;
      expect(sentencesForLink(docs, 'lxx', ref)).toEqual([0, 1]);
      expect(sentencesForLink(docs, 'lxx', ref, 2)).toEqual([0]);
      expect(sentencesForLink(docs, 'lxx', ref, 3)).toEqual([1]);
      expect(sentencesForLink(docs, 'lxx', ref, 4)).toEqual([1]);
      expect(sentencesForLink(docs, 'lxx', ref, 5)).toEqual([0, 1]);
      expect(sentencesForLink(docs, 'lxx', `${chapter}1`)).toEqual([]);
    }
  });
});
