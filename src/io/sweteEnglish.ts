import type { KrDocument } from '@/domain/schema';
import { bsbHebrewKeys } from './bsbVersification';
import { lxxToBsb, type BsbVerseRef, type LxxVerseMap } from './lxxVerseMap';
import { OT_BOOKS, type OtBook } from './ot';
import { loadParallelOtBook, otParallelUrl } from './parallel';
import { sourceOfDoc } from './sources';
import { CORPUS_CACHE, fetchJson, sweteDataUrl } from './swete';

/**
 * Whole-verse English for a Septuagint passage. There is no word alignment, so
 * nothing here links a word to the Greek. Books shared with the Hebrew Bible use
 * the BSB through a verse map; the others use GNTReader's `english-lxx/` files,
 * numbered as Swete.
 */

export interface SweteVerse {
  work: string;
  /** Greek chapter label; '' in a book without chapters. */
  chapter: string;
  verse: string;
}

export type EnglishEdition = 'bsb' | 'web' | 'machine';

export interface SweteEnglishVerse {
  /** Greek reference, e.g. "22:1" or "12:1–2". */
  label: string;
  /** The English reference, when it is not the Greek one. */
  english?: string;
  /** Absent when there is no English for the verse. */
  text?: string;
}

/** Works without a usable BSB text (as GNTReader's src/io/englishLxx.ts chooses). */
const OWN = new Set(
  '017 019 020 021 022 023 024 025 026 028 033 034 035 050 052 054 055 056 057 058 059'.split(' '),
);
const MACHINE = new Set(['022', '028', '035', '054', '056', '058']);
/** BSB book codes, in `OT_BOOKS` order. */
const CODES = ('GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG '
  + 'ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL').split(' ');

/** The Greek verses of a Septuagint document, in reading order; empty for any other. */
export function sweteVerses(doc: KrDocument): SweteVerse[] {
  if (sourceOfDoc(doc) !== 'swete-lxx-lowfat') return [];
  const verses = new Map<string, SweteVerse>();
  for (const token of doc.tokens) {
    const match = /^(\d{3})\.(?:([^:!]+):)?([^:!]+)!\d+$/.exec(token.morphology?.extra?.ref ?? '');
    if (!match) continue;
    const [, work, chapter = '', verse] = match;
    verses.set(`${work}.${chapter}:${verse}`, { work: work!, chapter, verse: verse! });
  }
  return [...verses.values()];
}

/** The `english-lxx/` file of a verse; Psalm 151 has its own. */
function ownFile({ work, chapter }: Pick<SweteVerse, 'work' | 'chapter'>): string | undefined {
  if (work === '027' && chapter === '151') return '151';
  return OWN.has(work) ? work : undefined;
}

export function englishEdition(verse: SweteVerse): EnglishEdition {
  if (!ownFile(verse)) return 'bsb';
  return MACHINE.has(verse.work) ? 'machine' : 'web';
}

interface EnglishFile {
  version: 1;
  chapters: {
    label: string;
    /** [verse label, text, heading?] */
    verses?: [string, string, string?][];
    /** Machine translation: [verse label, phrases]; the phrases in order are the text. */
    pairs?: [string, [string, ...unknown[]][]][];
  }[];
}

export const mapUrl = () => sweteDataUrl('lxx-verse-map.json');
const fileUrl = (file: string) => sweteDataUrl(`english-lxx/${file}.json`);

const held = new Map<string, Promise<unknown>>();

/** Fetched once; a failure is forgotten so it can be retried. */
export function loadOnce<T extends { version: 1 }>(url: string): Promise<T> {
  let hit = held.get(url) as Promise<T> | undefined;
  if (!hit) {
    hit = fetchJson(url, 'the English text', { cache: 'no-cache' }).then((value) => {
      if ((value as T | null)?.version !== 1) {
        throw new Error('Could not load the English text: the file is damaged. Try again.');
      }
      return value as T;
    });
    held.set(url, hit);
    hit.catch(() => held.delete(url));
  }
  return hit;
}

export function otBook(code: string): OtBook | undefined {
  return OT_BOOKS[CODES.indexOf(code)];
}

async function bsbBook(code: string) {
  const book = otBook(code);
  const loaded = book && (await loadParallelOtBook(book));
  if (!loaded) throw new Error('Could not load the English text. Check your connection and try again.');
  return loaded;
}

async function ownText(file: string, { chapter, verse }: SweteVerse): Promise<string | undefined> {
  const data = await loadOnce<EnglishFile>(fileUrl(file));
  const found = data.chapters.find((c) => c.label === (file === '151' ? '' : chapter));
  const plain = found?.verses?.find(([label]) => label === verse);
  if (plain) return plain[1] || undefined;
  const pairs = found?.pairs?.find(([label]) => label === verse);
  return pairs?.[1].map(([english]) => english).filter(Boolean).join(' ') || undefined;
}

async function bsbText(refs: BsbVerseRef[]): Promise<string | undefined> {
  const seen = new Set<string>();
  const parts: string[] = [];
  for (const ref of refs) {
    const book = await bsbBook(ref.code);
    for (const key of bsbHebrewKeys(ref.code, ref.chapter, ref.verse)) {
      if (seen.has(`${ref.code} ${key}`)) continue;
      seen.add(`${ref.code} ${key}`);
      const joined = new Set(book.nosp?.[key] ?? []);
      const text = (book.verses[key] ?? [])
        .map((word, i) => (i && !joined.has(i - 1) ? ' ' : '') + word)
        .join('');
      if (text) parts.push(text);
    }
  }
  return parts.join(' ') || undefined;
}

export async function loadSweteEnglish(verses: SweteVerse[]): Promise<SweteEnglishVerse[]> {
  const out: (SweteEnglishVerse & { first: string; target: string })[] = [];
  for (const v of verses) {
    const greek = v.chapter ? `${v.chapter}:${v.verse}` : v.verse;
    const file = ownFile(v);
    let text: string | undefined;
    let english: string | undefined;
    let target = '';
    if (file) {
      text = await ownText(file, v);
    } else {
      const refs = lxxToBsb(await loadOnce<LxxVerseMap & { version: 1 }>(mapUrl()), v.work, v.chapter, v.verse);
      text = await bsbText(refs);
      target = refs.map((r) => `${r.code} ${r.chapter}:${r.verse}`).join();
      // 2 Esdras is two English books, so its book is always named.
      if (refs.some((r) => v.work === '018' || `${r.chapter}:${r.verse}` !== greek)) {
        english = refs.map((r) => `${otBook(r.code)?.name ?? r.code} ${r.chapter}:${r.verse}`).join(', ');
      }
    }
    // Greek verses sharing one English verse show it once.
    const last = out[out.length - 1];
    if (last && text && target && last.target === target) {
      const [chapter, verse] = greek.split(':');
      last.label = `${last.first}–${verse && last.first.startsWith(`${chapter}:`) ? verse : greek}`;
      last.english ??= english;
    } else {
      out.push({ label: greek, english, text, first: greek, target });
    }
  }
  return out.map(({ label, english, text }) => ({ label, english, text }));
}

/** Keep the English of a Septuagint book for offline reading. */
export async function cacheSweteEnglish(work: string): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  try {
    const urls: string[] = [];
    if (OWN.has(work)) {
      urls.push(fileUrl(work));
    } else {
      if (work === '027') urls.push(fileUrl('151'));
      const entry = (await loadOnce<LxxVerseMap & { version: 1 }>(mapUrl())).works[work];
      if (entry) {
        const codes = new Set([entry.code]);
        for (const items of Object.values(entry.map ?? {})) {
          for (const [, code] of items.matchAll(/[=+]([A-Z0-9]{3}):/g)) codes.add(code!);
        }
        urls.push(mapUrl());
        for (const code of codes) {
          const book = otBook(code);
          if (book) urls.push(otParallelUrl(book));
        }
      }
    }
    await (await caches.open(CORPUS_CACHE)).addAll(urls);
    return true;
  } catch {
    return false;
  }
}
