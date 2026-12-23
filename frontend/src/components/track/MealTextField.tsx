import { useLayoutEffect, useRef } from 'react';
import FreshWords from './FreshWords';
import { MAX_TEXT, type MealText } from './mealText';

/** The open text field of the food sheets: as tall as its text, so there is no box in a box, and dictated words light up in it. */
export default function MealTextField({ field, label, placeholder, large = false, onWrite, onSubmit }: {
  field: MealText;
  label: string;
  placeholder: string;
  /** The sheet is about this field: it has room for a few lines and the cursor is in it from the start. */
  large?: boolean;
  onWrite: (text: string) => void;
  /** Ctrl or Cmd with Enter. */
  onSubmit: () => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const { text, fresh, dictated, settle } = field;
  useLayoutEffect(() => {
    const area = ref.current;
    if (!area) return;
    area.style.height = '0px';
    area.style.height = `${area.scrollHeight}px`;
  }, [text]);
  // A long text scrolls inside its field; the words that light up would lie in the wrong place then.
  useLayoutEffect(() => {
    const area = ref.current;
    if (!area || !dictated) return;
    if (area.scrollHeight > area.clientHeight + 1) { area.scrollTop = area.scrollHeight; settle(); }
  }, [dictated, settle]);

  return <div className="relative">
    <textarea ref={ref} value={text} onChange={(event) => onWrite(event.target.value)} rows={1} maxLength={MAX_TEXT} data-autofocus={large ? '' : undefined}
      placeholder={placeholder} aria-label={label} data-fresh={fresh !== null} className={`smart-source smart-field ${large ? 'min-h-[78px]' : ''}`}
      onKeyDown={(event) => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); onSubmit(); } }} />
    {fresh !== null && <FreshWords key={dictated} text={text} from={fresh} onDone={settle} />}
  </div>;
}
