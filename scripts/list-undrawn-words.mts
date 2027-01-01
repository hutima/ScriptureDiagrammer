/**
 * list-undrawn-words — find words that a diagram leaves out, grouped by how the
 * lost material is attached (the layout's blind spot).
 *
 *   npm run undrawn -- <file-or-directory of Lowfat XML> [options]
 *
 *   --mode=phrase-block   another visualization (default kellogg-reed)
 *   --edition=nestle      Nestle1904 Lowfat (default sblgnt)
 *   --edition=hebrew      WLC (macula-hebrew) Lowfat
 *   --examples=5          sentences listed per cause (default 3)
 *   --json=out.json       every undrawn node, machine-readable
 *
 * Exits 1 when anything is undrawn or drawn twice.
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { Window } from 'happy-dom';

/** The converters need a DOMParser in Node. One window per file: happy-dom keeps
 *  every parsed tree alive until its window closes, and 27 books exhaust the heap. */
const openWindow = (): Window => {
  const win = new Window();
  // @ts-expect-error — happy-dom's parser stands in for the browser's.
  globalThis.DOMParser = win.DOMParser;
  return win;
};

const { greekDialect, lowfatToDocuments, sblgntDialect } = await import('../src/io/lowfat.ts');
const { maculaHebrewToDocuments } = await import('../src/io/macula-hebrew.ts');
const { layoutForMode } = await import('../src/domain/layout/index.ts');
const { undrawnNodes, repeatedNodes } = await import('../tests/helpers/undrawnWords.ts');

const args = process.argv.slice(2).filter((a) => a !== '--');
const opt = (name: string, fallback: string): string =>
  args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const paths = args.filter((a) => !a.startsWith('--'));
if (!paths.length) {
  console.error('usage: npm run undrawn -- <file-or-directory> [--mode=…] [--edition=sblgnt|nestle|hebrew]');
  process.exit(2);
}
const mode = opt('mode', 'kellogg-reed') as Parameters<typeof layoutForMode>[0];
const edition = opt('edition', 'sblgnt');
const examples = Number(opt('examples', '3'));

const files = paths.flatMap((p) =>
  statSync(p).isDirectory()
    ? readdirSync(p).filter((f) => f.endsWith('.xml')).sort().map((f) => join(p, f))
    : [p],
);

const convert = (file: string) => {
  const xml = readFileSync(file, 'utf8');
  const book = basename(file, '.xml').replace(/^\d+-/, '');
  if (edition === 'hebrew') return maculaHebrewToDocuments(xml, { book });
  return edition === 'nestle'
    ? lowfatToDocuments(xml, { book, dialect: greekDialect })
    : lowfatToDocuments(xml, { book, dialect: sblgntDialect, docIdPrefix: 'sblgnt' });
};

let sentences = 0;
let short = 0;
const rows: { doc: string; title: string; nodeId: string; text: string; lostAt: string; cause: string }[] = [];
const repeats: string[] = [];
for (const file of files) {
  const win = openWindow();
  for (const doc of convert(file)) {
    sentences++;
    const layout = layoutForMode(mode, doc, doc.layoutHints);
    const lost = undrawnNodes(doc, layout);
    if (lost.length) short++;
    rows.push(...lost.map((l) => ({ doc: doc.id, title: doc.title, ...l })));
    repeats.push(...repeatedNodes(doc, layout).map((id) => `${doc.id} ${doc.title}: ${id}`));
  }
  await win.happyDOM.close();
}

const causes = new Map<string, typeof rows>();
for (const r of rows) causes.set(r.cause, [...(causes.get(r.cause) ?? []), r]);
console.log(`${mode}: ${rows.length} undrawn words in ${short} of ${sentences} sentences; ${repeats.length} words drawn twice`);
for (const [cause, list] of [...causes].sort((a, b) => b[1].length - a[1].length)) {
  console.log(`\n${list.length} words · ${cause}`);
  for (const title of [...new Set(list.map((r) => r.title))].slice(0, examples)) {
    const here = list.filter((r) => r.title === title);
    console.log(`   ${here[0]!.doc} ${title}: ${here.map((r) => r.text).join(' ')}`);
  }
}
if (repeats.length) console.log(`\nDrawn twice:\n${repeats.slice(0, 40).map((r) => `   ${r}`).join('\n')}`);
if (opt('json', '')) writeFileSync(opt('json', ''), JSON.stringify(rows, null, 1));
process.exitCode = rows.length || repeats.length ? 1 : 0;
