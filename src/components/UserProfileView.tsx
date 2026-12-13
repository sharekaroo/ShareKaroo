import React, { useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  Bell,
  BellRing,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Compass,
  Copy,
  Crown,
  Edit3,
  Flag,
  Gift,
  Globe,
  KeyRound,
  Layers,
  Lock,
  MapPin,
  MoreVertical,
  Palette,
  Pin,
  PinOff,
  RotateCcw,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  UserX,
  Wallet,
  X,
} from 'lucide-react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  AdvertisementItem,
  AdminGovernanceConfig,
  FriendshipEdge,
  IdentityProfile,
  IdentityProfileType,
  MarketListing,
  PostItem,
  PrivacyLevel,
  PublicProfile,
  SettlementType,
  ShopStore,
  UserClassificationAssignment,
  VALIDATION_LIMITS,
} from '../types/sharekaroo';
import {
  ALL_COUNTRIES_LIST,
  formatMoney,
  HERO_ASSET_PATHS,
  MARKET_ASSET_PATHS,
  PROFILE_TYPE_BLUEPRINTS,
  SHOP_BANNER_PRESETS,
} from '../data/globalLocations';
import {
  DEFAULT_ADMIN_GOVERNANCE,
  GOVERNANCE_TINT_CLASSES,
  resolveMemberClassification,
} from '../data/userGovernance';
import {
  ProfileBackgroundSource,
  resolveProfileBackground,
} from '../data/profileBackgrounds';
import { formatPresence, getTimestampMillis } from '../lib/presence';
import { ROLE_TOOLKIT_META, useProfilePreferences } from '../lib/profilePreferences';
import { useSafetyReports } from '../lib/safety';
import { detectUserCountryAndCurrency, getCurrencyForCountry } from '../lib/geoCurrency';
import { CurrencySelector } from './CurrencySelector';
import { SponsoredAdCard } from './SponsoredAdCard';
import { ProfileBannerSurface } from './ProfileBannerSurface';
import { ProfileBackgroundPicker } from './ProfileBackgroundPicker';

interface UserProfileViewProps {
  viewedProfile: PublicProfile;
  currentUser: PublicProfile | null;
  allProfiles: PublicProfile[];
  posts: PostItem[];
  listings?: MarketListing[];
  identityProfiles?: IdentityProfile[];
  shops?: ShopStore[];
  governance?: AdminGovernanceConfig;
  userClassifications?: Record<string, UserClassificationAssignment>;
  profileAds?: AdvertisementItem[];
  allowProfileAds?: boolean;
  onAdImpression?: (ad: AdvertisementItem) => void;
  onAdCtaClick?: (ad: AdvertisementItem) => void;
  onOpenAdsStudio?: () => void;
  preferredCurrency?: string;
  followingIds: string[];
  subscribedIds: string[];
  friendships: FriendshipEdge[];
  onBack: () => void;
  onVisitProfile: (target: PublicProfile) => void;
  onFollowToggle: (target: PublicProfile) => void;
  onSubscribeToggle: (target: PublicProfile) => void;
  onSendFriendRequest: (target: PublicProfile) => void;
  onAcceptFriendRequest: (edge: FriendshipEdge, requesterProfile?: PublicProfile) => void;
  onRemoveFriendship: (edge: FriendshipEdge, peerProfile?: PublicProfile) => void;
  onOpenMessage: (target: PublicProfile) => void;
  onOpenSendGift?: (target: PublicProfile) => void;
  onOpenSendMoney?: (target: PublicProfile) => void;
  onOpenMarketplace?: () => void;
  onOpenShop?: (shopId: string) => void;
  onOpenMultiProfileStudio?: (type?: IdentityProfileType) => void;
  onQuickSwitchPersona?: (type: IdentityProfileType, options?: { syncCover?: boolean }) => Promise<void> | void;
  onEditOwnProfile: () => void;
  onChangeCurrency?: (code: string) => void;
  onOpenWallet?: () => void;
  blockedUidSet?: Set<string>;
  onToggleBlockUser?: (target: PublicProfile) => void;
  nowMs?: number;
}

export const UserProfileView: React.FC<UserProfileViewProps> = ({
  viewedProfile,
  currentUser,
  allProfiles,
  posts,
  listings = [],
  identityProfiles = [],
  shops = [],
  governance = DEFAULT_ADMIN_GOVERNANCE,
  userClassifications = {},
  profileAds = [],
  allowProfileAds = true,
  onAdImpression,
  onAdCtaClick,
  onOpenAdsStudio,
  preferredCurrency = 'USD',
  followingIds,
  subscribedIds,
  friendships,
  onBack,
  onVisitProfile,
  onFollowToggle,
  onSubscribeToggle,
  onSendFriendRequest,
  onAcceptFriendRequest,
  onRemoveFriendship,
  onOpenMessage,
  onOpenSendGift,
  onOpenSendMoney,
  onOpenMarketplace,
  onOpenShop,
  onOpenMultiProfileStudio,
  onQuickSwitchPersona,
  onEditOwnProfile,
  onChangeCurrency,
  onOpenWallet,
  blockedUidSet,
  onToggleBlockUser,
  nowMs,
}) => {
  const [activeTab, setActiveTab] = useState<'posts' | 'storefront' | 'connections'>('posts');
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);
  const [previewRoleOnHero, setPreviewRoleOnHero] = useState(false);
  const [showBgEditor, setShowBgEditor] = useState(false);
  const [showQuickEdit, setShowQuickEdit] = useState(false);
  const [qeDisplayName, setQeDisplayName] = useState(viewedProfile.displayName || '');
  const [qeBio, setQeBio] = useState(viewedProfile.bio || '');
  const [qeCountry, setQeCountry] = useState(viewedProfile.country || 'United States');
  const [qeCity, setQeCity] = useState(viewedProfile.cityOrVillage || '');
  const [qeSettlement, setQeSettlement] = useState<SettlementType>(viewedProfile.settlementType || 'city');
  const [qePrivacy, setQePrivacy] = useState<PrivacyLevel>(viewedProfile.privacyLevel || 'public');
  const [qeShowOnline, setQeShowOnline] = useState<boolean>(viewedProfile.showOnlineStatus !== false);
  const [qeCurrency, setQeCurrency] = useState<string>(viewedProfile.preferredCurrency || preferredCurrency || 'USD');
  const [savingQuickEdit, setSavingQuickEdit] = useState(false);
  const [quickEditFeedback, setQuickEditFeedback] = useState<string | null>(null);
  const [editingTarget, setEditingTarget] = useState<'main' | string>('main');
  const [draftBg, setDraftBg] = useState<ProfileBackgroundSource>(() => {
    const r = resolveProfileBackground(viewedProfile, viewedProfile.activeProfileType || 'personal');
    return {
      backgroundMode: r.mode,
      backgroundPreset: r.presetId,
      backgroundImageUrl: r.imageUrl || '',
      backgroundTint: r.tint,
    };
  });
  const [savingBg, setSavingBg] = useState(false);
  const [bgFeedback, setBgFeedback] = useState<string | null>(null);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const roleSlideRef = useRef<HTMLDivElement | null>(null);
  const isOwnProfile = currentUser?.uid === viewedProfile.uid;
  const isViewedUserBlocked = Boolean(!isOwnProfile && blockedUidSet?.has(viewedProfile.uid));

  const { prefs, togglePinType } = useProfilePreferences(currentUser?.uid);
  const { submitReport, hasReported } = useSafetyReports(currentUser?.uid);
  const profileReported = hasReported('user', viewedProfile.uid);

  const displayedProfileAd = useMemo(() => {
    if (!allowProfileAds || profileAds.length === 0) return null;
    return profileAds.find((ad) => ad.ownerId === viewedProfile.uid) || profileAds[0];
  }, [allowProfileAds, profileAds, viewedProfile.uid]);

  const visibleRoles = useMemo(() => {
    const raw = identityProfiles.filter((ip) => {
      if (ip.ownerId !== viewedProfile.uid) return false;
      if (!isOwnProfile && ip.profileType === 'private') return false;
      return true;
    });
    if (!isOwnProfile) return raw;
    const pinIdx = new Map<IdentityProfileType, number>();
    prefs.pinnedTypes.forEach((t, i) => pinIdx.set(t, i));
    return [...raw].sort((a, b) => {
      const ap = pinIdx.has(a.profileType);
      const bp = pinIdx.has(b.profileType);
      if (ap && !bp) return -1;
      if (!ap && bp) return 1;
      if (ap && bp) return (pinIdx.get(a.profileType) ?? 99) - (pinIdx.get(b.profileType) ?? 99);
      return 0;
    });
  }, [identityProfiles, viewedProfile.uid, isOwnProfile, prefs.pinnedTypes]);

  const activeRolePreview = useMemo(() => {
    if (visibleRoles.length === 0) return null;
    if (selectedRoleId) {
      const matched = visibleRoles.find((r) => r.id === selectedRoleId);
      if (matched) return matched;
    }
    if (viewedProfile.activeProfileType) {
      const byActive = visibleRoles.find((r) => r.profileType === viewedProfile.activeProfileType);
      if (byActive) return byActive;
    }
    return visibleRoles[0];
  }, [visibleRoles, selectedRoleId, viewedProfile.activeProfileType]);

  const handleCopyProfileSummary = async () => {
    const summary = [
      `${viewedProfile.displayName} (@${viewedProfile.username})`,
      viewedProfile.activeProfileLabel ? `Active Role: ${viewedProfile.activeProfileLabel}` : 'Main Account',
      `${viewedProfile.cityOrVillage}, ${viewedProfile.country}`,
      viewedProfile.bio || '',
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard.writeText(summary);
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 1800);
    } catch {
      // ignore clipboard errors
    }
    setMoreMenuOpen(false);
  };

  const scrollRolesRail = (dir: 'left' | 'right') => {
    if (!roleSlideRef.current) return;
    roleSlideRef.current.scrollBy({ left: dir === 'left' ? -200 : 200, behavior: 'smooth' });
  };

  const ownedShops = useMemo(() => {
    return shops.filter(
      (s) => s.ownerId === viewedProfile.uid && (isOwnProfile || s.status === 'active')
    );
  }, [shops, viewedProfile.uid, isOwnProfile]);

  const presence = formatPresence(
    viewedProfile.lastSeenAt,
    viewedProfile.showOnlineStatus !== false,
    nowMs ?? Date.now()
  );
  const memberTrust = useMemo(
    () =>
      resolveMemberClassification(
        viewedProfile,
        governance,
        userClassifications[viewedProfile.uid]
      ),
    [viewedProfile, governance, userClassifications]
  );
  const isFollowing = followingIds.includes(viewedProfile.uid);
  const isSubscribed = subscribedIds.includes(viewedProfile.uid);

  const friendshipEdge = useMemo(() => {
    if (!currentUser || isOwnProfile) return undefined;
    return friendships.find(
      (f) => f.users.includes(currentUser.uid) && f.users.includes(viewedProfile.uid)
    );
  }, [currentUser, isOwnProfile, friendships, viewedProfile.uid]);

  const userPosts = useMemo(() => {
    return posts
      .filter(
        (p) =>
          p.authorId === viewedProfile.uid &&
          !p.isDeleted &&
          (!p.postStatus || p.postStatus === 'published')
      )
      .sort((a, b) => {
        if (Boolean(a.isPinned) !== Boolean(b.isPinned)) return a.isPinned ? -1 : 1;
        return getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt);
      });
  }, [posts, viewedProfile.uid]);

  const sellerListings = useMemo(() => {
    return listings
      .filter((l) => l.sellerId === viewedProfile.uid && l.status === 'active')
      .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
  }, [listings, viewedProfile.uid]);

  const incomingRequests = useMemo(() => {
    if (!currentUser) return [];
    return friendships.filter(
      (f) => f.status === 'pending' && f.recipientId === currentUser.uid
    );
  }, [friendships, currentUser]);

  const acceptedFriendProfiles = useMemo(() => {
    if (!currentUser) return [];
    const friendUids = friendships
      .filter((f) => f.status === 'accepted')
      .map((f) => f.users.find((id) => id !== currentUser.uid))
      .filter((id): id is string => Boolean(id));
    return friendUids.map((uid) => {
      const found = allProfiles.find((p) => p.uid === uid);
      return { uid, profile: found };
    });
  }, [friendships, currentUser, allProfiles]);

  const subscribedProfiles = useMemo(() => {
    return subscribedIds
      .map((uid) => allProfiles.find((p) => p.uid === uid))
      .filter((p): p is PublicProfile => Boolean(p));
  }, [subscribedIds, allProfiles]);

  const heroSource =
    previewRoleOnHero && activeRolePreview ? activeRolePreview : showBgEditor && isOwnProfile && editingTarget === 'main' ? draftBg : viewedProfile;
  const heroFallbackType =
    previewRoleOnHero && activeRolePreview
      ? activeRolePreview.profileType
      : viewedProfile.activeProfileType || 'personal';
  const resolvedHeroBg = resolveProfileBackground(heroSource, heroFallbackType);

  const openBgEditorForTarget = (target: 'main' | IdentityProfile) => {
    if (target === 'main') {
      const r = resolveProfileBackground(viewedProfile, viewedProfile.activeProfileType || 'personal');
      setEditingTarget('main');
      setDraftBg({
        backgroundMode: r.mode,
        backgroundPreset: r.presetId,
        backgroundImageUrl: r.imageUrl || '',
        backgroundTint: r.tint,
      });
    } else {
      const r = resolveProfileBackground(target, target.profileType);
      setEditingTarget(target.id);
      setDraftBg({
        backgroundMode: r.mode,
        backgroundPreset: r.presetId,
        backgroundImageUrl: r.imageUrl || '',
        backgroundTint: r.tint,
      });
    }
    setBgFeedback(null);
    setShowBgEditor(true);
  };

  const handleSaveInlineBackground = async () => {
    if (!isOwnProfile) return;
    setSavingBg(true);
    setBgFeedback(null);
    try {
      if (editingTarget === 'main') {
        const r = resolveProfileBackground(draftBg, viewedProfile.activeProfileType || 'personal');
        await updateDoc(doc(db, 'publicProfiles', viewedProfile.uid), {
          backgroundMode: r.mode,
          backgroundPreset: r.presetId.slice(0, VALIDATION_LIMITS.BG_PRESET_MAX),
          backgroundImageUrl: (draftBg.backgroundImageUrl || '').slice(0, VALIDATION_LIMITS.BG_IMAGE_MAX),
          backgroundTint: r.tint,
          updatedAt: serverTimestamp(),
        });
        setBgFeedback('Main account background saved.');
      } else {
        const roleDoc = visibleRoles.find((r) => r.id === editingTarget);
        if (!roleDoc) return;
        const r = resolveProfileBackground(draftBg, roleDoc.profileType);
        await updateDoc(doc(db, 'identityProfiles', roleDoc.id), {
          backgroundMode: r.mode,
          backgroundPreset: r.presetId.slice(0, VALIDATION_LIMITS.BG_PRESET_MAX),
          backgroundImageUrl: (draftBg.backgroundImageUrl || '').slice(0, VALIDATION_LIMITS.BG_IMAGE_MAX),
          backgroundTint: r.tint,
          updatedAt: serverTimestamp(),
        });
        setSelectedRoleId(roleDoc.id);
        setBgFeedback(`${roleDoc.displayTitle} background saved.`);
      }
      setShowBgEditor(false);
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.UPDATE,
        editingTarget === 'main' ? `publicProfiles/${viewedProfile.uid}` : `identityProfiles/${editingTarget}`
      );
    } finally {
      setSavingBg(false);
    }
  };

  const openQuickEditPanel = () => {
    setQeDisplayName(viewedProfile.displayName || '');
    setQeBio(viewedProfile.bio || '');
    setQeCountry(viewedProfile.country || 'United States');
    setQeCity(viewedProfile.cityOrVillage || '');
    setQeSettlement(viewedProfile.settlementType || 'city');
    setQePrivacy(viewedProfile.privacyLevel || 'public');
    setQeShowOnline(viewedProfile.showOnlineStatus !== false);
    setQeCurrency(viewedProfile.preferredCurrency || preferredCurrency || 'USD');
    setQuickEditFeedback(null);
    setShowQuickEdit((prev) => !prev);
  };

  const handleAutoDetectProfileLocation = () => {
    const detected = detectUserCountryAndCurrency();
    setQeCountry(detected.country);
    setQeCurrency(detected.currencyCode);
    setQuickEditFeedback(`Detected ${detected.country} (${detected.currencyCode}). Save Profile to apply.`);
  };

  const handleSaveQuickProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwnProfile) return;
    setSavingQuickEdit(true);
    setQuickEditFeedback(null);
    try {
      const nextCur = (qeCurrency || 'USD').toUpperCase();
      await updateDoc(doc(db, 'publicProfiles', viewedProfile.uid), {
        displayName: (qeDisplayName.trim() || viewedProfile.displayName).slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX),
        bio: qeBio.trim().slice(0, VALIDATION_LIMITS.BIO_MAX),
        country: (qeCountry.trim() || 'Global').slice(0, 64),
        cityOrVillage: (qeCity.trim() || 'Global Hub').slice(0, 80),
        settlementType: qeSettlement,
        privacyLevel: qePrivacy,
        showOnlineStatus: qeShowOnline,
        preferredCurrency: nextCur,
        updatedAt: serverTimestamp(),
      });
      onChangeCurrency?.(nextCur);
      setQuickEditFeedback('Profile, currency, and privacy saved.');
      setShowQuickEdit(false);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `publicProfiles/${viewedProfile.uid}`);
    } finally {
      setSavingQuickEdit(false);
    }
  };

  return (
    <div className="space-y-6 relative">
      {/* Top Return Bar with Single Consolidated Options Menu */}
      <div className="flex items-center justify-between gap-2 relative">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>

        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
            Main ID · @{viewedProfile.username}
          </span>
          <button
            type="button"
            onClick={() => setMoreMenuOpen((prev) => !prev)}
            aria-label="Profile options menu"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px]"
          >
            <MoreVertical className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            <span className="hidden sm:inline">Options</span>
          </button>
        </div>

        {moreMenuOpen && (
          <>
            <div
              className="fixed inset-0 z-20"
              onClick={() => setMoreMenuOpen(false)}
              aria-hidden="true"
            />
            <div className="absolute right-0 top-11 z-30 w-60 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl py-1 text-xs">
              <button
                type="button"
                onClick={handleCopyProfileSummary}
                className="w-full px-3.5 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
              >
                {copiedSummary ? <Check className="w-3.5 h-3.5 text-teal-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedSummary ? 'Copied Profile Info' : 'Copy Profile Summary'}</span>
              </button>
              {previewRoleOnHero && (
                <button
                  type="button"
                  onClick={() => {
                    setPreviewRoleOnHero(false);
                    setMoreMenuOpen(false);
                  }}
                  className="w-full px-3.5 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                >
                  <Crown className="w-3.5 h-3.5 text-amber-600" />
                  <span>Restore Main Account Cover</span>
                </button>
              )}
              {isOwnProfile ? (
                <>
                  {onOpenMultiProfileStudio && (
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        onOpenMultiProfileStudio();
                      }}
                      className="w-full px-3.5 py-2 text-left font-semibold text-teal-700 dark:text-teal-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Layers className="w-3.5 h-3.5" />
                        <span>Open 7-Profile Studio</span>
                      </span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      onEditOwnProfile();
                    }}
                    className="w-full px-3.5 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                  >
                    <Settings2 className="w-3.5 h-3.5 text-teal-600" />
                    <span>Main Account Security &amp; Bio</span>
                  </button>
                  {onQuickSwitchPersona && viewedProfile.activeProfileType !== prefs.defaultFallbackType && (
                    <button
                      type="button"
                      onClick={() => {
                        onQuickSwitchPersona(prefs.defaultFallbackType);
                        setMoreMenuOpen(false);
                      }}
                      className="w-full px-3.5 py-2 text-left text-amber-700 dark:text-amber-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Switch Back to Main Personal</span>
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      onOpenMessage(viewedProfile);
                    }}
                    className="w-full px-3.5 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                  >
                    <Lock className="w-3.5 h-3.5 text-teal-600" />
                    <span>Encrypted Message</span>
                  </button>
                  {onOpenSendMoney && (
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        onOpenSendMoney(viewedProfile);
                      }}
                      className="w-full px-3.5 py-2 text-left text-teal-700 dark:text-teal-300 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                    >
                      <Coins className="w-3.5 h-3.5" />
                      <span>Send Money</span>
                    </button>
                  )}
                  {onToggleBlockUser && (
                    <button
                      type="button"
                      onClick={() => {
                        onToggleBlockUser(viewedProfile);
                        setMoreMenuOpen(false);
                      }}
                      className={`w-full px-3.5 py-2 text-left flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 ${
                        isViewedUserBlocked
                          ? 'text-teal-700 dark:text-teal-300 font-semibold'
                          : 'text-rose-600 dark:text-rose-400 font-semibold'
                      }`}
                    >
                      <UserX className="w-3.5 h-3.5" />
                      <span>
                        {isViewedUserBlocked
                          ? `Unblock @${viewedProfile.username}`
                          : `Block @${viewedProfile.username}`}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      submitReport({
                        targetType: 'user',
                        targetId: viewedProfile.uid,
                        targetLabel: `@${viewedProfile.username} (${viewedProfile.displayName})`,
                        reason: 'Reported from user profile menu',
                      });
                      setMoreMenuOpen(false);
                    }}
                    className="w-full px-3.5 py-2 text-left flex items-center gap-2 hover:bg-amber-50 dark:hover:bg-amber-950/30 text-amber-700 dark:text-amber-300 font-semibold"
                  >
                    <Flag className="w-3.5 h-3.5" />
                    <span>{profileReported ? 'Profile Reported' : `Report @${viewedProfile.username}`}</span>
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </div>

      {isViewedUserBlocked && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-rose-800 dark:text-rose-200 min-w-0">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>
              You blocked @{viewedProfile.username}. Their posts, listings, and DMs are hidden for your safety.
            </span>
          </div>
          {onToggleBlockUser && (
            <button
              type="button"
              onClick={() => onToggleBlockUser(viewedProfile)}
              className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-semibold whitespace-nowrap shrink-0"
            >
              Unblock User
            </button>
          )}
        </div>
      )}

      {/* Main Profile Header Card */}
      <section className={`rounded-xl border bg-white dark:bg-slate-900 overflow-hidden ${resolvedHeroBg.tintTokens.borderClass}`}>
        <ProfileBannerSurface
          source={heroSource}
          fallbackType={heroFallbackType}
          alt={`${viewedProfile.displayName} cover`}
          className="h-32 sm:h-40"
        >
          <div className="absolute top-3 inset-x-3 flex items-center justify-between gap-2 z-10">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/50 backdrop-blur-xs text-[11px] font-medium text-white/95 border border-white/15">
              {previewRoleOnHero && activeRolePreview ? (
                <Layers className="w-3.5 h-3.5 text-teal-300" />
              ) : (
                <Crown className="w-3.5 h-3.5 text-amber-300" />
              )}
              <span>
                {previewRoleOnHero && activeRolePreview
                  ? `Role Preview: ${activeRolePreview.emojiBadge} ${activeRolePreview.displayTitle}`
                  : `Main Account · ${resolvedHeroBg.label}`}
              </span>
            </span>

            <div className="flex items-center gap-1.5">
              {previewRoleOnHero && (
                <button
                  type="button"
                  onClick={() => setPreviewRoleOnHero(false)}
                  className="px-2.5 py-1.5 rounded-lg bg-black/55 backdrop-blur-xs text-[11px] font-semibold text-white border border-white/20 hover:bg-black/75"
                >
                  Main Cover
                </button>
              )}
              {isOwnProfile && (
                <button
                  type="button"
                  onClick={() => {
                    if (showBgEditor) {
                      setShowBgEditor(false);
                    } else {
                      openBgEditorForTarget('main');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-black/55 backdrop-blur-xs text-[11px] font-semibold text-white border border-white/20 hover:bg-black/75"
                >
                  <Palette className="w-3.5 h-3.5" />
                  <span>{showBgEditor ? 'Close Studio' : 'Customize Cover'}</span>
                </button>
              )}
            </div>
          </div>
        </ProfileBannerSurface>

        <div className="px-5 pb-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 -mt-10 relative z-10">
            <div className="flex items-end gap-4">
              <img
                src={viewedProfile.avatarUrl || HERO_ASSET_PATHS.explorerAvatar}
                alt={viewedProfile.displayName}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = HERO_ASSET_PATHS.explorerAvatar;
                }}
                className="w-20 h-20 rounded-2xl object-cover border-4 border-white dark:border-slate-900 bg-slate-100 dark:bg-slate-800 shrink-0"
              />
              <div className="pt-2 min-w-0">
                <div className="flex items-center gap-1.5">
                  <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white truncate">
                    {viewedProfile.displayName}
                  </h1>
                  {viewedProfile.verifiedIdentity && (
                    <ShieldCheck
                      className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0"
                      aria-label="Verified Identity"
                    />
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  @{viewedProfile.username}
                  {viewedProfile.activeProfileLabel && (
                    <>
                      <span aria-hidden="true"> · </span>
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {viewedProfile.activeProfileLabel}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true"> · </span>
                  <span
                    className={
                      presence.isOnline
                        ? 'text-teal-600 dark:text-teal-400 font-semibold'
                        : 'text-slate-500 dark:text-slate-400'
                    }
                  >
                    {presence.label}
                  </span>
                </p>
              </div>
            </div>

            {isOwnProfile ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={openQuickEditPanel}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 min-h-[40px] ${
                    showQuickEdit
                      ? 'bg-teal-600 text-white'
                      : 'bg-slate-900 dark:bg-teal-600 text-white hover:opacity-90'
                  }`}
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>{showQuickEdit ? 'Close Quick Edit' : 'Quick Edit'}</span>
                </button>
                {onOpenWallet && (
                  <button
                    type="button"
                    onClick={onOpenWallet}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 min-h-[40px]"
                  >
                    <Wallet className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                    <span>Wallet</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onEditOwnProfile}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 min-h-[40px]"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                  <span>Security &amp; 2FA</span>
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onFollowToggle(viewedProfile)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                    isFollowing
                      ? 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                      : 'bg-slate-900 dark:bg-teal-600 text-white hover:opacity-90'
                  }`}
                >
                  {isFollowing ? <UserCheck className="w-3.5 h-3.5 text-teal-600 dark:text-teal-300" /> : <UserPlus className="w-3.5 h-3.5" />}
                  <span>{isFollowing ? 'Following' : 'Follow'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onSubscribeToggle(viewedProfile)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                    isSubscribed
                      ? 'border border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300'
                      : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {isSubscribed ? <BellRing className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
                  <span>{isSubscribed ? 'Subscribed' : 'Subscribe'}</span>
                </button>

                {!friendshipEdge && (
                  <button
                    type="button"
                    onClick={() => onSendFriendRequest(viewedProfile)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 min-h-[40px]"
                  >
                    <Users className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                    <span>Add Friend</span>
                  </button>
                )}

                {friendshipEdge?.status === 'pending' && friendshipEdge.requesterId === currentUser?.uid && (
                  <button
                    type="button"
                    onClick={() => onRemoveFriendship(friendshipEdge, viewedProfile)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-800 text-xs font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 whitespace-nowrap shrink-0 min-h-[40px]"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>Cancel Request</span>
                  </button>
                )}

                {friendshipEdge?.status === 'pending' && friendshipEdge.recipientId === currentUser?.uid && (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onAcceptFriendRequest(friendshipEdge, viewedProfile)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 whitespace-nowrap shrink-0 min-h-[40px]"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Accept Friend</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveFriendship(friendshipEdge, viewedProfile)}
                      aria-label="Decline friend request"
                      className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 min-h-[40px] min-w-[40px] flex items-center justify-center"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {friendshipEdge?.status === 'accepted' && (
                  <button
                    type="button"
                    onClick={() => onRemoveFriendship(friendshipEdge, viewedProfile)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/30 text-xs font-semibold text-teal-700 dark:text-teal-300 hover:bg-rose-50 dark:hover:bg-rose-950/30 hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-200 whitespace-nowrap shrink-0 min-h-[40px]"
                  >
                    <UserMinus className="w-3.5 h-3.5" />
                    <span>Friends</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onOpenMessage(viewedProfile)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold hover:opacity-90 whitespace-nowrap shrink-0 min-h-[40px]"
                >
                  <Lock className="w-3.5 h-3.5 text-teal-400" />
                  <span>Message</span>
                </button>

                {onOpenSendGift && (
                  <button
                    type="button"
                    onClick={() => onOpenSendGift(viewedProfile)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-xs font-semibold hover:bg-amber-100 dark:hover:bg-amber-900/40 whitespace-nowrap shrink-0 min-h-[40px]"
                  >
                    <Gift className="w-3.5 h-3.5" />
                    <span>Send Gift</span>
                  </button>
                )}

                {onOpenSendMoney && (
                  <button
                    type="button"
                    onClick={() => onOpenSendMoney(viewedProfile)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-teal-300 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/30 text-teal-800 dark:text-teal-300 text-xs font-semibold hover:bg-teal-100 dark:hover:bg-teal-900/40 whitespace-nowrap shrink-0 min-h-[40px]"
                  >
                    <Coins className="w-3.5 h-3.5" />
                    <span>Send Money</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Bio & Regional Origin */}
          <div className="mt-4 space-y-2">
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              {viewedProfile.bio || 'Global explorer sharing updates across cities, islands, and villages on ShareKaroo.'}
            </p>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                {viewedProfile.cityOrVillage}, {viewedProfile.country}
              </span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{viewedProfile.settlementType}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <Globe className="w-3.5 h-3.5" />
                {viewedProfile.language.toUpperCase()}
              </span>
              {isOwnProfile && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={onEditOwnProfile}
                    className="inline-flex items-center gap-1 font-semibold text-teal-700 dark:text-teal-300 hover:underline"
                  >
                    <Lock className="w-3 h-3" />
                    <span>
                      {viewedProfile.privacyLevel === 'private'
                        ? 'Private Profile'
                        : viewedProfile.privacyLevel === 'followers'
                        ? 'Followers Only'
                        : 'Public Profile'}
                    </span>
                  </button>
                </>
              )}
            </div>

            {memberTrust.badgeVisible && (
              <div className="pt-1 space-y-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                  <span
                    className={`font-semibold ${GOVERNANCE_TINT_CLASSES[memberTrust.primaryClass.colorTint].text}`}
                  >
                    {memberTrust.primaryClass.emoji} {memberTrust.primaryClass.label}
                  </span>
                  {memberTrust.extraClasses.slice(0, 4).map((extra) => (
                    <React.Fragment key={extra.id}>
                      <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        {extra.emoji} {extra.label}
                      </span>
                    </React.Fragment>
                  ))}
                </div>
                {memberTrust.keywords.length > 0 && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Traits: {memberTrust.keywords.join(' · ')}
                  </p>
                )}
                {memberTrust.publicEndorsement && (
                  <p className="text-[11px] italic text-teal-700 dark:text-teal-300">
                    &ldquo;{memberTrust.publicEndorsement}&rdquo;
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Tabular Social & Gift Metrics Strip */}
          <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
            <div>
              <p className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {viewedProfile.postsCount}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Posts</p>
            </div>
            <div>
              <p className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {viewedProfile.followersCount}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Followers</p>
            </div>
            <div>
              <p className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {viewedProfile.followingCount}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Following</p>
            </div>
            <div>
              <p className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {viewedProfile.subscribersCount ?? 0}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Subscribers</p>
            </div>
            <div>
              <p className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {viewedProfile.friendsCount ?? 0}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Friends</p>
            </div>
            <div>
              <p className="text-base font-bold font-mono tabular-nums text-teal-600 dark:text-teal-400">
                {viewedProfile.giftsReceivedCount ?? 0}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Gifts</p>
            </div>
          </div>

          {quickEditFeedback && !showQuickEdit && (
            <p className="mt-3 text-xs font-medium text-teal-700 dark:text-teal-300">
              {quickEditFeedback}
            </p>
          )}

          {isOwnProfile && showQuickEdit && (
            <form
              onSubmit={handleSaveQuickProfile}
              className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 rounded-xl bg-slate-50 dark:bg-slate-950 p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                    Quick Edit Profile, Currency &amp; Privacy
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Update your public card in one place · auto-detect your country &amp; local currency anytime.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAutoDetectProfileLocation}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 text-[11px] font-semibold hover:bg-teal-100 whitespace-nowrap shrink-0"
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span>Auto-Detect Country &amp; Currency</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Display Name
                  </label>
                  <input
                    type="text"
                    value={qeDisplayName}
                    onChange={(e) => setQeDisplayName(e.target.value)}
                    maxLength={VALIDATION_LIMITS.DISPLAY_NAME_MAX}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white min-h-[40px]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Profile Visibility
                  </label>
                  <select
                    value={qePrivacy}
                    onChange={(e) => setQePrivacy(e.target.value as PrivacyLevel)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white min-h-[40px]"
                  >
                    <option value="public">Public (Global Searchable)</option>
                    <option value="followers">Followers Only</option>
                    <option value="private">Private (Safety Lock)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <select
                  aria-label="Country"
                  value={qeCountry}
                  onChange={(e) => {
                    const nextCountry = e.target.value;
                    setQeCountry(nextCountry);
                    const matchedCur = getCurrencyForCountry(nextCountry);
                    if (matchedCur) setQeCurrency(matchedCur);
                  }}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white min-h-[40px]"
                >
                  {ALL_COUNTRIES_LIST.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={qeCity}
                  onChange={(e) => setQeCity(e.target.value)}
                  placeholder="City, island, or village"
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white min-h-[40px]"
                />
                <select
                  aria-label="Settlement Type"
                  value={qeSettlement}
                  onChange={(e) => setQeSettlement(e.target.value as SettlementType)}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white min-h-[40px]"
                >
                  <option value="city">City</option>
                  <option value="island">Island</option>
                  <option value="village">Village</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Bio
                </label>
                <textarea
                  rows={2}
                  value={qeBio}
                  onChange={(e) => setQeBio(e.target.value)}
                  maxLength={VALIDATION_LIMITS.BIO_MAX}
                  placeholder="Share a short bio with the community..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Preferred Wallet, Market &amp; Profile Currency (Defaults: USD · EUR · GBP + 160+ World Currencies)
                </label>
                <CurrencySelector
                  value={qeCurrency}
                  onChange={setQeCurrency}
                  ariaLabel="Quick edit preferred currency"
                  showQuickDefaults
                  showFullName
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={qeShowOnline}
                    onChange={(e) => setQeShowOnline(e.target.checked)}
                    className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                  />
                  <span>Show when I am online (Presence Indicator)</span>
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowQuickEdit(false)}
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 min-h-[38px]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingQuickEdit}
                    className="px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-50 min-h-[38px]"
                  >
                    {savingQuickEdit ? 'Saving...' : 'Save Profile'}
                  </button>
                </div>
              </div>

              {quickEditFeedback && (
                <p className="text-xs text-teal-700 dark:text-teal-300">{quickEditFeedback}</p>
              )}
            </form>
          )}

          {bgFeedback && !showBgEditor && (
            <p className="mt-3 text-xs font-medium text-teal-700 dark:text-teal-300">
              {bgFeedback}
            </p>
          )}

          {isOwnProfile && showBgEditor && (
            <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  Customize Which Profile?
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openBgEditorForTarget('main')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                      editingTarget === 'main'
                        ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300'
                        : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    👤 Main Cover
                  </button>
                  {visibleRoles.map((role) => {
                    const bp = PROFILE_TYPE_BLUEPRINTS.find((b) => b.type === role.profileType);
                    return (
                      <button
                        key={role.id}
                        type="button"
                        onClick={() => openBgEditorForTarget(role)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                          editingTarget === role.id
                            ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300'
                            : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {role.emojiBadge || bp?.emoji} {bp?.shortLabel || role.profileType}
                      </button>
                    );
                  })}
                </div>
              </div>

              <ProfileBackgroundPicker
                value={draftBg}
                fallbackType={
                  editingTarget === 'main'
                    ? viewedProfile.activeProfileType || 'personal'
                    : visibleRoles.find((r) => r.id === editingTarget)?.profileType || 'personal'
                }
                previewTitle={
                  editingTarget === 'main'
                    ? viewedProfile.displayName
                    : visibleRoles.find((r) => r.id === editingTarget)?.displayTitle || viewedProfile.displayName
                }
                previewSubtitle={`@${viewedProfile.username} · ${viewedProfile.cityOrVillage}, ${viewedProfile.country}`}
                previewEmoji={
                  editingTarget === 'main'
                    ? '👤'
                    : visibleRoles.find((r) => r.id === editingTarget)?.emojiBadge || '✨'
                }
                onChange={setDraftBg}
              />

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowBgEditor(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 min-h-[36px]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={savingBg}
                  onClick={handleSaveInlineBackground}
                  className="px-4 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-50 min-h-[36px]"
                >
                  {savingBg ? 'Saving...' : 'Save Background'}
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 7-Profile Multi-Identity Strip */}
      {(visibleRoles.length > 0 || isOwnProfile) && (
        <motion.section
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18 }}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                <h2 className="text-xs font-bold text-slate-900 dark:text-white">
                  Role Profiles Owned by @{viewedProfile.username} ({visibleRoles.length}{isOwnProfile ? '/7' : ''})
                </h2>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {isOwnProfile
                  ? 'Tap any tab to preview or switch live; pin your favorites for 1-tap switching across devices.'
                  : 'All roles share one verified owner identity. Pick a role card to inspect role tools and storefront.'}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {visibleRoles.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => scrollRolesRail('left')}
                    aria-label="Scroll role tabs left"
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollRolesRail('right')}
                    aria-label="Scroll role tabs right"
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
              {isOwnProfile && onOpenMultiProfileStudio && (
                <button
                  type="button"
                  onClick={() => onOpenMultiProfileStudio()}
                  className="text-xs font-semibold text-teal-600 dark:text-teal-400 hover:underline ml-1"
                >
                  7-Profile Studio →
                </button>
              )}
            </div>
          </div>

          {visibleRoles.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Create Personal, Private Vault, Business, Professional, Company Owner, Job, and Creator roles under your single Main ID.
            </p>
          ) : (
            <>
              <div ref={roleSlideRef} className="flex items-center gap-1.5 overflow-x-auto pb-1 scroll-smooth">
                {visibleRoles.map((role) => {
                  const bp = PROFILE_TYPE_BLUEPRINTS.find((b) => b.type === role.profileType);
                  const selected = activeRolePreview?.id === role.id;
                  const roleBg = resolveProfileBackground(role, role.profileType);
                  const isPinned = isOwnProfile && prefs.pinnedTypes.includes(role.profileType);
                  const isLive = viewedProfile.activeProfileType === role.profileType;
                  return (
                    <button
                      key={role.id}
                      type="button"
                      onClick={() => setSelectedRoleId(role.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors min-h-[38px] ${
                        selected
                          ? `${roleBg.tintTokens.borderClass} ${roleBg.tintTokens.softBgClass} ${roleBg.tintTokens.textClass}`
                          : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {isPinned && <Pin className="w-3 h-3 text-teal-600 dark:text-teal-400 shrink-0" />}
                      <span>{role.emojiBadge || bp?.emoji}</span>
                      <span>{bp?.shortLabel || role.profileType}</span>
                      {isLive && (
                        <CheckCircle2 className="w-3 h-3 text-teal-600 dark:text-teal-400 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>

              {activeRolePreview && (() => {
                const roleBg = resolveProfileBackground(activeRolePreview, activeRolePreview.profileType);
                const isPinned = prefs.pinnedTypes.includes(activeRolePreview.profileType);
                return (
                  <div className={`rounded-xl border overflow-hidden bg-slate-50 dark:bg-slate-950 ${roleBg.tintTokens.borderClass}`}>
                    <ProfileBannerSurface
                      source={activeRolePreview}
                      fallbackType={activeRolePreview.profileType}
                      alt={`${activeRolePreview.displayTitle} role banner`}
                      className="h-20"
                    >
                      <div className="absolute inset-x-3.5 bottom-2 flex items-end justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate">
                            {activeRolePreview.emojiBadge} {activeRolePreview.displayTitle}
                          </p>
                          <p className="text-[10px] text-white/85 truncate">
                            {ROLE_TOOLKIT_META[activeRolePreview.profileType].ownershipScope}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {isOwnProfile && (
                            <button
                              type="button"
                              onClick={() => togglePinType(activeRolePreview.profileType)}
                              title={isPinned ? 'Unpin from quick bar' : 'Pin to quick bar'}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold border ${
                                isPinned
                                  ? 'bg-teal-600 text-white border-teal-400/50'
                                  : 'bg-black/50 text-white border-white/20 hover:bg-black/70'
                              }`}
                            >
                              {isPinned ? <Pin className="w-3 h-3" /> : <PinOff className="w-3 h-3" />}
                              <span>{isPinned ? 'Pinned' : 'Pin'}</span>
                            </button>
                          )}
                          {isOwnProfile && onQuickSwitchPersona && (
                            currentUser?.activeProfileType === activeRolePreview.profileType ? (
                              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-teal-600/90 text-[10px] font-bold text-white border border-teal-400/50">
                                <CheckCircle2 className="w-3 h-3" />
                                Active Now
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onQuickSwitchPersona(activeRolePreview.profileType)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-teal-600 text-[10px] font-semibold text-white hover:bg-teal-700"
                              >
                                <ArrowRightLeft className="w-3 h-3" />
                                <span>Set Active →</span>
                              </button>
                            )
                          )}
                          <button
                            type="button"
                            onClick={() => setPreviewRoleOnHero((prev) => !prev)}
                            className="px-2 py-1 rounded-md bg-black/50 backdrop-blur-xs text-[10px] font-semibold text-white border border-white/20 hover:bg-black/70"
                          >
                            {previewRoleOnHero ? 'Showing on Hero' : 'Preview Cover'}
                          </button>
                          {isOwnProfile && (
                            <button
                              type="button"
                              onClick={() => openBgEditorForTarget(activeRolePreview)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-black/50 backdrop-blur-xs text-[10px] font-semibold text-white border border-white/20 hover:bg-black/70"
                            >
                              <Palette className="w-3 h-3" />
                              <span>Edit Cover</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </ProfileBannerSurface>

                    <div className="p-3.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {activeRolePreview.headline ? (
                          <p className={`text-[11px] font-semibold ${roleBg.tintTokens.textClass}`}>
                            {activeRolePreview.headline}
                          </p>
                        ) : (
                          <span />
                        )}
                        <div className="flex flex-wrap items-center gap-1.5">
                          {isOwnProfile && onOpenMultiProfileStudio && (
                            <button
                              type="button"
                              onClick={() => onOpenMultiProfileStudio(activeRolePreview.profileType)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-teal-500/60"
                            >
                              <Settings2 className="w-3 h-3 text-teal-600 dark:text-teal-400" />
                              <span>Tools &amp; Settings</span>
                            </button>
                          )}
                          {activeRolePreview.shopId && onOpenShop && (
                            <button
                              type="button"
                              onClick={() => onOpenShop(activeRolePreview.shopId!)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-600 text-white text-[11px] font-semibold"
                            >
                              <Store className="w-3 h-3" />
                              <span>Open Shop</span>
                            </button>
                          )}
                        </div>
                      </div>
                      {activeRolePreview.bio && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          {activeRolePreview.bio}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                        {activeRolePreview.statusMood && <span>Mood: {activeRolePreview.statusMood}</span>}
                        {activeRolePreview.profileType === 'professional' && activeRolePreview.hourlyRateUsd != null && (
                          <span className="font-mono text-slate-700 dark:text-slate-200">
                            💼 {formatMoney(activeRolePreview.hourlyRateUsd, preferredCurrency)}/hr · {activeRolePreview.experienceYears || 0} yrs exp
                          </span>
                        )}
                        {activeRolePreview.profileType === 'company_owner' && activeRolePreview.companyName && (
                          <span>
                            🏢 {activeRolePreview.companyName} ({activeRolePreview.companyStage || 'HQ'} · {activeRolePreview.teamSize || 'Team'})
                          </span>
                        )}
                        {activeRolePreview.profileType === 'job' && activeRolePreview.jobTitle && (
                          <span>
                            🎯 {activeRolePreview.jobTitle} · {activeRolePreview.workMode} ·{' '}
                            {activeRolePreview.salaryMinUsd != null && activeRolePreview.salaryMaxUsd != null
                              ? `${formatMoney(activeRolePreview.salaryMinUsd, preferredCurrency)}–${formatMoney(activeRolePreview.salaryMaxUsd, preferredCurrency)}`
                              : ''}
                          </span>
                        )}
                        {activeRolePreview.profileType === 'business' && activeRolePreview.businessHours && (
                          <span>🕒 {activeRolePreview.businessHours}</span>
                        )}
                        {activeRolePreview.profileType === 'creator' && activeRolePreview.subscriberPerk && (
                          <span>✨ Perk: {activeRolePreview.subscriberPerk}</span>
                        )}
                        {activeRolePreview.skills && activeRolePreview.skills.length > 0 && (
                          <span>Skills: {activeRolePreview.skills.join(', ')}</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()}
            </>
          )}
        </motion.section>
      )}

      {/* Admin-Allowed Sponsored Profile Promotion */}
      {displayedProfileAd && (
        <SponsoredAdCard
          ad={displayedProfileAd}
          variant="profile"
          onImpression={onAdImpression}
          onCtaClick={(clicked) => onAdCtaClick?.(clicked)}
          onVisitAdvertiser={onVisitProfile}
          onOpenAdsStudio={onOpenAdsStudio}
        />
      )}

      {isOwnProfile && allowProfileAds && onOpenAdsStudio && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Promote your shop, services, new offers, or video ads across ShareKaroo.
          </p>
          <button
            type="button"
            onClick={onOpenAdsStudio}
            className="px-3 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 whitespace-nowrap"
          >
            Open Ads &amp; Promotions Studio
          </button>
        </div>
      )}

      {/* Profile Content Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 w-fit overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab('posts')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
            activeTab === 'posts'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          Dispatches ({userPosts.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('storefront')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
            activeTab === 'storefront'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          Storefront ({sellerListings.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('connections')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
            activeTab === 'connections'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          {isOwnProfile ? 'Friends & Subscriptions' : 'Trust & Key Info'}
        </button>
      </div>

      {activeTab === 'posts' ? (
        userPosts.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              No public dispatches yet
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Updates shared by @{viewedProfile.username} will appear here in real time.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {userPosts.map((post) => (
              <article
                key={post.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    {post.isPinned && (
                      <>
                        <span className="font-semibold text-indigo-600 dark:text-indigo-400">Pinned</span>
                        <span aria-hidden="true"> · </span>
                      </>
                    )}
                    {post.groupName ? (
                      <>
                        <span className="font-semibold text-slate-700 dark:text-slate-200">{post.groupName}</span>
                        <span aria-hidden="true"> · </span>
                      </>
                    ) : post.pageName ? (
                      <>
                        <span className="font-semibold text-slate-700 dark:text-slate-200">{post.pageName}</span>
                        <span aria-hidden="true"> · </span>
                      </>
                    ) : null}
                    {post.locationName}, {post.country}
                    <span aria-hidden="true"> · </span>
                    <span className="capitalize">{post.settlementType}</span>
                    <span aria-hidden="true"> · </span>
                    {post.category}
                    {(post.editCount || 0) > 0 && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono text-amber-600 dark:text-amber-400">
                          Edited {post.editCount}×
                        </span>
                      </>
                    )}
                  </span>
                  <span className="font-mono tabular-nums">
                    {post.likesCount} likes · {post.commentsCount} replies
                  </span>
                </div>
                <p className="text-[15px] leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                  {post.content}
                </p>
                {post.tags && post.tags.length > 0 && (
                  <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
                    {post.tags.map((t) => `#${t}`).join(' · ')}
                  </p>
                )}
              </article>
            ))}
          </div>
        )
      ) : activeTab === 'storefront' ? (
        <div className="space-y-4">
          {ownedShops.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {ownedShops.map((shop) => (
                <div
                  key={shop.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col"
                >
                  <div className="relative h-24 bg-slate-900">
                    <img
                      src={shop.bannerUrl || SHOP_BANNER_PRESETS[0].url}
                      alt={shop.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover opacity-75"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 to-transparent flex items-end p-3">
                      <div className="flex items-center gap-2">
                        <span className="text-xl">{shop.emoji}</span>
                        <div>
                          <p className="text-xs font-bold text-white">{shop.name}</p>
                          <p className="text-[10px] text-teal-200 font-mono">/{shop.slug}</p>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="p-3.5 flex items-center justify-between gap-2">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {shop.followersCount} followers · {shop.cityOrVillage}
                    </p>
                    {onOpenShop && (
                      <button
                        type="button"
                        onClick={() => onOpenShop(shop.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700"
                      >
                        <Store className="w-3.5 h-3.5" />
                        <span>Visit Shop</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {sellerListings.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
            <ShoppingBag className="w-7 h-7 text-slate-400 mx-auto" />
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              No active marketplace listings
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Items offered for sale by @{viewedProfile.username} will appear here.
            </p>
            {onOpenMarketplace && (
              <button
                type="button"
                onClick={onOpenMarketplace}
                className="px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 min-h-[40px]"
              >
                Explore Global Marketplace
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {sellerListings.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col"
              >
                <div className="aspect-[4/3] bg-slate-100 dark:bg-slate-950 overflow-hidden">
                  <img
                    src={item.imageUrl || MARKET_ASSET_PATHS.ceramics}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between gap-2">
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {item.category} · {item.stock} in stock
                    </p>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5 line-clamp-2">
                      {item.title}
                    </h3>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                    <span className="text-sm font-bold font-mono tabular-nums text-teal-600 dark:text-teal-400">
                      {formatMoney(item.priceUsd, preferredCurrency)}
                    </span>
                    {onOpenMarketplace && (
                      <button
                        type="button"
                        onClick={onOpenMarketplace}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold"
                      >
                        View in Market
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {isOwnProfile && incomingRequests.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Incoming Friend Requests ({incomingRequests.length})
              </h2>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {incomingRequests.map((req) => {
                  const sender = allProfiles.find((p) => p.uid === req.requesterId);
                  return (
                    <div key={req.id} className="py-2.5 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => sender && onVisitProfile(sender)}
                        className="flex items-center gap-2.5 min-w-0 text-left"
                      >
                        <img
                          src={sender?.avatarUrl || HERO_ASSET_PATHS.explorerAvatar}
                          alt={sender?.displayName || 'Explorer'}
                          referrerPolicy="no-referrer"
                          className="w-9 h-9 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {sender?.displayName || 'ShareKaroo Member'}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            @{sender?.username || req.requesterId.slice(0, 8)}
                          </p>
                        </div>
                      </button>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onAcceptFriendRequest(req, sender)}
                          className="px-3 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 min-h-[36px]"
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveFriendship(req, sender)}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 min-h-[36px]"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {isOwnProfile && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Friends ({acceptedFriendProfiles.length})
              </h2>
              {acceptedFriendProfiles.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Visit any member profile in the Explorers Directory to send a friend request.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {acceptedFriendProfiles.map(({ uid, profile: fp }) => {
                    if (!fp) return null;
                    const pStatus = formatPresence(
                      fp.lastSeenAt,
                      fp.showOnlineStatus !== false,
                      nowMs ?? Date.now()
                    );
                    return (
                      <div
                        key={uid}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-2"
                      >
                        <button
                          type="button"
                          onClick={() => onVisitProfile(fp)}
                          className="flex items-center gap-2.5 min-w-0 text-left"
                        >
                          <img
                            src={fp.avatarUrl || HERO_ASSET_PATHS.explorerAvatar}
                            alt={fp.displayName}
                            referrerPolicy="no-referrer"
                            className="w-9 h-9 rounded-full object-cover shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {fp.displayName}
                            </p>
                            <p className={`text-[11px] truncate ${pStatus.isOnline ? 'text-teal-600 dark:text-teal-400 font-medium' : 'text-slate-500'}`}>
                              {pStatus.label}
                            </p>
                          </div>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          {onOpenSendGift && (
                            <button
                              type="button"
                              onClick={() => onOpenSendGift(fp)}
                              aria-label={`Send gift to ${fp.displayName}`}
                              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-amber-600 dark:text-amber-400"
                            >
                              <Gift className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenMessage(fp)}
                            aria-label={`Message ${fp.displayName}`}
                            className="p-2 rounded-lg bg-slate-900 dark:bg-teal-600 text-white"
                          >
                            <Lock className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {isOwnProfile && subscribedProfiles.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Priority Subscriptions ({subscribedProfiles.length})
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {subscribedProfiles.map((sp) => (
                  <button
                    key={sp.uid}
                    type="button"
                    onClick={() => onVisitProfile(sp)}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {sp.displayName}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        @{sp.username} · {sp.cityOrVillage}
                      </p>
                    </div>
                    <BellRing className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Identity &amp; Encryption Trust Card
            </h2>
            <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span>AI Biometric &amp; Document Status</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {viewedProfile.verifiedIdentity ? 'Verified Member' : 'Standard Account'}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span>Direct Message Cipher</span>
                <span className="font-mono text-slate-900 dark:text-slate-100">
                  ECDH P-256 / AES-GCM-256
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5">
                <span className="inline-flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-teal-600" />
                  Identity Public Key
                </span>
                <span className="font-mono text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
                  {viewedProfile.publicKeyJwk ? `${viewedProfile.publicKeyJwk.slice(0, 24)}...` : 'Provisioned on device'}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
