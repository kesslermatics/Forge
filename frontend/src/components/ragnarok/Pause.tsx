import NightSheet from './NightSheet';
import { NIGHT, shortDate } from './theme';

/**
 * Phase 8: ill or away, the city pauses. The creature waits (afterwards the fight goes on with the days it had
 * left), the devices gather no dust, the trial rests and starts again. Training still counts.
 */
export function PauseSheet({ since, busy, error, onPause, onClose }: {
  since: string | null;
  busy: boolean;
  error: string | null;
  onPause: (on: boolean) => void;
  onClose: () => void;
}) {
  return <NightSheet label="Pause" onClose={onClose} title={<>
    <p className="text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ color: NIGHT.moon }}>{since ? `Pause seit ${shortDate(since)}` : 'Krank oder im Urlaub?'}</p>
    <h2 className="forge-display mt-1 text-[28px] leading-[1.05]">{since ? 'Deine Stadt ruht' : 'Stadt pausieren'}</h2>
  </>}>
    <p className="mt-2 text-[14.5px] leading-relaxed" style={{ color: NIGHT.text }}>
      {since ? 'Solange du weg bist:' : 'Bis du wieder da bist:'}
    </p>
    <ul className="mt-2 space-y-2 text-[14px] leading-relaxed" style={{ color: NIGHT.dim }}>
      <li>Das Wesen wartet. Danach hast du genau die Tage, die noch übrig waren.</li>
      <li>Deine Herzstücke setzen keinen Staub an.</li>
      <li>Die Prüfung ruht und beginnt danach mit allen acht Tagen von vorn.</li>
    </ul>
    <p className="mt-3 text-[12.5px] leading-relaxed" style={{ color: NIGHT.faint }}>
      Training zählt weiter. Die Seite in der Story und die Karte auf Home schweigen. Nur Ragnarök im November wartet nicht:
      Pausierte Tage einer Welle nehmen ihr Leben, gewinnen kannst du sie in der Pause aber nicht.
    </p>
    {error && <p className="mt-3 text-[13px]" style={{ color: NIGHT.danger }}>{error}</p>}
    <div className="mt-5 flex items-center justify-between gap-3">
      <button type="button" onClick={onClose} className="tap text-[14px]" style={{ color: NIGHT.dim }}>{since ? 'Pause lassen' : 'Doch nicht'}</button>
      <button type="button" disabled={busy} onClick={() => onPause(!since)} className="tap rounded-full px-5 py-2.5 text-[14px] font-semibold disabled:opacity-40"
        style={since ? { color: '#1d0f03', background: `linear-gradient(180deg, ${NIGHT.gold}, ${NIGHT.goldDeep})` } : { color: NIGHT.text, border: `1px solid ${NIGHT.line}` }}>
        {since ? 'Weiter spielen' : 'Pause beginnen'}
      </button>
    </div>
  </NightSheet>;
}

/** Under the coins while paused, in place of the creature's bar. */
export function PauseNote({ since, onOpen }: { since: string; onOpen: () => void }) {
  return <button type="button" onClick={onOpen} className="tap pointer-events-auto mt-3 block max-w-sm text-left text-[13px] leading-snug">
    <span className="forge-display text-[15px] uppercase tracking-[0.08em]" style={{ color: NIGHT.moon }}>Pause</span>
    <span style={{ color: NIGHT.dim }}> · seit {shortDate(since)}, das Wesen wartet</span>
    <span className="mt-0.5 block text-[12px]" style={{ color: NIGHT.faint }}>Weiter spielen ›</span>
  </button>;
}
