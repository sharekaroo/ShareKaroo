import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MotionConfig, motion, AnimatePresence } from 'motion/react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  Bell,
  CheckCircle2,
  Compass,
  Eye,
  EyeOff,
  Gift,
  Globe,
  HandHeart,
  Home,
  Layers,
  Lock,
  LogOut,
  Megaphone,
  Menu,
  Moon,
  Pin,
  Search,
  Shield,
  ShieldCheck,
  ShoppingBag,
  Store,
  Sun,
  User,
  UserPlus,
  Users,
  Wallet,
  WifiOff,
  X,
} from 'lucide-react';
import { onAuthStateChanged, signInWithPopup, signOut, User as FirebaseUser } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  increment,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testConnection,
} from './lib/firebase';
import {
  AdminGovernanceConfig,
  AdPlacement,
  AdSettings,
  AdvertisementItem,
  ADMIN_PRIMARY_EMAIL,
  ADMIN_TREASURY_TARGET_USD,
  AnalyticsEventItem,
  AppSection,
  CommunityGroup,
  DEFAULT_AD_SETTINGS,
  DEFAULT_DONATION_SETTINGS,
  DEFAULT_NOTIFICATION_PREFS,
  DEFAULT_WALLET_SETTINGS,
  DonationCampaign,
  DonationRecord,
  DonationSettings,
  FriendshipEdge,
  IdentityProfile,
  IdentityProfileType,
  MarketListing,
  MarketOrder,
  NearbyPlace,
  NotificationItem,
  NotificationPrefs,
  PostBookmark,
  PostItem,
  PublicProfile,
  ShopStore,
  SocialPage,
  StatusStoryItem,
  UserClassificationAssignment,
  UserPrivate,
  VerificationRecord,
  WalletAccount,
  WalletGlobalSettings,
  WalletTransaction,
  WalletUserPermission,
} from './types/sharekaroo';
import { DEFAULT_ADMIN_GOVERNANCE, mergeGovernanceConfig } from './data/userGovernance';
import type { AdminTab } from './components/AdminDashboardView';
import {
  getOfflineOutbox,
  getOfflinePlaces,
  getOfflinePosts,
  OfflinePlaceEntry,
  QueuedOfflinePost,
  removeOutboxItem,
} from './lib/offlineStore';
import { formatPresence, getTimestampMillis } from './lib/presence';
import { playNotificationChime } from './lib/imageUtils';
import { getLanguageDir, SUPPORTED_LANGUAGES, t } from './i18n/translations';
import {
  formatMoney,
  GLOBAL_HUBS,
  HERO_ASSET_PATHS,
  PROFILE_TYPE_BLUEPRINTS,
} from './data/globalLocations';
import { resolveProfileBackground } from './data/profileBackgrounds';
import { ProfileBannerSurface } from './components/ProfileBannerSurface';
import { CurrencySelector } from './components/CurrencySelector';
import { ProfileSwitcherActionContext, ProfileSwitcherButton } from './components/ProfileSwitcherButton';
import { useProfilePreferences } from './lib/profilePreferences';
import { detectUserCountryAndCurrency } from './lib/geoCurrency';
import { useAppSafetySettings, useBlockedUsers } from './lib/safety';
import { PWAInstallButton, useOnlineStatus } from './hooks/usePWAInstall';
import { FeedView } from './components/FeedView';
import { SponsoredAdCard } from './components/SponsoredAdCard';
import {
  AppNavigationDrawer,
  NavMenuEntry,
  QuickCreateMenuButton,
  SECTION_DESCRIPTIONS,
  UniversalQuickJumpModal,
} from './components/QuickNavigator';

const ROUTE_LOADERS: Partial<Record<AppSection, () => Promise<unknown>>> = {
  marketplace: () => import('./components/MarketplaceView'),
  donations: () => import('./components/DonationsView'),
  ads: () => import('./components/AdsStudioView'),
  profiles: () => import('./components/MultiProfileStudioView'),
  wallet: () => import('./components/WalletView'),
  explore: () => import('./components/ExploreNearbyView'),
  communities: () => import('./components/CommunitiesView'),
  messages: () => import('./components/MessagesView'),
  security: () => import('./components/IdentitySecurityView'),
  analytics: () => import('./components/AnalyticsOfflineView'),
  admin: () => import('./components/AdminDashboardView'),
  profile: () => import('./components/UserProfileView'),
};

function prefetchSection(section: AppSection): void {
  const loader = ROUTE_LOADERS[section];
  if (loader) {
    loader().catch(() => {});
  }
}

const MarketplaceView = lazy(() =>
  import('./components/MarketplaceView').then((m) => ({ default: m.MarketplaceView }))
);
const DonationsView = lazy(() =>
  import('./components/DonationsView').then((m) => ({ default: m.DonationsView }))
);
const MultiProfileStudioView = lazy(() =>
  import('./components/MultiProfileStudioView').then((m) => ({ default: m.MultiProfileStudioView }))
);
const WalletView = lazy(() =>
  import('./components/WalletView').then((m) => ({ default: m.WalletView }))
);
const ExploreNearbyView = lazy(() =>
  import('./components/ExploreNearbyView').then((m) => ({ default: m.ExploreNearbyView }))
);
const CommunitiesView = lazy(() =>
  import('./components/CommunitiesView').then((m) => ({ default: m.CommunitiesView }))
);
const MessagesView = lazy(() =>
  import('./components/MessagesView').then((m) => ({ default: m.MessagesView }))
);
const IdentitySecurityView = lazy(() =>
  import('./components/IdentitySecurityView').then((m) => ({ default: m.IdentitySecurityView }))
);
const AnalyticsOfflineView = lazy(() =>
  import('./components/AnalyticsOfflineView').then((m) => ({ default: m.AnalyticsOfflineView }))
);
const UserProfileView = lazy(() =>
  import('./components/UserProfileView').then((m) => ({ default: m.UserProfileView }))
);
const AdsStudioView = lazy(() =>
  import('./components/AdsStudioView').then((m) => ({ default: m.AdsStudioView }))
);
const AdminDashboardView = lazy(() =>
  import('./components/AdminDashboardView').then((m) => ({ default: m.AdminDashboardView }))
);
const NotificationsDrawer = lazy(() =>
  import('./components/NotificationsDrawer').then((m) => ({ default: m.NotificationsDrawer }))
);
const AuthOnboardingModal = lazy(() =>
  import('./components/AuthOnboardingModal').then((m) => ({ default: m.AuthOnboardingModal }))
);
const SendGiftMoneyModal = lazy(() =>
  import('./components/SendGiftMoneyModal').then((m) => ({ default: m.SendGiftMoneyModal }))
);

const SectionLoadingFallback: React.FC = () => (
  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 animate-pulse">
    <div className="h-5 w-44 rounded-lg bg-slate-200 dark:bg-slate-800" />
    <div className="h-32 w-full rounded-xl bg-slate-100 dark:bg-slate-800/70" />
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div className="h-24 rounded-xl bg-slate-100 dark:bg-slate-800/70" />
      <div className="h-24 rounded-xl bg-slate-100 dark:bg-slate-800/70" />
    </div>
  </div>
);

export default function App() {
  const isOnline = useOnlineStatus();

  // Theme & Localization
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('sharekaroo_theme');
    return saved ? saved === 'dark' : true;
  });
  const [language, setLanguage] = useState<string>(() => {
    return localStorage.getItem('sharekaroo_lang') || 'en';
  });
  const [preferredCurrency, setPreferredCurrency] = useState<string>(() => {
    const saved = localStorage.getItem('sharekaroo_currency');
    if (saved) return saved;
    return detectUserCountryAndCurrency().currencyCode;
  });
  const [marketTheaterMode, setMarketTheaterMode] = useState<boolean>(() => {
    return localStorage.getItem('sharekaroo_market_theater') === '1';
  });
  const [hideWalletBalance, setHideWalletBalance] = useState<boolean>(() => {
    return localStorage.getItem('sharekaroo_wallet_hide_balance') === '1';
  });
  const toggleMarketTheaterMode = () => {
    setMarketTheaterMode((prev) => {
      const next = !prev;
      localStorage.setItem('sharekaroo_market_theater', next ? '1' : '0');
      return next;
    });
  };

  // Google Maps Quota Banner state (Case A Demo Key)
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  // Navigation & Drawers
  const [activeSection, setActiveSection] = useState<AppSection>('feed');
  const [previousSection, setPreviousSection] = useState<AppSection>('feed');
  const [visitedProfile, setVisitedProfile] = useState<PublicProfile | null>(null);
  const [dmTargetProfile, setDmTargetProfile] = useState<PublicProfile | null>(null);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [mobileExplorersOpen, setMobileExplorersOpen] = useState(false);
  const [navDrawerOpen, setNavDrawerOpen] = useState(false);
  const [quickJumpOpen, setQuickJumpOpen] = useState(false);
  const [easyLargeMode, setEasyLargeMode] = useState<boolean>(() => {
    return localStorage.getItem('sharekaroo_easy_mode') === '1';
  });
  const [showWelcomeGuide, setShowWelcomeGuide] = useState<boolean>(() => {
    return localStorage.getItem('sharekaroo_hide_guide') !== '1';
  });
  const [composerIntent, setComposerIntent] = useState<{ mode: 'published' | 'scheduled'; nonce: number } | null>(null);
  const [feedInitialTab, setFeedInitialTab] = useState<'for_you' | 'saved' | 'drafts' | 'scheduled' | null>(null);
  const [initialCommunityHub, setInitialCommunityHub] = useState<{ kind: 'group' | 'page'; id: string } | null>(null);
  const [initialCommunityCreate, setInitialCommunityCreate] = useState<'groups' | 'pages' | null>(null);
  const [authModalMode, setAuthModalMode] = useState<'signin' | 'username' | 'mfa' | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [mfaVerifiedSession, setMfaVerifiedSession] = useState(false);
  const [prefillPost, setPrefillPost] = useState<string | undefined>(undefined);
  const [giftMoneyModal, setGiftMoneyModal] = useState<{
    open: boolean;
    mode: 'money' | 'gift';
    target: PublicProfile | null;
    amountUsd?: number;
    note?: string;
  }>({ open: false, mode: 'gift', target: null });
  const [liveToast, setLiveToast] = useState<{
    id: string;
    title: string;
    body: string;
    section: AppSection;
  } | null>(null);
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const notifBootstrappedRef = useRef<boolean>(false);
  const notificationPrefsRef = useRef<NotificationPrefs | undefined>(undefined);

  // Live Clock & Directory Filter State
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [directorySearch, setDirectorySearch] = useState('');
  const [directoryFilter, setDirectoryFilter] = useState<'all' | 'online' | 'friends'>('all');

  // Auth & User State
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [userPrivate, setUserPrivate] = useState<UserPrivate | null>(null);
  const [verificationRecord, setVerificationRecord] = useState<VerificationRecord | null>(null);
  const { prefs: profilePrefs } = useProfilePreferences(profile?.uid);
  const { blockedUsers, blockedUidSet, blockUser, unblockUser } = useBlockedUsers(profile?.uid);
  const { safetySettings, updateSafetySettings } = useAppSafetySettings(profile?.uid);
  // Cloud Data Collections
  const [publicPosts, setPublicPosts] = useState<PostItem[]>([]);
  const [ownPosts, setOwnPosts] = useState<PostItem[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(true);
  const [groups, setGroups] = useState<CommunityGroup[]>([]);
  const [ownGroups, setOwnGroups] = useState<CommunityGroup[]>([]);
  const [pages, setPages] = useState<SocialPage[]>([]);
  const [userBookmarks, setUserBookmarks] = useState<PostBookmark[]>([]);
  const autoPublishingIdsRef = useRef<Set<string>>(new Set());
  const [directoryProfiles, setDirectoryProfiles] = useState<PublicProfile[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [analyticsEvents, setAnalyticsEvents] = useState<AnalyticsEventItem[]>([]);
  const [followingIds, setFollowingIds] = useState<string[]>([]);
  const [subscribedIds, setSubscribedIds] = useState<string[]>([]);
  const [friendships, setFriendships] = useState<FriendshipEdge[]>([]);
  const [joinedGroupIds, setJoinedGroupIds] = useState<string[]>([]);
  const [followedPageIds, setFollowedPageIds] = useState<string[]>([]);
  const [wallet, setWallet] = useState<WalletAccount | null>(null);
  const [sentTransactions, setSentTransactions] = useState<WalletTransaction[]>([]);
  const [receivedTransactions, setReceivedTransactions] = useState<WalletTransaction[]>([]);
  const [publicListings, setPublicListings] = useState<MarketListing[]>([]);
  const [ownListings, setOwnListings] = useState<MarketListing[]>([]);
  const [buyerOrders, setBuyerOrders] = useState<MarketOrder[]>([]);
  const [sellerOrders, setSellerOrders] = useState<MarketOrder[]>([]);
  const [publicIdentityProfiles, setPublicIdentityProfiles] = useState<IdentityProfile[]>([]);
  const [ownIdentityProfiles, setOwnIdentityProfiles] = useState<IdentityProfile[]>([]);
  const [selectedProfileSlotForStudio, setSelectedProfileSlotForStudio] =
    useState<IdentityProfileType | null>(null);
  const [activeShops, setActiveShops] = useState<ShopStore[]>([]);
  const [ownShops, setOwnShops] = useState<ShopStore[]>([]);
  const [followedShopIds, setFollowedShopIds] = useState<string[]>([]);
  const [selectedShopIdForMarket, setSelectedShopIdForMarket] = useState<string | null>(null);
  const [adSettings, setAdSettings] = useState<AdSettings>(DEFAULT_AD_SETTINGS);
  const [approvedAds, setApprovedAds] = useState<AdvertisementItem[]>([]);
  const [ownAds, setOwnAds] = useState<AdvertisementItem[]>([]);
  const [adminAllAds, setAdminAllAds] = useState<AdvertisementItem[]>([]);
  const [statusStories, setStatusStories] = useState<StatusStoryItem[]>([]);
  const [donationSettings, setDonationSettings] = useState<DonationSettings>(DEFAULT_DONATION_SETTINGS);
  const [publicDonationCampaigns, setPublicDonationCampaigns] = useState<DonationCampaign[]>([]);
  const [ownDonationCampaigns, setOwnDonationCampaigns] = useState<DonationCampaign[]>([]);
  const [adminAllDonationCampaigns, setAdminAllDonationCampaigns] = useState<DonationCampaign[]>([]);
  const [publicDonations, setPublicDonations] = useState<DonationRecord[]>([]);
  const [ownGivenDonations, setOwnGivenDonations] = useState<DonationRecord[]>([]);
  const [ownReceivedDonations, setOwnReceivedDonations] = useState<DonationRecord[]>([]);
  const [adminAllDonations, setAdminAllDonations] = useState<DonationRecord[]>([]);
  const [adminGovernance, setAdminGovernance] = useState<AdminGovernanceConfig>(DEFAULT_ADMIN_GOVERNANCE);
  const [publicUserClassifications, setPublicUserClassifications] = useState<Record<string, UserClassificationAssignment>>({});
  const [ownUserClassification, setOwnUserClassification] = useState<UserClassificationAssignment | null>(null);
  const [adminAllUserClassifications, setAdminAllUserClassifications] = useState<Record<string, UserClassificationAssignment>>({});
  const [walletSettings, setWalletSettings] = useState<WalletGlobalSettings>(DEFAULT_WALLET_SETTINGS);
  const [ownWalletPermission, setOwnWalletPermission] = useState<WalletUserPermission | null>(null);
  const [teamReviewTransactions, setTeamReviewTransactions] = useState<WalletTransaction[]>([]);
  const [teamReviewPermissions, setTeamReviewPermissions] = useState<Record<string, WalletUserPermission>>({});
  const [adminAllWallets, setAdminAllWallets] = useState<Record<string, WalletAccount>>({});
  const [adminAllTransactions, setAdminAllTransactions] = useState<WalletTransaction[]>([]);
  const [adminAllWalletPermissions, setAdminAllWalletPermissions] = useState<Record<string, WalletUserPermission>>({});
  const [adminInitialTab, setAdminInitialTab] = useState<AdminTab | null>(null);
  const seenAdImpressionsRef = useRef<Set<string>>(new Set());
  const adminTreasuryBootstrappedRef = useRef<boolean>(false);

  // Offline Vault State
  const [offlinePosts, setOfflinePosts] = useState<PostItem[]>([]);
  const [offlinePlaces, setOfflinePlaces] = useState<OfflinePlaceEntry[]>([]);
  const [outboxQueue, setOutboxQueue] = useState<QueuedOfflinePost[]>([]);

  // Apply Dark Mode & Language Direction on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('sharekaroo_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = getLanguageDir(language);
    localStorage.setItem('sharekaroo_lang', language);
  }, [language]);

  useEffect(() => {
    localStorage.setItem('sharekaroo_currency', preferredCurrency);
  }, [preferredCurrency]);

  useEffect(() => {
    localStorage.setItem('sharekaroo_wallet_hide_balance', hideWalletBalance ? '1' : '0');
  }, [hideWalletBalance]);

  useEffect(() => {
    const root = document.documentElement;
    if (easyLargeMode) {
      root.classList.add('easy-large-mode');
    } else {
      root.classList.remove('easy-large-mode');
    }
    localStorage.setItem('sharekaroo_easy_mode', easyLargeMode ? '1' : '0');
  }, [easyLargeMode]);

  useEffect(() => {
    const onGlobalShortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickJumpOpen((prev) => !prev);
        return;
      }
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
        if (tag !== 'input' && tag !== 'textarea' && tag !== 'select') {
          e.preventDefault();
          setQuickJumpOpen(true);
        }
      }
    };
    window.addEventListener('keydown', onGlobalShortcut);
    return () => window.removeEventListener('keydown', onGlobalShortcut);
  }, []);

  // Listen to Maps quota events
  useEffect(() => {
    const handler = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  // Test Firestore connection after initial render settles
  useEffect(() => {
    const id = window.setTimeout(() => {
      testConnection();
    }, 300);
    return () => window.clearTimeout(id);
  }, []);

  // Periodic clock tick so 'Active now', 'Last seen', and scheduled posts stay accurate
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  // Auto-dismiss live toast after 5 seconds
  useEffect(() => {
    if (!liveToast) return;
    const id = window.setTimeout(() => setLiveToast(null), 5000);
    return () => window.clearTimeout(id);
  }, [liveToast]);

  // Presence Heartbeat (updates lastSeenAt when authenticated & visible)
  useEffect(() => {
    if (!profile?.uid || !isOnline) return;
    const sendHeartbeat = () => {
      if (document.visibilityState === 'hidden') return;
      updateDoc(doc(db, 'publicProfiles', profile.uid), {
        lastSeenAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    };

    sendHeartbeat();
    const intervalId = window.setInterval(sendHeartbeat, 60_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        sendHeartbeat();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [profile?.uid, isOnline]);

  // Load Offline Vault from IndexedDB
  const refreshOfflineVault = useCallback(async () => {
    try {
      const [p, pl, q] = await Promise.all([
        getOfflinePosts(),
        getOfflinePlaces(),
        getOfflineOutbox(),
      ]);
      setOfflinePosts(p);
      setOfflinePlaces(pl);
      setOutboxQueue(q);
    } catch (err) {
      console.warn('IndexedDB read skipped:', err);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      refreshOfflineVault();
    }, 120);
    return () => window.clearTimeout(id);
  }, [refreshOfflineVault]);

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setProfile(null);
        setUserPrivate(null);
        setVerificationRecord(null);
        setMfaVerifiedSession(false);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    notificationPrefsRef.current = userPrivate?.notificationPrefs;
  }, [userPrivate?.notificationPrefs]);

  useEffect(() => {
    if (userPrivate?.mfaEnabled && !mfaVerifiedSession) {
      setAuthModalMode('mfa');
    }
  }, [userPrivate?.mfaEnabled, mfaVerifiedSession]);

  // User profile, private settings, and verification listeners
  useEffect(() => {
    if (!authReady || !firebaseUser || !isOnline) return;

    const unsubProfile = onSnapshot(
      doc(db, 'publicProfiles', firebaseUser.uid),
      (snap) => {
        if (snap.exists()) {
          const prof = snap.data() as PublicProfile;
          setProfile(prof);
          if (prof.preferredCurrency) {
            setPreferredCurrency(prof.preferredCurrency);
          }
          setAuthModalMode((prev) => (prev === 'username' ? null : prev));
        } else {
          setProfile(null);
          setAuthModalMode('username');
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `publicProfiles/${firebaseUser.uid}`)
    );

    const unsubPrivate = onSnapshot(
      doc(db, 'userPrivate', firebaseUser.uid),
      (snap) => {
        if (snap.exists()) {
          const priv = snap.data() as UserPrivate;
          setUserPrivate(priv);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `userPrivate/${firebaseUser.uid}`)
    );

    const unsubVerif = onSnapshot(
      doc(db, 'verificationRecords', firebaseUser.uid),
      (snap) => {
        if (snap.exists()) {
          setVerificationRecord(snap.data() as VerificationRecord);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `verificationRecords/${firebaseUser.uid}`)
    );

    const unsubWallet = onSnapshot(
      doc(db, 'wallets', firebaseUser.uid),
      (snap) => {
        const isPrimaryUser = Boolean(
          firebaseUser.emailVerified && firebaseUser.email === ADMIN_PRIMARY_EMAIL
        );
        if (snap.exists()) {
          const loaded = snap.data() as WalletAccount;
          setWallet(loaded);
          if (
            isPrimaryUser &&
            !adminTreasuryBootstrappedRef.current &&
            Number(loaded.balanceUsd || 0) <= 250 &&
            Number(loaded.savingsUsd || 0) === 0 &&
            Number(loaded.totalSentUsd || 0) === 0 &&
            Number(loaded.totalReceivedUsd || 0) === 0
          ) {
            adminTreasuryBootstrappedRef.current = true;
            updateDoc(doc(db, 'wallets', firebaseUser.uid), {
              balanceUsd: ADMIN_TREASURY_TARGET_USD,
              updatedAt: serverTimestamp(),
            }).catch(() => {});
          }
        } else if (firebaseUser.emailVerified) {
          const starter = {
            uid: firebaseUser.uid,
            balanceUsd: isPrimaryUser ? ADMIN_TREASURY_TARGET_USD : 250,
            savingsUsd: 0,
            currency: preferredCurrency || 'USD',
            totalSentUsd: 0,
            totalReceivedUsd: 0,
            totalGiftsSent: 0,
            totalGiftsReceived: 0,
            totalFeesPaidUsd: 0,
            hideBalance: hideWalletBalance,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          adminTreasuryBootstrappedRef.current = true;
          setDoc(doc(db, 'wallets', firebaseUser.uid), starter).catch(() => {});
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `wallets/${firebaseUser.uid}`)
    );

    return () => {
      unsubProfile();
      unsubPrivate();
      unsubVerif();
      unsubWallet();
    };
  }, [authReady, firebaseUser, isOnline]);

  // Public global feed, groups, pages, and public directory listeners
  useEffect(() => {
    if (!isOnline) {
      setLoadingPosts(false);
      return;
    }

    const qPosts = query(
      collection(db, 'posts'),
      where('visibility', '==', 'public'),
      limit(60)
    );
    const unsubPosts = onSnapshot(
      qPosts,
      (snap) => {
        const items = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<PostItem, 'id'>),
          }))
          .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
        setPublicPosts(items);
        setLoadingPosts(false);
      },
      (err) => {
        setLoadingPosts(false);
        handleFirestoreError(err, OperationType.LIST, 'posts');
      }
    );

    const qDirectory = query(
      collection(db, 'publicProfiles'),
      where('privacyLevel', '==', 'public'),
      limit(50)
    );
    const unsubDirectory = onSnapshot(
      qDirectory,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as PublicProfile);
        setDirectoryProfiles(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'publicProfiles')
    );

    const unsubAdSettings = onSnapshot(
      doc(db, 'adSettings', 'global'),
      (snap) => {
        if (snap.exists()) {
          const raw = snap.data() as Partial<AdSettings>;
          setAdSettings({
            ...DEFAULT_AD_SETTINGS,
            ...raw,
            enabledPlacements: {
              ...DEFAULT_AD_SETTINGS.enabledPlacements,
              ...(raw.enabledPlacements || {}),
            },
          });
        } else {
          setAdSettings(DEFAULT_AD_SETTINGS);
        }
      },
      () => {
        setAdSettings(DEFAULT_AD_SETTINGS);
      }
    );

    const unsubApprovedAds = onSnapshot(
      query(collection(db, 'advertisements'), where('status', '==', 'approved'), limit(60)),
      (snap) => {
        setApprovedAds(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AdvertisementItem, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'advertisements')
    );

    const unsubStatusStories = onSnapshot(
      query(collection(db, 'statusStories'), where('visibility', '==', 'public'), limit(40)),
      (snap) => {
        setStatusStories(
          snap.docs
            .map((d) => ({
              id: d.id,
              ...(d.data() as Omit<StatusStoryItem, 'id'>),
            }))
            .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'statusStories')
    );

    const unsubDonationSettings = onSnapshot(
      doc(db, 'donationSettings', 'global'),
      (snap) => {
        if (snap.exists()) {
          setDonationSettings({
            ...DEFAULT_DONATION_SETTINGS,
            ...(snap.data() as Partial<DonationSettings>),
          });
        } else {
          setDonationSettings(DEFAULT_DONATION_SETTINGS);
        }
      },
      () => {
        setDonationSettings(DEFAULT_DONATION_SETTINGS);
      }
    );

    const unsubAdminGovernance = onSnapshot(
      doc(db, 'adminGovernance', 'global'),
      (snap) => {
        if (snap.exists()) {
          setAdminGovernance(mergeGovernanceConfig(snap.data() as Partial<AdminGovernanceConfig>));
        } else {
          setAdminGovernance(DEFAULT_ADMIN_GOVERNANCE);
        }
      },
      () => {
        setAdminGovernance(DEFAULT_ADMIN_GOVERNANCE);
      }
    );

    const unsubWalletSettings = onSnapshot(
      doc(db, 'walletSettings', 'global'),
      (snap) => {
        if (snap.exists()) {
          const raw = snap.data() as Partial<WalletGlobalSettings>;
          setWalletSettings({
            ...DEFAULT_WALLET_SETTINGS,
            ...raw,
            teamAdminUids: Array.isArray(raw.teamAdminUids) ? raw.teamAdminUids : [],
          });
        } else {
          setWalletSettings(DEFAULT_WALLET_SETTINGS);
        }
      },
      () => {
        setWalletSettings(DEFAULT_WALLET_SETTINGS);
      }
    );

    const unsubUserClassifications = onSnapshot(
      query(
        collection(db, 'userClassifications'),
        where('badgeVisible', '==', true),
        limit(120)
      ),
      (snap) => {
        const map: Record<string, UserClassificationAssignment> = {};
        snap.docs.forEach((d) => {
          const data = d.data() as UserClassificationAssignment;
          const key = data?.uid || d.id;
          map[key] = { ...(data || {}), uid: key };
        });
        setPublicUserClassifications(map);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'userClassifications')
    );

    // Stage secondary directory/market/community listeners right after priority Feed + Stories attach
    let secondaryUnsubs: Array<() => void> = [];
    const secondaryTimer = window.setTimeout(() => {
      const qGroups = query(
        collection(db, 'groups'),
        where('visibility', '==', 'public'),
        limit(40)
      );
      const unsubGroups = onSnapshot(
        qGroups,
        (snap) => {
          setGroups(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<CommunityGroup, 'id'>),
            }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'groups')
      );

      const qPages = query(
        collection(db, 'pages'),
        where('followersCount', '>=', 0),
        limit(40)
      );
      const unsubPages = onSnapshot(
        qPages,
        (snap) => {
          setPages(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<SocialPage, 'id'>),
            }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'pages')
      );

      const qMarket = query(
        collection(db, 'marketListings'),
        where('status', '==', 'active'),
        limit(80)
      );
      const unsubMarket = onSnapshot(
        qMarket,
        (snap) => {
          setPublicListings(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<MarketListing, 'id'>),
            }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'marketListings')
      );

      const qIdentityPublic = query(
        collection(db, 'identityProfiles'),
        where('visibility', '==', 'public'),
        limit(60)
      );
      const unsubIdentityPublic = onSnapshot(
        qIdentityPublic,
        (snap) => {
          setPublicIdentityProfiles(
            snap.docs
              .map((d) => ({
                id: d.id,
                ...(d.data() as Omit<IdentityProfile, 'id'>),
              }))
              .filter((item) => item.profileType !== 'private')
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'identityProfiles')
      );

      const qShopsActive = query(
        collection(db, 'shops'),
        where('status', '==', 'active'),
        limit(40)
      );
      const unsubShopsActive = onSnapshot(
        qShopsActive,
        (snap) => {
          setActiveShops(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<ShopStore, 'id'>),
            }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'shops')
      );

      const qDonationCampaigns = query(
        collection(db, 'donationCampaigns'),
        where('status', 'in', ['approved', 'completed']),
        limit(60)
      );
      const unsubDonationCampaigns = onSnapshot(
        qDonationCampaigns,
        (snap) => {
          setPublicDonationCampaigns(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<DonationCampaign, 'id'>),
            }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'donationCampaigns')
      );

      const qDonationsPublic = query(
        collection(db, 'donations'),
        where('anonymous', '==', false),
        limit(80)
      );
      const unsubDonationsPublic = onSnapshot(
        qDonationsPublic,
        (snap) => {
          setPublicDonations(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<DonationRecord, 'id'>),
            }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'donations')
      );

      secondaryUnsubs = [
        unsubGroups,
        unsubPages,
        unsubMarket,
        unsubIdentityPublic,
        unsubShopsActive,
        unsubDonationCampaigns,
        unsubDonationsPublic,
      ];
    }, 60);

    return () => {
      window.clearTimeout(secondaryTimer);
      unsubPosts();
      unsubDirectory();
      unsubAdSettings();
      unsubApprovedAds();
      unsubStatusStories();
      unsubDonationSettings();
      unsubAdminGovernance();
      unsubWalletSettings();
      unsubUserClassifications();
      secondaryUnsubs.forEach((fn) => fn());
    };
  }, [isOnline]);

  // Authenticated private collections (own posts, notifications, analytics, follows, subscriptions, friendships, wallet txs, market)
  useEffect(() => {
    if (!authReady || !firebaseUser || !isOnline) {
      setOwnPosts([]);
      setOwnGroups([]);
      setUserBookmarks([]);
      setNotifications([]);
      setAnalyticsEvents([]);
      setFollowingIds([]);
      setSubscribedIds([]);
      setFriendships([]);
      setWallet(null);
      setSentTransactions([]);
      setReceivedTransactions([]);
      setOwnListings([]);
      setBuyerOrders([]);
      setSellerOrders([]);
      setOwnIdentityProfiles([]);
      setOwnShops([]);
      setOwnAds([]);
      setAdminAllAds([]);
      setOwnDonationCampaigns([]);
      setAdminAllDonationCampaigns([]);
      setOwnGivenDonations([]);
      setOwnReceivedDonations([]);
      setAdminAllDonations([]);
      setOwnUserClassification(null);
      setAdminAllUserClassifications({});
      setOwnWalletPermission(null);
      setTeamReviewTransactions([]);
      setTeamReviewPermissions({});
      setAdminAllWallets({});
      setAdminAllTransactions([]);
      setAdminAllWalletPermissions({});
      adminTreasuryBootstrappedRef.current = false;
      notifBootstrappedRef.current = false;
      seenNotifIdsRef.current.clear();
      return;
    }

    const qOwn = query(
      collection(db, 'posts'),
      where('authorId', '==', firebaseUser.uid),
      limit(60)
    );
    const unsubOwn = onSnapshot(
      qOwn,
      (snap) => {
        setOwnPosts(
          snap.docs
            .map((d) => ({
              id: d.id,
              ...(d.data() as Omit<PostItem, 'id'>),
            }))
            .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'posts')
    );

    const unsubOwnGroups = onSnapshot(
      query(collection(db, 'groups'), where('ownerId', '==', firebaseUser.uid), limit(30)),
      (snap) => {
        setOwnGroups(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<CommunityGroup, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'groups')
    );

    const unsubBookmarks = onSnapshot(
      query(collection(db, 'bookmarks'), where('userId', '==', firebaseUser.uid), limit(100)),
      (snap) => {
        setUserBookmarks(
          snap.docs
            .map((d) => ({
              id: d.id,
              ...(d.data() as Omit<PostBookmark, 'id'>),
            }))
            .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'bookmarks')
    );

    const qNotif = query(
      collection(db, 'notifications'),
      where('recipientId', '==', firebaseUser.uid),
      limit(40)
    );
    const unsubNotif = onSnapshot(
      qNotif,
      (snap) => {
        const list = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<NotificationItem, 'id'>),
          }))
          .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));

        if (!notifBootstrappedRef.current) {
          list.forEach((n) => seenNotifIdsRef.current.add(n.id));
          notifBootstrappedRef.current = true;
        } else {
          const newestUnread = list.find(
            (n) => !n.read && !seenNotifIdsRef.current.has(n.id)
          );
          list.forEach((n) => seenNotifIdsRef.current.add(n.id));
          if (newestUnread) {
            const prefs = notificationPrefsRef.current || DEFAULT_NOTIFICATION_PREFS;
            const section: AppSection =
              newestUnread.targetSection ||
              (newestUnread.type === 'message'
                ? 'messages'
                : newestUnread.type === 'gift_received' ||
                  newestUnread.type === 'money_received' ||
                  newestUnread.type === 'transfer_approved' ||
                  newestUnread.type === 'transfer_rejected' ||
                  newestUnread.type === 'wallet_alert'
                ? 'wallet'
                : newestUnread.type === 'market_order' ||
                  newestUnread.type === 'market_sold' ||
                  newestUnread.type === 'market_shipped'
                ? 'marketplace'
                : newestUnread.type === 'ad_submitted' ||
                  newestUnread.type === 'ad_approved' ||
                  newestUnread.type === 'ad_rejected'
                ? 'ads'
                : newestUnread.type === 'donation_submitted' ||
                  newestUnread.type === 'donation_approved' ||
                  newestUnread.type === 'donation_rejected' ||
                  newestUnread.type === 'donation_received'
                ? 'donations'
                : newestUnread.type === 'tier_updated'
                ? 'profile'
                : newestUnread.type === 'security'
                ? 'security'
                : 'feed');
            if (!prefs.dnd) {
              setLiveToast({
                id: newestUnread.id,
                title: newestUnread.title,
                body: newestUnread.body,
                section,
              });
              if (prefs.soundChime) {
                playNotificationChime();
              }
            }
          }
        }
        setNotifications(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
    );

    const qAnalytics = query(
      collection(db, 'analyticsEvents'),
      where('userId', '==', firebaseUser.uid),
      limit(50)
    );
    const unsubAnalytics = onSnapshot(
      qAnalytics,
      (snap) => {
        setAnalyticsEvents(
          snap.docs
            .map((d) => ({
              id: d.id,
              ...(d.data() as Omit<AnalyticsEventItem, 'id'>),
            }))
            .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'analyticsEvents')
    );

    const qFollows = query(
      collection(db, 'follows'),
      where('followerId', '==', firebaseUser.uid)
    );
    const unsubFollows = onSnapshot(
      qFollows,
      (snap) => {
        setFollowingIds(snap.docs.map((d) => String(d.data().followingId)));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'follows')
    );

    const qSubscriptions = query(
      collection(db, 'subscriptions'),
      where('subscriberId', '==', firebaseUser.uid)
    );
    const unsubSubscriptions = onSnapshot(
      qSubscriptions,
      (snap) => {
        setSubscribedIds(snap.docs.map((d) => String(d.data().targetId)));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'subscriptions')
    );

    const qFriendships = query(
      collection(db, 'friendships'),
      where('users', 'array-contains', firebaseUser.uid)
    );
    const unsubFriendships = onSnapshot(
      qFriendships,
      (snap) => {
        setFriendships(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<FriendshipEdge, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'friendships')
    );

    const unsubTxSent = onSnapshot(
      query(collection(db, 'transactions'), where('senderId', '==', firebaseUser.uid), limit(50)),
      (snap) => {
        setSentTransactions(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WalletTransaction, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'transactions')
    );

    const unsubTxRecv = onSnapshot(
      query(collection(db, 'transactions'), where('recipientId', '==', firebaseUser.uid), limit(50)),
      (snap) => {
        setReceivedTransactions(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WalletTransaction, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'transactions')
    );

    const unsubOwnListings = onSnapshot(
      query(collection(db, 'marketListings'), where('sellerId', '==', firebaseUser.uid), limit(40)),
      (snap) => {
        setOwnListings(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MarketListing, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'marketListings')
    );

    const unsubBuyerOrders = onSnapshot(
      query(collection(db, 'marketOrders'), where('buyerId', '==', firebaseUser.uid), limit(40)),
      (snap) => {
        setBuyerOrders(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MarketOrder, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'marketOrders')
    );

    const unsubSellerOrders = onSnapshot(
      query(collection(db, 'marketOrders'), where('sellerId', '==', firebaseUser.uid), limit(40)),
      (snap) => {
        setSellerOrders(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MarketOrder, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'marketOrders')
    );

    const unsubOwnIdentities = onSnapshot(
      query(collection(db, 'identityProfiles'), where('ownerId', '==', firebaseUser.uid)),
      (snap) => {
        setOwnIdentityProfiles(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<IdentityProfile, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'identityProfiles')
    );

    const unsubOwnShops = onSnapshot(
      query(collection(db, 'shops'), where('ownerId', '==', firebaseUser.uid), limit(20)),
      (snap) => {
        setOwnShops(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ShopStore, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'shops')
    );

    const unsubOwnAds = onSnapshot(
      query(collection(db, 'advertisements'), where('ownerId', '==', firebaseUser.uid), limit(50)),
      (snap) => {
        setOwnAds(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AdvertisementItem, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'advertisements')
    );

    const unsubOwnDonationCampaigns = onSnapshot(
      query(collection(db, 'donationCampaigns'), where('ownerId', '==', firebaseUser.uid), limit(30)),
      (snap) => {
        setOwnDonationCampaigns(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DonationCampaign, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'donationCampaigns')
    );

    const unsubOwnGivenDonations = onSnapshot(
      query(collection(db, 'donations'), where('donorId', '==', firebaseUser.uid), limit(50)),
      (snap) => {
        setOwnGivenDonations(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DonationRecord, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'donations')
    );

    const unsubOwnReceivedDonations = onSnapshot(
      query(collection(db, 'donations'), where('organizerId', '==', firebaseUser.uid), limit(60)),
      (snap) => {
        setOwnReceivedDonations(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DonationRecord, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'donations')
    );

    const unsubOwnUserClassification = onSnapshot(
      doc(db, 'userClassifications', firebaseUser.uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as UserClassificationAssignment;
          setOwnUserClassification({ ...(data || {}), uid: data?.uid || snap.id });
        } else {
          setOwnUserClassification(null);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `userClassifications/${firebaseUser.uid}`)
    );

    const unsubOwnWalletPermission = onSnapshot(
      doc(db, 'walletPermissions', firebaseUser.uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as WalletUserPermission;
          setOwnWalletPermission({ ...(data || {}), uid: data?.uid || snap.id });
        } else {
          setOwnWalletPermission(null);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `walletPermissions/${firebaseUser.uid}`)
    );

    return () => {
      unsubOwn();
      unsubOwnGroups();
      unsubBookmarks();
      unsubNotif();
      unsubAnalytics();
      unsubFollows();
      unsubSubscriptions();
      unsubFriendships();
      unsubTxSent();
      unsubTxRecv();
      unsubOwnListings();
      unsubBuyerOrders();
      unsubSellerOrders();
      unsubOwnIdentities();
      unsubOwnShops();
      unsubOwnAds();
      unsubOwnDonationCampaigns();
      unsubOwnGivenDonations();
      unsubOwnReceivedDonations();
      unsubOwnUserClassification();
      unsubOwnWalletPermission();
    };
  }, [authReady, firebaseUser, isOnline]);

  const isPrimaryAdmin = Boolean(
    firebaseUser?.emailVerified && firebaseUser.email === ADMIN_PRIMARY_EMAIL
  );
  const isAdAdmin = Boolean(
    isPrimaryAdmin ||
      (firebaseUser?.emailVerified && adSettings.moderatorUids?.includes(firebaseUser.uid))
  );
  const hasWalletTeamAccess = Boolean(
    isPrimaryAdmin || (firebaseUser?.emailVerified && ownWalletPermission?.teamApproved)
  );
  const canOpenAdminPanel = isAdAdmin || hasWalletTeamAccess;

  // Delegated Team Wallet Reviewer scoped subscriptions (zero-get() list rules via reviewerUids)
  useEffect(() => {
    if (!authReady || !firebaseUser?.emailVerified || !isOnline || isPrimaryAdmin || !ownWalletPermission?.teamApproved) {
      setTeamReviewTransactions([]);
      setTeamReviewPermissions({});
      return;
    }
    const unsubTeamTx = onSnapshot(
      query(
        collection(db, 'transactions'),
        where('reviewerUids', 'array-contains', firebaseUser.uid),
        limit(120)
      ),
      (snap) => {
        setTeamReviewTransactions(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WalletTransaction, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'transactions')
    );
    const unsubTeamPerms = onSnapshot(
      query(
        collection(db, 'walletPermissions'),
        where('reviewerUids', 'array-contains', firebaseUser.uid),
        limit(120)
      ),
      (snap) => {
        const map: Record<string, WalletUserPermission> = {};
        snap.docs.forEach((d) => {
          const data = d.data() as WalletUserPermission;
          const key = data?.uid || d.id;
          map[key] = { ...(data || {}), uid: key };
        });
        setTeamReviewPermissions(map);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'walletPermissions')
    );
    return () => {
      unsubTeamTx();
      unsubTeamPerms();
    };
  }, [authReady, firebaseUser, isOnline, isPrimaryAdmin, ownWalletPermission?.teamApproved]);

  useEffect(() => {
    if (!authReady || !isPrimaryAdmin || !isOnline) {
      setAdminAllAds([]);
      setAdminAllDonationCampaigns([]);
      setAdminAllDonations([]);
      setAdminAllUserClassifications({});
      setAdminAllWallets({});
      setAdminAllTransactions([]);
      setAdminAllWalletPermissions({});
      return;
    }
    const unsubAdminAds = onSnapshot(
      query(collection(db, 'advertisements'), limit(100)),
      (snap) => {
        setAdminAllAds(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AdvertisementItem, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'advertisements')
    );
    const unsubAdminDonationCampaigns = onSnapshot(
      query(collection(db, 'donationCampaigns'), limit(100)),
      (snap) => {
        setAdminAllDonationCampaigns(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<DonationCampaign, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'donationCampaigns')
    );
    const unsubAdminDonations = onSnapshot(
      query(collection(db, 'donations'), limit(120)),
      (snap) => {
        setAdminAllDonations(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<DonationRecord, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'donations')
    );
    const unsubAdminUserClassifications = onSnapshot(
      query(collection(db, 'userClassifications'), limit(120)),
      (snap) => {
        const map: Record<string, UserClassificationAssignment> = {};
        snap.docs.forEach((d) => {
          const data = d.data() as UserClassificationAssignment;
          const key = data?.uid || d.id;
          map[key] = { ...(data || {}), uid: key };
        });
        setAdminAllUserClassifications(map);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'userClassifications')
    );
    const unsubAdminWallets = onSnapshot(
      query(collection(db, 'wallets'), limit(120)),
      (snap) => {
        const map: Record<string, WalletAccount> = {};
        snap.docs.forEach((d) => {
          const data = d.data() as WalletAccount;
          const key = data?.uid || d.id;
          map[key] = { ...(data || {}), uid: key };
        });
        setAdminAllWallets(map);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'wallets')
    );
    const unsubAdminTransactions = onSnapshot(
      query(collection(db, 'transactions'), limit(150)),
      (snap) => {
        setAdminAllTransactions(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<WalletTransaction, 'id'>),
          }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'transactions')
    );
    const unsubAdminWalletPermissions = onSnapshot(
      query(collection(db, 'walletPermissions'), limit(120)),
      (snap) => {
        const map: Record<string, WalletUserPermission> = {};
        snap.docs.forEach((d) => {
          const data = d.data() as WalletUserPermission;
          const key = data?.uid || d.id;
          map[key] = { ...(data || {}), uid: key };
        });
        setAdminAllWalletPermissions(map);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'walletPermissions')
    );
    return () => {
      unsubAdminAds();
      unsubAdminDonationCampaigns();
      unsubAdminDonations();
      unsubAdminUserClassifications();
      unsubAdminWallets();
      unsubAdminTransactions();
      unsubAdminWalletPermissions();
    };
  }, [authReady, isPrimaryAdmin, isOnline]);

  const mergedGroups = useMemo(() => {
    const map: Record<string, CommunityGroup> = {};
    for (const g of groups) map[g.id] = g;
    for (const g of ownGroups) map[g.id] = g;
    return Object.values(map).sort(
      (a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt)
    );
  }, [groups, ownGroups]);

  const groupIdsKey = useMemo(() => mergedGroups.map((g) => g.id).join(','), [mergedGroups]);
  const pageIdsKey = useMemo(() => pages.map((p) => p.id).join(','), [pages]);
  const shopIdsKey = useMemo(() => activeShops.map((s) => s.id).join(','), [activeShops]);

  // Hydrate joined groups, followed pages & followed shops only when relevant section opens (eliminates up to 80 startup getDocs)
  useEffect(() => {
    if (!firebaseUser || !isOnline) {
      setJoinedGroupIds([]);
      setFollowedPageIds([]);
      setFollowedShopIds([]);
      return;
    }
    const needsCommunityMembership = activeSection === 'communities';
    const needsShopMembership =
      activeSection === 'marketplace' || activeSection === 'profile' || activeSection === 'profiles';
    if (!needsCommunityMembership && !needsShopMembership) return;

    let cancelled = false;
    const gIds = needsCommunityMembership && groupIdsKey ? groupIdsKey.split(',') : [];
    const pIds = needsCommunityMembership && pageIdsKey ? pageIdsKey.split(',') : [];
    const sIds = needsShopMembership && shopIdsKey ? shopIdsKey.split(',') : [];
    (async () => {
      try {
        const [groupChecks, pageChecks, shopChecks] = await Promise.all([
          Promise.all(
            gIds.map(async (gid) => {
              const snap = await getDoc(doc(db, `groups/${gid}/members`, firebaseUser.uid)).catch(() => null);
              return snap?.exists() ? gid : null;
            })
          ),
          Promise.all(
            pIds.map(async (pid) => {
              const snap = await getDoc(doc(db, `pages/${pid}/followers`, firebaseUser.uid)).catch(() => null);
              return snap?.exists() ? pid : null;
            })
          ),
          Promise.all(
            sIds.map(async (sid) => {
              const snap = await getDoc(doc(db, `shops/${sid}/followers`, firebaseUser.uid)).catch(() => null);
              return snap?.exists() ? sid : null;
            })
          ),
        ]);
        if (!cancelled) {
          if (needsCommunityMembership) {
            setJoinedGroupIds(groupChecks.filter((id): id is string => Boolean(id)));
            setFollowedPageIds(pageChecks.filter((id): id is string => Boolean(id)));
          }
          if (needsShopMembership) {
            setFollowedShopIds(shopChecks.filter((id): id is string => Boolean(id)));
          }
        }
      } catch {
        // Ignore transient membership sync errors
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [firebaseUser, isOnline, activeSection, groupIdsKey, pageIdsKey, shopIdsKey]);

  // Automatic Outbox Sync when back online
  const syncOutbox = useCallback(async () => {
    if (!isOnline || !profile || outboxQueue.length === 0) return;
    for (const item of outboxQueue) {
      try {
        const postRef = doc(collection(db, 'posts'));
        await setDoc(postRef, {
          ...item.payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await removeOutboxItem(item.localId);
      } catch (err) {
        console.error('Outbox sync error:', err);
      }
    }
    refreshOfflineVault();
  }, [isOnline, profile, outboxQueue, refreshOfflineVault]);

  useEffect(() => {
    if (isOnline && profile && outboxQueue.length > 0) {
      syncOutbox();
    }
  }, [isOnline, profile, outboxQueue.length, syncOutbox]);

  // Automatically publish scheduled posts once their scheduledForMs is reached
  useEffect(() => {
    if (!isOnline || !profile || ownPosts.length === 0) return;
    const duePosts = ownPosts.filter(
      (p) =>
        !p.isDeleted &&
        p.postStatus === 'scheduled' &&
        typeof p.scheduledForMs === 'number' &&
        p.scheduledForMs <= nowMs
    );
    if (duePosts.length === 0) return;

    for (const post of duePosts) {
      if (autoPublishingIdsRef.current.has(post.id)) continue;
      autoPublishingIdsRef.current.add(post.id);
      const targetVisibility = post.intendedVisibility || 'public';
      updateDoc(doc(db, 'posts', post.id), {
        postStatus: 'published',
        visibility: targetVisibility,
        updatedAt: serverTimestamp(),
      })
        .then(async () => {
          await updateDoc(doc(db, 'publicProfiles', profile.uid), {
            postsCount: increment(1),
            updatedAt: serverTimestamp(),
          }).catch(() => {});
          setLiveToast({
            id: `sched_${post.id}_${Date.now()}`,
            title: 'Scheduled Post Published',
            body: `"${post.content.slice(0, 64)}..." is now live (${targetVisibility}).`,
            section: 'feed',
          });
        })
        .catch(() => {
          autoPublishingIdsRef.current.delete(post.id);
        });
    }
  }, [isOnline, profile, ownPosts, nowMs]);

  // Combine public posts + own private/scheduled/draft/trashed posts + offline posts when offline
  const mergedPosts = useMemo(() => {
    if (!isOnline) {
      return offlinePosts;
    }
    const mapById: Record<string, PostItem> = {};
    for (const p of publicPosts) mapById[p.id] = p;
    for (const p of ownPosts) mapById[p.id] = p;
    return Object.values(mapById);
  }, [isOnline, publicPosts, ownPosts, offlinePosts]);

  const safeDirectoryProfiles = useMemo(() => {
    return directoryProfiles.filter((u) => !blockedUidSet.has(u.uid));
  }, [directoryProfiles, blockedUidSet]);

  const visiblePostsForFeed = useMemo(() => {
    return mergedPosts.filter((p) => !blockedUidSet.has(p.authorId));
  }, [mergedPosts, blockedUidSet]);

  const visibleStatusStories = useMemo(() => {
    return statusStories.filter((s) => !blockedUidSet.has(s.authorId));
  }, [statusStories, blockedUidSet]);

  // Compute algorithmic affinity weights from analytics events
  const affinityWeights = useMemo(() => {
    const weights: Record<string, number> = {};
    for (const ev of analyticsEvents) {
      weights[ev.category] = (weights[ev.category] || 0) + 1;
      weights[ev.region] = (weights[ev.region] || 0) + 1;
    }
    return weights;
  }, [analyticsEvents]);

  const handleTrackEvent = useCallback(
    async (
      eventType: 'view' | 'like' | 'bookmark' | 'share' | 'poi_discover' | 'offline_save',
      targetId: string,
      category: string,
      region: string
    ) => {
      if (!profile || !isOnline) return;
      if (userPrivate && !userPrivate.analyticsOptIn) return;
      try {
        const ref = doc(collection(db, 'analyticsEvents'));
        await setDoc(ref, {
          userId: profile.uid,
          eventType,
          targetId: targetId.slice(0, 128),
          category: category.slice(0, 40),
          region: region.slice(0, 80),
          latencyMs: Math.round(performance.now() % 180) + 18,
          createdAt: serverTimestamp(),
        });
      } catch {
        // telemetry errors should never interrupt user flow
      }
    },
    [profile, isOnline, userPrivate]
  );

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      try {
        const [profSnap, privSnap] = await Promise.all([
          getDoc(doc(db, 'publicProfiles', cred.user.uid)),
          getDoc(doc(db, 'userPrivate', cred.user.uid)),
        ]);
        if (!profSnap.exists()) {
          setAuthModalMode('username');
        } else if (privSnap.exists() && privSnap.data()?.mfaEnabled) {
          setMfaVerifiedSession(false);
          setAuthModalMode('mfa');
        } else {
          setAuthModalMode(null);
        }
      } catch {
        setAuthModalMode(null);
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-blocked') {
        setAuthError(
          'Your browser blocked the Google sign-in window. Please allow popups for this site in the address bar and click Continue with Google again.'
        );
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError('Google sign-in was closed before finishing. Click Continue with Google whenever you are ready.');
      } else if (code === 'auth/unauthorized-domain') {
        setAuthError(
          `Google sign-in is not yet authorized for host "${window.location.hostname}". Add this domain in Firebase Authentication settings.`
        );
      } else if (code === 'auth/operation-not-allowed') {
        setAuthError('Google Sign-In provider is not enabled yet in Firebase Authentication.');
      } else if (code === 'auth/account-exists-with-different-credential') {
        setAuthError('An account with this email already exists using a different sign-in provider.');
      } else if (code === 'auth/network-request-failed') {
        setAuthError('Network unavailable. Check your internet connection and try again.');
      } else {
        setAuthError(err instanceof Error ? err.message : 'Unable to complete Google sign-in right now.');
      }
      console.error('Google Sign-In failed:', err);
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    setAuthError(null);
    setMfaVerifiedSession(false);
    setVisitedProfile(null);
    setDmTargetProfile(null);
    setNotificationsOpen(false);
    await signOut(auth);
    setAuthModalMode('signin');
  };

  const handleFollowToggle = async (target: PublicProfile) => {
    if (!profile) {
      setAuthModalMode('signin');
      return;
    }
    if (!isOnline || target.uid === profile.uid) return;
    const followId = `${profile.uid}_${target.uid}`;
    const followRef = doc(db, 'follows', followId);
    const isFollowing = followingIds.includes(target.uid);
    try {
      if (isFollowing) {
        await deleteDoc(followRef);
        const [targetSnap, selfSnap] = await Promise.all([
          getDoc(doc(db, 'publicProfiles', target.uid)).catch(() => null),
          getDoc(doc(db, 'publicProfiles', profile.uid)).catch(() => null),
        ]);
        const targetFollowers = Number(targetSnap?.data()?.followersCount ?? target.followersCount ?? 0);
        const selfFollowing = Number(selfSnap?.data()?.followingCount ?? profile.followingCount ?? 0);
        if (targetFollowers > 0) {
          await updateDoc(doc(db, 'publicProfiles', target.uid), {
            followersCount: Math.max(0, targetFollowers - 1),
            updatedAt: serverTimestamp(),
          });
        }
        if (selfFollowing > 0) {
          await updateDoc(doc(db, 'publicProfiles', profile.uid), {
            followingCount: Math.max(0, selfFollowing - 1),
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        await setDoc(followRef, {
          followerId: profile.uid,
          followingId: target.uid,
          createdAt: serverTimestamp(),
        });
        await updateDoc(doc(db, 'publicProfiles', target.uid), {
          followersCount: increment(1),
          updatedAt: serverTimestamp(),
        });
        await updateDoc(doc(db, 'publicProfiles', profile.uid), {
          followingCount: increment(1),
          updatedAt: serverTimestamp(),
        });
        addDoc(collection(db, 'notifications'), {
          recipientId: target.uid,
          actorId: profile.uid,
          actorName: profile.displayName.slice(0, 64),
          type: 'follow',
          title: 'New follower',
          body: `${profile.displayName} (@${profile.username}) started following you.`.slice(0, 300),
          read: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `follows/${followId}`);
    }
  };

  const handleSubscribeToggle = async (target: PublicProfile) => {
    if (!profile) {
      setAuthModalMode('signin');
      return;
    }
    if (!isOnline || target.uid === profile.uid) return;
    const subId = `${profile.uid}_${target.uid}`;
    const subRef = doc(db, 'subscriptions', subId);
    const isSubscribed = subscribedIds.includes(target.uid);
    try {
      if (isSubscribed) {
        await deleteDoc(subRef);
        const targetSnap = await getDoc(doc(db, 'publicProfiles', target.uid)).catch(() => null);
        const currentSubs = Number(targetSnap?.data()?.subscribersCount ?? target.subscribersCount ?? 0);
        if (currentSubs > 0) {
          await updateDoc(doc(db, 'publicProfiles', target.uid), {
            subscribersCount: Math.max(0, currentSubs - 1),
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        await setDoc(subRef, {
          subscriberId: profile.uid,
          targetId: target.uid,
          createdAt: serverTimestamp(),
        });
        await updateDoc(doc(db, 'publicProfiles', target.uid), {
          subscribersCount: increment(1),
          updatedAt: serverTimestamp(),
        });
        addDoc(collection(db, 'notifications'), {
          recipientId: target.uid,
          actorId: profile.uid,
          actorName: profile.displayName.slice(0, 64),
          type: 'subscribe',
          title: 'New priority subscriber',
          body: `${profile.displayName} (@${profile.username}) subscribed to your dispatches.`.slice(0, 300),
          read: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `subscriptions/${subId}`);
    }
  };

  const handleSendFriendRequest = async (target: PublicProfile) => {
    if (!profile) {
      setAuthModalMode('signin');
      return;
    }
    if (!isOnline || target.uid === profile.uid) return;
    const sorted = [profile.uid, target.uid].sort();
    const friendshipId = `${sorted[0]}_${sorted[1]}`;
    try {
      await setDoc(doc(db, 'friendships', friendshipId), {
        users: sorted,
        requesterId: profile.uid,
        recipientId: target.uid,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      addDoc(collection(db, 'notifications'), {
        recipientId: target.uid,
        actorId: profile.uid,
        actorName: profile.displayName.slice(0, 64),
        type: 'friend_request',
        title: 'New friend request',
        body: `${profile.displayName} (@${profile.username}) sent you a friend request.`.slice(0, 300),
        read: false,
        createdAt: serverTimestamp(),
      }).catch(() => {});
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `friendships/${friendshipId}`);
    }
  };

  const handleAcceptFriendRequest = async (edge: FriendshipEdge, requesterProfile?: PublicProfile) => {
    if (!profile || !isOnline) return;
    try {
      await updateDoc(doc(db, 'friendships', edge.id), {
        status: 'accepted',
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'publicProfiles', profile.uid), {
        friendsCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      const requesterUid = requesterProfile?.uid || edge.requesterId;
      if (requesterUid && requesterUid !== profile.uid) {
        await updateDoc(doc(db, 'publicProfiles', requesterUid), {
          friendsCount: increment(1),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      addDoc(collection(db, 'notifications'), {
        recipientId: edge.requesterId,
        actorId: profile.uid,
        actorName: profile.displayName.slice(0, 64),
        type: 'friend_accept',
        title: 'Friend request accepted',
        body: `${profile.displayName} (@${profile.username}) accepted your friend request.`.slice(0, 300),
        read: false,
        createdAt: serverTimestamp(),
      }).catch(() => {});
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `friendships/${edge.id}`);
    }
  };

  const handleRemoveFriendship = async (edge: FriendshipEdge, peerProfile?: PublicProfile) => {
    if (!profile || !isOnline) return;
    try {
      await deleteDoc(doc(db, 'friendships', edge.id));
      if (edge.status === 'accepted') {
        const peerUid = peerProfile?.uid || edge.users.find((u) => u !== profile.uid);
        const [selfSnap, peerSnap] = await Promise.all([
          getDoc(doc(db, 'publicProfiles', profile.uid)).catch(() => null),
          peerUid ? getDoc(doc(db, 'publicProfiles', peerUid)).catch(() => null) : Promise.resolve(null),
        ]);
        const selfFriends = Number(selfSnap?.data()?.friendsCount ?? profile.friendsCount ?? 0);
        if (selfFriends > 0) {
          await updateDoc(doc(db, 'publicProfiles', profile.uid), {
            friendsCount: Math.max(0, selfFriends - 1),
            updatedAt: serverTimestamp(),
          });
        }
        if (peerUid && peerUid !== profile.uid) {
          const peerFriends = Number(peerSnap?.data()?.friendsCount ?? peerProfile?.friendsCount ?? 0);
          if (peerFriends > 0) {
            await updateDoc(doc(db, 'publicProfiles', peerUid), {
              friendsCount: Math.max(0, peerFriends - 1),
              updatedAt: serverTimestamp(),
            }).catch(() => {});
          }
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `friendships/${edge.id}`);
    }
  };

  const handleVisitProfile = async (target: PublicProfile) => {
    if (activeSection !== 'profile') {
      setPreviousSection(activeSection);
    }
    setVisitedProfile(target);
    setActiveSection('profile');
    setMobileExplorersOpen(false);
    if (isOnline) {
      try {
        const snap = await getDoc(doc(db, 'publicProfiles', target.uid));
        if (snap.exists()) {
          setVisitedProfile(snap.data() as PublicProfile);
        }
      } catch {
        // Ignore if profile is followers/private restricted
      }
    }
  };

  const handleOpenMessageWith = (target: PublicProfile) => {
    if (!profile) {
      setAuthModalMode('signin');
      return;
    }
    setDmTargetProfile(target);
    setActiveSection('messages');
    setMobileExplorersOpen(false);
  };

  const handleBroadcastPlace = (place: NearbyPlace, coords: { lat: number; lng: number }) => {
    const placeName = place.displayName?.text || 'Discovered Location';
    const address = place.formattedAddress || `${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}`;
    setPrefillPost(
      `Discovered ${placeName} (${address}) via ShareKaroo Live GPS.`
    );
    setActiveSection('feed');
  };

  const acceptedFriendIds = useMemo(() => {
    if (!profile) return [];
    return friendships
      .filter((f) => f.status === 'accepted')
      .map((f) => f.users.find((id) => id !== profile.uid))
      .filter((id): id is string => Boolean(id));
  }, [friendships, profile]);

  const pendingFriendRequestCount = useMemo(() => {
    if (!profile) return 0;
    return friendships.filter(
      (f) => f.status === 'pending' && f.recipientId === profile.uid
    ).length;
  }, [friendships, profile]);

  const activeVisitedProfile = useMemo(() => {
    if (!visitedProfile) return null;
    if (profile && visitedProfile.uid === profile.uid) return profile;
    return directoryProfiles.find((p) => p.uid === visitedProfile.uid) || visitedProfile;
  }, [visitedProfile, profile, directoryProfiles]);

  const handleToggleBlockUser = useCallback(
    (target: PublicProfile) => {
      if (blockedUidSet.has(target.uid)) {
        unblockUser(target.uid);
        setLiveToast({
          id: `unblock_${Date.now()}`,
          title: `Unblocked @${target.username}`,
          body: 'Posts, shops, and DMs from this account are visible again.',
          section: 'security',
        });
      } else {
        blockUser(target);
        setLiveToast({
          id: `block_${Date.now()}`,
          title: `Blocked @${target.username}`,
          body: 'Content and transfer suggestions from this user are now hidden.',
          section: 'security',
        });
      }
    },
    [blockedUidSet, blockUser, unblockUser]
  );

  const filteredDirectoryProfiles = useMemo(() => {
    const searchLower = directorySearch.trim().toLowerCase();
    return [...safeDirectoryProfiles]
      .sort((a, b) => getTimestampMillis(b.lastSeenAt) - getTimestampMillis(a.lastSeenAt))
      .filter((u) => {
        if (directoryFilter === 'online') {
          if (!formatPresence(u.lastSeenAt, u.showOnlineStatus !== false, nowMs).isOnline) {
            return false;
          }
        }
        if (directoryFilter === 'friends' && !acceptedFriendIds.includes(u.uid)) {
          return false;
        }
        if (searchLower) {
          const hay = `${u.displayName} ${u.username} ${u.cityOrVillage} ${u.country}`.toLowerCase();
          if (!hay.includes(searchLower)) return false;
        }
        return true;
      });
  }, [safeDirectoryProfiles, directorySearch, directoryFilter, acceptedFriendIds, nowMs]);

  const onlineExplorersCount = useMemo(() => {
    return safeDirectoryProfiles.filter(
      (u) => formatPresence(u.lastSeenAt, u.showOnlineStatus !== false, nowMs).isOnline
    ).length;
  }, [safeDirectoryProfiles, nowMs]);

  const mergedTransactions = useMemo(() => {
    const map: Record<string, WalletTransaction> = {};
    for (const tx of sentTransactions) map[tx.id] = tx;
    for (const tx of receivedTransactions) map[tx.id] = tx;
    return Object.values(map);
  }, [sentTransactions, receivedTransactions]);

  const mergedAdminTransactions = useMemo(() => {
    const map: Record<string, WalletTransaction> = {};
    for (const tx of mergedTransactions) map[tx.id] = tx;
    for (const tx of teamReviewTransactions) map[tx.id] = tx;
    for (const tx of adminAllTransactions) map[tx.id] = tx;
    return Object.values(map);
  }, [mergedTransactions, teamReviewTransactions, adminAllTransactions]);

  const mergedWalletPermissions = useMemo(() => {
    const map: Record<string, WalletUserPermission> = {
      ...teamReviewPermissions,
      ...adminAllWalletPermissions,
    };
    if (ownWalletPermission?.uid) {
      map[ownWalletPermission.uid] = ownWalletPermission;
    }
    return map;
  }, [teamReviewPermissions, adminAllWalletPermissions, ownWalletPermission]);

  const mergedListings = useMemo(() => {
    const map: Record<string, MarketListing> = {};
    for (const item of publicListings) map[item.id] = item;
    for (const item of ownListings) map[item.id] = item;
    return Object.values(map);
  }, [publicListings, ownListings]);

  const mergedOrders = useMemo(() => {
    const map: Record<string, MarketOrder> = {};
    for (const ord of buyerOrders) map[ord.id] = ord;
    for (const ord of sellerOrders) map[ord.id] = ord;
    return Object.values(map);
  }, [buyerOrders, sellerOrders]);

  const mergedIdentityProfiles = useMemo(() => {
    const map: Record<string, IdentityProfile> = {};
    for (const ip of publicIdentityProfiles) map[ip.id] = ip;
    for (const ip of ownIdentityProfiles) map[ip.id] = ip;
    return Object.values(map);
  }, [publicIdentityProfiles, ownIdentityProfiles]);

  const mergedShops = useMemo(() => {
    const map: Record<string, ShopStore> = {};
    for (const s of activeShops) map[s.id] = s;
    for (const s of ownShops) map[s.id] = s;
    return Object.values(map);
  }, [activeShops, ownShops]);

  const mergedAllAds = useMemo(() => {
    const map: Record<string, AdvertisementItem> = {};
    for (const ad of approvedAds) map[ad.id] = ad;
    for (const ad of ownAds) map[ad.id] = ad;
    for (const ad of adminAllAds) map[ad.id] = ad;
    return Object.values(map).sort(
      (a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt)
    );
  }, [approvedAds, ownAds, adminAllAds]);

  const mergedDonationCampaigns = useMemo(() => {
    const map: Record<string, DonationCampaign> = {};
    for (const c of publicDonationCampaigns) map[c.id] = c;
    for (const c of ownDonationCampaigns) map[c.id] = c;
    for (const c of adminAllDonationCampaigns) map[c.id] = c;
    return Object.values(map).sort(
      (a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt)
    );
  }, [publicDonationCampaigns, ownDonationCampaigns, adminAllDonationCampaigns]);

  const mergedDonations = useMemo(() => {
    const map: Record<string, DonationRecord> = {};
    for (const d of publicDonations) map[d.id] = d;
    for (const d of ownGivenDonations) map[d.id] = d;
    for (const d of ownReceivedDonations) map[d.id] = d;
    for (const d of adminAllDonations) map[d.id] = d;
    return Object.values(map).sort(
      (a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt)
    );
  }, [publicDonations, ownGivenDonations, ownReceivedDonations, adminAllDonations]);

  const userClassifications = useMemo(() => {
    const map: Record<string, UserClassificationAssignment> = {
      ...publicUserClassifications,
      ...adminAllUserClassifications,
    };
    if (ownUserClassification?.uid) {
      map[ownUserClassification.uid] = ownUserClassification;
    }
    return map;
  }, [publicUserClassifications, adminAllUserClassifications, ownUserClassification]);

  const adsByPlacement = useMemo(() => {
    const eligible = approvedAds.filter(
      (ad) => ad.status === 'approved' && (adSettings.allowVideoAds || ad.mediaType !== 'video')
    );
    const pick = (slot: AdPlacement) =>
      adSettings.enabledPlacements[slot] ? eligible.filter((ad) => ad.placements.includes(slot)) : [];
    return {
      status: pick('status'),
      feed: pick('feed'),
      profile: pick('profile'),
      marketplace: pick('marketplace'),
      communities: pick('communities'),
      explore: pick('explore'),
      sidebar: pick('sidebar'),
    };
  }, [approvedAds, adSettings]);

  const openShopInMarket = (shopId?: string) => {
    setSelectedShopIdForMarket(shopId || 'all');
    setActiveSection('marketplace');
  };

  const trackAdImpression = useCallback(
    (ad: AdvertisementItem) => {
      if (!firebaseUser?.emailVerified || !isOnline || ad.status !== 'approved') return;
      if (firebaseUser.uid === ad.ownerId) return;
      if (seenAdImpressionsRef.current.has(ad.id)) return;
      seenAdImpressionsRef.current.add(ad.id);
      updateDoc(doc(db, 'advertisements', ad.id), {
        impressionsCount: increment(1),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    },
    [firebaseUser, isOnline]
  );

  const trackAdClick = useCallback(
    (ad: AdvertisementItem) => {
      if (!firebaseUser?.emailVerified || !isOnline || ad.status !== 'approved') return;
      updateDoc(doc(db, 'advertisements', ad.id), {
        clicksCount: increment(1),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    },
    [firebaseUser, isOnline]
  );

  const handleAdCtaClick = (ad: AdvertisementItem) => {
    trackAdClick(ad);
    if (ad.ctaActionType === 'shop') {
      openShopInMarket(ad.targetId || ad.linkedShopId);
      return;
    }
    if (ad.ctaActionType === 'marketplace') {
      setActiveSection('marketplace');
      return;
    }
    if (ad.ctaActionType === 'profile') {
      const targetUid = ad.targetId || ad.ownerId;
      const found = directoryProfiles.find((p) => p.uid === targetUid);
      const target: PublicProfile = found || {
        uid: ad.ownerId,
        username: ad.ownerUsername,
        displayName: ad.ownerName,
        bio: ad.tagline || ad.description.slice(0, 140),
        avatarUrl: ad.ownerAvatar || HERO_ASSET_PATHS.explorerAvatar,
        country: ad.country,
        cityOrVillage: ad.country,
        settlementType: ad.settlementType,
        language: 'en',
        verifiedIdentity: ad.ownerVerified,
        privacyLevel: 'public',
        followersCount: 0,
        followingCount: 0,
        postsCount: 0,
      };
      handleVisitProfile(target);
      return;
    }
    if (ad.ctaActionType === 'message') {
      const found = directoryProfiles.find((p) => p.uid === ad.ownerId);
      const target: PublicProfile = found || {
        uid: ad.ownerId,
        username: ad.ownerUsername,
        displayName: ad.ownerName,
        bio: ad.tagline || '',
        avatarUrl: ad.ownerAvatar || HERO_ASSET_PATHS.explorerAvatar,
        country: ad.country,
        cityOrVillage: ad.country,
        settlementType: ad.settlementType,
        language: 'en',
        verifiedIdentity: ad.ownerVerified,
        privacyLevel: 'public',
        followersCount: 0,
        followingCount: 0,
        postsCount: 0,
      };
      handleOpenMessageWith(target);
    }
  };

  const openProfileStudio = (slotType?: IdentityProfileType) => {
    setSelectedProfileSlotForStudio(slotType || null);
    setActiveSection('profiles');
  };

  const handleProfileQuickAction = (action: ProfileSwitcherActionContext) => {
    if (action.openShopId !== undefined) {
      openShopInMarket(action.openShopId);
      return;
    }
    if (action.prefillText) {
      setPrefillPost(action.prefillText);
      setActiveSection('feed');
      return;
    }
    if (action.openSection) {
      setActiveSection(action.openSection);
    }
  };

  const handleQuickSwitchPersona = async (
    type: IdentityProfile['profileType'],
    options?: { syncCover?: boolean }
  ) => {
    if (!profile) {
      setAuthModalMode('signin');
      return;
    }
    if (!isOnline) return;
    const blueprint = PROFILE_TYPE_BLUEPRINTS.find((b) => b.type === type);
    const matching = ownIdentityProfiles.find((p) => p.profileType === type);
    const label = matching
      ? `${matching.emojiBadge || blueprint?.emoji || '👤'} ${matching.displayTitle}`
      : `${blueprint?.emoji || '👤'} ${blueprint?.shortLabel || type}`;
    try {
      const publicPatch: Record<string, unknown> = {
        activeProfileType: type,
        activeProfileLabel: label.slice(0, 60),
        updatedAt: serverTimestamp(),
      };
      const shouldSyncCover = options?.syncCover ?? profilePrefs.syncCoverOnSwitch;
      if (shouldSyncCover && matching) {
        const bg = resolveProfileBackground(matching, type);
        publicPatch.backgroundMode = bg.mode;
        publicPatch.backgroundPreset = bg.presetId.slice(0, 40);
        publicPatch.backgroundImageUrl = (bg.imageUrl || '').slice(0, 65536);
        publicPatch.backgroundTint = bg.tint;
      }
      await updateDoc(doc(db, 'publicProfiles', profile.uid), publicPatch);
      setLiveToast({
        id: `persona_${Date.now()}`,
        title: `Switched to ${label}`,
        body: 'Your active feed persona, tools, and profile badge are now live.',
        section: 'profiles',
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `publicProfiles/${profile.uid}`);
    }
  };

  const notificationPrefs: NotificationPrefs =
    userPrivate?.notificationPrefs || DEFAULT_NOTIFICATION_PREFS;

  const handleUpdateNotificationPrefs = async (nextPrefs: NotificationPrefs) => {
    if (!profile || !isOnline) return;
    try {
      await updateDoc(doc(db, 'userPrivate', profile.uid), {
        notificationPrefs: nextPrefs,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `userPrivate/${profile.uid}`);
    }
  };

  const handleChangeCurrency = (code: string) => {
    const clean = (code || 'USD').toUpperCase();
    setPreferredCurrency(clean);
    if (profile && isOnline) {
      updateDoc(doc(db, 'publicProfiles', profile.uid), {
        preferredCurrency: clean,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
      if (wallet) {
        updateDoc(doc(db, 'wallets', profile.uid), {
          currency: clean,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
    }
  };

  const toggleHideWalletBalance = useCallback(() => {
    setHideWalletBalance((prev) => {
      const next = !prev;
      if (firebaseUser?.emailVerified && isOnline && wallet) {
        updateDoc(doc(db, 'wallets', firebaseUser.uid), {
          hideBalance: next,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      return next;
    });
  }, [firebaseUser, isOnline, wallet]);

  const openSendGiftMoneyModal = (
    mode: 'money' | 'gift',
    target: PublicProfile | null = null,
    extra?: { amountUsd?: number; note?: string }
  ) => {
    if (!profile) {
      setAuthModalMode('signin');
      return;
    }
    setGiftMoneyModal({
      open: true,
      mode,
      target,
      amountUsd: extra?.amountUsd,
      note: extra?.note,
    });
  };

  const unreadCount = notifications.filter((n) => !n.read).length;
  const offlinePostIds = offlinePosts.map((p) => p.id);

  const pf = adminGovernance.platformFeatures;
  const showDonationsNav =
    (pf.donationsModuleEnabled &&
      (donationSettings.donationsPageEnabled || isAdAdmin || ownDonationCampaigns.length > 0)) ||
    isAdAdmin;
  const canSeeWalletModule =
    isPrimaryAdmin ||
    hasWalletTeamAccess ||
    (walletSettings.walletsEnabled !== false &&
      ownWalletPermission?.walletVisible !== false &&
      ownWalletPermission?.accountStatus !== 'banned');

  const navItems: { id: AppSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'feed', label: t(language, 'feed'), icon: Home },
    ...(pf.marketplaceModuleEnabled || isAdAdmin
      ? [{ id: 'marketplace' as AppSection, label: t(language, 'marketplace'), icon: ShoppingBag }]
      : []),
    ...(showDonationsNav
      ? [{ id: 'donations' as AppSection, label: t(language, 'donations'), icon: HandHeart }]
      : []),
    ...(pf.adsModuleEnabled || isAdAdmin
      ? [{ id: 'ads' as AppSection, label: t(language, 'ads'), icon: Megaphone }]
      : []),
    ...(pf.multiProfileModuleEnabled || isAdAdmin
      ? [{ id: 'profiles' as AppSection, label: t(language, 'profilesHub'), icon: Layers }]
      : []),
    ...(canSeeWalletModule ? [{ id: 'wallet' as AppSection, label: t(language, 'wallet'), icon: Wallet }] : []),
    { id: 'explore', label: t(language, 'explore'), icon: Compass },
    { id: 'messages', label: t(language, 'messages'), icon: Lock },
    ...(pf.communitiesModuleEnabled || isAdAdmin
      ? [{ id: 'communities' as AppSection, label: t(language, 'communities'), icon: Users }]
      : []),
    { id: 'security', label: t(language, 'security'), icon: ShieldCheck },
    { id: 'analytics', label: t(language, 'analytics'), icon: BarChart3 },
    ...(canOpenAdminPanel ? [{ id: 'admin' as AppSection, label: t(language, 'admin'), icon: Shield }] : []),
  ];

  const handleToggleWelcomeGuide = () => {
    setShowWelcomeGuide((prev) => {
      const next = !prev;
      localStorage.setItem('sharekaroo_hide_guide', next ? '0' : '1');
      return next;
    });
  };

  const handleClearFeedIntent = useCallback(() => {
    setComposerIntent(null);
    setFeedInitialTab(null);
  }, []);

  const handleClearInitialHub = useCallback(() => setInitialCommunityHub(null), []);
  const handleClearInitialCreate = useCallback(() => setInitialCommunityCreate(null), []);

  const handleQuickCreate = useCallback(
    (action: 'post' | 'schedule' | 'saved' | 'sell' | 'send' | 'gift' | 'group' | 'donate' | 'profile') => {
      if (action === 'post') {
        setActiveSection('feed');
        setComposerIntent({ mode: 'published', nonce: Date.now() });
        return;
      }
      if (action === 'schedule') {
        setActiveSection('feed');
        setComposerIntent({ mode: 'scheduled', nonce: Date.now() });
        return;
      }
      if (action === 'saved') {
        setActiveSection('feed');
        setFeedInitialTab('saved');
        return;
      }
      if (action === 'sell') {
        setActiveSection('marketplace');
        return;
      }
      if (action === 'send') {
        if (!profile) {
          setAuthModalMode('signin');
          return;
        }
        setGiftMoneyModal({ open: true, mode: 'money', target: null });
        return;
      }
      if (action === 'gift') {
        if (!profile) {
          setAuthModalMode('signin');
          return;
        }
        setGiftMoneyModal({ open: true, mode: 'gift', target: null });
        return;
      }
      if (action === 'group') {
        setInitialCommunityCreate('groups');
        setActiveSection('communities');
        return;
      }
      if (action === 'donate') {
        setActiveSection('donations');
        return;
      }
      if (action === 'profile') {
        setActiveSection('profiles');
      }
    },
    [profile]
  );

  const drawerNavEntries: NavMenuEntry[] = useMemo(() => {
    const groupOf = (id: AppSection): NavMenuEntry['group'] => {
      if (id === 'marketplace' || id === 'wallet' || id === 'donations' || id === 'ads') return 'money';
      if (id === 'profiles' || id === 'security' || id === 'analytics') return 'identity';
      if (id === 'admin') return 'admin';
      return 'social';
    };
    const metaOf = (id: AppSection): string | undefined => {
      if (id === 'profiles') return `${ownIdentityProfiles.length}/7`;
      if (id === 'analytics') return `${offlinePosts.length + offlinePlaces.length} saved`;
      if (id === 'communities') return `${mergedGroups.length + pages.length}`;
      if (id === 'marketplace') return `${mergedListings.length}`;
      return undefined;
    };
    return navItems.map((item) => ({
      id: item.id,
      label: item.label,
      description: SECTION_DESCRIPTIONS[item.id] || '',
      group: groupOf(item.id),
      icon: item.icon,
      meta: metaOf(item.id),
    }));
  }, [
    navItems,
    ownIdentityProfiles.length,
    offlinePosts.length,
    offlinePlaces.length,
    mergedGroups.length,
    pages.length,
    mergedListings.length,
  ]);

  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Google Maps Demo Quota Banner (Case A Specialization) */}
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Offline Mode Banner */}
      {!isOnline && (
        <div className="bg-amber-600 text-white px-4 py-2 text-xs font-medium flex items-center justify-center gap-2 sticky top-0 z-40">
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>{t(language, 'offlineBanner')}</span>
        </div>
      )}

      {/* Top Navigation Bar — Clean 3-Zone Contract with ☰ Universal Menu & Quick Jump */}
      <header className="sticky top-0 z-30 h-14 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-3 sm:px-4 lg:px-8 flex items-center justify-between gap-3 overflow-x-hidden">
        {/* Zone 1: ☰ Menu Drawer + Single-line Brand Wordmark */}
        <div className="flex items-center gap-2 min-w-0 shrink-0">
          <button
            type="button"
            onClick={() => setNavDrawerOpen(true)}
            aria-label="Open main navigation menu"
            title="All Features, Explorers, Currency, Theme & Controls"
            className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[40px] shrink-0 text-xs font-semibold whitespace-nowrap"
          >
            <Menu className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            <span>Menu</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('feed')}
            className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            ShareKaroo
          </button>
        </div>

        {/* Zone 2: Tablet horizontal navigation (desktop uses left sidebar rail) */}
        <nav className="hidden md:flex lg:hidden items-center gap-5 text-xs font-semibold text-slate-600 dark:text-slate-300">
          {navItems.slice(0, 5).map((item) => (
            <button
              key={item.id}
              type="button"
              onMouseEnter={() => prefetchSection(item.id)}
              onClick={() => setActiveSection(item.id)}
              className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                activeSection === item.id
                  ? 'border-teal-600 text-slate-900 dark:text-white'
                  : 'border-transparent hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Zone 3: Quick Jump + Role Switcher (Tablet/Desktop) + Alerts */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setQuickJumpOpen(true)}
            aria-label="Quick search and jump anywhere"
            title="Find anything or jump anywhere (Ctrl+K)"
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:border-teal-500 whitespace-nowrap shrink-0 min-h-[40px] min-w-[40px]"
          >
            <Search className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            <span className="hidden xl:inline">Jump</span>
            <span className="hidden xl:inline font-mono text-[10px] text-slate-400">Ctrl+K</span>
          </button>
          {profile ? (
            <>
              <ProfileSwitcherButton
                profile={profile}
                ownIdentityProfiles={ownIdentityProfiles}
                onSwitchPersona={handleQuickSwitchPersona}
                onOpenProfileStudio={openProfileStudio}
                onVisitOwnProfile={() => handleVisitProfile(profile)}
                onQuickAction={handleProfileQuickAction}
                onRequireAuth={() => setAuthModalMode('signin')}
                variant="header"
                className="hidden sm:inline-flex"
              />
              <button
                type="button"
                onClick={() => setNotificationsOpen(true)}
                aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
                className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 min-h-[40px] min-w-[40px]"
              >
                <Bell className="w-4 h-4" />
                <span className="tabular-nums hidden md:inline">
                  @{profile.username}
                  {unreadCount > 0 ? ` (${unreadCount})` : ''}
                </span>
                {unreadCount > 0 && (
                  <span className="md:hidden tabular-nums font-mono text-[11px]">{unreadCount}</span>
                )}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setAuthModalMode('signin')}
              className="px-3.5 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
            >
              {t(language, 'signIn')}
            </button>
          )}
        </div>
      </header>

      {/* Main 3-Column Responsive Workspace */}
      <div
        className={`flex-1 w-full mx-auto px-4 lg:px-8 py-6 pb-20 md:pb-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start ${
          activeSection === 'marketplace' && marketTheaterMode
            ? 'max-w-[1800px]'
            : 'max-w-[1440px]'
        }`}
      >
        {/* Left Navigation & Controls Rail */}
        <aside className="hidden lg:flex lg:col-span-3 flex-col gap-5 sticky top-20">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => prefetchSection(item.id)}
                  onFocus={() => prefetchSection(item.id)}
                  onClick={() => setActiveSection(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-semibold transition-colors min-h-[40px] ${
                    active
                      ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                  {item.id === 'profiles' && (
                    <span className="ml-auto text-[10px] font-mono tabular-nums text-teal-600 dark:text-teal-400">
                      {ownIdentityProfiles.length}/7
                    </span>
                  )}
                </button>
              );
            })}
            {profile && (
              <button
                type="button"
                onClick={() => handleVisitProfile(profile)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-xs font-semibold transition-colors min-h-[40px] ${
                  activeSection === 'profile' && activeVisitedProfile?.uid === profile.uid
                    ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <span className="inline-flex items-center gap-3 truncate">
                  <User className="w-4 h-4 shrink-0" />
                  <span className="truncate">My Profile &amp; Friends</span>
                </span>
                {pendingFriendRequestCount > 0 && (
                  <span className="font-mono tabular-nums text-[11px] text-teal-600 dark:text-teal-400">
                    +{pendingFriendRequestCount}
                  </span>
                )}
              </button>
            )}
          </div>

          {/* 1-ID · 7-Profile Quick Switcher */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            {profile && (() => {
              const activePersona = ownIdentityProfiles.find(
                (p) => p.profileType === (profile.activeProfileType || 'personal')
              );
              const activeSource = activePersona || profile;
              return (
                <ProfileBannerSurface
                  source={activeSource}
                  fallbackType={profile.activeProfileType || 'personal'}
                  alt={`${profile.displayName} active theme`}
                  className="h-11"
                >
                  <div className="absolute inset-x-3 bottom-1.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-white truncate">
                      🎭 1 ID · 7 Profiles ({ownIdentityProfiles.length}/7)
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveSection('profiles')}
                      className="text-[10px] font-semibold text-teal-200 hover:underline shrink-0"
                    >
                      Studio
                    </button>
                  </div>
                </ProfileBannerSurface>
              );
            })()}
            <div className="p-4 space-y-2.5">
              {!profile && (
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    🎭 1 ID · 7 Profiles ({ownIdentityProfiles.length}/7)
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveSection('profiles')}
                    className="text-[11px] font-semibold text-teal-600 dark:text-teal-400 hover:underline"
                  >
                    Studio
                  </button>
                </div>
              )}
              {profile && (
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="truncate">
                    Main: <strong className="text-slate-800 dark:text-slate-200">@{profile.username}</strong>
                  </span>
                  {profile.activeProfileLabel && (
                    <span className="font-semibold text-teal-600 dark:text-teal-400 truncate max-w-[120px]">
                      {profile.activeProfileLabel}
                    </span>
                  )}
                </div>
              )}
              <div className="grid grid-cols-4 gap-1.5">
                {[...PROFILE_TYPE_BLUEPRINTS]
                  .sort((a, b) => {
                    const aIdx = profilePrefs.pinnedTypes.indexOf(a.type);
                    const bIdx = profilePrefs.pinnedTypes.indexOf(b.type);
                    if (aIdx !== -1 && bIdx !== -1) return aIdx - bIdx;
                    if (aIdx !== -1) return -1;
                    if (bIdx !== -1) return 1;
                    return 0;
                  })
                  .map((bp) => {
                  const slotMatch = ownIdentityProfiles.find((p) => p.profileType === bp.type);
                  const isConfigured = Boolean(slotMatch);
                  const isCurrent = (profile?.activeProfileType || 'personal') === bp.type;
                  const isPinned = profilePrefs.pinnedTypes.includes(bp.type);
                  const slotBg = resolveProfileBackground(slotMatch, bp.type);
                  return (
                    <button
                      key={bp.type}
                      type="button"
                      title={`${bp.label}${isConfigured ? ` · ${slotBg.label} (Click to switch)` : ' (Click to create)'}`}
                      onClick={() => (isConfigured ? handleQuickSwitchPersona(bp.type) : openProfileStudio(bp.type))}
                      className={`relative flex flex-col items-center justify-center py-2 px-1 rounded-lg border text-[10px] font-semibold transition-all min-h-[46px] ${
                        isCurrent
                          ? `${slotBg.tintTokens.borderClass} ${slotBg.tintTokens.softBgClass} ${slotBg.tintTokens.textClass}`
                          : isConfigured
                          ? 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                          : 'border-dashed border-slate-200 dark:border-slate-800 text-slate-400 hover:text-slate-600'
                      }`}
                    >
                      {isCurrent ? (
                        <CheckCircle2 className="w-2.5 h-2.5 absolute top-1 right-1 text-teal-600 dark:text-teal-400" aria-hidden="true" />
                      ) : isPinned ? (
                        <Pin className="w-2.5 h-2.5 absolute top-1 right-1 text-amber-500" aria-hidden="true" />
                      ) : null}
                      <span className="text-sm leading-none">{bp.emoji}</span>
                      <span className="truncate w-full text-center mt-1">{bp.shortLabel.split(' ')[0]}</span>
                    </button>
                  );
                })}
              <button
                type="button"
                title="Browse or Create Shops"
                onClick={() => openShopInMarket()}
                className="flex flex-col items-center justify-center py-1.5 px-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[10px] font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30"
              >
                <span className="text-sm leading-none">🏬</span>
                <span className="truncate w-full text-center mt-1">Shops</span>
              </button>
              </div>
            </div>
          </div>

          {/* Workspace Preferences: Theme, Language, PWA Install */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
              Localization &amp; Display
            </p>

            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-slate-400 shrink-0" />
              <select
                aria-label="Select application language"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="flex-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[38px]"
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
                onChange={handleChangeCurrency}
                ariaLabel="Select display currency"
                showFullName
                className="flex-1"
                title="Default Currency (All Views & Wallet)"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setDarkMode(!darkMode)}
                className="flex-1 inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px]"
              >
                {darkMode ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5" />}
                <span>{darkMode ? t(language, 'lightMode') : t(language, 'darkMode')}</span>
              </button>
              <PWAInstallButton label={t(language, 'installApp')} />
            </div>

            {firebaseUser && (
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 min-h-[38px]"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{t(language, 'signOut')}</span>
              </button>
            )}
          </div>
        </aside>

        {/* Center Primary Viewport */}
        <main
          className={`min-w-0 space-y-4 ${
            activeSection === 'marketplace' && marketTheaterMode
              ? 'lg:col-span-9'
              : 'lg:col-span-6'
          }`}
        >
          {/* Unified Search & Quick Create Bar (Clean Single Row — Zero Duplicate Profile Chips) */}
          <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5">
            <button
              type="button"
              onClick={() => setQuickJumpOpen(true)}
              className="flex-1 min-w-0 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 text-left min-h-[40px]"
            >
              <Search className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
              <span className="truncate">Search people, shops, groups, wallet, or actions...</span>
            </button>

            <QuickCreateMenuButton onQuickCreate={handleQuickCreate} />
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={activeSection === 'profile' && activeVisitedProfile ? `profile-${activeVisitedProfile.uid}` : activeSection}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
            >
              {activeSection === 'feed' && (
                <FeedView
                  profile={profile}
                  directoryProfiles={safeDirectoryProfiles}
                  posts={visiblePostsForFeed}
                  loadingPosts={loadingPosts}
                  isOnline={isOnline}
                  language={language}
                  nowMs={nowMs}
                  offlinePostIds={offlinePostIds}
                  followingIds={followingIds}
                  subscribedIds={subscribedIds}
                  friendIds={acceptedFriendIds}
                  affinityWeights={affinityWeights}
                  statusStories={visibleStatusStories}
                  feedAds={adsByPlacement.feed}
                  statusAds={adsByPlacement.status}
                  adSettings={adSettings}
                  onAdImpression={trackAdImpression}
                  onAdCtaClick={handleAdCtaClick}
                  onOpenAdsStudio={() => setActiveSection('ads')}
                  onRefreshOffline={refreshOfflineVault}
                  onTrackEvent={handleTrackEvent}
                  onVisitProfile={handleVisitProfile}
                  onFollowToggle={handleFollowToggle}
                  onOpenSendGift={(target) => openSendGiftMoneyModal('gift', target)}
                  onRequireAuth={() => setAuthModalMode('signin')}
                  ownIdentityProfiles={ownIdentityProfiles}
                  onQuickSwitchPersona={handleQuickSwitchPersona}
                  onOpenProfileStudio={openProfileStudio}
                  prefillContent={prefillPost}
                  onClearPrefill={() => setPrefillPost(undefined)}
                  groups={mergedGroups}
                  pages={pages}
                  joinedGroupIds={joinedGroupIds}
                  followedPageIds={followedPageIds}
                  userBookmarks={userBookmarks}
                  composerIntent={composerIntent}
                  initialFeedTab={feedInitialTab}
                  onClearFeedIntent={handleClearFeedIntent}
                  showWelcomeGuide={showWelcomeGuide}
                  onDismissWelcomeGuide={() => {
                    setShowWelcomeGuide(false);
                    localStorage.setItem('sharekaroo_hide_guide', '1');
                  }}
                  onQuickNavigateSection={(sec) => setActiveSection(sec)}
                  onToggleBlockUser={handleToggleBlockUser}
                  onOpenSafetyCenter={() => setActiveSection('security')}
                />
              )}

              <Suspense fallback={<SectionLoadingFallback />}>
                {activeSection === 'marketplace' && (
                  <MarketplaceView
                    profile={profile}
                    directoryProfiles={safeDirectoryProfiles}
                    blockedUidSet={blockedUidSet}
                    onToggleBlockUser={handleToggleBlockUser}
                    listings={mergedListings}
                    orders={mergedOrders}
                    shops={mergedShops}
                    followedShopIds={followedShopIds}
                    initialShopId={selectedShopIdForMarket}
                    onClearInitialShop={() => setSelectedShopIdForMarket(null)}
                    onShopFollowChange={(shopId, followed) =>
                      setFollowedShopIds((prev) =>
                        followed ? Array.from(new Set([...prev, shopId])) : prev.filter((id) => id !== shopId)
                      )
                    }
                    marketplaceAds={adsByPlacement.marketplace}
                    allowMarketplaceAds={adSettings.enabledPlacements.marketplace}
                    onAdImpression={trackAdImpression}
                    onAdCtaClick={handleAdCtaClick}
                    onOpenAdsStudio={() => setActiveSection('ads')}
                    wallet={wallet}
                    preferredCurrency={preferredCurrency}
                    onChangeCurrency={handleChangeCurrency}
                    theaterMode={marketTheaterMode}
                    onToggleTheaterMode={toggleMarketTheaterMode}
                    language={language}
                    isOnline={isOnline}
                    nowMs={nowMs}
                    onVisitProfile={handleVisitProfile}
                    onOpenMessage={handleOpenMessageWith}
                    onOpenSendGift={(target) => openSendGiftMoneyModal('gift', target)}
                    onRequireAuth={() => setAuthModalMode('signin')}
                  />
                )}

                {activeSection === 'donations' && (
                  <DonationsView
                    profile={profile}
                    wallet={wallet}
                    isAdAdmin={isAdAdmin}
                    donationSettings={donationSettings}
                    campaigns={mergedDonationCampaigns}
                    donations={mergedDonations}
                    directoryProfiles={directoryProfiles}
                    governance={adminGovernance}
                    userClassifications={userClassifications}
                    preferredCurrency={preferredCurrency}
                    isOnline={isOnline}
                    onVisitProfile={handleVisitProfile}
                    onOpenSecurity={() => setActiveSection('security')}
                    onOpenWallet={() => setActiveSection('wallet')}
                    onOpenAdminDonations={
                      isAdAdmin
                        ? () => {
                            setAdminInitialTab('donations');
                            setActiveSection('admin');
                          }
                        : undefined
                    }
                    onRequireAuth={() => setAuthModalMode('signin')}
                  />
                )}

                {activeSection === 'ads' && (
                  <AdsStudioView
                    profile={profile}
                    userEmail={firebaseUser?.email || null}
                    isPrimaryAdmin={isPrimaryAdmin}
                    isAdAdmin={isAdAdmin}
                    adSettings={adSettings}
                    allAds={mergedAllAds}
                    shops={ownShops}
                    preferredCurrency={preferredCurrency}
                    isOnline={isOnline}
                    onRequireAuth={() => setAuthModalMode('signin')}
                    onAdImpression={trackAdImpression}
                    onAdCtaClick={handleAdCtaClick}
                    onVisitAdvertiser={handleVisitProfile}
                    onOpenAdminPanel={isAdAdmin ? () => setActiveSection('admin') : undefined}
                  />
                )}

                {activeSection === 'profiles' && (
                  <MultiProfileStudioView
                    profile={profile}
                    ownIdentityProfiles={ownIdentityProfiles}
                    publicIdentityProfiles={publicIdentityProfiles}
                    ownShops={ownShops}
                    directoryProfiles={directoryProfiles}
                    preferredCurrency={preferredCurrency}
                    isOnline={isOnline}
                    initialSelectedType={selectedProfileSlotForStudio}
                    onClearInitialType={() => setSelectedProfileSlotForStudio(null)}
                    onQuickSwitchPersona={handleQuickSwitchPersona}
                    onPrefillFeedPost={(text) => {
                      setPrefillPost(text);
                      setActiveSection('feed');
                    }}
                    onOpenAdsStudio={() => setActiveSection('ads')}
                    onOpenWallet={() => setActiveSection('wallet')}
                    onOpenSecurity={() => setActiveSection('security')}
                    onRequireAuth={() => setAuthModalMode('signin')}
                    onVisitProfile={handleVisitProfile}
                    onOpenMessage={handleOpenMessageWith}
                    onOpenMarketplaceShops={(shopId) => openShopInMarket(shopId)}
                    onGoToFeed={() => setActiveSection('feed')}
                  />
                )}

                {activeSection === 'wallet' && (
                  <WalletView
                    profile={profile}
                    wallet={wallet}
                    transactions={mergedTransactions}
                    directoryProfiles={safeDirectoryProfiles}
                    blockedUidSet={blockedUidSet}
                    preferredCurrency={preferredCurrency}
                    onChangeCurrency={handleChangeCurrency}
                    language={language}
                    isOnline={isOnline}
                    isPrimaryAdmin={isPrimaryAdmin}
                    walletSettings={walletSettings}
                    walletPermission={ownWalletPermission}
                    hideBalance={hideWalletBalance}
                    onToggleHideBalance={toggleHideWalletBalance}
                    onOpenSendModal={(prefill) =>
                      openSendGiftMoneyModal(prefill.mode, prefill.target || null, {
                        amountUsd: prefill.amountUsd,
                        note: prefill.note,
                      })
                    }
                    onOpenAdminWallet={
                      canOpenAdminPanel
                        ? () => {
                            setAdminInitialTab('wallets');
                            setActiveSection('admin');
                          }
                        : undefined
                    }
                    onRequireAuth={() => setAuthModalMode('signin')}
                  />
                )}

                {activeSection === 'profile' && activeVisitedProfile && (
                  <UserProfileView
                    viewedProfile={activeVisitedProfile}
                    currentUser={profile}
                    allProfiles={safeDirectoryProfiles}
                    posts={mergedPosts}
                    listings={mergedListings}
                    identityProfiles={mergedIdentityProfiles}
                    shops={mergedShops}
                    governance={adminGovernance}
                    userClassifications={userClassifications}
                    profileAds={adsByPlacement.profile}
                    allowProfileAds={adSettings.enabledPlacements.profile}
                    onAdImpression={trackAdImpression}
                    onAdCtaClick={handleAdCtaClick}
                    onOpenAdsStudio={() => setActiveSection('ads')}
                    preferredCurrency={preferredCurrency}
                    followingIds={followingIds}
                    subscribedIds={subscribedIds}
                    friendships={friendships}
                    onBack={() => setActiveSection(previousSection === 'profile' ? 'feed' : previousSection)}
                    onVisitProfile={handleVisitProfile}
                    onFollowToggle={handleFollowToggle}
                    onSubscribeToggle={handleSubscribeToggle}
                    onSendFriendRequest={handleSendFriendRequest}
                    onAcceptFriendRequest={handleAcceptFriendRequest}
                    onRemoveFriendship={handleRemoveFriendship}
                    onOpenMessage={handleOpenMessageWith}
                    onOpenSendGift={(target) => openSendGiftMoneyModal('gift', target)}
                    onOpenSendMoney={(target) => openSendGiftMoneyModal('money', target)}
                    onOpenMarketplace={() => setActiveSection('marketplace')}
                    onOpenShop={(shopId) => openShopInMarket(shopId)}
                    onOpenMultiProfileStudio={(slotType) => openProfileStudio(slotType)}
                    onQuickSwitchPersona={handleQuickSwitchPersona}
                    onEditOwnProfile={() => setActiveSection('security')}
                    onChangeCurrency={handleChangeCurrency}
                    onOpenWallet={() => setActiveSection('wallet')}
                    blockedUidSet={blockedUidSet}
                    onToggleBlockUser={handleToggleBlockUser}
                    nowMs={nowMs}
                  />
                )}

                {activeSection === 'explore' && (
                  <ExploreNearbyView
                    language={language}
                    isOnline={isOnline}
                    exploreAds={adsByPlacement.explore}
                    allowExploreAds={adSettings.enabledPlacements.explore}
                    onAdImpression={trackAdImpression}
                    onAdCtaClick={handleAdCtaClick}
                    onVisitAdvertiser={handleVisitProfile}
                    onOpenAdsStudio={() => setActiveSection('ads')}
                    onBroadcastPlace={handleBroadcastPlace}
                    onRefreshOffline={refreshOfflineVault}
                    onTrackDiscovery={(region) =>
                      handleTrackEvent('poi_discover', `poi_${Date.now()}`, 'Travel', region)
                    }
                  />
                )}

                {activeSection === 'communities' && (
                  <CommunitiesView
                    profile={profile}
                    groups={mergedGroups}
                    pages={pages}
                    posts={mergedPosts}
                    shops={mergedShops}
                    directoryProfiles={directoryProfiles}
                    joinedGroupIds={joinedGroupIds}
                    followedPageIds={followedPageIds}
                    isOnline={isOnline}
                    nowMs={nowMs}
                    communityAds={adsByPlacement.communities}
                    allowCommunityAds={adSettings.enabledPlacements.communities}
                    onAdImpression={trackAdImpression}
                    onAdCtaClick={handleAdCtaClick}
                    onVisitAdvertiser={handleVisitProfile}
                    onVisitProfile={handleVisitProfile}
                    onOpenShop={(shopId) => openShopInMarket(shopId)}
                    onOpenAdsStudio={() => setActiveSection('ads')}
                    onRequireAuth={() => setAuthModalMode('signin')}
                    onGroupMembershipChange={(groupId, joined) =>
                      setJoinedGroupIds((prev) =>
                        joined
                          ? Array.from(new Set([...prev, groupId]))
                          : prev.filter((id) => id !== groupId)
                      )
                    }
                    onPageFollowChange={(pageId, followed) =>
                      setFollowedPageIds((prev) =>
                        followed
                          ? Array.from(new Set([...prev, pageId]))
                          : prev.filter((id) => id !== pageId)
                      )
                    }
                    initialHub={initialCommunityHub}
                    onClearInitialHub={handleClearInitialHub}
                    initialOpenCreate={initialCommunityCreate}
                    onClearInitialCreate={handleClearInitialCreate}
                  />
                )}

                {activeSection === 'messages' && (
                  <MessagesView
                    profile={profile}
                    directoryProfiles={safeDirectoryProfiles}
                    friendIds={acceptedFriendIds}
                    initialTargetProfile={dmTargetProfile}
                    onClearInitialTarget={() => setDmTargetProfile(null)}
                    onVisitProfile={handleVisitProfile}
                    onOpenSendGiftMoney={(target, mode) => openSendGiftMoneyModal(mode, target)}
                    preferredCurrency={preferredCurrency}
                    autoTranslateDefault={Boolean(profile?.autoTranslate)}
                    isOnline={isOnline}
                    language={language}
                    nowMs={nowMs}
                    onRequireAuth={() => setAuthModalMode('signin')}
                    blockedUidSet={blockedUidSet}
                    onToggleBlockUser={handleToggleBlockUser}
                  />
                )}

                {activeSection === 'security' && (
                  <IdentitySecurityView
                    profile={profile}
                    userPrivate={userPrivate}
                    verificationRecord={verificationRecord}
                    isOnline={isOnline}
                    language={language}
                    preferredCurrency={preferredCurrency}
                    onChangeLanguage={setLanguage}
                    onChangeCurrency={handleChangeCurrency}
                    onMfaEnabledInSession={() => setMfaVerifiedSession(true)}
                    onRequireAuth={() => setAuthModalMode('signin')}
                    blockedUsers={blockedUsers}
                    onUnblockUser={unblockUser}
                    notificationPrefs={notificationPrefs}
                    onUpdateNotificationPrefs={handleUpdateNotificationPrefs}
                    ownIdentityProfiles={ownIdentityProfiles}
                    ownedGroups={mergedGroups.filter((g) => g.ownerId === profile?.uid)}
                    ownedPages={pages.filter((p) => p.ownerId === profile?.uid)}
                    ownShops={ownShops}
                    wallet={wallet}
                    hideWalletBalance={hideWalletBalance}
                    onToggleHideWalletBalance={toggleHideWalletBalance}
                    onNavigateSection={(sec) => setActiveSection(sec)}
                  />
                )}

                {activeSection === 'analytics' && (
                  <AnalyticsOfflineView
                    analyticsEvents={analyticsEvents}
                    offlinePosts={offlinePosts}
                    offlinePlaces={offlinePlaces}
                    outboxQueue={outboxQueue}
                    isOnline={isOnline}
                    language={language}
                    onRefreshOffline={refreshOfflineVault}
                    onSyncOutbox={syncOutbox}
                  />
                )}

                {activeSection === 'admin' && (
                  <AdminDashboardView
                    profile={profile}
                    userEmail={firebaseUser?.email || null}
                    isPrimaryAdmin={isPrimaryAdmin}
                    isAdAdmin={isAdAdmin}
                    adSettings={adSettings}
                    allAds={mergedAllAds}
                    posts={mergedPosts}
                    statusStories={statusStories}
                    listings={mergedListings}
                    shops={mergedShops}
                    directoryProfiles={directoryProfiles}
                    identityProfiles={mergedIdentityProfiles}
                    donationSettings={donationSettings}
                    donationCampaigns={mergedDonationCampaigns}
                    donations={mergedDonations}
                    governance={adminGovernance}
                    userClassifications={userClassifications}
                    adminWallet={wallet}
                    walletSettings={walletSettings}
                    allWallets={adminAllWallets}
                    allWalletTransactions={mergedAdminTransactions}
                    walletPermissions={mergedWalletPermissions}
                    ownWalletPermission={ownWalletPermission}
                    hideWalletBalance={hideWalletBalance}
                    onToggleHideWalletBalance={toggleHideWalletBalance}
                    initialTab={adminInitialTab}
                    onClearInitialTab={() => setAdminInitialTab(null)}
                    onOpenDonationsPage={() => setActiveSection('donations')}
                    preferredCurrency={preferredCurrency}
                    isOnline={isOnline}
                    nowMs={nowMs}
                    onVisitProfile={handleVisitProfile}
                    onOpenAdsStudio={() => setActiveSection('ads')}
                  />
                )}
              </Suspense>
            </motion.div>
          </AnimatePresence>
        </main>

        {/* Right Global Context & Directory Rail */}
        <aside
          className={`hidden ${
            activeSection === 'marketplace' && marketTheaterMode ? '' : 'lg:flex lg:col-span-3'
          } flex-col gap-5 sticky top-20`}
        >
          {/* Compact Global Wallet & Marketplace Strip */}
          {canSeeWalletModule && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Current Wallet
                    </p>
                    <button
                      type="button"
                      onClick={toggleHideWalletBalance}
                      aria-label={hideWalletBalance ? 'Show wallet balance' : 'Hide wallet balance'}
                      title={hideWalletBalance ? 'Show balance' : 'Hide balance'}
                      className="p-1 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      {hideWalletBalance ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  <p className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white truncate">
                    {hideWalletBalance
                      ? '••••••••'
                      : wallet
                      ? formatMoney(wallet.balanceUsd, preferredCurrency)
                      : formatMoney(0, preferredCurrency)}
                  </p>
                  {wallet && Number(wallet.savingsUsd || 0) > 0 && (
                    <p className="text-[10px] font-mono tabular-nums text-emerald-600 dark:text-emerald-400 truncate">
                      Save Wallet: {hideWalletBalance ? '••••' : formatMoney(wallet.savingsUsd || 0, preferredCurrency)}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setActiveSection('wallet')}
                  className="px-2.5 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 shrink-0"
                >
                  Open Wallet
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => openSendGiftMoneyModal('money', null)}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-slate-900 dark:bg-teal-600 text-xs font-semibold text-white hover:opacity-90"
                >
                  <ArrowUpRight className="w-3.5 h-3.5" />
                  <span>Send</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSection('wallet')}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <ArrowDownLeft className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                  <span>Receive</span>
                </button>
                <button
                  type="button"
                  onClick={() => openSendGiftMoneyModal('gift', null)}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Gift className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span>Send Gift</span>
                </button>
                <button
                  type="button"
                  onClick={() => openShopInMarket()}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Store className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                  <span>Shops ({mergedShops.length})</span>
                </button>
              </div>
            </div>
          )}

          {/* Admin-Allowed Sidebar Promotional Ad Spotlight */}
          {adSettings.enabledPlacements.sidebar && adsByPlacement.sidebar.length > 0 && (
            <SponsoredAdCard
              ad={adsByPlacement.sidebar[0]}
              variant="sidebar"
              onImpression={trackAdImpression}
              onCtaClick={handleAdCtaClick}
              onVisitAdvertiser={handleVisitProfile}
              onOpenAdsStudio={() => setActiveSection('ads')}
            />
          )}

          {/* Mobile-Parity Quick Actions & Connected Hubs */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Connected Cities, Islands &amp; Villages
              </h2>
              <button
                type="button"
                onClick={() => setActiveSection('explore')}
                className="text-xs font-semibold text-teal-600 dark:text-teal-400 hover:underline"
              >
                Open Map
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {GLOBAL_HUBS.slice(0, 6).map((hub) => (
                <button
                  key={hub.id}
                  type="button"
                  onClick={() => setActiveSection('explore')}
                  className="w-full py-2 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 px-1 rounded transition-colors"
                >
                  <div>
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {hub.name}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 capitalize">
                      {hub.country} · {hub.settlementType}
                    </p>
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-slate-400">
                    {hub.lat.toFixed(1)}, {hub.lng.toFixed(1)}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Global Explorers Directory with Live Presence */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Global Explorers
              </h2>
              <span className="text-[11px] font-mono tabular-nums text-teal-600 dark:text-teal-400">
                {onlineExplorersCount} active now
              </span>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={directorySearch}
                onChange={(e) => setDirectorySearch(e.target.value)}
                placeholder="Search explorers, cities..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 pl-8 pr-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 min-h-[36px]"
              />
            </div>

            <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800">
              {(
                [
                  ['all', 'All'],
                  ['online', 'Active'],
                  ['friends', 'Friends'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setDirectoryFilter(id)}
                  className={`flex-1 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                    directoryFilter === id
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {filteredDirectoryProfiles.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No matching explorers found in this filter.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-80 overflow-y-auto pr-0.5">
                {filteredDirectoryProfiles.slice(0, 10).map((u) => {
                  const isMe = profile?.uid === u.uid;
                  const isFollowing = followingIds.includes(u.uid);
                  const presence = formatPresence(u.lastSeenAt, u.showOnlineStatus !== false, nowMs);
                  return (
                    <div key={u.uid} className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleVisitProfile(u)}
                        className="flex items-center gap-2.5 min-w-0 text-left flex-1 group"
                      >
                        <img
                          src={u.avatarUrl || HERO_ASSET_PATHS.explorerAvatar}
                          alt={u.displayName}
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            e.currentTarget.onerror = null;
                            e.currentTarget.src = HERO_ASSET_PATHS.explorerAvatar;
                          }}
                          className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1">
                            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate group-hover:underline">
                              {u.displayName}
                            </p>
                            {u.verifiedIdentity && (
                              <ShieldCheck className="w-3 h-3 text-teal-600 dark:text-teal-400 shrink-0" />
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            <span
                              className={
                                presence.isOnline
                                  ? 'text-teal-600 dark:text-teal-400 font-semibold'
                                  : ''
                              }
                            >
                              {presence.label}
                            </span>
                            {' · '}
                            {u.cityOrVillage}
                          </p>
                        </div>
                      </button>
                      {!isMe && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openSendGiftMoneyModal('gift', u)}
                            aria-label={`Send gift to ${u.displayName}`}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                          >
                            <Gift className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenMessageWith(u)}
                            aria-label={`Message ${u.displayName}`}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <Lock className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleFollowToggle(u)}
                            className={`px-2 py-1 rounded-lg text-[11px] font-semibold shrink-0 ${
                              isFollowing
                                ? 'border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                                : 'bg-slate-900 dark:bg-teal-600 text-white'
                            }`}
                          >
                            {isFollowing ? 'Following' : (
                              <span className="inline-flex items-center gap-1">
                                <UserPlus className="w-3 h-3" />
                                Follow
                              </span>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Mobile/Quick Footer */}
          <footer className="px-2 text-[11px] text-slate-400 space-y-1">
            <p>ShareKaroo · Global Social Platform</p>
            <p>
              <button
                type="button"
                onClick={() => setActiveSection('analytics')}
                className="underline hover:text-slate-600 dark:hover:text-slate-200"
              >
                Offline Vault ({offlinePosts.length + offlinePlaces.length})
              </button>
              {' · '}
              <button
                type="button"
                onClick={() => setActiveSection('security')}
                className="underline hover:text-slate-600 dark:hover:text-slate-200"
              >
                Privacy &amp; MFA
              </button>
            </p>
          </footer>
        </aside>
      </div>

      {/* Mobile Compact Bottom Tab Bar (Thumb Zone, <= 15% Sticky Cap) */}
      <nav
        aria-label="Mobile Navigation"
        className={`md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid ${
          canSeeWalletModule ? 'grid-cols-5' : 'grid-cols-4'
        } items-center`}
      >
        {(
          [
            ['feed', 'Feed', Home],
            ['marketplace', 'Market', ShoppingBag],
            ...(canSeeWalletModule ? [['wallet', 'Wallet', Wallet] as const] : []),
            ['messages', 'DMs', Lock],
          ] as const
        ).map(([id, shortLabel, Icon]) => {
          const active = activeSection === id;
          return (
            <button
              key={id}
              type="button"
              onMouseEnter={() => prefetchSection(id)}
              onFocus={() => prefetchSection(id)}
              onClick={() => setActiveSection(id)}
              className={`flex flex-col items-center justify-center min-h-[44px] ${
                active
                  ? 'text-teal-600 dark:text-teal-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-medium mt-0.5">{shortLabel}</span>
            </button>
          );
        })}
        {profile ? (
          <button
            type="button"
            onClick={() => handleVisitProfile(profile)}
            aria-label="Open my profile"
            className={`flex flex-col items-center justify-center min-h-[44px] ${
              activeSection === 'profile' && activeVisitedProfile?.uid === profile.uid
                ? 'text-teal-600 dark:text-teal-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <User className="w-5 h-5" />
            <span className="text-[10px] font-medium mt-0.5">Profile</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setActiveSection('explore')}
            onMouseEnter={() => prefetchSection('explore')}
            aria-label="Explore nearby"
            className={`flex flex-col items-center justify-center min-h-[44px] ${
              activeSection === 'explore'
                ? 'text-teal-600 dark:text-teal-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Compass className="w-5 h-5" />
            <span className="text-[10px] font-medium mt-0.5">Explore</span>
          </button>
        )}
      </nav>

      {/* Global Explorers & Friends Directory Drawer */}
      <AnimatePresence>
        {mobileExplorersOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setMobileExplorersOpen(false)}
            className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs"
          >
            <motion.div
              initial={{ x: 320 }}
              animate={{ x: 0 }}
              exit={{ x: 320 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-white dark:bg-slate-900 h-full flex flex-col border-l border-slate-200 dark:border-slate-800"
            >
              <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Global Explorers
                  </h2>
                  <p className="text-[11px] font-mono tabular-nums text-teal-600 dark:text-teal-400">
                    {onlineExplorersCount} active now
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileExplorersOpen(false)}
                  aria-label="Close explorers directory"
                  className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 space-y-3 flex-1 overflow-y-auto">
                <input
                  type="search"
                  value={directorySearch}
                  onChange={(e) => setDirectorySearch(e.target.value)}
                  placeholder="Search explorers, cities..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                />
                <div className="space-y-2.5">
                  {filteredDirectoryProfiles.map((u) => {
                    const presence = formatPresence(u.lastSeenAt, u.showOnlineStatus !== false, nowMs);
                    return (
                      <div
                        key={u.uid}
                        className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100 dark:border-slate-800"
                      >
                        <button
                          type="button"
                          onClick={() => handleVisitProfile(u)}
                          className="flex items-center gap-2.5 min-w-0 text-left flex-1"
                        >
                          <img
                            src={u.avatarUrl || HERO_ASSET_PATHS.explorerAvatar}
                            alt={u.displayName}
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                              e.currentTarget.onerror = null;
                              e.currentTarget.src = HERO_ASSET_PATHS.explorerAvatar;
                            }}
                            className="w-9 h-9 rounded-full object-cover shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {u.displayName}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              <span className={presence.isOnline ? 'text-teal-600 dark:text-teal-400 font-semibold' : ''}>
                                {presence.label}
                              </span>
                              {' · '}@{u.username}
                            </p>
                          </div>
                        </button>
                        {profile?.uid !== u.uid && (
                          <button
                            type="button"
                            onClick={() => handleOpenMessageWith(u)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-[11px] font-semibold shrink-0"
                          >
                            DM
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Live In-App Real-Time Alert Toast */}
      <AnimatePresence>
        {liveToast && (
          <motion.div
            key={liveToast.id}
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className="fixed bottom-18 md:bottom-5 right-4 z-40 max-w-sm rounded-xl border border-teal-300 dark:border-teal-800 bg-white dark:bg-slate-900 shadow-2xl p-3.5 flex items-start gap-3"
          >
            <Bell className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" />
            <button
              type="button"
              onClick={() => {
                setActiveSection(liveToast.section);
                setLiveToast(null);
              }}
              className="text-left min-w-0 flex-1"
            >
              <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                {liveToast.title}
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2 mt-0.5">
                {liveToast.body}
              </p>
            </button>
            <button
              type="button"
              onClick={() => setLiveToast(null)}
              aria-label="Dismiss toast"
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {notificationsOpen && (
        <Suspense fallback={null}>
          <NotificationsDrawer
            open={notificationsOpen}
            onClose={() => setNotificationsOpen(false)}
            notifications={notifications}
            isOnline={isOnline}
            notificationPrefs={notificationPrefs}
            onUpdatePrefs={handleUpdateNotificationPrefs}
            onNavigate={(section) => setActiveSection(section)}
          />
        </Suspense>
      )}

      {giftMoneyModal.open && (
        <Suspense fallback={null}>
          <SendGiftMoneyModal
            open={giftMoneyModal.open}
            initialMode={giftMoneyModal.mode}
            initialRecipient={giftMoneyModal.target}
            initialAmountUsd={giftMoneyModal.amountUsd}
            initialNote={giftMoneyModal.note}
            currentUser={profile}
            wallet={wallet}
            directoryProfiles={safeDirectoryProfiles}
            blockedUidSet={blockedUidSet}
            preferredCurrency={preferredCurrency}
            onChangeCurrency={handleChangeCurrency}
            isOnline={isOnline}
            isPrimaryAdmin={isPrimaryAdmin}
            walletSettings={walletSettings}
            walletPermission={ownWalletPermission}
            hideBalance={hideWalletBalance}
            onToggleHideBalance={toggleHideWalletBalance}
            onClose={() => setGiftMoneyModal((prev) => ({ ...prev, open: false }))}
            onRequireAuth={() => setAuthModalMode('signin')}
            onSuccess={(summary) =>
              setLiveToast({
                id: `local_${Date.now()}`,
                title: 'Transfer Dispatched',
                body: summary,
                section: 'wallet',
              })
            }
          />
        </Suspense>
      )}

      {authModalMode !== null && (
        <Suspense fallback={null}>
          <AuthOnboardingModal
            mode={authModalMode}
            firebaseUser={firebaseUser}
            userPrivate={userPrivate}
            authError={authError}
            signingIn={signingIn}
            language={language}
            darkMode={darkMode}
            preferredCurrency={preferredCurrency}
            communityStats={{
              members: directoryProfiles.length,
              activeNow: onlineExplorersCount,
              stories: mergedPosts.length,
            }}
            onChangeLanguage={setLanguage}
            onToggleDarkMode={() => setDarkMode((prev) => !prev)}
            onChangeCurrency={handleChangeCurrency}
            onGoogleSignIn={handleGoogleSignIn}
            onSignOut={handleSignOut}
            onCompleteOnboarding={() => setAuthModalMode(null)}
            onMfaSuccess={() => {
              setMfaVerifiedSession(true);
              setAuthModalMode(null);
            }}
            onClose={() => {
              setAuthError(null);
              setAuthModalMode(null);
            }}
          />
        </Suspense>
      )}

      {/* Global Three-Line (☰) All-Features & Easy Comfort Drawer */}
      <AppNavigationDrawer
        open={navDrawerOpen}
        onClose={() => setNavDrawerOpen(false)}
        activeSection={activeSection}
        onNavigate={(sec) => setActiveSection(sec)}
        navEntries={drawerNavEntries}
        profile={profile}
        unreadCount={unreadCount}
        pendingFriendCount={pendingFriendRequestCount}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((prev) => !prev)}
        easyLargeMode={easyLargeMode}
        onToggleEasyLargeMode={() => setEasyLargeMode((prev) => !prev)}
        showWelcomeGuide={showWelcomeGuide}
        onToggleWelcomeGuide={handleToggleWelcomeGuide}
        language={language}
        onChangeLanguage={setLanguage}
        preferredCurrency={preferredCurrency}
        onChangeCurrency={handleChangeCurrency}
        onOpenSearch={() => setQuickJumpOpen(true)}
        onQuickCreate={handleQuickCreate}
        onVisitOwnProfile={() => profile && handleVisitProfile(profile)}
        onOpenAuth={() => setAuthModalMode('signin')}
        onSignOut={handleSignOut}
        onlineExplorersCount={onlineExplorersCount}
        onOpenExplorers={() => setMobileExplorersOpen(true)}
      />

      {/* Global Quick Jump & Universal Search Modal (Ctrl+K / /) */}
      <UniversalQuickJumpModal
        open={quickJumpOpen}
        onClose={() => setQuickJumpOpen(false)}
        navEntries={drawerNavEntries}
        profile={profile}
        directoryProfiles={directoryProfiles}
        shops={mergedShops}
        groups={mergedGroups}
        pages={pages}
        listings={mergedListings}
        hideWalletBalance={hideWalletBalance}
        darkMode={darkMode}
        easyLargeMode={easyLargeMode}
        onNavigate={(sec) => setActiveSection(sec)}
        onQuickCreate={handleQuickCreate}
        onToggleHideWalletBalance={toggleHideWalletBalance}
        onToggleDarkMode={() => setDarkMode((prev) => !prev)}
        onToggleEasyLargeMode={() => setEasyLargeMode((prev) => !prev)}
        onVisitProfile={handleVisitProfile}
        onOpenShop={(shopId) => openShopInMarket(shopId)}
        onOpenHub={(kind, id) => {
          setInitialCommunityHub({ kind, id });
          setActiveSection('communities');
        }}
        onOpenExplorers={() => setMobileExplorersOpen(true)}
      />

      {/* Global Privacy Veil (Instant Screen Blur Shield) */}
      {safetySettings.panicScreenBlur && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Privacy Veil active"
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xl flex items-center justify-center p-6"
        >
          <div className="max-w-sm w-full rounded-2xl border border-slate-700 bg-slate-900 p-6 text-center space-y-4 shadow-2xl">
            <div className="w-12 h-12 rounded-xl bg-teal-500/15 border border-teal-500/30 flex items-center justify-center mx-auto">
              <EyeOff className="w-6 h-6 text-teal-400" />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-bold text-white">Privacy Veil Active</h2>
              <p className="text-xs text-slate-300 leading-relaxed">
                Your screen, wallet figures, chats, and notifications are shielded from nearby onlookers.
              </p>
            </div>
            <button
              type="button"
              onClick={() => updateSafetySettings({ panicScreenBlur: false })}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-teal-600 text-white text-xs font-semibold hover:bg-teal-500 min-h-[44px]"
            >
              <Eye className="w-4 h-4" />
              <span>Unlock Privacy Veil</span>
            </button>
          </div>
        </div>
      )}
    </div>
    </MotionConfig>
  );
}
