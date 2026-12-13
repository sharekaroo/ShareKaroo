import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  BarChart3,
  CalendarClock,
  Compass,
  Eye,
  EyeOff,
  FileText,
  Gift,
  Globe,
  HandHeart,
  Home,
  Layers,
  Lock,
  LogOut,
  Megaphone,
  Moon,
  PenSquare,
  Plus,
  Search,
  Send,
  Shield,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  Sun,
  Tv,
  User,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { HERO_ASSET_PATHS } from '../data/globalLocations';
import { SUPPORTED_LANGUAGES } from '../i18n/translations';
import {
  AppSection,
  CommunityGroup,
  MarketListing,
  PublicProfile,
  ShopStore,
  SocialPage,
} from '../types/sharekaroo';
import { CurrencySelector } from './CurrencySelector';

export interface NavMenuEntry {
  id: AppSection;
  label: string;
  description: string;
  group: 'social' | 'money' | 'identity' | 'admin';
  icon: React.ComponentType<{ className?: string }>;
  meta?: string;
}

interface AppNavigationDrawerProps {
  open: boolean;
  onClose: () => void;
  activeSection: AppSection;
  onNavigate: (section: AppSection) => void;
  navEntries: NavMenuEntry[];
  profile: PublicProfile | null;
  unreadCount: number;
  pendingFriendCount: number;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  easyLargeMode: boolean;
  onToggleEasyLargeMode: () => void;
  showWelcomeGuide: boolean;
  onToggleWelcomeGuide: () => void;
  language: string;
  onChangeLanguage: (code: string) => void;
  preferredCurrency: string;
  onChangeCurrency: (code: string) => void;
  onOpenSearch: () => void;
  onQuickCreate: (action: 'post' | 'schedule' | 'sell' | 'send' | 'group' | 'donate' | 'profile') => void;
  onVisitOwnProfile: () => void;
  onOpenAuth: () => void;
  onSignOut: () => void;
  onlineExplorersCount?: number;
  onOpenExplorers?: () => void;
}

export const AppNavigationDrawer: React.FC<AppNavigationDrawerProps> = ({
  open,
  onClose,
  activeSection,
  onNavigate,
  navEntries,
  profile,
  unreadCount,
  pendingFriendCount,
  darkMode,
  onToggleDarkMode,
  easyLargeMode,
  onToggleEasyLargeMode,
  showWelcomeGuide,
  onToggleWelcomeGuide,
  language,
  onChangeLanguage,
  preferredCurrency,
  onChangeCurrency,
  onOpenSearch,
  onQuickCreate,
  onVisitOwnProfile,
  onOpenAuth,
  onSignOut,
  onlineExplorersCount = 0,
  onOpenExplorers,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const grouped: { key: NavMenuEntry['group']; title: string }[] = [
    { key: 'social', title: 'Social & Community' },
    { key: 'money', title: 'Marketplace & Money' },
    { key: 'identity', title: 'Profiles, Safety & Vault' },
    { key: 'admin', title: 'Administration' },
  ];

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="All App Features and Controls"
      className="fixed inset-0 z-50 flex justify-start bg-black/55 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm bg-white dark:bg-slate-900 h-full flex flex-col border-r border-slate-200 dark:border-slate-800 shadow-2xl"
      >
        {/* Top Bar */}
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <p className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white truncate">
              ShareKaroo Menu
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {profile ? `@${profile.username} · Everything in one place` : 'Browse or sign in anytime'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[44px] min-w-[44px] flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {/* 1-Tap Universal Search Button */}
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSearch();
            }}
            className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-teal-500 min-h-[44px]"
          >
            <span className="inline-flex items-center gap-2">
              <Search className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              <span>Find Anything or Jump Anywhere</span>
            </span>
            <span className="font-mono text-[11px] text-slate-400">Ctrl+K</span>
          </button>

          {/* Instant 1-Tap Quick Actions */}
          <div className="space-y-2">
            <p className="text-xs font-bold text-slate-900 dark:text-slate-100">Quick Start</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onQuickCreate('post');
                }}
                className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 min-h-[44px]"
              >
                <PenSquare className="w-4 h-4 shrink-0" />
                <span>Write Post</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onQuickCreate('sell');
                }}
                className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-teal-500 min-h-[44px]"
              >
                <ShoppingBag className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                <span>Sell Item</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onQuickCreate('send');
                }}
                className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-teal-500 min-h-[44px]"
              >
                <Send className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Send Money</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onQuickCreate('group');
                }}
                className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-teal-500 min-h-[44px]"
              >
                <Users className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>New Group/Page</span>
              </button>
            </div>
          </div>

          {/* Account Card */}
          {profile ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onVisitOwnProfile();
              }}
              className="w-full flex items-center gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 hover:border-teal-500 text-left min-h-[56px]"
            >
              <img
                src={profile.avatarUrl || HERO_ASSET_PATHS.explorerAvatar}
                alt={profile.displayName}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = HERO_ASSET_PATHS.explorerAvatar;
                }}
                className="w-10 h-10 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  {profile.displayName}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  @{profile.username}
                  {pendingFriendCount > 0 ? ` · ${pendingFriendCount} friend request` : ''}
                  {unreadCount > 0 ? ` · ${unreadCount} alerts` : ''}
                </p>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAuth();
              }}
              className="w-full py-2.5 px-4 rounded-xl bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 min-h-[44px]"
            >
              Sign In with Google
            </button>
          )}

          {onOpenExplorers && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenExplorers();
              }}
              className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 hover:border-teal-500 text-left min-h-[48px]"
            >
              <span className="inline-flex items-center gap-2.5 min-w-0">
                <Users className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-slate-900 dark:text-white truncate">
                    Global Explorers
                  </span>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {onlineExplorersCount} active now · Browse members &amp; friends
                  </span>
                </span>
              </span>
              <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>
          )}

          {/* Grouped Feature Destinations */}
          {grouped.map((g) => {
            const items = navEntries.filter((e) => e.group === g.key);
            if (items.length === 0) return null;
            return (
              <div key={g.key} className="space-y-1.5">
                <p className="text-xs font-bold text-slate-500 dark:text-slate-400 px-1">
                  {g.title}
                </p>
                <div className="space-y-1">
                  {items.map((item) => {
                    const Icon = item.icon;
                    const active = activeSection === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          onNavigate(item.id);
                          onClose();
                        }}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors min-h-[48px] ${
                          active
                            ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-200 border border-teal-200 dark:border-teal-800'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/70 text-slate-800 dark:text-slate-100 border border-transparent'
                        }`}
                      >
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            active ? 'text-teal-600 dark:text-teal-400' : 'text-slate-500 dark:text-slate-400'
                          }`}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold truncate">{item.label}</span>
                            {item.meta && (
                              <span className="text-[11px] font-mono tabular-nums text-teal-600 dark:text-teal-400 shrink-0">
                                {item.meta}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {item.description}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {/* Comfort, Device & Language Preferences */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
              Easy Display &amp; Device Controls
            </p>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onToggleDarkMode}
                className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[44px]"
              >
                {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
                <span>{darkMode ? 'Light Mode' : 'Dark Mode'}</span>
              </button>

              <button
                type="button"
                onClick={onToggleEasyLargeMode}
                className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-semibold min-h-[44px] ${
                  easyLargeMode
                    ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-200'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Tv className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                <span>{easyLargeMode ? 'Large / TV: On' : 'Large / TV Text'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onToggleWelcomeGuide}
              className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[44px]"
            >
              <span>Quick Start Guide on Home Feed</span>
              <span className="font-mono text-teal-600 dark:text-teal-400">
                {showWelcomeGuide ? 'Visible' : 'Hidden'}
              </span>
            </button>

            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-slate-400 shrink-0" />
                <select
                  aria-label="Drawer language selector"
                  value={language}
                  onChange={(e) => onChangeLanguage(e.target.value)}
                  className="flex-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[44px]"
                >
                  {SUPPORTED_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.nativeName} ({l.label})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-2">
                <Wallet className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                <CurrencySelector
                  value={preferredCurrency}
                  onChange={onChangeCurrency}
                  ariaLabel="Drawer currency selector"
                  showFullName
                  className="flex-1"
                  title="Default Currency"
                />
              </div>
            </div>

            {profile && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSignOut();
                }}
                className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-rose-200 dark:border-rose-900/60 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 min-h-[44px]"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

interface QuickJumpItem {
  id: string;
  title: string;
  subtitle: string;
  categoryLabel: string;
  keywords: string;
  icon: React.ComponentType<{ className?: string }>;
  onSelect: () => void;
}

interface UniversalQuickJumpModalProps {
  open: boolean;
  onClose: () => void;
  navEntries: NavMenuEntry[];
  profile: PublicProfile | null;
  directoryProfiles: PublicProfile[];
  shops: ShopStore[];
  groups: CommunityGroup[];
  pages: SocialPage[];
  listings: MarketListing[];
  hideWalletBalance: boolean;
  darkMode: boolean;
  easyLargeMode: boolean;
  onNavigate: (section: AppSection) => void;
  onQuickCreate: (action: 'post' | 'schedule' | 'saved' | 'sell' | 'send' | 'gift' | 'group' | 'donate' | 'profile') => void;
  onToggleHideWalletBalance: () => void;
  onToggleDarkMode: () => void;
  onToggleEasyLargeMode: () => void;
  onVisitProfile: (target: PublicProfile) => void;
  onOpenShop: (shopId: string) => void;
  onOpenHub: (kind: 'group' | 'page', id: string) => void;
  onOpenExplorers?: () => void;
}

export const UniversalQuickJumpModal: React.FC<UniversalQuickJumpModalProps> = ({
  open,
  onClose,
  navEntries,
  directoryProfiles,
  shops,
  groups,
  pages,
  listings,
  hideWalletBalance,
  darkMode,
  easyLargeMode,
  onNavigate,
  onQuickCreate,
  onToggleHideWalletBalance,
  onToggleDarkMode,
  onToggleEasyLargeMode,
  onVisitProfile,
  onOpenShop,
  onOpenHub,
  onOpenExplorers,
}) => {
  const [queryText, setQueryText] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQueryText('');
    setSelectedIndex(0);
    const tId = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(tId);
  }, [open]);

  const items = useMemo<QuickJumpItem[]>(() => {
    const quickActions: QuickJumpItem[] = [
      {
        id: 'act-post',
        title: 'Write a New Post',
        subtitle: 'Share text, photo, mood, #tags, or post inside a Group or Page',
        categoryLabel: 'Action',
        keywords: 'post write publish create update photo feed',
        icon: PenSquare,
        onSelect: () => onQuickCreate('post'),
      },
      {
        id: 'act-schedule',
        title: 'Schedule a Post for Later',
        subtitle: 'Pick exact date and time for automatic publishing',
        categoryLabel: 'Action',
        keywords: 'schedule timer future queue auto publish post',
        icon: CalendarClock,
        onSelect: () => onQuickCreate('schedule'),
      },
      {
        id: 'act-saved',
        title: 'View Saved Bookmarks & Cloud Drafts',
        subtitle: 'Open Saved collections, Drafts, Scheduled queue, or Trash',
        categoryLabel: 'Action',
        keywords: 'saved bookmark drafts trash restore collection favorites',
        icon: FileText,
        onSelect: () => onQuickCreate('saved'),
      },
      {
        id: 'act-sell',
        title: 'Sell Item or Manage Shop',
        subtitle: 'Open Marketplace to list products or manage orders',
        categoryLabel: 'Action',
        keywords: 'sell product item shop store marketplace list',
        icon: Store,
        onSelect: () => onQuickCreate('sell'),
      },
      {
        id: 'act-send',
        title: 'Send Money Instantly',
        subtitle: 'Transfer from Current Wallet or check Save Wallet',
        categoryLabel: 'Action',
        keywords: 'send money transfer pay wallet balance current save',
        icon: Send,
        onSelect: () => onQuickCreate('send'),
      },
      {
        id: 'act-gift',
        title: 'Send a Gift',
        subtitle: 'Support an explorer, creator, or friend',
        categoryLabel: 'Action',
        keywords: 'gift appreciation reward send',
        icon: Gift,
        onSelect: () => onQuickCreate('gift'),
      },
      {
        id: 'act-group',
        title: 'Create or Browse Groups & Pages',
        subtitle: 'Launch a community hub or official creator/brand page',
        categoryLabel: 'Action',
        keywords: 'group page community hub create join follow',
        icon: Users,
        onSelect: () => onQuickCreate('group'),
      },
      {
        id: 'act-profile',
        title: 'Switch Between Your 7 Profiles',
        subtitle: 'Personal, Business, Professional, Company, Job, Private, Creator',
        categoryLabel: 'Action',
        keywords: 'profile switch role studio personal business creator',
        icon: Layers,
        onSelect: () => onQuickCreate('profile'),
      },
      {
        id: 'act-eye',
        title: hideWalletBalance ? 'Show Wallet Balance (Eye On)' : 'Hide Wallet Balance (Eye Lock)',
        subtitle: 'Quick privacy toggle across wallet cards and headers',
        categoryLabel: 'Privacy',
        keywords: 'hide show balance eye privacy wallet mask',
        icon: hideWalletBalance ? Eye : EyeOff,
        onSelect: onToggleHideWalletBalance,
      },
      {
        id: 'act-theme',
        title: darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode',
        subtitle: 'Change brightness theme for day or night viewing',
        categoryLabel: 'Display',
        keywords: 'dark light theme appearance color brightness',
        icon: darkMode ? Sun : Moon,
        onSelect: onToggleDarkMode,
      },
      {
        id: 'act-tv',
        title: easyLargeMode ? 'Use Standard Text Size' : 'Turn On Easy Large / TV Text Mode',
        subtitle: 'Bigger readable text and larger tap targets for TV & touch',
        categoryLabel: 'Accessibility',
        keywords: 'large text size big tv easy comfort zoom accessibility',
        icon: Tv,
        onSelect: onToggleEasyLargeMode,
      },
      ...(onOpenExplorers
        ? [
            {
              id: 'act-explorers',
              title: 'Browse Global Explorers Directory',
              subtitle: 'See who is active now, find friends, or send a quick message',
              categoryLabel: 'Directory',
              keywords: 'explorers directory active online friends people members',
              icon: Users,
              onSelect: onOpenExplorers,
            },
          ]
        : []),
    ];

    const sectionItems: QuickJumpItem[] = navEntries.map((entry) => ({
      id: `sec-${entry.id}`,
      title: entry.label,
      subtitle: entry.description,
      categoryLabel: 'Section',
      keywords: `${entry.label} ${entry.description} ${entry.id}`,
      icon: entry.icon,
      onSelect: () => onNavigate(entry.id),
    }));

    const q = queryText.trim().toLowerCase();

    const hubItems: QuickJumpItem[] = q
      ? [
          ...groups.slice(0, 40).map((g) => ({
            id: `grp-${g.id}`,
            title: g.name,
            subtitle: `Group · ${g.region} · ${g.membersCount} members`,
            categoryLabel: 'Group',
            keywords: `${g.name} ${g.category} ${g.region} ${(g.tags || []).join(' ')}`,
            icon: Users,
            onSelect: () => onOpenHub('group', g.id),
          })),
          ...pages.slice(0, 40).map((p) => ({
            id: `pg-${p.id}`,
            title: p.name,
            subtitle: `Page · @${p.handle || p.category} · ${p.followersCount} followers`,
            categoryLabel: 'Page',
            keywords: `${p.name} ${p.handle || ''} ${p.category} ${(p.tags || []).join(' ')}`,
            icon: Globe,
            onSelect: () => onOpenHub('page', p.id),
          })),
        ]
      : [];

    const peopleItems: QuickJumpItem[] = q
      ? directoryProfiles.slice(0, 60).map((u) => ({
          id: `usr-${u.uid}`,
          title: u.displayName,
          subtitle: `@${u.username} · ${u.cityOrVillage}, ${u.country}`,
          categoryLabel: 'Person',
          keywords: `${u.displayName} ${u.username} ${u.cityOrVillage} ${u.country}`,
          icon: User,
          onSelect: () => onVisitProfile(u),
        }))
      : [];

    const shopItems: QuickJumpItem[] = q
      ? shops.slice(0, 40).map((s) => ({
          id: `shp-${s.id}`,
          title: `${s.emoji} ${s.name}`,
          subtitle: `Shop · ${s.category} · ${s.cityOrVillage}, ${s.country}`,
          categoryLabel: 'Shop',
          keywords: `${s.name} ${s.category} ${s.ownerName} ${s.country}`,
          icon: Store,
          onSelect: () => onOpenShop(s.id),
        }))
      : [];

    const listingItems: QuickJumpItem[] = q
      ? listings.slice(0, 40).map((l) => ({
          id: `mkt-${l.id}`,
          title: l.title,
          subtitle: `Marketplace · ${l.category} · ${l.country}`,
          categoryLabel: 'Item',
          keywords: `${l.title} ${l.category} ${l.sellerName} ${l.country}`,
          icon: ShoppingBag,
          onSelect: () => onNavigate('marketplace'),
        }))
      : [];

    const all = [
      ...quickActions,
      ...sectionItems,
      ...hubItems,
      ...peopleItems,
      ...shopItems,
      ...listingItems,
    ];

    if (!q) {
      return [...quickActions.slice(0, 7), ...sectionItems.slice(0, 8)];
    }
    return all
      .filter((item) =>
        `${item.title} ${item.subtitle} ${item.categoryLabel} ${item.keywords}`.toLowerCase().includes(q)
      )
      .slice(0, 24);
  }, [
    queryText,
    navEntries,
    groups,
    pages,
    directoryProfiles,
    shops,
    listings,
    hideWalletBalance,
    darkMode,
    easyLargeMode,
    onQuickCreate,
    onToggleHideWalletBalance,
    onToggleDarkMode,
    onToggleEasyLargeMode,
    onNavigate,
    onOpenHub,
    onVisitProfile,
    onOpenShop,
    onOpenExplorers,
  ]);

  useEffect(() => {
    if (selectedIndex >= items.length) {
      setSelectedIndex(0);
    }
  }, [items.length, selectedIndex]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (items.length > 0 ? (prev + 1) % items.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (items.length > 0 ? (prev - 1 + items.length) % items.length : 0));
    } else if (e.key === 'Enter' && items[selectedIndex]) {
      e.preventDefault();
      items[selectedIndex].onSelect();
      onClose();
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Quick Jump and Universal Search"
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 backdrop-blur-xs pt-12 sm:pt-20 px-3 sm:px-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
        className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden flex flex-col max-h-[80vh]"
      >
        {/* Search Bar */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2.5">
          <Search className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
          <input
            ref={inputRef}
            type="search"
            value={queryText}
            onChange={(e) => {
              setQueryText(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Type anything: Write post, Wallet, Shop, Person, Group, Page..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none min-h-[40px]"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick jump"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Results */}
        <div className="overflow-y-auto p-2 space-y-1 flex-1">
          {items.length === 0 ? (
            <div className="py-10 text-center space-y-1">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                No matching feature, person, or hub
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Try searching &ldquo;post&rdquo;, &ldquo;wallet&rdquo;, &ldquo;shop&rdquo;, &ldquo;group&rdquo;, or a person&rsquo;s name.
              </p>
            </div>
          ) : (
            items.map((item, idx) => {
              const Icon = item.icon;
              const isSelected = idx === selectedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => {
                    item.onSelect();
                    onClose();
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors min-h-[48px] ${
                    isSelected
                      ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-900 dark:text-teal-100'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-800 dark:text-slate-100'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isSelected ? 'text-teal-600 dark:text-teal-400' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold truncate">{item.title}</span>
                      <span className="text-[11px] font-mono text-slate-400 shrink-0">
                        {item.categoryLabel}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {item.subtitle}
                    </p>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </button>
              );
            })
          )}
        </div>

        {/* Keyboard / Remote Hint Footer */}
        <div className="px-4 py-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
          <span>Use ↑ ↓ arrows and Enter to jump</span>
          <span>Esc to close</span>
        </div>
      </div>
    </div>,
    document.body
  );
};

export const QuickCreateMenuButton: React.FC<{
  onQuickCreate: (action: 'post' | 'schedule' | 'saved' | 'sell' | 'send' | 'gift' | 'group' | 'donate' | 'profile') => void;
}> = ({ onQuickCreate }) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const actions: {
    id: 'post' | 'schedule' | 'sell' | 'group' | 'send' | 'gift' | 'donate' | 'profile';
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'post', label: 'Write a Post', icon: PenSquare },
    { id: 'schedule', label: 'Schedule a Post', icon: CalendarClock },
    { id: 'sell', label: 'Sell Item / Shop', icon: ShoppingBag },
    { id: 'group', label: 'Create Group or Page', icon: Users },
    { id: 'send', label: 'Send Money', icon: Send },
    { id: 'gift', label: 'Send a Gift', icon: Gift },
    { id: 'donate', label: 'Start Donation Page', icon: HandHeart },
    { id: 'profile', label: 'Add / Switch Profile', icon: Layers },
  ];

  return (
    <div ref={wrapRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
      >
        <Plus className="w-3.5 h-3.5" />
        <span>Create</span>
      </button>

      {open && (
        <div className="absolute right-0 mt-1.5 w-56 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl py-1.5 z-40">
          <p className="px-3 py-1 text-[11px] font-bold text-slate-400">1-Tap Quick Create</p>
          {actions.map((act) => {
            const Icon = act.icon;
            return (
              <button
                key={act.id}
                type="button"
                onClick={() => {
                  setOpen(false);
                  onQuickCreate(act.id);
                }}
                className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 min-h-[40px]"
              >
                <Icon className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                <span>{act.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const SECTION_DESCRIPTIONS: Record<AppSection, string> = {
  feed: 'Read dispatches, write, schedule, or save posts',
  marketplace: 'Shop, sell products, compare items, or open a store',
  donations: 'Support verified causes or launch a fundraiser',
  ads: 'Create and track promoted listings or banners',
  profiles: 'Manage up to 7 role profiles under one ID',
  wallet: 'Save & Current wallets, eye privacy, send & receive',
  explore: 'Discover nearby places, cities, islands, and villages',
  messages: 'Encrypted private chats with automatic translation',
  communities: 'Join or run Groups & official Pages',
  security: 'Two-factor MFA, verification, and privacy controls',
  analytics: 'Offline saved reading vault & outbox sync',
  admin: 'Moderation, governance, wallet & donation approvals',
  profile: 'View profile details, friends, and storefront',
};

export const ICON_BY_SECTION = {
  Home,
  ShoppingBag,
  HandHeart,
  Megaphone,
  Layers,
  Wallet,
  Compass,
  Lock,
  Users,
  ShieldCheck,
  BarChart3,
  Shield,
  Sparkles,
};
