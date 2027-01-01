import type { KrDocument } from '@/domain/schema';
import { lowfatToDocuments } from './lowfat';
import type { OtBook } from './ot';
import { expandSweteChapter, isSweteTrees, sweteChapterOfRef, sweteTitle, type SweteTrees } from './sweteExpand';

export interface SweteBook extends OtBook {
  revision: string;
  chapterLabels?: string[];
}

/** Document ids carried the data revision until it moved out of them. */
export function sweteLocation(id: string) {
  const match = /^(?:passage_)?swete_(\d{3})_(\d+)_/i.exec(id);
  return match ? { book: Number(match[1]), chapter: Number(match[2]) } : undefined;
}

/** `VITE_LXX_TREES_URL` points local testing at another copy of the files. */
function baseUrl(): string {
  const url: string = import.meta.env.VITE_LXX_TREES_URL || 'https://hutima.github.io/GNTReader/lxx-trees/';
  return url.endsWith('/') ? url : `${url}/`;
}
/** A file published beside `lxx-trees/` (the verse map, `english-lxx/`). */
export const sweteDataUrl = (path: string) => baseUrl().replace(/[^/]+\/$/, '') + path;
const indexUrl = () => `${baseUrl()}index.json`;
const bookUrl = (book: SweteBook) => `${baseUrl()}${book.code}.json?v=${book.revision}`;

/** The service worker's runtime cache (see src/sw.ts). */
export const CORPUS_CACHE = 'gnt-books-v1';

export async function fetchJson(url: string, what: string, init?: RequestInit): Promise<unknown> {
  let response: Response;
  try {
    response = await (init ? fetch(url, init) : fetch(url));
  } catch {
    throw new Error(`Could not load ${what}. Check your connection and try again.`);
  }
  if (!response.ok) throw new Error(`Could not load ${what} (error ${response.status}). Try again.`);
  try {
    return await response.json();
  } catch {
    throw new Error(`Could not load ${what}: the file is damaged. Try again.`);
  }
}

function isSweteBook(value: unknown): value is SweteBook {
  if (!value || typeof value !== 'object') return false;
  const b = value as Record<string, unknown>;
  return Number.isInteger(b.num) && Number(b.num) > 0
    && typeof b.name === 'string' && b.name.trim().length > 0
    && typeof b.abbr === 'string' && b.abbr.trim().length > 0
    && typeof b.code === 'string' && /^\d{3}$/.test(b.code)
    && Number.isInteger(b.chapters) && Number(b.chapters) > 0
    && Number(b.code) === b.num
    && (b.chapterLabels === undefined || (Array.isArray(b.chapterLabels)
      && b.chapterLabels.length === b.chapters && b.chapterLabels.every((v) => typeof v === 'string')))
    && typeof b.revision === 'string' && /^[0-9a-f]{12}$/i.test(b.revision);
}

export async function loadSweteBooks(): Promise<SweteBook[]> {
  const index = await fetchJson(indexUrl(), 'the Septuagint book list', { cache: 'no-cache' });
  if (!index || typeof index !== 'object') throw new Error('Invalid Swete index.');
  const { version, books } = index as Record<string, unknown>;
  if (version !== 1 || !Array.isArray(books) || !books.length || !books.every(isSweteBook)
    || new Set(books.map((b) => b.num)).size !== books.length
    || new Set(books.map((b) => b.code)).size !== books.length) {
    throw new Error('Invalid Swete index.');
  }
  return books;
}

/** The last few books read, so turning chapters needs no new request. */
const held = new Map<string, Promise<SweteTrees>>();
const HELD_BOOKS = 3;

/** One book file, not kept in memory. */
export async function fetchSweteTrees(book: SweteBook, signal?: AbortSignal): Promise<SweteTrees> {
  const value = await fetchJson(bookUrl(book), book.name, signal && { signal });
  if (!isSweteTrees(value) || value.work !== book.code) {
    throw new Error(`Could not load ${book.name}: the file is damaged. Try again.`);
  }
  return value;
}

export function loadSweteTrees(book: SweteBook): Promise<SweteTrees> {
  const url = bookUrl(book);
  let trees = held.get(url);
  if (!trees) {
    trees = fetchSweteTrees(book);
    held.set(url, trees);
    // A failed load is forgotten, so choosing the chapter again retries it.
    trees.catch(() => held.delete(url));
    if (held.size > HELD_BOOKS) held.delete(held.keys().next().value!);
  }
  return trees;
}

/** Keep a book (and the book list) for offline reading. */
export async function cacheSweteBook(book: OtBook): Promise<boolean> {
  if (!isSweteBook(book) || typeof caches === 'undefined') return false;
  try {
    const cache = await caches.open(CORPUS_CACHE);
    await cache.addAll([indexUrl(), bookUrl(book)]);
    return true;
  } catch {
    return false;
  }
}

function sweteDocs(book: SweteBook, trees: SweteTrees, label: string | null, idPrefix: string) {
  const { xml, sentences } = expandSweteChapter(trees, label);
  const docs = lowfatToDocuments(xml, {
    book: book.name,
    docIdPrefix: idPrefix,
    sourceId: 'swete-lxx-lowfat',
  });
  if (!docs.length || docs.length !== sentences.length) throw new Error(`No documents in ${book.name}.`);
  return docs.map((doc, i) => ({ doc: { ...doc, text: sentences[i]!.text }, refs: sentences[i]!.refs }));
}

export async function loadSweteChapter(book: OtBook, ch: number): Promise<KrDocument[]> {
  if (!isSweteBook(book) || !Number.isInteger(ch) || ch < 1 || ch > book.chapters) {
    throw new Error('Invalid Swete chapter.');
  }
  const label = book.chapterLabels?.[ch - 1] ?? String(ch);
  return sweteDocs(book, await loadSweteTrees(book), label, `swete_${book.code}_${ch}`)
    .map(({ doc, refs }) => ({ ...doc, title: sweteTitle(book.name, refs) }));
}

/**
 * Discourse ranges are numeric "chapter:verse": the prologue is chapter 0, Odes
 * iva/ivb are chapter 4 (ivb from verse 101), a book without chapters is
 * chapter 1. A lettered verse ("12a") keeps only its number here; whole books
 * key it with `sweteDiscourseRefs`.
 */
export function sweteNumericRef(ref: string): string {
  const label = sweteChapterOfRef(ref);
  const chapter = label === '' ? 1 : label === 'prologue' ? 0 : label.startsWith('iv') ? 4 : Number.parseInt(label, 10);
  const verse = Number.parseInt(ref.slice(ref.indexOf(':') + 1), 10);
  return `${chapter}:${label === 'ivb' ? verse + 100 : verse}`;
}

/**
 * Numeric refs for a book's verses in text order. A lettered verse keeps its
 * place, which need not follow its number: Greek Esther 3:1a comes after 3:13
 * and is keyed "3:13+1.1a" (see `domain/discourse/refs.ts`).
 */
export function sweteDiscourseRefs(refs: string[]): Map<string, string> {
  const keys = new Map<string, string>();
  const anchors = new Map<string, string>();
  const counts = new Map<string, number>();
  for (const ref of refs) {
    if (keys.has(ref)) continue;
    const numeric = sweteNumericRef(ref);
    const chapter = numeric.slice(0, numeric.indexOf(':'));
    const letter = /\d+[A-Za-z]\d*$/.exec(ref)?.[0];
    if (!letter) {
      anchors.set(chapter, numeric);
      keys.set(ref, numeric);
      continue;
    }
    const anchor = anchors.get(chapter) ?? `${chapter}:0`;
    const n = (counts.get(anchor) ?? 0) + 1;
    counts.set(anchor, n);
    keys.set(ref, `${anchor}+${n}.${letter}`);
  }
  return keys;
}

/** A whole book for Discourse mode, its titles and word refs made numeric. */
export async function loadSweteWholeBook(num: number): Promise<KrDocument[]> {
  const book = (await loadSweteBooks()).find((b) => b.num === num);
  if (!book) throw new Error(`No Septuagint book ${num}.`);
  const docs = sweteDocs(book, await loadSweteTrees(book), null, `swete_${book.code}_all`);
  const keys = sweteDiscourseRefs(docs.flatMap((d) => d.refs));
  const keyOf = (ref: string) => keys.get(ref) ?? sweteNumericRef(ref);
  return docs.map(({ doc, refs }) => ({
    ...doc,
    title: sweteTitle(book.name, refs.map(keyOf)),
    tokens: doc.tokens.map((t) => {
      const [, ref, at] = /^\d+\.(.+)!(\d+)$/.exec(t.morphology?.extra?.ref ?? '') ?? [];
      if (!ref) return t;
      const numeric = `${book.code}.${keyOf(ref).replace(':', '.')}!${at}`;
      return { ...t, morphology: { ...t.morphology, extra: { ...t.morphology!.extra, ref: numeric } } };
    }),
  }));
}
