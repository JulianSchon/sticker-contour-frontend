import { useMemo, useState } from 'react';
import { searchFlags, type Flag } from '../../lib/flags.ts';
import { useLang } from '../../lib/LangContext.ts';

interface FlagPickerProps {
  label: string;
  flags: readonly Flag[];
  value: Flag;
  onChange: (flag: Flag) => void;
  open: boolean;
  onToggle: () => void;
}

/** A selected flag that expands into a searchable grid of all flags. */
export function FlagPicker({ label, flags, value, onChange, open, onToggle }: FlagPickerProps) {
  const { t } = useLang();
  const [query, setQuery] = useState('');
  const matches = useMemo(() => searchFlags(flags, query), [flags, query]);

  const pick = (flag: Flag) => {
    onChange(flag);
    setQuery('');
    onToggle();
  };

  return (
    <div className="nim-card p-3">
      <p className="nim-label mb-2">{label}</p>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="w-full flex items-center gap-3 rounded-lg border border-white/15 bg-nim-darker px-3 py-2 hover:border-nim-yellow transition-colors text-left"
      >
        <img src={value.url} alt="" className="w-10 h-[30px] rounded-sm object-cover shadow" />
        <span className="flex-1 text-sm font-bold text-white truncate">{value.name}</span>
        <svg className={`w-4 h-4 text-white/50 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {open && (
        <div className="mt-3">
          <input
            type="search"
            autoFocus
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder={t.flagsSearch}
            className="w-full rounded-lg bg-nim-darker border border-white/15 px-3 py-2 text-sm text-white placeholder-white/30 focus:outline-none focus:border-nim-yellow"
          />
          <div className="mt-2 max-h-64 overflow-y-auto grid grid-cols-3 sm:grid-cols-4 gap-1.5 pr-1">
            {matches.map(flag => (
              <button
                key={flag.code}
                type="button"
                onClick={() => pick(flag)}
                title={flag.name}
                className={`flex flex-col items-center gap-1 rounded-md p-1.5 border transition-colors ${
                  flag.code === value.code ? 'border-nim-yellow bg-nim-yellow/10' : 'border-transparent hover:border-white/30'
                }`}
              >
                <img src={flag.url} alt="" loading="lazy" className="w-full aspect-[4/3] rounded-sm object-cover" />
                <span className="w-full text-[10px] leading-tight text-white/70 truncate text-center">{flag.name}</span>
              </button>
            ))}
            {matches.length === 0 && (
              <p className="col-span-full text-xs text-white/40 py-4 text-center">{t.flagsNoMatch}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
