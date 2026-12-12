import NightSheet from './NightSheet';
import Rune from './Rune';
import type { RagnarokHeid, RagnarokStage, RagnarokTrial, TrialDay } from './types';
import { NIGHT, asset, fmt, shortDate } from './theme';

const WEEKDAY = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

/** The Runenstein: the open trial with Heid's words, the task, how far it is and until when. */
export default function RuneSheet({ trial, lastTrial, stage, heid, onClose }: {
  trial: RagnarokTrial | null;
  lastTrial: RagnarokTrial | null;
  stage: RagnarokStage;
  heid: RagnarokHeid;
  onClose: () => void;
}) {
  const overline = trial
    ? trial.attempt > 1 ? `Nachprüfung für ${trial.stage_name}` : trial.title_trial ? `Titelprüfung · ${trial.stage_name}` : `Prüfung für ${trial.stage_name}`
    : 'Runenstein';
  return <NightSheet label="Runenstein" onClose={onClose} title={<>
    <p className="text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ color: trial?.title_trial ? NIGHT.gold : NIGHT.moon }}>{overline}</p>
    <h2 className="forge-display mt-1 text-[30px] leading-[1.05]" style={{ color: NIGHT.text }}>{trial ? trial.task : 'Der Stein schweigt'}</h2>
  </>}>
    {trial ? <TrialBody trial={trial} heid={heid} /> : <Silent stage={stage} lastTrial={lastTrial} heid={heid} />}
  </NightSheet>;
}

function HeidWords({ heid }: { heid: RagnarokHeid }) {
  return <div className="mt-4 flex items-end gap-3">
    <img src={asset(`heid-${heid.pose}`)} alt="Heid" className="h-[92px] w-auto shrink-0" style={{ filter: 'drop-shadow(0 8px 10px rgba(0,0,0,0.6))' }} />
    <blockquote className="relative mb-1 flex-1 rounded-[18px] rounded-bl-[4px] px-4 py-3 text-[14.5px] leading-relaxed"
      style={{ background: 'rgba(156,195,255,0.07)', border: `1px solid ${NIGHT.line}`, color: NIGHT.text }}>
      {heid.text}
      {heid.pending && <span aria-hidden="true" className="rg-quill ml-1 inline-block h-[3px] w-6 align-middle" />}
    </blockquote>
  </div>;
}

function TrialBody({ trial, heid }: { trial: RagnarokTrial; heid: RagnarokHeid }) {
  const progress = trial.progress ?? {};
  const days = progress.days ?? null;
  const counted = typeof progress.need === 'number' && progress.need > 1 && !days && !['bestwert', 'zielsatz'].includes(trial.template);
  return <>
    {trial.pending_start
      ? <p className="mt-3 text-[14px]" style={{ color: NIGHT.dim }}>Beginnt am {trial.starts_weekday}, {shortDate(trial.starts_on)} Bis dahin ruht der Stein.</p>
      : <HeidWords heid={heid} />}

    {!trial.pending_start && <div className="mt-6">
      {days && <DayRunes days={days} />}
      {counted && <CountBar have={progress.have ?? 0} need={progress.need ?? 1} text={progress.text ?? ''} />}
      {!days && !counted && <p className="text-[15px]" style={{ color: progress.done ? NIGHT.gold : NIGHT.text }}>
        {progress.done ? 'Geschafft.' : progress.text ? capital(progress.text) + '.' : 'Noch offen.'}
        {progress.seen && !progress.done && <span style={{ color: NIGHT.dim }}> Bisher: {progress.seen}.</span>}
      </p>}
    </div>}

    <p className="mt-4 text-[13px] leading-relaxed" style={{ color: NIGHT.dim }}>{trial.hint}</p>

    <div className="mt-5 flex items-baseline justify-between gap-3 pt-4 text-[13px]" style={{ borderTop: `1px solid ${NIGHT.line}`, color: NIGHT.dim }}>
      <span>{trial.area_label}{trial.attempt > 1 ? ` · ${trial.attempt}. Versuch` : ''}</span>
      <span className="forge-number" style={{ color: trial.days_left <= 1 && !trial.pending_start ? NIGHT.rune : NIGHT.text }}>
        {trial.pending_start ? `ab ${shortDate(trial.starts_on)}` : trial.days_left === 0 ? 'letzter Tag' : `noch ${trial.days_left} ${trial.days_left === 1 ? 'Tag' : 'Tage'}`}
        <span style={{ color: NIGHT.dim }}> · bis {trial.due_weekday}, {shortDate(trial.due_on)}</span>
      </span>
    </div>
    {!trial.instant && !trial.pending_start && <p className="mt-2 text-[12px]" style={{ color: NIGHT.faint }}>
      Ein Tag zählt, sobald er um 4 Uhr früh abgeschlossen ist.
    </p>}
  </>;
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** One rune per day of the window: lit when the day counted, dark when it did not, breathing while it is open. */
function DayRunes({ days }: { days: TrialDay[] }) {
  return <div className="flex justify-between gap-1" role="list" aria-label="Tage der Prüfung">
    {days.map((day, index) => {
      const date = new Date(`${day.date}T12:00:00Z`);
      const lit = day.state === 'ok';
      const open = day.state === 'open';
      const label = { ok: 'zählt', miss: 'zählt nicht', open: 'offen', future: 'kommt noch' }[day.state];
      return <div key={day.date} role="listitem" aria-label={`${WEEKDAY[date.getUTCDay()]} ${shortDate(day.date)}: ${label}`} className="flex flex-1 flex-col items-center gap-1.5">
        <span className={`relative flex h-12 w-full max-w-[42px] items-center justify-center rounded-[10px] ${open ? 'rg-breathe' : ''}`}
          style={{
            background: lit ? 'rgba(255,154,60,0.1)' : 'rgba(156,195,255,0.04)',
            border: `1px solid ${lit ? 'rgba(255,179,92,0.45)' : open ? NIGHT.lineStrong : NIGHT.line}`,
          }}>
          <Rune index={index} size={22} color={lit ? NIGHT.rune : day.state === 'miss' ? 'rgba(214,226,245,0.2)' : open ? NIGHT.moon : 'rgba(214,226,245,0.14)'}
            glow={lit ? NIGHT.ember : undefined} />
          {day.state === 'miss' && <span aria-hidden="true" className="absolute left-2 right-2 top-1/2 h-px -rotate-[24deg]" style={{ background: 'rgba(214,226,245,0.3)' }} />}
        </span>
        <span className="text-[10.5px]" style={{ color: open ? NIGHT.text : NIGHT.faint }}>{WEEKDAY[date.getUTCDay()]}</span>
      </div>;
    })}
  </div>;
}

function CountBar({ have, need, text }: { have: number; need: number; text: string }) {
  const segments = Math.min(need, 12);
  const filled = Math.min(segments, Math.floor((have / need) * segments + 1e-9));
  return <div>
    <div className="flex gap-1">
      {Array.from({ length: segments }, (_, index) => <span key={index} className="h-2.5 flex-1 rounded-[3px]"
        style={{ background: index < filled ? `linear-gradient(90deg, #c4621f, ${NIGHT.ember})` : 'rgba(156,195,255,0.09)',
          boxShadow: index < filled ? '0 0 8px rgba(255,154,60,0.45)' : undefined }} />)}
    </div>
    <p className="forge-number mt-2 text-[15px]" style={{ color: NIGHT.text }}>{capital(text)}</p>
  </div>;
}

function Silent({ stage, lastTrial, heid }: { stage: RagnarokStage; lastTrial: RagnarokTrial | null; heid: RagnarokHeid }) {
  const missing = stage.next ? Math.max(0, stage.next - stage.xp) : 0;
  return <>
    <HeidWords heid={heid} />
    <p className="mt-5 text-[14.5px] leading-relaxed" style={{ color: NIGHT.dim }}>
      {stage.max ? 'Alle Stufen sind errichtet.'
        : <>Noch <span className="forge-number" style={{ color: NIGHT.text }}>{fmt(missing)} XP</span> bis {stage.next_name}.
          {' '}Dann ritzt Heid die {stage.next_title ? 'Titelprüfung' : 'Prüfung'} in den Stein.</>}
    </p>
    {lastTrial && <p className="mt-4 pt-4 text-[13px]" style={{ borderTop: `1px solid ${NIGHT.line}`, color: NIGHT.dim }}>
      Zuletzt: {lastTrial.task}, {lastTrial.status === 'bestanden' ? 'bestanden' : 'nicht geschafft'}.
    </p>}
  </>;
}
