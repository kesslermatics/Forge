export type TabId = 'home' | 'plan' | 'game' | 'coach' | 'fuel';

export interface TabDef {
  id: TabId;
  label: string;
  root: string;
  /** The mood of the area: fire for training, gold for nutrition, night blue for the game. */
  color: string;
  owns: (path: string) => boolean;
}

const under = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);

export const TABS: TabDef[] = [
  // Home also holds the progress photos (they have no tab of their own) and, while it runs, the
  // session itself (BottomNav decides that, the path alone does not tell a running session apart).
  { id: 'home', label: 'Home', root: '/dashboard', color: '#ff9a3c', owns: (path) => under(path, '/dashboard') || under(path, '/settings') || under(path, '/forge/progress') },
  { id: 'plan', label: 'Plan', root: '/forge', color: '#ff8a2a', owns: (path) => under(path, '/forge') && !under(path, '/forge/progress') },
  // Ragnarök sits in the middle as a raised emblem; everyone sees the tab, only the allowlist sees the game.
  { id: 'game', label: 'Ragnarök', root: '/ragnarok', color: '#9cc3ff', owns: (path) => under(path, '/ragnarok') },
  { id: 'coach', label: 'Coach', root: '/chat', color: '#ffbf73', owns: (path) => under(path, '/chat') },
  { id: 'fuel', label: 'Ernährung', root: '/nutrition/track', color: '#efc062', owns: (path) => under(path, '/nutrition') },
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
