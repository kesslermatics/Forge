import { GoldIcon } from './Money';
import NightSheet from './NightSheet';
import type { RagnarokCity, RagnarokYear } from './types';
import { NIGHT, fmt, shortDate, walhallImage } from './theme';

const pct = (value: number) => `${Math.round(value * 100)} %`;
const times = (value: number) => `×${value.toFixed(2).replace('.', ',')}`;

/**
 * The goal of the year: Walhall in eight stages, the Wehrkraft the whole city brings, and what it means for Ragnarök
 * in November. Gold goes into the gyms first (they bring more gold), then into Walhall.
 */
export function WalhallSheet({ year, city, busy, error, onBuild, onClose }: {
  year: RagnarokYear;
  city: RagnarokCity;
  busy: boolean;
  error: string | null;
  onBuild: () => void;
  onClose: () => void;
}) {
  const gold = city.wallet?.gold ?? 0;
  const standing = city.gyms.filter((gym) => gym.opened && !gym.ruined);
  const fromExtensions = 0.04 * standing.reduce((sum, gym) => sum + (gym.extension ?? 1) - 1, 0);
  const fromGyms = 0.05 * Math.max(0, standing.length - 1);
  const fromWalhall = 0.06 * year.walhall;
  const done = year.walhall >= year.walhall_stages;
  const next = year.walhall_next;
  const fighting = year.season === 'ragnarok' || year.season === 'julfrieden' || year.season === 'vorbei';

  return <NightSheet label="Walhall" onClose={onClose} title={<>
    <p className="text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ color: NIGHT.gold }}>
      Das Ziel des Jahres · {done ? 'vollendet' : `Abschnitt ${year.walhall} von ${year.walhall_stages}`}
    </p>
    <h2 className="forge-display mt-1 text-[32px] leading-[1.05]">Walhall</h2>
  </>}>
    <div className="relative mx-auto mt-2 flex h-56 w-full items-end justify-center">
      <img src={walhallImage(year.walhall)} alt="" className="max-h-full w-auto object-contain"
        style={{ filter: year.walhall ? 'drop-shadow(0 0 28px rgba(243,196,107,0.35))' : 'grayscale(0.4) brightness(0.8)' }} />
    </div>
    <div className="mt-3 grid gap-1" style={{ gridTemplateColumns: `repeat(${year.walhall_stages}, minmax(0, 1fr))` }} aria-hidden="true">
      {Array.from({ length: year.walhall_stages }, (_, index) => <span key={index} className="h-[5px] rounded-full"
        style={{ background: index < year.walhall ? `linear-gradient(90deg, ${NIGHT.goldDeep}, ${NIGHT.gold})` : 'rgba(156,195,255,0.12)' }} />)}
    </div>
    <p className="mt-4 text-[14.5px] leading-relaxed" style={{ color: NIGHT.text }}>
      {done ? 'Die Halle der Götter steht. Wenn Ragnarök kommt, kämpft sie mit dir.'
        : 'Steck dein Gold zuerst in die Gyms, sie bringen mehr Gold. Wenn dein Imperium steht, gehört das Gold hierher. Jeder Abschnitt macht deine Stadt stärker gegen die Wesen.'}
    </p>

    {!done && next !== null && <div className="mt-4">
      <div className="flex items-baseline justify-between gap-3 text-[14px]">
        <span style={{ color: NIGHT.dim }}>Abschnitt {year.walhall + 1}</span>
        <span className="flex items-center gap-1.5"><GoldIcon size={16} />
          <span className="forge-number" style={{ color: gold >= next ? NIGHT.gold : NIGHT.text }}>{fmt(Math.min(gold, next))} / {fmt(next)}</span>
        </span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full" style={{ background: 'rgba(156,195,255,0.1)' }}>
        <div className="h-full rounded-full" style={{ width: `${Math.min(1, gold / next) * 100}%`, background: `linear-gradient(90deg, ${NIGHT.goldDeep}, ${NIGHT.gold})` }} />
      </div>
      {error && <p className="mt-2 text-[13px]" style={{ color: NIGHT.danger }}>{error}</p>}
      <div className="mt-3 flex justify-end">
        <button type="button" onClick={onBuild} disabled={busy || gold < next} className="tap rounded-full px-5 py-2.5 text-[14px] font-semibold disabled:opacity-40"
          style={{ color: '#1d0f03', background: `linear-gradient(180deg, ${NIGHT.gold}, ${NIGHT.goldDeep})` }}>Abschnitt bauen</button>
      </div>
    </div>}

    <section className="mt-6">
      <h3 className="text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ color: NIGHT.moon }}>Wehrkraft {times(year.wehrkraft)}</h3>
      <p className="mt-2 text-[13.5px] leading-relaxed" style={{ color: NIGHT.dim }}>
        So stark trifft jeder deiner Treffer. Ausbau +{pct(fromExtensions)}, weitere Gyms +{pct(fromGyms)}, Walhall +{pct(fromWalhall)}.
        Gyms in Trümmern kämpfen nicht mit.
      </p>
    </section>

    <section className="mt-6">
      <h3 className="text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ color: NIGHT.moon }}>
        Ragnarök · {fighting ? 'die drei Wellen' : `ab ${shortDate(year.ragnarok_start)}`}
      </h3>
      <ul className="mt-2 divide-y" style={{ borderColor: NIGHT.line }}>
        {year.waves.map((wave, index) => <li key={wave.name} className="flex items-baseline justify-between gap-3 py-2.5 text-[14px]" style={{ borderColor: NIGHT.line }}>
          <span className="min-w-0"><span style={{ color: NIGHT.text }}>Welle {index + 1} · {wave.name}</span>
            <span className="block text-[12px]" style={{ color: NIGHT.faint }}>{shortDate(wave.start)} bis {shortDate(wave.end)} · braucht {times(wave.factor)} einer normalen Woche</span></span>
          <span className="shrink-0 text-[13px]" style={{ color: wave.outcome === 'gewonnen' || (!wave.outcome && wave.beats) ? NIGHT.gold : wave.outcome === 'verloren' ? NIGHT.danger : NIGHT.dim }}>
            {wave.outcome === 'gewonnen' ? 'besiegt' : wave.outcome === 'verloren' ? 'verloren' : wave.outcome === 'verschont' ? 'pausiert' : wave.outcome === 'offen' ? 'läuft' : wave.beats ? 'machbar' : 'zu stark'}
          </span>
        </li>)}
      </ul>
      {!fighting && <p className="mt-2 text-[12.5px] leading-relaxed" style={{ color: NIGHT.faint }}>
        „Machbar“ heißt: Mit deiner Wehrkraft fällt die Welle schon mit einer ganz normalen Woche. Alles darüber musst du im November selbst liefern.
      </p>}
    </section>
  </NightSheet>;
}
