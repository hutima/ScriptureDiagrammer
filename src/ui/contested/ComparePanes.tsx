import { Fragment, useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { ComparePanesState, PaneSide } from './useComparePanes';

/** The stacked / side-by-side switch for a comparison's bar. */
export function PaneLayoutToggle({ panes }: { panes: ComparePanesState }) {
  if (!panes.canArrange) return null;
  const apart = !!(panes.windows.left || panes.windows.right);
  const option = (label: string, sideBySide: boolean) => (
    <button
      type="button"
      className={`reading-choice-opt${panes.sideBySide === sideBySide ? ' active' : ''}`}
      aria-pressed={panes.sideBySide === sideBySide}
      disabled={apart}
      onClick={() => panes.arrange(sideBySide ? 'side-by-side' : 'stacked')}
    >
      {label}
    </button>
  );
  return (
    <div
      className="reading-choice vc-layout-toggle"
      role="group"
      aria-label="Arrange the two panes"
      title={apart ? 'Bring the panes back to arrange them' : undefined}
    >
      {option('Stacked', false)}
      {option('Side by side', true)}
    </div>
  );
}

/** The two panes, in the chosen arrangement or in windows of their own. */
export function ComparePanes({
  panes,
  titles,
  children,
}: {
  panes: ComparePanesState;
  titles: [string, string];
  children: [ReactNode, ReactNode];
}) {
  const { windows, sideBySide, canPopOut, popOut, bringBack, blocked } = panes;
  const [leftTitle, rightTitle] = titles;
  useEffect(() => {
    if (windows.left) windows.left.win.document.title = leftTitle;
    if (windows.right) windows.right.win.document.title = rightTitle;
  }, [windows, leftTitle, rightTitle]);

  const both: { side: PaneSide; title: string; pane: ReactNode }[] = [
    { side: 'left', title: leftTitle, pane: children[0] },
    { side: 'right', title: rightTitle, pane: children[1] },
  ];
  const docked = both.filter(({ side }) => !windows[side]);
  return (
    <>
      {blocked && (
        <div className="vc-pane-note warn" role="status">
          The browser blocked the new window. Allow pop-ups for this site, then try again.
        </div>
      )}
      {both.map(({ side, title, pane }) => {
        const own = windows[side];
        return own ? (
          <Fragment key={side}>
            <div className="vc-pane-note">
              <span>{title} is open in its own window.</span>
              <button className="mini" onClick={() => bringBack(side, own)}>Bring it back</button>
            </div>
            {createPortal(pane, own.host)}
          </Fragment>
        ) : null;
      })}
      <div
        className={`variant-compare-frames${sideBySide ? ' side-by-side' : ''}${docked.length < 2 ? ' alone' : ''}`}
      >
        {docked.map(({ side, title, pane }) => (
          <div className={`vc-pane${canPopOut ? ' can-pop-out' : ''}`} key={side}>
            {pane}
            {canPopOut && (
              <button
                type="button"
                className="vc-pop-out"
                title="Open this pane in a new window"
                aria-label={`Open ${title} in a new window`}
                onClick={() => popOut(side, title)}
              >
                ↗
              </button>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
