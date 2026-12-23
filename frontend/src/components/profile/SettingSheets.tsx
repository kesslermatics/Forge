import { Minus, Plus } from 'lucide-react';
import type { SmartTrackSettings, UiPreferences } from '../../api/api';
import FormSheet from '../form/FormSheet';
import type { Feedback } from '../form/FormSheet';
import { Group, Segment, SwitchLine } from '../form/fields';
import { DIM, EMBER, TEXT } from '../forge/workshop';
import { MIN_KCAL_STEPS, minKcalStep } from '../track/trackUtils';

/* Everything in here counts at once and is saved in the background; there is nothing to confirm. */
type SheetProps = { feedback: Feedback; onClose: () => void };

export function TrainingSheet({ asks, fixedWarmups, onAsks, onFixedWarmups, ...sheet }: SheetProps & {
  asks: boolean; fixedWarmups: boolean; onAsks: (asks: boolean) => void; onFixedWarmups: (fixed: boolean) => void;
}) {
  return <FormSheet title="Training" {...sheet}>
    <Group title="Mehr Gewicht" plain hint={asks
      ? 'Der Coach schlägt mehr Gewicht vor, du entscheidest nach dem Aufwärmen. Bis dahin steht das Gewicht vom letzten Mal drin.'
      : 'Der Coach setzt mehr Gewicht direkt als Ziel, sobald du so weit bist.'}>
      <Segment label="Mehr Gewicht" value={asks ? 'ask' : 'direct'} onChange={(value) => { if ((value === 'ask') !== asks) onAsks(value === 'ask'); }}
        options={[{ value: 'direct', label: 'Direkt setzen' }, { value: 'ask', label: 'Erst fragen' }]} />
    </Group>
    <Group title="Aufwärmen">
      <SwitchLine label="Aufwärmsätze fest" on={fixedWarmups} onChange={onFixedWarmups} hint={fixedWarmups
        ? 'Gewicht und Wiederholungen bleiben wie beim letzten Mal, der Coach ändert sie nicht. Änderst du selbst etwas, gilt das ab dem nächsten Training.'
        : 'Der Coach wählt das Aufwärmgewicht passend zu deinen Arbeitssätzen, mit 8 und 6 Wiederholungen.'} />
    </Group>
  </FormSheet>;
}

/** The same settings as in the text sheet of tracking. */
export function TrackingSheet({ settings, onChange, ...sheet }: SheetProps & { settings: SmartTrackSettings; onChange: (next: SmartTrackSettings) => void }) {
  const floor = settings.min_kcal;
  const step = (direction: 1 | -1) => onChange({ ...settings, min_kcal: minKcalStep(floor, direction) });
  const button = 'tap hit relative flex h-10 w-10 items-center justify-center rounded-full disabled:opacity-25';
  return <FormSheet title="Ernährung tracken" intro="Gilt per Text, per Foto und für Rezepte aus Crave." {...sheet}>
    <Group title="Grammangaben" plain hint="Was „200 g Reis“ ohne Zustand meint, bei Reis, Nudeln, Kartoffeln, Fleisch & Co. „200 g Reis gekocht“ geht immer vor.">
      <Segment label="Grammangaben" value={settings.weigh_state} onChange={(value) => { if (value !== settings.weigh_state) onChange({ ...settings, weigh_state: value }); }}
        options={[{ value: 'raw', label: 'Roh gewogen' }, { value: 'cooked', label: 'Gekocht gewogen' }]} />
    </Group>
    <Group title="Kleinigkeiten" hint={floor
      ? `Alles unter ${floor} kcal kommt nicht in die Liste, z. B. Salz und Gewürze. Du siehst es dort und kannst es doch hinzufügen.`
      : 'Alles kommt in die Liste, auch Salz und Gewürze. Mit einer Grenze, z. B. 10 kcal, fallen Kleinigkeiten weg.'}>
      <div className="form-line pr-2">
        <span className="min-w-0 flex-1 text-[14.5px]" style={{ color: TEXT }}>Weglassen unter</span>
        <button type="button" onClick={() => step(-1)} disabled={floor <= 0} aria-label="Grenze senken" className={button} style={{ color: EMBER }}><Minus size={16} /></button>
        <span className="forge-number -mx-2 w-[70px] text-center text-[15px]" style={{ color: floor ? TEXT : DIM }} aria-live="polite">{floor ? `${floor} kcal` : 'Aus'}</span>
        <button type="button" onClick={() => step(1)} disabled={floor >= MIN_KCAL_STEPS[MIN_KCAL_STEPS.length - 1]} aria-label="Grenze erhöhen" className={button} style={{ color: EMBER }}><Plus size={16} /></button>
      </div>
    </Group>
  </FormSheet>;
}

type PreferenceProps = SheetProps & { preferences: UiPreferences; onChange: (patch: Partial<UiPreferences>) => void };

/** Only the order on Home changes, never any scoring. */
export function HomeSheet({ preferences, onChange, ...sheet }: PreferenceProps) {
  return <FormSheet title="Home" intro="Was nach oben rückt, wenn es an der Zeit ist." {...sheet}>
    <div className="form-card">
      <SwitchLine label="Morgens zuerst wiegen" on={preferences.weigh_in_first_morning} onChange={(on) => onChange({ weigh_in_first_morning: on })}
        hint="Vor 12 Uhr steht die Waage oben, solange heute noch nicht gewogen wurde." />
      <SwitchLine label="Foto, wenn es fällig ist" on={preferences.photo_card_due_first} onChange={(on) => onChange({ photo_card_due_first: on })}
        hint="Ist das letzte Foto älter als 7 Tage, rückt die Fotokarte nach oben und bekommt einen Punkt." />
    </div>
  </FormSheet>;
}

export function GameSheet({ preferences, onChange, ...sheet }: PreferenceProps) {
  return <FormSheet title="Ragnarök und Ränge" {...sheet}>
    <div className="form-card">
      <SwitchLine label="Ragnarök spielen" on={preferences.ragnarok_enabled} onChange={(on) => onChange({ ragnarok_enabled: on })}
        hint="Aus: kein Ragnarök-Tab, keine Karte auf Home und keine Seite in der Story nach dem Training. Deine Stadt bleibt erhalten." />
      <SwitchLine label="Ränge zeigen" on={preferences.ranks_enabled !== false} onChange={(on) => onChange({ ranks_enabled: on })}
        hint="Pro Übung ein Rang von Eisen bis Legende, verglichen mit anderen Trainierenden deines Geschlechts und Körpergewichts. Im Training und in der Story." />
    </div>
    <Group title="Kraftnormen für" plain>
      <Segment label="Kraftnormen für" value={preferences.strength_sex ?? 'm'} onChange={(value) => onChange({ strength_sex: value })}
        options={[{ value: 'm', label: 'Männer' }, { value: 'w', label: 'Frauen' }]} />
    </Group>
  </FormSheet>;
}
