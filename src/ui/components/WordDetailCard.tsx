import type { ReactNode } from 'react';
import { useEditorStore } from '@/state';
import type { describeFunction } from '@/domain/model';
import type { KrDocument } from '@/domain/schema';
import { sourceOfDoc } from '@/io/sources';

export type WordSummary = NonNullable<ReturnType<typeof describeFunction>>;

/**
 * A word's Strong's number, shown in the detail popover as a one-tap whole-corpus
 * lemma search (drops the lemma into the Search tab). Falls back to "Find <lemma>
 * everywhere" when the token carries a lemma but no Strong's.
 */
export function StrongsRow({ doc, summary }: { doc: KrDocument; summary: WordSummary }) {
  const setSearchPrefill = useEditorStore((s) => s.setSearchPrefill);
  // Only the two Greek/Hebrew corpora are searchable, so an English custom doc
  // gets no lemma-search link.
  const searchLang = doc.language === 'grc' || doc.language === 'hbo' ? doc.language : undefined;
  const { strong, lemma } = summary;
  if (!searchLang || !lemma) return null;
  const lxx = sourceOfDoc(doc) === 'swete-lxx-lowfat';
  const link = (label: string, where: string, corpus?: 'lxx') => (
    <button
      type="button"
      className="kr-reveal-link"
      onClick={() => setSearchPrefill({ text: lemma, language: searchLang, corpus })}
      title={`Search ${where} for “${lemma}” (fills the Search tab; then hit search)`}
    >
      {label}
    </button>
  );
  const main = strong ? `${searchLang === 'grc' ? 'G' : 'H'}${strong}` : `Find “${lemma}”${lxx ? '' : ' everywhere'}`;
  return (
    <div className="kr-reveal-strongs">
      {strong && <>Strong’s </>}
      {lxx ? (
        <>{link(`${main} · find in the Septuagint`, 'the Septuagint', 'lxx')} · {link('New Testament', 'the New Testament')}</>
      ) : link(main, 'every book')}
    </div>
  );
}

/**
 * The fixed word-detail card: used by the HTML modes, by a selected word that has
 * no geometry to anchor a positioned popover to, and by both comparison panes.
 * It reads only the document it is given, never the store's open one.
 */
export function WordDetailCard({
  doc,
  summary,
  onClose,
  className = '',
  children,
}: {
  doc: KrDocument;
  summary: WordSummary;
  onClose: () => void;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div className={`kr-reveal html-reveal ${className}`.trim()} role="status">
      <button className="kr-reveal-close" title="Close (Esc)" aria-label="Close" onClick={onClose}>
        ✕
      </button>
      <div className="kr-reveal-word">
        {summary.word}
        {summary.lemma && summary.lemma !== summary.word && (
          <span className="kr-reveal-lemma"> · {summary.lemma}</span>
        )}
        {summary.gloss && <span className="kr-reveal-gloss"> · {summary.gloss}</span>}
      </div>
      {summary.translit && <div className="kr-reveal-translit">{summary.translit}</div>}
      <div className="kr-reveal-role">{summary.role}</div>
      <div className="kr-reveal-detail">{summary.detail}</div>
      {summary.grammar && <div className="kr-reveal-grammar">{summary.grammar}</div>}
      {summary.analysis && <div className="kr-reveal-analysis">Analysis: {summary.analysis}</div>}
      <StrongsRow doc={doc} summary={summary} />
      {children}
    </div>
  );
}
