import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Check,
  ChevronDown,
  Globe,
  Laptop,
  LayoutGrid,
  List,
  Maximize2,
  Minimize2,
  Monitor,
  MoreVertical,
  Pin,
  Plus,
  RotateCcw,
  Scale,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Store,
  Tv,
  X,
} from 'lucide-react';
import { ALL_COUNTRIES_LIST, formatMoney, MARKET_ASSET_PATHS, MARKET_CATEGORIES } from '../data/globalLocations';
import { CurrencySelector } from './CurrencySelector';
import {
  MarketCondition,
  MarketDeliveryMethod,
  MarketDeviceMode,
  MarketListing,
  MarketplacePrefs,
  MarketPinnedEntry,
  MarketViewLayout,
  SettlementType,
} from '../types/sharekaroo';

/* -------------------------------------------------------------------------- */
/* Accessible Switch Toggle                                                   */
/* -------------------------------------------------------------------------- */

interface SwitchToggleProps {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

export const MarketplaceSwitchToggle: React.FC<SwitchToggleProps> = ({
  label,
  description,
  checked,
  onChange,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="w-full flex items-center justify-between gap-3 py-2 text-left rounded-lg px-2 hover:bg-slate-50 dark:hover:bg-slate-800/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 transition-colors min-h-[44px]"
  >
    <div className="min-w-0">
      <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 leading-snug">
        {label}
      </p>
      {description && (
        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
          {description}
        </p>
      )}
    </div>
    <span
      aria-hidden="true"
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
        checked
          ? 'bg-teal-600 border-teal-600'
          : 'bg-slate-200 dark:bg-slate-700 border-slate-300 dark:border-slate-600'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-1'
        }`}
      />
    </span>
  </button>
);

/* -------------------------------------------------------------------------- */
/* Reusable Custom Dropdown Menu                                              */
/* -------------------------------------------------------------------------- */

export interface DropdownOption {
  value: string;
  label: string;
  hint?: string;
}

interface MarketplaceDropdownProps {
  label: string;
  value: string;
  options: DropdownOption[];
  onChange: (val: string) => void;
  icon?: React.ReactNode;
  align?: 'left' | 'right';
}

export const MarketplaceDropdown: React.FC<MarketplaceDropdownProps> = ({
  label,
  value,
  options,
  onChange,
  icon,
  align = 'left',
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const current = options.find((o) => o.value === value) || options[0];

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label}
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 min-h-[40px] whitespace-nowrap"
      >
        <span className="inline-flex items-center gap-1.5 truncate">
          {icon}
          <span className="truncate">{current?.label || label}</span>
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: 0.14 }}
            role="listbox"
            className={`absolute z-40 mt-1.5 min-w-[210px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl py-1.5 ${
              align === 'right' ? 'right-0' : 'left-0'
            }`}
          >
            <p className="px-3 py-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
              {label}
            </p>
            {options.map((opt) => {
              const selected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 min-h-[38px] transition-colors ${
                    selected
                      ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 font-semibold'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate">{opt.label}</p>
                    {opt.hint && (
                      <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                        {opt.hint}
                      </p>
                    )}
                  </div>
                  {selected && <Check className="w-3.5 h-3.5 shrink-0 text-teal-600 dark:text-teal-400" />}
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Three-Dot Contextual Menu                                                  */
/* -------------------------------------------------------------------------- */

export interface ThreeDotAction {
  id: string;
  label: string;
  icon?: React.ReactNode;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

interface ThreeDotMenuProps {
  ariaLabel: string;
  actions: ThreeDotAction[];
  buttonClassName?: string;
}

export const MarketplaceThreeDotMenu: React.FC<ThreeDotMenuProps> = ({
  ariaLabel,
  actions,
  buttonClassName = '',
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  if (actions.length === 0) return null;

  return (
    <div
      ref={containerRef}
      className="relative"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex items-center justify-center rounded-lg min-w-[36px] min-h-[36px] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 transition-colors ${buttonClassName}`}
      >
        <MoreVertical className="w-4 h-4" />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 4 }}
            transition={{ duration: 0.13 }}
            role="menu"
            className="absolute right-0 mt-1 w-52 z-40 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl py-1.5"
          >
            {actions.map((act) => (
              <button
                key={act.id}
                type="button"
                role="menuitem"
                disabled={act.disabled}
                onClick={() => {
                  setOpen(false);
                  act.onClick();
                }}
                className={`w-full px-3 py-2 text-left text-xs font-medium flex items-center gap-2.5 min-h-[38px] disabled:opacity-40 transition-colors ${
                  act.danger
                    ? 'text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {act.icon && <span className="shrink-0">{act.icon}</span>}
                <span className="truncate">{act.label}</span>
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Three-Line Slide Navigation & Device Mode Drawer                           */
/* -------------------------------------------------------------------------- */

interface SlideMenuProps {
  open: boolean;
  onClose: () => void;
  counts: {
    compare: number;
    cart: number;
  };
  prefs: MarketplacePrefs;
  onUpdatePrefs: (patch: Partial<MarketplacePrefs>) => void;
  theaterMode?: boolean;
  onToggleTheaterMode?: () => void;
  preferredCurrency: string;
  onChangeCurrency?: (code: string) => void;
  onOpenSell: () => void;
  onOpenCreateShop: () => void;
  onOpenBag: () => void;
  onOpenCompare: () => void;
  onOpenFilters: () => void;
  onOpenAdsStudio?: () => void;
}

export const MarketplaceSlideMenu: React.FC<SlideMenuProps> = ({
  open,
  onClose,
  counts,
  prefs,
  onUpdatePrefs,
  theaterMode = false,
  onToggleTheaterMode,
  preferredCurrency,
  onChangeCurrency,
  onOpenSell,
  onOpenCreateShop,
  onOpenBag,
  onOpenCompare,
  onOpenFilters,
  onOpenAdsStudio,
}) => {
  useEffect(() => {
    if (!open) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onEsc);
    return () => document.removeEventListener('keydown', onEsc);
  }, [open, onClose]);

  const deviceModes: Array<{ id: MarketDeviceMode; label: string; icon: React.ReactNode }> = [
    { id: 'auto', label: 'Auto Adapt', icon: <Laptop className="w-3.5 h-3.5" /> },
    { id: 'mobile', label: 'Mobile Touch', icon: <Smartphone className="w-3.5 h-3.5" /> },
    { id: 'desktop', label: 'Desktop Studio', icon: <Monitor className="w-3.5 h-3.5" /> },
    { id: 'tv', label: 'Smart TV / 4K', icon: <Tv className="w-3.5 h-3.5" /> },
  ];

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex justify-start bg-black/50 backdrop-blur-xs"
        >
          <motion.aside
            initial={{ x: -320 }}
            animate={{ x: 0 }}
            exit={{ x: -320 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            aria-label="Market View and Tools"
            className="w-full max-w-xs sm:max-w-sm bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 h-full flex flex-col shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Market View &amp; Tools
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close market tools"
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 min-w-[40px] min-h-[40px] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              {/* Quick Commerce Tools */}
              <div className="space-y-1.5">
                <p className="px-2 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                  Commerce Tools
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenSell();
                    }}
                    className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 min-h-[44px]"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span className="truncate">Sell Item</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenCreateShop();
                    }}
                    className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold hover:bg-amber-400 min-h-[44px]"
                  >
                    <Store className="w-4 h-4 shrink-0" />
                    <span className="truncate">Create Shop</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenBag();
                    }}
                    className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[44px]"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <ShoppingBag className="w-3.5 h-3.5 text-teal-600" />
                      <span>Bag</span>
                    </span>
                    <span className="font-mono tabular-nums">{counts.cart}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenCompare();
                    }}
                    className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[44px]"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Scale className="w-3.5 h-3.5 text-teal-600" />
                      <span>Compare</span>
                    </span>
                    <span className="font-mono tabular-nums">{counts.compare}/3</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenFilters();
                  }}
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[44px]"
                >
                  <span className="inline-flex items-center gap-2">
                    <SlidersHorizontal className="w-4 h-4 text-teal-600" />
                    <span>Open Filter &amp; Price Slidebar</span>
                  </span>
                  <span className="text-[11px] text-slate-400">Sliders</span>
                </button>

                {onOpenAdsStudio && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAdsStudio();
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[44px]"
                  >
                    <Sparkles className="w-4 h-4 text-amber-500" />
                    <span>Promote Products in Ads Studio</span>
                  </button>
                )}
              </div>

              {/* Universal Device & Screen Adaptation */}
              <div className="space-y-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                <p className="px-2 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                  Device Display Mode
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {deviceModes.map((dm) => {
                    const active = prefs.deviceMode === dm.id;
                    return (
                      <button
                        key={dm.id}
                        type="button"
                        onClick={() => {
                          onUpdatePrefs({
                            deviceMode: dm.id,
                            tvFocusMode: dm.id === 'tv' ? true : prefs.tvFocusMode,
                          });
                          if (dm.id === 'tv' && !theaterMode && onToggleTheaterMode) {
                            onToggleTheaterMode();
                          } else if (dm.id === 'mobile' && theaterMode && onToggleTheaterMode) {
                            onToggleTheaterMode();
                          }
                        }}
                        className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold min-h-[42px] transition-colors ${
                          active
                            ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300'
                            : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        {dm.icon}
                        <span className="truncate">{dm.label}</span>
                      </button>
                    );
                  })}
                </div>

                {onToggleTheaterMode && (
                  <button
                    type="button"
                    onClick={onToggleTheaterMode}
                    className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[44px]"
                  >
                    <span className="inline-flex items-center gap-2">
                      {theaterMode ? (
                        <Minimize2 className="w-4 h-4 text-teal-600" />
                      ) : (
                        <Maximize2 className="w-4 h-4 text-teal-600" />
                      )}
                      <span>{theaterMode ? 'Standard Feed Width' : 'Wide / TV Theater Canvas'}</span>
                    </span>
                    <span className="text-[11px] font-mono text-teal-600 dark:text-teal-400">
                      {theaterMode ? 'ON' : 'OFF'}
                    </span>
                  </button>
                )}

                <div className="px-1 space-y-1">
                  <MarketplaceSwitchToggle
                    label="TV & Keyboard Focus Rings"
                    description="High-visibility D-pad focus & larger text"
                    checked={prefs.tvFocusMode}
                    onChange={(next) => onUpdatePrefs({ tvFocusMode: next })}
                  />
                  <MarketplaceSwitchToggle
                    label="Pin Quick Bar on Scroll"
                    description="Keep search, bag, and pinned items reachable"
                    checked={prefs.toolbarPinned}
                    onChange={(next) => onUpdatePrefs({ toolbarPinned: next })}
                  />
                  <MarketplaceSwitchToggle
                    label="One-Tap Quick Bag Add"
                    description="Add directly without leaving the catalog"
                    checked={prefs.oneTapAdd}
                    onChange={(next) => onUpdatePrefs({ oneTapAdd: next })}
                  />
                </div>
              </div>

              {onChangeCurrency && (
                <div className="space-y-1.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <label className="block px-2 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                    Marketplace Currency
                  </label>
                  <CurrencySelector
                    value={preferredCurrency}
                    onChange={onChangeCurrency}
                    ariaLabel="Marketplace Currency"
                    showFullName
                    title="Default Marketplace Currency"
                  />
                </div>
              )}
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

/* -------------------------------------------------------------------------- */
/* Filter, Price Range Slider & Preferences Slidebar Drawer                   */
/* -------------------------------------------------------------------------- */

interface FilterSlidebarProps {
  open: boolean;
  onClose: () => void;
  preferredCurrency: string;
  maxCatalogPriceUsd: number;
  priceRange: [number, number];
  onChangePriceRange: (next: [number, number]) => void;
  minStock: number;
  onChangeMinStock: (next: number) => void;
  categoryFilter: string;
  onChangeCategory: (cat: string) => void;
  countryFilter: string;
  onChangeCountry: (country: string) => void;
  conditionFilter: 'all' | MarketCondition;
  onChangeCondition: (cond: 'all' | MarketCondition) => void;
  deliveryFilter: 'all' | MarketDeliveryMethod;
  onChangeDelivery: (del: 'all' | MarketDeliveryMethod) => void;
  settlementFilter: 'all' | SettlementType;
  onChangeSettlement: (s: 'all' | SettlementType) => void;
  prefs: MarketplacePrefs;
  onUpdatePrefs: (patch: Partial<MarketplacePrefs>) => void;
  onResetAll: () => void;
  resultCount: number;
}

export const MarketplaceFilterSlidebar: React.FC<FilterSlidebarProps> = ({
  open,
  onClose,
  preferredCurrency,
  maxCatalogPriceUsd,
  priceRange,
  onChangePriceRange,
  minStock,
  onChangeMinStock,
  categoryFilter,
  onChangeCategory,
  countryFilter,
  onChangeCountry,
  conditionFilter,
  onChangeCondition,
  deliveryFilter,
  onChangeDelivery,
  settlementFilter,
  onChangeSettlement,
  prefs,
  onUpdatePrefs,
  onResetAll,
  resultCount,
}) => {
  useEffect(() => {
    if (!open) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onEsc);
    return () => document.removeEventListener('keydown', onEsc);
  }, [open, onClose]);

  const ceiling = Math.max(100, Math.ceil(maxCatalogPriceUsd));

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs"
        >
          <motion.aside
            initial={{ x: 360 }}
            animate={{ x: 0 }}
            exit={{ x: 360 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            aria-label="Marketplace Filters and Sliders"
            className="w-full max-w-md bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 h-full flex flex-col shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Filters, Sliders &amp; Display
                  </h2>
                  <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {resultCount} matching listing(s)
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onResetAll}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[36px]"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close filter slidebar"
                  className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 min-w-[40px] min-h-[40px] flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Price Range Dual Sliders */}
              <div className="space-y-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    Price Range Slider
                  </span>
                  <span className="text-xs font-mono tabular-nums text-teal-700 dark:text-teal-300 font-semibold">
                    {formatMoney(priceRange[0], preferredCurrency)} – {formatMoney(priceRange[1], preferredCurrency)}
                  </span>
                </div>

                <div className="space-y-2.5">
                  <div>
                    <div className="flex justify-between text-[11px] text-slate-500 mb-1">
                      <span>Minimum Price</span>
                      <span className="font-mono tabular-nums">{formatMoney(priceRange[0], preferredCurrency)}</span>
                    </div>
                    <input
                      type="range"
                      aria-label="Minimum price slider"
                      min={0}
                      max={ceiling}
                      step={Math.max(1, Math.round(ceiling / 100))}
                      value={Math.min(priceRange[0], priceRange[1])}
                      onChange={(e) => {
                        const nextMin = Number(e.target.value);
                        onChangePriceRange([Math.min(nextMin, priceRange[1]), priceRange[1]]);
                      }}
                      className="w-full accent-teal-600 cursor-pointer h-2 rounded-lg"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] text-slate-500 mb-1">
                      <span>Maximum Price</span>
                      <span className="font-mono tabular-nums">{formatMoney(priceRange[1], preferredCurrency)}</span>
                    </div>
                    <input
                      type="range"
                      aria-label="Maximum price slider"
                      min={0}
                      max={ceiling}
                      step={Math.max(1, Math.round(ceiling / 100))}
                      value={Math.max(priceRange[1], priceRange[0])}
                      onChange={(e) => {
                        const nextMax = Number(e.target.value);
                        onChangePriceRange([priceRange[0], Math.max(nextMax, priceRange[0])]);
                      }}
                      className="w-full accent-teal-600 cursor-pointer h-2 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              {/* Minimum Stock Availability Slider */}
              <div className="space-y-2 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    Minimum Available Quantity
                  </span>
                  <span className="text-xs font-mono tabular-nums text-teal-700 dark:text-teal-300 font-semibold">
                    {minStock === 0 ? 'Any' : `${minStock}+ units`}
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Minimum stock quantity slider"
                  min={0}
                  max={25}
                  step={1}
                  value={minStock}
                  onChange={(e) => onChangeMinStock(Number(e.target.value))}
                  className="w-full accent-teal-600 cursor-pointer h-2 rounded-lg"
                />
              </div>

              {/* Dropdowns for Category, Country, Condition, Delivery, Settlement */}
              <div className="space-y-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  Catalog &amp; Geography Filters
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Category</label>
                    <select
                      aria-label="Slidebar category filter"
                      value={categoryFilter}
                      onChange={(e) => onChangeCategory(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                    >
                      {MARKET_CATEGORIES.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Country</label>
                    <select
                      aria-label="Slidebar country filter"
                      value={countryFilter}
                      onChange={(e) => onChangeCountry(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                    >
                      <option value="Global">All Countries (Global)</option>
                      {ALL_COUNTRIES_LIST.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Condition</label>
                    <select
                      aria-label="Slidebar condition filter"
                      value={conditionFilter}
                      onChange={(e) => onChangeCondition(e.target.value as 'all' | MarketCondition)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                    >
                      <option value="all">All Conditions</option>
                      <option value="new">Brand New</option>
                      <option value="like_new">Like New</option>
                      <option value="good">Good Used</option>
                      <option value="vintage">Vintage / Collectible</option>
                      <option value="digital">Digital / Service</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Delivery</label>
                    <select
                      aria-label="Slidebar delivery method filter"
                      value={deliveryFilter}
                      onChange={(e) => onChangeDelivery(e.target.value as 'all' | MarketDeliveryMethod)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                    >
                      <option value="all">All Delivery Options</option>
                      <option value="global_shipping">Global Shipping</option>
                      <option value="local_pickup">Local Pickup</option>
                      <option value="digital">Instant Digital</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-500 mb-1.5">Settlement Hub</label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(
                      [
                        ['all', 'All'],
                        ['city', 'City'],
                        ['island', 'Island'],
                        ['village', 'Village'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onChangeSettlement(id)}
                        className={`py-2 px-2 rounded-lg border text-xs font-semibold min-h-[38px] transition-colors ${
                          settlementFilter === id
                            ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300'
                            : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Commerce Toggles */}
              <div className="space-y-1 pb-4 border-b border-slate-100 dark:border-slate-800">
                <p className="text-xs font-bold text-slate-900 dark:text-white mb-1">
                  Quick Filter Toggles
                </p>
                <MarketplaceSwitchToggle
                  label="In-Stock Only"
                  description="Hide sold-out items from catalog"
                  checked={prefs.inStockOnly}
                  onChange={(next) => onUpdatePrefs({ inStockOnly: next })}
                />
                <MarketplaceSwitchToggle
                  label="Verified Sellers Only"
                  description="Show listings from KYC-verified sellers"
                  checked={prefs.verifiedOnly}
                  onChange={(next) => onUpdatePrefs({ verifiedOnly: next })}
                />
                <MarketplaceSwitchToggle
                  label="Global Shipping Ready"
                  description="Show items eligible for worldwide delivery"
                  checked={prefs.globalShipOnly}
                  onChange={(next) => onUpdatePrefs({ globalShipOnly: next })}
                />
                <MarketplaceSwitchToggle
                  label="Auto-Slide Hero Showcase"
                  description="Gently advance featured showcase slides"
                  checked={prefs.autoSlideHero}
                  onChange={(next) => onUpdatePrefs({ autoSlideHero: next })}
                />
              </div>

              {/* Card Layout Switch */}
              <div className="space-y-2">
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  Catalog View Density
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['grid', 'Gallery', <LayoutGrid className="w-3.5 h-3.5" />],
                      ['compact', 'Compact', <Globe className="w-3.5 h-3.5" />],
                      ['list', 'List Row', <List className="w-3.5 h-3.5" />],
                    ] as Array<[MarketViewLayout, string, React.ReactNode]>
                  ).map(([id, label, icon]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onUpdatePrefs({ viewLayout: id })}
                      className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg border text-xs font-semibold min-h-[40px] transition-colors ${
                        prefs.viewLayout === id
                          ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300'
                          : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {icon}
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
              <button
                type="button"
                onClick={onClose}
                className="w-full py-2.5 px-4 rounded-xl bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold hover:opacity-95 min-h-[44px]"
              >
                Show {resultCount} Matching Item(s)
              </button>
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

/* -------------------------------------------------------------------------- */
/* Pin Menu Popover                                                           */
/* -------------------------------------------------------------------------- */

interface PinMenuPopoverProps {
  pinnedItems: MarketPinnedEntry[];
  toolbarPinned: boolean;
  onToggleToolbarPinned: (next: boolean) => void;
  onSelectPinned: (entry: MarketPinnedEntry) => void;
  onRemovePinned: (entry: MarketPinnedEntry) => void;
  onPinCurrentCategory?: () => void;
  currentCategoryLabel?: string;
}

export const MarketplacePinMenu: React.FC<PinMenuPopoverProps> = ({
  pinnedItems,
  toolbarPinned,
  onToggleToolbarPinned,
  onSelectPinned,
  onRemovePinned,
  onPinCurrentCategory,
  currentCategoryLabel,
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Pin Menu"
        className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold min-h-[40px] whitespace-nowrap transition-colors ${
          pinnedItems.length > 0 || toolbarPinned
            ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300'
            : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200'
        }`}
      >
        <Pin className="w-3.5 h-3.5" />
        <span>Pin Menu</span>
        {pinnedItems.length > 0 && (
          <span className="font-mono tabular-nums text-[11px]">({pinnedItems.length})</span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: 0.14 }}
            className="absolute right-0 mt-1.5 w-72 z-40 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-3 space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Pin className="w-3.5 h-3.5 text-teal-600" />
                <span>Pinned Shortcuts &amp; Bar</span>
              </p>
              {onPinCurrentCategory && currentCategoryLabel && currentCategoryLabel !== 'All' && (
                <button
                  type="button"
                  onClick={() => {
                    onPinCurrentCategory();
                  }}
                  className="text-[11px] font-semibold text-teal-600 dark:text-teal-400 hover:underline"
                >
                  + Pin “{currentCategoryLabel}”
                </button>
              )}
            </div>

            <div className="border-t border-b border-slate-100 dark:border-slate-800 py-1">
              <MarketplaceSwitchToggle
                label="Pin Marketplace Bar Top"
                description="Keep quick bar pinned while scrolling"
                checked={toolbarPinned}
                onChange={onToggleToolbarPinned}
              />
            </div>

            {pinnedItems.length === 0 ? (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 py-2">
                Pin favorite categories, shops, or products from any Three-Dot (⋮) menu for instant 1-tap access.
              </p>
            ) : (
              <div className="space-y-1 max-h-56 overflow-y-auto">
                {pinnedItems.map((entry) => (
                  <div
                    key={`${entry.kind}_${entry.id}`}
                    className="flex items-center justify-between gap-2 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 px-2 py-1.5"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectPinned(entry);
                        setOpen(false);
                      }}
                      className="flex-1 min-w-0 text-left flex items-center gap-2 text-xs font-medium text-slate-800 dark:text-slate-100"
                    >
                      <span className="shrink-0">{entry.emoji || '📌'}</span>
                      <span className="truncate">{entry.label}</span>
                      <span className="text-[10px] text-slate-400 capitalize shrink-0">
                        · {entry.kind}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemovePinned(entry)}
                      aria-label={`Unpin ${entry.label}`}
                      className="p-1 text-slate-400 hover:text-rose-500"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Side-by-Side Compare Modal                                                 */
/* -------------------------------------------------------------------------- */

interface CompareModalProps {
  open: boolean;
  items: MarketListing[];
  preferredCurrency: string;
  onClose: () => void;
  onRemoveItem: (id: string) => void;
  onAddToCart: (item: MarketListing) => void;
  onOpenDetail: (item: MarketListing) => void;
}

export const MarketplaceCompareModal: React.FC<CompareModalProps> = ({
  open,
  items,
  preferredCurrency,
  onClose,
  onRemoveItem,
  onAddToCart,
  onOpenDetail,
}) => {
  useEffect(() => {
    if (!open) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onEsc);
    return () => document.removeEventListener('keydown', onEsc);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[88vh] flex flex-col overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Scale className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Compare Listings ({items.length}/3)
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close comparison"
                className="p-2 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-auto">
              {items.length === 0 ? (
                <div className="text-center py-10 space-y-2">
                  <Scale className="w-8 h-8 text-slate-400 mx-auto" />
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    No products selected to compare yet
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Open any product’s Three-Dot (⋮) menu and click “Add to Compare” for up to 3 items.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {items.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-[11px] font-medium text-slate-500 truncate">
                            {item.category}
                          </span>
                          <button
                            type="button"
                            onClick={() => onRemoveItem(item.id)}
                            aria-label={`Remove ${item.title} from comparison`}
                            className="p-1 text-slate-400 hover:text-rose-500"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <img
                          src={item.imageUrl || MARKET_ASSET_PATHS.ceramics}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="w-full aspect-[4/3] rounded-lg object-cover bg-slate-200 dark:bg-slate-800"
                        />

                        <h3 className="text-sm font-bold text-slate-900 dark:text-white line-clamp-2">
                          {item.title}
                        </h3>

                        <p className="text-lg font-bold font-mono tabular-nums text-teal-600 dark:text-teal-400">
                          {formatMoney(item.priceUsd, preferredCurrency)}
                        </p>

                        <dl className="space-y-1.5 text-xs pt-2 border-t border-slate-200 dark:border-slate-800">
                          <div className="flex justify-between gap-2">
                            <dt className="text-slate-500">Condition</dt>
                            <dd className="font-medium capitalize text-slate-800 dark:text-slate-200">
                              {item.condition.replace('_', ' ')}
                            </dd>
                          </div>
                          <div className="flex justify-between gap-2">
                            <dt className="text-slate-500">Stock</dt>
                            <dd className="font-mono tabular-nums font-medium text-slate-800 dark:text-slate-200">
                              {item.stock} left · {item.soldCount} sold
                            </dd>
                          </div>
                          <div className="flex justify-between gap-2">
                            <dt className="text-slate-500">Delivery</dt>
                            <dd className="font-medium capitalize text-slate-800 dark:text-slate-200">
                              {item.deliveryMethod.replace('_', ' ')}
                            </dd>
                          </div>
                          <div className="flex justify-between gap-2">
                            <dt className="text-slate-500">Origin</dt>
                            <dd className="font-medium truncate text-slate-800 dark:text-slate-200">
                              {item.locationName}, {item.country}
                            </dd>
                          </div>
                          <div className="flex justify-between gap-2">
                            <dt className="text-slate-500">Seller</dt>
                            <dd className="font-medium inline-flex items-center gap-1 text-slate-800 dark:text-slate-200">
                              <span>@{item.sellerUsername}</span>
                              {item.sellerVerified && <ShieldCheck className="w-3 h-3 text-teal-600" />}
                            </dd>
                          </div>
                        </dl>
                      </div>

                      <div className="flex items-center gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenDetail(item);
                          }}
                          className="flex-1 py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                        >
                          Details
                        </button>
                        <button
                          type="button"
                          disabled={item.stock <= 0}
                          onClick={() => onAddToCart(item)}
                          className="flex-1 py-2 px-3 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-40"
                        >
                          Add to Bag
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
