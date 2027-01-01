import { useEffect, useMemo, useRef, useState } from 'react';
import { useDiscourseStore } from '@/state';
import {
  DISCOURSE_SOURCES,
  discourseBooksFor,
  loadDiscourseBook,
  bookRefShapeOf,
  letteredRefs,
  estimateUnitCountOf,
  type DiscourseSourceId,
  type LoadedDiscourseBook,
} from '@/io';
import type { DiscourseGranularity } from '@/domain/schema';
import { compareRefs, parseRef, refLabel } from '@/domain/discourse';
import { DiscourseOutlineNav } from './DiscourseOutlineNav';

/**
 * DISCOURSE RANGE SELECTOR — the dedicated loader shown in the left panel
 * whenever the Discourse visualization is active. It replaces the syntax
 * sentence/checkbox picker (which returns untouched when the user leaves
 * Discourse mode) and writes ONLY to the discourse store: loading a range
 * never overwrites the currently loaded syntax sentence/passage.
 */

/** Ranges above this many units get a "very large" warning (not a block). */
const LARGE_RANGE_UNITS = 150;

export function DiscourseRangeSelector() {
  const sourceId = useDiscourseStore((s) => s.sourceId);
  const bookNum = useDiscourseStore((s) => s.bookNum);
  const startRef = useDiscourseStore((s) => s.startRef);
  const endRef = useDiscourseStore((s) => s.endRef);
  const granularity = useDiscourseStore((s) => s.granularity);
  const status = useDiscourseStore((s) => s.status);
  const error = useDiscourseStore((s) => s.error);
  const loadedTitle = useDiscourseStore((s) => s.doc?.title ?? null);
  const doc = useDiscourseStore((s) => s.doc);
  const [outlineOpen, setOutlineOpen] = useState(true);
  const setSourceId = useDiscourseStore((s) => s.setSourceId);
  const setBookNum = useDiscourseStore((s) => s.setBookNum);
  const setRange = useDiscourseStore((s) => s.setRange);
  const setGranularity = useDiscourseStore((s) => s.setGranularity);
  const loadRange = useDiscourseStore((s) => s.loadRange);

  const books = discourseBooksFor(sourceId);
  const book = books.find((b) => b.num === bookNum) ?? books[0]!;

  // The selected book's data (SW-cached) — syntax sentence docs OR an English
  // book — for the chapter/verse shape, the unit-count estimate, and to hand
  // straight to loadRange.
  const [loaded, setLoaded] = useState<LoadedDiscourseBook | null>(null);
  const [bookLoading, setBookLoading] = useState(false);
  const [bookError, setBookError] = useState<string | null>(null);
  const loadSeq = useRef(0);
  useEffect(() => {
    const seq = ++loadSeq.current;
    setLoaded(null);
    setBookError(null);
    setBookLoading(true);
    loadDiscourseBook(sourceId, book.num)
      .then((data) => {
        if (seq !== loadSeq.current) return;
        setLoaded(data);
        setBookLoading(false);
      })
      .catch((e) => {
        if (seq !== loadSeq.current) return;
        setBookError((e as Error).message);
        setBookLoading(false);
      });
  }, [sourceId, book.num]);

  // Chapter/verse shape of the loaded book (max verse per chapter).
  const shape = useMemo(
    () => (loaded ? bookRefShapeOf(loaded) : new Map<number, number>()),
    [loaded],
  );
  const chapters = useMemo(() => [...shape.keys()].sort((a, b) => a - b), [shape]);

  const lettered = useMemo(
    () => (loaded?.kind === 'syntax' ? letteredRefs(loaded.docs) : []),
    [loaded],
  );

  const first = `${chapters[0] ?? 1}:1`;
  const startAt = parseRef(startRef) ? startRef : first;
  const endAt = parseRef(endRef) ? endRef : startAt;
  const start = parseRef(startAt)!;
  const end = parseRef(endAt)!;

  // Keep the range inside the book once its shape is known.
  useEffect(() => {
    if (!chapters.length) return;
    const clampCh = (c: number) => Math.min(Math.max(c, chapters[0]!), chapters[chapters.length - 1]!);
    const clamp = (ref: string, p: { chapter: number; verse: number }) => {
      const c = clampCh(p.chapter);
      const v = Math.min(p.verse, shape.get(c) ?? p.verse);
      return c === p.chapter && v === p.verse ? ref : `${c}:${v}`;
    };
    const next0 = clamp(startAt, start);
    const next1 = clamp(endAt, end);
    if (next0 !== startRef || next1 !== endRef) setRange(next0, next1);
    // Only re-clamp when the book shape changes (not on every keystroke).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shape]);

  const estimate = useMemo(
    () => (loaded ? estimateUnitCountOf(loaded, startRef, endRef, granularity) : null),
    [loaded, startRef, endRef, granularity],
  );

  const atChapter = (c: number, verse: number) => `${c}:${Math.min(verse, shape.get(c) ?? 1)}`;
  // Every verse of a chapter, lettered ones in their places.
  const verseRefs = (c: number) =>
    [
      ...Array.from({ length: shape.get(c) ?? 1 }, (_, i) => `${c}:${i + 1}`),
      ...lettered.filter((ref) => parseRef(ref)?.chapter === c),
    ].sort(compareRefs);
  const verseOptions = (c: number) =>
    verseRefs(c).map((ref) => (
      <option key={ref} value={ref}>{refLabel(ref).slice(ref.indexOf(':') + 1)}</option>
    ));
  const wholeBook = () => {
    if (!chapters.length) return;
    setRange(verseRefs(chapters[0]!)[0]!, verseRefs(chapters[chapters.length - 1]!).at(-1)!);
  };
  const wholeChapter = (c: number) => setRange(verseRefs(c)[0]!, verseRefs(c).at(-1)!);

  const invalidRange = compareRefs(startAt, endAt) > 0;

  return (
    <div className="gnt-picker discourse-range">
      <p className="discourse-blurb">
        Discourse mode is an interpretive outline and relationship layer over a
        larger passage. Pick a range — a section, chapters, or a whole book.
        Loading it won’t change your open syntax passage.
      </p>
      <label className="field">
        <span>Source</span>
        <select value={sourceId} onChange={(e) => setSourceId(e.target.value as DiscourseSourceId)}>
          {DISCOURSE_SOURCES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Book</span>
        <select value={book.num} onChange={(e) => setBookNum(Number(e.target.value))}>
          {books.map((b) => (
            <option key={b.num} value={b.num}>
              {b.name}
            </option>
          ))}
        </select>
      </label>

      {bookLoading && <p className="discourse-note">Loading {book.name}…</p>}
      {bookError && <p className="discourse-error">{bookError}</p>}

      {loaded && chapters.length > 0 && (
        <>
          <div className="discourse-refrow" role="group" aria-label="Start reference">
            <span className="discourse-reflabel">From</span>
            <select
              aria-label="Start chapter"
              value={start.chapter}
              onChange={(e) => {
                const c = Number(e.target.value);
                setRange(atChapter(c, start.verse), endRef);
              }}
            >
              {chapters.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <span aria-hidden="true">:</span>
            <select
              aria-label="Start verse"
              value={startAt}
              onChange={(e) => setRange(e.target.value, endRef)}
            >
              {verseOptions(start.chapter)}
            </select>
          </div>
          <div className="discourse-refrow" role="group" aria-label="End reference">
            <span className="discourse-reflabel">To</span>
            <select
              aria-label="End chapter"
              value={end.chapter}
              onChange={(e) => {
                const c = Number(e.target.value);
                setRange(startRef, atChapter(c, end.verse));
              }}
            >
              {chapters.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <span aria-hidden="true">:</span>
            <select
              aria-label="End verse"
              value={endAt}
              onChange={(e) => setRange(startRef, e.target.value)}
            >
              {verseOptions(end.chapter)}
            </select>
          </div>

          <div className="row discourse-shortcuts">
            <button className="mini" onClick={wholeBook} title="Select the whole book">
              Whole book
            </button>
            <label className="discourse-chapter-shortcut">
              <span className="sr-only">Chapter shortcut</span>
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) wholeChapter(Number(e.target.value));
                }}
              >
                <option value="">Chapter…</option>
                {chapters.map((c) => (
                  <option key={c} value={c}>{c === 0 ? 'Prologue' : `Chapter ${c}`}</option>
                ))}
              </select>
            </label>
          </div>

          <label className="field">
            <span>Unit size</span>
            <select
              value={granularity}
              onChange={(e) => setGranularity(e.target.value as DiscourseGranularity)}
            >
              <option value="sentence">Sentence (recommended)</option>
              <option value="verse">Verse</option>
            </select>
          </label>

          {estimate != null && (
            <p className="discourse-note">
              ≈ {estimate} unit{estimate === 1 ? '' : 's'}
              {estimate > LARGE_RANGE_UNITS && (
                <span className="discourse-warn">
                  {' '}
                  — a very large range. It will load, but consider working a section
                  at a time.
                </span>
              )}
            </p>
          )}
          {invalidRange && (
            <p className="discourse-error">The start reference is after the end reference.</p>
          )}

          <div className="row">
            <button
              className="mini accept"
              disabled={invalidRange || status === 'loading'}
              onClick={() => loaded && void loadRange({ loaded })}
            >
              {status === 'loading' ? 'Loading…' : 'Load range'}
            </button>
          </div>
        </>
      )}

      {status === 'error' && error && <p className="discourse-error">{error}</p>}
      {status === 'loaded' && loadedTitle && (
        <p className="discourse-note">
          Loaded: <strong>{loadedTitle}</strong>
        </p>
      )}

      {/* Passage outline — a navigable table of contents for the loaded range.
          Lives here under Load range (formerly a canvas-toolbar toggle); the
          jump-to-unit behaviour scrolls the canvas via a [data-unit-id]
          querySelector, so it works from the left panel. Rendered only when a
          document is loaded, so there is never an empty frame. */}
      {doc && (
        <section className="discourse-outline-section">
          <button
            type="button"
            className="discourse-outline-toggle"
            aria-expanded={outlineOpen}
            onClick={() => setOutlineOpen((v) => !v)}
          >
            <span aria-hidden="true">{outlineOpen ? '▾' : '▸'}</span>
            Passage outline
          </button>
          {outlineOpen && <DiscourseOutlineNav doc={doc} />}
        </section>
      )}
    </div>
  );
}
