import { Fragment, useCallback, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { MessageSquareText, Plus } from 'lucide-react';
import { motion } from 'motion/react';
import { BeastBehind } from './Beast';
import { GoldIcon } from './Money';
import { haptic } from '../navigation';
import Residents from './Residents';
import Rune from './Rune';
import type { HeidPose, RagnarokBeastView, RagnarokCity, RagnarokDistrict, RagnarokGym } from './types';
import { NIGHT, asset, picture, walhallImage } from './theme';
import { useCamera } from './useCamera';
import type { Camera } from './useCamera';

/**
 * The Schmiedestadt as a map you drag and pinch: the Schmiede in the middle with the Runenstein and Heid, six
 * neighbourhoods in a ring (the closed ones dark, with the title that opens them), two plots on every square,
 * gyms and their shells on the plots, and the residents walking about. All in world units; the camera scales
 * the whole world.
 */
const WORLD = { w: 2160, h: 1760 };
const CENTRE = { x: 1080, y: 930 };
const RING = { rx: 760, ry: 600 };
// The first neighbourhoods to open lie in front, near the Schmiede.
const ANGLES: Record<string, number> = { markt: 120, hafen: 60, gelehrte: 180, altstadt: 0, krieger: -60, bauern: -120 };
const PLATE = { w: 560, h: 470, square: 0.65 };      // the square's centre lies 65 % down the picture (houses at the back)
const HALF = { w: 280, h: 162 };                       // half the square's diamond
const PLOTS = [{ x: -118, y: 42 }, { x: 118, y: 42 }] as const;
const PLOT_W = 200;
const GYM_W = 290;
const RUNESTONE = { x: CENTRE.x + 230, y: CENTRE.y + 170 };
const HEID_SPOT = { x: CENTRE.x + 322, y: CENTRE.y + 170 };

const districtPoint = (key: string) => {
  const angle = (ANGLES[key] ?? 0) * Math.PI / 180;
  return { x: CENTRE.x + RING.rx * Math.cos(angle), y: CENTRE.y + RING.ry * Math.sin(angle) };
};

const place = (x: number, y: number, w: number, extra?: CSSProperties): CSSProperties => ({
  position: 'absolute', left: x - w / 2, top: y, width: w, zIndex: Math.round(y), ...extra,
});

export type PlotTap = { district: RagnarokDistrict; plot: number; gym: RagnarokGym | null };

export default function City({ stageImage, stageName, city, trialOpen, runeAlert, heidPose, onPlot, onRunestone, onHeid, onSchmiede, onCollect, beast, flinch = 0, onWalhall }: {
  stageImage: string;
  stageName: string;
  city: RagnarokCity;
  trialOpen: boolean;
  runeAlert: boolean;
  heidPose: HeidPose;
  onPlot: (tap: PlotTap) => void;
  onRunestone: () => void;
  onHeid: () => void;
  onSchmiede: () => void;
  onCollect?: (gym: RagnarokGym) => Promise<number>;
  beast?: RagnarokBeastView | null;
  flinch?: number;
  onWalhall?: () => void;
}) {
  const backdrop = useRef<HTMLDivElement>(null);
  const moveBackdrop = useCallback((cam: Camera) => {
    if (!backdrop.current) return;
    // The mountains move a little with the map, far away.
    backdrop.current.style.transform = `translate3d(${(cam.x - 200) * 0.06}px, ${Math.min(40, cam.y * 0.05)}px, 0) scale(${1.05 + cam.s * 0.08})`;
  }, []);
  const initialScale = typeof window !== 'undefined' && window.innerWidth >= 900 ? 0.56 : 0.42;
  const { viewport, world } = useCamera({
    worldWidth: WORLD.w, worldHeight: WORLD.h, focus: { x: CENTRE.x, y: CENTRE.y + 250 }, initialScale, onChange: moveBackdrop,
  });
  const freePlace = city.places.used < city.places.total;

  return <div ref={viewport} className="absolute inset-0 select-none overflow-hidden"
    style={{ touchAction: 'none', cursor: 'grab', background: NIGHT.deep, WebkitUserSelect: 'none', WebkitTouchCallout: 'none' }}>
    {/* sky, stars and mountains */}
    <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ background: `radial-gradient(120% 70% at 50% 0%, #13213d 0%, ${NIGHT.base} 55%, ${NIGHT.deep} 100%)` }} />
    <div aria-hidden="true" className="rg-stars pointer-events-none absolute inset-x-0 top-0 h-[55%]" />
    <div ref={backdrop} aria-hidden="true" className="pointer-events-none absolute inset-x-[-10%] top-0 h-[62%] origin-top"
      style={{ backgroundImage: `url(${asset('kulisse')})`, backgroundSize: 'cover', backgroundPosition: 'center 30%', maskImage: 'linear-gradient(180deg, #000 55%, transparent 100%)', WebkitMaskImage: 'linear-gradient(180deg, #000 55%, transparent 100%)', opacity: 0.9 }} />

    <div ref={world} className="absolute left-0 top-0 origin-top-left" style={{ width: WORLD.w, height: WORLD.h, willChange: 'transform' }}>
      {/* the plateau the town stands on */}
      <svg aria-hidden="true" className="pointer-events-none absolute inset-0" width={WORLD.w} height={WORLD.h}>
        <defs>
          <radialGradient id="rg-ground" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#1b2a3f" stopOpacity="0.95" />
            <stop offset="62%" stopColor="#111d30" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#0a1120" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="rg-hearth" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#ff9a3c" stopOpacity="0.26" />
            <stop offset="100%" stopColor="#ff9a3c" stopOpacity="0" />
          </radialGradient>
        </defs>
        <ellipse cx={CENTRE.x} cy={CENTRE.y + 60} rx={RING.rx + 420} ry={RING.ry + 300} fill="url(#rg-ground)" />
        <ellipse cx={CENTRE.x} cy={CENTRE.y + 40} rx={340} ry={210} fill="url(#rg-hearth)" />
        {city.districts.map((district) => {
          const point = districtPoint(district.key);
          return <line key={district.key} x1={CENTRE.x} y1={CENTRE.y + 50} x2={point.x} y2={point.y} stroke="#c9a46a" strokeOpacity={district.open ? 0.18 : 0.07}
            strokeWidth="10" strokeDasharray="2 22" strokeLinecap="round" />;
        })}
      </svg>

      {city.districts.map((district) => <District key={district.key} district={district} freePlace={freePlace} onPlot={onPlot} onCollect={onCollect}
        attacker={beast && beast.outcome === 'offen' && beast.district === district.key ? (beast.name ?? 'Ein Schatten') : null}
        beast={beast && beast.district === district.key ? beast : null} flinch={flinch} />)}

      {city.year && <button type="button" aria-label={`Walhall, Abschnitt ${city.year.walhall} von ${city.year.walhall_stages}`}
        onClick={() => { haptic('tap'); onWalhall?.(); }} className="rg-building"
        style={{ ...place(CENTRE.x, 150, city.year.walhall ? 520 : 300, { height: city.year.walhall ? 470 : 240 }), zIndex: 1 }}>
        <img src={walhallImage(city.year.walhall)} alt="" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full object-contain object-bottom"
          style={{ filter: city.year.walhall ? 'drop-shadow(0 0 40px rgba(243,196,107,0.35))' : 'brightness(0.75)', opacity: city.year.walhall ? 1 : 0.85 }} />
        <span className="forge-display pointer-events-none absolute inset-x-0 -bottom-9 text-center uppercase"
          style={{ fontSize: 30, letterSpacing: '0.14em', color: NIGHT.gold, textShadow: '0 2px 10px rgba(0,0,0,0.9)' }}>Walhall</span>
      </button>}

      <button type="button" aria-label={`Schmiede, ${stageName}`} onClick={() => { haptic('tap'); onSchmiede(); }}
        className="rg-building" style={place(CENTRE.x, CENTRE.y - 290, 540, { height: 480 })}>
        <img src={asset(stageImage)} alt="" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full object-contain object-bottom"
          style={{ filter: 'drop-shadow(0 30px 40px rgba(0,0,0,0.55))' }} />
      </button>

      <button type="button" aria-label={trialOpen ? 'Runenstein: deine Prüfung' : 'Runenstein'} onClick={() => { haptic('tap'); onRunestone(); }}
        className="rg-building" style={place(RUNESTONE.x, RUNESTONE.y - 150, 120, { height: 160 })}>
        <img src={asset('runenstein')} alt="" draggable={false} className={`pointer-events-none absolute inset-0 h-full w-full object-contain object-bottom ${trialOpen ? 'rg-rune-glow' : ''}`} />
        {runeAlert && <span aria-hidden="true" className="rg-bob absolute left-1/2 top-[-58px] -translate-x-1/2">
          <Rune index={4} size={46} color={NIGHT.rune} glow={NIGHT.ember} />
        </span>}
      </button>

      <button type="button" aria-label="Heid, die Völva" onClick={() => { haptic('tap'); onHeid(); }}
        className="rg-building" style={place(HEID_SPOT.x, HEID_SPOT.y - 150, 78, { height: 150 })}>
        <img src={asset(`heid-${heidPose}`)} alt="" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full object-contain object-bottom"
          style={{ filter: 'drop-shadow(0 10px 12px rgba(0,0,0,0.6))' }} />
      </button>
    </div>
  </div>;
}

function District({ district, freePlace, onPlot, onCollect, attacker, beast, flinch = 0 }: {
  district: RagnarokDistrict; freePlace: boolean; onPlot: (tap: PlotTap) => void; onCollect?: (gym: RagnarokGym) => Promise<number>;
  attacker?: string | null; beast?: RagnarokBeastView | null; flinch?: number;
}) {
  const point = districtPoint(district.key);
  const top = point.y - PLATE.h * PLATE.square;
  return <>
    {beast && <BeastBehind beast={beast} flinch={flinch}
      style={{ position: 'absolute', left: point.x - 420, top: top - 640, width: 840, height: 900, zIndex: Math.round(top) - 1 }} />}
    <img src={asset(`viertel-${district.key}`)} alt="" draggable={false} aria-hidden="true" className="pointer-events-none"
      style={{ position: 'absolute', left: point.x - PLATE.w / 2, top, width: PLATE.w, height: PLATE.h, zIndex: Math.round(top),
        filter: !district.open ? 'grayscale(0.7) brightness(0.38)' : attacker ? 'drop-shadow(0 0 34px rgba(224,87,58,0.55))' : undefined, opacity: district.open ? 1 : 0.8 }} />
    {district.open && district.plots.map(({ plot, gym }) => {
      const at = { x: point.x + PLOTS[plot].x, y: point.y + PLOTS[plot].y };
      return <Fragment key={plot}>
        <Plot at={at} gym={gym} inviting={!gym && freePlace} label={district.name} onTap={() => { haptic('tap'); onPlot({ district, plot, gym }); }} />
        {gym && gym.hearts.length > 0 && <Devices at={at} gym={gym} onTap={() => { haptic('tap'); onPlot({ district, plot, gym }); }} />}
        {gym?.opened && !gym.ruined && <GymSignals at={at} gym={gym} onCollect={onCollect} onReviews={() => { haptic('tap'); onPlot({ district, plot, gym }); }} />}
      </Fragment>;
    })}
    {district.open && <Residents district={district.key} mix={district.residents} centre={point} half={HALF} count={7}
      doors={district.plots.filter(({ gym }) => gym?.opened && (gym.economy?.guests_per_day ?? 0) > 0).map(({ plot }) => ({ x: PLOTS[plot].x, y: PLOTS[plot].y + 30 }))} />}
    <div className="pointer-events-none text-center" style={{ position: 'absolute', left: point.x - 240, top: top + PLATE.h + 26, width: 480, zIndex: 3000 }}>
      <p className="forge-display uppercase" style={{ fontSize: 38, letterSpacing: '0.14em', color: district.open ? NIGHT.text : NIGHT.faint, textShadow: '0 2px 10px rgba(0,0,0,0.9)' }}>
        {district.name}
      </p>
      {!district.open && district.opens_with && <p style={{ fontSize: 20, color: NIGHT.faint, textShadow: '0 2px 8px rgba(0,0,0,0.9)' }}>öffnet mit {district.opens_with}</p>}
      {attacker && <p style={{ fontSize: 21, color: '#f08a6e', textShadow: '0 2px 8px rgba(0,0,0,0.9)' }}>{attacker} {beast?.paused ? 'wartet hier' : 'greift hier an'}</p>}
    </div>
  </>;
}

function Plot({ at, gym, inviting, label, onTap }: {
  at: { x: number; y: number };
  gym: RagnarokGym | null;
  inviting: boolean;
  label: string;
  onTap: () => void;
}) {
  const ruined = Boolean(gym?.ruined);
  const ready = Boolean(gym?.opened && gym.image && !ruined);
  const width = ready ? GYM_W : PLOT_W;
  const height = ready ? GYM_W : PLOT_W * 0.8;
  const name = !gym ? `Bauplatz ${label}` : ruined ? `Trümmer von ${gym.name}` : ready ? gym.name : `Rohbau ${label}`;
  const src = ready && gym?.image ? picture(gym.image) : asset(gym ? 'rohbau' : 'bauplatz');
  return <button type="button" aria-label={inviting ? `${name}: Gym gründen` : name} onClick={onTap}
    className="rg-building" style={place(at.x, at.y - height * 0.62, width, { height })}>
    {ready && <span aria-hidden="true" className="pointer-events-none absolute left-[2%] right-[2%] top-[55%] h-[50%] rounded-[50%]"
      style={{ background: 'radial-gradient(closest-side, rgba(255,170,80,0.38), transparent)' }} />}
    <img src={src} alt="" draggable={false}
      className={`pointer-events-none absolute inset-0 h-full w-full object-contain object-bottom ${gym?.opened && !ready && !ruined ? 'rg-building-up' : ''}`}
      style={{ filter: ruined ? 'grayscale(0.9) brightness(0.45) sepia(0.3)' : ready ? 'drop-shadow(0 18px 22px rgba(0,0,0,0.55))' : 'drop-shadow(0 8px 10px rgba(0,0,0,0.5))', opacity: !gym && !inviting ? 0.7 : 1 }} />
    {inviting && <span aria-hidden="true" className="rg-bob absolute left-1/2 top-[18%] flex h-14 w-14 -translate-x-1/2 items-center justify-center rounded-full"
      style={{ background: 'rgba(15,24,44,0.85)', border: `2px solid ${NIGHT.rune}`, color: NIGHT.rune, boxShadow: '0 0 18px rgba(255,154,60,0.55)' }}>
      <Plus size={30} strokeWidth={2.6} />
    </span>}
    {gym && <span className="pointer-events-none absolute left-1/2 top-full mt-1 -translate-x-1/2 whitespace-nowrap text-center"
      style={{ fontSize: 18, fontWeight: 600, color: ready ? NIGHT.gold : NIGHT.text, textShadow: '0 2px 8px rgba(0,0,0,0.95)' }}>
      {ready ? gym.name : `Rohbau · ${gym.hearts.length}/${gym.capacity}`}
    </span>}
  </button>;
}

// Where the Herzstücke stand in the yard in front of the house (relative to the plot's centre).
const DEVICE_SPOTS = [{ x: -104, y: 58 }, { x: 0, y: 96 }, { x: 104, y: 58 }, { x: -60, y: 120 }, { x: 60, y: 120 }];
const DEVICE_H = 70;

/** The Herzstücke of a gym, small in front of its house, each with its level in gold above it. */
function Devices({ at, gym, onTap }: { at: { x: number; y: number }; gym: RagnarokGym; onTap: () => void }) {
  return <>
    {gym.hearts.slice(0, DEVICE_SPOTS.length).map((heart, index) => {
      const spot = DEVICE_SPOTS[index];
      const x = at.x + spot.x;
      const y = at.y + spot.y;
      const dusty = heart.care.state === 'staubig';
      return <button key={heart.id} type="button" aria-label={`${heart.name}, Stufe ${heart.level}`} onClick={onTap}
        className="rg-building" style={{ position: 'absolute', left: x - DEVICE_H / 2, top: y - DEVICE_H, width: DEVICE_H, height: DEVICE_H, zIndex: Math.round(y) + 400 }}>
        <span aria-hidden="true" className="pointer-events-none absolute bottom-[-4px] left-[10%] h-[14px] w-[80%] rounded-[50%]" style={{ background: 'rgba(0,0,0,0.45)', filter: 'blur(2px)' }} />
        <img src={heart.image ? picture(heart.image) : asset('grundstein')} alt="" draggable={false}
          className={`pointer-events-none absolute inset-0 h-full w-full object-contain object-bottom ${heart.image ? '' : 'rg-building-up'}`}
          style={{ filter: dusty ? 'grayscale(0.85) brightness(0.65)' : 'drop-shadow(0 4px 6px rgba(0,0,0,0.5))' }} />
        <span className="forge-number pointer-events-none absolute left-1/2 top-[-22px] -translate-x-1/2"
          style={{ fontSize: 24, color: heart.level ? NIGHT.gold : NIGHT.dim, textShadow: '0 0 8px rgba(0,0,0,0.95), 0 2px 4px rgba(0,0,0,0.9)' }}>
          {heart.level}
        </span>
      </button>;
    })}
  </>;
}

/**
 * Above an open gym: the gold that piled up (tap to collect, a gold number rises) and new reviews. The bubble shows
 * from a little gold on and glows when the store is full.
 */
function GymSignals({ at, gym, onCollect, onReviews }: {
  at: { x: number; y: number }; gym: RagnarokGym; onCollect?: (gym: RagnarokGym) => Promise<number>; onReviews: () => void;
}) {
  const [pop, setPop] = useState<{ id: number; amount: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const economy = gym.economy;
  const stored = economy?.stored ?? 0;
  const full = Boolean(economy && economy.capacity > 0 && stored >= economy.capacity);
  const show = Boolean(onCollect && economy && stored >= Math.max(3, economy.capacity * 0.08));
  const top = at.y - GYM_W * 0.62 - 70;
  const collect = async () => {
    if (!onCollect || busy) return;
    setBusy(true);
    haptic('add');
    try {
      const amount = await onCollect(gym);
      setPop({ id: Date.now(), amount });
      window.setTimeout(() => setPop(null), 1300);
    } finally { setBusy(false); }
  };
  return <>
    {show && <button type="button" aria-label={`${stored} Gold einsammeln`} onClick={() => { void collect(); }}
      className={`rg-building ${full ? 'rg-coin-full' : 'rg-bob'}`}
      style={{ position: 'absolute', left: at.x - 40, top, width: 80, height: 96, zIndex: 4000 }}>
      <span className="absolute left-1/2 top-0 flex h-16 w-16 -translate-x-1/2 items-center justify-center rounded-full"
        style={{ background: 'radial-gradient(circle at 50% 35%, #2a2210, #120d05)', border: `3px solid ${full ? NIGHT.gold : 'rgba(243,196,107,0.6)'}`,
          boxShadow: full ? '0 0 26px rgba(243,196,107,0.85)' : '0 6px 14px rgba(0,0,0,0.6)' }}>
        <GoldIcon size={40} />
      </span>
      <span className="forge-number absolute bottom-0 left-1/2 -translate-x-1/2" style={{ fontSize: 24, color: NIGHT.gold, textShadow: '0 2px 6px rgba(0,0,0,0.95)' }}>
        {stored}
      </span>
    </button>}
    {pop && <motion.span key={pop.id} aria-hidden="true" className="forge-number pointer-events-none absolute"
      initial={{ opacity: 0, y: 0 }} animate={{ opacity: [0, 1, 1, 0], y: -110 }} transition={{ duration: 1.2, ease: 'easeOut' }}
      style={{ left: at.x - 60, top: top - 10, width: 120, textAlign: 'center', zIndex: 4001, fontSize: 34, color: NIGHT.gold,
        textShadow: '0 0 14px rgba(243,196,107,0.8), 0 2px 6px rgba(0,0,0,0.9)' }}>+{pop.amount}</motion.span>}
    {(gym.reviews_new ?? 0) > 0 && <button type="button" aria-label={`${gym.reviews_new} neue Bewertungen`} onClick={onReviews}
      className="rg-building" style={{ position: 'absolute', left: at.x + 58, top: top + 18, width: 56, height: 50, zIndex: 4000 }}>
      <span className="absolute inset-0 flex items-center justify-center rounded-[16px]"
        style={{ background: 'rgba(232,238,249,0.94)', color: '#0a1120', boxShadow: '0 6px 14px rgba(0,0,0,0.55)' }}>
        <MessageSquareText size={24} /><span className="forge-number ml-1 text-[20px]">{gym.reviews_new}</span>
      </span>
    </button>}
  </>;
}
