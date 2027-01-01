import * as React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { KrDocument } from '@/domain/schema';
import { maculaHebrewToDocuments } from '@/io/macula-hebrew';
import { useEditorStore } from '@/state';
import { SourceCompareView } from '@/ui/components/SourceCompareView';
import { EditCompareView } from '@/ui/editor/EditCompareView';
import { VariantComparisonView } from '@/ui/contested';
import { useLinkedDiagramView } from '@/ui/contested/useLinkedDiagramView';
import { cloneSample } from '@/fixtures';

const lower = vi.hoisted(() => ({ doc: null as unknown }));
vi.mock('@/io/sweteHebrew', () => ({
  loadHebrewSwete: async () => ({ doc: lower.doc, reference: 'John 1:1' }),
  loadSweteHebrew: async () => ({ doc: null, reference: '' }),
}));
const links = vi.hoisted(() => ({ map: new Map<string, unknown>() }));
vi.mock('@/io/sweteLinks', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  loadWordLinks: async () => links.map,
}));

const store = useEditorStore;
const GOD = 'w_o010010010031';
const hebrew = () => maculaHebrewToDocuments(
  readFileSync('tests/fixtures-macula-hebrew-gen-1-1.xml', 'utf8'), { book: 'Genesis' },
)[0]!;

/** Stands in for a browser window: a document of its own, and a `closed` flag. */
class FakeWindow extends EventTarget {
  document = document.implementation.createHTMLDocument('');
  closed = false;
  close = vi.fn(() => {
    this.closed = true;
  });
}
let opened: FakeWindow[] = [];
const allowWindows = () =>
  vi.spyOn(window, 'open').mockImplementation(() => {
    const win = new FakeWindow();
    // testing-library builds its events with the node's own window.
    Object.defineProperty(win.document, 'defaultView', { value: window });
    opened.push(win);
    return win as unknown as Window;
  });

beforeEach(() => {
  localStorage.clear();
  opened = [];
  lower.doc = { ...cloneSample('doc_sample_1john_1_1')!, id: 'lower' } as KrDocument;
  const token = (lower.doc as KrDocument).tokens[0]!;
  links.map = new Map([['t_o010010010031', { keys: [token.id], text: token.surface, by: 'form' }]]);
  store.getState().loadDocument(hebrew());
  store.getState().setDiagramMode('kellogg-reed');
  store.getState().setComparePaneLayout('stacked');
  store.getState().setForceDesktop(false);
  store.getState().toggleSourceCompare(true);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const show = async () => {
  const view = render(<SourceCompareView />);
  await act(async () => {});
  return view;
};
const frames = (root: ParentNode) => [...root.querySelectorAll('.vc-frame')];
/** The arrangement a fresh start of the app would read back. */
const nextVisit = async () => {
  vi.resetModules();
  return (await import('@/state')).useEditorStore.getState().comparePaneLayout;
};
const columns = (root: ParentNode) => !!root.querySelector('.variant-compare-frames.side-by-side');
const tap = (word: Element) => {
  const scroll = word.closest('.vc-frame-scroll')!;
  fireEvent.pointerDown(word, { clientX: 10, clientY: 10, pointerId: 1, pointerType: 'mouse' });
  fireEvent.pointerUp(scroll, { clientX: 10, clientY: 10, pointerId: 1, pointerType: 'mouse' });
};
const popOut = async (pane: 0 | 1) => {
  await act(async () => {
    fireEvent.click(screen.getAllByTitle('Open this pane in a new window')[pane]!);
  });
  return opened.at(-1)!;
};

describe('stacked / side-by-side toggle', () => {
  it('starts stacked, switches, and is remembered by the next visit', async () => {
    const { container } = await show();
    expect(columns(container)).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Side by side' }));
    expect(columns(container)).toBe(true);
    expect(screen.getByRole('button', { name: 'Side by side' }).getAttribute('aria-pressed')).toBe('true');
    expect(await nextVisit()).toBe('side-by-side');
    fireEvent.click(screen.getByRole('button', { name: 'Stacked' }));
    expect(columns(container)).toBe(false);
    expect(await nextVisit()).toBe('stacked');
  });

  it('keeps the selected word and its link through a switch', async () => {
    const { container } = await show();
    tap(frames(container)[0]!.querySelector(`[data-node-id="${GOD}"]`)!);
    fireEvent.click(screen.getByRole('button', { name: 'Side by side' }));
    const [first, second] = frames(container);
    expect(first!.querySelectorAll('.vc-selected-rect')).toHaveLength(1);
    expect(second!.querySelectorAll('.vc-linked-rect')).toHaveLength(1);
  });

  it('applies to the alternate-parse and before/after comparisons too', () => {
    const s = store.getState;
    s().loadDocument(cloneSample('doc_sample_1john_1_1')!, { corpus: 'gnt' });
    s().setComparePaneLayout('side-by-side');
    s().openContestedPanel();
    s().previewAlternateReading('alt_1john_1_1_chain');
    expect(columns(render(<VariantComparisonView />).container)).toBe(true);
    cleanup();
    for (const mode of ['kellogg-reed', 'phrase-block'] as const) {
      s().setDiagramMode(mode);
      const { container } = render(<EditCompareView />);
      expect(columns(container)).toBe(true);
      expect(frames(container).map((f) => f.querySelector('.vc-frame-head')!.textContent))
        .toEqual(['Original parse', 'Your edits']);
      cleanup();
    }
  });

  it('a phone that forces the desktop layout stays stacked, without the controls', async () => {
    store.getState().setComparePaneLayout('side-by-side');
    store.getState().setForceDesktop(true);
    vi.stubGlobal('innerWidth', 390);
    const { container } = await show();
    expect(columns(container)).toBe(false);
    expect(screen.queryByRole('button', { name: 'Side by side' })).toBeNull();
    expect(screen.queryByTitle('Open this pane in a new window')).toBeNull();
  });
});

describe('a pane in its own window', () => {
  it('keeps selection, links and Escape working across the two windows', async () => {
    allowWindows();
    const { container } = await show();
    const win = await popOut(1);
    expect(frames(container)).toHaveLength(1);
    const [away] = frames(win.document);
    const [here] = frames(container);
    expect(win.document.title).toContain('John 1:1');

    tap(here!.querySelector(`[data-node-id="${GOD}"]`)!);
    expect(away!.querySelectorAll('.vc-linked-rect')).toHaveLength(1);
    tap(away!.querySelector('[data-node-id]')!);
    expect(away!.querySelector('.kr-reveal')).toBeTruthy();
    expect(store.getState().selection).toEqual({});
    act(() => void win.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(away!.querySelector('.kr-reveal')).toBeNull();
  });

  it('follows the passage that is open', async () => {
    allowWindows();
    await show();
    const win = await popOut(0);
    const next = { ...hebrew(), id: 'wlc_other', title: 'Genesis 9:9' };
    await act(async () => store.getState().loadDocument(next));
    expect(frames(win.document)).toHaveLength(1);
    expect(win.document.title).toContain('9:9');
    expect(win.closed).toBe(false);
  });

  it('comes back by button, and when its window is closed', async () => {
    allowWindows();
    const { container } = await show();
    const first = await popOut(0);
    await popOut(0);
    expect(frames(container)).toHaveLength(0);
    fireEvent.click(screen.getAllByText('Bring it back')[0]!);
    expect(first.closed).toBe(true);
    expect(frames(container)).toHaveLength(1);

    cleanup();
    vi.useFakeTimers();
    const again = await show();
    const win = await popOut(1);
    win.closed = true;
    act(() => void vi.advanceTimersByTime(600));
    expect(frames(again.container)).toHaveLength(2);
  });

  it('closes its window when the comparison or the app is left', async () => {
    allowWindows();
    const view = await show();
    const a = await popOut(0);
    view.unmount();
    expect(a.closed).toBe(true);
    await show();
    const b = await popOut(0);
    act(() => void window.dispatchEvent(new Event('pagehide')));
    expect(b.closed).toBe(true);
  });

  it('says so when the browser blocks the window, and keeps the pane', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null);
    const { container } = await show();
    fireEvent.click(screen.getAllByTitle('Open this pane in a new window')[0]!);
    expect(screen.getByRole('status').textContent).toContain('blocked the new window');
    expect(frames(container)).toHaveLength(2);
  });
});

describe('linked scrolling', () => {
  const pane = (scrollWidth: number, clientWidth: number) => {
    const el = { scrollWidth, clientWidth, scrollTop: 0, x: 0 };
    return Object.defineProperty(el, 'scrollLeft', {
      get: () => el.x,
      set: (v: number) => { el.x = Math.min(Math.max(v, 0), scrollWidth - clientWidth); },
    }) as unknown as HTMLDivElement;
  };
  const link = (a: HTMLDivElement, b: HTMLDivElement, rtl: boolean) => {
    let view!: ReturnType<typeof useLinkedDiagramView>;
    const Probe = () => {
      view = useLinkedDiagramView(true, rtl);
      return null;
    };
    render(<Probe />);
    Object.assign(view.leftRef, { current: a });
    Object.assign(view.rightRef, { current: b });
    return view;
  };

  it('a pane that cannot scroll as far does not pull the other one back', () => {
    const a = pane(1000, 200);
    const b = pane(500, 200);
    const view = link(a, b, false);
    a.scrollLeft = 700;
    view.onLeftScroll();
    expect(b.scrollLeft).toBe(300);
    view.onRightScroll();
    expect(a.scrollLeft).toBe(700);
    b.scrollLeft = 100;
    view.onRightScroll();
    expect(a.scrollLeft).toBe(100);
  });

  it('matches two Hebrew panes of different widths from the right', () => {
    const a = pane(1000, 600);
    const b = pane(1000, 200);
    const view = link(a, b, true);
    a.scrollLeft = 400;
    view.onLeftScroll();
    expect(b.scrollLeft).toBe(800);
  });
});
