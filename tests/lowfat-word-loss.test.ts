import { describe, it, expect } from 'vitest';
import { lowfatToDocuments, sblgntDialect } from '@/io/lowfat';

/** One sentence must never cost a word, or stop its whole book from opening. */
const w = (n: number, cls: string, text: string, extra = '') =>
  `<w class="${cls}" n="${n}" lemma="${text}" ${extra}>${text}</w>`;
const prep = (n: number, noun: string) =>
  `<wg class="pp" rule="PrepNp" head="true">${w(n, 'prep', 'διὰ')}${w(n + 1, 'noun', noun, 'head="true"')}</wg>`;

describe('Lowfat conversion keeps every word', () => {
  it('keeps μόνον, tagged as an adjective, in "not only … but also" (Romans 13:5)', () => {
    const [doc] = lowfatToDocuments(
      `<book><sentence><wg class="cl" rule="V-ADV">${w(1, 'verb', 'ὑποτάσσεσθαι', 'role="v" head="true"')}` +
        `<wg class="pp" role="adv" rule="notPPbutPP">${w(2, 'adv', 'οὐ')}` +
        `<wg class="pp" rule="AdvPp">${w(3, 'adj', 'μόνον')}${prep(4, 'ὀργὴν')}</wg>` +
        `${w(6, 'conj', 'ἀλλὰ')}${prep(7, 'συνείδησιν')}</wg></wg></sentence></book>`,
      { book: 'Romans' },
    );
    expect(doc!.text).toBe('ὑποτάσσεσθαι οὐ μόνον διὰ ὀργὴν ἀλλὰ διὰ συνείδησιν');
    const only = doc!.syntax.nodes.find((n) => n.tokenIds.includes(doc!.tokens[2]!.id))!;
    expect(doc!.syntax.relations.find((r) => r.dependentId === only.id)?.type).toBe('coordinator');
  });

  it('opens a one-word sentence that has no word group (SBLGNT Acts 15:29)', () => {
    const docs = lowfatToDocuments(
      '<book><sentence><w class="verb" xml:id="n1" mood="imperative">ἔρρωσθε</w></sentence></book>',
      { book: 'Acts', dialect: sblgntDialect, docIdPrefix: 'sblgnt' },
    );
    expect(docs.map((d) => d.text)).toEqual(['ἔρρωσθε']);
  });
});
