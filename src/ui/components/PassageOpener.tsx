import { useEffect, useRef, useState } from 'react';
import type { KrDocument } from '@/domain/schema';
import { GNT_BOOKS, OT_BOOKS, loadOtChapter, loadSblgntBook, type GntBook, type OtBook } from '@/io';
import { parsePassageLink, sentencesForLink, type PassageLink } from '@/io/passageLink';
import { loadSweteBooks, loadSweteChapter, type SweteBook } from '@/io/swete';
import { openSentences, useDiscourseStore, useEditorStore, useGuidedStore } from '@/state';
import { useTutorialStore } from '@/ui/tutorial/tutorialState';
import { Modal } from './common/Modal';

/** The book or chapter of a link, and the sentences to open. Throws a message for the reader. */
async function loadLinked(link: PassageLink): Promise<{ passages: KrDocument[]; ids: Set<string> }> {
  const { source, chapter, verse, word } = link;
  const books: (GntBook | OtBook | SweteBook)[] =
    source === 'gnt' ? GNT_BOOKS : source === 'ot' ? OT_BOOKS : await loadSweteBooks();
  const book = books.find((b) => b.num === link.book);
  if (!book) throw new Error('The link names a book that is not available here.');
  const label = (book as Partial<SweteBook>).chapterLabels?.[chapter - 1] ?? String(chapter);
  const verseRef = label ? `${label}:${verse}` : verse;
  const missing = `${book.name} ${verseRef} was not found in this text.`;
  if ('chapters' in book && chapter > book.chapters) throw new Error(missing);
  const passages = source === 'gnt' ? await loadSblgntBook(book as GntBook)
    : await (source === 'ot' ? loadOtChapter : loadSweteChapter)(book as OtBook, chapter);
  const at = sentencesForLink(passages, source, verseRef, word);
  if (!at.length) throw new Error(missing);
  return { passages, ids: new Set(at.map((i) => passages[i]!.id)) };
}

/** Notes what is open; the returned function tells whether the reader has since opened something else. */
function watchOpen(): () => boolean {
  const doc = useEditorStore.getState().doc.id;
  const guide = useGuidedStore.getState().selectedGuideId;
  const range = useDiscourseStore.getState().doc?.id;
  return () =>
    useEditorStore.getState().doc.id !== doc
    || useGuidedStore.getState().selectedGuideId !== guide
    // Discourse loads its last range by itself at startup; only a change of range counts.
    || (range !== undefined && useDiscourseStore.getState().doc?.id !== range);
}

/** Guided exploration and Discourse show other text in place of the open passage: leave them. */
function showSyntaxView() {
  if (useGuidedStore.getState().active) useGuidedStore.getState().leave();
  const editor = useEditorStore.getState();
  if (editor.diagramMode === 'discourse') editor.setDiagramMode('kellogg-reed');
}

/**
 * Decides which passage is open: the one a link names (`#open=…`, see
 * `io/passageLink.ts`), at startup or while the app runs, else the last session.
 */
export function PassageOpener() {
  const [message, setMessage] = useState<string | null>(null);
  // Refs, because StrictMode runs the effect twice: the startup step runs once.
  const started = useRef(false);
  const restorePending = useRef(true);
  const restoring = useRef<Promise<void>>();
  const attempt = useRef(0);

  useEffect(() => {
    const restore = () => {
      if (!restorePending.current) return;
      restorePending.current = false;
      restoring.current = useEditorStore.getState().restoreLastSession();
    };

    const follow = async () => {
      const link = parsePassageLink(window.location.hash);
      if (!link) return;
      const mine = ++attempt.current;
      setMessage(null);
      useTutorialStore.getState().postpone(true);
      await restoring.current; // else the restored session would look like the reader's own choice
      const movedOn = watchOpen();
      let linked: Awaited<ReturnType<typeof loadLinked>> | undefined;
      let error = 'This link to a passage is not valid.';
      try {
        if (link !== 'invalid') linked = await loadLinked(link);
      } catch (e) {
        error = (e as Error).message;
      }
      if (mine !== attempt.current) return; // a newer link took over
      // With the link gone from the address, a reload restores the session, and the same link works again.
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
      if (movedOn()) {
        restorePending.current = false;
        return;
      }
      if (link !== 'invalid' && linked) {
        try {
          openSentences(linked.passages, linked.ids, { corpus: link.source === 'gnt' ? 'gnt' : 'ot' });
          restorePending.current = false;
          showSyntaxView();
          return;
        } catch {
          error = 'This passage could not be shown.';
        }
      }
      restore();
      setMessage(error);
    };

    if (!started.current) {
      started.current = true;
      if (parsePassageLink(window.location.hash)) {
        // restoreLastSession also loads this list; a link may run without it.
        useEditorStore.getState().refreshCustomParses();
        void follow();
      } else restore();
    }
    const onHashChange = () => void follow();
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  if (!message) return null;
  const close = () => {
    setMessage(null);
    useTutorialStore.getState().postpone(false);
  };
  return (
    <Modal
      title="Passage not opened"
      onClose={close}
      footer={<button className="btn primary" onClick={close}>OK</button>}
    >
      <p>{message}</p>
    </Modal>
  );
}
