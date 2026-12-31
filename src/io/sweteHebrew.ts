import { MorphologySchema, type KrDocument, type Token } from '@/domain/schema';
import { bsbHebrewKeys } from './bsbVersification';
import { lxxToBsb, type LxxVerseMap } from './lxxVerseMap';
import { loadOtChapter, type OtBook } from './ot';
import { combinePassage } from './passage';
import { loadOnce, mapUrl, otBook, sweteVerses } from './sweteEnglish';
import { sweteRefOfTitle } from './sweteExpand';

/** The Hebrew (WLC) sentences holding the verses of a Septuagint passage. */
export interface SweteHebrew {
  /** Null when no verse of the passage has a Hebrew counterpart. */
  doc: KrDocument | null;
  /** The Hebrew reference shown, e.g. "Psalms 23:1"; '' without a document. */
  reference: string;
  /** What has no Hebrew to show. */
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

export async function loadSweteHebrew(source: KrDocument): Promise<SweteHebrew> {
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
