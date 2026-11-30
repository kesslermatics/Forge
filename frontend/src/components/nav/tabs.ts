export type TabId = 'home' | 'plan' | 'coach' | 'fuel' | 'progress';

export interface TabDef {
  id: TabId;
  label: string;
  root: string;
  /** The mood of the area: fire for training, gold for nutrition, steel for progress. */
  color: string;
  owns: (path: string) => boolean;
}

const under = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);

export const TABS: TabDef[] = [
  { id: 'home', label: 'Home', root: '/dashboard', color: '#ff9a3c', owns: (path) => under(path, '/dashboard') || under(path, '/settings') },
  { id: 'plan', label: 'Plan', root: '/forge', color: '#ff8a2a', owns: (path) => under(path, '/forge') && !under(path, '/forge/progress') },
  { id: 'coach', label: 'Coach', root: '/chat', color: '#ffbf73', owns: (path) => under(path, '/chat') },
  { id: 'fuel', label: 'Ernährung', root: '/nutrition/track', color: '#efc062', owns: (path) => under(path, '/nutrition') },
  { id: 'progress', label: 'Progress', root: '/forge/progress', color: '#c3ccd2', owns: (path) => under(path, '/forge/progress') },
];

export const tabOf = (path: string) => TABS.find((tab) => tab.owns(path)) ?? null;

/** Pages a tab should not reopen later: a finished session, half-done editors. */
const transient = (path: string) => under(path, '/forge/session') || /\/(new|edit)$/.test(path);

const MEMORY_KEY = 'forge-tab-memory';
function readMemory(): Partial<Record<TabId, string>> {
  try { return JSON.parse(sessionStorage.getItem(MEMORY_KEY) ?? '{}') as Partial<Record<TabId, string>>; } catch { return {}; }
}

/** Remember where you were in a tab, so coming back lands there again (for as long as the app runs). */
export function rememberPath(path: string) {
  const tab = tabOf(path);
  if (!tab || transient(path)) return;
  const memory = readMemory();
  memory[tab.id] = path;
  try { sessionStorage.setItem(MEMORY_KEY, JSON.stringify(memory)); } catch { /* private mode */ }
}

export const rememberedPath = (tab: TabDef) => readMemory()[tab.id] ?? tab.root;

/**
 * Switching tabs shows the page at once: the entrance fade of a page (from transparent) reads as the
 * screen dimming for half a second. A tab press marks the next page changes as a switch.
 */
let switchedAt = 0;
export const markTabSwitch = () => { switchedAt = Date.now(); };
export const isTabSwitch = () => Date.now() - switchedAt < 400;
