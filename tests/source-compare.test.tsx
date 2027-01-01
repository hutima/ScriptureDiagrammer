import * as React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { KrDocument } from '@/domain/schema';
import { maculaHebrewToDocuments } from '@/io/macula-hebrew';
import { useEditorStore } from '@/state';
import { SourceCompareView } from '@/ui/components/SourceCompareView';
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
const hebrew = () => maculaHebrewToDocuments(
  readFileSync('tests/fixtures-macula-hebrew-gen-1-1.xml', 'utf8'), { book: 'Genesis' },
)[0]!;

beforeEach(() => {
  localStorage.clear();
  lower.doc = { ...cloneSample('doc_sample_1john_1_1')!, id: 'lower' } as KrDocument;
  store.getState().loadDocument(hebrew());
  store.getState().setDiagramMode('kellogg-reed');
  store.getState().setFlipDiagram(false);
  store.getState().toggleSourceCompare(true);
});
afterEach(cleanup);

const show = async () => {
  const view = render(<SourceCompareView />);
  await act(async () => {});
  const panes = [...view.container.querySelectorAll('.vc-frame')];
  return { ...view, upper: panes[0]!, lower: panes[1]! };
};
const words = (pane: Element) => [...pane.querySelectorAll('g[data-node-id]')];
/** As a mouse does it: the captured pointerup lands on the scroll container. */
const tap = (pane: Element, word: Element, dx = 0) => {
  const scroll = pane.querySelector('.vc-frame-scroll')!;
  fireEvent.pointerDown(word, { clientX: 10, clientY: 10, pointerId: 1, pointerType: 'mouse' });
  fireEvent.pointerMove(scroll, { clientX: 10 + dx, clientY: 10, pointerId: 1, pointerType: 'mouse' });
  fireEvent.pointerUp(scroll, { clientX: 10 + dx, clientY: 10, pointerId: 1, pointerType: 'mouse' });
};

describe('SourceCompareView — word selection', () => {
  it('opens one card at a time, in the pane of the tapped word', async () => {
    const { upper, lower } = await show();
    tap(upper, words(upper)[0]!);
    expect(store.getState().selection.nodeId).toBe(words(upper)[0]!.getAttribute('data-node-id'));
    expect(upper.querySelector('.kr-reveal')).toBeTruthy();

    tap(lower, words(lower)[0]!);
    expect(lower.querySelector('.kr-reveal')).toBeTruthy();
    expect(upper.querySelector('.kr-reveal')).toBeNull();
    // The lower document is not the open one, so the store must not hold its word.
    expect(store.getState().selection).toEqual({});

    tap(upper, words(upper)[0]!);
    expect(lower.querySelector('.kr-reveal')).toBeNull();
  });

  it('a drag selects nothing, and a new passage clears the lower word', async () => {
    const { upper, lower } = await show();
    tap(lower, words(lower)[0]!, 40);
    tap(upper, words(upper)[0]!, 40);
    expect(document.querySelector('.kr-reveal')).toBeNull();
    tap(lower, words(lower)[0]!);
    expect(document.querySelector('.kr-reveal')).toBeTruthy();
    await act(async () => store.getState().loadDocument({ ...hebrew(), id: 'wlc_other' }));
    expect(document.querySelector('.kr-reveal')).toBeNull();
  });

  it('marks and names the linked word in the other pane, on tap and under the mouse', async () => {
    const lowerToken = (lower.doc as KrDocument).tokens[0]!;
    links.map = new Map([['t_o010010010031', { keys: [lowerToken.id], text: lowerToken.surface, by: 'form' }]]);
    const { upper, lower: lowerPane } = await show();
    const god = upper.querySelector('[data-node-id="w_o010010010031"]')!;
    fireEvent.pointerOver(god, { pointerType: 'mouse' });
    expect(lowerPane.querySelectorAll('.vc-linked-rect')).toHaveLength(1);
    fireEvent.pointerOver(upper.querySelector('svg')!, { pointerType: 'mouse' });
    expect(lowerPane.querySelector('.vc-linked-rect')).toBeNull();
    tap(upper, god);
    expect(lowerPane.querySelectorAll('.vc-linked-rect')).toHaveLength(1);
    expect(upper.querySelector('.kr-reveal-counterpart')!.textContent).toBe(`Septuagint: ${lowerToken.surface}`);
    tap(upper, upper.querySelector('[data-node-id="w_o010010010041"]')!);
    expect(upper.querySelector('.kr-reveal-counterpart')!.textContent).toBe('Septuagint: no linked word');
    expect(screen.getByText('Word links are approximate.')).toBeTruthy();
  });

  it('offers the Hebrew flip only where the layout has a direction', async () => {
    const { upper } = await show();
    const x = () => upper.querySelector('.kr-text')!.getAttribute('x');
    const before = x();
    fireEvent.click(screen.getByLabelText('Hebrew left to right'));
    expect(store.getState().flipDiagram).toBe(true);
    expect(x()).not.toBe(before);
    act(() => store.getState().setDiagramMode('dependency'));
    expect(screen.queryByLabelText('Hebrew left to right')).toBeNull();
  });
});

describe('Hebrew/Septuagint split and alternate parses', () => {
  it('each turns the other off, and the split stays off', () => {
    const s = store.getState;
    s().openContestedPanel('iss_gen_1_1_construct');
    expect(s().sourceCompare.on).toBe(false);
    s().returnToBaseReading();
    s().closeContestedPanel();
    expect(s().sourceCompare.on).toBe(false);

    s().openContestedPanel('iss_gen_1_1_construct');
    s().toggleSourceCompare(true);
    expect(s().sourceCompare.on).toBe(true);
    expect(s().contested.showAlternateParsePanel).toBe(false);

    s().selectContestedIssue('iss_gen_1_1_construct');
    expect(s().sourceCompare.on).toBe(false);
  });

  it('leaves the two-source comparison of a New Testament passage alone', () => {
    const s = store.getState;
    s().loadDocument(cloneSample('doc_sample_1john_1_1')!, { corpus: 'gnt' });
    s().toggleSourceCompare(true);
    s().openContestedPanel();
    s().previewAlternateReading('alt_1john_1_1_chain');
    expect(s().sourceCompare.on).toBe(true);
  });
});
