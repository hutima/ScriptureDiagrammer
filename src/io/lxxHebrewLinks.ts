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
 * (`greek`, `greekstrong`), and that tag is the only evidence used.
 *
 * OUTPUT: groups, each with one or more words on BOTH sides and how it was
 * matched, and every other word of both sides as unmatched. Groups hold the words
 * themselves and are in Hebrew order; sort by the first Greek word to read the
 * other way. For an interlinear entry like GNTReader's [English, original words,
 * places], take a group's forms and places from the side wanted and add the
 * unmatched words.
 *
 * LIMITS: the links are approximate. The tags follow another Septuagint edition
 * than Swete's, so a different reading stays unmatched, and some tags are wrong
 * where the two texts differ (Isaiah 53:8). So do pluses, minuses, a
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
}

export type LinkBasis = 'form' | 'strong';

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
const sameForm = (form: string) => plainGreek(form).replace(/ξ/g, 'χ');

/** "G0746", "746a" -> "746". */
const plainStrong = (strong = '') => /\d+/.exec(strong)?.[0].replace(/^0+/, '') ?? '';

/** One Hebrew tag to place: the Greek words wanted, in order, and who wants them. */
interface Wanted {
  hebrew: number[];
  forms: string[];
  strong: string;
}

export function linkVerse(greek: LinkWord[], hebrew: HebrewLinkWord[]): VerseLinks {
  const greekForms = greek.map((w) => sameForm(w.form));
  const greekStrongs = greek.map((w) => plainStrong(w.strong));

  const wanted: Wanted[] = [];
  hebrew.forEach((w, i) => {
    const forms = (w.greek ?? '').split(/\s+/).map(sameForm).filter(Boolean);
    const strong = plainStrong(w.greekStrong);
    if (!forms.length && !strong) return;
    // Neighbouring Hebrew words tagged with the same Greek word share it when the
    // verse has it only once.
    const last = wanted[wanted.length - 1];
    if (last && forms.length === 1 && last.forms.join(' ') === forms[0] && last.hebrew.includes(i - 1)
      && greekForms.filter((f) => f === forms[0]).length === 1) {
      last.hebrew.push(i);
    } else {
      wanted.push({ hebrew: [i], forms, strong });
    }
  });

  /** Index into `wanted` -> first Greek word; and the Greek words already taken. */
  const at = new Map<number, { start: number; length: number; by: LinkBasis }>();
  const taken = new Set<number>();

  /** Greek places where a tag could still go. */
  const candidates = (w: Wanted, by: LinkBasis): number[] => {
    const out: number[] = [];
    if (by === 'form' ? !w.forms.length : !w.strong) return out;
    const length = by === 'form' ? w.forms.length : 1;
    for (let g = 0; g + length <= greek.length; g++) {
      const fits = by === 'form'
        ? w.forms.every((f, k) => greekForms[g + k] === f && !taken.has(g + k))
        : greekStrongs[g] === w.strong && !taken.has(g);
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

  /** A repeated word is clear when its gap holds one of it, wanted by no other tag there. */
  const pairInGaps = (by: LinkBasis): boolean => {
    let changed = false;
    for (const tags of openTags(by).values()) {
      const choice = tags.map((i) => {
        const range = gap(i);
        const inside = range
          ? candidates(wanted[i]!, by).filter((g) => g > range[0] && g < range[1])
          : [];
        return { i, inside };
      });
      for (const { i, inside } of choice) {
        if (inside.length !== 1) continue;
        if (choice.some((o) => o.i !== i && o.inside.includes(inside[0]!))) continue;
        take(i, inside[0]!, by);
        changed = true;
      }
    }
    return changed;
  };

  // Words that occur once come first: they are the anchors the repeated ones need.
  pairEqual('form', true);
  pairEqual('strong', true);
  for (const by of ['form', 'strong'] as const) {
    pairEqual(by, false);
    while (pairInGaps(by));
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
