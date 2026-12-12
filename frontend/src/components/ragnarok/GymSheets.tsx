import { useMemo, useState } from 'react';
import { ArrowLeft, Loader2 } from 'lucide-react';
import NightSheet from './NightSheet';
import type { RagnarokCity, RagnarokDistrict, RagnarokGym, RagnarokHeart, ReadyExercise } from './types';
import { NIGHT, asset, picture, shortDate } from './theme';

const WITH_ARTICLE: Record<string, string> = {
  eisenkeller: 'ein Eisenkeller', formen: 'eine Halle der Formen', zirkel: 'ein Zirkelhaus', freiluft: 'ein Freiluft-Hof', allround: 'eine Allround-Halle',
};
const LOAD_LABEL: Record<ReadyExercise['load'], string> = { frei: 'freie Gewichte', maschine: 'Maschine', koerper: 'Körpergewicht', andere: 'Gerät' };

function Overline({ children, gold }: { children: React.ReactNode; gold?: boolean }) {
  return <p className="text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ color: gold ? NIGHT.gold : NIGHT.moon }}>{children}</p>;
}

function Action({ children, onClick, busy, quiet }: { children: React.ReactNode; onClick: () => void; busy?: boolean; quiet?: boolean }) {
  return <button type="button" onClick={onClick} disabled={busy}
    className="tap inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5 text-[14px] font-semibold disabled:opacity-60"
    style={quiet ? { color: NIGHT.text, border: `1px solid ${NIGHT.lineStrong}` } : { color: '#1d0f03', background: `linear-gradient(135deg, ${NIGHT.ember}, ${NIGHT.gold})` }}>
    {busy && <Loader2 size={15} className="animate-spin" />}{children}
  </button>;
}

/** A free plot: found a gym here, or learn when the next place comes. */
export function FoundSheet({ district, city, busy, error, onFound, onClose }: {
  district: RagnarokDistrict;
  city: RagnarokCity;
  busy: boolean;
  error: string | null;
  onFound: () => void;
  onClose: () => void;
}) {
  const free = city.places.used < city.places.total;
  return <NightSheet label="Bauplatz" onClose={onClose} title={<>
    <Overline>Bauplatz · {district.name}</Overline>
    <h2 className="forge-display mt-1 text-[30px] leading-[1.05]">{free ? 'Ein Gym gründen' : 'Noch kein Gym-Platz frei'}</h2>
  </>}>
    <img src={asset('bauplatz')} alt="" className="mx-auto mt-2 h-32 w-auto" />
    {free ? <p className="mt-3 text-[14.5px] leading-relaxed" style={{ color: NIGHT.dim }}>
      Hier entsteht ein Rohbau. Stell drei deiner Lieblingsübungen als Herzstücke hinein, dann eröffnet das Gym. Wie das Haus aussieht,
      ergibt sich aus dem Viertel und deinen Geräten.
    </p> : <p className="mt-3 text-[14.5px] leading-relaxed" style={{ color: NIGHT.dim }}>
      Du hast {city.places.total === 1 ? 'deinen Gym-Platz' : `alle ${city.places.total} Gym-Plätze`} vergeben.
      {city.places.next_title ? ` Der nächste kommt mit dem Titel ${city.places.next_title}.` : ''}
    </p>}
    {error && <p className="mt-3 text-[13px]" style={{ color: NIGHT.danger }}>{error}</p>}
    {free && <div className="mt-5 flex justify-end"><Action onClick={onFound} busy={busy}>Gym gründen</Action></div>}
  </NightSheet>;
}

function careLine(heart: RagnarokHeart): { text: string; color: string } {
  const { care } = heart;
  if (care.state === 'staubig') {
    return { text: `staubig${heart.best ? ` · ein Satz nahe an ${heart.best} bringt es zurück` : ''}`, color: NIGHT.danger };
  }
  if (care.state === 'ruhend') return { text: `ruht seit ${care.days} Tagen`, color: NIGHT.dim };
  return { text: care.days === 0 ? 'aktiv · heute trainiert' : `aktiv · zuletzt vor ${care.days} ${care.days === 1 ? 'Tag' : 'Tagen'}`, color: NIGHT.rune };
}

function HeartRow({ heart, busy, onTakeDown }: { heart: RagnarokHeart; busy: boolean; onTakeDown: () => void }) {
  const care = careLine(heart);
  const dusty = heart.care.state === 'staubig';
  return <div className="flex items-center gap-3 py-3" style={{ borderTop: `1px solid ${NIGHT.line}` }}>
    <div className="relative flex h-[72px] w-[64px] shrink-0 items-end justify-center">
      {heart.image
        ? <img src={picture(heart.image)} alt="" className="max-h-full max-w-full object-contain" style={{ filter: dusty ? 'grayscale(0.8) brightness(0.7)' : undefined }} />
        : <img src={asset('grundstein')} alt="" className="rg-building-up max-h-[52px] max-w-full object-contain" />}
    </div>
    <div className="min-w-0 flex-1">
      <p className="truncate text-[15px] font-medium" style={{ color: NIGHT.text }}>{heart.name}</p>
      <p className="text-[12.5px]" style={{ color: NIGHT.dim }}>
        {heart.level === 0 ? 'noch kein Bestwert seit Spielstart'
          : `${heart.level} ${heart.level === 1 ? 'Bestwert' : 'Bestwerte'} seit Spielstart${heart.last_record ? `, zuletzt am ${shortDate(heart.last_record)}` : ''}`}
      </p>
      <p className="text-[12.5px]" style={{ color: care.color }}>{care.text}</p>
      {!heart.image && <p className="text-[12px]" style={{ color: NIGHT.faint }}>{heart.image_status === 'failed' ? 'Das Bild gelingt beim nächsten Besuch.' : 'Das Gerät wird geschmiedet …'}</p>}
    </div>
    <div className="flex shrink-0 flex-col items-end gap-1">
      <span className="forge-number text-[26px]" style={{ color: heart.level ? NIGHT.gold : NIGHT.dim }}>{heart.level}</span>
      <span className="text-[10.5px] uppercase tracking-[0.14em]" style={{ color: NIGHT.faint }}>Stufe</span>
      <button type="button" onClick={onTakeDown} disabled={busy} className="mt-1 text-[12px] underline-offset-2 hover:underline disabled:opacity-50" style={{ color: NIGHT.faint }}>
        Abbauen
      </button>
    </div>
  </div>;
}

/** A gym from inside: its house, its Herzstücke by area, free device places and the list to set up a device. */
export function GymSheet({ gym, city, busy, error, onPlace, onTakeDown, onClose }: {
  gym: RagnarokGym;
  city: RagnarokCity;
  busy: boolean;
  error: string | null;
  onPlace: (exerciseKey: string) => Promise<boolean>;
  onTakeDown: (heartId: number) => void;
  onClose: () => void;
}) {
  const [picking, setPicking] = useState(false);
  const free = gym.capacity - gym.hearts.length;
  const areas = useMemo(() => {
    const out = new Map<string, RagnarokHeart[]>();
    gym.hearts.forEach((heart) => out.set(heart.area_label, [...(out.get(heart.area_label) ?? []), heart]));
    return [...out.entries()];
  }, [gym.hearts]);
  const gymNames = useMemo(() => new Map(city.gyms.map((g) => [g.id, g.name])), [city.gyms]);

  if (picking) {
    const choices = city.ready.filter((item) => item.placed_in !== gym.id);
    const groups = new Map<string, ReadyExercise[]>();
    choices.forEach((item) => groups.set(item.area_label, [...(groups.get(item.area_label) ?? []), item]));
    return <NightSheet label="Gerät aufstellen" onClose={onClose} title={<>
      <button type="button" onClick={() => setPicking(false)} className="tap -ml-1 mb-1 flex items-center gap-1 text-[13px]" style={{ color: NIGHT.dim }}>
        <ArrowLeft size={15} /> {gym.name}
      </button>
      <h2 className="forge-display text-[30px] leading-[1.05]">Gerät aufstellen</h2>
    </>}>
      <p className="mt-1 text-[13.5px] leading-relaxed" style={{ color: NIGHT.dim }}>
        Jede Übung mit mindestens drei Trainingstagen kann ein Herzstück werden. Ihre Stufe zählt die Tage mit neuem Bestwert seit Spielstart.
      </p>
      {!choices.length && <p className="mt-4 text-[14px]" style={{ color: NIGHT.dim }}>Noch keine weitere Übung bereit. Trainier eine Übung an drei Tagen, dann steht sie hier.</p>}
      {[...groups.entries()].map(([area, items]) => <section key={area} className="mt-5">
        <h3 className="pb-1.5 text-[12px] font-semibold uppercase tracking-[0.16em]" style={{ color: NIGHT.dim, borderBottom: `1px solid ${NIGHT.line}` }}>{area}</h3>
        {items.map((item) => <button key={item.key} type="button" disabled={busy} onClick={() => { void onPlace(item.key).then((ok) => { if (ok) setPicking(false); }); }}
          className="flex w-full items-center gap-3 py-3 text-left disabled:opacity-60" style={{ borderBottom: '1px solid rgba(156,195,255,0.06)' }}>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px]" style={{ color: NIGHT.text }}>{item.name}</span>
            <span className="block text-[12.5px]" style={{ color: NIGHT.dim }}>
              {item.sessions} Trainingstage · {LOAD_LABEL[item.load]}{item.best ? ` · Bestwert ${item.best}` : ''}
            </span>
            {item.placed_in && <span className="block text-[12.5px]" style={{ color: NIGHT.rune }}>steht in {gymNames.get(item.placed_in)}, wird umgestellt</span>}
          </span>
          <span className="shrink-0 text-[13px] font-semibold" style={{ color: NIGHT.gold }}>{item.placed_in ? 'Umstellen' : 'Aufstellen'}</span>
        </button>)}
      </section>)}
      {error && <p className="mt-3 text-[13px]" style={{ color: NIGHT.danger }}>{error}</p>}
    </NightSheet>;
  }

  return <NightSheet label={gym.name} onClose={onClose} title={<>
    <Overline gold={gym.opened}>{gym.opened ? `${gym.profile_label ?? 'Gym'} · ${gym.district_name}` : `Rohbau · ${gym.district_name}`}</Overline>
    <h2 className="forge-display mt-1 text-[30px] leading-[1.05]">{gym.name}</h2>
  </>}>
    <div className="relative mx-auto mt-2 flex h-48 w-full items-end justify-center">
      <img src={gym.opened && gym.image ? picture(gym.image) : asset('rohbau')} alt="" className={`max-h-full w-auto object-contain ${gym.opened && !gym.image ? 'rg-building-up' : ''}`} />
    </div>
    <p className="mt-3 text-[14px] leading-relaxed" style={{ color: NIGHT.dim }}>
      {!gym.opened ? `Noch ${free} ${free === 1 ? 'Herzstück' : 'Herzstücke'} bis zur Eröffnung.`
        : !gym.image ? (gym.image_status === 'failed' ? 'Das Haus wird beim nächsten Besuch noch einmal gebaut.' : 'Das Haus wird gerade gebaut …')
          : `${gym.level} ${gym.level === 1 ? 'Bestwert' : 'Bestwerte'} seit Spielstart an allen Geräten zusammen.`}
      {gym.opened && gym.profile && gym.profile_label && gym.name.indexOf(gym.profile_label) !== 0 && ` Mit diesen Geräten wäre es heute eher ${WITH_ARTICLE[gym.profile]}.`}
    </p>

    {areas.map(([area, hearts]) => <section key={area} className="mt-5">
      <h3 className="pb-1 text-[12px] font-semibold uppercase tracking-[0.16em]" style={{ color: NIGHT.dim }}>{area}</h3>
      {hearts.map((heart) => <HeartRow key={heart.id} heart={heart} busy={busy} onTakeDown={() => onTakeDown(heart.id)} />)}
    </section>)}

    {free > 0 && <div className="mt-5 flex items-center justify-between gap-3 pt-4" style={{ borderTop: `1px solid ${NIGHT.line}` }}>
      <p className="text-[13.5px]" style={{ color: NIGHT.dim }}>{free} {free === 1 ? 'freier Geräteplatz' : 'freie Geräteplätze'}</p>
      <Action onClick={() => setPicking(true)} busy={busy}>Gerät aufstellen</Action>
    </div>}
    {error && <p className="mt-3 text-[13px]" style={{ color: NIGHT.danger }}>{error}</p>}
  </NightSheet>;
}
