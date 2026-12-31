import type { KrDocument } from '@/domain/schema';
import { lowfatToDocuments } from './lowfat';
import type { OtBook } from './ot';

export interface SweteBook extends OtBook {
  revision: string;
  chapterLabels?: string[];
}

export function sweteLocation(id: string) {
  const match = /^(?:passage_)?swete_(\d{3})_(\d+)_([a-f0-9]{12})_/i.exec(id);
  return match ? { book: Number(match[1]), chapter: Number(match[2]), revision: match[3] } : undefined;
}

const INDEX_URL = 'https://hutima.github.io/GNTReader/lxx-lowfat/index.json';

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
  const response = await fetch(INDEX_URL, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`Could not load Swete index (${response.status}).`);
  const index: unknown = await response.json();
  if (!index || typeof index !== 'object') throw new Error('Invalid Swete index.');
  const { version, books } = index as Record<string, unknown>;
  if (version !== 1 || !Array.isArray(books) || !books.length || !books.every(isSweteBook)
    || new Set(books.map((b) => b.num)).size !== books.length
    || new Set(books.map((b) => b.code)).size !== books.length) {
    throw new Error('Invalid Swete index.');
  }
  return books;
}

export async function loadSweteChapter(book: OtBook, ch: number): Promise<KrDocument[]> {
  if (!isSweteBook(book) || !Number.isInteger(ch) || ch < 1 || ch > book.chapters) {
    throw new Error('Invalid Swete chapter.');
  }
  const url = new URL(`${book.code}/${ch}.xml`, INDEX_URL);
  url.searchParams.set('v', book.revision);
  const response = await fetch(url.toString());
  if (!response.ok) throw new Error(`Could not load ${book.name} ${ch} (${response.status}).`);
  const docs = lowfatToDocuments(await response.text(), {
    book: book.name,
    docIdPrefix: `swete_${book.code}_${ch}_${book.revision}`,
    sourceId: 'swete-lxx-lowfat',
  });
  if (!docs.length) throw new Error(`No documents in ${book.name} ${ch}.`);
  return docs;
}
