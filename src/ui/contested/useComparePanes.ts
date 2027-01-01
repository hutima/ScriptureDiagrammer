import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { docDirection } from '@/domain/model';
import type { DiagramMode } from '@/domain/layout';
import type { KrDocument } from '@/domain/schema';
import { useEditorStore } from '@/state';
import { useViewport } from '@/ui/responsive';
import { isPaneWindowOpen, openPaneWindow, type PaneWindow } from './paneWindow';
import { fromRight, useLinkedDiagramView } from './useLinkedDiagramView';
import { isFlippable, useReadingEdge } from './useReadingEdge';

/** The first pane (upper, or left when side by side) and the second. */
export type PaneSide = 'left' | 'right';
const SIDES: PaneSide[] = ['left', 'right'];

/** Scroll `pane` so that the first element matching `selector` can be seen. */
export function revealIn(pane: HTMLElement | null, selector: string): void {
  const word = pane?.querySelector(selector);
  if (!pane || !word) return;
  const box = pane.getBoundingClientRect();
  const at = word.getBoundingClientRect();
  if (at.left < box.left || at.right > box.right) pane.scrollLeft += at.left - box.left - box.width / 2;
  if (at.top < box.top || at.bottom > box.bottom) pane.scrollTop += at.top - box.top - box.height / 2;
}

/**
 * Everything the two-pane comparisons share: linked scrolling, the reading edge
 * of Hebrew, the panes' arrangement (stacked or side by side, remembered), and
 * panes opened in windows of their own. Draw the result with `ComparePanes` and
 * `PaneLayoutToggle`.
 */
export function useComparePanes(
  linked: boolean,
  left: KrDocument,
  right: KrDocument | null,
  mode: DiagramMode,
) {
  const flipped = useEditorStore((s) => s.flipDiagram);
  const setLayout = useEditorStore((s) => s.setComparePaneLayout);
  const chosen = useEditorStore((s) => s.comparePaneLayout);
  const viewport = useViewport();
  // A phone showing the desktop layout is still too narrow for two columns.
  const canArrange = viewport.device !== 'mobile';
  const sideBySide = canArrange && chosen === 'side-by-side';
  const canPopOut = canArrange && !viewport.isTouchDevice;

  const reads = (doc: KrDocument | null) =>
    !!doc && docDirection(doc) === 'rtl' && isFlippable(mode) && !flipped;
  const rtl = { left: reads(left), right: reads(right) };
  const { leftRef, rightRef, onLeftScroll, onRightScroll } = useLinkedDiagramView(linked, rtl.left && rtl.right);
  const leftRtl = useReadingEdge(leftRef, left, mode);
  const rightRtl = useReadingEdge(rightRef, right, mode);

  const [windows, setWindows] = useState<Partial<Record<PaneSide, PaneWindow>>>({});
  const [blocked, setBlocked] = useState(false);

  // ---- keep each pane's place while it changes size or window -------------
  const places = useRef<Partial<Record<PaneSide, { left: number; right: number; top: number }>>>({});
  const holdPlace = useCallback((side: PaneSide) => {
    const el = (side === 'left' ? leftRef : rightRef).current;
    if (el) places.current[side] = { left: el.scrollLeft, right: fromRight(el), top: el.scrollTop };
  }, [leftRef, rightRef]);
  const latestRtl = useRef(rtl);
  latestRtl.current = rtl;
  const settled = useRef({ sideBySide, windows });
  useLayoutEffect(() => {
    if (settled.current.sideBySide === sideBySide && settled.current.windows === windows) return;
    settled.current = { sideBySide, windows };
    for (const side of SIDES) {
      const el = (side === 'left' ? leftRef : rightRef).current;
      if (!el) continue;
      const place = places.current[side] ?? { left: 0, right: 0, top: 0 };
      el.scrollLeft = latestRtl.current[side] ? el.scrollWidth - el.clientWidth - place.right : place.left;
      el.scrollTop = place.top;
      revealIn(el, '.vc-selected-rect');
    }
    places.current = {};
  }, [sideBySide, windows, leftRef, rightRef]);

  const arrange = (next: 'stacked' | 'side-by-side') => {
    SIDES.forEach(holdPlace);
    setLayout(next);
  };

  // ---- windows -----------------------------------------------------------
  const bringBack = useCallback((side: PaneSide, pane: PaneWindow) => {
    SIDES.forEach(holdPlace);
    setWindows((now) => {
      if (now[side] !== pane) return now;
      const rest = { ...now };
      delete rest[side];
      return rest;
    });
    pane.win.close();
  }, [holdPlace]);
  const popOut = (side: PaneSide, title: string) => {
    const el = (side === 'left' ? leftRef : rightRef).current;
    const pane = openPaneWindow(title, Math.max(el?.clientWidth ?? 0, 900), Math.max(el?.clientHeight ?? 0, 600));
    setBlocked(!pane);
    if (!pane) return;
    SIDES.forEach(holdPlace);
    setWindows((now) => ({ ...now, [side]: pane }));
  };
  useEffect(() => {
    const open = SIDES.flatMap((side) => (windows[side] ? [[side, windows[side]!] as const] : []));
    if (!open.length) return;
    const check = () => open.forEach(([side, pane]) => !isPaneWindowOpen(pane) && bringBack(side, pane));
    // `pagehide` is prompt but not sent in every browser; the timer always notices.
    const soon = () => setTimeout(check, 0);
    const closeAll = () => open.forEach(([, pane]) => pane.win.close());
    const timer = setInterval(check, 500);
    open.forEach(([, pane]) => pane.win.addEventListener('pagehide', soon));
    window.addEventListener('pagehide', closeAll);
    return () => {
      clearInterval(timer);
      open.forEach(([, pane]) => pane.win.removeEventListener('pagehide', soon));
      window.removeEventListener('pagehide', closeAll);
    };
  }, [windows, bringBack]);
  // Leaving the comparison closes its windows.
  const latestWindows = useRef(windows);
  latestWindows.current = windows;
  useEffect(() => () => {
    SIDES.forEach((side) => latestWindows.current[side]?.win.close());
  }, []);

  return {
    leftRef, rightRef, onLeftScroll, onRightScroll, leftRtl, rightRtl,
    canArrange, sideBySide, arrange, canPopOut, windows, popOut, bringBack, blocked,
  };
}

export type ComparePanesState = ReturnType<typeof useComparePanes>;
