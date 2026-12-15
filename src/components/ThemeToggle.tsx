import { Monitor, Moon, Sun } from 'lucide-react';
import { usePrefs, type ThemePref } from '../prefs/PrefsProvider';

const OPTIONS: { value: ThemePref; label: string; Icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'dark', label: 'Dark', Icon: Moon },
  { value: 'system', label: 'System', Icon: Monitor },
];

export function ThemeToggle() {
  const { theme, setTheme } = usePrefs();
  return (
    <div role="group" aria-label="Colour theme" className="inline-flex rounded-lg border border-border bg-surface p-0.5">
      {OPTIONS.map(({ value, label, Icon }) => (
        <button
          key={value}
          type="button"
          aria-pressed={theme === value}
          onClick={() => setTheme(value)}
          className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm ${
            theme === value ? 'bg-accent text-on-accent' : 'text-muted hover:text-text'
          }`}
        >
          <Icon size={16} aria-hidden="true" />
          <span className="max-sm:sr-only">{label}</span>
        </button>
      ))}
    </div>
  );
}
