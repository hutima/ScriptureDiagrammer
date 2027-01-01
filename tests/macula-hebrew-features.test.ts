import { describe, expect, it } from 'vitest';
import { maculaHebrewToDocuments } from '@/io/macula-hebrew';
import { combinePassage } from '@/io/passage';

const xml = `<chapter id="DAN 2">${[1, 2]
  .map((i) => `<sentence><wg class="cl"><w role="v" class="verb" xml:id="o${i}" gender="unknown: x" number="unknown: x" person="unknown: x">א</w></wg></sentence>`)
  .join('')}</chapter>`;

describe('unreadable Aramaic features', () => {
  it('are left off so sentences can be combined', () => {
    const docs = maculaHebrewToDocuments(xml);
    expect(docs[0]!.tokens[0]!.morphology).toBeUndefined();
    expect(() => combinePassage(docs)).not.toThrow();
  });
});
