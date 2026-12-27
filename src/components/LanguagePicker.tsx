import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Globe, Search, X } from 'lucide-react';
import {
  CUSTOM_LANGUAGE_ID,
  LANGUAGE_CATEGORIES,
  LANGUAGE_OPTIONS,
  resolveLanguage,
} from '../lib/languages';

interface LanguagePickerProps {
  value: string;
  customValue: string;
  onChange: (languageId: string, customName: string) => void;
  disabled?: boolean;
  label?: string;
}

export const LanguagePicker: React.FC<LanguagePickerProps> = ({
  value,
  customValue,
  onChange,
  disabled = false,
  label = 'Langue du script et des sous-titres',
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);

  const resolved = resolveLanguage(value, customValue);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => searchRef.current?.focus(), 40);
    const onOutside = (ev: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('mousedown', onOutside);
    };
  }, [open]);

  const filteredByCategory = useMemo(() => {
    const q = query
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

    return LANGUAGE_CATEGORIES.map((category) => {
      const items = LANGUAGE_OPTIONS.filter((opt) => {
        if (opt.category !== category) return false;
        if (!q) return true;
        const haystack = `${opt.label} ${opt.nativeName} ${opt.category} ${opt.id}`
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        return haystack.includes(q);
      });
      return { category, items };
    }).filter((group) => group.items.length > 0);
  }, [query]);

  return (
    <div ref={containerRef} className="space-y-2.5 relative">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-ivory">
          <Globe className="w-4 h-4 text-gold shrink-0" />
          <span>{label}</span>
        </div>
        {resolved.rtl && (
          <span className="text-[11px] font-mono text-gold">RTL · droite → gauche</span>
        )}
      </div>

      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className="w-full min-h-[48px] flex items-center justify-between gap-3 rounded-xl bg-obsidian border border-border-subtle hover:border-border-strong focus:border-gold px-4 py-3 text-left transition-colors cursor-pointer disabled:opacity-60"
      >
        <div className="min-w-0 flex-1">
          <span className="block text-sm sm:text-base font-medium text-ivory truncate">
            {resolved.label}
          </span>
          {value === CUSTOM_LANGUAGE_ID && !customValue.trim() && (
            <span className="block text-[11px] text-stone-dim">
              Saisissez le nom de votre langue ou dialecte ci-dessous
            </span>
          )}
        </div>
        <ChevronDown
          className={`w-4 h-4 text-gold shrink-0 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div className="absolute left-0 right-0 z-50 mt-1 rounded-2xl border border-border-strong bg-[#141418] shadow-2xl shadow-black/75 overflow-hidden">
          <div className="p-3 border-b border-border-subtle bg-obsidian/70">
            <div className="relative">
              <Search className="w-4 h-4 text-stone-dim absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Rechercher une langue (ex. wolof, arabe, coréen…)"
                className="w-full min-h-[42px] rounded-xl bg-surface border border-border-subtle focus:border-gold pl-9 pr-8 py-2 text-sm text-ivory placeholder:text-stone-dim"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Effacer la recherche"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone hover:text-ivory p-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="max-h-[300px] overflow-y-auto p-2 space-y-3">
            {filteredByCategory.map(({ category, items }) => (
              <div key={category} className="space-y-1">
                <p className="px-2.5 pt-1 text-[10px] font-mono uppercase tracking-[0.2em] text-gold">
                  {category}
                </p>
                {items.map((opt) => {
                  const selected = value === opt.id || (value === 'en' && opt.id === 'en-us');
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        onChange(opt.id, '');
                        setOpen(false);
                        setQuery('');
                      }}
                      className={`w-full min-h-[42px] flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left text-sm transition-colors cursor-pointer ${
                        selected
                          ? 'bg-gold/12 text-ivory'
                          : 'text-ivory/85 hover:bg-surface-hover'
                      }`}
                    >
                      <div className="min-w-0 flex-1 flex items-baseline gap-2">
                        <span className="font-medium truncate">{opt.label}</span>
                        {opt.nativeName !== opt.label && (
                          <span className="text-xs text-stone-dim truncate">
                            {opt.nativeName}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {opt.rtl && (
                          <span className="text-[10px] font-mono text-gold/80">RTL</span>
                        )}
                        {selected && <Check className="w-4 h-4 text-gold" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            ))}

            {filteredByCategory.length === 0 && (
              <p className="px-3 py-4 text-xs text-stone text-center">
                Aucune langue trouvée pour « {query} ». Utilisez la saisie libre ci-dessous.
              </p>
            )}

            <div className="pt-2 border-t border-border-subtle">
              <button
                type="button"
                onClick={() => {
                  onChange(CUSTOM_LANGUAGE_ID, customValue || query.trim());
                  setOpen(false);
                  setQuery('');
                }}
                className={`w-full min-h-[44px] flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left text-sm transition-colors cursor-pointer ${
                  value === CUSTOM_LANGUAGE_ID
                    ? 'bg-crimson/15 text-ivory border border-crimson/40'
                    : 'text-gold hover:bg-surface-hover'
                }`}
              >
                <span className="font-medium">Autre langue (saisie libre)</span>
                {value === CUSTOM_LANGUAGE_ID && <Check className="w-4 h-4 text-gold" />}
              </button>
            </div>
          </div>
        </div>
      )}

      {value === CUSTOM_LANGUAGE_ID && (
        <input
          type="text"
          maxLength={80}
          disabled={disabled}
          value={customValue}
          onChange={(e) => onChange(CUSTOM_LANGUAGE_ID, e.target.value)}
          placeholder="Ex. : Malgache, Haïtien créole, Darija marocain, Soninké…"
          className="w-full min-h-[46px] rounded-xl bg-obsidian border border-gold/50 focus:border-gold px-4 py-2.5 text-base text-ivory placeholder:text-stone-dim"
        />
      )}
    </div>
  );
};
