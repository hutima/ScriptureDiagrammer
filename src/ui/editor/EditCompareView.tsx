import { useMemo } from 'react';
import { useEditorStore } from '@/state';
import { glossDoc } from '@/domain/model';
import { diffDocsForCompare } from '@/domain/contested';
import { StaticDiagramFrame } from '@/ui/contested/StaticDiagramFrame';
import { BlockOutlineFrame } from '@/ui/contested/BlockOutlineFrame';
import { ComparePanes, PaneLayoutToggle } from '@/ui/contested/ComparePanes';
import { useComparePanes } from '@/ui/contested/useComparePanes';

/**
 * Edit-mode BEFORE / AFTER comparison: the original parse (the gold-standard
 * base) first, the user's current edits second, in the same diagram
 * mode with linked scrolling and the changed elements outlined. Reuses the
 * contested comparison frames; only the source documents differ (base vs the
 * live edited doc instead of base vs a saved alternate).
 */
export function EditCompareView() {
  const baseDoc = useEditorStore((s) => s.baseDoc);
  const liveDoc = useEditorStore((s) => s.doc);
  const diagramMode = useEditorStore((s) => s.diagramMode);
  const glossMode = useEditorStore((s) => s.glossMode);
  const toggle = useEditorStore((s) => s.toggleCompareToBase);

  // `baseDoc` is guaranteed non-null by the caller's render guard, but keep the
  // hooks unconditional (rules of hooks) and fall back to the live doc.
  const base = baseDoc ?? liveDoc;
  const gloss = glossMode && diagramMode !== 'morphology';
  const diff = useMemo(() => diffDocsForCompare(base, liveDoc), [base, liveDoc]);
  const baseShow = useMemo(() => (gloss ? glossDoc(base) : base), [gloss, base]);
  const liveShow = useMemo(() => (gloss ? glossDoc(liveDoc) : liveDoc), [gloss, liveDoc]);
  const panes = useComparePanes(true, baseShow, liveShow, diagramMode);
  const { leftRef, rightRef, onLeftScroll, onRightScroll } = panes;

  if (!baseDoc) return null;

  return (
    <div className="variant-compare">
      <div className="variant-compare-bar">
        <span className="vc-compare-title">
          Before / after — <strong>your edits</strong> vs the original parse
        </span>
        <div className="vc-compare-actions">
          <PaneLayoutToggle panes={panes} />
          <button className="mini" onClick={() => toggle(false)} title="Close the comparison">
            Close comparison
          </button>
        </div>
      </div>
      <ComparePanes panes={panes} titles={['Original parse', 'Your edits']}>
        {diagramMode === 'phrase-block' ? (
          <BlockOutlineFrame
            ref={leftRef}
            baseDoc={baseShow}
            variantDoc={liveShow}
            role="base"
            diff={diff}
            title="Original parse"
            onScrollSync={onLeftScroll}
          />
        ) : (
          <StaticDiagramFrame
            ref={leftRef}
            doc={baseShow}
            rtl={panes.leftRtl}
            mode={diagramMode}
            diff={diff}
            title="Original parse"
            onScrollSync={onLeftScroll}
          />
        )}
        {diagramMode === 'phrase-block' ? (
          <BlockOutlineFrame
            ref={rightRef}
            baseDoc={baseShow}
            variantDoc={liveShow}
            role="variant"
            diff={diff}
            title="Your edits"
            onScrollSync={onRightScroll}
          />
        ) : (
          <StaticDiagramFrame
            ref={rightRef}
            doc={liveShow}
            rtl={panes.rightRtl}
            mode={diagramMode}
            diff={diff}
            title="Your edits"
            onScrollSync={onRightScroll}
          />
        )}
      </ComparePanes>
    </div>
  );
}
