import { useEffect } from 'react';

const WORD_MS = 45;
const LIGHT_MS = 700;

/** Lies exactly over the text field while dictated words arrive: they light up one after another. */
export default function FreshWords({ text, from, onDone }: { text: string; from: number; onDone: () => void }) {
  const parts = text.slice(from).split(/(\s+)/);
  const last = (parts.length / 2) * WORD_MS + LIGHT_MS;
  useEffect(() => {
    const timer = window.setTimeout(onDone, last);
    return () => window.clearTimeout(timer);
  }, [last, onDone]);
  return <p className="smart-source pointer-events-none absolute inset-0" aria-hidden="true">
    {text.slice(0, from)}
    {parts.map((part, index) => part.trim() ? <span key={index} className="smart-fresh-word" style={{ animationDelay: `${(index / 2) * WORD_MS}ms` }}>{part}</span> : part)}
  </p>;
}
