import { MorphologySchema, type KrDocument, type Token } from '@/domain/schema';
import { bsbHebrewKeys } from './bsbVersification';
import { lxxToBsb, type LxxVerseMap } from './lxxVerseMap';
import { loadOtChapter, type OtBook } from './ot';
import { combinePassage } from './passage';
import { loadSweteBooks, loadSweteChapter, loadSweteTrees } from './swete';
import { loadOnce, mapUrl, otBook, sweteVerses } from './sweteEnglish';
import { readSweteSentence, sweteChapterOfRef, sweteRefOfTitle, type SweteTrees } from './sweteExpand';

/** The sentences of one text holding the verses of a passage in the other. */
export interface Counterpart {
  /** Null when no verse of the passage has a counterpart. */
  doc: KrDocument | null;
  /** The reference shown, e.g. "Psalms 23:1"; '' without a document. */
  reference: string;
  /** What has nothing to show. */
  note?: string;
}

/** "39:1, 39:35–37": consecutive verses of a chapter are joined. */
function ranges(refs: string[]): string {
  const out: { first: string; last: string }[] = [];
  for (const ref of refs) {
    const run = out[out.length - 1];
    const [c, v] = (run?.last ?? '').split(':');
    if (run && ref === `${c}:${Number(v) + 1}`) run.last = ref;
    else out.push({ first: ref, last: ref });
  }
  return out
    .map(({ first, last }) => (first === last ? first : `${first}–${last.split(':')[1]}`))
    .join(', ');
}

/** Some Aramaic words carry "unknown: x" as a feature, which combining sentences rejects. */
function validFeatures(token: Token): Token {
  if (!token.morphology) return token;
  const morphology = { ...token.morphology };
  for (const key of ['gender', 'number', 'person'] as const) {
    if (!MorphologySchema.shape[key].safeParse(morphology[key]).success) delete morphology[key];
  }
  return { ...token, morphology };
}

const verseOfToken = (ref = '') => /\s(\d+:\d+)!/.exec(ref)?.[1];
const byReference = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

export async function loadSweteHebrew(source: KrDocument): Promise<Counterpart> {
  const verses = sweteVerses(source);
  const name = source.title.slice(0, source.title.length - sweteRefOfTitle(source.title).length).trim();
  const map = await loadOnce<LxxVerseMap & { version: 1 }>(mapUrl());
  if (verses.length && !verses.some((v) => map.works[v.work])) {
    return { doc: null, reference: '', note: `${name} has no Hebrew text to compare.` };
  }
  const chapters = new Map<string, Promise<KrDocument[]>>();
  const load = (book: OtBook, chapter: number) => {
    const key = `${book.num}.${chapter}`;
    if (!chapters.has(key)) {
      chapters.set(key, loadOtChapter(book, chapter).then((docs) => {
        if (docs.length) return docs.map((d) => ({ ...d, tokens: d.tokens.map(validFeatures) }));
        throw new Error(`Could not load ${book.name} ${chapter}. Try again.`);
      }));
    }
    return chapters.get(key)!;
  };
  const found = new Map<string, KrDocument>();
  const shown = new Map<string, Set<string>>();
  const missing: string[] = [];
  for (const v of verses) {
    let held = false;
    for (const ref of lxxToBsb(map, v.work, v.chapter, v.verse)) {
      const book = otBook(ref.code);
      if (!book) continue;
      for (const key of bsbHebrewKeys(ref.code, ref.chapter, ref.verse)) {
        const [chapter, verse] = key.split('.').map(Number) as [number, number];
        if (chapter > book.chapters) continue;
        const wanted = `${chapter}:${verse}`;
        for (const sentence of await load(book, chapter)) {
          const refs = sentence.tokens.map((t) => verseOfToken(t.morphology?.extra?.ref));
          if (!refs.includes(wanted)) continue;
          held = true;
          found.set(sentence.id, sentence);
          const set = shown.get(book.name) ?? new Set<string>();
          shown.set(book.name, set);
          for (const r of refs) if (r) set.add(r);
        }
      }
    }
    if (!held) missing.push(v.chapter ? `${v.chapter}:${v.verse}` : v.verse);
  }
  const note = missing.length ? `No Hebrew counterpart for ${name} ${ranges(missing)}.` : undefined;
  if (!found.size) return { doc: null, reference: '', note };
  // Hebrew order, which the Greek does not always follow (Exodus 36–39, Jeremiah).
  const docs = [...found.values()].sort((a, b) => byReference(a.id, b.id));
  const reference = [...shown]
    .map(([book, refs]) => `${book} ${ranges([...refs].sort(byReference))}`)
    .join('; ');
  return { doc: { ...combinePassage(docs), title: reference }, reference, note };
}

/** The "chapter:verse" numbers of a Hebrew (WLC) passage, under its book code. */
export function hebrewVerses(doc: KrDocument): { code: string; verse: string }[] {
  const verses = new Map<string, { code: string; verse: string }>();
  for (const token of doc.tokens) {
    const [, code, verse] = /^([A-Z0-9]{3}) (\d+:\d+)!/.exec(token.morphology?.extra?.ref ?? '') ?? [];
    if (code) verses.set(`${code} ${verse}`, { code, verse: verse! });
  }
  return [...verses.values()];
}

const indexes = new WeakMap<SweteTrees, Map<string, string[]>>();

/**
 * "PSA 23:1" -> the Greek refs of one book that reach it. Every Greek verse of
 * the book is run through the same steps as `loadSweteHebrew`, so the two
 * directions agree, unlisted (same number) verses included.
 */
function greekIndex(map: LxxVerseMap, trees: SweteTrees): Map<string, string[]> {
  let index = indexes.get(trees);
  if (!index) {
    index = new Map();
    const refs = new Set(trees.sentences.flatMap((s) => readSweteSentence(s).words.map((w) => w.ref)));
    for (const greek of refs) {
      const verse = greek.slice(greek.indexOf(':') + 1);
      for (const ref of lxxToBsb(map, trees.work, sweteChapterOfRef(greek), verse)) {
        const keys = bsbHebrewKeys(ref.code, ref.chapter, ref.verse);
        // A psalm's title can be a Hebrew verse of its own, ahead of English verse 1.
        if (ref.code === 'PSA' && ref.verse === 1) {
          const [chapter, first] = keys[0]!.split('.').map(Number) as [number, number];
          for (let v = 1; v < first; v++) keys.push(`${chapter}.${v}`);
        }
        for (const key of keys) {
          const at = `${ref.code} ${key.replace('.', ':')}`;
          index.set(at, [...(index.get(at) ?? []), greek]);
        }
      }
    }
    indexes.set(trees, index);
  }
  return index;
}

const greekRef = (ref = '') => /^\d{3}\.(.+)!/.exec(ref)?.[1] ?? '';

/** The Swete Greek sentences holding the verses of a Hebrew passage. */
export async function loadHebrewSwete(source: KrDocument): Promise<Counterpart> {
  const verses = hebrewVerses(source);
  const code = verses[0]?.code ?? '';
  const [map, books] = await Promise.all([
    loadOnce<LxxVerseMap & { version: 1 }>(mapUrl()),
    loadSweteBooks(),
  ]);
  // Daniel has two Greek versions: Theodotion (057) is compared, not the Old Greek (056).
  const works = Object.entries(map.works)
    .filter(([work, e]) => work !== '056' && (e.code === code || JSON.stringify(e.map ?? {}).includes(`${code}:`)))
    .map(([work]) => work);
  const docs: KrDocument[] = [];
  const found = new Set<string>();
  const shown: string[] = [];
  for (const book of books.filter((b) => works.includes(b.code))) {
    const index = greekIndex(map, await loadSweteTrees(book));
    const wanted = new Set<string>();
    for (const v of verses) {
      const refs = index.get(`${v.code} ${v.verse}`) ?? [];
      if (refs.length) found.add(v.verse);
      for (const ref of refs) wanted.add(ref);
    }
    const chapters = [...new Set([...wanted].map((ref) => {
      const label = sweteChapterOfRef(ref);
      return book.chapterLabels ? book.chapterLabels.indexOf(label) + 1 : Number(label || 1);
    }))].sort((a, b) => a - b);
    const held = new Map<string, KrDocument>();
    for (const chapter of chapters) {
      for (const sentence of await loadSweteChapter(book, chapter)) {
        const refs = sentence.tokens.map((t) => t.morphology?.extra?.ref);
        // A sentence crossing a chapter is listed in both.
        if (refs.some((r) => wanted.has(greekRef(r)))) held.set(refs[0]!, sentence);
      }
    }
    if (!held.size) continue;
    docs.push(...held.values());
    const refs = new Set([...held.values()].flatMap((d) => d.tokens.map((t) => greekRef(t.morphology?.extra?.ref))));
    shown.push(`${book.name} ${ranges([...refs])}`);
  }
  const missing = verses.filter((v) => !found.has(v.verse)).map((v) => v.verse);
  const note = missing.length
    ? `No Septuagint counterpart for ${otBook(code)?.name ?? code} ${ranges(missing)}.`
    : undefined;
  if (!docs.length) return { doc: null, reference: '', note };
  const reference = shown.join('; ');
  return { doc: { ...combinePassage(docs), title: reference }, reference, note };
}
