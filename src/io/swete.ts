import type { KrDocument } from '@/domain/schema';
import { lowfatToDocuments } from './lowfat';
import type { OtBook } from './ot';
import { expandSweteChapter, isSweteTrees, sweteTitle, type SweteTrees } from './sweteExpand';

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

function loadTrees(book: SweteBook): Promise<SweteTrees> {
  const url = bookUrl(book);
  let trees = held.get(url);
  if (!trees) {
    trees = fetchJson(url, book.name).then((value) => {
      if (!isSweteTrees(value) || value.work !== book.code) {
        throw new Error(`Could not load ${book.name}: the file is damaged. Try again.`);
      }
      return value;
    });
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

export async function loadSweteChapter(book: OtBook, ch: number): Promise<KrDocument[]> {
  if (!isSweteBook(book) || !Number.isInteger(ch) || ch < 1 || ch > book.chapters) {
    throw new Error('Invalid Swete chapter.');
  }
  const label = book.chapterLabels?.[ch - 1] ?? String(ch);
  const { xml, sentences } = expandSweteChapter(await loadTrees(book), label);
  const docs = lowfatToDocuments(xml, {
    book: book.name,
    docIdPrefix: `swete_${book.code}_${ch}`,
    sourceId: 'swete-lxx-lowfat',
  });
  if (!docs.length || docs.length !== sentences.length) throw new Error(`No documents in ${book.name} ${ch}.`);
  return docs.map((doc, i) => ({
    ...doc,
    title: sweteTitle(book.name, sentences[i]!.refs),
    text: sentences[i]!.text,
  }));
}
