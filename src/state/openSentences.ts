import type { KrDocument } from '@/domain/schema';
import { getIssuesForPassage } from '@/domain/contested';
import { combinePassage } from '@/io';
import { applyStoredPatch } from '@/persistence';
import { useEditorStore } from './store';

/**
 * Open sentences of a loaded book or chapter as one passage. The ONE open path
 * of the GNT and OT pickers, the first-run walkthrough and links.
 */
export function openSentences(
  passages: KrDocument[],
  ids: ReadonlySet<string>,
  { corpus, coordinate }: { corpus: 'gnt' | 'ot'; coordinate?: boolean },
): void {
  const selected = passages.filter((p) => ids.has(p.id));
  if (!selected.length) return;
  const store = useEditorStore.getState();
  // Fold in each sentence's saved patch (e.g. a promoted/adopted alternate
  // reading) BEFORE combining, so a multi-sentence selection shows it instead
  // of silently reverting that sentence to its untouched base. The apply is
  // baseHash-guarded: a patch made against a different base is skipped.
  // A single sentence goes in untouched: loadDocument applies its patch, and
  // needs the unedited base, or the next edit would replace the saved ones.
  const doc = selected.length === 1
    ? selected[0]!
    : combinePassage(selected.map((p) => applyStoredPatch(p)), { coordinate });
  store.loadDocument(doc, { corpus });
  // Reading context for prev/next nav: the loaded sentences + the first opened.
  store.setGntContext(passages, passages.findIndex((p) => ids.has(p.id)));
  store.setMode('parsed');
  // Flag any contested/debated readings among the included sentences — but
  // only for a GENUINE multi-sentence combination (a single checked sentence
  // opens unchanged, so its own id already matches the normal per-passage
  // badge; flagging it again here would just duplicate that badge).
  const issues = selected.length > 1 ? selected.flatMap((p) => getIssuesForPassage(p)) : [];
  store.setMultiSentenceContested([...new Map(issues.map((i) => [i.id, i])).values()]);
  // On a narrow screen, collapse the picker so the text + diagram get the room.
  if (typeof window !== 'undefined' && window.matchMedia('(max-width: 820px)').matches) {
    store.setLeftCollapsed(true);
  }
}
