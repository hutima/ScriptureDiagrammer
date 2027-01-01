// @vitest-environment happy-dom
import { StrictMode, createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { KrDocument } from '@/domain/schema';
import { lowfatToDocuments, sblgntDialect } from '@/io/lowfat';
import { loadPatch } from '@/persistence';
import { openSentences, useEditorStore, useGuidedStore } from '@/state';
import { PassageOpener } from '@/ui/components/PassageOpener';
import { FirstRunTutorial } from '@/ui/tutorial/FirstRunTutorial';
import { useTutorialStore } from '@/ui/tutorial/tutorialState';

/** Two sentences share verse 1:1. Invented text. */
const sentence = (verse: number, from: number, [noun, verb]: [string, string]) => `<sentence>
  <p><milestone unit="verse" id="XXX 1:${verse}">XXX 1:${verse}</milestone></p>
  <wg class="cl"><w xml:id="n${verse}${from}1" ref="XXX 1:${verse}!${from}" role="s" class="noun" case="nominative" lemma="${noun}">${noun}</w>
  <w xml:id="n${verse}${from}2" ref="XXX 1:${verse}!${from + 1}" role="v" class="verb" mood="indicative" lemma="${verb}">${verb}</w></wg></sentence>`;
const xml = `<book id="XXX">${sentence(1, 1, ['λόγος', 'λέγει'])}${sentence(1, 3, ['θεός', 'βλέπει'])}${sentence(2, 1, ['νόμος', 'μένει'])}</book>`;
const docsOf = (book: string) => lowfatToDocuments(xml, {
  book, dialect: sblgntDialect, docIdPrefix: 'sblgnt', sourceId: 'macula-greek-sblgnt-lowfat',
});

const blank = useEditorStore.getState().doc;
const store = () => useEditorStore.getState();
const ok = () => Promise.resolve(new Response(xml));
const fetchMock = vi.fn((_url: string) => ok());
const start = () => render(createElement(StrictMode, null, createElement(PassageOpener), createElement(FirstRunTutorial)));
const closeApp = () => {
  cleanup();
  useEditorStore.setState({ doc: blank, baseDoc: null, gntPassages: [], gntIndex: -1 });
};
/** happy-dom does not fire hashchange for every way of setting the hash, so send it. */
const go = (hash: string) => {
  window.history.replaceState(null, '', hash);
  window.dispatchEvent(new Event('hashchange'));
};
const isOpen = (title: string) => waitFor(() => expect(store().doc.title).toBe(title));

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/');
  fetchMock.mockReset().mockImplementation(ok);
  vi.stubGlobal('fetch', fetchMock);
  useTutorialStore.setState({ active: false, postponed: false, stepId: 'pick' });
  useEditorStore.setState({ firstRun: false });
  closeApp();
});
afterEach(() => {
  if (useGuidedStore.getState().active) useGuidedStore.getState().leave();
  closeApp();
  vi.unstubAllGlobals();
});

/** A last session on Mark 1:2. */
async function leaveSession(): Promise<KrDocument> {
  const docs = docsOf('Mark');
  openSentences(docs, new Set([docs[2]!.id]), { corpus: 'gnt' });
  await new Promise((r) => setTimeout(r, 20)); // saved in the background
  const { doc } = store();
  closeApp();
  return doc;
}

describe('PassageOpener', () => {
  it('opens a link in place of the last session, once under StrictMode, and clears the hash', async () => {
    await leaveSession();
    const load = vi.spyOn(store(), 'loadDocument');
    window.history.replaceState(null, '', '/#open=gnt:12:1:1');
    start();
    await isOpen('Colossians 1:1');
    expect(store().doc.tokens).toHaveLength(4); // both sentences
    expect(store().mode).toBe('parsed');
    expect(store().gntPassages).toHaveLength(3);
    expect(load).toHaveBeenCalledTimes(1);
    expect(window.location.hash).toBe('');
    load.mockRestore();
  });

  it('opens only the sentence of the word', async () => {
    window.history.replaceState(null, '', '/#open=gnt:12:1:1:4');
    start();
    await waitFor(() => expect(store().doc.text).toBe('θεός βλέπει'));
    expect(store().gntIndex).toBe(1);
  });

  it('restores the last session without a link', async () => {
    const last = await leaveSession();
    start();
    await isOpen(last.title);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it.each([
    ['#open=gnt:12:1', /not valid/],
    ['#open=gnt:28:1:1', /not available/],
    ['#open=gnt:12:1:9', /Colossians 1:9 was not found/],
    ['#open=ot:1:51:1', /Genesis 51:1 was not found/],
  ])('restores the last session and says why for %s', async (hash, text) => {
    const last = await leaveSession();
    window.history.replaceState(null, '', `/${hash}`);
    start();
    await isOpen(last.title);
    expect(await screen.findByText(text)).toBeTruthy();
    expect(window.location.hash).toBe('');
    fireEvent.click(screen.getByText('OK'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('restores the last session when the load fails', async () => {
    const last = await leaveSession();
    fetchMock.mockImplementation(() => Promise.reject(new TypeError('offline')));
    window.history.replaceState(null, '', '/#open=gnt:12:1:1');
    start();
    expect(await screen.findByText(/Could not load Colossians/)).toBeTruthy();
    await isOpen(last.title);
  });

  it('wins over the first-run passage and holds the walkthrough back', async () => {
    useEditorStore.setState({ firstRun: true });
    window.history.replaceState(null, '', '/#open=gnt:12:1:2');
    start();
    await isOpen('Colossians 1:2');
    await new Promise((r) => setTimeout(r, 900));
    expect(useTutorialStore.getState().active).toBe(false);
    expect(store().doc.title).toBe('Colossians 1:2');
  });

  it('follows a link while the app is open, and the same link again', async () => {
    await leaveSession();
    start();
    await isOpen('Mark 1:2');
    go('#open=gnt:12:1:1');
    await isOpen('Colossians 1:1');
    go('#open=gnt:12:1:2');
    await isOpen('Colossians 1:2');
    go('#open=gnt:12:1:1');
    await isOpen('Colossians 1:1');
  });

  it('keeps the open passage when a later link is invalid', async () => {
    await leaveSession();
    start();
    await isOpen('Mark 1:2');
    go('#open=gnt:12:1:2');
    await isOpen('Colossians 1:2');
    go('#open=nonsense');
    expect(await screen.findByText(/not valid/)).toBeTruthy();
    expect(store().doc.title).toBe('Colossians 1:2');
  });

  it('does not replace a passage opened during a slow load; the newest link wins', async () => {
    const waiting: Record<string, () => void> = {};
    fetchMock.mockImplementation((url: string) => new Promise((resolve) => {
      waiting[/\d\d-\w+/.exec(url)![0]] = () => resolve(new Response(xml));
    }));
    window.history.replaceState(null, '', '/#open=gnt:12:1:1');
    start();
    await waitFor(() => expect(waiting['12-colossians']).toBeTruthy());
    const mark = docsOf('Mark');
    openSentences(mark, new Set([mark[2]!.id]), { corpus: 'gnt' });
    waiting['12-colossians']!();
    await waitFor(() => expect(window.location.hash).toBe(''));
    expect(store().doc.title).toBe('Mark 1:2');

    go('#open=gnt:12:1:1');
    go('#open=gnt:3:1:2');
    await waitFor(() => expect(waiting['03-luke']).toBeTruthy());
    waiting['03-luke']!();
    await isOpen('Luke 1:2');
    waiting['12-colossians']!();
    await new Promise((r) => setTimeout(r, 30));
    expect(store().doc.title).toBe('Luke 1:2');
  });

  it('leaves guided exploration and Discourse, which would hide the passage', async () => {
    await leaveSession();
    start();
    await isOpen('Mark 1:2');
    useGuidedStore.getState().enter('greek');
    store().setDiagramMode('discourse');
    go('#open=gnt:12:1:2');
    await isOpen('Colossians 1:2');
    expect(useGuidedStore.getState().active).toBe(false);
    expect(store().diagramMode).not.toBe('discourse');
  });

  it('shows saved edits, and a further edit keeps them', async () => {
    window.history.replaceState(null, '', '/#open=gnt:12:1:2');
    start();
    await isOpen('Colossians 1:2');
    const { id } = store().doc;
    const [first, second] = store().doc.syntax.nodes.filter((n) => n.tokenIds.length);
    store().updateNode(first!.id, { label: 'one' });
    const saved = JSON.stringify(loadPatch(id));
    expect(saved).toContain('one');
    closeApp();

    window.history.replaceState(null, '', '/#open=gnt:12:1:2');
    start();
    await isOpen('Colossians 1:2');
    expect(JSON.stringify(loadPatch(id))).toBe(saved);
    expect(store().doc.syntax.nodes.find((n) => n.id === first!.id)!.label).toBe('one');
    store().updateNode(second!.id, { label: 'two' });
    expect(JSON.stringify(loadPatch(id))).toContain('one');
    expect(JSON.stringify(loadPatch(id))).toContain('two');
  });
});
