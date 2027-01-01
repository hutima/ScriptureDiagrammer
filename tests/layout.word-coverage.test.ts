import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { layoutForMode, type TextElement } from '@/domain/layout';
import { buildOutline, glossDoc, type OutlineNode } from '@/domain/model';
import type { KrDocument, SyntacticRole, SyntaxNode } from '@/domain/schema';
import { greekDialect, lowfatToDocuments, sblgntDialect } from '@/io/lowfat';
import { loadCorpus } from './kr-corpus';
import { coverageProblems, repeatedNodes, STRUCTURAL_MODES, undrawnNodes } from './helpers/undrawnWords';

const corpus = loadCorpus();

/**
 * EVERY WORD IS DRAWN. The parse trees are complete, but the Kellogg-Reed layout
 * used to leave words — whole clauses, at worst — out of the picture without a
 * sign. These tests hold the two structural views to drawing every word of every
 * sentence once. The whole of John is in layout.word-coverage-john.test.ts;
 * `npm run undrawn` runs the same check over any downloaded book.
 */

const MODES = STRUCTURAL_MODES;

const sblgnt = (file: string) =>
  lowfatToDocuments(readFileSync(file, 'utf8'), { dialect: sblgntDialect, docIdPrefix: 'sblgnt' });

// Both views are checked on one conversion: happy-dom never frees a parsed file.
describe('every word is drawn once', () => {
  const fixtures = readdirSync('tests').filter((f) => /^fixtures-(lowfat|nestle|sblgnt).*\.xml$/.test(f));
  it.each(fixtures)('%s', (file) => {
    const docs = file.includes('sblgnt')
      ? sblgnt(`tests/${file}`)
      : lowfatToDocuments(readFileSync(`tests/${file}`, 'utf8'), { dialect: greekDialect });
    expect(docs.length).toBeGreaterThan(0);
    for (const mode of MODES) expect(coverageProblems(docs, mode), mode).toEqual([]);
  });

  it('the Hebrew passages and bundled samples', () => {
    const docs = corpus.filter((c) => /^(wlc|sample)/.test(c.name)).map((c) => c.doc);
    expect(docs.length).toBeGreaterThan(5);
    for (const mode of MODES) expect(coverageProblems(docs, mode), mode).toEqual([]);
  });
});

describe('the sentences that were losing words', () => {
  const docs = sblgnt('tests/fixtures-sblgnt-lowfat-word-loss.xml');
  const drawnWords = (doc: KrDocument, mode: (typeof MODES)[number] = 'kellogg-reed') =>
    layoutForMode(mode, doc, doc.layoutHints)
      .elements.filter((e): e is TextElement => e.kind === 'text' && !!e.nodeId)
      .map((e) => e.text);
  const [matthew, luke, acts, ephesians, thessalonians] = docs as [
    KrDocument, KrDocument, KrDocument, KrDocument, KrDocument,
  ];

  it('Acts 1:4–5: the infinitives under παρήγγειλεν', () => {
    expect(drawnWords(acts)).toEqual(expect.arrayContaining(['χωρίζεσθαι', 'Ἱεροσολύμων', 'περιμένειν', 'ἠκούσατέ']));
  });
  it('Luke 1:67–75: ποιῆσαι ἔλεος … καὶ μνησθῆναι διαθήκης', () => {
    expect(drawnWords(luke)).toEqual(expect.arrayContaining(['ποιῆσαι', 'μνησθῆναι', 'ὤμοσεν', 'λατρεύειν']));
  });
  it('Ephesians 2:4–7: an appositive of the phrase, τῆς χάριτος αὐτοῦ', () => {
    expect(drawnWords(ephesians)).toContain('χάριτος');
  });
  it('Matthew 5:44–45: τοῦ πατρὸς ὑμῶν τοῦ ἐν οὐρανοῖς', () => {
    expect(drawnWords(matthew)).toContain('πατρὸς');
  });
  it('2 Thessalonians 2:1–2: a clause standing as the predicate keeps its conjunct', () => {
    expect(drawnWords(thessalonians)).toEqual(expect.arrayContaining(['θροεῖσθαι', 'μηδὲ']));
  });
  it('Colossians 2:8–12: ἐν τῇ περιτομῇ τοῦ Χριστοῦ, in both editions', () => {
    const both = [
      ...sblgnt('tests/fixtures-sblgnt-lowfat-col-2-8-12.xml'),
      ...lowfatToDocuments(readFileSync('tests/fixtures-lowfat-col-2-8-12.xml', 'utf8'), { dialect: greekDialect }),
    ];
    for (const doc of both) expect(drawnWords(doc).filter((w) => w === 'περιτομῇ')).toHaveLength(2);
  });

  it('Titus 2:11–14: ἵνα in the Phrase/Block layout and its on-screen outline', () => {
    const doc = sblgnt('tests/fixtures-sblgnt-titus-2-11-14.xml').find((d) =>
      d.tokens.some((t) => t.surface === 'ἵνα'),
    )!;
    expect(drawnWords(doc, 'phrase-block')).toContain('ἵνα');
    const all = (n: OutlineNode): OutlineNode[] => [n, ...n.children.flatMap(all)];
    const connector = all(buildOutline(doc)!).find((n) => n.connector?.text === 'ἵνα')?.connector;
    // Selectable as the word it is.
    expect(doc.syntax.nodes.some((n) => n.id === connector?.nodeId)).toBe(true);
  });

  it('the English-gloss view draws every word too', () => {
    for (const doc of docs.map(glossDoc)) {
      for (const mode of MODES) {
        const layout = layoutForMode(mode, doc, doc.layoutHints);
        // "you may be" under an imputed "(you)" is meant to print as "may be".
        const gone = undrawnNodes(doc, layout).filter((u) => !layout.elements.some((e) => e.nodeId === u.nodeId));
        expect(gone).toEqual([]);
      }
    }
  });
});

describe('shapes that had nowhere to be drawn', () => {
  type Spec = [id: string, pos: 'clause' | KrDocument['tokens'][number]['pos']];
  /** A document from `[id, pos]` nodes (the id is the word) and `head type dependent` lines. */
  function build(nodes: Spec[], relations: string[], labels: Record<string, string> = {}): KrDocument {
    const base = corpus[0]!.doc;
    const words = nodes.filter(([, pos]) => pos !== 'clause');
    return {
      ...base,
      id: 'doc_shape',
      title: 'shape',
      layoutHints: {},
      sourceTree: undefined,
      tokens: words.map(([id, pos], index) => ({ id: `t_${id}`, index, surface: id, language: 'grc', pos })),
      syntax: {
        rootId: 'root',
        nodes: nodes.map(([id, pos]) => ({
          id,
          kind: pos === 'clause' ? 'clause' : 'word',
          tokenIds: pos === 'clause' ? [] : [`t_${id}`],
        })) as SyntaxNode[],
        relations: relations.map((line, i) => {
          const [headId, type, dependentId] = line.split(' ') as [string, SyntacticRole, string];
          const label = labels[dependentId];
          return { id: `r${i}`, headId, type, dependentId, ...(label ? { label, labelNodeId: label } : {}) };
        }),
      },
    } as KrDocument;
  }
  const clean = (doc: KrDocument) => {
    for (const mode of MODES) expect(coverageProblems([doc], mode)).toEqual([]);
  };

  it('a preposition modified by an article, an adverb, a phrase and an appositive', () => {
    clean(
      build(
        [['root', 'clause'], ['verb', 'verb'], ['tous', 'article'], ['eti', 'adverb'], ['ek', 'preposition'], ['koilias', 'noun'], ['heos', 'preposition'], ['arti', 'adverb'], ['patros', 'noun']],
        ['root predicate verb', 'verb adverbial ek', 'ek prepositionObject koilias', 'ek determiner tous', 'ek adverbial eti', 'ek prepositionalPhrase heos', 'heos prepositionObject arti', 'ek apposition patros'],
      ),
    );
  });

  it('coordinated phrases whose conjunction is on the conjunct, and a nested third', () => {
    clean(
      build(
        [['root', 'clause'], ['verb', 'verb'], ['en', 'preposition'], ['a', 'noun'], ['kai', 'conjunction'], ['epi', 'preposition'], ['b', 'noun'], ['e', 'conjunction'], ['dia', 'preposition'], ['c', 'noun']],
        ['root predicate verb', 'verb adverbial en', 'en prepositionObject a', 'en conjunct epi', 'epi coordinator kai', 'epi prepositionObject b', 'epi conjunct dia', 'dia coordinator e', 'dia prepositionObject c'],
      ),
    );
  });

  it('a conjunction on a word that is not coordinated', () => {
    clean(
      build(
        [['root', 'clause'], ['kai', 'conjunction'], ['verb', 'verb'], ['hos', 'conjunction'], ['probata', 'noun']],
        ['root predicate verb', 'verb coordinator kai', 'verb adverbial probata', 'probata coordinator hos'],
      ),
    );
  });

  it('introducing words on a subject, a prepositional object and an infinitive', () => {
    clean(
      build(
        [['root', 'clause'], ['ho', 'article'], ['s', 'clause'], ['legon', 'participle'], ['verb', 'verb'], ['ek', 'preposition'], ['tou', 'article'], ['o', 'clause'], ['zontos', 'participle'], ['hoste', 'conjunction'], ['i', 'clause'], ['einai', 'infinitive']],
        ['root subject s', 's predicate legon', 'root predicate verb', 'verb adverbial ek', 'ek prepositionObject o', 'o predicate zontos', 'verb adverbial i', 'i predicate einai'],
        { s: 'ho', o: 'tou', i: 'hoste' },
      ),
    );
  });

  it('introducing words on a single-word modifier and object', () => {
    clean(
      build(
        [['root', 'clause'], ['verb', 'verb'], ['ei', 'conjunction'], ['me', 'adverb'], ['hoti', 'conjunction'], ['touto', 'pronoun']],
        ['root predicate verb', 'verb adverbial me', 'verb directObject touto'],
        { me: 'ei', touto: 'hoti' },
      ),
    );
  });

  it('three verbs chained as conjuncts of conjuncts', () => {
    clean(
      build(
        [['root', 'clause'], ['a', 'verb'], ['kai', 'conjunction'], ['b', 'verb'], ['te', 'conjunction'], ['c', 'verb']],
        ['root predicate a', 'a conjunct b', 'b coordinator kai', 'b conjunct c', 'c coordinator te'],
      ),
    );
  });

  it('a word coordinated only with a clause', () => {
    clean(
      build(
        [['root', 'clause'], ['verb', 'verb'], ['a', 'noun'], ['kai', 'conjunction'], ['k', 'clause'], ['b', 'verb']],
        ['root predicate verb', 'verb directObject a', 'a coordinator kai', 'a conjunct k', 'k predicate b'],
      ),
    );
  });
});

describe('the measure itself', () => {
  it('matches words by node, so a second καί cannot stand in for a lost one', () => {
    const doc = sblgnt('tests/fixtures-sblgnt-lowfat-word-loss.xml')[2]!;
    const layout = layoutForMode('kellogg-reed', doc, {});
    const lost = doc.syntax.nodes.find((n) => n.tokenIds.length)!;
    const without = { ...layout, elements: layout.elements.filter((e) => e.nodeId !== lost.id) };
    expect(undrawnNodes(doc, without).map((u) => u.nodeId)).toEqual([lost.id]);
    const twice = { ...layout, elements: [...layout.elements, ...layout.elements.filter((e) => e.nodeId === lost.id)] };
    expect(repeatedNodes(doc, twice)).toEqual([lost.id]);
  });
});
