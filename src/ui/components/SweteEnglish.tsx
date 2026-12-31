import { Fragment, useEffect, useState } from 'react';
import {
  englishEdition,
  loadSweteEnglish,
  type SweteEnglishVerse,
  type SweteVerse,
} from '@/io/sweteEnglish';

const EDITION_NOTE = {
  bsb: 'Berean Standard Bible',
  web: 'World English Bible Updated',
  machine: 'Machine translation, not checked',
};

/** Whole verses under a Septuagint diagram; no word is linked to the Greek. */
export function SweteEnglish({ verses }: { verses: SweteVerse[] }) {
  const [result, setResult] = useState<{ key: string; rows?: SweteEnglishVerse[]; error?: string }>();
  const [attempt, setAttempt] = useState(0);
  const key = verses.map((v) => `${v.work}.${v.chapter}:${v.verse}`).join(' ');
  useEffect(() => {
    let live = true;
    setResult(undefined);
    loadSweteEnglish(verses).then(
      (rows) => live && setResult({ key, rows }),
      (e: Error) => live && setResult({ key, error: e.message }),
    );
    return () => {
      live = false;
    };
    // `key` names the verses.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);
  const current = result?.key === key ? result : undefined;
  const edition = englishEdition(verses[0]!);
  return (
    <div className="source-text english" title={EDITION_NOTE[edition]}>
      <div className={`source-edition${edition === 'machine' ? ' warning' : ''}`} role="note">
        {EDITION_NOTE[edition]}
      </div>
      {!current && <span className="src-none">Loading English…</span>}
      {current?.error && (
        <p role="alert">
          {current.error}{' '}
          <button className="mini" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </p>
      )}
      {current?.rows?.map((row) => (
        <Fragment key={row.label}>
          <span className="src-verse">{row.label}</span>
          {row.english && <span className="src-none">(English: {row.english}) </span>}
          {row.text ?? <span className="src-none">No English for this verse.</span>}{' '}
        </Fragment>
      ))}
    </div>
  );
}
