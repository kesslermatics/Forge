import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Check, Info, Loader2, SlidersHorizontal, X } from 'lucide-react';
import { getFeuerprobeLedger } from '../../api/api';
import type { FpLine } from '../../api/api';
import { useGoBack } from '../navigation';
import ForgeSheet from '../ForgeSheet';
import { FORGE_BUTTON } from '../forgeSession/shared';
import LineRow from './LineRow';
import LineSheet from './LineSheet';
import InfoSheet from './info/InfoSheet';
import { CHAPTER_FOR_RULE } from './info/chapters';
import { useBannerState } from './live';
import { DIM, FAINT, LINE, ME, PANEL, RULE_LABEL, TEXT, shortDay } from './theme';

type Who = 'alle' | 'ich' | 'gegner';
const PAGE = 60;
const WHO: [Who, string][] = [['alle', 'Beide'], ['ich', 'Ich'], ['gegner', 'Gegner']];

/**
 * The whole Zunftbuch: every booking of both with number, rule, calculation and status, newest first.
 * Filter by person, rule and day; each line opens with its history and its chapter of the explanation.
 */
export default function ZunftbuchPage() {
  const goBack = useGoBack('/feuerprobe');
  const { state } = useBannerState();
  const [who, setWho] = useState<Who>('alle');
  const [rule, setRule] = useState('');
  const [day, setDay] = useState('');
  const [lines, setLines] = useState<FpLine[] | null>(null);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<FpLine | null>(null);
  const [info, setInfo] = useState<{ chapter: string | null; line: FpLine | null } | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);

  const fetchPage = useCallback((before?: number) => getFeuerprobeLedger({ who, rule: rule || undefined, day: day || undefined, before, limit: PAGE }), [who, rule, day]);

  useEffect(() => {
    let alive = true;
    fetchPage()
      .then((page) => { if (alive) { setLines(page); setMore(page.length === PAGE); setError(null); } })
      .catch((caught: unknown) => { if (alive) setError(caught instanceof Error ? caught.message : 'Zunftbuch konnte nicht geladen werden.'); });
    return () => { alive = false; };
  }, [fetchPage]);

  const loadMore = async () => {
    if (!lines?.length) return;
    setBusy(true);
    try {
      const page = await fetchPage(lines[lines.length - 1].nr);
      setLines([...lines, ...page]); setMore(page.length === PAGE);
    } catch (caught: unknown) { setError(caught instanceof Error ? caught.message : 'Mehr laden ging nicht.'); }
    finally { setBusy(false); }
  };

  const filtered = who !== 'alle' || rule || day;
  return <div className="space-y-4 forge-anim pb-6">
    <header className="flex items-center gap-2">
      <button type="button" onClick={goBack} aria-label="Zurück" className="tap flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={{ color: ME, background: 'rgba(255,154,60,0.08)' }}><ArrowLeft size={19} /></button>
      <div className="min-w-0 flex-1">
        <h1 className="forge-display text-[34px] leading-none" style={{ color: TEXT }}>Zunftbuch</h1>
        <p className="mt-1 text-[12px]" style={{ color: DIM }}>Jede Buchung, nachrechenbar.</p>
      </div>
      <button type="button" onClick={() => setInfo({ chapter: 'zunftbuch', line: null })} aria-label="Zunftbuch erklärt" className="tap flex h-11 w-11 items-center justify-center rounded-full" style={{ color: ME, background: 'rgba(255,154,60,0.08)' }}><Info size={19} /></button>
    </header>

    <div className="space-y-2">
      <div className="grid grid-cols-3 gap-1 rounded-2xl p-1" role="radiogroup" aria-label="Person" style={{ background: 'rgba(255,247,235,0.04)' }}>
        {WHO.map(([value, label]) => <button key={value} type="button" role="radio" aria-checked={who === value} onClick={() => setWho(value)}
          className="tap h-9 rounded-xl text-[13px] font-semibold" style={{ color: who === value ? '#1d0f03' : DIM, background: who === value ? ME : 'transparent' }}>{label}</button>)}
      </div>
      <button type="button" onClick={() => setFilterOpen(true)} className="tap flex h-11 w-full items-center gap-2.5 rounded-2xl px-3.5 text-left" style={{ background: 'rgba(255,247,235,0.04)', border: `1px solid ${LINE}` }}>
        <SlidersHorizontal size={16} style={{ color: rule || day ? ME : DIM }} />
        <span className="min-w-0 flex-1 truncate text-[13.5px]" style={{ color: rule || day ? TEXT : DIM }}>
          {[rule ? RULE_LABEL[rule] : 'Alle Regeln', day ? `am ${shortDay(day)}` : 'alle Tage'].join(' · ')}
        </span>
        {filtered && <span role="button" tabIndex={0} onClick={(event) => { event.stopPropagation(); setWho('alle'); setRule(''); setDay(''); }} aria-label="Filter zurücksetzen" className="tap -mr-1 flex h-8 w-8 items-center justify-center rounded-full" style={{ color: DIM }}><X size={15} /></span>}
      </button>
    </div>

    {error && <p role="alert" className="rounded-2xl px-4 py-3 text-[13px]" style={{ color: '#fca5a5', background: 'rgba(239,68,68,0.08)' }}>{error}</p>}
    {lines === null && !error && <div className="flex justify-center py-16"><Loader2 className="animate-spin" style={{ color: ME }} /></div>}
    {lines && !lines.length && <p className="py-10 text-center text-[13px]" style={{ color: FAINT }}>{filtered ? 'Keine Zeilen für diesen Filter.' : 'Noch keine Buchungen. Die ersten kommen mit dem nächsten Abstich.'}</p>}
    {lines && lines.length > 0 && <section className="overflow-hidden rounded-3xl" style={PANEL}>
      {lines.map((line, i) => <LineRow key={line.nr} line={line} onOpen={setOpen} first={i === 0} />)}
    </section>}
    {more && <button type="button" disabled={busy} onClick={() => void loadMore()} className="tap flex h-11 w-full items-center justify-center gap-2 rounded-2xl text-[13px] font-semibold disabled:opacity-60" style={{ color: ME, background: 'rgba(255,154,60,0.08)' }}>
      {busy && <Loader2 size={15} className="animate-spin" />} Ältere Zeilen laden
    </button>}

    {open && <LineSheet line={open} onClose={() => setOpen(null)} onExplain={(line) => { setOpen(null); setInfo({ chapter: CHAPTER_FOR_RULE[line.rule] ?? null, line }); }} />}
    {info && <InfoSheet state={state} chapter={info.chapter} line={info.line} onClose={() => setInfo(null)} />}
    {filterOpen && <ForgeSheet label="Filter" onClose={() => setFilterOpen(false)}>
      <div className="space-y-4 pb-[env(safe-area-inset-bottom,0px)]">
        <div className="flex items-start gap-3">
          <h2 className="forge-display min-w-0 flex-1 text-[26px]" style={{ color: TEXT }}>Filter</h2>
          <button type="button" onClick={() => setFilterOpen(false)} aria-label="Schließen" className="tap -mr-1 flex h-10 w-10 items-center justify-center rounded-full" style={{ color: DIM }}><X size={19} /></button>
        </div>
        <div>
          <p className="mb-1.5 text-[12px] font-semibold" style={{ color: DIM }}>Regel</p>
          <div className="overflow-hidden rounded-2xl" role="radiogroup" aria-label="Regel" style={{ border: `1px solid ${LINE}` }}>
            {[['', 'Alle Regeln'], ...Object.entries(RULE_LABEL)].map(([id, label], i) => <button key={id || 'alle'} type="button" role="radio" aria-checked={rule === id} onClick={() => setRule(id)}
              className="tap flex w-full items-center gap-3 px-4 py-3 text-left text-[14px]" style={{ color: rule === id ? TEXT : DIM, borderTop: i ? `1px solid ${LINE}` : 'none', background: rule === id ? 'rgba(255,154,60,0.07)' : 'transparent' }}>
              <span className="min-w-0 flex-1">{label}</span>{rule === id && <Check size={16} style={{ color: ME }} />}
            </button>)}
          </div>
        </div>
        <label className="block">
          <span className="text-[12px] font-semibold" style={{ color: DIM }}>Tag</span>
          <span className="mt-1.5 flex gap-2">
            <input type="date" value={day} onChange={(event) => setDay(event.target.value)} className="h-12 min-w-0 flex-1 rounded-2xl px-3.5 text-[15px] outline-none" style={{ color: TEXT, background: 'rgba(255,247,235,0.04)', border: `1px solid ${LINE}`, colorScheme: 'dark' }} />
            {day && <button type="button" onClick={() => setDay('')} className="tap h-12 rounded-2xl px-4 text-[13px] font-semibold" style={{ color: DIM, background: 'rgba(255,247,235,0.05)' }}>Alle Tage</button>}
          </span>
        </label>
        <button type="button" onClick={() => setFilterOpen(false)} className="tap flex h-12 w-full items-center justify-center rounded-2xl text-[15px] font-semibold" style={FORGE_BUTTON}>Zeigen</button>
      </div>
    </ForgeSheet>}
  </div>;
}
