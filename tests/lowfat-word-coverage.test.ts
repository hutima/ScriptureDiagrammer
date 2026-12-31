import { layoutForMode } from '@/domain/layout';
import { validateConvertedDocument } from './helpers/validateConvertedDocument';
import { expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { greekDialect, lowfatToDocuments, parseXml, sblgntDialect } from '@/io/lowfat';

const xml = `<book><sentence><wg class="cl" rule="V-ADV">
  <w class="verb" role="v">φεύγει</w>
  <wg class="pp" rule="PpaPp" role="adv">
    <wg class="pp" rule="PrepNp" head="true"><w class="prep">ἀπὸ</w><w class="noun" head="true">ἐχθρῶν</w></wg>
    <w class="conj">καὶ</w>
    <w class="prep">ἀπὸ</w>
  </wg>
</wg></sentence></book>`;

it('keeps the conjunction before a bare preposition in PpaPp', () => {
  const doc = lowfatToDocuments(xml)[0]!;
  expect(doc.tokens.map(t => t.surface)).toEqual(['φεύγει', 'ἀπὸ', 'ἐχθρῶν', 'καὶ', 'ἀπὸ']);
});

function withIds(input: string) {
  let n = 0;
  return input.replaceAll('<w ', () => `<w n="${++n}" `);
}

it('keeps both conjunctions and the intervening PP before a bare final member', () => {
  const longer = xml.replace('<w class="conj">', `<w class="conj">καὶ</w>
    <wg class="pp" rule="PrepNp"><w class="prep">εἰς</w><w class="noun" head="true">ὁλοκαυτώματα</w></wg>
    <w class="conj">`);
  const doc = lowfatToDocuments(withIds(longer))[0]!;
  expect(doc.text).toBe('φεύγει ἀπὸ ἐχθρῶν καὶ εἰς ὁλοκαυτώματα καὶ ἀπὸ');
});

const files = [
  ...readdirSync('tests').filter(f => /^fixtures-(lowfat|nestle1904|sblgnt)-.*\.xml$/.test(f)).map(f => 'tests/' + f),
  ...readdirSync('public/sblgnt').filter(f => f.endsWith('.xml')).map(f => 'public/sblgnt/' + f),
];

it.each(files)('%s preserves every Lowfat word once in surface order', file => {
  const input = readFileSync(file, 'utf8');
  const dialect = file.includes('sblgnt') ? sblgntDialect : greekDialect;
  const sentences = Array.from(parseXml(input).querySelectorAll('sentence'));
  const docs = lowfatToDocuments(input, { dialect });
  expect(sentences.length).toBeGreaterThan(0);
  expect(docs).toHaveLength(sentences.length);
  sentences.forEach((sentence, i) => {
    // Lowfat IDs encode reading order even when the tree groups nonadjacent words.
    const expected = Array.from(sentence.querySelectorAll('w'), w => ({
      id: 't_' + dialect.idOf(w), surface: dialect.surfaceOf(w),
    })).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    expect.soft(docs[i]!.tokens.map(({ id, surface }) => ({ id, surface })), file + ' sentence ' + i).toEqual(expected);
  });
}, 30000);

it('reports missing words even when no source tree is requested', () => {
  const duplicate = xml.replaceAll('<w class="prep"', '<w n="01" class="prep"');
  expect(() => lowfatToDocuments(duplicate)).toThrow(/sentence 1.*5 words.*4 tokens/);
});

it('detects a source word missing from both the tokens and the syntax graph', () => {
  const numbered = withIds(xml);
  const doc = lowfatToDocuments(numbered, { sourceId: 'fixture' })[0]!;
  doc.tokens = doc.tokens.filter(t => t.id !== 't_4');
  doc.syntax.nodes = doc.syntax.nodes.filter(node => !node.tokenIds.includes('t_4'));
  doc.syntax.relations = doc.syntax.relations.filter(r => r.dependentId !== 'w_4');
  expect(validateConvertedDocument(doc).errors).toContainEqual(expect.stringContaining('missing token t_4'));
});

it.each(['kellogg-reed', 'phrase-block', 'dependency', 'dependency-tree', 'constituency'] as const)(
  '%s draws the conjunction and both prepositions', mode => {
    const doc = lowfatToDocuments(xml)[0]!;
    const layout = layoutForMode(mode, doc, {}, {});
    const words = layout.elements.flatMap(e => e.kind === 'text' ? e.text.split(/\s+/) : []);
    expect(words).toContain('καὶ');
    expect(words.filter(w => w === 'ἀπὸ')).toHaveLength(2);
  },
);
