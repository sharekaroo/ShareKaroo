import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Crown,
  Layers,
  Lock,
  Megaphone,
  MoreVertical,
  Pin,
  PinOff,
  Plus,
  RotateCcw,
  Settings2,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Store,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { PROFILE_TYPE_BLUEPRINTS } from '../data/globalLocations';
import { resolveProfileBackground } from '../data/profileBackgrounds';
import { ROLE_TOOLKIT_META, useProfilePreferences } from '../lib/profilePreferences';
import { IdentityProfile, IdentityProfileType, PublicProfile } from '../types/sharekaroo';
import { ProfileBannerSurface } from './ProfileBannerSurface';

export interface ProfileSwitcherActionContext {
  prefillText?: string;
  openSection?: 'feed' | 'profiles' | 'ads' | 'wallet' | 'messages' | 'security';
  openShopId?: string;
}

interface ProfileSwitcherButtonProps {
  profile: PublicProfile | null;
  ownIdentityProfiles: IdentityProfile[];
  onSwitchPersona: (type: IdentityProfileType, options?: { syncCover?: boolean }) => Promise<void> | void;
  onOpenProfileStudio: (type?: IdentityProfileType) => void;
  onVisitOwnProfile?: () => void;
  onQuickAction?: (action: ProfileSwitcherActionContext) => void;
  onRequireAuth: () => void;
  variant?: 'header' | 'inline' | 'bar';
  className?: string;
}

export const ProfileSwitcherButton: React.FC<ProfileSwitcherButtonProps> = ({
  profile,
  ownIdentityProfiles,
  onSwitchPersona,
  onOpenProfileStudio,
  onVisitOwnProfile,
  onQuickAction,
  onRequireAuth,
  variant = 'header',
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const [modalTab, setModalTab] = useState<'switch' | 'settings'>('switch');
  const [menuOpenForType, setMenuOpenForType] = useState<IdentityProfileType | null>(null);
  const [switchingType, setSwitchingType] = useState<IdentityProfileType | null>(null);
  const [copiedType, setCopiedType] = useState<IdentityProfileType | null>(null);
  const slideRailRef = useRef<HTMLDivElement | null>(null);

  const { prefs, updatePrefs, togglePinType, movePinOrder } = useProfilePreferences(profile?.uid);

  useEffect(() => {
    if (!open) {
      setModalTab('switch');
      setMenuOpenForType(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (menuOpenForType) {
          setMenuOpenForType(null);
        } else if (modalTab === 'settings') {
          setModalTab('switch');
        } else {
          setOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, modalTab, menuOpenForType]);

  const activeType: IdentityProfileType = profile?.activeProfileType || 'personal';
  const activeBlueprint =
    PROFILE_TYPE_BLUEPRINTS.find((b) => b.type === activeType) || PROFILE_TYPE_BLUEPRINTS[0];
  const activeRecord = ownIdentityProfiles.find((p) => p.profileType === activeType);
  const activeBg = resolveProfileBackground(activeRecord || profile, activeType);

  const createdByType = useMemo(() => {
    const map = new Map<IdentityProfileType, IdentityProfile>();
    for (const item of ownIdentityProfiles) {
      map.set(item.profileType, item);
    }
    return map;
  }, [ownIdentityProfiles]);

  // Sort created profiles with Pinned ones first, then standard blueprint order
  const sortedCreatedProfiles = useMemo(() => {
    const pinIndex = new Map<IdentityProfileType, number>();
    prefs.pinnedTypes.forEach((t, idx) => pinIndex.set(t, idx));
    return [...ownIdentityProfiles].sort((a, b) => {
      const aPinned = pinIndex.has(a.profileType);
      const bPinned = pinIndex.has(b.profileType);
      if (aPinned && !bPinned) return -1;
      if (!aPinned && bPinned) return 1;
      if (aPinned && bPinned) {
        return (pinIndex.get(a.profileType) ?? 99) - (pinIndex.get(b.profileType) ?? 99);
      }
      return 0;
    });
  }, [ownIdentityProfiles, prefs.pinnedTypes]);

  const uncreatedBlueprints = PROFILE_TYPE_BLUEPRINTS.filter((bp) => !createdByType.has(bp.type));

  const handleOpenClick = () => {
    if (!profile) {
      onRequireAuth();
      return;
    }
    setOpen(true);
  };

  const handleSelectCreated = async (type: IdentityProfileType) => {
    if (!profile) {
      onRequireAuth();
      return;
    }
    setMenuOpenForType(null);
    if (type === activeType) {
      setOpen(false);
      return;
    }
    setSwitchingType(type);
    try {
      await onSwitchPersona(type, { syncCover: prefs.syncCoverOnSwitch });
      setOpen(false);
    } finally {
      setSwitchingType(null);
    }
  };

  const handleCopyRoleSummary = async (ip: IdentityProfile) => {
    if (!profile) return;
    const bp = PROFILE_TYPE_BLUEPRINTS.find((b) => b.type === ip.profileType);
    const lines = [
      `${ip.emojiBadge || bp?.emoji || '👤'} ${ip.displayTitle}`,
      `Main Account: ${profile.displayName} (@${profile.username})`,
      `Role Type: ${bp?.label || ip.profileType} · ${ip.visibility}`,
      ip.headline ? ip.headline : bp?.defaultHeadline || '',
      `${ip.locationName}, ${ip.country}`,
    ].filter(Boolean);
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedType(ip.profileType);
      window.setTimeout(() => setCopiedType(null), 1800);
    } catch {
      // ignore clipboard errors
    }
    setMenuOpenForType(null);
  };

  const scrollSlideRail = (dir: 'left' | 'right') => {
    if (!slideRailRef.current) return;
    const delta = dir === 'left' ? -220 : 220;
    slideRailRef.current.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const triggerLabel = activeRecord
    ? `${activeRecord.emojiBadge || activeBlueprint.emoji} ${activeBlueprint.shortLabel}`
    : `${activeBlueprint.emoji} ${activeBlueprint.shortLabel}`;

  const renderQuickRoleShortcuts = () => {
    if (!profile || !onQuickAction) return null;
    return (
      <div className="flex flex-wrap items-center gap-1.5 pt-2">
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            onOpenProfileStudio(activeType);
          }}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-teal-500/60 min-h-[36px]"
        >
          <Settings2 className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
          <span>{activeBlueprint.shortLabel} Tools</span>
        </button>

        {activeType === 'business' && (
          <>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onQuickAction({ openShopId: activeRecord?.shopId || undefined });
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-teal-600 text-white text-[11px] font-semibold hover:bg-teal-700 min-h-[36px]"
            >
              <Store className="w-3.5 h-3.5" />
              <span>{activeRecord?.shopId ? 'Open Linked Shop →' : 'Create Shop →'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onQuickAction({ openSection: 'ads' });
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[36px]"
            >
              <Megaphone className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span>Promote Offer</span>
            </button>
          </>
        )}

        {activeType === 'creator' && (
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onQuickAction({
                openSection: 'feed',
                prefillText: `✨ New dispatch from ${activeRecord?.displayTitle || profile.displayName} (${activeRecord?.publishCadence || 'Creator Update'}): `,
              });
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-teal-600 text-white text-[11px] font-semibold hover:bg-teal-700 min-h-[36px]"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Creator Dispatch →</span>
          </button>
        )}

        {activeType === 'job' && (
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onQuickAction({
                openSection: 'feed',
                prefillText:
                  activeRecord?.careerMode === 'hiring_talent'
                    ? `📣 Hiring for ${activeRecord?.jobTitle || 'a key role'} (${activeRecord?.workMode || 'remote'})! Reach out via encrypted DM on ShareKaroo.`
                    : `🎯 Open to work as ${activeRecord?.jobTitle || 'Specialist'} (${activeRecord?.workMode || 'remote'}). View my resume & career profile!`,
              });
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-teal-600 text-white text-[11px] font-semibold hover:bg-teal-700 min-h-[36px]"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Share Career Post →</span>
          </button>
        )}

        {activeType === 'company_owner' && (
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onQuickAction({
                openSection: 'feed',
                prefillText: `🏢 ${activeRecord?.companyName || profile.displayName} Update (${activeRecord?.companyStage || 'HQ'} · ${activeRecord?.teamSize || 'Team'}): `,
              });
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-teal-600 text-white text-[11px] font-semibold hover:bg-teal-700 min-h-[36px]"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Company Update →</span>
          </button>
        )}

        {activeType !== prefs.defaultFallbackType && (
          <button
            type="button"
            onClick={() => handleSelectCreated(prefs.defaultFallbackType)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200 text-[11px] font-semibold hover:bg-amber-100 dark:hover:bg-amber-900/40 min-h-[36px]"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Back to {prefs.defaultFallbackType === 'personal' ? 'Personal' : prefs.defaultFallbackType}</span>
          </button>
        )}
      </div>
    );
  };

  return (
    <>
      {variant === 'inline' ? (
        <button
          type="button"
          onClick={handleOpenClick}
          title="Switch active profile persona for this post"
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-teal-500/60 transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${className}`}
        >
          <ArrowRightLeft className={`w-3.5 h-3.5 shrink-0 ${activeBg.tintTokens.textClass}`} />
          <span>Post as: {triggerLabel}</span>
          <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
        </button>
      ) : variant === 'bar' ? (
        <button
          type="button"
          onClick={handleOpenClick}
          title="Quick switch between your created profiles"
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-teal-500/60 transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${className}`}
        >
          <Layers className={`w-3.5 h-3.5 shrink-0 ${activeBg.tintTokens.textClass}`} />
          <span>{triggerLabel}</span>
          <span className="font-mono text-[10px] text-teal-600 dark:text-teal-400 tabular-nums">
            ({ownIdentityProfiles.length}/7)
          </span>
          <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
        </button>
      ) : (
        <button
          type="button"
          onClick={handleOpenClick}
          title="Switch between your 7 identity profiles"
          className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-800 dark:text-slate-100 text-xs font-semibold hover:border-teal-500/60 transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${className}`}
        >
          <Layers className={`w-3.5 h-3.5 shrink-0 ${activeBg.tintTokens.textClass}`} />
          <span className="max-w-[125px] truncate">{triggerLabel}</span>
          <span className="hidden sm:inline font-mono text-[10px] text-teal-600 dark:text-teal-400 tabular-nums">
            {ownIdentityProfiles.length}/7
          </span>
          <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        </button>
      )}

      {open &&
        profile &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Quick Profile Switcher"
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4"
            onClick={() => setOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full sm:max-w-2xl max-h-[90vh] bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
            >
              {/* Modal Top Bar with Clean 2-Tab Switcher (No Nested Drawer or Redundant Dropdown) */}
              <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Crown className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {profile.displayName} (@{profile.username})
                    </h2>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    Main Account Controller · {ownIdentityProfiles.length}/7 role profiles
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => setModalTab('switch')}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap min-h-[32px] ${
                        modalTab === 'switch'
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Switch Profile
                    </button>
                    <button
                      type="button"
                      onClick={() => setModalTab('settings')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap min-h-[32px] ${
                        modalTab === 'settings'
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <SlidersHorizontal className="w-3 h-3" />
                      <span>Pins &amp; Settings</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Close profile switcher"
                    className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[40px] min-w-[40px] flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Scrollable Body */}
              <div className="p-4 sm:p-5 overflow-y-auto space-y-5 flex-1">
                {modalTab === 'settings' ? (
                  <div className="space-y-4 text-xs">
                    <div className="rounded-xl border border-teal-200 dark:border-teal-900/60 bg-teal-50/70 dark:bg-teal-950/30 p-3 space-y-1">
                      <p className="font-bold text-teal-800 dark:text-teal-200 flex items-center gap-1.5">
                        <Crown className="w-3.5 h-3.5" />
                        Main Account Has Full Control
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                        Every role profile belongs only to <strong>@{profile.username}</strong>. Switching changes your active badge and tools instantly without losing friends, wallet balance, or verification.
                      </p>
                    </div>

                    <div className="space-y-2">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        Switch Behavior Toggles
                      </p>
                      <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
                        <span className="font-medium text-slate-700 dark:text-slate-200">
                          Auto-apply cover on switch
                        </span>
                        <input
                          type="checkbox"
                          checked={prefs.syncCoverOnSwitch}
                          onChange={(e) => updatePrefs({ syncCoverOnSwitch: e.target.checked })}
                          className="rounded text-teal-600"
                        />
                      </label>
                      <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
                        <span className="font-medium text-slate-700 dark:text-slate-200">
                          Show pinned quick bar in app
                        </span>
                        <input
                          type="checkbox"
                          checked={prefs.showQuickSwitchBar}
                          onChange={(e) => updatePrefs({ showQuickSwitchBar: e.target.checked })}
                          className="rounded text-teal-600"
                        />
                      </label>
                      <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1">
                        <label className="block text-[11px] text-slate-500">
                          Default Reset / Fallback Profile
                        </label>
                        <select
                          value={prefs.defaultFallbackType}
                          onChange={(e) =>
                            updatePrefs({ defaultFallbackType: e.target.value as IdentityProfileType })
                          }
                          className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1.5 text-xs"
                        >
                          {PROFILE_TYPE_BLUEPRINTS.filter((b) => b.type !== 'private').map((bp) => (
                            <option key={bp.type} value={bp.type}>
                              {bp.emoji} {bp.shortLabel}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        Pinned Quick-Switch Order ({prefs.pinnedTypes.length})
                      </p>
                      {prefs.pinnedTypes.length === 0 ? (
                        <p className="text-[11px] text-slate-500">
                          Tap the Pin icon on any profile to keep it at the top.
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {prefs.pinnedTypes.map((pt, idx) => {
                            const bp = PROFILE_TYPE_BLUEPRINTS.find((b) => b.type === pt);
                            if (!bp) return null;
                            return (
                              <div
                                key={pt}
                                className="flex items-center justify-between gap-2 p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900"
                              >
                                <span className="font-semibold truncate">
                                  {bp.emoji} {bp.shortLabel}
                                </span>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() => movePinOrder(pt, 'left')}
                                    aria-label={`Move ${bp.shortLabel} up`}
                                    className="p-1.5 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-30"
                                  >
                                    <ArrowLeft className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={idx === prefs.pinnedTypes.length - 1}
                                    onClick={() => movePinOrder(pt, 'right')}
                                    aria-label={`Move ${bp.shortLabel} down`}
                                    className="p-1.5 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-30"
                                  >
                                    <ArrowRight className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => togglePinType(pt)}
                                    aria-label={`Unpin ${bp.shortLabel}`}
                                    className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-rose-600"
                                  >
                                    <PinOff className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          onOpenProfileStudio(activeType);
                        }}
                        className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-teal-600 text-white font-semibold"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Layers className="w-3.5 h-3.5" />
                          <span>7-Profile Studio</span>
                        </span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      {onVisitOwnProfile && (
                        <button
                          type="button"
                          onClick={() => {
                            setOpen(false);
                            onVisitOwnProfile();
                          }}
                          className="flex items-center justify-between px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 font-semibold text-slate-700 dark:text-slate-200"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <User className="w-3.5 h-3.5 text-teal-600" />
                            <span>Main Account &amp; Bio</span>
                          </span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {onQuickAction && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setOpen(false);
                              onQuickAction({ openSection: 'wallet' });
                            }}
                            className="flex items-center justify-between px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 font-semibold text-slate-700 dark:text-slate-200"
                          >
                            <span className="inline-flex items-center gap-1.5">
                              <Wallet className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Wallets &amp; Balances</span>
                            </span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpen(false);
                              onQuickAction({ openSection: 'security' });
                            }}
                            className="flex items-center justify-between px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 font-semibold text-slate-700 dark:text-slate-200"
                          >
                            <span className="inline-flex items-center gap-1.5">
                              <Shield className="w-3.5 h-3.5 text-amber-600" />
                              <span>Identity Security &amp; MFA</span>
                            </span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ) : (
                  <>
                {/* Pinned Quick-Switch Horizontal Slidebar with Arrow Buttons */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                      <Pin className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                      <span>1-Tap Profile Slidebar (Pinned First)</span>
                    </p>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => scrollSlideRail('left')}
                        aria-label="Scroll profiles left"
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => scrollSlideRail('right')}
                        aria-label="Scroll profiles right"
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div
                    ref={slideRailRef}
                    className="flex items-center gap-2 overflow-x-auto pb-1 scroll-smooth"
                  >
                    {PROFILE_TYPE_BLUEPRINTS.slice()
                      .sort((a, b) => {
                        const ap = prefs.pinnedTypes.includes(a.type);
                        const bp = prefs.pinnedTypes.includes(b.type);
                        if (ap && !bp) return -1;
                        if (!ap && bp) return 1;
                        return prefs.pinnedTypes.indexOf(a.type) - prefs.pinnedTypes.indexOf(b.type);
                      })
                      .map((bp) => {
                        const created = createdByType.has(bp.type);
                        const isLive = activeType === bp.type;
                        const isPinned = prefs.pinnedTypes.includes(bp.type);
                        return (
                          <button
                            key={bp.type}
                            type="button"
                            onClick={() =>
                              created ? handleSelectCreated(bp.type) : (setOpen(false), onOpenProfileStudio(bp.type))
                            }
                            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 min-h-[40px] transition-colors ${
                              isLive
                                ? 'border-teal-600 bg-teal-600 text-white'
                                : created
                                ? 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 hover:border-teal-500/60'
                                : 'border-dashed border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-teal-500'
                            }`}
                          >
                            {isPinned && (
                              <Pin className={`w-3 h-3 shrink-0 ${isLive ? 'text-teal-100' : 'text-teal-600 dark:text-teal-400'}`} />
                            )}
                            <span>{bp.emoji}</span>
                            <span>{bp.shortLabel}</span>
                            {!created && <Plus className="w-3 h-3 opacity-75" />}
                          </button>
                        );
                      })}
                  </div>
                </div>

                {/* Active Profile Master Overview + Shortcuts */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50 dark:bg-slate-950">
                  <ProfileBannerSurface
                    source={activeRecord || profile}
                    fallbackType={activeType}
                    alt={activeRecord?.displayTitle || profile.displayName}
                    className="h-20"
                  >
                    <div className="absolute inset-x-3.5 bottom-2 flex items-end justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">
                          {activeRecord?.emojiBadge || activeBlueprint.emoji}{' '}
                          {activeRecord?.displayTitle || profile.displayName}
                        </p>
                        <p className="text-[10px] text-white/90 truncate">
                          {ROLE_TOOLKIT_META[activeType].ownershipScope}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-teal-200 shrink-0">
                        <CheckCircle2 className="w-3 h-3" />
                        Active Now
                      </span>
                    </div>
                  </ProfileBannerSurface>
                  <div className="p-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={prefs.syncCoverOnSwitch}
                          onChange={(e) => updatePrefs({ syncCoverOnSwitch: e.target.checked })}
                          className="rounded text-teal-600"
                        />
                        <span>Sync cover theme automatically when switching</span>
                      </label>
                      {onVisitOwnProfile && (
                        <button
                          type="button"
                          onClick={() => {
                            setOpen(false);
                            onVisitOwnProfile();
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-600 dark:text-teal-400 hover:underline"
                        >
                          <Crown className="w-3 h-3" />
                          <span>Main Account Hub →</span>
                        </button>
                      )}
                    </div>
                    {renderQuickRoleShortcuts()}
                  </div>
                </div>

                {/* Created Profiles — 1-Click Switcher with Pin & Three-Dot Menu */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      Your Created Role Profiles ({sortedCreatedProfiles.length})
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onOpenProfileStudio();
                      }}
                      className="text-xs font-semibold text-teal-600 dark:text-teal-400 hover:underline"
                    >
                      Open 7-Profile Studio →
                    </button>
                  </div>

                  {sortedCreatedProfiles.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-4 text-center space-y-2">
                      <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        No specialized profiles customized yet
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Pick any role below to create your Personal, Business, Professional, Company, Job, Private Vault, or Creator identity.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {sortedCreatedProfiles.map((ip) => {
                        const bp =
                          PROFILE_TYPE_BLUEPRINTS.find((b) => b.type === ip.profileType) ||
                          PROFILE_TYPE_BLUEPRINTS[0];
                        const bg = resolveProfileBackground(ip, ip.profileType);
                        const isActive = activeType === ip.profileType;
                        const isBusy = switchingType === ip.profileType;
                        const isPinned = prefs.pinnedTypes.includes(ip.profileType);
                        const isMenuOpen = menuOpenForType === ip.profileType;
                        const isCopied = copiedType === ip.profileType;

                        return (
                          <div
                            key={ip.id}
                            className={`relative rounded-xl border transition-colors flex flex-col justify-between ${
                              isActive
                                ? `${bg.tintTokens.borderClass} ${bg.tintTokens.softBgClass}`
                                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950'
                            }`}
                          >
                            <ProfileBannerSurface
                              source={ip}
                              fallbackType={ip.profileType}
                              alt={ip.displayTitle}
                              className="h-12 rounded-t-xl"
                            >
                              <div className="absolute inset-x-2.5 bottom-1.5 flex items-center justify-between gap-2">
                                <span className="text-[11px] font-bold text-white truncate">
                                  {ip.emojiBadge || bp.emoji} {bp.shortLabel}
                                </span>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => togglePinType(ip.profileType)}
                                    aria-label={isPinned ? `Unpin ${bp.shortLabel}` : `Pin ${bp.shortLabel}`}
                                    title={isPinned ? 'Unpin from quick bar' : 'Pin to top quick bar'}
                                    className={`p-1 rounded-md text-white transition-colors ${
                                      isPinned ? 'bg-teal-600/90' : 'bg-black/40 hover:bg-black/65'
                                    }`}
                                  >
                                    {isPinned ? <Pin className="w-3 h-3" /> : <PinOff className="w-3 h-3" />}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setMenuOpenForType((prev) =>
                                        prev === ip.profileType ? null : ip.profileType
                                      )
                                    }
                                    aria-label={`${bp.shortLabel} options menu`}
                                    className="p-1 rounded-md bg-black/45 hover:bg-black/70 text-white"
                                  >
                                    <MoreVertical className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            </ProfileBannerSurface>

                            {isMenuOpen && (
                              <div className="absolute right-2 top-11 z-20 w-48 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl py-1 text-xs">
                                <button
                                  type="button"
                                  onClick={() => handleSelectCreated(ip.profileType)}
                                  className="w-full px-3 py-2 text-left font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between"
                                >
                                  <span>{isActive ? 'Currently Active' : 'Switch Live'}</span>
                                  <ArrowRight className="w-3.5 h-3.5 text-teal-600" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    togglePinType(ip.profileType);
                                    setMenuOpenForType(null);
                                  }}
                                  className="w-full px-3 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                                >
                                  {isPinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5 text-teal-600" />}
                                  <span>{isPinned ? 'Unpin from Slidebar' : 'Pin to Slidebar'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setMenuOpenForType(null);
                                    setOpen(false);
                                    onOpenProfileStudio(ip.profileType);
                                  }}
                                  className="w-full px-3 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                                >
                                  <Settings2 className="w-3.5 h-3.5" />
                                  <span>Edit Tools &amp; Cover</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleCopyRoleSummary(ip)}
                                  className="w-full px-3 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                                >
                                  {isCopied ? <Check className="w-3.5 h-3.5 text-teal-600" /> : <Copy className="w-3.5 h-3.5" />}
                                  <span>{isCopied ? 'Summary Copied' : 'Copy Role Card'}</span>
                                </button>
                              </div>
                            )}

                            <div className="p-3 space-y-2">
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                  {ip.displayTitle}
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                  {ip.visibility === 'private'
                                    ? 'Locked Vault'
                                    : ip.visibility === 'followers'
                                    ? 'Followers Circle'
                                    : 'Public'}{' '}
                                  · {ip.headline || bp.defaultHeadline}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 pt-1">
                                {isActive ? (
                                  <span className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-teal-600/15 text-teal-700 dark:text-teal-300 text-[11px] font-bold min-h-[36px]">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>Active Now</span>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleSelectCreated(ip.profileType)}
                                    className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-[11px] font-semibold hover:opacity-90 disabled:opacity-50 min-h-[36px]"
                                  >
                                    <ArrowRightLeft className="w-3 h-3" />
                                    <span>{isBusy ? 'Switching...' : 'Switch →'}</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpen(false);
                                    onOpenProfileStudio(ip.profileType);
                                  }}
                                  aria-label={`Configure ${bp.shortLabel} tools and settings`}
                                  title="Configure tools, background & settings"
                                  className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[36px]"
                                >
                                  <Settings2 className="w-3.5 h-3.5" />
                                  <span>Tools</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Uncreated Slots — 1-Tap Create */}
                {uncreatedBlueprints.length > 0 && (
                  <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      Create Remaining Role Profiles ({uncreatedBlueprints.length} available)
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {uncreatedBlueprints.map((bp) => (
                        <button
                          key={bp.type}
                          type="button"
                          onClick={() => {
                            setOpen(false);
                            onOpenProfileStudio(bp.type);
                          }}
                          className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-teal-500 hover:bg-teal-50/40 dark:hover:bg-teal-950/20 text-left transition-colors min-h-[48px]"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="text-lg shrink-0">{bp.emoji}</span>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                {bp.shortLabel}
                              </p>
                              <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                {bp.tagline}
                              </p>
                            </div>
                          </div>
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 text-[10px] font-bold shrink-0">
                            <Plus className="w-3 h-3" />
                            Create
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                  </>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
