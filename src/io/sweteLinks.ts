import type { KrDocument } from '@/domain/schema';
import { correctTags, linkLexicon, linkVerse, type LinkBasis, type LinkLexicon, type LinkWord } from './lxxHebrewLinks';
import type { LxxVerseMap } from './lxxVerseMap';
import { hebrewLinkWords } from './macula-hebrew';
import { fetchChapterXml } from './ot';
import { loadSweteBooks, loadSweteTrees } from './swete';
import { loadOnce, mapUrl, otBook } from './sweteEnglish';
import { readSweteSentence, sweteWord, type SweteTrees } from './sweteExpand';
import { greekIndex, hebrewVerses } from './sweteHebrew';

/**
 * This app's side of `lxxHebrewLinks.ts`: collects the word lists of the verses
 * two comparison panes show, and gives the links by this app's token ids.
 */

export interface WordLink {
  /** Token keys (see `tokenKey`) of the words in the other language. */
  keys: string[];
  /** Those words as written, in text order. */
  text: string;
  by: LinkBasis;
}

export type WordLinks = Map<string, WordLink>;

/** A token's id without the sentence prefix a combined passage gives it. */
export const tokenKey = (tokenId: string) => tokenId.replace(/^(?:s\d+_)+/, '');

/** The words of some Greek verses; `place` counts over every sentence of the verse. */
function greekWords(trees: SweteTrees, refs: Set<string>) {
  const verses = new Map<string, LinkWord[]>();
  const keys = new Map<string, string>();
  for (const sentence of trees.sentences) {
    readSweteSentence(sentence).words.forEach(({ row, ref }, i) => {
      if (!refs.has(ref)) return;
      const list = verses.get(ref) ?? [];
      verses.set(ref, list);
      const { surface, strong } = sweteWord(trees, row);
      const id = `${trees.work}.${ref}!${list.length + 1}`;
      list.push({ id, verse: ref, place: list.length + 1, form: surface, strong });
      // The `n` that `expandSweteChapter` gives the word.
      keys.set(id, `t_${trees.work}${String(sentence[0]).padStart(5, '0')}${String(i + 1).padStart(4, '0')}`);
    });
  }
  return { verses, keys };
}

/** Verses that answer to each other, taken together when one side splits them. */
function pairVerses(index: Map<string, string[]>, hebrew: string[]) {
  const greekToHebrew = new Map<string, string[]>();
  for (const [h, refs] of index) for (const g of refs) greekToHebrew.set(g, [...(greekToHebrew.get(g) ?? []), h]);
  const seen = new Set<string>();
  const pairs: { greek: string[]; hebrew: string[] }[] = [];
  for (const start of hebrew) {
    if (seen.has(start) || !index.has(start)) continue;
    const g = new Set<string>();
    const h = new Set([start]);
    for (const at of h) {
      seen.add(at);
      for (const ref of index.get(at) ?? []) {
        g.add(ref);
        for (const other of greekToHebrew.get(ref) ?? []) h.add(other);
      }
    }
    pairs.push({ greek: [...g], hebrew: [...h] });
  }
  return pairs;
}

const inOrder = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

/** The links between a Septuagint and a Hebrew passage, readable from either side. */
export async function loadWordLinks(one: KrDocument, other: KrDocument): Promise<WordLinks> {
  const [greek, hebrew] = one.language === 'grc' ? [one, other] : [other, one];
  const works = new Set(greek.tokens.map((t) => (t.morphology?.extra?.ref ?? '').slice(0, 3)));
  const [map, books] = await Promise.all([
    loadOnce<LxxVerseMap & { version: 1 }>(mapUrl()),
    loadSweteBooks(),
  ]);
  const wanted = hebrewVerses(hebrew).map((v) => `${v.code} ${v.verse}`);
  const chapters = new Map<string, Promise<ReturnType<typeof hebrewLinkWords>>>();
  const lexicon: LinkLexicon = new Map();
  const hebrewWords = async (verse: string) => {
    const [, code, chapter] = /^(\S+) (\d+):/.exec(verse)!;
    const book = otBook(code!);
    if (!book || Number(chapter) > book.chapters) return [];
    const key = `${code} ${chapter}`;
    if (!chapters.has(key)) chapters.set(key, fetchChapterXml(book, Number(chapter)).then((xml) => {
      const verses = new Map([...hebrewLinkWords(xml)].map(([at, words]) => [at, correctTags(words)]));
      for (const [word, usual] of linkLexicon([...verses.values()].flat())) {
        lexicon.set(word, new Set([...(lexicon.get(word) ?? []), ...usual]));
      }
      return verses;
    }));
    return (await chapters.get(key)!).get(verse) ?? [];
  };

  const links: WordLinks = new Map();
  const add = (from: string[], to: { key: string; form: string }[], by: LinkBasis) => {
    for (const key of from) {
      const had = links.get(key);
      links.set(key, {
        keys: [...(had?.keys ?? []), ...to.map((w) => w.key)],
        text: [had?.text, ...to.map((w) => w.form)].filter(Boolean).join(' '),
        by,
      });
    }
  };
  for (const book of books.filter((b) => works.has(b.code))) {
    const trees = await loadSweteTrees(book);
    const pairs = pairVerses(greekIndex(map, trees), wanted);
    const { verses, keys } = greekWords(trees, new Set(pairs.flatMap((p) => p.greek)));
    for (const pair of pairs) {
      const hebrewSide = (await Promise.all(pair.hebrew.sort(inOrder).map(hebrewWords))).flat();
      const { groups } = linkVerse(pair.greek.sort(inOrder).flatMap((ref) => verses.get(ref) ?? []), hebrewSide, lexicon);
      for (const group of groups) {
        const g = group.greek.map((w) => ({ key: keys.get(w.id)!, form: w.form }));
        const h = group.hebrew.map((w) => ({ key: `t_${w.id}`, form: w.form }));
        add(g.map((w) => w.key), h, group.by);
        add(h.map((w) => w.key), g, group.by);
      }
    }
  }
  return links;
}

/** The words of `doc` among `keys`, as node ids. */
export function linkedNodes(doc: KrDocument, keys: string[]): Set<string> {
  const wanted = new Set(keys);
  return new Set(doc.syntax.nodes.filter((n) => n.tokenIds.some((t) => wanted.has(tokenKey(t)))).map((n) => n.id));
}

/** The link of a word of `doc`, if it has one. */
export function linkOfNode(links: WordLinks, doc: KrDocument, nodeId: string): WordLink | undefined {
  const node = doc.syntax.nodes.find((n) => n.id === nodeId);
  for (const t of node?.tokenIds ?? []) {
    const link = links.get(tokenKey(t));
    if (link) return link;
  }
  return undefined;
}
