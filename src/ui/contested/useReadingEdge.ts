import { useLayoutEffect, type RefObject } from 'react';
import { docDirection } from '@/domain/model';
import type { DiagramMode } from '@/domain/layout';
import type { KrDocument } from '@/domain/schema';
import { useEditorStore } from '@/state';

/** The two modes `layoutForMode` mirrors for Hebrew; the others read left to right. */
export const isFlippable = (mode: DiagramMode) => mode === 'kellogg-reed' || mode === 'phrase-block';

/**
 * The `rtl` option for a static frame showing `doc`, following the reader's
 * direction toggle. A Hebrew frame is also scrolled to the edge it is read from:
 * the right one, or the left one where the diagram runs left to right.
 */
export function useReadingEdge(
  ref: RefObject<HTMLDivElement>,
  doc: KrDocument | null,
  mode: DiagramMode,
): boolean | undefined {
  const flipped = useEditorStore((s) => s.flipDiagram);
  const hebrew = !!doc && docDirection(doc) === 'rtl';
  const rtl = hebrew && isFlippable(mode) && !flipped;
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && hebrew) el.scrollLeft = rtl ? el.scrollWidth : 0;
  }, [ref, doc, mode, hebrew, rtl]);
  return hebrew ? rtl : undefined;
}
