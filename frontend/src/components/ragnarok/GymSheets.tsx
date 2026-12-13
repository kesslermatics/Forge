import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { GoldIcon, Stars } from './Money';
import NightSheet from './NightSheet';
import type { BarProduct, CatalogueItem, RagnarokCity, RagnarokDistrict, RagnarokGym, RagnarokHeart, ReadyExercise, ResidentType } from './types';
import { NIGHT, asset, fmt, picture, shortDate } from './theme';

const WITH_ARTICLE: Record<string, string> = {
  eisenkeller: 'ein Eisenkeller', formen: 'eine Halle der Formen', zirkel: 'ein Zirkelhaus', freiluft: 'ein Freiluft-Hof', allround: 'eine Allround-Halle',
};
const LOAD_LABEL: Record<ReadyExercise['load'], string> = { frei: 'freie Gewichte', maschine: 'Maschine', koerper: 'Körpergewicht', andere: 'Gerät' };
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];
const KIND_LABEL: Record<ResidentType, string> = { arbeiter: 'Arbeiter', aeltere: 'Ältere', studenten: 'Studenten', haendler: 'Händler', krieger: 'Krieger' };

function Overline({ children, gold }: { children: React.ReactNode; gold?: boolean }) {
  return <p className="text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ color: gold ? NIGHT.gold : NIGHT.moon }}>{children}</p>;
}

function Section({ title, aside, children }: { title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return <section className="mt-6">
    <div className="flex items-baseline justify-between gap-3 pb-1.5" style={{ borderBottom: `1px solid ${NIGHT.line}` }}>
      <h3 className="text-[12px] font-semibold uppercase tracking-[0.16em]" style={{ color: NIGHT.dim }}>{title}</h3>
      {aside && <span className="text-[12px]" style={{ color: NIGHT.faint }}>{aside}</span>}
    </div>
    {children}
  </section>;
}

function Action({ children, onClick, busy, quiet, disabled }: { children: React.ReactNode; onClick: () => void; busy?: boolean; quiet?: boolean; disabled?: boolean }) {
  return <button type="button" onClick={onClick} disabled={busy || disabled}
    className="tap inline-flex shrink-0 items-center justify-center gap-2 rounded-full px-5 py-2.5 text-[14px] font-semibold disabled:opacity-50"
    style={quiet ? { color: NIGHT.text, border: `1px solid ${NIGHT.lineStrong}` } : { color: '#1d0f03', background: `linear-gradient(135deg, ${NIGHT.ember}, ${NIGHT.gold})` }}>
    {busy && <Loader2 size={15} className="animate-spin" />}{children}
  </button>;
}

function Back({ label, onClick }: { label: string; onClick: () => void }) {
  return <button type="button" onClick={onClick} className="tap -ml-1 mb-1 flex items-center gap-1 text-[13px]" style={{ color: NIGHT.dim }}>
    <ArrowLeft size={15} /> {label}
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
    {free && (city.found_cost ?? 0) > 0 && <p className="mt-3 text-[14px]" style={{ color: NIGHT.dim }}>
      Ein weiteres Gym kostet <span style={{ color: NIGHT.gold }}>{fmt(city.found_cost ?? 0)} Gold</span>. Es bringt ein ganz neues Einkommen.
    </p>}
    {free && <div className="mt-5 flex justify-end"><Action onClick={onFound} busy={busy} disabled={(city.wallet?.gold ?? 0) < (city.found_cost ?? 0)}>Gym gründen</Action></div>}
  </NightSheet>;
}

function careLine(heart: RagnarokHeart): { text: string; color: string } {
  const { care } = heart;
  if (care.state === 'staubig') return { text: `staubig${heart.best ? ` · ein Satz nahe an ${heart.best} bringt es zurück` : ''}`, color: NIGHT.danger };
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

function Meter({ have, need, icon }: { have: number; need: number; icon: React.ReactNode }) {
  const share = Math.max(0, Math.min(1, have / Math.max(1, need)));
  return <div className="flex items-center gap-2">
    {icon}
    <div className="relative h-2 flex-1 overflow-hidden rounded-full" style={{ background: 'rgba(156,195,255,0.1)' }}>
      <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${share * 100}%`, background: share >= 1 ? `linear-gradient(90deg, ${NIGHT.goldDeep}, ${NIGHT.gold})` : `linear-gradient(90deg, #b8561a, ${NIGHT.ember})` }} />
    </div>
    <span className="forge-number w-[92px] text-right text-[13px]" style={{ color: share >= 1 ? NIGHT.gold : NIGHT.text }}>{fmt(Math.min(have, need))} / {fmt(need)}</span>
  </div>;
}

function ProductImage({ product, size = 56 }: { product: BarProduct; size?: number }) {
  const source = product.image ? picture(product.image) : asset(`theke-${product.category}`);
  return <img src={source} alt="" style={{ width: size, height: size }}
    className={`shrink-0 object-contain ${!product.image && product.image_pending ? 'rg-building-up' : ''}`} />;
}

export interface GymActions {
  place: (exerciseKey: string) => Promise<boolean>;
  takeDown: (heartId: number) => Promise<boolean>;
  collect: () => Promise<boolean>;
  upgrade: () => Promise<boolean>;
  buy: (item: string) => Promise<boolean>;
  removeItem: (item: string) => Promise<boolean>;
  barPlace: (key: string) => Promise<boolean>;
  barRemove: (key: string) => Promise<boolean>;
  seenReviews: () => void;
}

/** A gym from inside: its house and economy, Herzstücke, equipment, bar, extension and reviews; with lists to add to each. */
export function GymSheet({ gym, city, busy, error, actions, onClose }: {
  gym: RagnarokGym;
  city: RagnarokCity;
  busy: boolean;
  error: string | null;
  actions: GymActions;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<'main' | 'pick' | 'shop' | 'bar'>('main');
  const free = gym.capacity - gym.hearts.length;
  const wallet = city.wallet ?? { gold: 0 };
  const economy = gym.economy;
  const areas = useMemo(() => {
    const out = new Map<string, RagnarokHeart[]>();
    gym.hearts.forEach((heart) => out.set(heart.area_label, [...(out.get(heart.area_label) ?? []), heart]));
    return [...out.entries()];
  }, [gym.hearts]);
  const gymNames = useMemo(() => new Map(city.gyms.map((g) => [g.id, g.name])), [city.gyms]);
  const markedSeen = useRef(false);
  useEffect(() => {
    if (!markedSeen.current && (gym.reviews_new ?? 0) > 0) { markedSeen.current = true; actions.seenReviews(); }
  }, [actions, gym.reviews_new]);

  if (mode === 'pick') {
    const choices = city.ready.filter((item) => item.placed_in !== gym.id);
    const groups = new Map<string, ReadyExercise[]>();
    choices.forEach((item) => groups.set(item.area_label, [...(groups.get(item.area_label) ?? []), item]));
    return <NightSheet label="Gerät aufstellen" onClose={onClose} title={<>
      <Back label={gym.name} onClick={() => setMode('main')} />
      <h2 className="forge-display text-[30px] leading-[1.05]">Gerät aufstellen</h2>
    </>}>
      <p className="mt-1 text-[13.5px] leading-relaxed" style={{ color: NIGHT.dim }}>
        Jede Übung mit mindestens drei Trainingstagen kann ein Herzstück werden. Ihre Stufe zählt die Tage mit neuem Bestwert seit Spielstart.
      </p>
      {!choices.length && <p className="mt-4 text-[14px]" style={{ color: NIGHT.dim }}>Noch keine weitere Übung bereit. Trainier eine Übung an drei Tagen, dann steht sie hier.</p>}
      {[...groups.entries()].map(([area, items]) => <Section key={area} title={area}>
        {items.map((item) => <button key={item.key} type="button" disabled={busy} onClick={() => { void actions.place(item.key).then((ok) => { if (ok) setMode('main'); }); }}
          className="flex w-full items-center gap-3 py-3 text-left disabled:opacity-60" style={{ borderBottom: '1px solid rgba(156,195,255,0.06)' }}>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px]" style={{ color: NIGHT.text }}>{item.name}</span>
            <span className="block text-[12.5px]" style={{ color: NIGHT.dim }}>{item.sessions} Trainingstage · {LOAD_LABEL[item.load]}{item.best ? ` · Bestwert ${item.best}` : ''}</span>
            {item.placed_in && <span className="block text-[12.5px]" style={{ color: NIGHT.rune }}>steht in {gymNames.get(item.placed_in)}, wird umgestellt</span>}
          </span>
          <span className="shrink-0 text-[13px] font-semibold" style={{ color: NIGHT.gold }}>{item.placed_in ? 'Umstellen' : 'Aufstellen'}</span>
        </button>)}
      </Section>)}
      {error && <p className="mt-3 text-[13px]" style={{ color: NIGHT.danger }}>{error}</p>}
    </NightSheet>;
  }

  if (mode === 'shop') {
    const owned = new Set((gym.equipment ?? []).map((item) => item.key));
    const offers = gym.offers ?? {};
    // What brings this gym the most first; what nobody here wants at the end.
    const items: CatalogueItem[] = (city.catalogue ?? []).filter((item) => !owned.has(item.key))
      .sort((a, b) => (offers[b.key]?.gain ?? -1) - (offers[a.key]?.gain ?? -1));
    return <NightSheet label="Ausstattung kaufen" onClose={onClose} title={<>
      <Back label={gym.name} onClick={() => setMode('main')} />
      <h2 className="forge-display text-[30px] leading-[1.05]">Ausstattung</h2>
    </>}>
      <p className="mt-1 flex items-center gap-1.5 text-[13.5px]" style={{ color: NIGHT.dim }}>
        Du hast <GoldIcon size={15} /> <span className="forge-number" style={{ color: NIGHT.text }}>{fmt(wallet.gold)}</span> Gold.
      </p>
      <p className="mt-1 text-[12.5px] leading-relaxed" style={{ color: NIGHT.faint }}>
        Jedes Stück kostet, was es diesem Gym in sechs Wochen einbringt, gegen Jahresende weniger. Es lohnt sich also immer.
      </p>
      {items.map((item) => {
        const offer = offers[item.key];
        const affordable = Boolean(offer && wallet.gold >= offer.price);
        return <div key={item.key} className="flex items-center gap-3 py-3" style={{ borderBottom: '1px solid rgba(156,195,255,0.06)', opacity: offer ? 1 : 0.5 }}>
          <img src={asset(`ausstattung-${item.key}`)} alt="" className="h-16 w-16 shrink-0 object-contain" />
          <div className="min-w-0 flex-1">
            <p className="text-[15px]" style={{ color: NIGHT.text }}>{item.name}</p>
            <p className="text-[12.5px] leading-snug" style={{ color: NIGHT.dim }}>{item.line}</p>
            <p className="text-[12.5px]" style={{ color: offer ? NIGHT.gold : NIGHT.faint }}>
              {offer ? `bringt etwa +${fmt(offer.gain)} Gold am Tag` : 'Hier wohnt kaum jemand, der das mag'}
            </p>
          </div>
          {offer && <button type="button" disabled={busy || !affordable} onClick={() => { void actions.buy(item.key).then((ok) => { if (ok) setMode('main'); }); }}
            className="flex shrink-0 flex-col items-end disabled:opacity-60">
            <span className="flex items-center gap-1 text-[14px] font-semibold" style={{ color: affordable ? NIGHT.gold : NIGHT.dim }}><GoldIcon size={15} />{fmt(offer.price)}</span>
            <span className="text-[11.5px]" style={{ color: affordable ? NIGHT.gold : NIGHT.faint }}>{affordable ? 'Kaufen' : `noch ${fmt(offer.price - wallet.gold)}`}</span>
          </button>}
        </div>;
      })}
      {error && <p className="mt-3 text-[13px]" style={{ color: NIGHT.danger }}>{error}</p>}
    </NightSheet>;
  }

  if (mode === 'bar') {
    const onBar = new Set((gym.bar ?? []).map((product) => product.key));
    const recipes = (city.recipes ?? []).filter((product) => !onBar.has(product.key));
    const kinds = Object.keys(economy?.likes ?? {}) as ResidentType[];
    return <NightSheet label="Theke" onClose={onClose} title={<>
      <Back label={gym.name} onClick={() => setMode('main')} />
      <h2 className="forge-display text-[30px] leading-[1.05]">Dein Rezeptbuch</h2>
    </>}>
      <p className="mt-1 text-[13.5px] leading-relaxed" style={{ color: NIGHT.dim }}>
        Auf die Theke kommt nur, was du selbst isst: alles, was du im letzten Jahr an mindestens drei Tagen getrackt hast, mit deinen echten Werten.
        Was du diese Woche gegessen hast, ist frisch und kommt besser an.
      </p>
      {!recipes.length && <p className="mt-4 text-[14px]" style={{ color: NIGHT.dim }}>Noch nichts im Rezeptbuch. Track ein Lebensmittel an drei Tagen, dann steht es hier.</p>}
      {recipes.map((product) => {
        const fans = kinds.filter((kind) => (product.fits[kind] ?? 0) >= 0.75).map((kind) => KIND_LABEL[kind]);
        return <button key={product.key} type="button" disabled={busy} onClick={() => { void actions.barPlace(product.key).then((ok) => { if (ok) setMode('main'); }); }}
          className="flex w-full items-center gap-3 py-3 text-left disabled:opacity-60" style={{ borderBottom: '1px solid rgba(156,195,255,0.06)' }}>
          <ProductImage product={product} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px]" style={{ color: NIGHT.text }}>{product.name}</span>
            <span className="block text-[12.5px]" style={{ color: NIGHT.dim }}>{product.line} · {product.days} Tage getrackt</span>
            <span className="block text-[12.5px]" style={{ color: fans.length ? NIGHT.rune : NIGHT.faint }}>
              {product.fresh ? 'frisch · ' : ''}{fans.length ? `${fans.join(' und ')} hier mögen das` : 'kommt hier mäßig an'}
            </span>
          </span>
          <span className="shrink-0 text-[13px] font-semibold" style={{ color: NIGHT.gold }}>Auf die Theke</span>
        </button>;
      })}
      {error && <p className="mt-3 text-[13px]" style={{ color: NIGHT.danger }}>{error}</p>}
    </NightSheet>;
  }

  const next = gym.next_extension ?? null;
  const canUpgrade = Boolean(next && wallet.gold >= next.gold);
  const equipment = gym.equipment ?? [];
  const bar = gym.bar ?? [];
  const likes = Object.entries(economy?.likes ?? {}) as [ResidentType, number][];

  return <NightSheet label={gym.name} onClose={onClose} title={<>
    <Overline gold={gym.opened}>{gym.opened ? `${gym.profile_label ?? 'Gym'} · ${gym.district_name}${gym.extension ? ` · Ausbau ${ROMAN[gym.extension]}` : ''}` : `Rohbau · ${gym.district_name}`}</Overline>
    <h2 className="forge-display mt-1 text-[30px] leading-[1.05]">{gym.name}</h2>
  </>}>
    <div className="relative mx-auto mt-2 flex h-48 w-full items-end justify-center">
      <img src={gym.opened && gym.image && !gym.ruined ? picture(gym.image) : asset('rohbau')} alt="" className={`max-h-full w-auto object-contain ${gym.building ? 'rg-building-up' : ''}`}
        style={{ filter: gym.ruined ? 'grayscale(0.9) brightness(0.45) sepia(0.3)' : undefined }} />
    </div>
    {gym.ruined && <p className="mt-2 text-[14px] leading-relaxed" style={{ color: NIGHT.danger }}>
      In Trümmern. Keine Gäste, kein Gold. Trainiere eins seiner Herzstücke, dann steht das Haus wieder.
    </p>}
    {gym.building && <p className="mt-1 text-center text-[12.5px]" style={{ color: NIGHT.rune }}>{gym.image ? 'Der Ausbau läuft …' : 'Das Haus wird gerade gebaut …'}</p>}
    {!gym.opened && <p className="mt-3 text-[14px]" style={{ color: NIGHT.dim }}>Noch {free} {free === 1 ? 'Herzstück' : 'Herzstücke'} bis zur Eröffnung.</p>}
    {gym.opened && gym.profile && gym.profile_label && gym.name.indexOf(gym.profile_label) !== 0 && <p className="mt-3 text-[13.5px]" style={{ color: NIGHT.dim }}>
      Mit diesen Geräten wäre es heute eher {WITH_ARTICLE[gym.profile]}.
    </p>}

    {gym.opened && economy && <div className="mt-4 rounded-[18px] px-4 py-3.5" style={{ background: 'rgba(243,196,107,0.06)', border: '1px solid rgba(243,196,107,0.18)' }}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[15px]" style={{ color: NIGHT.text }}>
            <GoldIcon size={18} /><span className="forge-number text-[22px]" style={{ color: NIGHT.gold }}>{fmt(economy.stored)}</span>
            <span className="text-[12.5px]" style={{ color: NIGHT.dim }}>von {fmt(economy.capacity)} im Speicher</span>
          </p>
          <p className="mt-0.5 text-[12.5px]" style={{ color: NIGHT.dim }}>
            etwa {fmt(economy.guests_per_day)} Gäste und {fmt(economy.gold_per_day)} Gold am Tag
            {economy.shared ? ' · teilt sich die Gäste mit einem gleichen Gym im Viertel' : ''}
          </p>
        </div>
        <Action onClick={() => { void actions.collect(); }} busy={busy} disabled={economy.stored <= 0}>Einsammeln</Action>
      </div>
      {economy.stars !== null && <p className="mt-2 flex items-center gap-2 text-[12.5px]" style={{ color: NIGHT.dim }}>
        <Stars value={economy.stars} /> {economy.stars.toLocaleString('de-DE')} aus den letzten Bewertungen
      </p>}
    </div>}

    {gym.opened && likes.length > 0 && <Section title="Wer gern kommt" aside={gym.district_name}>
      <div className="mt-2 space-y-1.5">
        {likes.sort((a, b) => b[1] - a[1]).map(([kind, value]) => <div key={kind} className="flex items-center gap-3 text-[13px]">
          <span className="w-[76px] shrink-0" style={{ color: NIGHT.dim }}>{KIND_LABEL[kind]}</span>
          <div className="relative h-1.5 flex-1 overflow-hidden rounded-full" style={{ background: 'rgba(156,195,255,0.08)' }}>
            <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(1, value / 1.6) * 100}%`, background: NIGHT.moon, opacity: 0.75 }} />
          </div>
        </div>)}
      </div>
    </Section>}

    <Section title="Herzstücke" aside={`${gym.hearts.length} von ${gym.capacity}`}>
      {areas.map(([area, hearts]) => <div key={area}>
        <p className="mt-3 text-[11.5px] uppercase tracking-[0.14em]" style={{ color: NIGHT.faint }}>{area}</p>
        {hearts.map((heart) => <HeartRow key={heart.id} heart={heart} busy={busy} onTakeDown={() => { void actions.takeDown(heart.id); }} />)}
      </div>)}
      {free > 0 && <div className="mt-3 flex items-center justify-between gap-3">
        <p className="text-[13.5px]" style={{ color: NIGHT.dim }}>{free} {free === 1 ? 'freier Geräteplatz' : 'freie Geräteplätze'}</p>
        <Action onClick={() => setMode('pick')} busy={busy}>Gerät aufstellen</Action>
      </div>}
    </Section>

    {gym.opened && <Section title="Ausstattung" aside={`${equipment.length} von ${gym.equipment_capacity ?? 2}`}>
      {equipment.map((item) => <div key={item.key} className="flex items-center gap-3 py-2.5" style={{ borderBottom: '1px solid rgba(156,195,255,0.06)' }}>
        <img src={asset(`ausstattung-${item.key}`)} alt="" className="h-12 w-12 shrink-0 object-contain" />
        <div className="min-w-0 flex-1">
          <p className="text-[14.5px]" style={{ color: NIGHT.text }}>{item.name}</p>
          <p className="text-[12px]" style={{ color: NIGHT.dim }}>{item.line}</p>
        </div>
        <button type="button" disabled={busy} onClick={() => { void actions.removeItem(item.key); }} className="text-[12px] disabled:opacity-50" style={{ color: NIGHT.faint }}>Abbauen</button>
      </div>)}
      {equipment.length < (gym.equipment_capacity ?? 2) && <div className="mt-3 flex items-center justify-between gap-3">
        <p className="text-[13.5px]" style={{ color: NIGHT.dim }}>{equipment.length ? 'Noch Platz für mehr.' : 'Noch leer. Ausstattung lockt neue Gäste.'}</p>
        <Action onClick={() => setMode('shop')} quiet>Ausstattung kaufen</Action>
      </div>}
    </Section>}

    {gym.opened && <Section title="Theke" aside={`${bar.length} von ${gym.bar_capacity ?? 2}`}>
      {bar.map((product) => <div key={product.key} className="flex items-center gap-3 py-2.5" style={{ borderBottom: '1px solid rgba(156,195,255,0.06)' }}>
        <ProductImage product={product} size={48} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14.5px]" style={{ color: NIGHT.text }}>{product.name}</p>
          <p className="text-[12px]" style={{ color: NIGHT.dim }}>{product.line}{product.fresh ? ' · frisch' : ''}</p>
        </div>
        <button type="button" disabled={busy} onClick={() => { void actions.barRemove(product.key); }} className="text-[12px] disabled:opacity-50" style={{ color: NIGHT.faint }}>Weg</button>
      </div>)}
      {bar.length < (gym.bar_capacity ?? 2) && <div className="mt-3 flex items-center justify-between gap-3">
        <p className="text-[13.5px]" style={{ color: NIGHT.dim }}>{bar.length ? 'Ein Platz ist noch frei.' : 'Leer. Was du oft isst, verkauft sich hier.'}</p>
        <Action onClick={() => setMode('bar')} quiet>Produkt wählen</Action>
      </div>}
    </Section>}

    {gym.opened && next && <Section title={`Ausbau auf Stufe ${ROMAN[next.stage]}`}>
      <p className="mt-2 text-[13px] leading-relaxed" style={{ color: NIGHT.dim }}>
        Ein Geräteplatz, ein Ausstattungsplatz und ein Thekenplatz mehr, 40 % mehr Platz für Gäste, ein größeres Haus und mehr Wehrkraft gegen
        die Wesen.{next.gain ? <> Bringt etwa <span style={{ color: NIGHT.gold }}>+{fmt(next.gain)} Gold am Tag</span> und kostet, was es in sechs Wochen
        einbringt: Es lohnt sich immer.</> : null}
      </p>
      <div className="mt-3 space-y-2">
        <Meter have={wallet.gold} need={next.gold} icon={<GoldIcon size={18} />} />
      </div>
      <div className="mt-3 flex justify-end"><Action onClick={() => { void actions.upgrade(); }} busy={busy} disabled={!canUpgrade}>Ausbauen</Action></div>
    </Section>}

    {gym.opened && <Section title="Bewertungen" aside={gym.reviews?.length ? undefined : 'noch keine'}>
      {!gym.reviews?.length && <p className="mt-2 text-[13px]" style={{ color: NIGHT.dim }}>Die ersten Gäste schreiben bald, was sie von deinem Gym halten.</p>}
      {(gym.reviews ?? []).map((review) => <div key={review.id} className="py-3" style={{ borderBottom: '1px solid rgba(156,195,255,0.06)' }}>
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-[13.5px]" style={{ color: NIGHT.text }}>
            {review.guest} <span style={{ color: NIGHT.faint }}>· {review.kind_label}</span>
            {review.new && <span className="ml-2 text-[11.5px] font-semibold" style={{ color: NIGHT.rune }}>neu</span>}
          </p>
          <Stars value={review.stars} size={12} />
        </div>
        <p className="mt-1 text-[14px] leading-relaxed" style={{ color: NIGHT.dim }}>„{review.text}“</p>
      </div>)}
    </Section>}
    {error && <p className="mt-3 text-[13px]" style={{ color: NIGHT.danger }}>{error}</p>}
  </NightSheet>;
}
