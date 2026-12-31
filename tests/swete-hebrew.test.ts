import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import type { KrDocument } from '@/domain/schema';
import { loadSweteHebrew } from '@/io/sweteHebrew';

const map = {
  version: 1,
  works: { '001': { code: 'GEN', map: { '31': '1=1.1' }, none: { '1': '2' } } },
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
