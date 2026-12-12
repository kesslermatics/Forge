import { useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import NightSheet from './NightSheet';
import type { RagnarokLine } from './types';
import { NIGHT, dayLabel, signedXp } from './theme';

/**
 * The Chronik: every XP line, newest first and grouped by day. A tap on a line shows how it was counted.
 * Corrections stay visible as their own lines, so nothing changes silently.
 */
export default function Chronicle({ lines, today, onClose, onMore }: {
  lines: RagnarokLine[];
  today: string;
  onClose: () => void;
  onMore?: (beforeId: number) => Promise<RagnarokLine[]>;
}) {
  const [all, setAll] = useState(lines);
  const [open, setOpen] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(lines.length < 40);
  const days = useMemo(() => {
    const out: { day: string; lines: RagnarokLine[]; xp: number }[] = [];
    for (const line of all) {
      const last = out.at(-1);
      if (last && last.day === line.day) { last.lines.push(line); last.xp += line.xp; }
      else out.push({ day: line.day, lines: [line], xp: line.xp });
    }
    return out.sort((a, b) => b.day.localeCompare(a.day));
  }, [all]);

  const more = async () => {
    if (!onMore || !all.length) return;
    setLoading(true);
    try {
      const next = await onMore(all[all.length - 1].id);
      setAll([...all, ...next]);
      if (next.length < 40) setDone(true);
    } finally { setLoading(false); }
  };

  return <NightSheet label="Chronik" onClose={onClose} title={<>
    <p className="text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ color: NIGHT.moon }}>Spielprotokoll</p>
    <h2 className="forge-display mt-1 text-[30px] leading-none">Chronik</h2>
  </>}>
    {!days.length && <p className="mt-4 text-[14px] leading-relaxed" style={{ color: NIGHT.dim }}>
      Noch nichts verbucht. Jeder Satz, jeder Bestwert, jeder getrackte Tag und jeder Blick auf die Waage landet hier.
    </p>}
    {days.map((group) => <section key={group.day} className="mt-5">
      <div className="flex items-baseline justify-between pb-1.5" style={{ borderBottom: `1px solid ${NIGHT.line}` }}>
        <h3 className="text-[12px] font-semibold uppercase tracking-[0.16em]" style={{ color: NIGHT.dim }}>{dayLabel(group.day, today)}</h3>
        <span className="forge-number text-[13px]" style={{ color: NIGHT.rune }}>{signedXp(Math.round(group.xp))} XP</span>
      </div>
      {group.lines.map((line) => {
        const expanded = open === line.id;
        const muted = line.kind === 'storno' || line.flags.includes('ausgesetzt') || Math.abs(line.xp) < 0.05;
        return <button key={line.id} type="button" onClick={() => setOpen(expanded ? null : line.id)} aria-expanded={expanded}
          className="block w-full py-2.5 text-left" style={{ borderBottom: `1px solid rgba(156,195,255,0.06)` }}>
          <span className="flex items-baseline gap-3">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14.5px]" style={{ color: muted ? NIGHT.dim : NIGHT.text }}>{line.title}</span>
              {line.kind !== 'regel' && <span className="text-[11.5px]" style={{ color: NIGHT.faint }}>
                {line.kind === 'storno' ? 'Gegenbuchung' : line.kind === 'korrektur' ? 'Korrektur' : 'Hinweis'}
              </span>}
              {line.flags.includes('ausgesetzt') && <span className="text-[11.5px]" style={{ color: NIGHT.danger }}> ausgesetzt</span>}
            </span>
            <span className="forge-number shrink-0 text-[15px]" style={{ color: line.xp > 0 ? NIGHT.text : NIGHT.dim }}>{signedXp(line.xp)}</span>
          </span>
          {expanded && <span className="mt-2 block rounded-[12px] px-3 py-2.5 text-[12.5px] leading-relaxed" style={{ background: 'rgba(156,195,255,0.05)', color: NIGHT.dim }}>
            <span className="block" style={{ color: NIGHT.text }}>{line.calc || '–'}</span>
            <span className="mt-1 block">{line.reason}</span>
            <span className="mt-1 block" style={{ color: NIGHT.faint }}>{line.rule_name} · Zeile {line.id}</span>
          </span>}
        </button>;
      })}
    </section>)}
    {onMore && !done && days.length > 0 && <button type="button" onClick={more} disabled={loading}
      className="tap mx-auto mt-5 flex items-center gap-2 rounded-full px-4 py-2 text-[13px]" style={{ color: NIGHT.text, border: `1px solid ${NIGHT.line}` }}>
      {loading && <Loader2 size={14} className="animate-spin" />} Ältere Einträge
    </button>}
  </NightSheet>;
}
