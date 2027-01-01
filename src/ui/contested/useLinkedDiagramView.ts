import { useCallback, useRef } from 'react';

/** How far a pane is scrolled from the right end of its content. */
export const fromRight = (el: HTMLElement) => el.scrollWidth - el.clientWidth - el.scrollLeft;

/**
 * Linked scrolling for the two-pane comparisons: scrolling one frame scrolls
 * the other to the same offset, so the same region of the passage stays visible
 * in both. Two right-to-left frames are matched from their right ends, where
 * reading starts, because their widths can differ. The scroll event a mirrored
 * frame then sends is recognised by its position and ignored; waiting for an
 * animation frame instead would hang while the app's window is hidden behind a
 * pane's own window.
 */
export function useLinkedDiagramView(linked: boolean, rtl = false) {
  const leftRef = useRef<HTMLDivElement>(null);
  const rightRef = useRef<HTMLDivElement>(null);
  const echoes = useRef(new WeakMap<HTMLElement, { left: number; top: number }>());

  const mirror = useCallback(
    (from: HTMLDivElement | null, to: HTMLDivElement | null) => {
      if (!from) return;
      const echo = echoes.current.get(from);
      echoes.current.delete(from);
      if (!linked || !to) return;
      if (echo && Math.abs(echo.left - from.scrollLeft) < 1 && Math.abs(echo.top - from.scrollTop) < 1) return;
      const { scrollLeft, scrollTop } = to;
      to.scrollLeft = rtl ? to.scrollWidth - to.clientWidth - fromRight(from) : from.scrollLeft;
      to.scrollTop = from.scrollTop;
      if (to.scrollLeft !== scrollLeft || to.scrollTop !== scrollTop) {
        echoes.current.set(to, { left: to.scrollLeft, top: to.scrollTop });
      }
    },
    [linked, rtl],
  );

  const onLeftScroll = useCallback(() => mirror(leftRef.current, rightRef.current), [mirror]);
  const onRightScroll = useCallback(() => mirror(rightRef.current, leftRef.current), [mirror]);

  return { leftRef, rightRef, onLeftScroll, onRightScroll };
}
