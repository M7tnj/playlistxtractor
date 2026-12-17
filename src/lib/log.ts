/**
 * Full activity log (spec 7.3): every external call with status + latency,
 * with any secret-shaped string redacted before it is stored or shown.
 */
import { create } from 'zustand';
import type { LogEvent } from '../types';

const MAX_EVENTS = 400;

/** Mask anything that looks like a key/token before it is stored or shown. */
export function redactSecrets(text: string): string {
  let out = text.replace(/\b([A-Za-z0-9_-]{32,})\b/g, (m) => m.slice(0, 4) + '***');
  out = out.replace(/(api[_-]?key|key|token|secret|access[_-]?token)([=:]\s*)([A-Za-z0-9_.-]{4,})/gi, (_m, a, b) => `${a}${b}***`);
  out = out.replace(/(token|key|api_key|api-key)=([A-Za-z0-9_-]{8,})/gi, (_m, a) => `${a}=***`);
  return out;
}

interface LogStore {
  events: LogEvent[];
  open: boolean;
  push: (e: Omit<LogEvent, 'ts'>) => void;
  setOpen: (open: boolean) => void;
  clear: () => void;
}

export const useLog = create<LogStore>((set) => ({
  events: [],
  open: false,
  push: (e) =>
    set((s) => ({
      events: [
        ...s.events.slice(-(MAX_EVENTS - 1)),
        {
          ...e,
          message: redactSecrets(e.message),
          ts: Date.now(),
          level: e.level === 'secret' ? 'secret' : e.level,
        },
      ],
    })),
  setOpen: (open) => set({ open }),
  clear: () => set({ events: [] }),
}));

export function logInfo(scope: string, message: string, extra?: Partial<LogEvent>): void {
  useLog.getState().push({ level: 'info', scope, message, ...extra });
}
export function logWarn(scope: string, message: string, extra?: Partial<LogEvent>): void {
  useLog.getState().push({ level: 'warn', scope, message, ...extra });
}
export function logError(scope: string, message: string, extra?: Partial<LogEvent>): void {
  useLog.getState().push({ level: 'error', scope, message, ...extra });
}
