import type { KrDocument } from '@/domain/schema';

/**
 * What stops a parse from being a tree: a node with two heads (drawn twice), a
 * loop, or a relation to a node that is not there. Empty when it is sound.
 */
export function structureFaults(doc: KrDocument): string[] {
  const faults: string[] = [];
  const nodes = new Set(doc.syntax.nodes.map((n) => n.id));
  const heads = new Map<string, string[]>();
  for (const r of doc.syntax.relations) {
    if (!nodes.has(r.headId) || !nodes.has(r.dependentId)) faults.push(`${r.id}: missing node`);
    heads.set(r.dependentId, [...(heads.get(r.dependentId) ?? []), r.headId]);
  }
  for (const [id, hs] of heads) if (hs.length > 1) faults.push(`${id}: ${hs.length} heads (${hs.join(', ')})`);
  const safe = new Set<string>();
  for (const start of nodes) {
    const path = new Set<string>();
    const climb = (id: string): boolean => {
      if (safe.has(id)) return false;
      if (path.has(id)) return true;
      path.add(id);
      const loops = (heads.get(id) ?? []).some(climb);
      path.delete(id);
      if (!loops) safe.add(id);
      return loops;
    };
    if (climb(start)) {
      faults.push(`${start}: in or under a loop`);
      break;
    }
  }
  return faults;
}
