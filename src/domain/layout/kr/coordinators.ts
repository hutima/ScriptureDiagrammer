import { LAYOUT } from '../constants';
import { measureText, SMALL_FONT } from '../measure';
import type { TextElement } from '../types';
import type { Block, Ctx } from './types';
import { openAtLeft } from './geometry';
import { elementRects } from './packing';
import { eid, line, smallText } from './primitives';
import { childRelations, getNode, nodeText } from '@/domain/model';
import { connectorLabel, wordPos } from './classify';

/**
 * COORDINATOR WORD placement — the conjunctions riding a coordination bar
 * (correlative one-per-member vs per-join) and the vertical room they need.
 */
/** A conjunction to draw, with the ids that make it selectable. */
export interface CoordinatorWord {
  text: string;
  nodeId: string;
  relationId: string;
}

/**
 * Every coordinator word on a coordination node, in relation order — one for a
 * plain "A καὶ B", but TWO (or more) for a correlative pairing (μέν…δέ, οὐ…ἀλλά,
 * both…and). Leedy stacks a correlative pair in the single conjunction slot,
 * top-with-top, to mark the intensified union.
 */
export function coordinatorTexts(
  ctx: Ctx,
  nodeId: string,
): CoordinatorWord[] {
  return childRelations(ctx.doc.syntax, nodeId)
    .filter((r) => r.type === 'coordinator')
    .map((r) => ({
      text: nodeText(ctx.doc, getNode(ctx.doc.syntax, r.dependentId)!) || '',
      nodeId: r.dependentId,
      relationId: r.id,
    }))
    .filter((c) => c.text);
}

/**
 * {@link coordinatorTexts} for a construction that DRAWS them: the words are
 * marked `seen`, so whoever lays the members out knows they are spoken for. A
 * coordinator nobody claims — the καί of "καὶ ὡς", a conjunction on a word with
 * no fork of its own — is still unseen when its head is laid out, and hangs
 * beneath that head as an ordinary slant instead of vanishing. One with modifiers
 * of its own ("οὐ μόνον") is left for the head too: a bar carries single words.
 */
export function claimCoordinators(
  ctx: Ctx,
  nodeId: string,
  seen: Set<string>,
): CoordinatorWord[] {
  const mine = coordinatorTexts(ctx, nodeId).filter(
    (c) => !seen.has(c.nodeId) && !childRelations(ctx.doc.syntax, c.nodeId).length,
  );
  mine.forEach((c) => seen.add(c.nodeId));
  return mine;
}

/** Whether a conjunct's connector label joins it on (καί, ἤ, ἀλλά — whatever the
 *  source tags them as) rather than making the clause a noun, as an article does. */
function labelJoins(ctx: Ctx, rel: { dependentId: string; label?: string; labelNodeId?: string }): boolean {
  if (!connectorLabel(ctx, rel) || !rel.labelNodeId) return false;
  const pos = wordPos(ctx, rel.labelNodeId);
  return pos !== 'article' && pos !== 'pronoun';
}

/**
 * The conjunctions joining one conjunct to its coordination: those parsed onto
 * the conjunct itself, and — for a clause conjunct, whose καί the source files
 * as the clause's introducing word — its connector label.
 */
export function claimJoiners(
  ctx: Ctx,
  rel: { id: string; dependentId: string; label?: string; labelNodeId?: string },
  seen: Set<string>,
): CoordinatorWord[] {
  const own = claimCoordinators(ctx, rel.dependentId, seen);
  return labelJoins(ctx, rel) ? [{ text: rel.label!, nodeId: rel.labelNodeId!, relationId: rel.id }, ...own] : own;
}

/**
 * Lay out one member of a fork. A connector label that is NOT the joining
 * conjunction (the article of a substantival clause) is written over the member,
 * because a fork's arm has no connector for it to ride.
 */
export function layoutMember(
  ctx: Ctx,
  rel: { id: string; dependentId: string; label?: string; labelNodeId?: string },
  seen: Set<string>,
): Block {
  const block = ctx.layoutNode(ctx, rel.dependentId, seen);
  // Inset past the fork's bar, whose conjunction marks stand over this corner.
  return labelJoins(ctx, rel) ? block : withConnectorLabel(ctx, rel, block, LAYOUT.smallFontSize + 3);
}

/**
 * Write a relation's connector label (a substantivizing article, ὅτι, ἕως …)
 * over the LEFT end of its clause on a short dotted stem — the same home an
 * introductory particle has — for slots whose connector is not free to carry it
 * (a preposition's slant, an infinitive's diagonal, a fork arm).
 */
export function withConnectorLabel(
  ctx: Ctx,
  rel: { id: string; dependentId: string; label?: string; labelNodeId?: string },
  laid: Block,
  inset = 0,
): Block {
  const label = connectorLabel(ctx, rel);
  if (!label || !laid.elements.length) return laid;
  const block = openAtLeft(laid);
  const x = inset;
  const right = x + 4 + measureText(label, SMALL_FONT);
  // Clear whatever already stands over the label's own columns, no more.
  const tops = elementRects(block.elements)
    .filter((r) => r.x1 > x - 2 && r.x0 < right + 2)
    .map((r) => r.y0);
  const y = Math.min(-LAYOUT.dividerUp, ...tops) - 6;
  return {
    ...block,
    width: Math.max(block.width, right),
    elements: [
      ...block.elements,
      line(eid(), x, 0, x, y - LAYOUT.smallFontSize * 0.7, 'dotted', 'stem', undefined, rel.id),
      smallText(eid(), x + 4, y, label, 'start', rel.id, rel.labelNodeId),
    ],
  };
}

/**
 * Vertical breathing room a coordinator riding a coordination bar needs between
 * the two members it joins: its own upright length (it is written rotated, so its
 * text WIDTH becomes a vertical extent) plus a small pad above and below, and the
 * lower member's text rises a line above its baseline — so reserve that too. Used
 * both to size the inter-member gap and (via `coordinatorMarks`) to place the word
 * dead-centre in the resulting clear band.
 */
const COORD_PAD = 5;
function coordinatorSpan(text: string): number {
  return measureText(text, SMALL_FONT) + LAYOUT.fontSize + COORD_PAD * 2;
}

/**
 * Place the coordinator words that ride a vertical coordination bar at `barX`.
 * `baselines` are the member baseline y's (ascending) in the bar's own coordinate
 * space. Two shapes:
 *
 *   - CORRELATIVE (one coordinator per member — μέν…δέ, οὐ…ἀλλά): each rides the
 *     bar at its OWN member's baseline, top-with-top, marking the intensified union.
 *   - PER-JOIN ("A οὐδέ B ἀλλά C" — one coordinator per join, or a lone "and" in
 *     "A, B and C"): each marks the JOIN between two consecutive members and rides
 *     the VISUAL middle of the gap — centred between the upper member's baseline
 *     (the line) and the lower member's text top, NOT the raw baseline midpoint —
 *     so it sits in the clear band and never overlaps either word.
 *
 * Coordinators map to the LAST joins when there are fewer of them than joins, so a
 * single conjunction in an asyndetic list ("A, B and C") lands in the final gap.
 *
 * `open` — which side of the bar a FORK opens toward (the side the arms fan out
 * to, away from the converging prongs). When given, and exactly ONE per-join mark
 * is drawn, the mark's text BASELINE is anchored ON the bar itself (`x = barX`;
 * the caller passes the RAW bar x in this mode) with its glyph bodies extending
 * into the open side: rotate +90 for a right-opening fork (the word reads
 * top-to-bottom, glyph bottoms resting on the line), the usual −90 for a
 * left-opening one — mirroring how the clause-spine marks rest on their bar.
 * Correlative and multi-mark placements ignore `open` entirely and keep the
 * legacy rotation (−90) at the x the caller passed — correlative stacks in the
 * throat at the member corners, per-join marks on the open side of the bar,
 * clear of the fan arms sweeping the throat (see the fork call sites).
 *
 * `gapTops` — where the gap BELOW each member starts, when that is not its
 * baseline: a member that is itself a spine has further baselines under its
 * first, and a mark centred from the first would land on one of them.
 */
export function coordinatorMarks(
  coords: { text: string; nodeId: string }[],
  baselines: number[],
  barX: number,
  open?: 'left' | 'right',
  gapTops: number[] = baselines,
): TextElement[] {
  const n = baselines.length;
  // A lone per-join fork mark rests its baseline ON the bar (see above). No
  // perpendicular nudge: the anchor sits exactly at barX, matching the approved
  // clause-spine treatment — the ~3px small-font descent over the dashed bar
  // reads fine there too.
  const correlative = coords.length >= 2 && coords.length === n;
  const rotate = open === 'right' && !correlative && coords.length === 1 ? 90 : -90;
  const mark = (y: number, text: string, nodeId?: string): TextElement => ({
    kind: 'text', id: eid(), x: barX, y, text, anchor: 'middle', small: true, rotate, nodeId,
  });
  if (correlative) {
    // Correlative: top-with-top at each member's own baseline.
    return coords.map((c, i) => mark(baselines[Math.min(i, n - 1)]!, c.text, c.nodeId));
  }
  const joins = Math.max(1, n - 1);
  return coords.map((c, i) => {
    const j = Math.max(0, Math.min(joins - 1, joins - coords.length + i));
    const upper = gapTops[j]!;
    const lower = baselines[Math.min(j + 1, n - 1)]!;
    // Visual middle of the gap: between the upper member's baseline (the line) and
    // the top of the lower member's text (a font-size above its baseline).
    return mark((upper + lower - LAYOUT.fontSize) / 2, c.text, c.nodeId);
  });
}

/**
 * Per-join vertical clearance the coordinators need between consecutive members,
 * indexed by join (member i → i+1). A correlative set rides member baselines and
 * needs none. Callers Math.max this into their inter-member gap so a long
 * conjunction sits clear of the words above and below instead of overlapping them.
 */
export function reserveJoinSpans(
  coords: { text: string }[],
  memberCount: number,
  correlative: boolean,
): number[] {
  const spans = new Array(Math.max(0, memberCount - 1)).fill(0);
  if (correlative || memberCount < 2) return spans;
  const joins = memberCount - 1;
  coords.forEach((c, i) => {
    const j = Math.max(0, Math.min(joins - 1, joins - coords.length + i));
    spans[j] = Math.max(spans[j], coordinatorSpan(c.text));
  });
  return spans;
}
