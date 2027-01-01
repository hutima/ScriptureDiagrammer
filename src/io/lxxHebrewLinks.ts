/**
 * Links the words of a Septuagint verse to the words of its Hebrew counterpart.
 *
 * PORTABLE: this file imports nothing, so GNTReader can take it as it is (as this
 * app takes GNTReader's `lxxVerseMap.ts`). Each app keeps its own small adapter;
 * here that is `sweteLinks.ts`.
 *
 * INPUT: the words of one or more Greek verses and of the Hebrew verses they
 * answer to, each list in text order. The caller pairs the verses (Greek and
 * Hebrew numbers often differ). Word ids come from the source data, so they mean
 * the same in every app: the MACULA `xml:id` for Hebrew, and work, verse
 * reference and place ("001.1:2!5") for Swete. `place` counts from 1 in the
 * word's own verse, over the whole verse and not just the sentence shown.
 * MACULA tags most Hebrew words with the Septuagint word that renders them
 * (`greek`, `greekstrong`), and those tags are the only evidence used.
 *
 * USE: first `correctTags` on each verse, which repairs slipped tags (it needs
 * `kind` and `written`); then `linkLexicon` over the chapter, so that words MACULA
 * left untagged can be matched by how the same word is tagged elsewhere; then
 * `linkVerse` with that lexicon. `linkVerse` also works alone.
 *
 * OUTPUT: groups, each with one or more words on BOTH sides and how it was
 * matched, and every other word of both sides as unmatched. Groups hold the words
 * themselves and are in Hebrew order; a Greek article with no Hebrew of its own
 * is in its noun's group; sort by the first Greek word to read the
 * other way. For an interlinear entry like GNTReader's [English, original words,
 * places], take a group's forms and places from the side wanted and add the
 * unmatched words.
 *
 * LIMITS: the links are approximate. The tags follow another Septuagint edition
 * than Swete's, so a different reading stays unmatched, and a few wrong tags
 * remain where the two texts differ. So do pluses, minuses, a
 * different underlying Hebrew, and a repeated word (καί, the article) whose
 * partner is not clear: a word is left out rather than guessed. Repeated words
 * that occur equally often on both sides are paired in order, which is wrong where
 * the Greek drops one and adds another.
 */

export interface LinkWord {
  id: string;
  /** The word's own verse, as its edition numbers it. */
  verse: string;
  /** Place in that verse, counted from 1. */
  place: number;
  form: string;
  strong?: string;
}

export interface HebrewLinkWord extends LinkWord {
  /** The Septuagint form MACULA gives for the word; rarely several words. */
  greek?: string;
  /** Its Strong's number. */
  greekStrong?: string;
  /** MACULA's `class` ("noun", "prep", "suffix"…). */
  kind?: string;
  /** Which written word it is part of: the number ending MACULA's `ref`. */
  written?: string;
}

/** What a link rests on: the tagged form, its Strong's number, or the lexicon. */
export type LinkBasis = 'form' | 'strong' | 'lexicon';

/** Hebrew word -> the Strong's numbers of the Greek words that usually render it. */
export type LinkLexicon = Map<string, Set<string>>;

export interface LinkGroup {
  greek: LinkWord[];
  hebrew: HebrewLinkWord[];
  by: LinkBasis;
}

export interface VerseLinks {
  groups: LinkGroup[];
  unmatchedGreek: LinkWord[];
  unmatchedHebrew: HebrewLinkWord[];
}

/** "Οὐρανὸν," -> "ουρανον": accents, breathings, case and punctuation do not count. */
export function plainGreek(form: string): string {
  return form.normalize('NFD').toLowerCase().replace(/ς/g, 'σ').replace(/[^\p{L}]/gu, '');
}

/** MACULA's tags have χ and ξ exchanged ("ἀρξῇ" for ἀρχῇ), so the two count as one letter. */
/** Swete also keeps spellings the tags do not: ἴδεν for εἶδεν, Σειών for Σιων. */
const sameForm = (form: string) => plainGreek(form).replace(/ξ/g, 'χ').replace(/ει/g, 'ι');

/** "G0746", "746a" -> "746". */
const plainStrong = (strong = '') => /\d+/.exec(strong)?.[0].replace(/^0+/, '') ?? '';

type Kind = 'article' | 'conjunction' | 'preposition' | 'pronoun' | 'content';
/** Greek function words by Strong's number; every other word is "content". */
const GREEK_KINDS = new Map<string, Kind>([
  ['3588', 'article'],
  ...['2532', '1161', '1063', '3767'].map((n) => [n, 'conjunction'] as const),
  ...('1722 1519 1537 575 1909 4314 1223 2596 3326 4012 5259 5228 3844 473 4253 4862')
    .split(' ').map((n) => [n, 'preposition'] as const),
  ...('846 1473 1691 1698 3165 3427 3450 2249 2248 2254 2257 4771 4571 4671 4675 5210 5209 5213 5216 1438 '
    + '1699 2251 4674 5212')
    .split(' ').map((n) => [n, 'pronoun'] as const),
]);
const HEBREW_KINDS: Record<string, Kind | undefined> = {
  art: 'article', cj: 'conjunction', prep: 'preposition', suffix: 'pronoun', pron: 'pronoun',
  noun: 'content', verb: 'content', adj: 'content', num: 'content',
};
/** What a tag may still be on a part of another kind; anything else there is a slip. */
const CAN_RENDER: Record<Kind, Kind[]> = {
  article: ['article', 'preposition', 'pronoun', 'content'],
  conjunction: ['conjunction', 'content'],
  preposition: ['preposition', 'article', 'conjunction', 'content'],
  pronoun: ['pronoun', 'content'],
  content: ['content', 'preposition', 'pronoun'],
};

/**
 * Corrects slipped tags. Where a Hebrew word is written with a prefix or suffix,
 * MACULA often gives its Greek words to the wrong parts: in "his mouth" (Isaiah
 * 53:7) "mouth" has τὸ and "his" has στόμα. Within one written word a tag moves to
 * the part of its own kind when that part has no such tag; a tag left on a word
 * it cannot render (an article on a noun, a verb on a suffix) is dropped. Words without `kind` are kept.
 */
export function correctTags(words: HebrewLinkWord[]): HebrewLinkWord[] {
  const out = words.map((w) => ({ ...w }));
  const greekKind = (w: HebrewLinkWord): Kind | undefined => {
    const strong = plainStrong(w.greekStrong);
    return strong ? GREEK_KINDS.get(strong) ?? 'content' : undefined;
  };
  for (let from = 0; from < out.length;) {
    let to = from + 1;
    while (to < out.length && out[from]!.written && out[to]!.written === out[from]!.written
      && out[to]!.verse === out[from]!.verse) to++;
    const parts = out.slice(from, to);
    from = to;
    const kinds = parts.map((w) => HEBREW_KINDS[w.kind ?? '']);
    const tags = parts.map((w) => ({ greek: w.greek, greekStrong: w.greekStrong, kind: greekKind(w) }));
    const placed = new Map<number, number>();
    const moved = new Set<number>();
    tags.forEach((tag, i) => {
      if (!tag.kind || !kinds[i] || tag.kind === kinds[i]) return;
      const home = kinds.findIndex((k, j) => k === tag.kind && tags[j]!.kind !== k && !placed.has(j));
      if (home < 0) return;
      placed.set(home, i);
      moved.add(i);
    });
    parts.forEach((w, i) => {
      const source = placed.get(i) ?? (moved.has(i) ? -1 : i);
      const tag = tags[source];
      // A suffix, unlike a word standing by itself, is never a noun or verb.
      const suffix = i > 0 && kinds[i] === 'pronoun';
      const fits = tag?.kind && (!kinds[i] || CAN_RENDER[kinds[i]!].includes(tag.kind))
        && !(suffix && tag.kind !== 'pronoun');
      w.greek = fits || (tag && !tag.kind && !suffix) ? tag!.greek : undefined;
      w.greekStrong = fits ? tag!.greekStrong : undefined;
    });
  }
  return out;
}

/** A Hebrew word for the lexicon: its Strong's number, or its consonants. */
const hebrewKey = (w: HebrewLinkWord) =>
  w.strong || w.form.normalize('NFD').replace(/[^\u05d0-\u05ea]/g, '');

/**
 * What the tags of a longer stretch (a chapter or more) say renders each Hebrew
 * word, for the words MACULA left untagged. A rendering seen once, or in under a
 * tenth of the word's tags, is not counted: it may be a wrong tag.
 */
export function linkLexicon(words: Iterable<HebrewLinkWord>): LinkLexicon {
  const seen = new Map<string, Map<string, number>>();
  for (const w of words) {
    const strong = plainStrong(w.greekStrong);
    const key = hebrewKey(w);
    if (!strong || !key) continue;
    const counts = seen.get(key) ?? new Map<string, number>();
    seen.set(key, counts.set(strong, (counts.get(strong) ?? 0) + 1));
  }
  const lexicon: LinkLexicon = new Map();
  for (const [key, counts] of seen) {
    const all = [...counts.values()].reduce((a, b) => a + b, 0);
    lexicon.set(key, new Set([...counts].filter(([, n]) => n > 1 && n * 10 >= all).map(([strong]) => strong)));
  }
  return lexicon;
}

/** Words that can follow an article without being what it belongs to. */
const NOT_AFTER_ARTICLE = new Set(('ο η το οι αι τα του τησ των τω τη τοισ ταισ τον την τουσ τασ '
  + 'δε γαρ μεν τε ουν και εν εισ εκ εξ απο απ επι επ εφ προσ δια δι κατα κατ καθ μετα μετ μεθ περι υπο υπ υφ '
  + 'υπερ παρα παρ αντι προ συν ου ουκ ουχ μη').split(' '));
const ARTICLE = '3588';

/** One Hebrew tag to place: the Greek words wanted, in order, and who wants them. */
interface Wanted {
  hebrew: number[];
  forms: string[];
  strong: string;
  /** Renderings from the lexicon. */
  usual?: Set<string>;
}

export function linkVerse(greek: LinkWord[], hebrew: HebrewLinkWord[], lexicon?: LinkLexicon): VerseLinks {
  const greekForms = greek.map((w) => sameForm(w.form));
  const greekStrongs = greek.map((w) => plainStrong(w.strong));

  const wanted: Wanted[] = [];
  hebrew.forEach((w, i) => {
    const forms = (w.greek ?? '').split(/\s+/).map(sameForm).filter(Boolean);
    const strong = plainStrong(w.greekStrong);
    const usual = lexicon?.get(hebrewKey(w));
    if (!forms.length && !strong && !usual?.size) return;
    // Neighbouring Hebrew words tagged with the same Greek word share it when the
    // verse has it only once.
    const last = wanted[wanted.length - 1];
    if (last && forms.length === 1 && last.forms.join(' ') === forms[0] && last.hebrew.includes(i - 1)
      && greekForms.filter((f) => f === forms[0]).length === 1) {
      last.hebrew.push(i);
    } else {
      wanted.push({ hebrew: [i], forms, strong, usual });
    }
  });

  /** Index into `wanted` -> first Greek word; and the Greek words already taken. */
  const at = new Map<number, { start: number; length: number; by: LinkBasis }>();
  const taken = new Set<number>();

  /** Greek places where a tag could still go. */
  const candidates = (w: Wanted, by: LinkBasis): number[] => {
    const length = by === 'form' ? w.forms.length : 1;
    const out: number[] = [];
    for (let g = 0; length && g + length <= greek.length; g++) {
      const fits = by === 'form'
        ? w.forms.every((f, k) => greekForms[g + k] === f && !taken.has(g + k))
        : !taken.has(g) && !!greekStrongs[g]
          && (by === 'strong' ? greekStrongs[g] === w.strong : !!w.usual?.has(greekStrongs[g]!));
      if (fits) out.push(g);
    }
    return out;
  };
  const take = (i: number, start: number, by: LinkBasis) => {
    const length = by === 'form' ? wanted[i]!.forms.length : 1;
    at.set(i, { start, length, by });
    for (let k = 0; k < length; k++) taken.add(start + k);
  };
  const keyOf = (w: Wanted, by: LinkBasis) => (by === 'form' ? w.forms.join(' ') : w.strong);
  const openTags = (by: LinkBasis) => {
    const byKey = new Map<string, number[]>();
    wanted.forEach((w, i) => {
      const key = keyOf(w, by);
      if (key && !at.has(i)) byKey.set(key, [...(byKey.get(key) ?? []), i]);
    });
    return byKey;
  };

  /** Words wanted exactly as often as they occur: pair them in order. */
  const pairEqual = (by: LinkBasis, onlySingle: boolean) => {
    for (const tags of openTags(by).values()) {
      const places = candidates(wanted[tags[0]!]!, by);
      if (places.length !== tags.length || (onlySingle && tags.length > 1)) continue;
      tags.forEach((i, n) => take(i, places[n]!, by));
    }
  };

  /** The Greek gap a tag falls in, between its nearest linked neighbours. */
  const gap = (i: number): [number, number] | null => {
    let from = -1;
    let to = greek.length;
    for (let k = i - 1; k >= 0; k--) {
      const hit = at.get(k);
      if (hit) { from = hit.start + hit.length - 1; break; }
    }
    for (let k = i + 1; k < wanted.length; k++) {
      const hit = at.get(k);
      if (hit) { to = hit.start; break; }
    }
    return from < to ? [from, to] : null;
  };

  /** Takes each place that only one tag claims, when the tag claims only that one. */
  const takeClear = (by: LinkBasis, claims: (i: number, places: number[]) => number[]): boolean => {
    const choice = wanted.flatMap((w, i) => (at.has(i) ? [] : [{ i, places: claims(i, candidates(w, by)) }]));
    const claimed = new Map<number, number>();
    for (const { places } of choice) for (const g of places) claimed.set(g, (claimed.get(g) ?? 0) + 1);
    let changed = false;
    for (const { i, places } of choice) {
      if (places.length !== 1 || claimed.get(places[0]!) !== 1) continue;
      const length = by === 'form' ? wanted[i]!.forms.length : 1;
      if (Array.from({ length }, (_, k) => places[0]! + k).some((g) => taken.has(g))) continue;
      take(i, places[0]!, by);
      changed = true;
    }
    return changed;
  };
  /** A repeated word is clear when its gap holds one of it, wanted by no other tag there. */
  const pairInGaps = (by: LinkBasis) => takeClear(by, (i, places) => {
    const range = gap(i);
    return range ? places.filter((g) => g > range[0] && g < range[1]) : [];
  });
  /** It is also clear when it touches the same linked word in both texts. */
  const pairTouching = (by: LinkBasis) => takeClear(by, (i, places) => {
    const before = at.get(i - 1);
    const after = at.get(i + 1);
    const here = wanted[i]!.hebrew;
    const touches = (near: number, step: number) =>
      wanted[near]?.hebrew.includes(step < 0 ? here[0]! - 1 : here[here.length - 1]! + 1);
    const length = by === 'form' ? wanted[i]!.forms.length : 1;
    return places.filter((g) =>
      (before && touches(i - 1, -1) && before.start + before.length === g)
      || (after && touches(i + 1, 1) && after.start === g + length));
  });

  // Words that occur once come first: they are the anchors the repeated ones need.
  pairEqual('form', true);
  pairEqual('strong', true);
  for (const by of ['form', 'strong'] as const) {
    pairEqual(by, false);
    while (pairInGaps(by) || pairTouching(by));
  }
  while (pairInGaps('lexicon') || pairTouching('lexicon'));

  // Greek often has an article where Hebrew has none: it goes with its noun.
  for (const hit of at.values()) {
    const g = hit.start - 1;
    if (greekStrongs[g] !== ARTICLE || taken.has(g) || NOT_AFTER_ARTICLE.has(greekForms[hit.start]!)) continue;
    taken.add(g);
    hit.start -= 1;
    hit.length += 1;
  }

  const groups: LinkGroup[] = [];
  const used = new Set<number>();
  for (const [i, hit] of [...at].sort(([a], [b]) => a - b)) {
    const members = wanted[i]!.hebrew;
    members.forEach((m) => used.add(m));
    groups.push({
      greek: greek.slice(hit.start, hit.start + hit.length),
      hebrew: members.map((m) => hebrew[m]!),
      by: hit.by,
    });
  }
  return {
    groups,
    unmatchedGreek: greek.filter((_, g) => !taken.has(g)),
    unmatchedHebrew: hebrew.filter((_, h) => !used.has(h)),
  };
}
