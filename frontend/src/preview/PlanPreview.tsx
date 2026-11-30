import MuscleGlyph from '../components/forge/MuscleGlyph';
import { muscleLabel } from '../components/forge/labels';

const SAMPLES: [string, string, string[]][] = [
  ['Bankdrücken', 'Chest', ['Triceps', 'Shoulders']],
  ['Schulterdrücken', 'Shoulders', ['Triceps']],
  ['Bizepscurls', 'Biceps', ['Forearms']],
  ['Crunches', 'Abs', []],
  ['Kniebeuge', 'Quadriceps', ['Glutes']],
  ['Latzug', 'Lats', ['Biceps']],
  ['Rudern', 'Back', ['Lats', 'Biceps']],
  ['Shrugs', 'Traps', []],
  ['Trizepsdrücken', 'Triceps', []],
  ['Rum. Kreuzheben', 'Hamstrings', ['Glutes', 'Back']],
  ['Hip Thrust', 'Glutes', ['Hamstrings']],
  ['Wadenheben', 'Calves', []],
  ['Unterarmcurls', 'Forearms', []],
  ['Burpees', 'Full Body', []],
];

/** /preview/plan: building blocks of the plan pages with invented data. */
export default function PlanPreview() {
  return <main className="min-h-dvh px-5 py-8" style={{ background: '#16130f', color: '#f2ece0' }}>
    <div className="mx-auto max-w-md">
      <h1 className="text-[24px] font-semibold">Muskelkarten</h1>
      <div className="mt-5 grid grid-cols-2 gap-3">
        {SAMPLES.map(([name, primary, secondary]) => <div key={name} className="flex items-center gap-3 rounded-2xl p-2.5" style={{ background: 'rgba(255,247,235,0.03)' }}>
          <MuscleGlyph primary={primary} secondary={secondary} size={44} />
          <div className="min-w-0"><p className="truncate text-[13.5px] font-semibold">{name}</p><p className="text-[11px]" style={{ color: 'rgba(242,236,226,0.5)' }}>{muscleLabel(primary)}</p></div>
        </div>)}
      </div>
      <div className="mt-6 flex items-end gap-3">{[28, 36, 44, 64].map((size) => <MuscleGlyph key={size} primary="Chest" secondary={['Triceps', 'Shoulders']} size={size} />)}</div>
    </div>
  </main>;
}
