import { describe, expect, it } from 'vitest';
import { applyStoredDiscoursePatch, saveDiscoursePatch } from '@/persistence/discourse';
import { buildDiscourseDocumentFromRange, diffDiscourseDocuments } from '@/domain/discourse';
import type { KrDocument } from '@/domain/schema';
import { compareRefs, formatRange, normalizeTokenRef, parseRef, rangeOfTitle, refInRange, refLabel } from '@/domain/discourse';
import { sweteDiscourseRefs } from '@/io/swete';

const labels = (refs: string[]) => {
  const keys = sweteDiscourseRefs(refs);
  return refs.map((r) => keys.get(r)!);
};

describe('Septuagint lettered verses in Discourse refs', () => {
  it('keeps Esther additions after verse 17, in text order, with their labels', () => {
    const refs = ['4:16', '4:17', '4:1a', '4:10a', '4:1a1', '4:12a', '4:1b', '4:2b', '5:3'];
    const keys = labels(refs);
    expect(keys.map(refLabel)).toEqual(refs);
    expect([...keys].sort(compareRefs)).toEqual(keys);
    expect(new Set(keys).size).toBe(refs.length);
    expect(refInRange(keys[2]!, '4:1', '4:16')).toBe(false);
    expect(keys.filter((k) => refInRange(k, keys[2]!, keys[7]!))).toEqual(keys.slice(2, 8));
    expect(formatRange(keys[2]!, keys[7]!)).toBe('4:1a–2b');
    expect(formatRange('4:17', keys[2]!)).toBe('4:17–1a');
  });

  it('keys 3 Kingdoms 2:35a–o between 35 and 36', () => {
    const refs = ['2:35', '2:35a', '2:35h', '2:35I', '2:35k', '2:35i', '2:35o', '2:36'];
    const keys = labels(refs);
    expect(keys.map(refLabel)).toEqual(refs);
    expect([...keys].sort(compareRefs)).toEqual(keys);
  });

  it('survives token refs and titles, and leaves plain refs alone', () => {
    const key = labels(['3:13', '3:1a'])[1]!;
    expect(normalizeTokenRef(`019.${key.replace(':', '.')}!4`)).toBe(key);
    expect(rangeOfTitle(`Esther ${key}–14`)).toEqual({ start: key, end: '3:14' });
    expect(rangeOfTitle(`Esther 3:13–${key.slice(2)}`)).toEqual({ start: '3:13', end: key });
    expect(parseRef('3:13')).toEqual({ chapter: 3, verse: 13 });
    const ruth = ['1:1', '1:2', '2:1'];
    expect(labels(ruth)).toEqual(ruth);
    expect(formatRange('1:1', '1:5')).toBe('1:1–5');
  });

  it('reapplies a saved project over lettered units', () => {
    const refs = labels(['4:17', '4:1a', '4:2a']);
    const docs = refs.map((ref, i) => ({
      id: `d${i}`, title: `Esther ${ref}`, text: 'w', language: 'grc',
      tokens: [{ id: `t${i}`, index: 0, surface: 'w', morphology: { extra: { ref: `019.${ref.replace(':', '.')}!1` } } }],
    }) as unknown as KrDocument);
    const build = () => buildDiscourseDocumentFromRange(docs, {
      sourceId: 'swete-lxx-lowfat', book: 'Esther', startRef: refs[1]!, endRef: refs[2]!, now: '2026-01-01T00:00:00Z',
    });
    const base = build();
    expect(base.title).toBe('Esther 4:1a–2a');
    const edited = { ...base, units: base.units.map((u) => ({ ...u, label: 'A' })) };
    saveDiscoursePatch(base.id, diffDiscourseDocuments(base, edited, '2026-01-02T00:00:00Z'));
    expect(applyStoredDiscoursePatch(build()).units.map((u) => u.label)).toEqual(['A', 'A']);
    localStorage.clear();
  });
});
