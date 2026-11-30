import { motion } from 'motion/react';
import type { WeeklyRecap } from './types';
import { WEEKDAYS, fmt } from './format';

const weekday = (iso: string) => WEEKDAYS[(new Date(`${iso}T12:00:00`).getDay() + 6) % 7];

function Row({ left, right, strong = false }: { left: React.ReactNode; right: React.ReactNode; strong?: boolean }) {
  return <div className={`flex items-baseline justify-between gap-3 ${strong ? 'font-bold' : ''}`}>
    <span className="shrink-0">{left}</span>
    <span className="min-w-0 text-right tabular-nums">{right}</span>
  </div>;
}

const Rule = ({ double = false }: { double?: boolean }) => <div aria-hidden="true" className="my-2.5 border-t-2" style={{ borderStyle: double ? 'double' : 'dashed', borderTopWidth: double ? 4 : 2, borderColor: 'rgba(42,29,20,0.45)' }} />;

/** The week's food as a till receipt that prints out of a slot: most tracked foods, then the odd facts. */
export function FoodSlide({ recap }: { recap: WeeklyRecap }) {
  const food = recap.food;
  if (!food) return null;
  return <div className="recap-slide items-center">
    <h2 className="self-start text-[30px] font-semibold leading-tight tracking-tight">Deine Woche auf dem Teller</h2>
    <div aria-hidden="true" className="relative z-10 mt-6 h-3.5 w-[92%] rounded-full" style={{ background: '#120c08', boxShadow: 'inset 0 2px 3px rgba(0,0,0,0.8)' }} />
    <div className="-mt-2 w-[86%] overflow-hidden pb-4">
      <motion.article
        className="recap-receipt relative px-5 pb-5 pt-6 text-[13px] leading-[1.6]"
        initial={{ y: '-101%' }}
        animate={{ y: '0%' }}
        transition={{ delay: 0.5, duration: 2.6, ease: [0.3, 0.05, 0.4, 1] }}
      >
        <p className="text-center text-[17px] font-bold tracking-[0.3em]">FORGE</p>
        <p className="text-center">Wochenbon Woche {recap.week.number}</p>
        <Rule />
        {food.top_foods.map((item) => <div key={item.name} className="flex items-baseline gap-3">
          <span className="w-8 shrink-0">{item.times}×</span>
          <span className="min-w-0 flex-1 truncate">{item.name}</span>
          <span className="shrink-0 tabular-nums">{fmt(item.kcal)}</span>
        </div>)}
        <Rule />
        {food.biggest_meal && <Row left="Größte Mahlzeit" right={`${weekday(food.biggest_meal.date)} ${food.biggest_meal.meal} ${fmt(food.biggest_meal.kcal)}`} />}
        {food.protein_source && <Row left="Proteinbombe" right={`${food.protein_source.name} ${fmt(food.protein_source.protein_g)} g`} />}
        {food.latest_entry && <Row left="Spätester Snack" right={`${weekday(food.latest_entry.date)} ${food.latest_entry.time} ${food.latest_entry.name}`} />}
        <Row left="Neu probiert" right={food.new_foods === 1 ? '1 Lebensmittel' : `${food.new_foods} Lebensmittel`} />
        <Row left="Tracking-Serie" right={`${food.streak_days} Tage am Stück`} />
        <Rule double />
        <motion.div
          initial={{ scale: 1.5, opacity: 0, rotate: -4 }}
          animate={{ scale: 1, opacity: 1, rotate: 0 }}
          transition={{ delay: 3.2, type: 'spring', stiffness: 380, damping: 18 }}
          className="text-[17px]"
        ><Row strong left="Summe" right={`${fmt(food.week_kcal)} kcal`} /></motion.div>
        <Rule />
        <p className="text-center">Bis nächste Woche.</p>
      </motion.article>
    </div>
  </div>;
}
