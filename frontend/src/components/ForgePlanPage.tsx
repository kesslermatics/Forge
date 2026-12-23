import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, ChevronRight, History, Library, Pencil, Plus, Share } from 'lucide-react';
import { completeForgeCourse, startForgeSession } from '../api/api';
import type { ForgePlan } from '../api/api';
import PageLoad from '../loading/PageLoad';
import { planPage, warmOn } from '../loading/pages';
import type { PlanData } from '../loading/pages';
import { usePageData } from '../loading/usePageData';
import type { PageData } from '../loading/usePageData';
import ForgeProgramExportDialog from './ForgeProgramExportDialog';
import ProgramChain, { LooseDays } from './forge/ProgramChain';
import ProgramCheck from './forge/ProgramCheck';
import ProgramEditorSheet from './forge/ProgramEditorSheet';
import { DIM, EMBER, EMBER_BORDER, HOT, TEXT } from './forge/workshop';

const LIBRARY = [
  { icon: <Library size={18} />, label: 'Übungen & Geräte', hint: 'Bibliothek, Rekorde, Gewichtsstufen', to: '/forge/exercises' },
  { icon: <History size={18} />, label: 'Verlauf', hint: 'Alle abgeschlossenen Trainings', to: '/forge/history' },
];

export default function ForgePlanPage() {
  const page = usePageData(planPage);
  return <div className="space-y-5">
    <header><h1 className="forge-display text-[38px]" style={{ color: TEXT }}>Dein Training</h1></header>
    <PageLoad id="plan" data={page.data} error={page.error} onRetry={page.retry} cards={[48, 230, 60, 60, 60, 72, 118]} className="space-y-6">
      {(data) => <PlanBody data={data} page={page} />}
    </PageLoad>
  </div>;
}

function PlanBody({ data: { plans, programs, overview }, page }: { data: PlanData; page: PageData<PlanData> }) {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [startingKey, setStartingKey] = useState<string | null>(null);
  const program = programs.find((item) => item.is_active) ?? programs[0] ?? null;
  const inProgram = new Set(program?.routines.map((routine) => routine.plan.id));
  const loose = plans.filter((plan) => !inProgram.has(plan.id));

  /** Starts a day straight from the list (courses are just marked done). */
  const start = async (plan: ForgePlan, key: string) => {
    if (startingKey) return;
    setStartingKey(key); setError(null);
    try {
      if (plan.plan_type === 'course') {
        await completeForgeCourse(plan.id, program?.id);
        await page.reload();
      } else {
        const session = await startForgeSession(plan.id, program?.id);
        navigate(`/forge/session/${session.id}?prepare=1`);
        return;
      }
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Training konnte nicht gestartet werden.');
    }
    setStartingKey(null);
  };
  const list = { days: overview?.days, startingKey, onOpen: (plan: ForgePlan) => navigate(`/forge/days/${plan.id}`), onStart: (plan: ForgePlan, key: string) => void start(plan, key) };

  if (!plans.length) return <>
    <div className="card-forge p-7 text-center"><BookOpen className="mx-auto" size={24} style={{ color: EMBER }} /><p className="mt-3 text-[15px] font-medium" style={{ color: TEXT }}>Bau deinen ersten Trainingstag</p><p className="mt-1 text-[12.5px]" style={{ color: DIM }}>Übungen wählen, Reihenfolge festlegen, Satzanzahl planen.</p><button type="button" onClick={() => navigate('/forge/days/new')} className="btn-forge mt-4 inline-flex h-11 items-center gap-2"><Plus size={15} />Trainingstag anlegen</button></div>
    <LibraryLinks />
  </>;

  return <>
    {error && <p role="alert" className="rounded-2xl px-4 py-3 text-[12.5px]" style={{ color: '#fca5a5', background: 'rgba(248,113,113,0.1)' }}>{error}</p>}

    <section aria-label="Programm">
      {program ? <>
        <div className="mb-3 flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="line-clamp-2 text-[17px] font-semibold leading-snug" style={{ color: TEXT }}>{program.name}</h2>
            <p className="mt-0.5 text-[12.5px]" style={{ color: DIM }}>{program.mode === 'weekly' ? 'Wochenplan' : `Rotation · ${program.routines.length} ${program.routines.length === 1 ? 'Tag' : 'Tage'}`}</p>
          </div>
          <button type="button" onClick={() => setExportOpen(true)} aria-label="Programm exportieren" className="tap flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={{ color: EMBER, background: 'rgba(255,154,60,0.08)' }}><Share size={16} /></button>
          <button type="button" onClick={() => setEditorOpen(true)} className="tap flex h-11 shrink-0 items-center gap-2 rounded-full px-4 text-[13px] font-semibold" style={{ color: HOT, background: 'rgba(255,154,60,0.08)' }}><Pencil size={14} />Ablauf</button>
        </div>
        <ProgramChain program={program} {...list} />
      </> : <button type="button" onClick={() => setEditorOpen(true)} className="tap flex w-full items-center gap-3 rounded-[22px] p-4 text-left" style={{ background: 'linear-gradient(150deg, rgba(255,122,26,0.14), rgba(255,247,235,0.02) 70%)', border: `1px solid ${EMBER_BORDER}` }}>
        <span className="min-w-0 flex-1"><span className="block text-[16px] font-semibold" style={{ color: HOT }}>Ablauf festlegen</span><span className="mt-1 block text-[12.5px] leading-relaxed" style={{ color: DIM }}>In welcher Reihenfolge oder an welchen Tagen du trainierst.</span></span>
        <ChevronRight size={18} style={{ color: EMBER }} />
      </button>}
    </section>

    <section>
      {loose.length > 0 && <>
        <h2 className="mb-1 text-[17px] font-semibold" style={{ color: TEXT }}>{program ? 'Nicht im Ablauf' : 'Trainingstage'}</h2>
        <LooseDays plans={loose} {...list} />
      </>}
      <button type="button" onClick={() => navigate('/forge/days/new')} {...warmOn('/forge/days/new')} className={`tap flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-[13.5px] font-medium ${loose.length ? 'mt-3' : ''}`} style={{ color: EMBER, border: '1px dashed rgba(255,154,60,0.38)' }}><Plus size={16} />Neuer Trainingstag</button>
    </section>

    {overview?.program_check && <ProgramCheck check={overview.program_check} />}
    <LibraryLinks />

    {editorOpen && <ProgramEditorSheet program={program} plans={plans} overview={overview}
      onClose={() => setEditorOpen(false)}
      onSaved={(saved) => {
        page.update((current) => ({ ...current, programs: [...current.programs.filter((item) => item.id !== saved.id), saved] }));
        setEditorOpen(false);
        // The program check on the page follows the saved program.
        void page.reload();
      }} />}
    {exportOpen && program && <ForgeProgramExportDialog program={program} onClose={() => setExportOpen(false)} />}
  </>;
}

/** Rarely needed, so small and at the end. */
function LibraryLinks() {
  const navigate = useNavigate();
  return <nav className="overflow-hidden rounded-[18px]" style={{ border: `1px solid ${EMBER_BORDER}` }} aria-label="Bibliothek">
    {LIBRARY.map((item, index) => <button key={item.to} type="button" onClick={() => navigate(item.to)} {...warmOn(item.to)} className="tap flex w-full items-center gap-3 px-4 py-3.5 text-left" style={{ borderTop: index ? `1px solid ${EMBER_BORDER}` : 'none', background: 'rgba(255,247,235,0.02)' }}>
      <span style={{ color: EMBER }}>{item.icon}</span>
      <span className="min-w-0 flex-1"><span className="block text-[14px] font-medium" style={{ color: TEXT }}>{item.label}</span><span className="block text-[11.5px]" style={{ color: DIM }}>{item.hint}</span></span>
      <ChevronRight size={16} style={{ color: DIM }} />
    </button>)}
  </nav>;
}
