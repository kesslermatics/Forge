import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLanguage } from '../i18n';
import { createChatConversation, streamChatMessage } from '../api/api';
import type { ChatAgentDetail, ChatConversation, ChatMessage, ChatStreamEvent } from '../api/api';
import { ArrowUp, Brain, Check, ChevronDown, ChevronRight, Dumbbell, Loader2, Pencil, SquarePen, Square, TrendingUp, UtensilsCrossed, X, CalendarDays } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { CoachIcon } from './nav/navIcons';
import { DIM, EMBER, EMBER_BG, EMBER_BORDER, FAINT, HOT, TEXT } from './forge/workshop';
import { FORGE_BUTTON } from './forgeSession/shared';
import { haptic } from './navigation';

const LINE = 'rgba(255,247,235,0.08)';
const PROSE = 'rgba(242,236,226,0.86)';

type ToolStep = {
    key: string;
    label: string;
    done: boolean;
    call?: number;
    kind?: 'tool' | 'thinking' | 'summary';
};

/** Questions that work well, one tap each; they are sent straight away. */
const PROMPTS = [
    { text: 'Wie war meine Woche?', icon: <CalendarDays size={17} /> },
    { text: 'Wie lief mein letztes Training?', icon: <Dumbbell size={17} /> },
    { text: 'Was kann ich heute noch essen?', icon: <UtensilsCrossed size={17} /> },
    { text: 'Wo stagniere ich gerade?', icon: <TrendingUp size={17} /> },
];

/**
 * The coach. Fire like the training it talks about, but calm: answers read as text, not bubbles,
 * and while it looks things up you see what it is doing. Every visit starts a fresh conversation.
 */
export default function ChatPage() {
    const { lang } = useLanguage();
    const [active, setActive] = useState<ChatConversation | null>(null);
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [params, setParams] = useSearchParams();
    // `?ask=` (the coach's quick menu in the tab bar) sends that question once the chat is ready.
    const pendingAsk = useRef(params.get('ask'));
    const [input, setInput] = useState('');
    const [loading, setLoading] = useState(false);
    const [initializing, setInitializing] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [toolSteps, setToolSteps] = useState<ToolStep[]>([]);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editingValue, setEditingValue] = useState('');
    const abortRef = useRef<AbortController | null>(null);
    const endRef = useRef<HTMLDivElement>(null);
    const latestAssistantRef = useRef<HTMLDivElement>(null);
    const textareaRef = useRef<HTMLTextAreaElement>(null);

    const startFresh = async () => {
        try {
            const conversation = await createChatConversation();
            setActive(conversation);
            setMessages([]);
            setToolSteps([]);
            setError(null);
        } catch (caught: unknown) {
            setError(caught instanceof Error ? caught.message : 'Neuer Chat konnte nicht erstellt werden.');
        } finally {
            setInitializing(false);
        }
    };

    useEffect(() => {
        let cancelled = false;
        createChatConversation()
            .then((conversation) => { if (!cancelled) setActive(conversation); })
            .catch((caught: unknown) => { if (!cancelled) setError(caught instanceof Error ? caught.message : 'Neuer Chat konnte nicht erstellt werden.'); })
            .finally(() => { if (!cancelled) setInitializing(false); });
        return () => { cancelled = true; };
    }, []);

    useEffect(() => {
        if (messages.at(-1)?.role === 'assistant') latestAssistantRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        else endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages, loading, toolSteps]);

    // The composer grows with its text, up to a few lines.
    const value = editingId ? editingValue : input;
    useEffect(() => {
        const area = textareaRef.current;
        if (!area) return;
        area.style.height = 'auto';
        area.style.height = `${Math.min(area.scrollHeight, 132)}px`;
    }, [value]);

    const handleStreamEvent = (event: ChatStreamEvent) => {
        if (event.type === 'tool_started' && event.tool && event.label) {
            const { tool, label, call } = event;
            setToolSteps(previous => [...previous, { key: `${tool}-${call ?? previous.length}`, label, done: false, call, kind: 'tool' }]);
        }
        if (event.type === 'thinking' && event.text) {
            const text = event.text;
            setToolSteps(previous => [...previous, { key: `thinking-${previous.length}`, label: text, done: true, kind: 'thinking' }]);
        }
        if (event.type === 'tool_finished' && event.tool) {
            setToolSteps(previous => {
                const index = [...previous].reverse().findIndex(step => step.key.startsWith(`${event.tool}-`) && !step.done);
                if (index < 0) return previous;
                const actualIndex = previous.length - 1 - index;
                return previous.map((step, stepIndex) => stepIndex === actualIndex ? { ...step, done: true } : step);
            });
        }
        if (event.type === 'summary_started') setToolSteps(previous => [...previous, { key: 'summary', label: event.label ?? 'Ich ordne die bisherigen Nachrichten ein.', done: false, kind: 'summary' }]);
        if (event.type === 'summary_finished') setToolSteps(previous => previous.map(step => step.key === 'summary' ? { ...step, done: true, label: event.label ?? step.label } : step));
        if (event.type === 'completed') {
            const assistantMessage = event.message;
            if (assistantMessage && typeof assistantMessage !== 'string') setMessages(previous => [...previous, assistantMessage]);
            if (event.conversation) setActive(event.conversation);
            haptic('success');
        }
        if (event.type === 'error') setError(typeof event.message === 'string' ? event.message : 'Der Coach konnte nicht antworten.');
    };

    const ask = async (text: string, editedMessageId?: string) => {
        const question = text.trim();
        if (!question || loading || !active) return;
        const controller = new AbortController();
        abortRef.current = controller;
        setLoading(true); setError(null); setToolSteps([]);
        setInput(''); setEditingId(null); setEditingValue('');
        if (editedMessageId) {
            // Everything after the corrected message is rebuilt.
            setMessages(previous => {
                const index = previous.findIndex((message) => message.id === editedMessageId);
                return index < 0 ? previous : [...previous.slice(0, index), { ...previous[index], content: question }];
            });
        } else setMessages(previous => [...previous, { role: 'user', content: question }]);
        try {
            await streamChatMessage(active.id, question, handleStreamEvent, controller.signal, editedMessageId);
        } catch (caught: unknown) {
            if (!(caught instanceof DOMException && caught.name === 'AbortError')) setError(caught instanceof Error ? caught.message : 'Der Coach konnte nicht antworten.');
        } finally {
            abortRef.current = null; setLoading(false); setToolSteps([]);
        }
    };

    useEffect(() => {
        const question = pendingAsk.current;
        if (initializing || !active || !question) return;
        pendingAsk.current = null;
        setParams({}, { replace: true });
        void Promise.resolve().then(() => ask(question));
    }, [initializing, active]); // eslint-disable-line react-hooks/exhaustive-deps

    const submit = (event?: FormEvent) => { event?.preventDefault(); void ask(value, editingId ?? undefined); };
    const stop = () => { abortRef.current?.abort(); };
    const beginEdit = (message: ChatMessage) => {
        if (!message.id || loading) return;
        setEditingId(message.id); setEditingValue(message.content);
        window.setTimeout(() => textareaRef.current?.focus(), 0);
    };
    const fresh = () => { if (loading) return; haptic('tap'); setInitializing(true); void startFresh(); };

    if (initializing) return <div className="flex h-[60vh] items-center justify-center"><Loader2 className="animate-spin" style={{ color: EMBER }} /></div>;

    const lastUserIndex = messages.map((message) => message.role).lastIndexOf('user');
    const canSend = Boolean(value.trim()) && !loading;

    // Fills exactly the space between top padding (1.5rem) and tab bar (4rem). The layout
    // reserves 7rem at the bottom for the tab bar, 3rem of it is taken back so the page itself never scrolls.
    return <div className="forge-anim -mb-12 flex h-[calc(100dvh-6rem)] min-h-0 flex-col overflow-hidden">
        <header className="flex shrink-0 items-center gap-3 pb-3">
            <h1 className="forge-display flex-1 text-[34px]" style={{ color: TEXT }}>Coach</h1>
            {loading
                ? <button type="button" onClick={stop} className="tap flex h-10 items-center gap-1.5 rounded-full px-4 text-[12.5px] font-semibold relative hit" style={{ color: '#fca5a5', background: 'rgba(248,113,113,0.1)' }}><Square size={11} fill="currentColor" />Stoppen</button>
                : messages.length > 0 && <button type="button" onClick={fresh} className="tap flex h-10 items-center gap-1.5 rounded-full px-4 text-[12.5px] font-semibold relative hit" style={{ color: EMBER, background: EMBER_BG }}><SquarePen size={14} />Neues Gespräch</button>}
        </header>
        {error && <div role="alert" className="mb-2 flex shrink-0 items-start gap-2 rounded-2xl px-4 py-3 text-[12.5px]" style={{ color: '#fca5a5', background: 'rgba(248,113,113,0.1)' }}><span className="flex-1">{error}</span><button type="button" onClick={() => setError(null)} aria-label="Hinweis schließen" className="tap"><X size={15} /></button></div>}

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain py-3" style={{ scrollbarGutter: 'stable' }}>
            {messages.length === 0 && !loading && <EmptyState onAsk={(text) => { haptic('tap'); void ask(text); }} />}
            {messages.map((message, index) => <div ref={message.role === 'assistant' && index === messages.length - 1 ? latestAssistantRef : undefined} key={message.id ?? `${message.role}-${message.sequence ?? index}`}>
                {message.role === 'user'
                    ? <UserMessage message={message} editable={!loading && Boolean(message.id)} showEdit={index === lastUserIndex} onEdit={beginEdit} />
                    : <CoachMessage message={message} />}
            </div>)}
            {loading && <Working steps={toolSteps} />}
            <div ref={endRef} />
        </div>

        <div className="shrink-0 pt-2">
            {editingId && <div className="mb-2 flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-[12px]" style={{ color: EMBER, background: EMBER_BG }}><span className="flex items-center gap-1.5"><Pencil size={12} />Frage korrigieren, die Antwort danach wird neu geschrieben.</span><button type="button" onClick={() => { setEditingId(null); setEditingValue(''); }} aria-label="Korrektur abbrechen" className="tap" style={{ color: DIM }}><X size={15} /></button></div>}
            <form onSubmit={submit} className="flex items-end gap-2 rounded-[22px] py-1.5 pl-4 pr-1.5" style={{ background: 'rgba(255,247,235,0.045)', border: `1px solid ${value.trim() ? EMBER_BORDER : LINE}`, transition: 'border-color 0.2s' }}>
                <textarea ref={textareaRef} value={value} rows={1} disabled={loading}
                    onChange={event => editingId ? setEditingValue(event.target.value) : setInput(event.target.value)}
                    onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && window.matchMedia('(hover: hover)').matches) { event.preventDefault(); submit(); } }}
                    placeholder={editingId ? 'Korrigierte Frage …' : 'Frag deinen Coach …'} aria-label="Nachricht an den Coach"
                    className="max-h-[132px] min-h-[40px] flex-1 resize-none bg-transparent py-2.5 text-[15px] pointer-coarse:text-[16px] leading-snug outline-none disabled:opacity-60" style={{ color: TEXT }} />
                <button type="submit" disabled={!canSend} aria-label={editingId ? 'Korrektur senden' : 'Senden'}
                    className="tap flex h-10 w-10 shrink-0 items-center justify-center rounded-full disabled:opacity-100 relative hit" style={canSend ? FORGE_BUTTON : { color: FAINT, background: 'rgba(255,247,235,0.06)' }}>
                    {editingId ? <Check size={18} /> : <ArrowUp size={19} strokeWidth={2.4} />}
                </button>
            </form>
            <p className="mt-1.5 hidden text-center text-[10.5px] sm:block" style={{ color: FAINT }}>{lang === 'de' ? 'Enter zum Senden · Shift + Enter für eine neue Zeile' : 'Enter to send · Shift + Enter for a new line'}</p>
        </div>
    </div>;
}

function EmptyState({ onAsk }: { onAsk: (text: string) => void }) {
    return <div className="flex min-h-full flex-col justify-end gap-6 pb-2">
        <div className="px-1">
            <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl" style={{ color: EMBER, background: 'radial-gradient(circle at 50% 40%, rgba(255,154,60,0.24), rgba(255,154,60,0.06))', border: `1px solid ${EMBER_BORDER}` }}><CoachIcon active size={28} /></span>
            <h2 className="text-[20px] font-semibold" style={{ color: TEXT }}>Frag deinen Coach</h2>
            <p className="mt-1.5 max-w-sm text-[13.5px] leading-relaxed" style={{ color: DIM }}>Er schaut in deine echten Trainings, Mahlzeiten und Ziele, statt allgemein zu raten.</p>
        </div>
        <div className="overflow-hidden rounded-2xl" style={{ background: 'rgba(255,247,235,0.025)', border: `1px solid ${EMBER_BORDER}` }}>
            {PROMPTS.map((prompt, index) => <button key={prompt.text} type="button" onClick={() => onAsk(prompt.text)}
                className="tap flex w-full items-center gap-3 px-4 py-3.5 text-left" style={{ borderTop: index ? `1px solid ${LINE}` : 'none' }}>
                <span style={{ color: EMBER }}>{prompt.icon}</span>
                <span className="flex-1 text-[14.5px]" style={{ color: TEXT }}>{prompt.text}</span>
                <ChevronRight size={16} style={{ color: FAINT }} />
            </button>)}
        </div>
    </div>;
}

function UserMessage({ message, editable, showEdit, onEdit }: { message: ChatMessage; editable: boolean; showEdit: boolean; onEdit: (message: ChatMessage) => void }) {
    return <div className="group flex flex-col items-end forge-anim">
        <div className="max-w-[86%] whitespace-pre-wrap rounded-[20px] rounded-br-md px-4 py-2.5 text-[14.5px] leading-relaxed" style={{ color: TEXT, background: 'rgba(255,154,60,0.13)', border: `1px solid ${EMBER_BORDER}` }}>{message.content}</div>
        {/* Touch has no hover: the last question can always be corrected, the others on hover. */}
        {editable && <button type="button" onClick={() => onEdit(message)} className={`tap mt-1 items-center gap-1 px-1 py-1 text-[11.5px] ${showEdit ? 'flex' : 'hidden group-hover:flex'}`} style={{ color: FAINT }}><Pencil size={11} />Bearbeiten</button>}
    </div>;
}

function CoachMessage({ message }: { message: ChatMessage }) {
    return <div className="forge-anim flex gap-3">
        <span className="mt-0.5 shrink-0" style={{ color: EMBER }}><CoachIcon active size={20} /></span>
        <div className="min-w-0 flex-1">
            <Markdown content={message.content} />
            <AgentDetails details={message.agent_details ?? []} />
        </div>
    </div>;
}

/** While the coach works: a breathing ember and each lookup as it happens. */
function Working({ steps }: { steps: ToolStep[] }) {
    const current = [...steps].reverse().find((step) => !step.done && step.kind !== 'thinking');
    return <div className="forge-anim flex gap-3">
        <span className="coach-ember mt-0.5 shrink-0" style={{ color: EMBER }}><CoachIcon active size={20} /></span>
        <div className="min-w-0 flex-1">
            <p className="text-[14px] font-medium" style={{ color: HOT }}>{current ? current.label : steps.length ? 'Ich fasse zusammen …' : 'Ich schaue nach …'}</p>
            {steps.length > 0 && <ol className="mt-2.5 space-y-2 border-l pl-3.5" style={{ borderColor: EMBER_BORDER }}>
                {steps.map(step => <li key={step.key} className="forge-anim flex items-start gap-2 text-[12.5px] leading-snug" style={{ color: step.done ? DIM : TEXT }}>
                    <span className="mt-0.5 shrink-0" style={{ color: step.kind === 'thinking' ? EMBER : step.done ? DIM : EMBER }}>
                        {step.kind === 'thinking' ? <Brain size={12} /> : step.done ? <Check size={12} /> : <Loader2 size={12} className="animate-spin" />}
                    </span>
                    <div className="min-w-0 flex-1">{step.kind === 'thinking' || step.kind === 'summary' ? <Markdown content={step.label} compact /> : step.label}</div>
                </li>)}
            </ol>}
        </div>
    </div>;
}

const PROSE_CLASS = '[&_p]:my-1.5 [&_strong]:font-semibold [&_strong]:text-[#ffd38f] [&_ul]:my-1.5 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-1.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:my-0.5 [&_li::marker]:text-[#ff9a3c] [&_hr]:my-4 [&_hr]:border-t [&_hr]:border-[rgba(255,154,60,0.2)] [&_h1]:mt-4 [&_h1]:mb-1.5 [&_h1]:text-[16px] [&_h1]:font-semibold [&_h1]:text-[#f2ece0] [&_h2]:mt-4 [&_h2]:mb-1.5 [&_h2]:text-[15px] [&_h2]:font-semibold [&_h2]:text-[#f2ece0] [&_h3]:mt-3 [&_h3]:mb-1 [&_h3]:font-semibold [&_h3]:text-[#f2ece0] [&_a]:text-[#ffb35c] [&_a]:underline [&_code]:break-words [&_code]:rounded [&_code]:bg-[rgba(255,247,235,0.07)] [&_code]:px-1 [&_table]:my-3 [&_table]:w-full [&_table]:border-collapse [&_th]:border-b [&_th]:border-[rgba(255,154,60,0.25)] [&_th]:px-2 [&_th]:py-1.5 [&_th]:text-left [&_th]:font-semibold [&_th]:text-[#f2ece0] [&_td]:border-b [&_td]:border-[rgba(255,247,235,0.07)] [&_td]:px-2 [&_td]:py-1.5 [&_td]:align-top [&_td]:tabular-nums';

function Markdown({ content, compact = false }: { content: string; compact?: boolean }) {
    return <div className={`${compact ? 'text-[12.5px] leading-snug [&_p]:my-0.5' : 'text-[15px] leading-relaxed'} ${PROSE_CLASS}`} style={{ color: compact ? undefined : PROSE }}>
        <div className={compact ? '' : 'overflow-x-auto'}><ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown></div>
    </div>;
}

function AgentDetails({ details }: { details: ChatAgentDetail[] }) {
    if (!details.length) return null;
    const lookups = details.filter((detail) => detail.type === 'tool').length;
    return <details className="group/details mt-3">
        <summary className="tap inline-flex cursor-pointer list-none items-center gap-1.5 rounded-full py-1 text-[12px]" style={{ color: FAINT }}>
            <Brain size={13} />{lookups ? `${lookups} ${lookups === 1 ? 'Nachschlag' : 'Nachschläge'}` : 'Gedanken'}<ChevronDown size={13} className="transition-transform group-open/details:rotate-180" />
        </summary>
        <ol className="mt-2 space-y-2 border-l pl-3.5" style={{ borderColor: LINE }}>
            {details.map((detail, index) => <li key={`${detail.type}-${detail.call ?? index}-${index}`} className="flex items-start gap-2 text-[12.5px] leading-snug" style={{ color: DIM }}>
                <span className="mt-0.5 shrink-0" style={{ color: detail.type === 'thinking' ? EMBER : DIM }}>{detail.type === 'thinking' ? <Brain size={12} /> : <Check size={12} />}</span>
                <div className="min-w-0 flex-1">{detail.type === 'tool' ? detail.label : <Markdown content={detail.text ?? detail.label ?? ''} compact />}</div>
            </li>)}
        </ol>
    </details>;
}
