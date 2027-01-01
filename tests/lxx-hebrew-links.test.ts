import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { correctTags, linkLexicon, linkVerse, plainGreek, type HebrewLinkWord, type LinkWord } from '@/io/lxxHebrewLinks';
import { hebrewLinkWords, maculaHebrewToDocuments } from '@/io/macula-hebrew';
import { loadHebrewSwete } from '@/io/sweteHebrew';
import { linkOfNode, linkedNodes, loadWordLinks } from '@/io/sweteLinks';
import type { KrDocument } from '@/domain/schema';

/** "καὶ/2532 θεὸς/2316" as the words of one verse. */
const greek = (text: string, verse = '1:1'): LinkWord[] =>
  text.split(' ').map((w, i) => {
    const [form, strong] = w.split('/');
    return { id: `g${verse}!${i + 1}`, verse, place: i + 1, form: form!, strong };
  });
/** "וְ=καὶ/2532 אֵת" likewise, each with the Greek it is tagged with. */
const hebrew = (text: string, verse = 'GEN 1:1'): HebrewLinkWord[] =>
  text.split(' ').map((w, i) => {
    const [form, tag] = w.split('=');
    const [g, greekStrong] = (tag ?? '').split('/');
    return { id: `h${verse}!${i + 1}`, verse, place: i + 1, form: form!, greek: g?.replace('_', ' ') || undefined, greekStrong };
  });
const shown = (g: LinkWord[], h: HebrewLinkWord[]) => {
  const out = linkVerse(g, h);
  // Nothing is ever dropped: every word is in one group or unmatched.
  expect([...out.groups.flatMap((x) => x.greek), ...out.unmatchedGreek].map((w) => w.id).sort())
    .toEqual(g.map((w) => w.id).sort());
  expect([...out.groups.flatMap((x) => x.hebrew), ...out.unmatchedHebrew].map((w) => w.id).sort())
    .toEqual(h.map((w) => w.id).sort());
  return {
    pairs: out.groups.map((x) => `${x.hebrew.map((w) => w.place)}=${x.greek.map((w) => w.place)} ${x.by}`),
    greek: out.unmatchedGreek.map((w) => w.place),
    hebrew: out.unmatchedHebrew.map((w) => w.place),
  };
};

describe('linkVerse', () => {
  it('matches by form without accents, then by Strong’s number', () => {
    expect(plainGreek('Οὐρανὸν,')).toBe('ουρανον');
    expect(shown(greek('ἀρχῇ/746 ἴδεν/3708 ἀπʼ/575'), hebrew('א=ἀρξῇ/746 ב=εἶδεν/3708 ג=ἀπὸ/575'))).toEqual({
      pairs: ['1=1 form', '2=2 form', '3=3 strong'], greek: [], hebrew: [],
    });
  });

  it('pairs a repeated word in order when both sides have it equally often', () => {
    expect(shown(greek('καὶ γῆ καὶ φῶς'), hebrew('ו=καὶ א=γῆ ו=καὶ ב=φῶς')).pairs)
      .toEqual(['1=1 form', '2=2 form', '3=3 form', '4=4 form']);
  });

  it('places an unevenly repeated word only where its neighbours leave one choice', () => {
    // Greek καί three times, Hebrew twice: the second is fixed between γῆ and φῶς.
    expect(shown(greek('καὶ γῆ καὶ φῶς καὶ'), hebrew('ו=καὶ א=γῆ ו=καὶ ב=φῶς'))).toEqual({
      pairs: ['1=1 form', '2=2 form', '3=3 form', '4=4 form'], greek: [5], hebrew: [],
    });
    // Two καί in the same gap: which one is meant is not known.
    expect(shown(greek('γῆ καὶ καὶ φῶς'), hebrew('א=γῆ ו=καὶ ב=φῶς'))).toEqual({
      pairs: ['1=1 form', '3=4 form'], greek: [2, 3], hebrew: [2],
    });
  });

  it('uses a linked neighbour to tell repeated words apart', () => {
    expect(shown(greek('ποιμαίνει με καὶ οὐδέν με'), hebrew('א=ποιμαίνει י=με')).pairs)
      .toEqual(['1=1 form', '2=2 form']);
  });

  it('puts an article Hebrew does not have with its noun, but not before a preposition', () => {
    expect(shown(greek('ὁ/3588 θεὸς/2316 τὸ/3588 ἐν/1722'), hebrew('א=θεὸς/2316 ב=ἐν/1722'))).toEqual({
      pairs: ['1=1,2 form', '2=4 form'], greek: [3], hebrew: [],
    });
  });

  it('links an untagged word by how the chapter tags it, unless that is rare or unclear', () => {
    const tagged = (n: number, g: string, s: string): HebrewLinkWord[] =>
      Array.from({ length: n }, (_, i) => ({ id: `${s}${i}`, verse: 'x', place: i + 1, form: 'ו', greek: g, greekStrong: s }));
    const lexicon = linkLexicon([...tagged(5, 'καὶ', '2532'), ...tagged(1, 'αὐτοῦ', '846')]);
    expect([...lexicon.get('ו')!]).toEqual(['2532']);
    const pairs = (g: string) => linkVerse(greek(g), hebrew('א=γῆ ו ב=φῶς'), lexicon).groups.map((x) => `${x.hebrew[0]!.place}=${x.greek[0]!.place} ${x.by}`);
    expect(pairs('γῆ/1093 καὶ/2532 φῶς/5457')).toEqual(['1=1 form', '2=2 lexicon', '3=3 form']);
    expect(pairs('γῆ/1093 αὐτοῦ/846 φῶς/5457')).toEqual(['1=1 form', '3=3 form']);
  });

  it('follows a different word order', () => {
    expect(shown(greek('φῶς ἐγένετο'), hebrew('א=ἐγένετο ב=φῶς')).pairs).toEqual(['1=2 form', '2=1 form']);
  });

  it('groups one word with several, either way', () => {
    expect(shown(greek('ἀνὰ μέσον φωτὸς'), hebrew('א=ἀνὰ_μέσον ב=φωτὸς')).pairs).toEqual(['1=1,2 form', '2=3 form']);
    expect(shown(greek('ὀλιγόψυχος ἦν'), hebrew('א=ὀλιγόψυχος ב=ὀλιγόψυχος ג=ἦν')).pairs)
      .toEqual(['1,2=1 form', '3=2 form']);
  });

  it('leaves a Greek plus and a Hebrew word without Greek unmatched', () => {
    expect(shown(greek('καὶ ἐγένετο οὕτως φῶς'), hebrew('ו=καὶ א=ἐγένετο את ב=φῶς ג=σκότος'))).toEqual({
      pairs: ['1=1 form', '2=2 form', '4=4 form'], greek: [3], hebrew: [3, 5],
    });
    expect(shown(greek('καὶ'), hebrew('את')).pairs).toEqual([]);
  });

  it('takes verses whose numbers differ, and places stay those of each verse', () => {
    const g = [...greek('ποιμαίνει', '22:1'), ...greek('χλόης', '22:2')];
    const out = linkVerse(g, hebrew('א=ποιμαίνει ב=ξλόης', 'PSA 23:1'));
    expect(out.groups.map((x) => [x.greek[0]!.verse, x.greek[0]!.place, x.hebrew[0]!.verse, x.hebrew[0]!.place]))
      .toEqual([['22:1', 1, 'PSA 23:1', 1], ['22:2', 1, 'PSA 23:1', 2]]);
  });
});

describe('correctTags', () => {
  const word = (parts: [string, string, string?, string?][]): HebrewLinkWord[] =>
    parts.map(([form, kind, g, greekStrong], i) =>
      ({ id: form, verse: 'ISA 53:7', place: i + 1, form, kind, written: '1', greek: g, greekStrong }));
  const tags = (parts: Parameters<typeof word>[0]) => correctTags(word(parts)).map((w) => w.greek);

  it('moves slipped tags to the part of their own kind', () => {
    // "his mouth", Isaiah 53:7
    expect(tags([['פי', 'noun', 'τὸ', '3588'], ['ו', 'pron', 'στόμα', '4750']])).toEqual(['στόμα', undefined]);
    // "and from judgment", Isaiah 53:8
    expect(tags([['ו', 'cj', 'ἡ', '3588'], ['מ', 'prep', 'κρίσις', '2920'], ['משפט', 'noun', 'αὐτοῦ', '846']]))
      .toEqual([undefined, undefined, 'κρίσις']);
  });

  it('leaves sound tags alone', () => {
    expect(tags([['ל', 'prep', 'τῷ', '3588'], ['אב', 'noun', 'πατρὶ', '3962'], ['ו', 'pron', 'αὐτοῦ', '846']]))
      .toEqual(['τῷ', 'πατρὶ', 'αὐτοῦ']);
  });
});

describe('loadWordLinks', () => {
  afterEach(() => vi.unstubAllGlobals());
  const xml = readFileSync('tests/fixtures-macula-hebrew-gen-1-1.xml', 'utf8');
  // Genesis 1:1 numbered 31:1 in the Greek, its words over two sentences.
  const trees = {
    version: 1, work: '001', name: 'Genesis', lemmas: [['θεός', '2316'], ['ποιέω', '4160']], morphs: ['noun'],
    words: ['ἐποίησεν 1 0 made', 'θεὸς 0 0 God'], labels: ['cl', '||s'],
    sentences: [[1, [0], '(0 1)', '31:1'], [2, [1], '(0 1)', '31:1']],
  };
  const files: Record<string, unknown> = {
    'lxx-verse-map.json': { version: 1, works: { '001': { code: 'GEN', map: { '31': '1=1.1' }, none: { '1': '1' } } } },
    'index.json': {
      version: 1,
      books: [{ num: 1, code: '001', name: 'Genesis', abbr: 'Gen', chapters: 50, revision: 'cccccccccccc' }],
    },
    '001.json?v=cccccccccccc': trees,
  };

  it('links the two documents of a comparison, from either side', async () => {
    vi.stubGlobal('fetch', async (url: string) => {
      const name = Object.keys(files).find((f) => url.endsWith(f));
      if (name) return new Response(JSON.stringify(files[name]));
      return url.includes('Gen-001') ? new Response(xml) : new Response('', { status: 404 });
    });
    expect(hebrewLinkWords(xml).get('GEN 1:1')![1]).toMatchObject({ place: 2, greekStrong: '746' });

    const hebrewDoc = maculaHebrewToDocuments(xml, { book: 'Genesis' })[0]!;
    const greekDoc = (await loadHebrewSwete(hebrewDoc)).doc as KrDocument;
    expect(greekDoc.tokens).toHaveLength(2);
    const links = await loadWordLinks(hebrewDoc, greekDoc);
    const nodeOf = (doc: KrDocument, surface: string) =>
      doc.syntax.nodes.find((n) => n.tokenIds[0] === doc.tokens.find((t) => t.surface === surface)?.id)!.id;
    const god = linkOfNode(links, hebrewDoc, 'w_o010010010031')!;
    expect(god.text).toBe('θεὸς');
    expect([...linkedNodes(greekDoc, god.keys)]).toEqual([nodeOf(greekDoc, 'θεὸς')]);
    const made = linkOfNode(links, greekDoc, nodeOf(greekDoc, 'ἐποίησεν'))!;
    expect([...linkedNodes(hebrewDoc, made.keys)]).toEqual(['w_o010010010021']);
    expect(linkOfNode(links, hebrewDoc, 'w_o010010010041')).toBeUndefined();
  });
});
