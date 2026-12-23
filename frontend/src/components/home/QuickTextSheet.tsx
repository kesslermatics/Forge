import { useRef, useState } from 'react';
import { Check, X } from 'lucide-react';
import ForgeSheet from '../ForgeSheet';
import { haptic } from '../navigation';
import type { SheetAnchor } from '../sheetMorph';
import ActionButton from '../track/ActionButton';
import Collapse from '../track/Collapse';
import Dictation, { type DictationNote } from '../track/Dictation';
import MealTextField from '../track/MealTextField';
import SmartSettings from '../track/SmartSettings';
import { useHeightGlide } from '../track/glide';
import { useMealText } from '../track/mealText';
import { canRecord } from '../track/recorder';
import { DIM, SAND, TEXT } from '../track/trackUtils';
import { useSmartSettings } from '../track/useSmartTrack';

/**
 * The text function on Home: the same sheet as on a meal's page, for the whole day at once. It only takes the text;
 * the card behind it shows how the foods are recognised and go into their meals.
 */
export default function QuickTextSheet({ draft, anchor, onDraft, onSend, onClose }: {
  /** A text typed earlier and not sent. */
  draft: string;
  anchor: () => SheetAnchor | null;
  onDraft: (text: string) => void;
  onSend: (text: string) => void;
  onClose: () => void;
}) {
  const field = useMealText(draft);
  const [voice] = useState(canRecord);
  const [dictating, setDictating] = useState(false);
  const [note, setNote] = useState<DictationNote | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const { settings, error, change, flush } = useSmartSettings();
  const bodyRef = useRef<HTMLDivElement>(null);
  useHeightGlide(bodyRef, String(field.dictated));

  const ready = field.text.trim().length >= 2 && !dictating;
  const send = async () => {
    if (!ready || sending) return;
    haptic('tap');
    setSending(true);
    // The phone's keyboard makes room for what happens now.
    if (document.activeElement instanceof HTMLTextAreaElement) document.activeElement.blur();
    // The server reads the settings with the text: a just changed one must be stored first.
    await flush();
    onSend(field.text.trim());
  };

  const message: DictationNote | null = error ? { text: error, tone: 'error' } : note;
  // The text stays in the box while it closes.
  const [lastMessage, setLastMessage] = useState(message);
  if (message && (message.text !== lastMessage?.text || message.tone !== lastMessage.tone)) setLastMessage(message);

  return <ForgeSheet tone="fuel" column label="Essen eintippen" anchor={anchor} onClose={onClose}>
    <header className="flex shrink-0 items-center gap-2 px-4 pb-2.5">
      <h2 className="min-w-0 flex-1 text-[19px] font-semibold leading-snug tracking-tight" style={{ color: TEXT }}>Was hast du gegessen?</h2>
      <button type="button" onClick={onClose} aria-label="Schließen" className="tap hit relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full" style={{ color: DIM, background: 'rgba(255,247,235,0.05)' }}><X size={17} /></button>
    </header>
    <div ref={bodyRef} data-sheet-scroll className="smart-body min-h-0 flex-[0_1_auto] overflow-y-auto overscroll-contain px-4 pt-1">
      <MealTextField large field={field} label="Was hast du gegessen?" placeholder="z. B. morgens 50 g Haferflocken mit Milch, mittags ein Döner"
        onWrite={(text) => { field.write(text); onDraft(text); }} onSubmit={() => void send()} />
      <div className="pb-1 pt-3"><SmartSettings settings={settings} open={settingsOpen} onToggle={() => setSettingsOpen((open) => !open)} onChange={change} /></div>
    </div>
    <footer className="smart-footer relative shrink-0 px-4 pt-3">
      <Collapse open={Boolean(message)}>
        <p role={lastMessage?.tone === 'hint' ? 'status' : 'alert'} className="mb-3 rounded-xl px-3 py-2.5 text-[12.5px] leading-snug"
          style={lastMessage?.tone === 'hint' ? { color: SAND, background: 'rgba(239,192,98,0.09)' } : { color: '#fca5a5', background: 'rgba(248,113,113,0.1)' }}>{lastMessage?.text}</p>
      </Collapse>
      <div className="smart-actions" data-voice={voice}>
        <ActionButton id="send" label="Eintragen" icon={<Check size={17} strokeWidth={2.8} />} disabled={!ready} working={sending} onClick={() => void send()} />
        {voice && <Dictation active={!sending} onText={(spoken) => { setNote(null); onDraft(field.dictate(spoken)); }} onNote={setNote} onBusy={setDictating} />}
      </div>
    </footer>
  </ForgeSheet>;
}
