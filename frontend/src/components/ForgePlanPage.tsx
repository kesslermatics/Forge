import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, ChevronRight, Copy, History, Library, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { completeForgeCourse, createForgePlan, deleteForgePlan, getForgePlanOverview, getForgePlans, getForgePrograms, startForgeSession } from '../api/api';
import type { ForgePlan, ForgePlanInput, ForgePlanOverview, ForgeProgram } from '../api/api';
import ConfirmDialog from './ConfirmDialog';
import ForgeProgramExportDialog from './ForgeProgramExportDialog';
import ForgeSheet from './ForgeSheet';
import ProgramHero from './forge/ProgramHero';
import ProgramCheck from './forge/ProgramCheck';
import ProgramEditorSheet from './forge/ProgramEditorSheet';
import TrainingDayCard from './forge/TrainingDayCard';
import { DIM as W_DIM, EMBER, EMBER_BORDER, TEXT as W_TEXT } from './forge/workshop';

const ACCENT = '#ff9a3c'; const TEXT = '#f2ece0'; const DIM = 'rgba(242,236,226,0.5)'; const BORDER = 'rgba(255,154,60,0.12)';

/** Copy only the structure of a plan (exercises, set types, profiles, notes). */
const copyInput = (plan: ForgePlan, position: number): ForgePlanInput => ({
  name: `${plan.name} (Kopie)`.slice(0, 255),
  description: plan.description,
  plan_type: plan.plan_type,
  default_duration_minutes: plan.default_duration_minutes,
  position,
  exercises: plan.exercises.map((entry) => ({
    exercise_id: entry.exercise.id,
    machine_profile_id: entry.machine_profile?.id ?? null,
    notes: entry.notes,
    sets: entry.sets.map((set) => ({ set_type: set.set_type })),
  })),
});

/** The last state of the page for this app run: switching back to the tab shows it at once and refreshes quietly. */
let lastSeen: { plans: ForgePlan[]; programs: ForgeProgram[]; overview: ForgePlanOverview | null } | null = null;

export default function ForgePlanPage() {
  const navigate = useNavigate();
  const [cached] = useState(() => lastSeen);
  const [plans, setPlans] = useState<ForgePlan[]>(cached?.plans ?? []);
  const [programs, setPrograms] = useState<ForgeProgram[]>(cached?.programs ?? []);
  const [loading, setLoading] = useState(!cached);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [menuPlan, setMenuPlan] = useState<ForgePlan | null>(null);
  const [deletePlan, setDeletePlan] = useState<ForgePlan | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [overview, setOverview] = useState<ForgePlanOverview | null>(cached?.overview ?? null);
  const [startingId, setStartingId] = useState<string | null>(null);
  const activeProgram = useMemo(() => programs.find((program) => program.is_active) ?? programs[0] ?? null, [programs]);

  useEffect(() => {
    Promise.all([getForgePlans(), getForgePrograms()])
      .then(([loadedPlans, loadedPrograms]) => { setPlans(loadedPlans.sort((a, b) => a.position - b.position)); setPrograms(loadedPrograms); })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : 'Forge konnte nicht geladen werden.'))
      .finally(() => setLoading(false));
    // Stats are a bonus: without them the page still shows the plan.
    getForgePlanOverview().then(setOverview).catch(() => undefined);
  }, []);
  useEffect(() => { if (!loading) lastSeen = { plans, programs, overview }; }, [loading, plans, programs, overview]);

  /** Starts a day straight from its card (courses are just marked done). */
  const startDay = async (plan: ForgePlan) => {
    if (startingId) return;
    setStartingId(plan.id); setError(null);
    try {
      if (plan.plan_type === 'course') {
        await completeForgeCourse(plan.id, activeProgram?.id);
        const [loadedPrograms, loadedOverview] = await Promise.all([getForgePrograms(), getForgePlanOverview().catch(() => null)]);
        setPrograms(loadedPrograms); if (loadedOverview) setOverview(loadedOverview);
        return;
      }
      const session = await startForgeSession(plan.id, activeProgram?.id);
      navigate(`/forge/session/${session.id}?prepare=1`);
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Training konnte nicht gestartet werden.');
    } finally { setStartingId(null); }
  };

  const duplicate = async (plan: ForgePlan) => {
    setMenuPlan(null); setBusy(true); setError(null);
    try { const copy = await createForgePlan(copyInput(plan, plans.length)); setPlans((current) => [...current, copy]); }
    catch (caught: unknown) { setError(caught instanceof Error ? caught.message : 'Trainingstag konnte nicht dupliziert werden.'); }
    finally { setBusy(false); }
  };

  const removePlan = async () => {
    if (!deletePlan) return;
    setBusy(true); setError(null);
    try {
      await deleteForgePlan(deletePlan.id);
      setPlans((current) => current.filter((plan) => plan.id !== deletePlan.id));
      setPrograms(await getForgePrograms());
      setDeletePlan(null);
    } catch (caught: unknown) { setError(caught instanceof Error ? caught.message : 'Trainingstag konnte nicht gelöscht werden.'); }
    finally { setBusy(false); }
  };

  if (loading) return <div className="flex justify-center py-24"><Loader2 className="animate-spin" style={{ color: EMBER }} /></div>;

  const nextPlanId = activeProgram?.mode === 'rotation' && activeProgram.routines.length
    ? activeProgram.routines[activeProgram.rotation_cursor % activeProgram.routines.length]?.plan.id
    : activeProgram?.mode === 'weekly'
      ? activeProgram.routines.find((routine) => (routine.weekdays ?? []).includes((new Date().getDay() + 6) % 7))?.plan.id
      : undefined;

  return <div className={`space-y-5 ${cached ? '' : 'forge-anim'}`}>
    <header><h1 className="forge-display text-[38px]" style={{ color: TEXT }}>Dein Training</h1></header>
    {error && <div className="rounded-2xl px-4 py-3 text-[12px]" style={{ color: '#fca5a5', background: 'rgba(248,113,113,0.1)' }}>{error}</div>}

    <ProgramHero program={activeProgram} canEdit={plans.length > 0} onEdit={() => setEditorOpen(true)} onExport={() => setExportOpen(true)} />

    <section className="space-y-3">
      <div className="flex items-end justify-between">
        <h2 className="text-[18px] font-semibold" style={{ color: W_TEXT }}>Trainingstage</h2>
        <button type="button" onClick={() => navigate('/forge/days/new')} className="tap flex h-10 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium relative hit" style={{ color: EMBER, background: 'rgba(255,154,60,0.08)' }}><Plus size={15} />Neuer Tag</button>
      </div>
      {plans.map((plan) => <TrainingDayCard key={plan.id} plan={plan} stats={overview?.days[plan.id]} next={plan.id === nextPlanId}
        starting={startingId === plan.id} onOpen={() => navigate(`/forge/days/${plan.id}`)} onStart={() => void startDay(plan)} onMenu={() => setMenuPlan(plan)} />)}
      {!plans.length && <div className="card-forge p-7 text-center"><BookOpen className="mx-auto" size={24} style={{ color: EMBER }} /><p className="mt-3 text-[15px] font-medium" style={{ color: TEXT }}>Bau deinen ersten Trainingstag</p><p className="mt-1 text-[12px]" style={{ color: DIM }}>Übungen wählen, Reihenfolge festlegen, Satzanzahl planen.</p><button type="button" onClick={() => navigate('/forge/days/new')} className="btn-forge mt-4 inline-flex h-11 items-center gap-2"><Plus size={15} />Trainingstag anlegen</button></div>}
    </section>

    {overview?.program_check && <ProgramCheck check={overview.program_check} />}

    {/* Rarely needed, so small and at the end. */}
    <nav className="overflow-hidden rounded-[18px]" style={{ border: `1px solid ${EMBER_BORDER}` }} aria-label="Bibliothek">
      {[
        { icon: <Library size={18} />, label: 'Übungen & Geräte', hint: 'Bibliothek, Rekorde, Gewichtsstufen', to: '/forge/exercises' },
        { icon: <History size={18} />, label: 'Verlauf', hint: 'Alle abgeschlossenen Trainings', to: '/forge/history' },
      ].map((item, index) => <button key={item.to} type="button" onClick={() => navigate(item.to)} className="tap flex w-full items-center gap-3 px-4 py-3.5 text-left" style={{ borderTop: index ? `1px solid ${EMBER_BORDER}` : 'none', background: 'rgba(255,247,235,0.02)' }}>
        <span style={{ color: EMBER }}>{item.icon}</span>
        <span className="min-w-0 flex-1"><span className="block text-[14px] font-medium" style={{ color: W_TEXT }}>{item.label}</span><span className="block text-[11.5px]" style={{ color: W_DIM }}>{item.hint}</span></span>
        <ChevronRight size={16} style={{ color: W_DIM }} />
      </button>)}
    </nav>

    {editorOpen && <ProgramEditorSheet program={activeProgram} plans={plans} overview={overview}
      onClose={() => setEditorOpen(false)}
      onSaved={(saved) => {
        setPrograms((current) => [...current.filter((program) => program.id !== saved.id), saved]);
        setEditorOpen(false);
        // The program check on the page follows the saved program.
        getForgePlanOverview().then(setOverview).catch(() => undefined);
      }} />}

    {menuPlan && <ForgeSheet label="Aktionen" onClose={() => setMenuPlan(null)}>
      <div className="flex items-center justify-between pb-3"><p className="truncate text-[15px] font-semibold" style={{ color: TEXT }}>{menuPlan.name}</p><button type="button" onClick={() => setMenuPlan(null)} aria-label="Schließen" className="tap flex h-10 w-10 items-center justify-center rounded-full relative hit" style={{ color: DIM }}><X size={18} /></button></div>
      <div className="space-y-1.5">
        {[
          { icon: <Pencil size={18} />, label: 'Bearbeiten', onClick: () => navigate(`/forge/days/${menuPlan.id}`) },
          { icon: <Copy size={18} />, label: 'Duplizieren', onClick: () => void duplicate(menuPlan) },
          { icon: <Trash2 size={18} />, label: 'Löschen', danger: true, onClick: () => { setDeletePlan(menuPlan); setMenuPlan(null); } },
        ].map((item) => <button key={item.label} type="button" onClick={item.onClick} disabled={busy} className="tap flex w-full items-center gap-3 rounded-2xl p-3.5 text-left text-[14px] font-medium disabled:opacity-50" style={{ background: 'rgba(255,247,235,0.03)', border: `1px solid ${BORDER}`, color: item.danger ? '#fca5a5' : TEXT }}><span style={{ color: item.danger ? '#f87171' : ACCENT }}>{item.icon}</span>{item.label}<ChevronRight size={16} className="ml-auto" style={{ color: 'rgba(242,236,226,0.3)' }} /></button>)}
      </div>
    </ForgeSheet>}

    {exportOpen && activeProgram && <ForgeProgramExportDialog program={activeProgram} onClose={() => setExportOpen(false)} />}
    <ConfirmDialog open={Boolean(deletePlan)} busy={busy} destructive title="Trainingstag löschen?" description={deletePlan ? `„${deletePlan.name}“ wird dauerhaft entfernt. Dein Trainingsverlauf bleibt erhalten.` : ''} confirmLabel="Löschen" onCancel={() => setDeletePlan(null)} onConfirm={() => void removePlan()} />
  </div>;
}
