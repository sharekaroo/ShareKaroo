import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Award,
  BadgeCheck,
  CheckCircle2,
  Crown,
  Download,
  ExternalLink,
  Eye,
  Film,
  HandHeart,
  Layers,
  Megaphone,
  MoreVertical,
  PauseCircle,
  PlayCircle,
  Search,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Store,
  Trash2,
  UserCheck,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatCompactTime, formatPresence } from '../lib/presence';
import { isSafeHttpUrl } from '../lib/imageUtils';
import { formatMoney, HERO_ASSET_PATHS, MARKET_ASSET_PATHS, PROFILE_TYPE_BLUEPRINTS } from '../data/globalLocations';
import { DEFAULT_ADMIN_GOVERNANCE } from '../data/userGovernance';
import {
  ADMIN_PRIMARY_EMAIL,
  ADMIN_TREASURY_TARGET_USD,
  AdminGovernanceConfig,
  AdPlacement,
  AdSettings,
  AdStatus,
  AdvertisementItem,
  DEFAULT_DONATION_SETTINGS,
  DEFAULT_WALLET_SETTINGS,
  DonationCampaign,
  DonationRecord,
  DonationSettings,
  IdentityProfile,
  MarketListing,
  PostItem,
  PublicProfile,
  ShopStore,
  StatusStoryItem,
  UserClassificationAssignment,
  VALIDATION_LIMITS,
  WalletAccount,
  WalletGlobalSettings,
  WalletTransaction,
  WalletUserPermission,
} from '../types/sharekaroo';
import { AdminDonationsPanel } from './AdminDonationsPanel';
import { AdminUserGovernancePanel } from './AdminUserGovernancePanel';
import { AdminWalletPanel } from './AdminWalletPanel';

export type AdminTab =
  | 'overview'
  | 'wallets'
  | 'donations'
  | 'user_lists'
  | 'campaigns'
  | 'placements'
  | 'content'
  | 'marketplace'
  | 'members';

interface AdminDashboardViewProps {
  profile: PublicProfile | null;
  userEmail: string | null;
  isPrimaryAdmin: boolean;
  isAdAdmin: boolean;
  adSettings: AdSettings;
  allAds: AdvertisementItem[];
  posts: PostItem[];
  statusStories: StatusStoryItem[];
  listings: MarketListing[];
  shops: ShopStore[];
  directoryProfiles: PublicProfile[];
  identityProfiles?: IdentityProfile[];
  donationSettings?: DonationSettings;
  donationCampaigns?: DonationCampaign[];
  donations?: DonationRecord[];
  governance?: AdminGovernanceConfig;
  userClassifications?: Record<string, UserClassificationAssignment>;
  adminWallet?: WalletAccount | null;
  walletSettings?: WalletGlobalSettings;
  allWallets?: Record<string, WalletAccount>;
  allWalletTransactions?: WalletTransaction[];
  walletPermissions?: Record<string, WalletUserPermission>;
  ownWalletPermission?: WalletUserPermission | null;
  hideWalletBalance?: boolean;
  onToggleHideWalletBalance?: () => void;
  initialTab?: AdminTab | null;
  onClearInitialTab?: () => void;
  onOpenDonationsPage?: () => void;
  preferredCurrency: string;
  isOnline: boolean;
  nowMs: number;
  onVisitProfile: (target: PublicProfile) => void;
  onOpenAdsStudio: () => void;
}

const PLACEMENT_ZONES: { id: AdPlacement; label: string; description: string }[] = [
  { id: 'status', label: 'Status Reels', description: 'Top 24h status & story carousel in Global Feed' },
  { id: 'feed', label: 'Global Feed', description: 'In-feed sponsored cards & promotional video ads' },
  { id: 'profile', label: 'User Profile', description: 'Promoted partner/user cards on member profiles' },
  { id: 'marketplace', label: 'Marketplace', description: 'Featured product & offer banners above listings' },
  { id: 'communities', label: 'Pages & Groups', description: 'Sponsored community & service announcements' },
  { id: 'explore', label: 'Explore Nearby GPS', description: 'Regional business offers near map discoveries' },
  { id: 'sidebar', label: 'Desktop Sidebar', description: 'Right-hand global spotlight unit' },
];

const escapeCsvCell = (value: unknown): string => {
  const raw = String(value ?? '');
  return `"${raw.replace(/"/g, '""')}"`;
};

const downloadCsvFile = (filename: string, headers: string[], rows: unknown[][]) => {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
};

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  profile,
  userEmail,
  isPrimaryAdmin,
  isAdAdmin,
  adSettings,
  allAds,
  posts,
  statusStories,
  listings,
  shops,
  directoryProfiles,
  identityProfiles = [],
  donationSettings = DEFAULT_DONATION_SETTINGS,
  donationCampaigns = [],
  donations = [],
  governance = DEFAULT_ADMIN_GOVERNANCE,
  userClassifications = {},
  adminWallet = null,
  walletSettings = DEFAULT_WALLET_SETTINGS,
  allWallets = {},
  allWalletTransactions = [],
  walletPermissions = {},
  ownWalletPermission = null,
  hideWalletBalance = false,
  onToggleHideWalletBalance,
  initialTab = null,
  onClearInitialTab,
  onOpenDonationsPage,
  preferredCurrency,
  isOnline,
  nowMs,
  onVisitProfile,
  onOpenAdsStudio,
}) => {
  const hasWalletTeamAccess = Boolean(isPrimaryAdmin || ownWalletPermission?.teamApproved);
  const canAccessAdminPanel = isAdAdmin || hasWalletTeamAccess;
  const [activeTab, setActiveTab] = useState<AdminTab>(
    initialTab || (isAdAdmin ? 'overview' : hasWalletTeamAccess ? 'wallets' : 'overview')
  );
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [showRoleGuide, setShowRoleGuide] = useState(false);
  const [expandedMemberUid, setExpandedMemberUid] = useState<string | null>(null);
  const [memberMenuUid, setMemberMenuUid] = useState<string | null>(null);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
      onClearInitialTab?.();
    } else if (!isAdAdmin && hasWalletTeamAccess) {
      setActiveTab('wallets');
    }
  }, [initialTab, onClearInitialTab, isAdAdmin, hasWalletTeamAccess]);

  // Campaign Queue Controls
  const [campaignStatusFilter, setCampaignStatusFilter] = useState<'all' | AdStatus>('all');
  const [campaignSearch, setCampaignSearch] = useState('');
  const [adminNotesMap, setAdminNotesMap] = useState<Record<string, string>>({});
  const [placementOverrides, setPlacementOverrides] = useState<Record<string, AdPlacement[]>>({});
  const [confirmDeleteAdId, setConfirmDeleteAdId] = useState<string | null>(null);
  const [moderatingAdId, setModeratingAdId] = useState<string | null>(null);

  // Moderator Team Controls
  const [moderatorSearch, setModeratorSearch] = useState('');
  const [manualModeratorUid, setManualModeratorUid] = useState('');

  // Content & Status Moderation Controls
  const [contentSearch, setContentSearch] = useState('');
  const [confirmDeletePostId, setConfirmDeletePostId] = useState<string | null>(null);
  const [confirmDeleteStoryId, setConfirmDeleteStoryId] = useState<string | null>(null);

  // Marketplace & Shop Controls
  const [marketSearch, setMarketSearch] = useState('');
  const [confirmDeleteListingId, setConfirmDeleteListingId] = useState<string | null>(null);
  const [confirmDeleteShopId, setConfirmDeleteShopId] = useState<string | null>(null);

  // Members, Verification & Notice Controls
  const [memberSearch, setMemberSearch] = useState('');
  const [memberFilter, setMemberFilter] = useState<'all' | 'online' | 'verified' | 'unverified'>('all');
  const [togglingVerifyUid, setTogglingVerifyUid] = useState<string | null>(null);
  const [noticeRecipientUid, setNoticeRecipientUid] = useState<string>('all_online');
  const [noticeType, setNoticeType] = useState<'system' | 'security'>('system');
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeBody, setNoticeBody] = useState('');
  const [sendingNotice, setSendingNotice] = useState(false);

  const metrics = useMemo(() => {
    const onlineMembers = directoryProfiles.filter(
      (u) => formatPresence(u.lastSeenAt, u.showOnlineStatus !== false, nowMs).isOnline
    ).length;
    const verifiedMembers = directoryProfiles.filter((u) => u.verifiedIdentity).length;
    const pendingAds = allAds.filter((a) => a.status === 'pending_review').length;
    const approvedAds = allAds.filter((a) => a.status === 'approved').length;
    const totalImpressions = allAds.reduce((sum, a) => sum + (a.impressionsCount || 0), 0);
    const totalClicks = allAds.reduce((sum, a) => sum + (a.clicksCount || 0), 0);
    const totalAdBudgetUsd = allAds.reduce((sum, a) => sum + (a.budgetUsd || 0), 0);
    const ctr = totalImpressions > 0 ? ((totalClicks / totalImpressions) * 100).toFixed(1) : '0.0';
    const activeStories = statusStories.filter((s) => s.expiresAtMs > nowMs).length;
    const activeListings = listings.filter((l) => l.status === 'active').length;
    const activeShops = shops.filter((s) => s.status === 'active').length;
    const enabledZoneCount = PLACEMENT_ZONES.filter((z) => adSettings.enabledPlacements[z.id]).length;
    const pendingDonations = donationCampaigns.filter((c) => c.status === 'pending_review').length;
    const liveDonations = donationCampaigns.filter((c) => c.status === 'approved').length;
    const totalDonationsRaisedUsd = donationCampaigns.reduce((sum, c) => sum + (c.raisedUsd || 0), 0);
    const classifiedMembersCount = Object.keys(userClassifications).length;
    const pendingWalletApprovals = allWalletTransactions.filter((t) => t.status === 'pending_admin').length;
    return {
      onlineMembers,
      verifiedMembers,
      pendingAds,
      approvedAds,
      totalImpressions,
      totalClicks,
      totalAdBudgetUsd,
      ctr,
      activeStories,
      activeListings,
      activeShops,
      enabledZoneCount,
      pendingDonations,
      liveDonations,
      totalDonationsRaisedUsd,
      classifiedMembersCount,
      pendingWalletApprovals,
    };
  }, [directoryProfiles, allAds, statusStories, listings, shops, adSettings, donationCampaigns, userClassifications, allWalletTransactions, nowMs]);

  const filteredCampaigns = useMemo(() => {
    const q = campaignSearch.trim().toLowerCase();
    return allAds.filter((ad) => {
      if (campaignStatusFilter !== 'all' && ad.status !== campaignStatusFilter) return false;
      if (q) {
        const hay = `${ad.title} ${ad.ownerName} ${ad.ownerUsername} ${ad.category} ${ad.country} ${ad.offerCode || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allAds, campaignStatusFilter, campaignSearch]);

  const filteredPosts = useMemo(() => {
    const q = contentSearch.trim().toLowerCase();
    return posts.filter((p) => {
      if (!q) return true;
      return `${p.content} ${p.authorName} ${p.authorUsername} ${p.locationName} ${p.country} ${p.groupName || ''} ${p.pageName || ''} ${(p.tags || []).join(' ')}`
        .toLowerCase()
        .includes(q);
    });
  }, [posts, contentSearch]);

  const filteredStories = useMemo(() => {
    const q = contentSearch.trim().toLowerCase();
    return statusStories.filter((s) => {
      if (s.expiresAtMs <= nowMs) return false;
      if (!q) return true;
      return `${s.caption || ''} ${s.authorName} ${s.authorUsername}`.toLowerCase().includes(q);
    });
  }, [statusStories, contentSearch, nowMs]);

  const filteredListings = useMemo(() => {
    const q = marketSearch.trim().toLowerCase();
    return listings.filter((l) => {
      if (!q) return true;
      return `${l.title} ${l.sellerName} ${l.sellerUsername} ${l.category} ${l.country}`
        .toLowerCase()
        .includes(q);
    });
  }, [listings, marketSearch]);

  const filteredShops = useMemo(() => {
    const q = marketSearch.trim().toLowerCase();
    return shops.filter((s) => {
      if (!q) return true;
      return `${s.name} ${s.slug} ${s.ownerName} ${s.ownerUsername} ${s.category} ${s.country}`
        .toLowerCase()
        .includes(q);
    });
  }, [shops, marketSearch]);

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return [...directoryProfiles]
      .sort((a, b) => Number(b.verifiedIdentity) - Number(a.verifiedIdentity))
      .filter((u) => {
        const isOn = formatPresence(u.lastSeenAt, u.showOnlineStatus !== false, nowMs).isOnline;
        if (memberFilter === 'online' && !isOn) return false;
        if (memberFilter === 'verified' && !u.verifiedIdentity) return false;
        if (memberFilter === 'unverified' && u.verifiedIdentity) return false;
        if (q) {
          const hay = `${u.displayName} ${u.username} ${u.cityOrVillage} ${u.country} ${u.uid}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
  }, [directoryProfiles, memberSearch, memberFilter, nowMs]);

  const topCampaigns = useMemo(() => {
    return [...allAds]
      .sort((a, b) => (b.impressionsCount + b.clicksCount * 5) - (a.impressionsCount + a.clicksCount * 5))
      .slice(0, 6);
  }, [allAds]);

  const saveGlobalSettings = async (next: AdSettings, successText?: string) => {
    if (!profile || !isAdAdmin || !isOnline) return;
    setSavingSettings(true);
    setFeedbackMsg(null);
    try {
      const payload: Record<string, unknown> = {
        enabledPlacements: next.enabledPlacements,
        requireAdminApproval: next.requireAdminApproval,
        allowVideoAds: next.allowVideoAds,
        allowUserPromotions: next.allowUserPromotions,
        allowPublisherCampaigns: next.allowPublisherCampaigns,
        feedInsertInterval: Math.max(1, Math.min(10, Number(next.feedInsertInterval) || 3)),
        maxAdsPerFeedPage: Math.max(1, Math.min(20, Number(next.maxAdsPerFeedPage) || 6)),
        updatedBy: profile.uid,
        updatedAt: serverTimestamp(),
      };
      if (isPrimaryAdmin) {
        payload.moderatorUids = (next.moderatorUids || []).slice(0, 10);
      }
      await setDoc(doc(db, 'adSettings', 'global'), payload, { merge: true });
      setFeedbackMsg({
        type: 'success',
        text: successText || 'Global platform settings updated across all users.',
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'adSettings/global');
      setFeedbackMsg({
        type: 'error',
        text: 'Unable to save global platform settings. Confirm Admin permissions.',
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleModerateCampaign = async (ad: AdvertisementItem, nextStatus: AdStatus) => {
    if (!profile || !isAdAdmin || !isOnline) return;
    setModeratingAdId(ad.id);
    setFeedbackMsg(null);
    const chosenPlacements = placementOverrides[ad.id] || ad.placements;
    const noteText = (adminNotesMap[ad.id] ?? ad.adminNote ?? '').trim().slice(0, 300);
    try {
      await updateDoc(doc(db, 'advertisements', ad.id), {
        status: nextStatus,
        adminNote: noteText,
        placements: chosenPlacements.length > 0 ? chosenPlacements : ['feed'],
        updatedAt: serverTimestamp(),
      });
      if (ad.ownerId !== profile.uid && (nextStatus === 'approved' || nextStatus === 'rejected')) {
        addDoc(collection(db, 'notifications'), {
          recipientId: ad.ownerId,
          actorId: profile.uid,
          actorName: profile.displayName.slice(0, 64),
          type: nextStatus === 'approved' ? 'ad_approved' : 'ad_rejected',
          title:
            nextStatus === 'approved'
              ? `Campaign Approved: ${ad.title.slice(0, 80)}`
              : `Campaign Update: ${ad.title.slice(0, 80)}`,
          body: (
            noteText ||
            (nextStatus === 'approved'
              ? 'Your promotion passed review and is live in Admin-approved placements.'
              : 'Your promotion requires edits before going live.')
          ).slice(0, 300),
          targetSection: 'ads',
          targetId: ad.id,
          read: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }
      setFeedbackMsg({
        type: 'success',
        text: `Campaign "${ad.title}" marked as ${nextStatus.replace('_', ' ')}.`,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `advertisements/${ad.id}`);
    } finally {
      setModeratingAdId(null);
    }
  };

  const handleDeleteAd = async (ad: AdvertisementItem) => {
    if (!isAdAdmin || !isOnline) return;
    try {
      await deleteDoc(doc(db, 'advertisements', ad.id));
      setConfirmDeleteAdId(null);
      setFeedbackMsg({ type: 'success', text: `Campaign "${ad.title}" removed permanently.` });
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `advertisements/${ad.id}`);
    }
  };

  const handleDeletePost = async (post: PostItem) => {
    if (!isAdAdmin || !isOnline) return;
    try {
      await deleteDoc(doc(db, 'posts', post.id));
      setConfirmDeletePostId(null);
      setFeedbackMsg({ type: 'success', text: `Post by @${post.authorUsername} removed.` });
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `posts/${post.id}`);
    }
  };

  const handleDeleteStory = async (story: StatusStoryItem) => {
    if (!isAdAdmin || !isOnline) return;
    try {
      await deleteDoc(doc(db, 'statusStories', story.id));
      setConfirmDeleteStoryId(null);
      setFeedbackMsg({ type: 'success', text: `24h status by @${story.authorUsername} removed.` });
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `statusStories/${story.id}`);
    }
  };

  const handleToggleListingStatus = async (listing: MarketListing) => {
    if (!isAdAdmin || !isOnline) return;
    const nextStatus = listing.status === 'active' ? 'paused' : 'active';
    try {
      await updateDoc(doc(db, 'marketListings', listing.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      setFeedbackMsg({
        type: 'success',
        text: `Listing "${listing.title}" is now ${nextStatus}.`,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `marketListings/${listing.id}`);
    }
  };

  const handleDeleteListing = async (listing: MarketListing) => {
    if (!isAdAdmin || !isOnline) return;
    try {
      await deleteDoc(doc(db, 'marketListings', listing.id));
      setConfirmDeleteListingId(null);
      setFeedbackMsg({ type: 'success', text: `Listing "${listing.title}" deleted by Admin.` });
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `marketListings/${listing.id}`);
    }
  };

  const handleToggleShopStatus = async (shop: ShopStore) => {
    if (!isAdAdmin || !isOnline) return;
    const nextStatus = shop.status === 'active' ? 'paused' : 'active';
    try {
      await updateDoc(doc(db, 'shops', shop.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      setFeedbackMsg({
        type: 'success',
        text: `Shop "${shop.name}" is now ${nextStatus}.`,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `shops/${shop.id}`);
    }
  };

  const handleDeleteShop = async (shop: ShopStore) => {
    if (!isAdAdmin || !isOnline) return;
    try {
      await deleteDoc(doc(db, 'shops', shop.id));
      setConfirmDeleteShopId(null);
      setFeedbackMsg({ type: 'success', text: `Shop "${shop.name}" deleted by Admin.` });
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `shops/${shop.id}`);
    }
  };

  const handleToggleVerifyMember = async (member: PublicProfile) => {
    if (!isPrimaryAdmin || !isOnline) return;
    setTogglingVerifyUid(member.uid);
    setFeedbackMsg(null);
    const nextVerified = !member.verifiedIdentity;
    try {
      await updateDoc(doc(db, 'publicProfiles', member.uid), {
        verifiedIdentity: nextVerified,
        updatedAt: serverTimestamp(),
      });
      if (profile && member.uid !== profile.uid) {
        addDoc(collection(db, 'notifications'), {
          recipientId: member.uid,
          actorId: profile.uid,
          actorName: profile.displayName.slice(0, 64),
          type: 'security',
          title: nextVerified ? 'Identity Verified Badge Granted' : 'Verification Badge Updated',
          body: nextVerified
            ? 'ShareKaroo Admin verified your account identity across all community spaces.'
            : 'Your verification badge was reset by an Administrator.',
          targetSection: 'security',
          targetId: member.uid,
          read: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }
      setFeedbackMsg({
        type: 'success',
        text: nextVerified
          ? `Verified identity badge granted to @${member.username}.`
          : `Verified badge revoked for @${member.username}.`,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `publicProfiles/${member.uid}`);
    } finally {
      setTogglingVerifyUid(null);
    }
  };

  const handleDispatchNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !isAdAdmin || !isOnline) return;
    const cleanTitle = noticeTitle.trim().slice(0, 120);
    const cleanBody = noticeBody.trim().slice(0, 300);
    if (cleanTitle.length < 2 || cleanBody.length < 4) {
      setFeedbackMsg({
        type: 'error',
        text: 'Notice title and message body are required.',
      });
      return;
    }

    const targets =
      noticeRecipientUid === 'all_online'
        ? directoryProfiles.filter(
            (u) =>
              u.uid !== profile.uid &&
              formatPresence(u.lastSeenAt, u.showOnlineStatus !== false, nowMs).isOnline
          )
        : noticeRecipientUid === 'all_directory'
        ? directoryProfiles.filter((u) => u.uid !== profile.uid).slice(0, 30)
        : directoryProfiles.filter((u) => u.uid === noticeRecipientUid);

    if (targets.length === 0) {
      setFeedbackMsg({
        type: 'error',
        text: 'No matching recipients available for this broadcast.',
      });
      return;
    }

    setSendingNotice(true);
    setFeedbackMsg(null);
    try {
      await Promise.all(
        targets.map((recipient) =>
          addDoc(collection(db, 'notifications'), {
            recipientId: recipient.uid,
            actorId: profile.uid,
            actorName: profile.displayName.slice(0, 64),
            type: noticeType,
            title: cleanTitle,
            body: cleanBody,
            targetSection: noticeType === 'security' ? 'security' : 'feed',
            read: false,
            createdAt: serverTimestamp(),
          })
        )
      );
      setNoticeTitle('');
      setNoticeBody('');
      setFeedbackMsg({
        type: 'success',
        text: `Official ${noticeType} notice delivered to ${targets.length} member${targets.length === 1 ? '' : 's'}.`,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'notifications');
    } finally {
      setSendingNotice(false);
    }
  };

  const handleExportCampaignsCsv = () => {
    downloadCsvFile(
      `sharekaroo-campaigns-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'ID',
        'Title',
        'Owner',
        'Username',
        'Role',
        'PromoType',
        'MediaType',
        'Status',
        'Placements',
        'Impressions',
        'Clicks',
        'BudgetUSD',
        'Country',
      ],
      allAds.map((ad) => [
        ad.id,
        ad.title,
        ad.ownerName,
        ad.ownerUsername,
        ad.advertiserRole,
        ad.promoType,
        ad.mediaType,
        ad.status,
        ad.placements.join('|'),
        ad.impressionsCount,
        ad.clicksCount,
        ad.budgetUsd,
        ad.country,
      ])
    );
    setFeedbackMsg({ type: 'success', text: `Exported ${allAds.length} campaigns to CSV.` });
  };

  const handleExportMembersCsv = () => {
    downloadCsvFile(
      `sharekaroo-explorers-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'UID',
        'Username',
        'DisplayName',
        'Verified',
        'Country',
        'CityOrVillage',
        'SettlementType',
        'Followers',
        'Posts',
      ],
      directoryProfiles.map((u) => [
        u.uid,
        u.username,
        u.displayName,
        u.verifiedIdentity ? 'Yes' : 'No',
        u.country,
        u.cityOrVillage,
        u.settlementType,
        u.followersCount,
        u.postsCount,
      ])
    );
    setFeedbackMsg({ type: 'success', text: `Exported ${directoryProfiles.length} explorers to CSV.` });
  };

  if (!canAccessAdminPanel) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
        <ShieldAlert className="w-9 h-9 text-amber-500 mx-auto" />
        <h1 className="text-base font-bold text-slate-900 dark:text-white">
          Administrator Access Required
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          Sign in with an authorized administrator or delegated moderator account ({ADMIN_PRIMARY_EMAIL}) to access platform governance.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5 relative">
      {/* Admin Command Center Header */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Shield className="w-5 h-5 text-teal-600 dark:text-teal-400" />
              <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                ShareKaroo Admin Command Center
              </h1>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isPrimaryAdmin
                ? 'Primary Platform Administrator ($100T Treasury & Team Rights)'
                : isAdAdmin
                ? 'Delegated Team Moderator (Ads, Donations, Content & Lists)'
                : 'Approved Wallet Governance Team (Transfer & Permission Review)'}
              {userEmail ? ` · ${userEmail}` : ''} · {identityProfiles.length} public role sub-profiles indexed
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowRoleGuide((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold min-h-[40px] ${
                showRoleGuide
                  ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
              <span>Role Guide</span>
            </button>
            <button
              type="button"
              onClick={handleExportCampaignsCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px]"
            >
              <Download className="w-3.5 h-3.5 text-teal-600" />
              <span>Campaigns CSV</span>
            </button>
            <button
              type="button"
              onClick={handleExportMembersCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px]"
            >
              <Download className="w-3.5 h-3.5 text-teal-600" />
              <span>Members CSV</span>
            </button>
          </div>
        </div>

        {showRoleGuide && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            <div className="rounded-xl border border-teal-200 dark:border-teal-900/60 bg-teal-50/70 dark:bg-teal-950/30 p-3 space-y-1">
              <p className="font-bold text-teal-900 dark:text-teal-200 flex items-center gap-1.5">
                <Crown className="w-3.5 h-3.5 text-amber-600" />
                {isPrimaryAdmin
                  ? 'Primary Admin (Full Control)'
                  : isAdAdmin
                  ? 'Team Moderator (Delegated)'
                  : 'Wallet Team Reviewer (Delegated)'}
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                Verify IDs &amp; $100T Treasury: {isPrimaryAdmin ? 'Allowed' : 'Primary Admin Only'} · Ads &amp; Donations:{' '}
                {isAdAdmin ? 'Allowed' : 'Restricted'} · Wallet Approvals: {hasWalletTeamAccess ? 'Allowed' : 'Restricted'}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 space-y-1">
              <p className="font-bold text-slate-900 dark:text-white">Profile Structure Guide</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Each member has 1 Main Account (verified badge, wallet, followers) and up to 7 Role Sub-Profiles (Business, Professional, Job, Creator, etc.).
              </p>
            </div>
          </div>
        )}

        {/* High-Contrast KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Explorers (Online / Total)</p>
            <p className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {metrics.onlineMembers} / {directoryProfiles.length}
            </p>
            <p className="text-[11px] text-teal-600 dark:text-teal-400 font-mono tabular-nums">
              {metrics.verifiedMembers} verified IDs
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Ad Queue (Pending / Live)</p>
            <p className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {metrics.pendingAds} / {metrics.approvedAds}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {metrics.enabledZoneCount}/7 ad zones active
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Ad Delivery &amp; CTR</p>
            <p className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {metrics.totalImpressions.toLocaleString()} / {metrics.totalClicks.toLocaleString()}
            </p>
            <p className="text-[11px] text-teal-600 dark:text-teal-400 font-mono tabular-nums">
              {metrics.ctr}% CTR · {formatMoney(metrics.totalAdBudgetUsd, preferredCurrency)} budget
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Donations &amp; Lists</p>
            <p className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {formatMoney(metrics.totalDonationsRaisedUsd, preferredCurrency)}
            </p>
            <p className="text-[11px] text-teal-600 dark:text-teal-400 font-mono tabular-nums">
              {metrics.pendingDonations} pending · {metrics.liveDonations} live ·{' '}
              {donationSettings.donationsPageEnabled ? 'ON' : 'OFF'}
            </p>
          </div>
        </div>
      </section>

      {feedbackMsg && (
        <div
          className={`rounded-lg border px-4 py-2.5 text-xs font-medium ${
            feedbackMsg.type === 'error'
              ? 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300'
              : 'border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/30 text-teal-700 dark:text-teal-300'
          }`}
        >
          {feedbackMsg.text}
        </div>
      )}

      {/* Segmented Navigation Bar */}
      <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
        {(
          [
            ...(isAdAdmin ? [{ id: 'overview' as const, label: 'Overview', icon: Activity }] : []),
            ...(hasWalletTeamAccess
              ? [
                  {
                    id: 'wallets' as const,
                    label: `Wallets & Treasury${
                      metrics.pendingWalletApprovals > 0 ? ` (${metrics.pendingWalletApprovals})` : ''
                    }`,
                    icon: Wallet,
                  },
                ]
              : []),
            ...(isAdAdmin
              ? [
                  {
                    id: 'donations' as const,
                    label: `Donations${metrics.pendingDonations > 0 ? ` (${metrics.pendingDonations})` : ` (${donationCampaigns.length})`}`,
                    icon: HandHeart,
                  },
                  {
                    id: 'user_lists' as const,
                    label: `User Lists & Access (${governance.classOrder.length})`,
                    icon: Award,
                  },
                  {
                    id: 'campaigns' as const,
                    label: `Ads Queue${metrics.pendingAds > 0 ? ` (${metrics.pendingAds})` : ` (${allAds.length})`}`,
                    icon: Megaphone,
                  },
                  { id: 'placements' as const, label: 'Ad Zones & Team', icon: SlidersHorizontal },
                  { id: 'content' as const, label: `Posts & Stories (${posts.length})`, icon: Layers },
                  { id: 'marketplace' as const, label: `Market & Shops (${listings.length})`, icon: ShoppingBag },
                  { id: 'members' as const, label: `Members & Notices (${directoryProfiles.length})`, icon: Users },
                ]
              : []),
          ]
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold whitespace-nowrap min-h-[38px] transition-colors ${
                active
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: PLATFORM OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Placement Coverage Progress */}
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Ad Placement Zone Distribution
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('placements')}
                  className="text-xs font-semibold text-teal-600 dark:text-teal-400 hover:underline"
                >
                  Configure Zones
                </button>
              </div>
              <div className="space-y-2.5">
                {PLACEMENT_ZONES.map((zone) => {
                  const zoneCount = allAds.filter(
                    (ad) => ad.status === 'approved' && ad.placements.includes(zone.id)
                  ).length;
                  const enabled = adSettings.enabledPlacements[zone.id];
                  const pct =
                    metrics.approvedAds > 0
                      ? Math.min(100, Math.round((zoneCount / metrics.approvedAds) * 100))
                      : 0;
                  return (
                    <div key={zone.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {zone.label}
                        </span>
                        <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                          {enabled ? `${zoneCount} live (${pct}%)` : 'Disabled'}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            enabled ? 'bg-teal-600' : 'bg-slate-300 dark:bg-slate-700'
                          }`}
                          style={{ width: `${enabled ? Math.max(pct, zoneCount > 0 ? 8 : 0) : 0}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Governance Posture & Quick Actions */}
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Platform Policy &amp; Operational Shortcuts
              </h2>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                <div className="py-2 flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-300">Pre-Publish Ad Review</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-white">
                    {adSettings.requireAdminApproval ? 'Required' : 'Auto-Approve'}
                  </span>
                </div>
                <div className="py-2 flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-300">Promotional Video Ads</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-white">
                    {adSettings.allowVideoAds ? 'Allowed' : 'Blocked'}
                  </span>
                </div>
                <div className="py-2 flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-300">User &amp; Publisher Self-Serve</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-white">
                    {adSettings.allowUserPromotions ? 'Users' : 'No Users'} /{' '}
                    {adSettings.allowPublisherCampaigns ? 'Publishers' : 'No Publishers'}
                  </span>
                </div>
                <div className="py-2 flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-300">Feed Density Cadence</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-white">
                    1 per {adSettings.feedInsertInterval} posts (max {adSettings.maxAdsPerFeedPage})
                  </span>
                </div>
                <div className="py-2 flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-300">Donations Page Status</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-white">
                    {donationSettings.donationsPageEnabled ? 'Active (ON)' : 'Closed (OFF)'} ·{' '}
                    {metrics.pendingDonations} queued
                  </span>
                </div>
                <div className="py-2 flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-300">User Classifications &amp; Traits</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-white">
                    {governance.classOrder.length} lists · {governance.availableKeywords.length} keywords
                  </span>
                </div>
                <div className="py-2 flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-300">Wallet Policy &amp; Treasury</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-white">
                    {walletSettings.requireAdminApprovalForTransfers ? 'Check & Balance' : 'Instant'} ·{' '}
                    {metrics.pendingWalletApprovals} queued ·{' '}
                    {walletSettings.transferFeeEnabled
                      ? `${walletSettings.transferFeePercent}% + $${walletSettings.flatFeeUsd}`
                      : 'Free transfers'}
                  </span>
                </div>
              </div>

              <div className="pt-2 grid grid-cols-2 gap-2">
                {hasWalletTeamAccess && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('wallets')}
                    className="px-3 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 min-h-[40px] col-span-2"
                  >
                    Wallets &amp; $100T Treasury ({metrics.pendingWalletApprovals} approvals queued) · Admin Reserve:{' '}
                    {hideWalletBalance
                      ? '••••••••'
                      : formatMoney(adminWallet?.balanceUsd ?? ADMIN_TREASURY_TARGET_USD, preferredCurrency)}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveTab('donations')}
                  className="px-3 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 min-h-[40px]"
                >
                  Donations Queue ({metrics.pendingDonations})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('user_lists')}
                  className="px-3 py-2 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold hover:opacity-90 min-h-[40px]"
                >
                  User Lists ({governance.classOrder.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('campaigns')}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px]"
                >
                  Review Ads ({metrics.pendingAds} pending)
                </button>
                <button
                  type="button"
                  onClick={onOpenAdsStudio}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px]"
                >
                  Open Ads Studio
                </button>
              </div>
            </section>
          </div>

          {/* Top Performing Campaigns Table */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Top Performing Campaigns
              </h2>
              <span className="text-[11px] font-mono text-slate-500">
                Sorted by engagement
              </span>
            </div>
            {topCampaigns.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No campaigns recorded yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-3 font-semibold">Campaign</th>
                      <th className="py-2 px-3 font-semibold">Advertiser</th>
                      <th className="py-2 px-3 font-semibold">Status</th>
                      <th className="py-2 px-3 font-semibold text-right">Views</th>
                      <th className="py-2 px-3 font-semibold text-right">Clicks</th>
                      <th className="py-2 pl-3 font-semibold text-right">CTR</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {topCampaigns.map((ad) => {
                      const rowCtr =
                        ad.impressionsCount > 0
                          ? ((ad.clicksCount / ad.impressionsCount) * 100).toFixed(1)
                          : '0.0';
                      return (
                        <tr key={ad.id}>
                          <td className="py-2.5 pr-3 font-semibold text-slate-900 dark:text-slate-100 max-w-[200px] truncate">
                            {ad.title}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                            @{ad.ownerUsername}
                          </td>
                          <td className="py-2.5 px-3 capitalize font-medium text-slate-700 dark:text-slate-300">
                            {ad.status.replace('_', ' ')}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            {ad.impressionsCount.toLocaleString()}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            {ad.clicksCount.toLocaleString()}
                          </td>
                          <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-teal-600 dark:text-teal-400">
                            {rowCtr}%
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB: WALLETS, $100T TREASURY, APPROVALS & TEAM RIGHTS */}
      {activeTab === 'wallets' && hasWalletTeamAccess && (
        <AdminWalletPanel
          profile={profile}
          isPrimaryAdmin={isPrimaryAdmin}
          adminWallet={adminWallet}
          walletSettings={walletSettings}
          allWallets={allWallets}
          allTransactions={allWalletTransactions}
          walletPermissions={walletPermissions}
          ownWalletPermission={ownWalletPermission}
          directoryProfiles={directoryProfiles}
          preferredCurrency={preferredCurrency}
          hideBalance={hideWalletBalance}
          onToggleHideBalance={onToggleHideWalletBalance || (() => {})}
          isOnline={isOnline}
          onFeedback={setFeedbackMsg}
          onVisitProfile={onVisitProfile}
        />
      )}

      {/* TAB: DONATIONS GOVERNANCE */}
      {activeTab === 'donations' && (
        <AdminDonationsPanel
          profile={profile}
          isPrimaryAdmin={isPrimaryAdmin}
          isAdAdmin={isAdAdmin}
          donationSettings={donationSettings}
          campaigns={donationCampaigns}
          donations={donations}
          preferredCurrency={preferredCurrency}
          isOnline={isOnline}
          onFeedback={setFeedbackMsg}
          onOpenDonationsPage={onOpenDonationsPage}
        />
      )}

      {/* TAB: USER CLASSIFICATION LISTS, PERSONALITY KEYWORDS & FEATURE ACCESS */}
      {activeTab === 'user_lists' && (
        <AdminUserGovernancePanel
          profile={profile}
          isPrimaryAdmin={isPrimaryAdmin}
          isAdAdmin={isAdAdmin}
          governance={governance}
          userClassifications={userClassifications}
          directoryProfiles={directoryProfiles}
          identityProfiles={identityProfiles}
          isOnline={isOnline}
          onFeedback={setFeedbackMsg}
          onVisitProfile={onVisitProfile}
        />
      )}

      {/* TAB 2: CAMPAIGN MODERATION QUEUE */}
      {activeTab === 'campaigns' && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={campaignSearch}
                onChange={(e) => setCampaignSearch(e.target.value)}
                placeholder="Search campaigns by title, advertiser, country, or promo code..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-xs min-h-[40px]"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['all', 'All'],
                  ['pending_review', 'Pending'],
                  ['approved', 'Approved'],
                  ['paused', 'Paused'],
                  ['rejected', 'Rejected'],
                ] as const
              ).map(([statusKey, label]) => (
                <button
                  key={statusKey}
                  type="button"
                  onClick={() => setCampaignStatusFilter(statusKey)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold min-h-[36px] ${
                    campaignStatusFilter === statusKey
                      ? 'bg-slate-900 dark:bg-teal-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-950 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {!isPrimaryAdmin && (
            <p className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2">
              Delegated Moderator view shows approved promotions and campaigns you own. Full network-wide pending submissions are listed for the Primary Admin ({ADMIN_PRIMARY_EMAIL}).
            </p>
          )}

          {filteredCampaigns.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No campaigns match the current filter.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredCampaigns.map((ad) => {
                const selectedSlots = placementOverrides[ad.id] || ad.placements;
                const isBusy = moderatingAdId === ad.id;
                return (
                  <div
                    key={ad.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <img
                          src={ad.mediaUrl || MARKET_ASSET_PATHS.heroArtisan}
                          alt={ad.title}
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            e.currentTarget.onerror = null;
                            e.currentTarget.src = MARKET_ASSET_PATHS.heroArtisan;
                          }}
                          className="w-16 h-14 rounded-lg object-cover border border-slate-200 dark:border-slate-800 shrink-0"
                        />
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                              {ad.title}
                            </h3>
                            <span
                              className={`text-xs font-semibold capitalize ${
                                ad.status === 'approved'
                                  ? 'text-teal-600 dark:text-teal-400'
                                  : ad.status === 'pending_review'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : ad.status === 'paused'
                                  ? 'text-slate-500'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {ad.status.replace('_', ' ')}
                            </span>
                            {ad.mediaType === 'video' && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-400">
                                <Film className="w-3 h-3" /> Video
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            @{ad.ownerUsername} · {ad.advertiserRole} · {ad.promoType.replace('_', ' ')} · {ad.country} ·{' '}
                            {formatMoney(ad.budgetUsd, preferredCurrency)} budget
                          </p>
                          <p className="text-xs text-slate-700 dark:text-slate-300 line-clamp-2 pt-1">
                            {ad.description}
                          </p>
                          {ad.mediaType === 'video' && isSafeHttpUrl(ad.videoUrl) && (
                            <a
                              href={ad.videoUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] text-teal-600 dark:text-teal-400 hover:underline pt-0.5"
                            >
                              <span>Inspect Video Stream</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        <span className="inline-flex items-center gap-1">
                          <Eye className="w-3.5 h-3.5 text-slate-400" />
                          {ad.impressionsCount.toLocaleString()}
                        </span>
                        <span>{ad.clicksCount.toLocaleString()} clicks</span>
                      </div>
                    </div>

                    {/* Customizable Allowed Placements per Campaign */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1">
                        Allowed Slots:
                      </span>
                      {PLACEMENT_ZONES.map((zone) => {
                        const checked = selectedSlots.includes(zone.id);
                        return (
                          <button
                            key={zone.id}
                            type="button"
                            onClick={() => {
                              const nextSlots = checked
                                ? selectedSlots.filter((s) => s !== zone.id)
                                : [...selectedSlots, zone.id];
                              setPlacementOverrides((prev) => ({
                                ...prev,
                                [ad.id]: nextSlots.length > 0 ? nextSlots : [zone.id],
                              }));
                            }}
                            className={`px-2 py-1 rounded text-[11px] font-medium border ${
                              checked
                                ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300'
                                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-500'
                            }`}
                          >
                            {zone.label}
                          </button>
                        );
                      })}
                    </div>

                    {/* Moderation Action Row */}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <input
                        type="text"
                        maxLength={300}
                        value={adminNotesMap[ad.id] ?? ad.adminNote ?? ''}
                        onChange={(e) =>
                          setAdminNotesMap((prev) => ({ ...prev, [ad.id]: e.target.value }))
                        }
                        placeholder="Optional Admin review note / reason sent to advertiser..."
                        className="flex-1 min-w-[200px] rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs min-h-[38px]"
                      />
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleModerateCampaign(ad, 'approved')}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-40"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Approve</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleModerateCampaign(ad, 'paused')}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-40"
                      >
                        <PauseCircle className="w-3.5 h-3.5" />
                        <span>Pause</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleModerateCampaign(ad, 'rejected')}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-40"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>

                      {confirmDeleteAdId === ad.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDeleteAd(ad)}
                            className="px-2.5 py-2 rounded-lg bg-rose-700 text-white text-xs font-semibold"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteAdId(null)}
                            className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteAdId(ad.id)}
                          aria-label={`Delete campaign ${ad.title}`}
                          className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 3: GLOBAL AD ZONES & MODERATOR TEAM */}
      {activeTab === 'placements' && (
        <div className="space-y-4">
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Website &amp; App Advertisement Zones
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Control where sponsored products, services, offers, and promotional videos are allowed.
                </p>
              </div>
              {savingSettings && (
                <span className="text-xs font-semibold text-teal-600 dark:text-teal-400">
                  Syncing...
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {PLACEMENT_ZONES.map((zone) => {
                const enabled = adSettings.enabledPlacements[zone.id];
                return (
                  <div
                    key={zone.id}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {zone.label}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {zone.description}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={savingSettings}
                      onClick={() =>
                        saveGlobalSettings(
                          {
                            ...adSettings,
                            enabledPlacements: {
                              ...adSettings.enabledPlacements,
                              [zone.id]: !enabled,
                            },
                          },
                          `${zone.label} placement ${!enabled ? 'enabled' : 'disabled'}.`
                        )
                      }
                      className={`px-3 py-2 rounded-lg text-xs font-semibold shrink-0 min-h-[38px] ${
                        enabled
                          ? 'bg-teal-600 text-white'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {enabled ? 'Allowed' : 'Disabled'}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              {(
                [
                  ['requireAdminApproval', 'Require Admin Approval Before Publishing'],
                  ['allowVideoAds', 'Allow Promotional Video Ads'],
                  ['allowUserPromotions', 'Allow Community User Promotions'],
                  ['allowPublisherCampaigns', 'Allow Publisher Campaigns'],
                ] as const
              ).map(([key, label]) => {
                const on = adSettings[key];
                return (
                  <div
                    key={key}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-3"
                  >
                    <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                      {label}
                    </span>
                    <button
                      type="button"
                      disabled={savingSettings}
                      onClick={() =>
                        saveGlobalSettings({
                          ...adSettings,
                          [key]: !on,
                        })
                      }
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 ${
                        on
                          ? 'bg-slate-900 dark:bg-teal-600 text-white'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {on ? 'Enabled' : 'Off'}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                  Feed Insert Cadence
                </span>
                <select
                  aria-label="Feed ad insert cadence"
                  value={adSettings.feedInsertInterval}
                  onChange={(e) =>
                    saveGlobalSettings({
                      ...adSettings,
                      feedInsertInterval: Number(e.target.value),
                    })
                  }
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono"
                >
                  {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => (
                    <option key={n} value={n}>Every {n} posts</option>
                  ))}
                </select>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                  Max Ads Per Feed View
                </span>
                <select
                  aria-label="Max ads per feed view"
                  value={adSettings.maxAdsPerFeedPage}
                  onChange={(e) =>
                    saveGlobalSettings({
                      ...adSettings,
                      maxAdsPerFeedPage: Number(e.target.value),
                    })
                  }
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono"
                >
                  {[1, 2, 3, 4, 6, 8, 10, 15, 20].map((n) => (
                    <option key={n} value={n}>Up to {n}</option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          {/* Delegated Moderator Team Management (Primary Admin Only) */}
          {isPrimaryAdmin && (
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Delegated Moderator Team ({(adSettings.moderatorUids || []).length}/10)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Grant or revoke moderation rights to trusted members from the directory or by UID.
                </p>
              </div>

              {/* Active Moderators List */}
              {(adSettings.moderatorUids || []).length > 0 && (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3">
                  {(adSettings.moderatorUids || []).map((uid) => {
                    const matched = directoryProfiles.find((u) => u.uid === uid);
                    return (
                      <div key={uid} className="py-2.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {matched ? `${matched.displayName} (@${matched.username})` : uid}
                          </p>
                          <p className="text-[11px] font-mono text-slate-500 truncate">{uid}</p>
                        </div>
                        <button
                          type="button"
                          disabled={savingSettings}
                          onClick={() =>
                            saveGlobalSettings(
                              {
                                ...adSettings,
                                moderatorUids: (adSettings.moderatorUids || []).filter((id) => id !== uid),
                              },
                              'Moderator removed.'
                            )
                          }
                          className="px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                        >
                          Remove
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Searchable Directory Picker */}
              <div className="space-y-2">
                <input
                  type="search"
                  value={moderatorSearch}
                  onChange={(e) => setModeratorSearch(e.target.value)}
                  placeholder="Search directory members to promote to Moderator..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[38px]"
                />
                {moderatorSearch.trim() && (
                  <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 px-3">
                    {directoryProfiles
                      .filter(
                        (u) =>
                          u.uid !== profile?.uid &&
                          !(adSettings.moderatorUids || []).includes(u.uid) &&
                          `${u.displayName} ${u.username}`.toLowerCase().includes(moderatorSearch.trim().toLowerCase())
                      )
                      .slice(0, 6)
                      .map((u) => (
                        <div key={u.uid} className="py-2 flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                            {u.displayName} (@{u.username})
                          </span>
                          <button
                            type="button"
                            disabled={savingSettings || (adSettings.moderatorUids || []).length >= 10}
                            onClick={() => {
                              const nextList = Array.from(
                                new Set([...(adSettings.moderatorUids || []), u.uid])
                              ).slice(0, 10);
                              setModeratorSearch('');
                              saveGlobalSettings(
                                { ...adSettings, moderatorUids: nextList },
                                `Promoted @${u.username} to Moderator.`
                              );
                            }}
                            className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold shrink-0 disabled:opacity-40"
                          >
                            Promote
                          </button>
                        </div>
                      ))}
                  </div>
                )}
              </div>

              {/* Manual UID Fallback */}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={manualModeratorUid}
                  onChange={(e) => setManualModeratorUid(e.target.value)}
                  placeholder="Or paste Firebase UID directly..."
                  className="flex-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono min-h-[38px]"
                />
                <button
                  type="button"
                  disabled={
                    savingSettings ||
                    !VALIDATION_LIMITS.ID_REGEX.test(manualModeratorUid.trim()) ||
                    (adSettings.moderatorUids || []).length >= 10
                  }
                  onClick={() => {
                    const uid = manualModeratorUid.trim();
                    if (!uid) return;
                    const nextList = Array.from(
                      new Set([...(adSettings.moderatorUids || []), uid])
                    ).slice(0, 10);
                    setManualModeratorUid('');
                    saveGlobalSettings({ ...adSettings, moderatorUids: nextList }, 'Moderator UID added.');
                  }}
                  className="px-3 py-2 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold disabled:opacity-40 min-h-[38px]"
                >
                  Add UID
                </button>
              </div>
            </section>
          )}
        </div>
      )}

      {/* TAB 4: FEED POSTS & 24H STATUS MODERATION */}
      {activeTab === 'content' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={contentSearch}
                onChange={(e) => setContentSearch(e.target.value)}
                placeholder="Filter public posts & 24h status stories by author, city, country, or text..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-xs min-h-[40px]"
              />
            </div>
          </div>

          {/* 24h Status Stories Moderation */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Active 24-Hour Status Stories ({filteredStories.length})
            </h2>
            {filteredStories.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No active 24h stories match this filter.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredStories.slice(0, 20).map((story) => (
                  <div key={story.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        @{story.authorUsername} · {story.mediaType.toUpperCase()}
                        {story.isSponsored ? ' · Sponsored' : ''} · {story.viewsCount} views
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 truncate mt-0.5">
                        {story.caption || 'Visual status story'}
                      </p>
                    </div>
                    {confirmDeleteStoryId === story.id ? (
                      <div className="inline-flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleDeleteStory(story)}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                        >
                          Confirm Remove
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteStoryId(null)}
                          className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteStoryId(story.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Public Feed Posts Moderation */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Global Feed Posts ({filteredPosts.length})
            </h2>
            {filteredPosts.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No feed posts match this filter.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredPosts.slice(0, 30).map((post) => (
                  <div key={post.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {post.authorName} (@{post.authorUsername}) · {post.locationName}, {post.country}
                        {(post.groupName || post.pageName) && (
                          <> · {post.groupName || post.pageName}</>
                        )}{' '}
                        ·{' '}
                        <span className="font-mono text-[11px] text-slate-400">
                          {formatCompactTime(post.createdAt)}
                        </span>
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                        {post.content}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-400">
                        {post.isDeleted ? 'TRASHED' : (post.postStatus || 'published').toUpperCase()} · {post.visibility} ·{' '}
                        {(post.editCount || 0) > 0 ? `Edited ${post.editCount}× · ` : ''}
                        {post.likesCount} likes · {post.commentsCount} replies · {post.sharesCount} shares
                      </p>
                    </div>
                    {confirmDeletePostId === post.id ? (
                      <div className="inline-flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleDeletePost(post)}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeletePostId(null)}
                          className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeletePostId(post.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete Post</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 5: MARKETPLACE & SHOPS GOVERNANCE */}
      {activeTab === 'marketplace' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={marketSearch}
                onChange={(e) => setMarketSearch(e.target.value)}
                placeholder="Search marketplace listings or branded shops..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-xs min-h-[40px]"
              />
            </div>
          </div>

          {/* Shops Governance */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Store className="w-4 h-4 text-teal-600" />
              <span>User Storefronts &amp; Shops ({filteredShops.length})</span>
            </h2>
            {filteredShops.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">No matching shops.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredShops.map((shop) => (
                  <div key={shop.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        {shop.emoji} {shop.name}{' '}
                        <span className="font-mono text-[11px] font-normal text-slate-500">
                          (@{shop.ownerUsername}) · {shop.status}
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        {shop.productsCount} items · {shop.ordersCount} orders · {shop.followersCount} followers · {shop.country}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleShopStatus(shop)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                      >
                        {shop.status === 'active' ? (
                          <>
                            <PauseCircle className="w-3.5 h-3.5" />
                            <span>Pause</span>
                          </>
                        ) : (
                          <>
                            <PlayCircle className="w-3.5 h-3.5 text-teal-600" />
                            <span>Activate</span>
                          </>
                        )}
                      </button>

                      {confirmDeleteShopId === shop.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleDeleteShop(shop)}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteShopId(null)}
                            className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteShopId(shop.id)}
                          aria-label={`Delete shop ${shop.name}`}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Listings Governance */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Marketplace Product Listings ({filteredListings.length})
            </h2>
            {filteredListings.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">No matching listings.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredListings.slice(0, 35).map((item) => (
                  <div key={item.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={item.imageUrl || MARKET_ASSET_PATHS.ceramics}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          e.currentTarget.onerror = null;
                          e.currentTarget.src = MARKET_ASSET_PATHS.ceramics;
                        }}
                        className="w-11 h-11 rounded-lg object-cover border border-slate-200 dark:border-slate-800 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {item.title}
                        </p>
                        <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {formatMoney(item.priceUsd, preferredCurrency)} · @{item.sellerUsername} · {item.stock} stock · {item.status}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleListingStatus(item)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                      >
                        {item.status === 'active' ? 'Pause' : 'Activate'}
                      </button>

                      {confirmDeleteListingId === item.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleDeleteListing(item)}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteListingId(null)}
                            className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteListingId(item.id)}
                          aria-label={`Delete listing ${item.title}`}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 6: MEMBERS, IDENTITY VERIFICATION & OFFICIAL SYSTEM NOTICES */}
      {activeTab === 'members' && (
        <div className="space-y-4">
          {/* Official System & Security Notice Broadcaster */}
          <form
            onSubmit={handleDispatchNotice}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
          >
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Send className="w-4 h-4 text-teal-600" />
                <span>Dispatch Official Platform / Security Notice</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Send real-time verified alerts directly to member notification drawers.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                aria-label="Notice target audience"
                value={noticeRecipientUid}
                onChange={(e) => setNoticeRecipientUid(e.target.value)}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
              >
                <option value="all_online">
                  Broadcast to Active Online Members ({metrics.onlineMembers})
                </option>
                <option value="all_directory">
                  Broadcast to Directory Cohort (up to 30 members)
                </option>
                {directoryProfiles
                  .filter((u) => u.uid !== profile?.uid)
                  .map((u) => (
                    <option key={u.uid} value={u.uid}>
                      Direct: {u.displayName} (@{u.username})
                    </option>
                  ))}
              </select>

              <select
                aria-label="Notice classification"
                value={noticeType}
                onChange={(e) => setNoticeType(e.target.value as 'system' | 'security')}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
              >
                <option value="system">Platform Announcement (System)</option>
                <option value="security">Trust &amp; Security Alert</option>
              </select>
            </div>

            <input
              type="text"
              required
              maxLength={120}
              value={noticeTitle}
              onChange={(e) => setNoticeTitle(e.target.value)}
              placeholder="Notice headline (e.g. Scheduled Maintenance or Verified Creator Week)"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
            />

            <textarea
              required
              rows={2}
              maxLength={300}
              value={noticeBody}
              onChange={(e) => setNoticeBody(e.target.value)}
              placeholder="Official announcement details..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            />

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={sendingNotice || !isOnline}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold hover:opacity-90 disabled:opacity-40 min-h-[40px]"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{sendingNotice ? 'Delivering...' : 'Send Official Notice'}</span>
              </button>
            </div>
          </form>

          {/* Directory Members & Identity Verification Governance */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Search members by name, @username, city, country, or UID..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-xs min-h-[40px]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['all', 'All'],
                    ['online', 'Active Now'],
                    ['verified', 'Verified'],
                    ['unverified', 'Unverified'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setMemberFilter(key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold min-h-[36px] ${
                      memberFilter === key
                        ? 'bg-slate-900 dark:bg-teal-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-950 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {filteredMembers.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                No explorers match the selected filter.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredMembers.map((member) => {
                  const presence = formatPresence(
                    member.lastSeenAt,
                    member.showOnlineStatus !== false,
                    nowMs
                  );
                  const isMod = (adSettings.moderatorUids || []).includes(member.uid);
                  const memberSubProfiles = identityProfiles.filter(
                    (ip) => ip.ownerId === member.uid && ip.profileType !== 'private'
                  );
                  const isExpanded = expandedMemberUid === member.uid;
                  const isMenuOpen = memberMenuUid === member.uid;
                  return (
                    <div key={member.uid} className="py-3 space-y-2.5 relative">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => onVisitProfile(member)}
                          className="flex items-center gap-3 min-w-0 text-left flex-1 group"
                        >
                          <img
                            src={member.avatarUrl || HERO_ASSET_PATHS.explorerAvatar}
                            alt={member.displayName}
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                              e.currentTarget.onerror = null;
                              e.currentTarget.src = HERO_ASSET_PATHS.explorerAvatar;
                            }}
                            className="w-10 h-10 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-bold text-slate-900 dark:text-white truncate group-hover:underline">
                                {member.displayName}
                              </span>
                              {member.verifiedIdentity && (
                                <ShieldCheck className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                              )}
                              {isMod && (
                                <span className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">
                                  · Moderator
                                </span>
                              )}
                              <span className="text-[10px] font-semibold text-teal-700 dark:text-teal-300">
                                · Active: {member.activeProfileLabel || '👤 Personal'}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              @{member.username} ·{' '}
                              <span className={presence.isOnline ? 'text-teal-600 dark:text-teal-400 font-semibold' : ''}>
                                {presence.label}
                              </span>{' '}
                              · {member.cityOrVillage}, {member.country}
                            </p>
                            <p className="text-[10px] font-mono text-slate-400 truncate">
                              UID: {member.uid} · {memberSubProfiles.length} public roles · {member.followersCount} followers
                            </p>
                          </div>
                        </button>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedMemberUid((prev) => (prev === member.uid ? null : member.uid))
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold min-h-[36px] ${
                              isExpanded
                                ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300'
                                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            <Layers className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                            <span>Roles ({memberSubProfiles.length})</span>
                          </button>

                          {isPrimaryAdmin && (
                            <button
                              type="button"
                              disabled={togglingVerifyUid === member.uid}
                              onClick={() => handleToggleVerifyMember(member)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold min-h-[36px] ${
                                member.verifiedIdentity
                                  ? 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                                  : 'bg-teal-600 text-white hover:bg-teal-700'
                              }`}
                            >
                              {member.verifiedIdentity ? (
                                <>
                                  <UserCheck className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                                  <span>Verified</span>
                                </>
                              ) : (
                                <>
                                  <BadgeCheck className="w-3.5 h-3.5" />
                                  <span>Verify ID</span>
                                </>
                              )}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              setMemberMenuUid((prev) => (prev === member.uid ? null : member.uid))
                            }
                            aria-label={`Actions menu for ${member.displayName}`}
                            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[36px] min-w-[36px] flex items-center justify-center"
                          >
                            <MoreVertical className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {isMenuOpen && (
                        <div className="absolute right-0 top-12 z-20 w-52 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl py-1 text-xs">
                          <button
                            type="button"
                            onClick={() => {
                              setMemberMenuUid(null);
                              onVisitProfile(member);
                            }}
                            className="w-full px-3 py-2 text-left font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between"
                          >
                            <span>Open Main Profile</span>
                            <ArrowRight className="w-3.5 h-3.5 text-teal-600" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setExpandedMemberUid(member.uid);
                              setMemberMenuUid(null);
                            }}
                            className="w-full px-3 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            Inspect Sub-Profiles ({memberSubProfiles.length})
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setNoticeRecipientUid(member.uid);
                              setNoticeType('system');
                              setMemberMenuUid(null);
                            }}
                            className="w-full px-3 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            Send Official Notice
                          </button>
                        </div>
                      )}

                      {isExpanded && (
                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <span className="font-bold text-slate-800 dark:text-slate-100">
                              Main Account: @{member.username} · Public Role Sub-Profiles ({memberSubProfiles.length})
                            </span>
                            <button
                              type="button"
                              onClick={() => onVisitProfile(member)}
                              className="font-semibold text-teal-600 dark:text-teal-400 hover:underline"
                            >
                              Visit Full Profile →
                            </button>
                          </div>
                          {memberSubProfiles.length === 0 ? (
                            <p className="text-[11px] text-slate-500">
                              This member uses their Main Account only and has no public role sub-profiles yet.
                            </p>
                          ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                              {memberSubProfiles.map((sp) => {
                                const bp = PROFILE_TYPE_BLUEPRINTS.find((b) => b.type === sp.profileType);
                                const isCurrent = member.activeProfileType === sp.profileType;
                                return (
                                  <div
                                    key={sp.id}
                                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 text-[11px] space-y-0.5"
                                  >
                                    <div className="flex items-center justify-between gap-1">
                                      <span className="font-bold text-slate-900 dark:text-white truncate">
                                        {sp.emojiBadge || bp?.emoji} {bp?.shortLabel}
                                      </span>
                                      {isCurrent && (
                                        <span className="text-[10px] font-bold text-teal-600 dark:text-teal-400">
                                          Live
                                        </span>
                                      )}
                                    </div>
                                    <p className="font-medium text-slate-700 dark:text-slate-200 truncate">
                                      {sp.displayTitle}
                                    </p>
                                    {sp.headline && (
                                      <p className="text-[10px] text-slate-500 truncate">{sp.headline}</p>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
