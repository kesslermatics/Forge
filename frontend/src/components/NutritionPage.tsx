import { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useGoBack } from './navigation';
import PageLoad from '../loading/PageLoad';
import { foodStatsPage } from '../loading/pages';
import { usePageData } from '../loading/usePageData';
import CalorieColumns from './nutrition/CalorieColumns';
import MealsCard from './nutrition/MealsCard';
import ProteinCard from './nutrition/ProteinCard';
import RangeToggle from './nutrition/RangeToggle';
import RingHero from './nutrition/RingHero';
import TopFoodsCard from './nutrition/TopFoodsCard';
import WeekBand from './nutrition/WeekBand';
import WeightTrend from './nutrition/WeightTrend';
import type { Range } from './nutrition/overviewUtils';
import { SAND, TEXT } from './track/trackUtils';

const FIRST_CARDS = [400, 130, 44, 300];

export default function NutritionPage() {
  const goBack = useGoBack('/nutrition/track');
  const { data: loaded, error, retry } = usePageData(foodStatsPage);
  const [range, setRange] = useState<Range>(7);
  const rangeKey = range === 7 ? '7' : '30';

  return (
    <div className="fuel space-y-5">
      <header className="flex items-center gap-3">
        <button type="button" onClick={goBack} aria-label="Zurück zum Tracken" className="tap flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={{ color: SAND, background: 'rgba(239,192,98,0.08)' }}><ArrowLeft size={19} /></button>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] uppercase tracking-[0.16em]" style={{ color: SAND }}>Ernährung</p>
          <h1 className="truncate text-[23px] font-semibold leading-tight tracking-tight" style={{ color: TEXT }}>Statistik</h1>
        </div>
      </header>

      <PageLoad id="food-stats" data={loaded} error={error} onRetry={retry} cards={FIRST_CARDS} className="space-y-5">
        {(data) => <>
          <RingHero today={data.today} />
          <WeekBand week={data.week} streak={data.streak_days} today={data.today.date} />

          <div className="forge-anim forge-d3"><RangeToggle value={range} onChange={setRange} /></div>

          <div className="forge-anim forge-d3"><CalorieColumns key={range} days={data.days.slice(-range)} range={range} /></div>
          <div className="forge-anim forge-d4"><WeightTrend weeks={data.weeks} /></div>
          <div className="forge-anim forge-d5"><ProteinCard key={range} days={data.days.slice(-range)} range={range} weightKg={data.weight_kg} /></div>
          <div className="forge-anim forge-d6"><MealsCard key={range} meals={data.meals[rangeKey]} range={range} /></div>
          {data.top_foods[rangeKey].length > 0 && <div className="forge-anim forge-d6"><TopFoodsCard foods={data.top_foods[rangeKey]} range={range} /></div>}
        </>}
      </PageLoad>
    </div>
  );
}
