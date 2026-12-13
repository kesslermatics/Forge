import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getRagnarokSummary } from '../../api/api';
import type { RagnarokSummary } from '../../api/api';
import { NIGHT, fmt, picture } from '../ragnarok/theme';

const BLOOD = '#e0573a';

/** Ragnarök on Home: the creature of the week, and a line only when something waits in the city. */
export default function RagnarokCard() {
  const navigate = useNavigate();
  const [summary, setSummary] = useState<RagnarokSummary | null>(null);
  useEffect(() => { getRagnarokSummary().then(setSummary).catch(() => undefined); }, []);
  const beast = summary?.access ? summary.beast : null;
  if (!summary?.access || !beast || summary.pause) return null;          // a pause leaves Home alone

  const left = Math.max(0, beast.hp - beast.damage);
  const fallen = beast.outcome === 'gewonnen';
  const name = beast.name ?? 'Ein Schatten';
  type Note = { text: string; color: string };
  const notes = ([
    summary.ruined?.length ? { text: `${summary.ruined.join(', ')} ${summary.ruined.length === 1 ? 'liegt' : 'liegen'} in Trümmern`, color: NIGHT.danger } : null,
    summary.trial_waiting ? { text: 'Eine Prüfung wartet am Runenstein', color: NIGHT.rune } : null,
    (summary.gold_ready ?? 0) >= 20 ? { text: `${fmt(summary.gold_ready ?? 0)} Gold liegt bereit`, color: NIGHT.gold } : null,
    summary.new_reviews ? { text: summary.new_reviews === 1 ? 'Eine neue Bewertung' : `${summary.new_reviews} neue Bewertungen`, color: NIGHT.moon } : null,
  ] as (Note | null)[]).filter((note): note is Note => note !== null);

  return <button type="button" onClick={() => navigate('/ragnarok')} aria-label={`Ragnarök: ${name}, ${fallen ? 'besiegt' : `noch ${fmt(left)} Leben`}`}
    className="tap forge-anim relative block w-full overflow-hidden rounded-[24px] px-5 py-4 text-left"
    style={{ background: `radial-gradient(120% 90% at 85% 0%, rgba(224,87,58,0.16), transparent 60%), linear-gradient(180deg, ${NIGHT.raised}, ${NIGHT.base})`,
      border: `1px solid ${NIGHT.line}`, color: NIGHT.text }}>
    {beast.image && <img src={picture(beast.image)} alt="" aria-hidden="true" className="pointer-events-none absolute -right-3 bottom-0 h-[118%] w-auto object-contain"
      style={{ opacity: fallen ? 0.3 : 0.85, filter: fallen ? 'grayscale(1)' : undefined, maskImage: 'linear-gradient(90deg, transparent, #000 35%)', WebkitMaskImage: 'linear-gradient(90deg, transparent, #000 35%)' }} />}
    <div className="relative max-w-[66%]">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ color: fallen ? NIGHT.gold : BLOOD }}>
        Wesen der Woche · {fallen ? 'besiegt' : beast.days_left === 1 ? 'letzter Tag' : `noch ${beast.days_left} Tage`}
      </p>
      <h2 className="forge-display mt-1 text-[26px] leading-[1.05]">{name}</h2>
      {beast.epithet && <p className="text-[13px]" style={{ color: NIGHT.dim }}>{beast.epithet}</p>}
      <div className="mt-3 h-[6px] overflow-hidden rounded-full" style={{ background: 'rgba(224,87,58,0.14)' }}>
        <div className="h-full rounded-full" style={{ width: `${(left / Math.max(1, beast.hp)) * 100}%`, background: fallen ? NIGHT.goldDeep : `linear-gradient(90deg, #8f2a1c, ${BLOOD})` }} />
      </div>
      <p className="mt-1.5 text-[12.5px]" style={{ color: NIGHT.dim }}>
        {fallen ? <>Beute: {fmt(beast.loot_gold)} Gold</>
          : <><span className="forge-number" style={{ color: NIGHT.text }}>{fmt(left)}</span> Leben · greift {beast.district_acc} an</>}
      </p>
      {notes.map((note) => <p key={note.text} className="mt-1 text-[12.5px]" style={{ color: note.color }}>{note.text}</p>)}
    </div>
  </button>;
}
