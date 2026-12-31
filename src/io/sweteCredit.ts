import type { KrDocument } from '@/domain/schema';
import { sourceOfDoc } from './sources';

/** Attribution that travels with exports of the Septuagint data (CC BY-SA 4.0). */
export const SWETE_CREDIT = [
  'Septuagint: Swete text (First1KGreek, CC BY-SA 4.0) and others; provisional machine analysis.',
  'https://github.com/hutima/GNTReader/blob/main/docs/data-sources-and-licenses.md',
];

export function creditFor(doc: KrDocument): string[] | undefined {
  return sourceOfDoc(doc) === 'swete-lxx-lowfat' ? SWETE_CREDIT : undefined;
}

const CREDIT_WIDTH = 500;
const CREDIT_HEIGHT = 32;

/** The exported picture's size once the credit lines are added. */
export function creditedSize(doc: KrDocument, width: number, height: number) {
  return creditFor(doc)
    ? { width: Math.max(width, CREDIT_WIDTH), height: height + CREDIT_HEIGHT }
    : { width, height };
}

/** Write the credit under a standalone diagram SVG. */
export function addCredit(doc: KrDocument, svg: string, width: number, height: number): string {
  const lines = creditFor(doc);
  if (!lines) return svg;
  const size = creditedSize(doc, width, height);
  const n = (value: number) => Math.round(value * 100) / 100;
  const text = lines
    .map((line, i) => `<text x="8" y="${n(height + 14 + i * 12)}" font-size="10" fill="#666">${line}</text>`)
    .join('');
  return svg
    .replace(/<svg([^>]*?) width="[^"]*" height="[^"]*" viewBox="[^"]*"/, `<svg$1 width="${n(size.width)}" height="${n(size.height)}" viewBox="0 0 ${n(size.width)} ${n(size.height)}"`)
    .replace('</svg>', `<rect x="0" y="${n(height)}" width="${n(size.width)}" height="${size.height - height}" fill="#fff" />${text}</svg>`);
}
