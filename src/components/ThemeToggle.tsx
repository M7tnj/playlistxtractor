import { useEffect, useState } from 'react';
import { useSettings } from '../settings/settingsStore';
import { IconMonitor, IconMoon, IconSun } from './Icons';

const ORDER = ['system', 'light', 'dark'] as const;
const LABEL = { system: 'System', light: 'Light', dark: 'Dark' } as const;

/** Theme toggle cycling System → Light → Dark (spec 5.1). */
export function ThemeToggle() {
  const theme = useSettings((s) => s.settings.theme);
  const setTheme = useSettings((s) => s.setTheme);
  const [idx, setIdx] = useState(ORDER.indexOf(theme));

  useEffect(() => setIdx(ORDER.indexOf(theme)), [theme]);

  const cycle = () => {
    const next = ORDER[(idx + 1) % ORDER.length];
    setIdx(ORDER.indexOf(next));
    setTheme(next);
  };

  return (
    <button
      onClick={cycle}
      title={`Theme: ${LABEL[ORDER[idx]]} (click to change)`}
      aria-label={`Theme: ${LABEL[ORDER[idx]]}. Activate to switch theme.`}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
    >
      {ORDER[idx] === 'system' ? <IconMonitor size={16} /> : ORDER[idx] === 'light' ? <IconSun size={16} /> : <IconMoon size={16} />}
      <span className="small">{LABEL[ORDER[idx]]}</span>
    </button>
  );
}
