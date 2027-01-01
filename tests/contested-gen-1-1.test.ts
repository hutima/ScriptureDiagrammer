import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyAlternateReadingPreview, getAlternateReadings, getIssueById, structureFaults } from '@/domain/contested';
import { layoutForMode } from '@/domain/layout';
import { maculaHebrewToDocuments } from '@/io/macula-hebrew';
import { combinePassage } from '@/io/passage';

const issue = getIssueById('iss_gen_1_1_construct')!;
const verses = maculaHebrewToDocuments(
  readFileSync('tests/fixtures-macula-hebrew-gen-1-1-3.xml', 'utf8'),
  { book: 'Genesis', sourceId: 'macula-hebrew-wlc-lowfat' },
);
const base = combinePassage(issue.mergePassageIds!.map((id) => verses.find((d) => d.id === id)!));
const head = (doc: typeof base, id: string) =>
  doc.syntax.relations.filter((r) => r.dependentId === id).map((r) => r.headId);

describe('Genesis 1:1 — construct readings', () => {
  it('names ids that exist in the merged verses', () => {
    const ids = new Set([...base.tokens, ...base.syntax.nodes, ...base.syntax.relations].map((e) => e.id));
    for (const id of [...issue.affectedTokenIds, ...issue.affectedNodeIds!, ...issue.affectedRelationIds!]) {
      expect(ids.has(id), id).toBe(true);
    }
  });

  it.each([
    ['alt_gen_1_1_construct_v3', 's2_cl_h2_1'], // “God said”
    ['alt_gen_1_1_construct_v2', 's1_cl_h1_1'], // “the earth was”
  ])('%s: the noun governs the clause, and the phrase hangs on the main clause', (id, main) => {
    const reading = getAlternateReadings(issue.id).find((r) => r.id === id)!;
    const doc = applyAlternateReadingPreview(base, reading);
    expect(head(doc, 's0_cl_h0_0')).toEqual(['s0_w_o010010010012']);
    expect(head(doc, 's0_w_o010010010011')).toEqual([main]);
    // The verb stays the predicate of its own clause, not a second head's.
    expect(head(doc, 's0_w_o010010010021')).toEqual(['s0_cl_h0_0']);
    expect(structureFaults(doc)).toEqual([]);

    for (const mode of ['kellogg-reed', 'dependency'] as const) {
      // Glosses under the words repeat a node id, so count the Hebrew itself.
      const drawn = layoutForMode(mode, doc).elements.flatMap((e) => (e.kind === 'text' ? [e] : []));
      for (const node of doc.syntax.nodes.filter((n) => n.tokenIds.length)) {
        const surface = doc.tokens.find((t) => t.id === node.tokenIds[0])!.surface;
        expect(drawn.filter((e) => e.nodeId === node.id && e.text === surface), `${mode} ${node.id}`).toHaveLength(1);
      }
    }
  });

  it('the check catches a word given a second head inside its own clause', () => {
    const doc = structuredClone(base);
    doc.syntax.relations.push({
      id: 'x', type: 'genitive', headId: 's0_w_o010010010012', dependentId: 's0_w_o010010010021',
    });
    expect(structureFaults(doc)).toHaveLength(1);
    doc.syntax.relations.push({ id: 'y', type: 'genitive', headId: 's0_w_o010010010012', dependentId: 's0_cl_h0_0' });
    expect(structureFaults(doc).some((f) => f.includes('loop'))).toBe(true);
  });
});
