import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Eye,
  Film,
  ImagePlus,
  Megaphone,
  PauseCircle,
  PlayCircle,
  Plus,
  Shield,
  SlidersHorizontal,
  Trash2,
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
import { compressImageToDataUrl, isSafeHttpUrl } from '../lib/imageUtils';
import {
  AdCtaActionType,
  AdMediaType,
  ADMIN_PRIMARY_EMAIL,
  AdPlacement,
  AdPromoType,
  AdSettings,
  AdvertisementItem,
  AdvertiserRole,
  PublicProfile,
  SettlementType,
  ShopStore,
  VALIDATION_LIMITS,
} from '../types/sharekaroo';
import {
  formatMoney,
  GLOBAL_COUNTRIES,
  HERO_ASSET_PATHS,
  MARKET_ASSET_PATHS,
  MARKET_CATEGORIES,
} from '../data/globalLocations';
import { SponsoredAdCard } from './SponsoredAdCard';

interface AdsStudioViewProps {
  profile: PublicProfile | null;
  userEmail: string | null;
  isPrimaryAdmin: boolean;
  isAdAdmin: boolean;
  adSettings: AdSettings;
  allAds: AdvertisementItem[];
  shops: ShopStore[];
  preferredCurrency: string;
  isOnline: boolean;
  onRequireAuth: () => void;
  onAdImpression: (ad: AdvertisementItem) => void;
  onAdCtaClick: (ad: AdvertisementItem) => void;
  onVisitAdvertiser: (target: PublicProfile) => void;
  onOpenAdminPanel?: () => void;
}

const PLACEMENT_OPTIONS: { id: AdPlacement; label: string; description: string }[] = [
  { id: 'status', label: 'Status Reels', description: 'Top 24-hour status carousel in Global Feed' },
  { id: 'feed', label: 'Global Feed', description: 'In-feed sponsored cards & promotional video ads' },
  { id: 'profile', label: 'User Profile', description: 'Promoted partner/user cards on member profiles' },
  { id: 'marketplace', label: 'Marketplace', description: 'Featured product & offer banners above listings' },
  { id: 'communities', label: 'Pages & Groups', description: 'Sponsored community & service announcements' },
  { id: 'explore', label: 'Explore Nearby GPS', description: 'Regional business offers near map discoveries' },
  { id: 'sidebar', label: 'Desktop Sidebar', description: 'Right-hand global spotlight slot' },
];

const AD_MEDIA_PRESETS = [
  { label: 'Artisan Studio', url: MARKET_ASSET_PATHS.heroArtisan },
  { label: 'Global Horizon', url: HERO_ASSET_PATHS.heroBanner },
  { label: 'Studio Camera', url: MARKET_ASSET_PATHS.camera },
  { label: 'Audio Gear', url: MARKET_ASSET_PATHS.headphones },
];

export const AdsStudioView: React.FC<AdsStudioViewProps> = ({
  profile,
  userEmail,
  isPrimaryAdmin,
  isAdAdmin,
  adSettings,
  allAds,
  shops,
  preferredCurrency,
  isOnline,
  onRequireAuth,
  onAdImpression,
  onAdCtaClick,
  onVisitAdvertiser,
  onOpenAdminPanel,
}) => {
  const [activeTab, setActiveTab] = useState<'discover' | 'studio' | 'admin'>('discover');
  const [promoFilter, setPromoFilter] = useState<'all' | AdPromoType>('all');
  const [placementFilter, setPlacementFilter] = useState<'all' | AdPlacement>('all');

  // Campaign Form State
  const [editingAdId, setEditingAdId] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [advertiserRole, setAdvertiserRole] = useState<AdvertiserRole>('advertiser');
  const [promoType, setPromoType] = useState<AdPromoType>('product');
  const [title, setTitle] = useState('');
  const [tagline, setTagline] = useState('');
  const [description, setDescription] = useState('');
  const [mediaType, setMediaType] = useState<AdMediaType>('image');
  const [mediaUrl, setMediaUrl] = useState<string>(MARKET_ASSET_PATHS.heroArtisan);
  const [videoUrl, setVideoUrl] = useState('');
  const [offerCode, setOfferCode] = useState('');
  const [discountLabel, setDiscountLabel] = useState('');
  const [ctaLabel, setCtaLabel] = useState('Learn More');
  const [ctaActionType, setCtaActionType] = useState<AdCtaActionType>('marketplace');
  const [targetId, setTargetId] = useState('');
  const [ctaUrl, setCtaUrl] = useState('');
  const [category, setCategory] = useState('Services & Digital');
  const [country, setCountry] = useState(profile?.country || 'Global');
  const [settlementType, setSettlementType] = useState<SettlementType>(profile?.settlementType || 'city');
  const [placements, setPlacements] = useState<AdPlacement[]>(['feed', 'status', 'profile']);
  const [linkedShopId, setLinkedShopId] = useState('');
  const [budgetInput, setBudgetInput] = useState('50');
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [savingCampaign, setSavingCampaign] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Admin Settings Local Draft State
  const [savingSettings, setSavingSettings] = useState(false);
  const [adminNotesMap, setAdminNotesMap] = useState<Record<string, string>>({});
  const [newModeratorUid, setNewModeratorUid] = useState('');
  const [confirmDeleteAdId, setConfirmDeleteAdId] = useState<string | null>(null);

  const ownShops = useMemo(
    () => shops.filter((s) => s.ownerId === profile?.uid),
    [shops, profile?.uid]
  );

  const approvedAds = useMemo(() => {
    return allAds.filter((ad) => {
      if (ad.status !== 'approved') return false;
      if (ad.mediaType === 'video' && !adSettings.allowVideoAds) return false;
      if (promoFilter !== 'all' && ad.promoType !== promoFilter) return false;
      if (placementFilter !== 'all') {
        if (!adSettings.enabledPlacements[placementFilter]) return false;
        if (!ad.placements.includes(placementFilter)) return false;
      }
      return true;
    });
  }, [allAds, adSettings, promoFilter, placementFilter]);

  const myAds = useMemo(() => {
    if (!profile) return [];
    return allAds.filter((ad) => ad.ownerId === profile.uid);
  }, [allAds, profile]);

  const moderationQueue = useMemo(() => {
    return [...allAds].sort((a, b) => {
      const rank = (s: AdvertisementItem['status']) =>
        s === 'pending_review' ? 0 : s === 'approved' ? 1 : s === 'paused' ? 2 : 3;
      return rank(a.status) - rank(b.status);
    });
  }, [allAds]);

  const totals = useMemo(() => {
    const scope = isAdAdmin ? allAds : myAds;
    const impressions = scope.reduce((sum, a) => sum + (a.impressionsCount || 0), 0);
    const clicks = scope.reduce((sum, a) => sum + (a.clicksCount || 0), 0);
    const ctr = impressions > 0 ? ((clicks / impressions) * 100).toFixed(2) : '0.00';
    return {
      totalCount: scope.length,
      approvedCount: scope.filter((a) => a.status === 'approved').length,
      pendingCount: scope.filter((a) => a.status === 'pending_review').length,
      impressions,
      clicks,
      ctr,
    };
  }, [allAds, myAds, isAdAdmin]);

  const resetForm = () => {
    setEditingAdId(null);
    setAdvertiserRole(ownShops.length > 0 ? 'shop_owner' : 'advertiser');
    setPromoType('product');
    setTitle('');
    setTagline('');
    setDescription('');
    setMediaType('image');
    setMediaUrl(MARKET_ASSET_PATHS.heroArtisan);
    setVideoUrl('');
    setOfferCode('');
    setDiscountLabel('');
    setCtaLabel('Explore Offer');
    setCtaActionType('marketplace');
    setTargetId('');
    setCtaUrl('');
    setCategory('Services & Digital');
    setCountry(profile?.country || 'Global');
    setSettlementType(profile?.settlementType || 'city');
    setPlacements(['feed', 'status', 'profile']);
    setLinkedShopId('');
    setBudgetInput('50');
  };

  const startEditAd = (ad: AdvertisementItem) => {
    setEditingAdId(ad.id);
    setAdvertiserRole(ad.advertiserRole);
    setPromoType(ad.promoType);
    setTitle(ad.title);
    setTagline(ad.tagline || '');
    setDescription(ad.description);
    setMediaType(ad.mediaType);
    setMediaUrl(ad.mediaUrl || MARKET_ASSET_PATHS.heroArtisan);
    setVideoUrl(ad.videoUrl || '');
    setOfferCode(ad.offerCode || '');
    setDiscountLabel(ad.discountLabel || '');
    setCtaLabel(ad.ctaLabel);
    setCtaActionType(ad.ctaActionType);
    setTargetId(ad.targetId || '');
    setCtaUrl(ad.ctaUrl || '');
    setCategory(ad.category);
    setCountry(ad.country);
    setSettlementType(ad.settlementType);
    setPlacements(ad.placements);
    setLinkedShopId(ad.linkedShopId || '');
    setBudgetInput(String(ad.budgetUsd || 0));
    setComposerOpen(true);
    setActiveTab('studio');
  };

  const togglePlacementChoice = (id: AdPlacement) => {
    setPlacements((prev) =>
      prev.includes(id)
        ? prev.length > 1
          ? prev.filter((p) => p !== id)
          : prev
        : [...prev, id]
    );
  };

  const handleUploadBanner = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingMedia(true);
    setFeedbackMsg(null);
    try {
      const compressed = await compressImageToDataUrl(file, 720, 0.72);
      if (compressed.length > 65536) {
        setFeedbackMsg({
          type: 'error',
          text: 'Compressed banner exceeds storage limit. Choose a smaller image.',
        });
        return;
      }
      setMediaUrl(compressed);
    } catch {
      setFeedbackMsg({ type: 'error', text: 'Could not process image file.' });
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleSaveCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) {
      onRequireAuth();
      return;
    }
    if (!isOnline) {
      setFeedbackMsg({ type: 'error', text: 'Online connection required to publish advertisements.' });
      return;
    }

    if (!isAdAdmin) {
      if (advertiserRole === 'user' && !adSettings.allowUserPromotions) {
        setFeedbackMsg({ type: 'error', text: 'Admin currently paused individual member promotions.' });
        return;
      }
      if (advertiserRole === 'publisher' && !adSettings.allowPublisherCampaigns) {
        setFeedbackMsg({ type: 'error', text: 'Admin currently paused publisher campaigns.' });
        return;
      }
    }

    const cleanTitle = title.trim();
    const cleanDesc = description.trim();
    if (cleanTitle.length < 2 || cleanDesc.length < 4) {
      setFeedbackMsg({ type: 'error', text: 'Title and description are required.' });
      return;
    }
    if (mediaType === 'video') {
      if (!adSettings.allowVideoAds && !isAdAdmin) {
        setFeedbackMsg({ type: 'error', text: 'Video advertisements are currently disabled by Admin.' });
        return;
      }
      if (!isSafeHttpUrl(videoUrl)) {
        setFeedbackMsg({
          type: 'error',
          text: 'Promotional video URL must start with https:// or http:// (MP4 / WebM stream).',
        });
        return;
      }
    }
    if (ctaActionType === 'external' && !isSafeHttpUrl(ctaUrl)) {
      setFeedbackMsg({ type: 'error', text: 'External destination link must start with https:// or http://.' });
      return;
    }

    const budgetUsd = Math.max(0, Math.min(1000000, Number(budgetInput) || 0));
    const resolvedTargetId =
      ctaActionType === 'shop' ? targetId || linkedShopId || '' : targetId;

    setSavingCampaign(true);
    setFeedbackMsg(null);
    try {
      const autoApprove = isAdAdmin || !adSettings.requireAdminApproval;
      const baseFields = {
        advertiserRole,
        title: cleanTitle.slice(0, VALIDATION_LIMITS.AD_TITLE_MAX),
        tagline: tagline.trim().slice(0, VALIDATION_LIMITS.AD_TAGLINE_MAX),
        description: cleanDesc.slice(0, VALIDATION_LIMITS.AD_DESC_MAX),
        promoType,
        mediaType,
        mediaUrl: mediaUrl || '',
        videoUrl: mediaType === 'video' ? videoUrl.trim().slice(0, 512) : '',
        offerCode: offerCode.trim().toUpperCase().slice(0, VALIDATION_LIMITS.OFFER_CODE_MAX),
        discountLabel: discountLabel.trim().slice(0, VALIDATION_LIMITS.DISCOUNT_LABEL_MAX),
        ctaLabel: (ctaLabel.trim() || 'Learn More').slice(0, VALIDATION_LIMITS.CTA_LABEL_MAX),
        ctaActionType,
        targetId: resolvedTargetId.slice(0, 128),
        ctaUrl: ctaActionType === 'external' ? ctaUrl.trim().slice(0, 512) : '',
        category: category.slice(0, 48),
        country: (country || 'Global').slice(0, 64),
        settlementType,
        placements: placements.length > 0 ? placements : (['feed'] as AdPlacement[]),
        linkedShopId: linkedShopId || '',
        budgetUsd,
      };

      if (editingAdId) {
        const existing = allAds.find((a) => a.id === editingAdId);
        const nextStatus =
          existing?.status === 'approved' && isAdAdmin
            ? 'approved'
            : autoApprove
            ? 'approved'
            : 'pending_review';
        await updateDoc(doc(db, 'advertisements', editingAdId), {
          ...baseFields,
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });
        setFeedbackMsg({
          type: 'success',
          text:
            nextStatus === 'approved'
              ? 'Campaign updated and live across enabled placements.'
              : 'Campaign updated and submitted for Admin approval.',
        });
      } else {
        const adRef = doc(collection(db, 'advertisements'));
        const initialStatus = autoApprove ? 'approved' : 'pending_review';
        await setDoc(adRef, {
          ownerId: profile.uid,
          ownerUsername: profile.username,
          ownerName: profile.displayName.slice(0, 64),
          ownerAvatar: profile.avatarUrl || '',
          ownerVerified: profile.verifiedIdentity,
          ...baseFields,
          status: initialStatus,
          impressionsCount: 0,
          clicksCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setFeedbackMsg({
          type: 'success',
          text:
            initialStatus === 'approved'
              ? 'Advertisement is now live in all Admin-enabled placements.'
              : 'Advertisement submitted to Admin Review Queue.',
        });
      }

      setComposerOpen(false);
      resetForm();
    } catch (err) {
      setFeedbackMsg({ type: 'error', text: 'Failed to save advertisement campaign.' });
      handleFirestoreError(err, OperationType.WRITE, 'advertisements');
    } finally {
      setSavingCampaign(false);
    }
  };

  const handleToggleOwnerPause = async (ad: AdvertisementItem) => {
    if (!profile || !isOnline) return;
    if (ad.ownerId !== profile.uid && !isAdAdmin) return;
    const nextStatus =
      ad.status === 'paused'
        ? isAdAdmin || !adSettings.requireAdminApproval
          ? 'approved'
          : 'pending_review'
        : 'paused';
    try {
      await updateDoc(doc(db, 'advertisements', ad.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `advertisements/${ad.id}`);
    }
  };

  const handleDeleteAd = async (adId: string) => {
    if (!profile || !isOnline) return;
    try {
      await deleteDoc(doc(db, 'advertisements', adId));
      setConfirmDeleteAdId(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `advertisements/${adId}`);
    }
  };

  const handleAdminModerate = async (
    ad: AdvertisementItem,
    nextStatus: 'approved' | 'paused' | 'rejected'
  ) => {
    if (!profile || !isAdAdmin || !isOnline) return;
    const note = (adminNotesMap[ad.id] ?? ad.adminNote ?? '').trim().slice(0, 300);
    try {
      await updateDoc(doc(db, 'advertisements', ad.id), {
        status: nextStatus,
        ...(note ? { adminNote: note } : {}),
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
              ? 'Campaign Approved & Live'
              : 'Campaign Needs Changes',
          body:
            nextStatus === 'approved'
              ? `"${ad.title}" is now running on enabled ShareKaroo placements.`
              : `"${ad.title}" was declined${note ? `: ${note}` : '.'}`.slice(0, 300),
          targetSection: 'ads',
          targetId: ad.id,
          read: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `advertisements/${ad.id}`);
    }
  };

  const saveGlobalSettings = async (next: AdSettings) => {
    if (!profile || !isAdAdmin || !isOnline) return;
    setSavingSettings(true);
    setFeedbackMsg(null);
    try {
      await setDoc(doc(db, 'adSettings', 'global'), {
        enabledPlacements: next.enabledPlacements,
        requireAdminApproval: next.requireAdminApproval,
        allowVideoAds: next.allowVideoAds,
        allowUserPromotions: next.allowUserPromotions,
        allowPublisherCampaigns: next.allowPublisherCampaigns,
        feedInsertInterval: Math.max(1, Math.min(10, Number(next.feedInsertInterval) || 3)),
        maxAdsPerFeedPage: Math.max(1, Math.min(20, Number(next.maxAdsPerFeedPage) || 6)),
        moderatorUids: (next.moderatorUids || []).slice(0, 10),
        updatedBy: profile.uid,
        updatedAt: serverTimestamp(),
      });
      setFeedbackMsg({ type: 'success', text: 'Global Admin placement rules updated in real time.' });
    } catch (err) {
      setFeedbackMsg({ type: 'error', text: 'Could not update Admin placement settings.' });
      handleFirestoreError(err, OperationType.WRITE, 'adSettings/global');
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & KPI Summary */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Megaphone className="w-5 h-5 text-teal-600 dark:text-teal-400" />
              <span>ShareKaroo Ads, Offers &amp; Publisher Studio</span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Publish promotional services, products, flash offers, and video ads across Admin-enabled Status, Feed, Profile, Marketplace, and GPS spaces.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              if (!profile) {
                onRequireAuth();
                return;
              }
              resetForm();
              setComposerOpen(true);
              setActiveTab('studio');
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 whitespace-nowrap shrink-0 min-h-[40px]"
          >
            <Plus className="w-4 h-4" />
            <span>Create Promotion / Video Ad</span>
          </button>
        </div>

        {/* Single-Elevation Tabular KPI Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Live Promotions</p>
            <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {approvedAds.length}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isAdAdmin ? 'Network Impressions' : 'Your Ad Views'}
            </p>
            <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {totals.impressions.toLocaleString()}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">CTA Clicks</p>
            <p className="text-lg font-bold font-mono tabular-nums text-teal-600 dark:text-teal-400">
              {totals.clicks.toLocaleString()}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Click Rate (CTR)</p>
            <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {totals.ctr}%
            </p>
          </div>
        </div>

        {/* Active Placement Governance Summary */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            Admin-Allowed Placements:
          </span>
          {PLACEMENT_OPTIONS.map((opt) => {
            const on = adSettings.enabledPlacements[opt.id];
            return (
              <span
                key={opt.id}
                className={on ? 'text-teal-700 dark:text-teal-300 font-medium' : 'text-slate-400 line-through'}
              >
                {opt.label}
              </span>
            );
          })}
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

      {/* Segmented Navigation */}
      <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('discover')}
          className={`px-3.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap min-h-[36px] ${
            activeTab === 'discover'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Live Promotions ({approvedAds.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('studio')}
          className={`px-3.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap min-h-[36px] ${
            activeTab === 'studio'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Publisher &amp; My Campaigns ({myAds.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('admin')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap min-h-[36px] ${
            activeTab === 'admin'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <Shield className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
          <span>
            Admin Placement Controls
            {isAdAdmin && totals.pendingCount > 0 ? ` (${totals.pendingCount})` : ''}
          </span>
        </button>
      </div>

      {/* TAB 1: LIVE PROMOTIONS SHOWCASE */}
      {activeTab === 'discover' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['all', 'All Formats'],
                  ['product', 'Products'],
                  ['service', 'Services'],
                  ['offer', 'New Offers'],
                  ['video_ad', 'Video Ads'],
                  ['brand', 'Brands'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPromoFilter(id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    promoFilter === id
                      ? 'bg-slate-900 dark:bg-teal-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-950 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <select
              aria-label="Filter promotions by placement"
              value={placementFilter}
              onChange={(e) => setPlacementFilter(e.target.value as 'all' | AdPlacement)}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 min-h-[38px]"
            >
              <option value="all">All Allowed Placements</option>
              {PLACEMENT_OPTIONS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label} {adSettings.enabledPlacements[p.id] ? '' : '(Disabled by Admin)'}
                </option>
              ))}
            </select>
          </div>

          {approvedAds.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-3">
              <Megaphone className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                No active promotions match this filter yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Users, advertisers, shop owners, and publishers can launch services, product spotlights, new offers, and video campaigns from the Studio tab.
              </p>
              <button
                type="button"
                onClick={() => {
                  if (!profile) {
                    onRequireAuth();
                    return;
                  }
                  resetForm();
                  setComposerOpen(true);
                  setActiveTab('studio');
                }}
                className="px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700"
              >
                Publish First Campaign
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {approvedAds.map((ad) => (
                <SponsoredAdCard
                  key={ad.id}
                  ad={ad}
                  variant="feed"
                  onImpression={profile?.uid === ad.ownerId ? undefined : onAdImpression}
                  onCtaClick={onAdCtaClick}
                  onVisitAdvertiser={onVisitAdvertiser}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: PUBLISHER & USER CAMPAIGN STUDIO */}
      {activeTab === 'studio' && (
        <div className="space-y-5">
          {!profile ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                Sign in to publish advertisements &amp; promotions
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Promote your services, marketplace products, special offer codes, and video reels across ShareKaroo.
              </p>
              <button
                type="button"
                onClick={onRequireAuth}
                className="px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700"
              >
                Sign In to Advertise
              </button>
            </div>
          ) : (
            <>
              {(composerOpen || myAds.length === 0) && (
                <form
                  onSubmit={handleSaveCampaign}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                        {editingAdId ? 'Edit Campaign' : 'Publish New Advertisement / Promotion'}
                      </h2>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {isAdAdmin || !adSettings.requireAdminApproval
                          ? 'Publishes immediately across selected Admin-enabled placements.'
                          : 'Submits to the Admin Moderation Queue for approval.'}
                      </p>
                    </div>
                    {myAds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setComposerOpen(false);
                          resetForm();
                        }}
                        className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-white"
                      >
                        Close Form
                      </button>
                    )}
                  </div>

                  {/* Role & Promo Type */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Publishing As
                      </label>
                      <select
                        value={advertiserRole}
                        onChange={(e) => setAdvertiserRole(e.target.value as AdvertiserRole)}
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
                      >
                        <option value="advertiser">Advertiser / Brand</option>
                        <option value="publisher">Publisher / Media</option>
                        <option value="shop_owner">Shop Owner</option>
                        <option value="user">Community Member</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Promotion Category
                      </label>
                      <select
                        value={promoType}
                        onChange={(e) => {
                          const v = e.target.value as AdPromoType;
                          setPromoType(v);
                          if (v === 'video_ad') setMediaType('video');
                        }}
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
                      >
                        <option value="product">Product Promotion</option>
                        <option value="service">Service Promotion</option>
                        <option value="offer">New Offer / Flash Deal</option>
                        <option value="video_ad">Promotional Video Ad</option>
                        <option value="brand">Brand / Page Spotlight</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Industry / Niche
                      </label>
                      <select
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
                      >
                        {MARKET_CATEGORIES.filter((c) => c !== 'All').map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Title, Tagline, Description */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      maxLength={VALIDATION_LIMITS.AD_TITLE_MAX}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Headline (e.g., 30% Off Handcrafted Ceramics Worldwide)"
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
                    />
                    <input
                      type="text"
                      maxLength={VALIDATION_LIMITS.AD_TAGLINE_MAX}
                      value={tagline}
                      onChange={(e) => setTagline(e.target.value)}
                      placeholder="Short tagline (e.g., Free shipping for ShareKaroo members)"
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
                    />
                  </div>

                  <textarea
                    required
                    rows={3}
                    maxLength={VALIDATION_LIMITS.AD_DESC_MAX}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Describe your product, service, seasonal offer, or value proposition..."
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
                  />

                  {/* Media Mode: Image Banner OR Promotional Video */}
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        Creative Format
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setMediaType('image')}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold ${
                            mediaType === 'image'
                              ? 'bg-teal-600 text-white'
                              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
                          }`}
                        >
                          <ImagePlus className="w-3.5 h-3.5" />
                          <span>Image Banner</span>
                        </button>
                        <button
                          type="button"
                          disabled={!adSettings.allowVideoAds && !isAdAdmin}
                          onClick={() => setMediaType('video')}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-40 ${
                            mediaType === 'video'
                              ? 'bg-teal-600 text-white'
                              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
                          }`}
                        >
                          <Film className="w-3.5 h-3.5" />
                          <span>Video Ad</span>
                        </button>
                      </div>
                    </div>

                    {mediaType === 'video' && (
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Promotional Video URL (https:// MP4 / WebM)
                        </label>
                        <input
                          type="url"
                          value={videoUrl}
                          onChange={(e) => setVideoUrl(e.target.value)}
                          placeholder="https://cdn.example.com/product-showcase.mp4"
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs min-h-[38px]"
                        />
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                        <ImagePlus className="w-3.5 h-3.5 text-teal-600" />
                        <span>{uploadingMedia ? 'Optimizing...' : 'Upload Poster / Banner'}</span>
                        <input type="file" accept="image/*" onChange={handleUploadBanner} className="hidden" />
                      </label>
                      {AD_MEDIA_PRESETS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => setMediaUrl(preset.url)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] border ${
                            mediaUrl === preset.url
                              ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300'
                              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-500'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>

                    {mediaUrl && (
                      <img
                        src={mediaUrl}
                        alt="Campaign banner preview"
                        className="w-full h-36 object-cover rounded-lg border border-slate-200 dark:border-slate-800"
                      />
                    )}
                  </div>

                  {/* Offer Code, Discount & Call to Action */}
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <input
                      type="text"
                      maxLength={VALIDATION_LIMITS.DISCOUNT_LABEL_MAX}
                      value={discountLabel}
                      onChange={(e) => setDiscountLabel(e.target.value)}
                      placeholder="Offer Label (e.g. 25% OFF)"
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
                    />
                    <input
                      type="text"
                      maxLength={VALIDATION_LIMITS.OFFER_CODE_MAX}
                      value={offerCode}
                      onChange={(e) => setOfferCode(e.target.value)}
                      placeholder="Promo Code (e.g. KAROO25)"
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono min-h-[40px]"
                    />
                    <input
                      type="text"
                      required
                      maxLength={VALIDATION_LIMITS.CTA_LABEL_MAX}
                      value={ctaLabel}
                      onChange={(e) => setCtaLabel(e.target.value)}
                      placeholder="Button Text (e.g. Book Service)"
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
                    />
                    <select
                      aria-label="Destination Action"
                      value={ctaActionType}
                      onChange={(e) => setCtaActionType(e.target.value as AdCtaActionType)}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
                    >
                      <option value="marketplace">Open Marketplace</option>
                      <option value="shop">Open Shop Storefront</option>
                      <option value="profile">Visit Advertiser Profile</option>
                      <option value="message">Start Encrypted DM</option>
                      <option value="external">External HTTPS Link</option>
                    </select>
                  </div>

                  {ctaActionType === 'external' && (
                    <input
                      type="url"
                      required
                      value={ctaUrl}
                      onChange={(e) => setCtaUrl(e.target.value)}
                      placeholder="https://your-website.com/offer"
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
                    />
                  )}

                  {(ctaActionType === 'shop' || ownShops.length > 0) && (
                    <select
                      aria-label="Linked Shop"
                      value={linkedShopId}
                      onChange={(e) => {
                        setLinkedShopId(e.target.value);
                        if (ctaActionType === 'shop') setTargetId(e.target.value);
                      }}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
                    >
                      <option value="">Link to one of your ShareKaroo Shops (optional)</option>
                      {shops
                        .filter((s) => s.status === 'active' || s.ownerId === profile.uid)
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.emoji} {s.name} (@{s.ownerUsername})
                          </option>
                        ))}
                    </select>
                  )}

                  {/* Targeting Region & Budget */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <select
                      aria-label="Target country"
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
                    >
                      {GLOBAL_COUNTRIES.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                    <select
                      aria-label="Target settlement type"
                      value={settlementType}
                      onChange={(e) => setSettlementType(e.target.value as SettlementType)}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
                    >
                      <option value="city">Cities</option>
                      <option value="island">Islands</option>
                      <option value="village">Villages</option>
                    </select>
                    <input
                      type="number"
                      min={0}
                      max={1000000}
                      value={budgetInput}
                      onChange={(e) => setBudgetInput(e.target.value)}
                      placeholder="Campaign Budget (USD)"
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono min-h-[40px]"
                    />
                  </div>

                  {/* Admin-Allowed Placement Selection */}
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      Select Target Placements (Display obeys Admin permissions)
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {PLACEMENT_OPTIONS.map((opt) => {
                        const checked = placements.includes(opt.id);
                        const adminAllowed = adSettings.enabledPlacements[opt.id];
                        return (
                          <label
                            key={opt.id}
                            className={`rounded-lg border p-2.5 flex items-start justify-between gap-2 cursor-pointer ${
                              checked
                                ? 'border-teal-600 bg-teal-50/60 dark:bg-teal-950/30'
                                : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                                {opt.label}{' '}
                                <span
                                  className={`text-[10px] font-medium ${
                                    adminAllowed ? 'text-teal-600 dark:text-teal-400' : 'text-amber-600'
                                  }`}
                                >
                                  ({adminAllowed ? 'Allowed' : 'Paused by Admin'})
                                </span>
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {opt.description}
                              </p>
                            </div>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => togglePlacementChoice(opt.id)}
                              className="mt-0.5 rounded border-slate-300 text-teal-600"
                            />
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        setComposerOpen(false);
                        resetForm();
                      }}
                      className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingCampaign}
                      className="px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-50"
                    >
                      {savingCampaign
                        ? 'Saving...'
                        : editingAdId
                        ? 'Save Campaign'
                        : isAdAdmin || !adSettings.requireAdminApproval
                        ? 'Publish Live Now'
                        : 'Submit for Admin Approval'}
                    </button>
                  </div>
                </form>
              )}

              {/* My Published & Pending Campaigns */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    My Advertising Campaigns ({myAds.length})
                  </h2>
                  {!composerOpen && myAds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        resetForm();
                        setComposerOpen(true);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>New Ad</span>
                    </button>
                  )}
                </div>

                {myAds.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Create your first campaign above to promote products, services, or video ads.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {myAds.map((ad) => (
                      <div
                        key={ad.id}
                        className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-bold text-slate-900 dark:text-white">
                              {ad.title}
                            </span>
                            <span
                              className={`text-[11px] font-semibold capitalize ${
                                ad.status === 'approved'
                                  ? 'text-teal-600 dark:text-teal-400'
                                  : ad.status === 'pending_review'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : ad.status === 'rejected'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-slate-500'
                              }`}
                            >
                              {ad.status.replace('_', ' ')}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            Placements: {ad.placements.join(', ')} · Budget: {formatMoney(ad.budgetUsd, preferredCurrency)} ·{' '}
                            {ad.impressionsCount} views · {ad.clicksCount} clicks
                          </p>
                          {ad.adminNote && (
                            <p className="text-[11px] text-amber-700 dark:text-amber-300">
                              Admin Note: {ad.adminNote}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => startEditAd(ad)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>

                          {ad.status !== 'rejected' && (
                            <button
                              type="button"
                              onClick={() => handleToggleOwnerPause(ad)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
                            >
                              {ad.status === 'paused' ? (
                                <>
                                  <PlayCircle className="w-3.5 h-3.5 text-teal-600" />
                                  <span>Resume</span>
                                </>
                              ) : (
                                <>
                                  <PauseCircle className="w-3.5 h-3.5 text-amber-600" />
                                  <span>Pause</span>
                                </>
                              )}
                            </button>
                          )}

                          {confirmDeleteAdId === ad.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleDeleteAd(ad.id)}
                                className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteAdId(null)}
                                className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs"
                              >
                                Keep
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteAdId(ad.id)}
                              aria-label="Delete campaign"
                              className="p-2 rounded-lg text-slate-400 hover:text-rose-600"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 3: ADMIN PLACEMENT & APPROVAL GOVERNANCE */}
      {activeTab === 'admin' && (
        <div className="space-y-5">
          {!isAdAdmin ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <div className="flex items-start gap-3">
                <Shield className="w-5 h-5 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Admin Placement Policy Overview (Read-Only)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Only the platform administrator ({ADMIN_PRIMARY_EMAIL}) or delegated moderators can modify global ad placements and approve campaigns.
                    {userEmail ? ` Signed in as ${userEmail}.` : ''}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {PLACEMENT_OPTIONS.map((opt) => {
                  const enabled = adSettings.enabledPlacements[opt.id];
                  return (
                    <div
                      key={opt.id}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 flex items-center justify-between gap-2"
                    >
                      <div>
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {opt.label}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {opt.description}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-semibold ${
                          enabled ? 'text-teal-600 dark:text-teal-400' : 'text-slate-400'
                        }`}
                      >
                        {enabled ? 'Allowed' : 'Disabled'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <>
              {/* Global Placement Toggles */}
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <SlidersHorizontal className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                      <span>Where Advertisements Are Allowed on ShareKaroo</span>
                    </h2>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Toggle each website and app zone on or off in real time. Disabled placements hide sponsored units immediately.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {onOpenAdminPanel && (
                      <button
                        type="button"
                        onClick={onOpenAdminPanel}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold hover:opacity-90"
                      >
                        <Shield className="w-3.5 h-3.5" />
                        <span>Open Full Admin Command Center</span>
                      </button>
                    )}
                    {savingSettings && (
                      <span className="text-xs font-medium text-teal-600 dark:text-teal-400">
                        Syncing...
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {PLACEMENT_OPTIONS.map((opt) => {
                    const active = adSettings.enabledPlacements[opt.id];
                    return (
                      <div
                        key={opt.id}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {opt.label}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {opt.description}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={savingSettings}
                          onClick={() =>
                            saveGlobalSettings({
                              ...adSettings,
                              enabledPlacements: {
                                ...adSettings.enabledPlacements,
                                [opt.id]: !active,
                              },
                            })
                          }
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 min-h-[34px] ${
                            active
                              ? 'bg-teal-600 text-white'
                              : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {active ? 'Allowed' : 'Disabled'}
                        </button>
                      </div>
                    );
                  })}
                </div>

                {/* Policy Controls */}
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(
                    [
                      ['requireAdminApproval', 'Require Admin Approval Before Going Live'],
                      ['allowVideoAds', 'Allow Promotional Video Ads'],
                      ['allowUserPromotions', 'Allow Community User Promotions'],
                      ['allowPublisherCampaigns', 'Allow Publisher Campaigns'],
                    ] as const
                  ).map(([key, label]) => {
                    const enabled = adSettings[key];
                    return (
                      <div
                        key={key}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-2"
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
                              [key]: !enabled,
                            })
                          }
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 ${
                            enabled
                              ? 'bg-slate-900 dark:bg-teal-600 text-white'
                              : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {enabled ? 'Enabled' : 'Off'}
                        </button>
                      </div>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                      Feed Ad Frequency (every N stories)
                    </span>
                    <select
                      value={adSettings.feedInsertInterval}
                      onChange={(e) =>
                        saveGlobalSettings({
                          ...adSettings,
                          feedInsertInterval: Number(e.target.value),
                        })
                      }
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-1 text-xs font-mono"
                    >
                      {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => (
                        <option key={n} value={n}>Every {n}</option>
                      ))}
                    </select>
                  </div>

                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                      Max Feed Ads Per Scroll View
                    </span>
                    <select
                      value={adSettings.maxAdsPerFeedPage}
                      onChange={(e) =>
                        saveGlobalSettings({
                          ...adSettings,
                          maxAdsPerFeedPage: Number(e.target.value),
                        })
                      }
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-1 text-xs font-mono"
                    >
                      {[1, 2, 3, 4, 6, 8, 10, 15, 20].map((n) => (
                        <option key={n} value={n}>Up to {n}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {isPrimaryAdmin && (
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">
                      Delegated Ad Moderators ({(adSettings.moderatorUids || []).length}/10 UIDs)
                    </p>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={newModeratorUid}
                        onChange={(e) => setNewModeratorUid(e.target.value)}
                        placeholder="Paste user UID to grant ad approval permissions..."
                        className="flex-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs font-mono"
                      />
                      <button
                        type="button"
                        disabled={!VALIDATION_LIMITS.ID_REGEX.test(newModeratorUid.trim())}
                        onClick={() => {
                          const uid = newModeratorUid.trim();
                          if (!uid) return;
                          const nextList = Array.from(
                            new Set([...(adSettings.moderatorUids || []), uid])
                          ).slice(0, 10);
                          setNewModeratorUid('');
                          saveGlobalSettings({ ...adSettings, moderatorUids: nextList });
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold disabled:opacity-40"
                      >
                        Add Moderator
                      </button>
                    </div>
                  </div>
                )}
              </section>

              {/* Admin Campaign Moderation Queue */}
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Advertiser &amp; Publisher Moderation Queue ({moderationQueue.length})
                </h2>

                {moderationQueue.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No advertiser campaigns have been submitted yet.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {moderationQueue.map((ad) => (
                      <div
                        key={ad.id}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 dark:text-white">
                              {ad.title}{' '}
                              <span
                                className={`font-semibold capitalize ${
                                  ad.status === 'approved'
                                    ? 'text-teal-600 dark:text-teal-400'
                                    : ad.status === 'pending_review'
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-rose-600 dark:text-rose-400'
                                }`}
                              >
                                ({ad.status.replace('_', ' ')})
                              </span>
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              By {ad.ownerName} (@{ad.ownerUsername}) · Role: {ad.advertiserRole} · Placements:{' '}
                              {ad.placements.join(', ')}
                            </p>
                          </div>
                          <span className="text-[11px] font-mono tabular-nums text-slate-500 flex items-center gap-1">
                            <Eye className="w-3.5 h-3.5" />
                            {ad.impressionsCount} / {ad.clicksCount}
                          </span>
                        </div>

                        <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                          {ad.description}
                        </p>

                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            maxLength={300}
                            value={adminNotesMap[ad.id] ?? ad.adminNote ?? ''}
                            onChange={(e) =>
                              setAdminNotesMap((prev) => ({ ...prev, [ad.id]: e.target.value }))
                            }
                            placeholder="Optional admin feedback / rejection note..."
                            className="flex-1 min-w-[180px] rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => handleAdminModerate(ad, 'approved')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Approve</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAdminModerate(ad, 'paused')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                          >
                            <PauseCircle className="w-3.5 h-3.5" />
                            <span>Pause</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAdminModerate(ad, 'rejected')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Reject</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      )}
    </div>
  );
};
