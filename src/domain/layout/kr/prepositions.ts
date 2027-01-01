import type { Relation, SyntacticRole } from '@/domain/schema';
import { childRelations, getNode, getRelation, nodeText } from '@/domain/model';
import { LAYOUT } from '../constants';
import { measureText, SMALL_FONT } from '../measure';
import type { DiagramElement } from '../types';
import {
  connectorLabel,
  isDiagonalCoordination,
  isDiagonalModifier,
  isInfinitival,
  ppConjunctRels,
  prepObjectId,
  prepObjectOf,
  subtreeMinIndex,
} from './classify';
import {
  claimCoordinators,
  claimJoiners,
  coordinatorMarks,
  layoutMember,
  reserveJoinSpans,
  withConnectorLabel,
  type CoordinatorWord,
} from './coordinators';
import { drawDiagonalCoordination, drawDiagonalModifier } from './diagonal';
import { SLANT_ANGLE, blockAscent, diagonalDepth, diagonalText, openAtLeft, pedestalRoom, slantRun } from './geometry';
import { drawInfinitive } from './infinitives';
import { eid, line, smallText, translate, wordsInRow } from './primitives';
import type { Ctx } from './types';

/**
 * PREPOSITIONAL PHRASE drawing — the preposition written on the slant, its
 * object on a baseline below, coordinated objects sharing one preposition,
 * and side-by-side coordinated PPs bridged by the dashed coordinator bar.
 */
/**
 * Draw ONE prepositional phrase hanging from (`attachX`, 0): the preposition
 * written along a standard-angle slant down to its object's own horizontal
 * baseline. A BARE conjunct on the preposition node (one with no preposition of
 * its own — "in heaven and earth" as one shared preposition) is a coordinated
 * OBJECT: each further object forks off the slant's foot onto its own baseline
 * below, the coordinator riding the dashed bar between them. Words that modify the
 * PHRASE rather than its object (the substantivizing τούς of "τοὺς ἐν Βηθλεέμ",
 * the ἔτι of "ἔτι ἐκ κοιλίας", a phrase or appositive hung on the preposition)
 * hang from a shelf off the slant — see `drawPhraseModifiers`. Returns the
 * rightmost x reached, the lowest y, and the slant's bottom (`oTop`, the head
 * object's baseline) so callers can align a coordinator bar.
 */
export function drawPp(
  ctx: Ctx,
  prepNodeId: string,
  objId: string,
  relId: string,
  attachX: number,
  topY: number,
  seen: Set<string>,
  out: DiagramElement[],
): { right: number; bottom: number; oTop: number } {
  const children = childRelations(ctx.doc.syntax, prepNodeId);
  const objRel = children.find((r) => r.dependentId === objId);
  const objBlock = ctx.layoutNode(ctx, objId, seen);
  const block = openAtLeft(objRel ? withConnectorLabel(ctx, objRel, objBlock) : objBlock);
  const prep = nodeText(ctx.doc, getNode(ctx.doc.syntax, prepNodeId)!) || '';
  // The preposition rides the slant, so the slant must be long enough to carry it
  // without the text overhanging the ends onto neighbouring rows — a real problem
  // for long English glosses ("according to", "the [One who]"). Lengthen the drop
  // to fit the text when needed; a short Greek preposition keeps the old geometry.
  // Also drop by the object's ascent so a COORDINATED object (whose upper conjunct
  // rises above its baseline) doesn't land back on the head line.
  const textDrop = (measureText(prep) + LAYOUT.fontSize) * Math.sin(SLANT_ANGLE);
  // The preposition's own conjunctions, unless a PP-level coordination this phrase
  // belongs to has already claimed them for its joins.
  const own = claimCoordinators(ctx, prepNodeId, seen);
  // Everything on the preposition that is neither its object nor a member of a
  // coordination. Light words hang between the shelf and the object, which drops
  // to make room; the rest follow to the right of the object, past its width.
  const modifiers = children.filter(
    (r) => r.dependentId !== objId && r.type !== 'conjunct' && !seen.has(r.dependentId),
  );
  const isLight = (r: Relation) =>
    isDiagonalModifier(ctx, r.dependentId) || isDiagonalCoordination(ctx, r.dependentId);
  const shelfY = Math.max(textDrop, LAYOUT.slantDrop * ctx.vScale + LAYOUT.fontSize * 0.8);
  const shelfX = attachX + slantRun(shelfY);
  const hang = (rels: Relation[], from: number) => drawPhraseModifiers(ctx, rels, shelfX, shelfY, from, seen, out);
  const light = hang(modifiers.filter(isLight), shelfX + LAYOUT.dependentGap);
  const oTop = Math.max(
    topY + blockAscent(block),
    textDrop,
    modifiers.length ? Math.max(shelfY + LAYOUT.dividerDown, light.bottom) + blockAscent(block) : 0,
  );
  const endX = attachX + slantRun(oTop);
  // The slant's foot meets the LEFT end of the object's line; aiming for the verb
  // column of a coordination of clauses would spread them left, under the slant
  // and over the previous sibling.
  const objX = endX;
  out.push(...translate(block, objX, oTop));
  out.push(line(eid(), attachX, 0, endX, oTop, 'solid', 'slant', undefined, relId));
  // With a shelf, the preposition keeps to the part of the slant above it.
  const textY = modifiers.length ? shelfY : oTop;
  const textX = attachX + slantRun(textY);
  out.push(diagonalText(prep, attachX, 0, textX, textY, relId, prepNodeId));
  let right = Math.max(objX + block.width, light.right);
  let bottom = Math.max(oTop + block.height, diagonalDepth(attachX, 0, textX, textY, prep), light.bottom);

  // Bare-noun conjuncts on the preposition node: coordinated objects sharing the
  // one preposition. (A conjunct carrying its OWN preposition is a coordinate PP
  // and is drawn by drawPpCoordination instead — see `ppConjunctRels`.)
  const bareConjRels = children
    .filter((r) => r.type === 'conjunct' && !prepObjectOf(ctx, r.dependentId))
    .sort((a, b) => subtreeMinIndex(ctx, a.dependentId) - subtreeMinIndex(ctx, b.dependentId));
  // A word introducing the phrase (the ὡς of "ὡς ἐν τῷ παραπικρασμῷ") leads it.
  const rel = getRelation(ctx.doc.syntax, relId);
  const intro = rel && connectorLabel(ctx, rel);
  const lead: CoordinatorWord[] =
    intro && rel.labelNodeId ? [{ text: intro, nodeId: rel.labelNodeId, relationId: relId }] : [];
  drawLeadWords(bareConjRels.length ? lead : [...lead, ...own], attachX, oTop, out);
  if (bareConjRels.length) {
    // Its own conjunctions join this object fork. A coordinator parsed onto a conjunct is hoisted,
    // as everywhere else.
    const coords = [...own, ...bareConjRels.flatMap((r) => claimJoiners(ctx, r, seen))];
    const others = bareConjRels.map((r) => ({ rel: r, block: layoutMember(ctx, r, seen) }));
    // Stack the object baselines below the head object, reserving each member's
    // own depth plus the join's coordinator room — the same spacing rule the
    // word-coordination fork applies.
    const joinSpan = reserveJoinSpans(coords, others.length + 1, false);
    const baselines = [oTop];
    let y = oTop;
    let prev = block;
    others.forEach(({ block: mb }, i) => {
      const base =
        prev.height + LAYOUT.coordMemberGap * ctx.vScale + LAYOUT.dividerUp + pedestalRoom(mb);
      y += Math.max(base, joinSpan[i] ?? 0);
      baselines.push(y);
      prev = mb;
    });
    // Junction at the slant's foot: the head object's baseline runs on from it;
    // each further object hangs off a prong, all tied by the dashed bar at the
    // corner column (the shape the infinitive fork draws).
    const prong = LAYOUT.coordProngRun;
    others.forEach(({ rel, block: mb }, i) => {
      const by = baselines[i + 1]!;
      out.push(...translate(mb, endX + prong, by));
      out.push(line(eid(), endX, oTop, endX + prong + mb.wordLeft, by, 'solid', 'coordination', undefined, rel.id));
      right = Math.max(right, endX + prong + mb.width);
      bottom = Math.max(bottom, by + mb.height);
    });
    out.push(line(eid(), endX + prong, oTop, endX + prong, baselines[baselines.length - 1]!, 'dashed', 'coordination', prepNodeId));
    // A single conjunction rests its baseline ON the bar, glyphs extending into
    // the open side to the RIGHT (coordinatorMarks rotates it +90 to read
    // top-to-bottom); multiple marks keep the legacy offset just right of it.
    out.push(...coordinatorMarks(coords, baselines, coords.length === 1 ? endX + prong : endX + prong + 9, 'right'));
  }

  const heavy = hang(modifiers.filter((r) => !isLight(r)), Math.max(right, shelfX) + LAYOUT.dependentGap);
  right = Math.max(right, heavy.right);
  bottom = Math.max(bottom, heavy.bottom);
  return { right, bottom, oTop };
}

/**
 * Hang the modifiers of a prepositional PHRASE from a shelf: a horizontal running
 * right from (`shelfX`, `shelfY`), a point on the preposition's slant, with each
 * modifier dropping from it exactly as it would from a main line. An appositive
 * is marked with the Reed-Kellogg "=" across its stem. `from` is where the first
 * one may attach. Draws nothing for an empty list.
 */
function drawPhraseModifiers(
  ctx: Ctx,
  rels: Relation[],
  shelfX: number,
  shelfY: number,
  from: number,
  seen: Set<string>,
  out: DiagramElement[],
): { right: number; bottom: number } {
  if (!rels.length) return { right: 0, bottom: 0 };
  // Drawn as if the shelf were the line y = 0, then lowered onto it.
  const local: DiagramElement[] = [];
  let cursor = from;
  let foot = from;
  let right = from;
  let bottom = 0;
  for (const r of rels) {
    const ext = drawHanging(ctx, r, cursor, LAYOUT.slantDrop * ctx.vScale, seen, local);
    if (r.type === 'apposition') markApposition(r.id, local);
    foot = Math.max(foot, ext.footRight);
    right = Math.max(right, ext.right);
    bottom = Math.max(bottom, ext.bottom);
    cursor = ext.next;
  }
  out.push(...translate({ width: 0, height: 0, elements: local, wordLeft: 0, wordRight: 0 }, 0, shelfY));
  out.push(line(eid(), shelfX, shelfY, foot, shelfY, 'solid', 'baseline'));
  return { right, bottom: bottom + shelfY };
}

/** Two short strokes across the stem of relation `relId`: the apposition "=". */
function markApposition(relId: string, out: DiagramElement[]): void {
  const stem = out.find(
    (el) => el.kind === 'line' && el.relationId === relId && (el.role === 'stem' || el.role === 'slant'),
  );
  if (!stem || stem.kind !== 'line') return;
  const dx = stem.x2 - stem.x1;
  const dy = stem.y2 - stem.y1;
  const len = Math.hypot(dx, dy) || 1;
  const [ux, uy] = [dx / len, dy / len];
  const HALF = 6;
  const GAP = 3;
  for (const off of [-GAP, GAP]) {
    const cx = stem.x1 + dx / 2 + ux * off;
    const cy = stem.y1 + dy / 2 + uy * off;
    out.push(line(eid(), cx + uy * HALF, cy - ux * HALF, cx - uy * HALF, cy + ux * HALF, 'solid', 'separator', undefined, relId));
  }
}

/** Connectives standing before a phrase (οὐκ, μήτε, καί "even"), at the top of its slant. */
function drawLeadWords(words: CoordinatorWord[], slantX: number, oTop: number, out: DiagramElement[]): void {
  if (!words.length) return;
  const d = Math.min(oTop * 0.3, 22);
  let x = slantX + slantRun(d) - 3;
  for (const w of [...words].reverse()) {
    out.push(smallText(eid(), x, d, w.text, 'end', w.relationId, w.nodeId));
    x -= measureText(w.text, SMALL_FONT) + 5;
  }
}

/**
 * Draw one modifier hanging from a horizontal line (y = 0) at `attachX`, whatever
 * shape it takes: an infinitive on an empty diagonal, one or several
 * prepositional phrases, a closed-class word along its slant, or anything else on
 * a stem-hung baseline of its own. `belowTop` is the usual drop to that baseline.
 * Returns the extent reached, where the next sibling may attach, and the
 * rightmost foot — the line above must be drawn at least that far.
 */
export function drawHanging(
  ctx: Ctx,
  r: { id: string; type: SyntacticRole; dependentId: string; label?: string; labelNodeId?: string },
  attachX: number,
  belowTop: number,
  seen: Set<string>,
  out: DiagramElement[],
): { right: number; bottom: number; next: number; footRight: number } {
  const done = (right: number, bottom: number, footRight = attachX) => ({
    right,
    bottom,
    next: right + LAYOUT.dependentGap,
    footRight,
  });
  if (isInfinitival(ctx, r.dependentId)) {
    // Infinitive phrase: empty diagonal down to its own horizontal baseline.
    const ext = drawInfinitive(ctx, r, attachX, belowTop, seen, out);
    return done(ext.right, ext.bottom);
  }
  const objId = prepObjectId(ctx, r);
  const ppConj = objId ? ppConjunctRels(ctx, r.dependentId) : [];
  if (objId && ppConj.length) {
    // Coordinated PPs ("ἐν … καὶ ἐπὶ …"): every conjunct drawn, each slant from
    // its own foot spread rightward.
    const ext = drawPpCoordination(ctx, r, objId, ppConj, attachX, belowTop, seen, out);
    return done(ext.right, ext.bottom, ext.footRight);
  }
  if (objId) {
    // Preposition on the slant, object on a baseline below. The slant drops
    // deeper by the object's ascent so a COORDINATED object (ἀπὸ Θεοῦ … καὶ
    // Κυρίου …) whose upper conjunct rises above its baseline doesn't land back
    // on the main line.
    const ext = drawPp(ctx, r.dependentId, objId, r.id, attachX, belowTop, seen, out);
    return done(ext.right, ext.bottom);
  }
  // A word with an introducing word of its own ("εἰ δὲ μή") needs a baseline for
  // that to stand over; any other closed-class word lies along its slant.
  const alongSlant = r.type !== 'conjunct' && !connectorLabel(ctx, r);
  if (alongSlant && isDiagonalCoordination(ctx, r.dependentId)) {
    const ext = drawDiagonalCoordination(ctx, r.dependentId, attachX, seen, out);
    return done(ext.right, ext.bottom, ext.footRight);
  }
  if (alongSlant && isDiagonalModifier(ctx, r.dependentId)) {
    const ext = drawDiagonalModifier(ctx, getNode(ctx.doc.syntax, r.dependentId)!, attachX, 0, r.id, out);
    return done(ext.right, ext.bottom);
  }
  const inner = ctx.layoutNode(ctx, r.dependentId, seen);
  // The label sits left of the stem's foot, except over a block whose foot is
  // inside it (a spine or fork), where that would be on top of its own words.
  const label = inner.wordLeft > 0 ? undefined : connectorLabel(ctx, r);
  const block = label ? inner : withConnectorLabel(ctx, r, inner);
  const oTop = belowTop + blockAscent(block);
  const objX = attachX + LAYOUT.diagRun;
  out.push(...translate(block, objX, oTop));
  out.push(line(eid(), attachX, 0, objX + block.wordLeft, oTop, 'solid', 'stem', undefined, r.id));
  if (label) out.push(smallText(eid(), objX - 8, oTop - 6, label, 'end', r.id, r.labelNodeId));
  return done(objX + block.width, oTop + block.height);
}

/**
 * Draw a COORDINATION of prepositional phrases hanging from (`attachX`, 0) —
 * "ἐν τοῖς οὐρανοῖς καὶ ἐπὶ τῆς γῆς". Each conjunct PP is drawn like a lone PP
 * (preposition on its slant, object on a baseline below), set side by side, and
 * the first two slants are bridged by a dashed coordinator bar carrying the
 * conjunction (καί) — the Kellogg-Reed mark that the phrases are coordinate, not
 * nested. Without this the engine's PP fast-path would draw only the head PP's
 * object and silently drop the conjunct phrases.
 */
export function drawPpCoordination(
  ctx: Ctx,
  headRel: { id: string; dependentId: string },
  headObjId: string,
  conjRels: { id: string; dependentId: string }[],
  attachX: number,
  topY: number,
  seen: Set<string>,
  out: DiagramElement[],
): { right: number; bottom: number; footRight: number } {
  const headId = headRel.dependentId;
  // The preposition's OWN surface position, so members lay out left-to-right in
  // reading order (a coordinator child, e.g. a leading negator, must not drag the
  // head's ordering index below its own preposition).
  const prepIdx = (id: string): number => {
    const n = getNode(ctx.doc.syntax, id);
    const t = n?.tokenIds.length ? ctx.doc.tokens.find((x) => x.id === n.tokenIds[0]) : undefined;
    return t ? t.index : Infinity;
  };
  // A conjunct may head further conjuncts of its own ("A καὶ B" where B is itself
  // "B καὶ C"): side by side they are simply more members.
  const withNested = (rels: { id: string; dependentId: string }[]): { id: string; dependentId: string }[] =>
    rels.flatMap((r) => [r, ...withNested(ppConjunctRels(ctx, r.dependentId))]);
  const members = [
    { prepNodeId: headId, objId: headObjId, relId: headRel.id },
    ...withNested(conjRels).map((r) => ({
      prepNodeId: r.dependentId,
      objId: prepObjectOf(ctx, r.dependentId)!,
      relId: r.id,
    })),
  ].sort((a, b) => prepIdx(a.prepNodeId) - prepIdx(b.prepNodeId));

  // Connectors: a conjunction BETWEEN two members rides the dashed bar of that
  // join; a connector BEFORE the first member — a negator like οὐκ in "οὐκ ἀπ’
  // ἀνθρώπων … ἀλλὰ διὰ …" — leads the whole construction on the first slant. The
  // parse may put them on the head or on the conjunct they introduce, so gather
  // both (before the members are drawn, or each would draw its own) and order
  // them by surface position so each maps to the right join.
  const firstIdx = prepIdx(members[0]!.prepNodeId);
  const coords = members
    .flatMap((m) => claimCoordinators(ctx, m.prepNodeId, seen))
    .map((c) => ({ ...c, idx: subtreeMinIndex(ctx, c.nodeId) }))
    .sort((a, b) => a.idx - b.idx);
  const between = coords.filter((c) => c.idx > firstIdx);
  const lead = coords.filter((c) => c.idx < firstIdx);

  let cursor = attachX;
  let right = attachX;
  let bottom = topY;
  const slants: { x: number; oTop: number }[] = [];
  for (const m of members) {
    const ext = drawPp(ctx, m.prepNodeId, m.objId, m.relId, cursor, topY, seen, out);
    slants.push({ x: cursor, oTop: ext.oTop });
    right = Math.max(right, ext.right);
    bottom = Math.max(bottom, ext.bottom);
    cursor = ext.right + LAYOUT.dependentGap;
  }

  // One dashed bar per join, partway down where both slants are still above
  // their object baselines. A conjunction goes to the join it stands in; several
  // in one join (τε … καί) share its bar.
  const byJoin = new Map<number, typeof between>();
  for (const c of between) {
    const after = members.findIndex((m) => prepIdx(m.prepNodeId) > c.idx);
    const j = (after === -1 ? members.length : after) - 1;
    const join = Math.max(0, Math.min(members.length - 2, j));
    byJoin.set(join, [...(byJoin.get(join) ?? []), c]);
  }
  for (const [i, group] of byJoin) {
    const d = Math.min(slants[i]!.oTop, slants[i + 1]!.oTop) * 0.55;
    const x0 = slants[i]!.x + slantRun(d);
    const x1 = slants[i + 1]!.x + slantRun(d);
    out.push(line(eid(), x0, d, x1, d, 'dashed', 'coordination', headId));
    out.push(...wordsInRow(group, (x0 + x1) / 2, d - 4));
  }
  drawLeadWords(lead, slants[0]!.x, slants[0]!.oTop, out);

  // The rightmost x where a member's slant actually meets the baseline (y = 0).
  // Each conjunct PP's slant hangs from its own foot, spread rightward along the
  // line, so a caller that only extended the baseline to the FIRST foot would
  // leave the later slants floating (Col 1:16 "δι' αὐτοῦ καὶ εἰς αὐτόν").
  const footRight = Math.max(attachX, ...slants.map((s) => s.x));
  return { right, bottom, footRight };
}
