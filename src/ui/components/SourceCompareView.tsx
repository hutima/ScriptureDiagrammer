import { useEffect, useMemo, useState } from 'react';
import { useEditorStore } from '@/state';
import { describeFunction, glossDoc } from '@/domain/model';
import type { KrDocument } from '@/domain/schema';
import {
  loadSourcePassage,
  sourceOfDoc,
  sourceLabel,
  SYNTAX_SOURCES,
  type SyntaxSourceId,
} from '@/io';
import { loadHebrewSwete, loadSweteHebrew } from '@/io/sweteHebrew';
import { linkedNodes, linkOfNode, loadWordLinks, type WordLinks } from '@/io/sweteLinks';
import { sweteRefOfTitle } from '@/io/sweteExpand';
import { SWETE_CREDIT } from '@/io/sweteCredit';
import { StaticDiagramFrame } from '@/ui/contested/StaticDiagramFrame';
import { useLinkedDiagramView } from '@/ui/contested/useLinkedDiagramView';
import { isFlippable, useReadingEdge } from '@/ui/contested/useReadingEdge';
import { WordDetailCard } from './WordDetailCard';

/**
 * Desktop comparison of TWO syntax SOURCES for the current passage: the source
 * the passage is open from on top, a second selectable source below it, in the
 * SAME diagram mode with linked scrolling. ("left"/"right" in the names here and
 * in `useLinkedDiagramView` are the first and second pane.) The lower pane's
 * parse is loaded on demand (and aligned, for OpenText) and re-loads when the
 * passage or the chosen secondary source changes. A Septuagint passage is
 * paired with the Hebrew of the same verses instead (`loadSweteHebrew`), and a
 * Hebrew passage with the Septuagint (`loadHebrewSwete`).
 *
 * A word can be selected in either pane. The upper pane shows the open document,
 * so its selection IS the store's; the lower pane's document is not in the store,
 * so its selection lives here, where no editing action can reach it. Between
 * Greek and Hebrew, the word selected (or under the mouse) also marks the word it
 * is linked to in the other pane (`loadWordLinks`).
 */
export function SourceCompareView() {
  const doc = useEditorStore((s) => s.doc);
  const diagramMode = useEditorStore((s) => s.diagramMode);
  const glossMode = useEditorStore((s) => s.glossMode);
  const secondary = useEditorStore((s) => s.sourceCompare.source);
  const setCompareSource = useEditorStore((s) => s.setCompareSource);
  const toggleSourceCompare = useEditorStore((s) => s.toggleSourceCompare);

  const flipDiagram = useEditorStore((s) => s.flipDiagram);
  const setFlipDiagram = useEditorStore((s) => s.setFlipDiagram);
  const selection = useEditorStore((s) => s.selection);
  const select = useEditorStore((s) => s.select);
  const linking = useEditorStore((s) => s.linking);
  const relinkTo = useEditorStore((s) => s.relinkTo);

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
  const upperRtl = useReadingEdge(leftRef, leftDoc, diagramMode);
  const lowerRtl = useReadingEdge(rightRef, rightDoc, diagramMode);

  // ---- word selection: one word at a time across the two panes -----------
  const [lowerPick, setLowerPick] = useState<{ open: KrDocument; doc: KrDocument; nodeId: string } | null>(null);
  const [cardSide, setCardSide] = useState<'left' | 'right'>('right');
  const upperId = selection.nodeId;
  const lowerId = lowerPick && lowerPick.open === doc && lowerPick.doc === loaded && !upperId ? lowerPick.nodeId : undefined;
  // A word picked elsewhere (the verses strip, the relations list) replaces the
  // lower pane's.
  useEffect(() => {
    if (upperId) setLowerPick(null);
  }, [upperId]);
  useEffect(() => {
    if (!lowerId) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setLowerPick(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lowerId]);
  // ---- word links between the two texts ----------------------------------
  const [links, setLinks] = useState<{ of: KrDocument; map: WordLinks | null } | null>(null);
  useEffect(() => {
    if (!paired || !loaded) return;
    let live = true;
    loadWordLinks(doc, loaded).then(
      (map) => live && setLinks({ of: loaded, map }),
      () => live && setLinks({ of: loaded, map: null }),
    );
    return () => {
      live = false;
    };
  }, [paired, doc, loaded]);
  const linksHere = paired && links?.of === loaded ? links : null;
  const [hover, setHover] = useState<{ upper: boolean; nodeId: string } | null>(null);
  const [upperLinked, lowerLinked] = useMemo(() => {
    const map = linksHere?.map;
    const active = hover ?? (upperId ? { upper: true, nodeId: upperId } : lowerId ? { upper: false, nodeId: lowerId } : null);
    if (!map || !loaded || !active) return [];
    const keys = linkOfNode(map, active.upper ? doc : loaded, active.nodeId)?.keys ?? [];
    return active.upper ? [undefined, linkedNodes(loaded, keys)] : [linkedNodes(doc, keys), undefined];
  }, [linksHere, hover, upperId, lowerId, doc, loaded]);
  // Selecting a word brings its counterpart into view. Not while the scrolling is
  // linked: that would move the word just tapped.
  const pickedId = upperId ?? lowerId;
  useEffect(() => {
    if (linked || !pickedId || !linksHere?.map) return;
    const pane = (upperId ? rightRef : leftRef).current;
    const word = pane?.querySelector('.vc-linked-rect');
    if (!pane || !word) return;
    const box = pane.getBoundingClientRect();
    const at = word.getBoundingClientRect();
    if (at.left < box.left || at.right > box.right) pane.scrollLeft += at.left - box.left - box.width / 2;
    if (at.top < box.top || at.bottom > box.bottom) pane.scrollTop += at.top - box.top - box.height / 2;
  }, [pickedId, upperId, linked, linksHere, leftRef, rightRef]);

  const otherHalf = (half: 'left' | 'right') => (half === 'left' ? 'right' : 'left');
  const tapUpper = (nodeId: string, half: 'left' | 'right') => {
    if (linking) {
      relinkTo(nodeId);
      return;
    }
    setLowerPick(null);
    setCardSide(otherHalf(half));
    select(nodeId === upperId ? {} : { nodeId });
  };
  const tapLower = (nodeId: string, half: 'left' | 'right') => {
    if (linking || !loaded) return;
    select({});
    setCardSide(otherHalf(half));
    setLowerPick(nodeId === lowerId ? null : { open: doc, doc: loaded, nodeId });
  };
  const card = (from: KrDocument | null, nodeId: string | undefined, close: () => void) => {
    const summary = from && nodeId ? describeFunction(from, nodeId) : undefined;
    return from && summary ? (
      <WordDetailCard
        doc={from}
        summary={summary}
        onClose={close}
        className={`vc-reveal${cardSide === 'right' ? ' at-right' : ''}`}
      >
        {linksHere?.map && (
          <div className="kr-reveal-counterpart">
            {from.language === 'hbo' ? 'Septuagint' : 'Hebrew'}:{' '}
            {linkOfNode(linksHere.map, from, nodeId!)?.text ?? 'no linked word'}
          </div>
        )}
      </WordDetailCard>
    ) : null;
  };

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
        {linksHere && (
          <span className="vc-links-note">
            {linksHere.map ? 'Word links are approximate.' : 'Word links could not be loaded.'}
          </span>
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
          {paired && isFlippable(diagramMode) && (
            <label className="vc-link-toggle" title="Lay the Hebrew diagram out in English reading direction">
              <input
                type="checkbox"
                checked={flipDiagram}
                onChange={(e) => setFlipDiagram(e.target.checked)}
              />
              Hebrew left to right
            </label>
          )}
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
          rtl={upperRtl}
          onWordTap={tapUpper}
          onWordHover={(nodeId) => setHover(nodeId ? { upper: true, nodeId } : null)}
          linkedNodeIds={upperLinked}
          selectedNodeId={upperId}
        >
          {card(doc, upperId, () => select({}))}
        </StaticDiagramFrame>
        {rightDoc ? (
          <StaticDiagramFrame
            ref={rightRef}
            doc={rightDoc}
            mode={diagramMode}
            title={rightTitle}
            onScrollSync={onRightScroll}
            rtl={lowerRtl}
            onWordTap={tapLower}
            onWordHover={(nodeId) => setHover(nodeId ? { upper: false, nodeId } : null)}
            linkedNodeIds={lowerLinked}
            selectedNodeId={lowerId}
          >
            {card(loaded, lowerId, () => setLowerPick(null))}
          </StaticDiagramFrame>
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
