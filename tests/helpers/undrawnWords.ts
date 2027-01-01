import { layoutForMode, type DiagramLayout, type DiagramMode, type TextElement } from '@/domain/layout';
import type { KrDocument, Relation, SyntaxNode } from '@/domain/schema';

/**
 * WORD COVERAGE of a finished layout — which source words the picture leaves
 * out. Words are matched by IDENTITY, not by spelling: a text element accounts
 * for a node only when it is stamped with that node's id (`nodeId`) and its text
 * really contains the node's words. Counting spellings would let a second καί
 * stand in for one that was lost.
 */

const PUNCTUATION = /^[\p{P}\p{S}]+$/u;

export interface UndrawnNode {
  nodeId: string;
  text: string;
  /**
   * The highest node of the lost subtree, i.e. where the layout stopped
   * descending. Equal to `nodeId` when only that one word is missing.
   */
  lostAt: string;
  /** How the lost subtree was attached — what a fix has to teach the layout. */
  cause: string;
}

const words = (s: string): string[] => s.split(/\s+/).filter(Boolean);

function surfaces(doc: KrDocument, node: SyntaxNode): string[] {
  return node.tokenIds
    .map((id) => doc.tokens.find((t) => t.id === id)?.surface ?? '')
    .filter((s) => s && !PUNCTUATION.test(s));
}

/** Text elements per node id. */
function textsByNode(layout: DiagramLayout): Map<string, TextElement[]> {
  const out = new Map<string, TextElement[]>();
  for (const el of layout.elements) {
    if (el.kind !== 'text' || !el.nodeId) continue;
    const list = out.get(el.nodeId);
    if (list) list.push(el);
    else out.set(el.nodeId, [el]);
  }
  return out;
}

/** Every node with words of its own that the layout does not draw. */
export function undrawnNodes(doc: KrDocument, layout: DiagramLayout): UndrawnNode[] {
  const drawn = textsByNode(layout);
  const nodes = new Map(doc.syntax.nodes.map((n) => [n.id, n]));
  const parentRel = new Map<string, Relation>();
  const children = new Map<string, string[]>();
  for (const r of doc.syntax.relations) {
    if (!parentRel.has(r.dependentId)) parentRel.set(r.dependentId, r);
    children.set(r.headId, [...(children.get(r.headId) ?? []), r.dependentId]);
  }
  const isDrawn = (node: SyntaxNode): boolean => {
    const need = surfaces(doc, node).flatMap(words);
    const have = (drawn.get(node.id) ?? []).flatMap((t) => words(t.text));
    return need.every((w) => have.includes(w));
  };
  // A node counts as reached when it or anything below it made it onto the page.
  const reached = (id: string, seen = new Set<string>()): boolean => {
    if (seen.has(id)) return false;
    seen.add(id);
    return drawn.has(id) || (children.get(id) ?? []).some((c) => reached(c, seen));
  };
  const describe = (id: string): string => {
    const n = nodes.get(id);
    if (!n) return 'none';
    if (n.kind === 'clause') return `clause:${n.clauseType ?? 'unknown'}`;
    return doc.tokens.find((t) => t.id === n.tokenIds[0])?.pos ?? 'empty';
  };

  const out: UndrawnNode[] = [];
  for (const node of doc.syntax.nodes) {
    if (!surfaces(doc, node).length || isDrawn(node)) continue;
    let top = node.id;
    const seen = new Set([top]);
    for (;;) {
      const up = parentRel.get(top)?.headId;
      if (!up || seen.has(up) || reached(up)) break;
      seen.add(up);
      top = up;
    }
    const rel = parentRel.get(top);
    const label = doc.syntax.relations.find((r) => r.labelNodeId === node.id);
    const cause = rel
      ? `${describe(rel.headId)} (${parentRel.get(rel.headId)?.type ?? 'root'}) -${rel.type}-> ${describe(top)}`
      : label
        ? `label of ${describe(label.headId)} -${label.type}-> ${describe(label.dependentId)}`
        : 'unattached';
    out.push({ nodeId: node.id, text: surfaces(doc, node).join(' '), lostAt: top, cause });
  }
  // Words the syntax graph never took in cannot be drawn by anyone.
  const owned = new Set(doc.syntax.nodes.flatMap((n) => n.tokenIds));
  for (const t of doc.tokens) {
    if (!owned.has(t.id) && !PUNCTUATION.test(t.surface)) {
      out.push({ nodeId: t.id, text: t.surface, lostAt: t.id, cause: 'token without a node' });
    }
  }
  return out;
}

/** Nodes whose words are drawn more than once (a gloss or a tag may share the id). */
export function repeatedNodes(doc: KrDocument, layout: DiagramLayout): string[] {
  const drawn = textsByNode(layout);
  return doc.syntax.nodes
    .filter((n) => {
      const need = surfaces(doc, n).flatMap(words);
      const copies = (drawn.get(n.id) ?? []).filter((t) => need.every((w) => words(t.text).includes(w)));
      return need.length > 0 && copies.length > 1;
    })
    .map((n) => n.id);
}

/** The views that lay words out by structure, and so can lose one. */
export const STRUCTURAL_MODES = ['kellogg-reed', 'phrase-block'] as const satisfies readonly DiagramMode[];

/** One line per problem, so a failing test names the sentence and the words. */
export function coverageProblems(docs: KrDocument[], mode: DiagramMode): string[] {
  return docs.flatMap((doc) => {
    const layout = layoutForMode(mode, doc, doc.layoutHints);
    const name = doc.title || doc.id;
    return [
      ...undrawnNodes(doc, layout).map((u) => `${name}: ${u.text} is missing — ${u.cause}`),
      ...repeatedNodes(doc, layout).map((id) => `${name}: ${id} is drawn twice`),
    ];
  });
}
