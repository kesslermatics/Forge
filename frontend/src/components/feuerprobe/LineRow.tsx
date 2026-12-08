import type { FpLine } from '../../api/api';
import { DIM, FAINT, LINE, ME, RIVAL, STATUS_COLOR, STATUS_LABEL, TEXT, shortDay, signed } from './theme';

/** One Zunftbuch line in a list: number, day, person, Funken, status, rule and the short calculation. */
export default function LineRow({ line, onOpen, first = false }: { line: FpLine; onOpen: (line: FpLine) => void; first?: boolean }) {
  const struck = line.status === 'storniert';
  // Who it belongs to shows as a strip of their fire on the left edge.
  return <button type="button" onClick={() => onOpen(line)} className="tap relative block w-full px-3.5 py-2.5 text-left" style={{ borderTop: first ? 'none' : `1px solid ${LINE}` }}>
    <span aria-hidden="true" className="absolute inset-y-1.5 left-0 w-[3px] rounded-r-full" style={{ background: line.own ? ME : RIVAL, boxShadow: `0 0 8px ${line.own ? ME : RIVAL}88` }} />
    <span className="flex items-baseline gap-2">
      <span className="forge-number w-11 shrink-0 text-[11px]" style={{ color: FAINT }}>#{line.nr}</span>
      <span className="h-1.5 w-1.5 shrink-0 self-center rounded-full" style={{ background: line.own ? ME : RIVAL }} aria-label={line.name} />
      <span className="min-w-0 flex-1 truncate text-[13.5px]" style={{ color: TEXT, textDecoration: struck ? 'line-through' : 'none', opacity: struck ? 0.6 : 1 }}>{line.title}</span>
      <span className={`forge-number shrink-0 text-[14px] ${line.status === 'glimmend' ? 'fp-glimmer' : ''}`} style={{ color: line.funken < 0 ? '#fca5a5' : line.funken > 0 ? TEXT : DIM }}>{signed(line.funken, 1)}</span>
    </span>
    <span className="mt-0.5 flex items-baseline gap-2 pl-[3.25rem] text-[11.5px]">
      <span className="shrink-0" style={{ color: FAINT }}>{shortDay(line.day)}</span>
      <span className="shrink-0 font-semibold" style={{ color: STATUS_COLOR[line.status] }}>{STATUS_LABEL[line.status]}</span>
      {line.flags.includes('nachgetragen') && <span className="shrink-0" style={{ color: DIM }}>nachgetragen</span>}
      <span className="min-w-0 flex-1 truncate" style={{ color: DIM }}>{line.calc}</span>
    </span>
  </button>;
}
