import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { useEditorStore } from '@/state';
import { glossDoc } from '@/domain/model';
import type { KrDocument } from '@/domain/schema';
import {
  loadSourcePassage,
  sourceOfDoc,
  sourceLabel,
  SYNTAX_SOURCES,
  type SyntaxSourceId,
} from '@/io';
import { loadHebrewSwete, loadSweteHebrew } from '@/io/sweteHebrew';
import { sweteRefOfTitle } from '@/io/sweteExpand';
import { SWETE_CREDIT } from '@/io/sweteCredit';
import { StaticDiagramFrame } from '@/ui/contested/StaticDiagramFrame';
import { useLinkedDiagramView } from '@/ui/contested/useLinkedDiagramView';

/**
 * Desktop comparison of TWO syntax SOURCES for the current passage: the source
 * the passage is open from on top, a second selectable source below it, in the
 * SAME diagram mode with linked scrolling. ("left"/"right" in the names here and
 * in `useLinkedDiagramView` are the first and second pane.) The lower pane's
 * parse is loaded on demand (and aligned, for OpenText) and re-loads when the
 * passage or the chosen secondary source changes. A Septuagint passage is
 * paired with the Hebrew of the same verses instead (`loadSweteHebrew`), and a
 * Hebrew passage with the Septuagint (`loadHebrewSwete`).
 */
export function SourceCompareView() {
  const doc = useEditorStore((s) => s.doc);
  const diagramMode = useEditorStore((s) => s.diagramMode);
  const glossMode = useEditorStore((s) => s.glossMode);
  const secondary = useEditorStore((s) => s.sourceCompare.source);
  const setCompareSource = useEditorStore((s) => s.setCompareSource);
  const toggleSourceCompare = useEditorStore((s) => s.toggleSourceCompare);

  const hebrew = doc.language === 'hbo';
  const primary = hebrew ? 'macula-hebrew-wlc-lowfat' : sourceOfDoc(doc);
  const swete = primary === 'swete-lxx-lowfat';
  // Greek and Hebrew: a fixed pair of texts instead of a choice of parses.
  const paired = swete || hebrew;
  // The two read opposite ways, so their scrolling starts unlinked.
  const [linkChoice, setLinked] = useState<boolean>();
  const linked = linkChoice ?? !paired;
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{
    for?: KrDocument;
    doc: KrDocument | null;
    loading: boolean;
    error: string | null;
    reference?: string;
    note?: string;
    failed?: boolean;
  }>({ doc: null, loading: true, error: null });

  // Load the secondary source's parse of this passage; ignore stale results.
  useEffect(() => {
    let live = true;
    setState({ doc: null, loading: true, error: null });
    if (paired) {
      (swete ? loadSweteHebrew : loadHebrewSwete)(doc).then(
        (h) => live && setState({
          for: doc, doc: h.doc, loading: false, error: h.doc ? null : h.note ?? null,
          reference: h.reference, note: h.note,
        }),
        (e: Error) => live && setState({ for: doc, doc: null, loading: false, error: e.message, failed: true }),
      );
      return () => {
        live = false;
      };
    }
    loadSourcePassage(secondary, doc)
      .then((d) => {
        if (!live) return;
        setState({
          doc: d,
          loading: false,
          error: d ? null : `${sourceLabel(secondary)} has no matching parse for ${doc.title}.`,
        });
      })
      .catch((e: unknown) => {
        if (live) setState({ doc: null, loading: false, error: (e as Error).message });
      });
    return () => {
      live = false;
    };
  }, [secondary, doc, swete, paired, attempt]);

  const { leftRef, rightRef, onLeftScroll, onRightScroll } = useLinkedDiagramView(linked);

  const gloss = glossMode && diagramMode !== 'morphology';
  const leftDoc = useMemo(() => (gloss ? glossDoc(doc) : doc), [gloss, doc]);
  // Never show the text of the passage that was open before.
  const stale = paired && state.for !== doc;
  const loaded = stale ? null : state.doc;
  const rightDoc = useMemo(
    () => (loaded ? (gloss ? glossDoc(loaded) : loaded) : null),
    [gloss, loaded],
  );
  // A right-to-left diagram is read from its right edge.
  useLayoutEffect(() => {
    const el = rightRef.current;
    if (el && rightDoc?.language === 'hbo') el.scrollLeft = el.scrollWidth;
  }, [rightDoc, diagramMode, rightRef]);
  useLayoutEffect(() => {
    const el = leftRef.current;
    if (el && leftDoc.language === 'hbo') el.scrollLeft = el.scrollWidth;
  }, [leftDoc, diagramMode, leftRef]);

  // Each pane is labelled with its source AND the verses it actually spans —
  // the two sources split sentences differently, so the references can differ
  // (OpenText 1:9–10 vs the Nestle1904 1:7–10 sentence that contains it).
  const verseOf = (title: string) => title.replace(/^.*?(\d+:\d+(?:[–-]\d+)?)\s*$/, '$1');
  const leftTitle = `${sourceLabel(primary)} · ${swete ? sweteRefOfTitle(doc.title) : verseOf(doc.title)}`;
  const rightLabel = sourceLabel(
    swete ? 'macula-hebrew-wlc-lowfat' : hebrew ? 'swete-lxx-lowfat' : secondary,
  );
  const rightTitle = paired
    ? [rightLabel, state.reference, state.note].filter(Boolean).join(' · ')
    : state.doc
      ? `${sourceLabel(secondary)} · ${verseOf(state.doc.title)}`
      : sourceLabel(secondary);

  return (
    <div className="variant-compare">
      <div className="variant-compare-bar">
        <span className="vc-compare-title">
          {swete ? 'Comparing with Hebrew' : hebrew ? 'Comparing with Septuagint' : 'Comparing sources'} · <strong>{doc.title}</strong>
        </span>
        {hebrew && (
          <a href={SWETE_CREDIT[1]} target="_blank" rel="noreferrer">Swete credits</a>
        )}
        {!paired && (
          <label className="field inline">
            <span>Lower pane</span>
            <select value={secondary} onChange={(e) => setCompareSource(e.target.value as SyntaxSourceId)}>
              {SYNTAX_SOURCES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                  {s.id === primary ? ' (same as upper)' : ''}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="vc-compare-actions">
          <label className="vc-link-toggle">
            <input type="checkbox" checked={linked} onChange={(e) => setLinked(e.target.checked)} />
            Link scrolling
          </label>
          <button className="mini" onClick={() => toggleSourceCompare(false)}>
            Close comparison
          </button>
        </div>
      </div>
      <div className="variant-compare-frames">
        <StaticDiagramFrame
          // A new frame per script, so one's scroll position never carries to the other.
          key={leftDoc.language}
          ref={leftRef}
          doc={leftDoc}
          mode={diagramMode}
          title={leftTitle}
          onScrollSync={onLeftScroll}
        />
        {rightDoc ? (
          <StaticDiagramFrame
            ref={rightRef}
            doc={rightDoc}
            mode={diagramMode}
            title={rightTitle}
            onScrollSync={onRightScroll}
          />
        ) : (
          <div className="vc-frame">
            <div className="vc-frame-head">{rightLabel}</div>
            <div className="vc-frame-scroll vc-frame-empty">
              {state.loading || stale ? 'Loading…' : state.error ?? 'No comparison available.'}
              {!stale && state.failed && (
                <button className="mini" onClick={() => setAttempt((n) => n + 1)}>
                  Try again
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
