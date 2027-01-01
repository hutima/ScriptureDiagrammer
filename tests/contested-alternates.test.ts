import { describe, expect, it } from 'vitest';
import { applyAlternateReadingPreview, getReadingById, structureFaults } from '@/domain/contested';
import { contestedRegistrySblgnt } from '@/data/contestedSyntaxSblgnt';
import type { KrDocument } from '@/domain/schema';
import { sampleDocuments } from '@/fixtures';
import { layoutDocument } from '@/domain/layout';

describe('1 John 1:1, the chain of relative clauses', () => {
  it('draws the three clauses as equal members of one series', () => {
    const base = sampleDocuments.find((d) => d.id === 'doc_sample_1john_1_1') as KrDocument;
    const doc = applyAlternateReadingPreview(base, getReadingById('alt_1john_1_1_chain')!);
    expect(structureFaults(doc)).toEqual([]);
    const members = doc.syntax.relations.filter((r) => r.headId === 'n_rc_chain');
    expect(members.map((r) => [r.dependentId, r.type])).toEqual([
      ['n_rc1', 'conjunct'],
      ['n_rc2', 'conjunct'],
      ['n_rc3', 'conjunct'],
    ]);
    const labels = layoutDocument(doc).elements.filter((e) => e.kind === 'text' && e.text === 'rel.');
    expect(labels).toHaveLength(1); // on the series, not on each member
  });
});

describe('a clause under the second of two paired infinitives', () => {
  it('keeps its joining word (ἵνα, 2 Corinthians 5:4)', () => {
    const word = (id: string, surface: string, index: number, mood?: string) => ({
      token: { id, index, surface, language: 'grc', pos: 'verb', ...(mood ? { morphology: { mood } } : {}) },
      node: { id: `n_${id}`, kind: 'word', tokenIds: [id] },
    });
    const words = [
      word('want', 'θέλομεν', 0, 'indicative'),
      word('un', 'ἐκδύσασθαι', 1, 'infinitive'),
      word('on', 'ἐπενδύσασθαι', 2, 'infinitive'),
      word('swallow', 'καταποθῇ', 3, 'subjunctive'),
    ];
    const rel = (id: string, type: string, headId: string, dependentId: string, label?: string) => ({
      id, type, headId, dependentId, ...(label ? { label } : {}),
    });
    const base = sampleDocuments[0] as KrDocument;
    const doc = {
      ...base,
      tokens: words.map((w) => w.token),
      syntax: {
        rootId: 'main',
        nodes: [
          { id: 'main', kind: 'clause', clauseType: 'independent', tokenIds: [] },
          { id: 'purpose', kind: 'clause', clauseType: 'adverbial', tokenIds: [] },
          ...words.map((w) => w.node),
        ],
        relations: [
          rel('a', 'predicate', 'main', 'n_want'),
          rel('b', 'directObject', 'n_want', 'n_un'),
          rel('c', 'conjunct', 'n_un', 'n_on'),
          rel('d', 'adverbial', 'n_on', 'purpose', 'ἵνα'),
          rel('e', 'predicate', 'purpose', 'n_swallow'),
        ],
      },
    } as unknown as KrDocument;
    const drawn = layoutDocument(doc).elements.flatMap((e) => (e.kind === 'text' ? [e.text] : []));
    expect(drawn).toContain('ἵνα');
  });
});

describe('SBLGNT textual variants', () => {
  it.each([
    ['alt_mark_1_41_compassion_sblgnt', 'σπλαγχνισθεὶς'],
    ['alt_rom_5_1_subjunctive_sblgnt', 'ἔχωμεν'],
    ['alt_jude_5_lord_sblgnt', 'κύριος'],
  ])('%s offers the reading that SBLGNT does not print', (id, surface) => {
    const reading = contestedRegistrySblgnt.readings.find((r) => r.id === id)!;
    expect(reading.textualVariant?.variantTokens?.map((t) => t.surface)).toEqual([surface]);
    expect(reading.textualVariant?.greekText).toContain(surface);
    const issue = contestedRegistrySblgnt.issues.find((i) => i.id === reading.issueId)!;
    expect(issue.defaultReading.label).not.toContain(surface);
  });
});
