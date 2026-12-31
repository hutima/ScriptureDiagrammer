import { describe, expect, it } from 'vitest';
import { expandSweteChapter, sweteRefOfTitle, sweteTitle, type SweteTrees } from '@/io/sweteExpand';
import { lowfatToDocuments } from '@/io/lowfat';

/** Invented words; no corpus text. */
const book: SweteTrees = {
  version: 1,
  work: '999',
  name: 'Fixture',
  lemmas: [['θεός', '2316'], 'λέγω', 'καί'],
  morphs: ['noun|common|nominative|masculine|singular', 'verb|||||third|present', 'conj'],
  words: ['θεός 0 0 god', 'λέγει 1 1? he says', 'καὶ 2 2'],
  labels: ['||cl', 'cl|ClCl', '|||1', '||s', '||v'],
  sentences: [
    [1, ['2', '0', '1·'], '(0(1:2 3(2 4)4))', '1:1'],
    [2, ['0', '1'], '(0(1:1 3 4))', [[0, 'iva:1'], [1, 'iva:1a']]],
  ],
};

describe('Swete book expansion', () => {
  it('gives the chapter as Lowfat with ids, gloss, Strong’s and verse refs', () => {
    const { xml, sentences } = expandSweteChapter(book, '1');
    expect(sentences).toEqual([{ refs: ['1:1'], text: 'καὶ θεός λέγει·' }]);
    const [doc] = lowfatToDocuments(xml, { book: 'Fixture', docIdPrefix: 'swete_999_1' });
    expect(doc!.tokens.map((t) => [t.id, t.surface, t.gloss])).toEqual([
      ['t_999000010001', 'καὶ', undefined],
      ['t_999000010002', 'θεός', 'god'],
      ['t_999000010003', 'λέγει', 'he says'],
    ]);
    expect(doc!.tokens[1]!.morphology?.extra).toEqual({ ref: '999.1:1!2', strong: '2316' });
    expect(doc!.tokens[2]!.morphology?.extra?.provisional).toBe('true');
  });

  it('selects lettered chapters and keeps each word’s own verse', () => {
    const { xml, sentences } = expandSweteChapter(book, 'iva');
    expect(sentences[0]!.refs).toEqual(['iva:1', 'iva:1a']);
    expect(xml).toContain('osisId="999.iva:1a!2"');
  });

  it('titles numbered, lettered and chapterless references', () => {
    expect(sweteTitle('Odes', ['iva:1', 'iva:1a'])).toBe('Odes iva:1–1a');
    expect(sweteTitle('Genesis', ['1:31', '2:1'])).toBe('Genesis 1:31–2:1');
    expect(sweteTitle('Epistle of Jeremiah', ['5'])).toBe('Epistle of Jeremiah 5');
  });
});

describe('Swete references', () => {
  it('reads lettered, ranged and chapterless labels back from a title', () => {
    expect(sweteRefOfTitle('Esther prologue:1–2')).toBe('prologue:1–2');
    expect(sweteRefOfTitle('Odes iva:1')).toBe('iva:1');
    expect(sweteRefOfTitle('1 Maccabees 1:1')).toBe('1:1');
    expect(sweteRefOfTitle('Letter of Jeremiah 5')).toBe('5');
  });
});
