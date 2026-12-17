/**
 * User settings + API keys (spec 3.3, 7.2).
 * Keys live ONLY in this visitor's localStorage. They are never committed,
 * never bundled, never printed to the log, and only sent to the API's own
 * HTTPS endpoint by the connector that needs them.
 */
import { create } from 'zustand';

const SETTINGS_KEY = 'snaptrack.settings.v1';
const KEYS_KEY = 'snaptrack.keys.v1';

export type Bitrate = 128 | 192 | 320;
export type ThemeChoice = 'system' | 'light' | 'dark';

export interface Settings {
  theme: ThemeChoice;
  bitrate: Bitrate;
  /** connector id -> enabled; disabled connectors are simply not searched */
  enabledSources: Record<string, boolean>;
  /** self-hosted proxy base for non-CORS APIs (default: none, opt-in) */
  proxyUrl: string;
}

const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  bitrate: 320,
  enabledSources: {},
  proxyUrl: '',
};

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function loadKeys(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(KEYS_KEY) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

interface SettingsStore {
  settings: Settings;
  keys: Record<string, string>;
  setTheme: (t: ThemeChoice) => void;
  setBitrate: (b: Bitrate) => void;
  setSourceEnabled: (id: string, enabled: boolean) => void;
  setProxyUrl: (url: string) => void;
  setKey: (connectorId: string, value: string) => void;
  clearKey: (connectorId: string) => void;
}

function persist(settings: Settings, keys: Record<string, string>): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    localStorage.setItem(KEYS_KEY, JSON.stringify(keys));
  } catch {
    /* storage unavailable */
  }
}

export const useSettings = create<SettingsStore>((set, get) => ({
  settings: loadSettings(),
  keys: loadKeys(),
  setTheme: (theme) => {
    set((s) => ({ settings: { ...s.settings, theme } }));
    persist(get().settings, get().keys);
  },
  setBitrate: (bitrate) => {
    set((s) => ({ settings: { ...s.settings, bitrate } }));
    persist(get().settings, get().keys);
  },
  setSourceEnabled: (id, enabled) => {
    set((s) => ({
      settings: { ...s.settings, enabledSources: { ...s.settings.enabledSources, [id]: enabled } },
    }));
    persist(get().settings, get().keys);
  },
  setProxyUrl: (proxyUrl) => {
    set((s) => ({ settings: { ...s.settings, proxyUrl } }));
    persist(get().settings, get().keys);
  },
  setKey: (connectorId, value) => {
    set((s) => ({ keys: { ...s.keys, [connectorId]: value } }));
    persist(get().settings, get().keys);
  },
  clearKey: (connectorId) => {
    set((s) => {
      const keys = { ...s.keys };
      delete keys[connectorId];
      return { keys };
    });
    persist(get().settings, get().keys);
  },
}));

/** Read a key for a connector — only ever called by that connector itself. */
export function getKey(connectorId: string): string | undefined {
  const k = useSettings.getState().keys[connectorId];
  return k && k.trim().length > 0 ? k.trim() : undefined;
}

export function isSourceEnabled(id: string): boolean {
  return useSettings.getState().settings.enabledSources[id] !== false;
}
