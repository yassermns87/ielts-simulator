import { NavLink, Outlet } from 'react-router';
import { Logo } from './Logo';
import { ThemeToggle } from './ThemeToggle';
import { usePrefs } from '../prefs/PrefsProvider';

const navClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-md px-3 py-2 text-sm ${isActive ? 'bg-accent-soft font-bold text-text' : 'text-muted hover:text-text'}`;

/** Site frame for every page except the exam screen, which runs full screen. */
export function AppLayout() {
  const { explanationLang, setExplanationLang } = usePrefs();
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:bg-surface focus:p-2">
        Skip to content
      </a>
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <NavLink to="/" aria-label="Hall 40, home">
            <Logo />
          </NavLink>
          <nav aria-label="Main" className="order-last flex w-full gap-1 overflow-x-auto md:order-none md:w-auto">
            <NavLink to="/" end className={navClass}>Tests</NavLink>
            <NavLink to="/history" className={navClass}>History</NavLink>
            <NavLink to="/review" className={navClass}>Content review</NavLink>
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <label className="flex items-center gap-2 text-sm text-muted">
              <span className="max-md:sr-only">Explanations</span>
              <select
                value={explanationLang}
                onChange={(e) => setExplanationLang(e.target.value as 'fr' | 'en')}
                className="rounded-md border border-border bg-surface px-2 py-1.5 text-text"
              >
                <option value="fr">Français</option>
                <option value="en">English</option>
              </select>
            </label>
            <ThemeToggle />
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        <Outlet />
      </main>
      <footer className="border-t border-border px-4 py-4 text-center text-xs text-muted">
        Practice simulator. Scores are estimated bands, not official IELTS scores. Not affiliated with IELTS.
      </footer>
    </div>
  );
}
