import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { lowfatToDocuments, sblgntDialect } from '@/io/lowfat';
import { coverageProblems, STRUCTURAL_MODES } from './helpers/undrawnWords';

/** The bundled book, every sentence of it (see layout.word-coverage.test.ts). */
it('every word of John is drawn once', () => {
  const docs = lowfatToDocuments(readFileSync('public/sblgnt/04-john.xml', 'utf8'), {
    book: 'John',
    dialect: sblgntDialect,
    docIdPrefix: 'sblgnt',
  });
  expect(docs.length).toBeGreaterThan(900);
  for (const mode of STRUCTURAL_MODES) expect(coverageProblems(docs, mode), mode).toEqual([]);
}, 60000);
