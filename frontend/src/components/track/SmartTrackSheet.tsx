import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ImagePlus, Loader2, Minus, Plus, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import ForgeSheet from '../ForgeSheet';
import {
    getSmartTrackSettings, streamSmartTrack, updateSmartTrackSettings,
    type SmartTrackEvent, type SmartTrackItem, type SmartTrackSettings,
} from '../../api/api';
import { haptic } from '../navigation';
import { recognitionFrom, type Recognition } from './basketStore';
import { BORDER, DIM, FAINT, GOLD_METAL, ON_GOLD, SAND, TEXT, fmt, fmtAmount, photoToDataUrl } from './trackUtils';

interface Props {
    /** JPEG data URL of a meal photo: the sheet shows it with a field for extra context before the analysis. */
    photo?: string;
    /** A recipe from Crave: its ingredient lines are recognised right away, under the recipe's name. */
    recipe?: { title: string; text: string };
    /** Everything is recognised: the foods go into the meal's list for a check. Nothing is tracked here. */
    onRecognized: (result: Recognition) => void;
    onClose: () => void;
}

type ItemResult = Extract<SmartTrackEvent, { type: 'item' }>;
type Phase = 'input' | 'running' | 'done';

/** Results arrive in bursts; a short beat between them lets the list visibly fill. */
const REVEAL_MS = 110;
/** The finished list stays a moment before the sheet hands over to the meal's list. */
const HANDOVER_MS = 500;
const SAVE_DELAY_MS = 600;
const MAX_TEXT = 4000;
const DEFAULT_SETTINGS: SmartTrackSettings = { weigh_state: 'raw', min_kcal: 0 };
/** The kcal floor in steps the stepper walks through; 0 keeps everything. */
const MIN_KCAL_STEPS = [0, 5, 10, 15, 20, 25, 30, 40, 50, 75, 100];
const PLACEHOLDER = 'z. B. eine Mozzarella, 200 g Tomaten, halbe Dose Mais und eine Butterbrezel. Oder füg die Zutaten eines Rezepts ein.';
const PHOTO_PLACEHOLDER = 'Optional: was das Foto nicht zeigt, z. B. „mit 1 EL Öl gebraten, Reis waren 250 g, Cola Zero“';
const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
const errorText = (caught: unknown, fallback: string) => caught instanceof Error ? caught.message : fallback;

const WEIGH_LABEL: Record<SmartTrackSettings['weigh_state'], string> = { raw: 'Roh gewogen', cooked: 'Gekocht gewogen' };

function stepIndex(value: number): number {
    const index = MIN_KCAL_STEPS.findIndex((step) => step >= value);
    return index === -1 ? MIN_KCAL_STEPS.length - 1 : index;
}

function pendingAmount(item: SmartTrackItem): string {
    if (item.portion && item.count) {
        const word = item.portion === 'packung' ? (item.count > 1 ? 'Packungen' : 'Packung') : (item.count > 1 ? 'Portionen' : 'Portion');
        return `${item.count === 0.5 ? '½' : fmtAmount(item.count)} ${word}`;
    }
    return item.amount == null ? '' : `${fmtAmount(item.amount)} ${item.unit}`;
}

/**
 * Free-text or photo tracking: the input is split into foods and each one is matched to a product with an
 * amount. The result goes into the meal's list (the one filled by swiping), where it is checked and tracked.
 */
export default function SmartTrackSheet({ photo, recipe, onRecognized, onClose }: Props) {
    const photoMode = Boolean(photo);
    const [image, setImage] = useState<string | null>(photo ?? null);
    const [phase, setPhase] = useState<Phase>('input');
    const [text, setText] = useState(recipe?.text ?? '');
    const autoStarted = useRef(false);
    const [parsed, setParsed] = useState<SmartTrackItem[] | null>(null);
    const [results, setResults] = useState<Map<number, ItemResult>>(() => new Map());
    const [error, setError] = useState<string | null>(null);
    const [settings, setSettings] = useState<SmartTrackSettings | null>(null);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const controllerRef = useRef<AbortController | null>(null);
    const queueRef = useRef<SmartTrackEvent[]>([]);
    const pumpingRef = useRef(false);
    const closedRef = useRef(false);
    const parsedRef = useRef<SmartTrackItem[] | null>(null);
    const resultsRef = useRef<Map<number, ItemResult>>(new Map());
    const minKcalRef = useRef(0);
    const recognitionRef = useRef<Recognition | null>(null);
    const finishedRef = useRef(false);
    const handoverTimer = useRef(0);
    const textRef = useRef<HTMLTextAreaElement>(null);
    const fileRef = useRef<HTMLInputElement>(null);
    // Settings are saved shortly after the last change, one request after the other.
    const pendingSave = useRef<SmartTrackSettings | null>(null);
    const saveTimer = useRef(0);
    const saveChain = useRef<Promise<unknown>>(Promise.resolve());
    const savedSettings = useRef<SmartTrackSettings | null>(null);
    // Parent callbacks change identity on every render; the ref keeps the hand-over timer current.
    const onRecognizedRef = useRef(onRecognized);
    useEffect(() => { onRecognizedRef.current = onRecognized; }, [onRecognized]);

    // The cleanup also runs once in StrictMode, so the flag is reset on every mount.
    useEffect(() => {
        closedRef.current = false;
        return () => {
            closedRef.current = true;
            controllerRef.current?.abort();
            window.clearTimeout(handoverTimer.current);
            window.clearTimeout(saveTimer.current);
            // A setting changed just before closing is still saved.
            const pending = pendingSave.current;
            pendingSave.current = null;
            if (pending) void saveChain.current.then(() => updateSmartTrackSettings(pending)).catch(() => undefined);
        };
    }, []);

    useEffect(() => {
        let active = true;
        getSmartTrackSettings()
            .then((value) => { if (active) { savedSettings.current = value; setSettings(value); } })
            .catch(() => { if (active) setSettings(DEFAULT_SETTINGS); });
        return () => { active = false; };
    }, []);

    /** Sends a pending change now; resolves once every change so far is stored (or failed). */
    const flushSettings = (): Promise<unknown> => {
        window.clearTimeout(saveTimer.current);
        const next = pendingSave.current;
        pendingSave.current = null;
        if (next) {
            saveChain.current = saveChain.current.then(() => updateSmartTrackSettings(next)).then((saved) => {
                savedSettings.current = saved;
            }).catch((caught: unknown) => {
                if (closedRef.current) return;
                // Put the last stored value back unless the user has changed it again meanwhile.
                if (!pendingSave.current && savedSettings.current) setSettings(savedSettings.current);
                setError(errorText(caught, 'Einstellung konnte nicht gespeichert werden.'));
            });
        }
        return saveChain.current;
    };

    const changeSettings = (next: SmartTrackSettings) => {
        haptic('tap');
        setSettings(next);
        pendingSave.current = next;
        window.clearTimeout(saveTimer.current);
        saveTimer.current = window.setTimeout(() => void flushSettings(), SAVE_DELAY_MS);
    };

    const handOver = () => {
        const recognition = recognitionRef.current;
        if (!recognition) return;
        recognitionRef.current = null;
        window.clearTimeout(handoverTimer.current);
        onRecognizedRef.current(recognition);
    };

    const finish = () => {
        const items = parsedRef.current;
        if (!items || finishedRef.current || closedRef.current) return;
        finishedRef.current = true;
        recognitionRef.current = recognitionFrom(items, resultsRef.current, minKcalRef.current);
        setPhase('done');
        haptic('success');
        handoverTimer.current = window.setTimeout(handOver, HANDOVER_MS);
    };

    const apply = (event: SmartTrackEvent) => {
        if (event.type === 'parsed') {
            parsedRef.current = event.items;
            minKcalRef.current = event.min_kcal;
            setParsed(event.items);
        } else if (event.type === 'item') {
            resultsRef.current = new Map(resultsRef.current).set(event.index, event);
            setResults(resultsRef.current);
        } else if (event.type === 'done') {
            finish();
        } else if (parsedRef.current) {
            // Broke off midway: what is recognised goes into the list, the rest can be searched by hand.
            finish();
        } else {
            setError(event.message);
            setPhase('input');
        }
    };

    // Results may arrive faster than they can be seen; reveal them one by one.
    const pump = async () => {
        if (pumpingRef.current) return;
        pumpingRef.current = true;
        while (queueRef.current.length && !closedRef.current) {
            const event = queueRef.current.shift()!;
            apply(event);
            if (event.type === 'item') await sleep(REVEAL_MS);
        }
        pumpingRef.current = false;
    };

    const start = async () => {
        const value = text.trim();
        if (phase !== 'input' || (photoMode ? !image : value.length < 2)) return;
        const controller = new AbortController();
        controllerRef.current = controller;
        queueRef.current = [];
        parsedRef.current = null;
        resultsRef.current = new Map();
        recognitionRef.current = null;
        finishedRef.current = false;
        minKcalRef.current = settings?.min_kcal ?? 0;
        setParsed(null); setResults(resultsRef.current); setError(null); setPhase('running'); setSettingsOpen(false);
        haptic('tap');
        // The server reads the settings with the request: a just changed one must be stored first.
        await flushSettings();
        const push = (event: SmartTrackEvent) => { queueRef.current.push(event); void pump(); };
        try {
            const request = photoMode && image ? { image, text: value.length >= 2 ? value : undefined } : { text: value };
            await streamSmartTrack(request, push, controller.signal);
            // A stream that ends without its last event still hands over what it has.
            push({ type: 'done' });
        } catch (caught: unknown) {
            if (controller.signal.aborted) return;
            push({ type: 'error', message: errorText(caught, photoMode ? 'Das Foto konnte nicht verarbeitet werden.' : 'Der Text konnte nicht verarbeitet werden.') });
        }
    };

    const replacePhoto = async (file: File | undefined) => {
        if (!file) return;
        try { setImage(await photoToDataUrl(file)); setError(null); haptic('tap'); }
        catch (caught: unknown) { setError(errorText(caught, 'Das Foto konnte nicht gelesen werden.')); }
    };

    // A recipe starts as soon as the settings are there (the floor applies to it as well).
    useEffect(() => {
        if (!recipe || !settings) return;
        const timer = window.setTimeout(() => {
            if (autoStarted.current) return;
            autoStarted.current = true;
            void start();
        }, 0);
        return () => window.clearTimeout(timer);
    }, [recipe, settings]); // eslint-disable-line react-hooks/exhaustive-deps

    // Closing the finished sheet does not throw the result away.
    const close = () => { if (recognitionRef.current) handOver(); else onClose(); };

    const current = settings ?? DEFAULT_SETTINGS;
    const minKcalIndex = stepIndex(current.min_kcal);
    const stepMinKcal = (direction: 1 | -1) => {
        const next = MIN_KCAL_STEPS[Math.min(MIN_KCAL_STEPS.length - 1, Math.max(0, minKcalIndex + direction))];
        if (next !== current.min_kcal) changeSettings({ ...current, min_kcal: next });
    };
    const settingsSummary = `${WEIGH_LABEL[current.weigh_state]}${current.min_kcal ? ` · unter ${current.min_kcal} kcal weg` : ''}`;

    const settingsPanel = <div className="mt-4 overflow-hidden rounded-2xl" style={{ background: 'rgba(255,247,235,0.03)', border: `1px solid ${BORDER}` }}>
        <button type="button" onClick={() => { haptic('tap'); setSettingsOpen((open) => !open); }} aria-expanded={settingsOpen}
            className="tap flex h-11 w-full items-center gap-2 px-3.5 text-left">
            <SlidersHorizontal size={14} style={{ color: SAND }} />
            <span className="flex-1 text-[12.5px] font-semibold" style={{ color: TEXT }}>Einstellungen</span>
            {settings && !settingsOpen && <span className="truncate text-[11.5px]" style={{ color: DIM }}>{settingsSummary}</span>}
            <ChevronDown size={15} className="shrink-0" style={{ color: DIM, transform: settingsOpen ? 'rotate(180deg)' : undefined, transition: 'transform 0.2s' }} />
        </button>
        {settingsOpen && <div className="forge-expand px-3.5 pb-3.5">
            <p className="text-[12px] font-medium" style={{ color: TEXT }}>Grammangaben bei Reis, Nudeln, Kartoffeln, Fleisch & Co.</p>
            <p className="mt-0.5 text-[11px] leading-snug" style={{ color: DIM }}>Gilt, wenn du keinen Zustand dazuschreibst. „200 g Reis gekocht“ geht immer vor.</p>
            <div className="mt-2.5 grid grid-cols-2 gap-1 rounded-xl p-1" role="radiogroup" aria-label="Standard-Zustand" style={{ background: 'rgba(0,0,0,0.2)' }}>
                {(['raw', 'cooked'] as const).map((value) => {
                    const active = current.weigh_state === value;
                    return <button key={value} type="button" role="radio" aria-checked={active} disabled={!settings}
                        onClick={() => { if (!active) changeSettings({ ...current, weigh_state: value }); }}
                        className="tap h-10 rounded-lg text-[12.5px] font-semibold disabled:opacity-40"
                        style={active ? { color: ON_GOLD, background: GOLD_METAL } : { color: DIM }}>{WEIGH_LABEL[value]}</button>;
                })}
            </div>

            <div className="mt-4 pt-3.5" style={{ borderTop: '1px solid rgba(255,247,235,0.06)' }}>
                <div className="flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                        <p className="text-[12px] font-medium" style={{ color: TEXT }}>Kleinigkeiten weglassen</p>
                        <p className="mt-0.5 text-[11px] leading-snug" style={{ color: DIM }}>
                            Was darunter liegt, kommt nicht in die Liste, z. B. Salz, Gewürze und Wasser aus einem Rezept. Du siehst es dort und kannst es doch hinzufügen.
                        </p>
                    </div>
                    <div className="flex shrink-0 items-center rounded-xl" style={{ background: 'rgba(0,0,0,0.2)' }}>
                        <button type="button" onClick={() => stepMinKcal(-1)} disabled={!settings || minKcalIndex === 0} aria-label="Grenze senken"
                            className="tap flex h-10 w-10 items-center justify-center rounded-xl disabled:opacity-25" style={{ color: SAND }}><Minus size={15} /></button>
                        <span className="w-[58px] text-center text-[13px] font-semibold tabular-nums" style={{ color: current.min_kcal ? TEXT : DIM }} aria-live="polite">
                            {current.min_kcal ? `${current.min_kcal} kcal` : 'Aus'}
                        </span>
                        <button type="button" onClick={() => stepMinKcal(1)} disabled={!settings || minKcalIndex === MIN_KCAL_STEPS.length - 1} aria-label="Grenze erhöhen"
                            className="tap flex h-10 w-10 items-center justify-center rounded-xl disabled:opacity-25" style={{ color: SAND }}><Plus size={15} /></button>
                    </div>
                </div>
            </div>
        </div>}
    </div>;

    const marker = (result: ItemResult | undefined) => {
        const base = 'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold';
        if (!result) return <span className={base} style={{ color: SAND, background: 'rgba(239,192,98,0.08)' }}><Loader2 size={13} className="animate-spin" /></span>;
        if (result.skipped) return <span className={base} style={{ color: FAINT, background: 'rgba(255,247,235,0.05)' }}><Minus size={13} /></span>;
        if (result.status === 'found') return <span className={`${base} track-add-pop`} style={{ color: ON_GOLD, background: GOLD_METAL }}><Check size={14} strokeWidth={2.6} /></span>;
        if (result.status === 'unsure' || result.status === 'open') return <span className={base} style={{ color: SAND, background: 'rgba(239,192,98,0.14)' }}>?</span>;
        return <span className={base} style={{ color: '#fca5a5', background: 'rgba(248,113,113,0.12)' }}>!</span>;
    };

    const status = (item: SmartTrackItem, result: ItemResult | undefined) => {
        if (!result) return <span style={{ color: FAINT }}>{pendingAmount(item)}</span>;
        if (result.skipped) return <span style={{ color: FAINT }}>{fmt(result.kcal, 1)} kcal · weg</span>;
        if (result.status === 'found') {
            const option = result.alternatives[0];
            return <span className="tabular-nums" style={{ color: DIM }}>{fmtAmount(result.amount)} {option?.unit ?? item.unit} · {fmt(result.kcal)} kcal</span>;
        }
        if (result.status === 'unsure' || result.status === 'open') return <span style={{ color: SAND }}>prüfen</span>;
        return <span style={{ color: '#fca5a5' }}>nicht gefunden</span>;
    };

    const running = phase === 'running';
    const resolved = parsed ? parsed.filter((item) => results.has(item.index)).length : 0;
    const textField = (placeholder: string, rows: number) => <textarea ref={textRef} value={text} onChange={(event) => setText(event.target.value)} rows={rows} autoFocus={!photoMode} maxLength={MAX_TEXT}
        placeholder={placeholder} aria-label={photoMode ? 'Ergänzungen zum Foto' : 'Was hast du gegessen?'}
        onKeyDown={(event) => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); void start(); } }}
        className="mt-3 w-full resize-none rounded-2xl p-3.5 text-[16px] leading-snug outline-none"
        style={{ color: TEXT, background: 'rgba(255,247,235,0.05)', border: `1px solid ${text ? `${SAND}66` : BORDER}`, transition: 'border-color 0.2s' }} />;
    const title = recipe ? recipe.title : photoMode ? 'Mahlzeit per Foto' : 'Mit Text tracken';

    return <ForgeSheet tone="fuel" label={title} onClose={close}>
        <div className="p-1">
            <div className="flex items-start justify-between gap-3">
                <div>
                    <h2 className="flex items-start gap-2 text-[18px] font-semibold leading-snug" style={{ color: TEXT }}><Sparkles size={17} className="mt-1 shrink-0" style={{ color: SAND }} />{title}</h2>
                    <p className="mt-0.5 text-[12px] leading-snug" style={{ color: DIM }}>
                        {recipe ? 'Rezept aus Crave.' : photoMode ? 'Ich erkenne die Bestandteile und schätze die Mengen.' : 'Schreib, was du gegessen hast. Mengen darfst du schätzen lassen.'} Bevor etwas getrackt wird, prüfst du alles in der Liste.
                    </p>
                </div>
                <button type="button" onClick={close} aria-label="Schließen" className="tap flex h-10 w-10 shrink-0 items-center justify-center rounded-full" style={{ color: DIM, background: 'rgba(255,247,235,0.05)' }}><X size={18} /></button>
            </div>
            {image && <div className="relative mt-4">
                <img src={image} alt="Dein Foto" className={`w-full rounded-2xl object-cover ${phase === 'input' ? 'h-52' : 'h-36'}`} style={{ border: `1px solid ${BORDER}`, transition: 'height 0.3s' }} />
                {phase === 'input' && <button type="button" onClick={() => fileRef.current?.click()}
                    className="tap absolute bottom-2 right-2 flex h-9 items-center gap-1.5 rounded-xl px-3 text-[12px] font-semibold"
                    style={{ color: TEXT, background: 'rgba(22,19,15,0.78)', border: `1px solid ${BORDER}`, backdropFilter: 'blur(6px)' }}><ImagePlus size={14} />Anderes Foto</button>}
            </div>}
            {photoMode && <input ref={fileRef} type="file" accept="image/*" className="hidden" aria-hidden="true" tabIndex={-1}
                onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; void replacePhoto(file); }} />}

            {phase === 'input' && <div>
                {settingsPanel}
                {textField(photoMode ? PHOTO_PLACEHOLDER : PLACEHOLDER, photoMode ? 3 : 5)}
                {error && <p className="mt-3 rounded-xl px-3 py-2.5 text-[12px]" style={{ color: '#fca5a5', background: 'rgba(248,113,113,0.1)' }}>{error}</p>}
                <button type="button" onClick={() => void start()} disabled={!settings || (photoMode ? !image : text.trim().length < 2)} className="btn-forge mt-3 h-12 w-full text-[14px]">
                    <Sparkles size={16} />{photoMode ? 'Analysieren' : 'Erkennen'}
                </button>
            </div>}

            {phase !== 'input' && <>
                <div className="mt-4 flex items-baseline justify-between px-1">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em]" style={{ color: phase === 'done' ? SAND : DIM }}>
                        {phase === 'done' ? 'Ab in die Liste' : !parsed ? (photoMode ? 'Ich schaue mir das Foto an…' : 'Ich lese deinen Text…') : 'Ich suche die Produkte…'}
                    </p>
                    {parsed && <p className="text-[12px] tabular-nums" style={{ color: DIM }}>{resolved} / {parsed.length}</p>}
                </div>
                {running && !parsed && <div className="mt-2 space-y-1.5">{[0, 1, 2].map((item) => <div key={item} className="forge-skeleton h-11 rounded-xl" />)}</div>}
                {parsed && <ul className="mt-2 space-y-1">{parsed.map((item) => {
                    const result = results.get(item.index);
                    return <li key={item.index} className="forge-msg-in flex min-h-11 items-center gap-3 rounded-xl px-2.5 py-1.5"
                        style={{ background: 'rgba(255,247,235,0.03)', opacity: result?.skipped ? 0.6 : 1, transition: 'opacity 0.3s' }}>
                        {marker(result)}
                        <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium" style={{ color: TEXT }}>{item.name}</span>
                        <span className="shrink-0 text-[11.5px]">{status(item, result)}</span>
                    </li>;
                })}</ul>}
            </>}
        </div>
    </ForgeSheet>;
}
