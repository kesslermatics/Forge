import { useCallback, useRef } from 'react';
import type { CSSProperties } from 'react';
import { haptic } from '../navigation';
import type { HeidPose, RagnarokDistrict, RagnarokStone } from './types';
import { NIGHT, asset } from './theme';
import Rune from './Rune';
import { useCamera } from './useCamera';
import type { Camera } from './useCamera';

/**
 * The Schmiedestadt as a map you drag and pinch: the Schmiede in the middle, the Runenstein and Heid beside
 * it, six districts in a ring, mountains and stars behind. Everything is placed in world units; the camera
 * scales the whole world, so the pictures stay sharp up to the largest zoom.
 */
const WORLD = { w: 1980, h: 1620 };
const CENTRE = { x: 990, y: 790 };
const RING = { rx: 740, ry: 540 };
const ANGLES: Record<string, number> = { brust: -150, ruecken: -90, schultern: -30, arme: 30, beine: 90, rumpf: 150 };
const PLATE = { w: 500, h: 384 };
const MAX_STONES = 16;

/**
 * Where the stones stand on a plate: an even isometric grid, 2×2 up to 4×4 depending on how many there are,
 * spread wide while there is room and closer (and a little smaller) when the district fills up.
 */
function stoneGrid(count: number): { slots: [number, number][]; size: number } {
  const side = Math.min(4, Math.max(1, Math.ceil(Math.sqrt(count))));
  const ax = side === 1 ? 0 : Math.min(92, 196 / (side - 1));
  const ay = ax * 0.58;
  const slots: [number, number][] = [];
  for (let i = 0; i < side; i += 1) {
    for (let j = 0; j < side; j += 1) {
      const ci = i - (side - 1) / 2;
      const cj = j - (side - 1) / 2;
      slots.push([(ci - cj) * ax, (ci + cj) * ay - 8]);
    }
  }
  // Fill from the middle outwards, so a few stones stand together in the centre.
  slots.sort((a, b) => Math.hypot(a[0], a[1] * 1.7) - Math.hypot(b[0], b[1] * 1.7));
  return { slots: slots.slice(0, count), size: side >= 4 ? 104 : 122 };
}
const RUNESTONE = { x: CENTRE.x + 250, y: CENTRE.y + 150 };
const HEID_SPOT = { x: CENTRE.x + 352, y: CENTRE.y + 150 };

const districtPoint = (key: string) => {
  const angle = (ANGLES[key] ?? 0) * Math.PI / 180;
  return { x: CENTRE.x + RING.rx * Math.cos(angle), y: CENTRE.y + RING.ry * Math.sin(angle) };
};

const place = (x: number, y: number, w: number, extra?: CSSProperties): CSSProperties => ({
  position: 'absolute', left: x - w / 2, top: y, width: w, zIndex: Math.round(y), ...extra,
});

export default function City({ stageImage, stageName, districts, selectedStone, trialOpen, runeAlert, heidPose, onStone, onRunestone, onHeid, onSchmiede }: {
  stageImage: string;
  stageName: string;
  districts: RagnarokDistrict[];
  selectedStone: string | null;
  trialOpen: boolean;
  runeAlert: boolean;
  heidPose: HeidPose;
  onStone: (stone: RagnarokStone, district: RagnarokDistrict) => void;
  onRunestone: () => void;
  onHeid: () => void;
  onSchmiede: () => void;
}) {
  const backdrop = useRef<HTMLDivElement>(null);
  const moveBackdrop = useCallback((cam: Camera) => {
    if (!backdrop.current) return;
    // The mountains move a little with the map, far away.
    backdrop.current.style.transform = `translate3d(${(cam.x - 200) * 0.06}px, ${Math.min(40, cam.y * 0.05)}px, 0) scale(${1.05 + cam.s * 0.08})`;
  }, []);
  const initialScale = typeof window !== 'undefined' && window.innerWidth >= 900 ? 0.62 : 0.5;
  const { viewport, world } = useCamera({
    worldWidth: WORLD.w, worldHeight: WORLD.h, focus: { x: CENTRE.x + 60, y: CENTRE.y + 40 }, initialScale, onChange: moveBackdrop,
  });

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
        <ellipse cx={CENTRE.x} cy={CENTRE.y + 70} rx={RING.rx + 330} ry={RING.ry + 230} fill="url(#rg-ground)" />
        <ellipse cx={CENTRE.x} cy={CENTRE.y + 40} rx={330} ry={200} fill="url(#rg-hearth)" />
        {Object.keys(ANGLES).map((key) => {
          const point = districtPoint(key);
          return <line key={key} x1={CENTRE.x} y1={CENTRE.y + 50} x2={point.x} y2={point.y} stroke="#c9a46a" strokeOpacity="0.16" strokeWidth="10"
            strokeDasharray="2 22" strokeLinecap="round" />;
        })}
      </svg>

      {districts.map((district) => <District key={district.key} district={district} selectedStone={selectedStone} onStone={onStone} />)}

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

function District({ district, selectedStone, onStone }: {
  district: RagnarokDistrict;
  selectedStone: string | null;
  onStone: (stone: RagnarokStone, district: RagnarokDistrict) => void;
}) {
  const point = districtPoint(district.key);
  const shown = district.stones.slice(0, MAX_STONES);
  const more = district.stones.length - shown.length;
  const grid = stoneGrid(shown.length);
  const stoneSize = grid.size;
  return <>
    <img src={asset('viertel')} alt="" draggable={false} aria-hidden="true" className="pointer-events-none"
      style={{ position: 'absolute', left: point.x - PLATE.w / 2, top: point.y - PLATE.h / 2, width: PLATE.w, height: PLATE.h, zIndex: Math.round(point.y - PLATE.h),
        opacity: district.stones.length ? 1 : 0.55, filter: district.stones.length ? undefined : 'saturate(0.4) brightness(0.8)' }} />
    {shown.map((stone, index) => {
      const [dx, dy] = grid.slots[index];
      const selected = selectedStone === stone.id;
      return <button key={stone.id} type="button" aria-label={`Grundstein ${stone.name}`} onClick={() => { haptic('tap'); onStone(stone, district); }}
        className="rg-building" style={place(point.x + dx, point.y + dy - stoneSize * 0.7, stoneSize, { height: stoneSize })}>
        <span aria-hidden="true" className="pointer-events-none absolute left-[8%] right-[8%] top-[45%] h-[55%] rounded-[50%]"
          style={{ background: `radial-gradient(closest-side, rgba(255,170,80,${selected ? 0.5 : 0.28}), transparent)` }} />
        <img src={asset('grundstein')} alt="" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full object-contain"
          style={{ filter: selected ? `drop-shadow(0 0 12px ${NIGHT.rune}) brightness(1.35)` : 'brightness(1.25) drop-shadow(0 8px 8px rgba(0,0,0,0.55))', transition: 'filter 0.2s' }} />
      </button>;
    })}
    <div className="pointer-events-none text-center" style={{ position: 'absolute', left: point.x - 220, top: point.y + PLATE.h / 2 - 10, width: 440, zIndex: 2000 }}>
      <p className="forge-display uppercase" style={{ fontSize: 38, letterSpacing: '0.14em', color: district.stones.length ? NIGHT.text : NIGHT.faint,
        textShadow: '0 2px 10px rgba(0,0,0,0.9)' }}>{district.name}</p>
      <p style={{ fontSize: 19, color: NIGHT.faint, marginTop: 2, textShadow: '0 2px 8px rgba(0,0,0,0.9)' }}>
        {district.stones.length ? `${district.stones.length} Grundstein${district.stones.length === 1 ? '' : 'e'}${more > 0 ? `, ${more} weitere` : ''}` : 'noch unbebaut'}
      </p>
    </div>
  </>;
}
