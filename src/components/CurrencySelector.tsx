import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Compass, Globe, Search, Star, X } from 'lucide-react';
import { CURRENCIES, CURRENCY_MAP, POPULAR_CURRENCY_CODES } from '../data/currencies';
import {
  COUNTRY_TO_CURRENCY,
  detectUserCountryAndCurrency,
  resolveQuickCurrencies,
} from '../lib/geoCurrency';

interface CurrencySelectorProps {
  value: string;
  onChange: (code: string) => void;
  ariaLabel?: string;
  compact?: boolean;
  className?: string;
  title?: string;
  showFullName?: boolean;
  showQuickDefaults?: boolean;
}

export const CurrencySelector: React.FC<CurrencySelectorProps> = ({
  value,
  onChange,
  ariaLabel = 'Select default currency',
  compact = false,
  className = '',
  title = 'Select Default Currency',
  showFullName = false,
  showQuickDefaults = false,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const detectedGeo = useMemo(() => detectUserCountryAndCurrency(), []);
  const quickCodes = useMemo(
    () => resolveQuickCurrencies(detectedGeo.currencyCode),
    [detectedGeo.currencyCode]
  );

  const normalizedValue = (value || 'USD').toUpperCase();
  const activeCurrency = CURRENCY_MAP[normalizedValue] || CURRENCY_MAP.USD || CURRENCIES[0];

  useEffect(() => {
    if (!open) return;
    setQuery('');
    const raf = requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  const popularCurrencies = useMemo(
    () => POPULAR_CURRENCY_CODES.map((code) => CURRENCY_MAP[code]).filter(Boolean),
    []
  );

  const filteredCurrencies = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return CURRENCIES;
    const countryMatchedCodes = new Set<string>();
    Object.entries(COUNTRY_TO_CURRENCY).forEach(([countryName, curCode]) => {
      if (countryName.toLowerCase().includes(q)) {
        countryMatchedCodes.add(curCode);
      }
    });
    return CURRENCIES.filter(
      (c) =>
        c.code.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.symbol.toLowerCase().includes(q) ||
        countryMatchedCodes.has(c.code) ||
        (c.countryHint && c.countryHint.toLowerCase().includes(q))
    );
  }, [query]);

  const handleSelect = (code: string) => {
    onChange(code);
    setOpen(false);
  };

  return (
    <>
      <div className={`inline-flex flex-wrap items-center gap-1.5 ${compact ? '' : 'w-full'} ${className}`}>
        {showQuickDefaults &&
          quickCodes.map((code) => {
            const opt = CURRENCY_MAP[code];
            if (!opt) return null;
            const isSelected = opt.code === activeCurrency.code;
            const isLocal = opt.code === detectedGeo.currencyCode && !['USD', 'EUR', 'GBP'].includes(opt.code);
            return (
              <button
                key={code}
                type="button"
                onClick={() => onChange(code)}
                title={isLocal ? `Auto-detected for ${detectedGeo.country}` : opt.name}
                className={`px-2.5 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                  isSelected
                    ? 'border-teal-600 bg-teal-600 text-white'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-teal-500/60'
                }`}
              >
                <span className="font-mono">{opt.code}</span>{' '}
                <span className="opacity-85">{opt.symbol.trim()}</span>
                {isLocal ? <span className="ml-1 text-[10px] opacity-85">· Local</span> : null}
              </button>
            );
          })}

        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={ariaLabel}
          aria-haspopup="dialog"
          aria-expanded={open}
          className={`inline-flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 hover:border-teal-500/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 transition-colors min-h-[40px] ${
            compact || showQuickDefaults ? 'px-2.5 py-2 text-xs' : 'px-3 py-2 text-xs w-full'
          } ${showQuickDefaults ? '' : className}`}
        >
          <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
            <span className="font-mono font-bold text-teal-700 dark:text-teal-300 shrink-0">
              {activeCurrency.code}
            </span>
            <span className="font-mono text-slate-500 dark:text-slate-400 shrink-0">
              ({activeCurrency.symbol.trim()})
            </span>
            {showFullName && !compact && !showQuickDefaults && (
              <span className="text-slate-600 dark:text-slate-300 truncate">
                — {activeCurrency.name}
              </span>
            )}
          </span>
          <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        </button>
      </div>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
            >
              {/* Header */}
              <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <Globe className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {title}
                    </h2>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {CURRENCIES.length} official world currencies · Active:{' '}
                      <strong className="font-mono text-teal-600 dark:text-teal-400">
                        {activeCurrency.code} ({activeCurrency.symbol.trim()})
                      </strong>
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close currency selector"
                  className="p-2 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 min-w-[36px] min-h-[36px] flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Search + Primary Defaults + Auto-Detect Bar */}
              <div className="p-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2.5">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search any currency or country (e.g., USD, EUR, GBP, India, Nigeria, Brazil)..."
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-9 pr-3 py-2.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500 min-h-[42px]"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Defaults:
                    </span>
                    {(['USD', 'EUR', 'GBP'] as const).map((code) => {
                      const opt = CURRENCY_MAP[code];
                      const selected = activeCurrency.code === code;
                      return (
                        <button
                          key={code}
                          type="button"
                          onClick={() => handleSelect(code)}
                          className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold font-mono transition-colors ${
                            selected
                              ? 'border-teal-600 bg-teal-600 text-white'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:border-teal-500'
                          }`}
                        >
                          {code} {opt?.symbol.trim()}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleSelect(detectedGeo.currencyCode)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/50 text-[11px] font-semibold text-teal-800 dark:text-teal-200 hover:bg-teal-100 dark:hover:bg-teal-900/60"
                  >
                    <Compass className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                    <span>
                      Auto ({detectedGeo.country}: {detectedGeo.currencyCode})
                    </span>
                  </button>
                </div>
              </div>

              {/* Scrollable Currency Directory */}
              <div className="flex-1 overflow-y-auto p-3 space-y-4">
                {!query.trim() && (
                  <div className="space-y-2">
                    <p className="px-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                      <Star className="w-3 h-3 text-amber-500" />
                      <span>Popular Global Currencies</span>
                    </p>
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                      {popularCurrencies.map((c) => {
                        const selected = c.code === activeCurrency.code;
                        return (
                          <button
                            key={c.code}
                            type="button"
                            onClick={() => handleSelect(c.code)}
                            className={`px-2.5 py-2 rounded-lg border text-left transition-colors min-h-[40px] flex items-center justify-between gap-1 ${
                              selected
                                ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-200'
                                : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 text-slate-800 dark:text-slate-200 hover:border-teal-500/50'
                            }`}
                          >
                            <span className="font-mono text-xs font-bold truncate">
                              {c.code}
                            </span>
                            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                              {c.symbol.trim()}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="space-y-1">
                  <p className="px-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {query.trim()
                      ? `${filteredCurrencies.length} matching currencies`
                      : `All World Currencies (${CURRENCIES.length})`}
                  </p>
                  {filteredCurrencies.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                      No currency matched &ldquo;{query}&rdquo;. Try ISO code like USD, INR, JPY, GBP, or EUR.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800/70 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                      {filteredCurrencies.map((c) => {
                        const selected = c.code === activeCurrency.code;
                        return (
                          <button
                            key={c.code}
                            type="button"
                            onClick={() => handleSelect(c.code)}
                            className={`w-full px-3 py-2.5 flex items-center justify-between gap-3 text-left transition-colors min-h-[44px] ${
                              selected
                                ? 'bg-teal-50/90 dark:bg-teal-950/40'
                                : 'bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                            }`}
                          >
                            <div className="min-w-0 flex items-center gap-3">
                              <span className="w-11 font-mono text-xs font-bold text-slate-900 dark:text-white shrink-0">
                                {c.code}
                              </span>
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                                  {c.name}
                                </p>
                                {c.countryHint && (
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                    {c.countryHint}
                                  </p>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-mono text-xs text-slate-600 dark:text-slate-300">
                                {c.symbol.trim()}
                              </span>
                              {selected && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 dark:text-teal-300">
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Default</span>
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
