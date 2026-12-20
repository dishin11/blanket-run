import { Moon, Sun } from 'lucide-react';
import type { ThemeMode } from '../hooks/useTheme';

interface ThemeToggleProps {
  theme: ThemeMode;
  onToggle: () => void;
  variant?: 'surface' | 'chrome';
}

export function ThemeToggle({ theme, onToggle, variant = 'surface' }: ThemeToggleProps) {
  const isDark = theme === 'dark';
  const cls =
    variant === 'chrome'
      ? 'inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-200 border border-white/20 hover:bg-white/10 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer'
      : 'inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-[#0F1111] bg-white border border-[#D5D9D9] hover:bg-[#F7F8F8] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer';

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={cls}
    >
      {isDark ? (
        <Sun className="w-3.5 h-3.5 text-[#FF9900]" />
      ) : (
        <Moon className="w-3.5 h-3.5 text-[#565959]" />
      )}
      <span className="hidden sm:inline">{isDark ? 'Light' : 'Dark'}</span>
    </button>
  );
}
