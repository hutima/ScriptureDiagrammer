import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { lowfatToDocuments, sblgntDialect } from '@/io/lowfat';
import { layoutForMode } from '@/domain/layout';
import { structureFaults } from '@/domain/contested/structure';
import { contestedRegistry } from '@/data/contestedSyntax';
import { contestedRegistrySblgnt } from '@/data/contestedSyntaxSblgnt';
import {
  allContestedIssues,
  allAlternateReadings,
  getIssuesForPassage,
  applyAlternateReadingPreview,
} from '@/domain/contested';

/**
 * The SBLGNT-anchored contested-syntax registry (src/data/contestedSyntaxSblgnt.ts)
 * mirrors curated Nestle1904 debates onto SBLGNT's own ids (see
 * scripts/generate-contested-sblgnt.mts). Full id/overlay validation against
 * every network passage is `npm run contested:check`; this offline test covers
 * structural integrity and the Titus 2:13 alternates, from a fixture.
 */

describe('SBLGNT contested registry — structural integrity', () => {
  it('every reading references a real SBLGNT issue and the same passage', () => {
    const issueById = new Map(contestedRegistrySblgnt.issues.map((i) => [i.id, i] as const));
    for (const r of contestedRegistrySblgnt.readings) {
      const issue = issueById.get(r.issueId);
      expect(issue, `reading ${r.id} → issue ${r.issueId}`).toBeTruthy();
      expect(r.passageId).toBe(issue!.passageId);
    }
  });

  it('every SBLGNT issue is stamped with the SBLGNT sourceId and an sblgnt_ passage id', () => {
    for (const issue of contestedRegistrySblgnt.issues) {
      expect(issue.sourceId).toBe('macula-greek-sblgnt-lowfat');
      expect(issue.passageId.startsWith('sblgnt_')).toBe(true);
      for (const mid of issue.mergePassageIds ?? []) expect(mid.startsWith('sblgnt_')).toBe(true);
    }
    for (const reading of contestedRegistrySblgnt.readings) {
      expect(reading.sourceId).toBe('macula-greek-sblgnt-lowfat');
    }
  });

  it('never reuses a Nestle1904-registry id (every SBLGNT id is edition-suffixed)', () => {
    const nestleIds = new Set([
      ...contestedRegistry.issues.map((i) => i.id),
      ...contestedRegistry.readings.map((r) => r.id),
    ]);
    for (const issue of contestedRegistrySblgnt.issues) expect(nestleIds.has(issue.id)).toBe(false);
    for (const reading of contestedRegistrySblgnt.readings) expect(nestleIds.has(reading.id)).toBe(false);
  });

  it('mirrors a debate for every Nestle1904 issue except the documented edition-difference ones', () => {
    const EXCLUDED = new Set([
      // SBLGNT's own base tree resolves these differently, so the Nestle1904
      // debate framing would be false here (see contestedSyntaxSblgnt.ts
      // header). Titus 2:13 and Col 1:15 — once excluded for converter
      // gaps — are mirrored since the Stage 5–6 head-inference fixes.
      'iss_matt_4_3_command',
      'iss_2cor_5_4_leedy',
      'iss_phil_1_1_syn', // its SBLGNT alternate changed nothing and was removed
      'iss_john_1_14_predicate', // sample doc, not a GNT loader passage
      'iss_1john_1_1_relative_chain', // sample doc
      'iss_gen_1_1_construct', // Hebrew — WLC unchanged by the Greek rebase
    ]);
    const sblgntIssueIds = new Set(contestedRegistrySblgnt.issues.map((i) => i.id));
    for (const issue of contestedRegistry.issues) {
      if (EXCLUDED.has(issue.id)) continue;
      expect(sblgntIssueIds.has(`${issue.id}_sblgnt`), `missing SBLGNT mirror of ${issue.id}`).toBe(true);
    }
  });

  it('registers into the combined accessors alongside the Nestle1904 registry', () => {
    const all = allContestedIssues();
    expect(all.some((i) => i.id === 'iss_phil_1_1_syn')).toBe(true);
    expect(all.some((i) => i.id === 'iss_titus_2_13_granville_sblgnt')).toBe(true);
    const allReadings = allAlternateReadings();
    expect(allReadings.some((r) => r.id === 'alt_titus_2_13_two_referents_sblgnt')).toBe(true);
  });
});

/** A passage from its fixture, at the sentence number it has in the whole book. */
function titus(edition: 'nestle' | 'sblgnt') {
  const xml = readFileSync(resolve(process.cwd(), `tests/fixtures-${edition}-titus-2-11-14.xml`), 'utf8');
  return lowfatToDocuments(xml.replace('<book>', `<book>${'<sentence></sentence>'.repeat(17)}`), {
    book: 'Titus',
    ...(edition === 'sblgnt' ? { dialect: sblgntDialect, docIdPrefix: 'sblgnt' } : {}),
  })[0]!;
}

describe.each(['nestle', 'sblgnt'] as const)('Titus 2:13, two referents (%s)', (edition) => {
  const base = titus(edition);
  const issue = getIssuesForPassage(base).find((i) => i.id.startsWith('iss_titus_2_13'))!;
  const reading = allAlternateReadings().find((r) => r.id === issue.alternateReadingIds[0])!;
  const preview = applyAlternateReadingPreview(base, reading);
  const node = (surface: RegExp, nth = 0) => {
    const token = preview.tokens.filter((t) => surface.test(t.surface))[nth]!;
    return preview.syntax.nodes.find((n) => n.tokenIds.includes(token.id))!.id;
  };
  const head = (id: string) => preview.syntax.relations.find((r) => r.dependentId === id)?.headId;
  const under = (id: string | undefined, top: string): boolean =>
    id !== undefined && (id === top || under(head(id), top));

  it('keeps God apart from the Savior Jesus Christ, who gave himself', () => {
    const god = node(/^θεοῦ$/i, 1);
    const savior = node(/^σωτῆρος$/i);
    expect(head(god)).toBe(node(/^δόξης$/));
    expect(head(savior)).toBe(god); // joined by καί
    expect(preview.syntax.relations.filter((r) => r.headId === god).map((r) => r.type)).not.toContain('apposition');
    for (const word of [/^Χριστοῦ$/, /^Ἰησοῦ$/, /^ἔδωκεν$/, /^λυτρώσηται$/, /^καθαρίσῃ$/]) {
      expect(under(node(word), savior), String(word)).toBe(true);
    }
  });

  it('is a sound tree and lays out with every word', () => {
    expect(structureFaults(preview)).toEqual([]);
    for (const mode of ['kellogg-reed', 'phrase-block', 'dependency', 'morphology'] as const) {
      if (mode === 'phrase-block') {
        // This view leaves ἵνα out of the base reading too.
        expect(() => layoutForMode(mode, preview, preview.layoutHints)).not.toThrow();
        continue;
      }
      const drawn = JSON.stringify(layoutForMode(mode, preview, preview.layoutHints));
      for (const t of preview.tokens) expect(drawn, `${mode} ${t.surface}`).toContain(t.surface);
    }
  });
});

describe('an alternate that could change nothing is not offered', () => {
  const plain = { ...titus('sblgnt'), id: 'sblgnt_romans_228' };

  it('hides the Romans 9:5 doxology issue on the plain sentence, not on the merged guide text', () => {
    expect(getIssuesForPassage(plain)).toEqual([]);
    const relation = { ...plain.syntax.relations[0]!, id: 'disc_r1' };
    const merged = { ...plain, syntax: { ...plain.syntax, relations: [relation] } };
    expect(getIssuesForPassage(merged).map((i) => i.id)).toEqual(['iss_rom_9_5_doxology_sblgnt']);
  });
});
