import table from './bsbVersification.json';

/**
 * The bundled BSB Old Testament (`public/parallel/bsb/ot`) is numbered as the
 * Hebrew. This takes an English-numbered verse to its "chapter.verse" keys
 * there. The table is built by scripts/build-bsb-versification.py.
 */
export function bsbHebrewKeys(code: string, chapter: number, verse: number): string[] {
  for (const item of (table as Record<string, string>)[code]?.split(' ') ?? []) {
    const [span, targets] = item.split('=') as [string, string];
    const [from, last] = span.split('-') as [string, string?];
    const [c, first] = from.split('.').map(Number) as [number, number];
    if (c !== chapter || verse < first || verse > Number(last ?? first)) continue;
    return targets.split('+').map((target) => {
      const [tc, tv] = target.split('.').map(Number) as [number, number];
      return `${tc}.${tv + verse - first}`;
    });
  }
  return [`${chapter}.${verse}`];
}
