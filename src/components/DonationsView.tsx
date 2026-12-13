import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  ExternalLink,
  Film,
  Globe,
  HandHeart,
  HeartHandshake,
  ImagePlus,
  Lock,
  MapPin,
  PauseCircle,
  PlayCircle,
  Plus,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  addDoc,
  collection,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { compressImageToDataUrl, isSafeHttpUrl } from '../lib/imageUtils';
import { formatCompactTime, getTimestampMillis } from '../lib/presence';
import { ALL_COUNTRIES_LIST, formatMoney, HERO_ASSET_PATHS, MARKET_ASSET_PATHS } from '../data/globalLocations';
import {
  DONATION_CATEGORIES,
  GOVERNANCE_TINT_CLASSES,
  resolveMemberClassification,
} from '../data/userGovernance';
import {
  AdminGovernanceConfig,
  DonationCampaign,
  DonationRecord,
  DonationSettings,
  DonationUrgencyLevel,
  PublicProfile,
  SettlementType,
  UserClassificationAssignment,
  VALIDATION_LIMITS,
  WalletAccount,
} from '../types/sharekaroo';

interface DonationsViewProps {
  profile: PublicProfile | null;
  wallet: WalletAccount | null;
  isAdAdmin: boolean;
  donationSettings: DonationSettings;
  campaigns: DonationCampaign[];
  donations: DonationRecord[];
  directoryProfiles: PublicProfile[];
  governance: AdminGovernanceConfig;
  userClassifications: Record<string, UserClassificationAssignment>;
  preferredCurrency: string;
  isOnline: boolean;
  onVisitProfile: (target: PublicProfile) => void;
  onOpenSecurity: () => void;
  onOpenWallet: () => void;
  onOpenAdminDonations?: () => void;
  onRequireAuth: () => void;
}

type DonationTab = 'browse' | 'create' | 'manage';
type DonationSort = 'featured' | 'most_funded' | 'newest' | 'closest';

export const DonationsView: React.FC<DonationsViewProps> = ({
  profile,
  wallet,
  isAdAdmin,
  donationSettings,
  campaigns,
  donations,
  directoryProfiles,
  governance,
  userClassifications,
  preferredCurrency,
  isOnline,
  onVisitProfile,
  onOpenSecurity,
  onOpenWallet,
  onOpenAdminDonations,
  onRequireAuth,
}) => {
  const [activeTab, setActiveTab] = useState<DonationTab>('browse');
  const [searchText, setSearchText] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [urgencyFilter, setUrgencyFilter] = useState<'all' | DonationUrgencyLevel>('all');
  const [countryFilter, setCountryFilter] = useState<string>('All');
  const [sortBy, setSortBy] = useState<DonationSort>('featured');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [togglingGlobal, setTogglingGlobal] = useState(false);

  // Selected Campaign Detail + Donate Modal
  const [detailCampaign, setDetailCampaign] = useState<DonationCampaign | null>(null);
  const [donateTarget, setDonateTarget] = useState<DonationCampaign | null>(null);
  const [donateAmountUsd, setDonateAmountUsd] = useState<string>('25');
  const [donateMethod, setDonateMethod] = useState<'wallet' | 'pledge'>('wallet');
  const [donateAnonymous, setDonateAnonymous] = useState(false);
  const [donateMessage, setDonateMessage] = useState('');
  const [submittingDonation, setSubmittingDonation] = useState(false);

  // Organizer Create Form
  const [title, setTitle] = useState('');
  const [tagline, setTagline] = useState('');
  const [category, setCategory] = useState(DONATION_CATEGORIES[0].id);
  const [purposeTag, setPurposeTag] = useState('Direct Community Relief');
  const [beneficiaryName, setBeneficiaryName] = useState('');
  const [goalUsd, setGoalUsd] = useState('500');
  const [country, setCountry] = useState(profile?.country || 'United States');
  const [locationName, setLocationName] = useState(profile?.cityOrVillage || 'Global Community');
  const [settlementType, setSettlementType] = useState<SettlementType>(profile?.settlementType || 'city');
  const [urgencyLevel, setUrgencyLevel] = useState<DonationUrgencyLevel>('standard');
  const [deadlineDays, setDeadlineDays] = useState<string>('30');
  const [coverUrl, setCoverUrl] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [payoutNote, setPayoutNote] = useState('100% allocated directly to verified beneficiary relief.');
  const [allowWalletDonations, setAllowWalletDonations] = useState(true);
  const [allowDirectPledge, setAllowDirectPledge] = useState(true);
  const [story, setStory] = useState('');
  const [creating, setCreating] = useState(false);
  const [thankReplies, setThankReplies] = useState<Record<string, string>>({});
  const [savingThankId, setSavingThankId] = useState<string | null>(null);

  const memberAccess = useMemo(
    () =>
      resolveMemberClassification(
        profile,
        governance,
        profile ? userClassifications[profile.uid] : undefined,
        isAdAdmin
      ),
    [profile, governance, userClassifications, isAdAdmin]
  );

  const canCreateByVerification =
    !donationSettings.requireVerifiedCreator || Boolean(profile?.verifiedIdentity) || isAdAdmin;
  const canCreateByAccess = memberAccess.permissions.canCreateDonations || isAdAdmin;
  const canCreateCampaign = Boolean(profile) && canCreateByVerification && canCreateByAccess;

  const approvedCampaigns = useMemo(
    () => campaigns.filter((c) => c.status === 'approved' || c.status === 'completed'),
    [campaigns]
  );

  const ownCampaigns = useMemo(
    () => (profile ? campaigns.filter((c) => c.ownerId === profile.uid) : []),
    [campaigns, profile]
  );

  const ownIncomingDonations = useMemo(
    () =>
      profile
        ? donations
            .filter((d) => d.organizerId === profile.uid)
            .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt))
        : [],
    [donations, profile]
  );

  const ownGivenDonations = useMemo(
    () =>
      profile
        ? donations
            .filter((d) => d.donorId === profile.uid)
            .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt))
        : [],
    [donations, profile]
  );

  const availableCountries = useMemo(() => {
    const set = new Set<string>(approvedCampaigns.map((c) => c.country).filter(Boolean));
    return ['All', ...Array.from(set).sort()];
  }, [approvedCampaigns]);

  const filteredBrowseCampaigns = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    const list = approvedCampaigns.filter((c) => {
      if (selectedCategory !== 'All' && c.category !== selectedCategory) return false;
      if (urgencyFilter !== 'all' && c.urgencyLevel !== urgencyFilter) return false;
      if (countryFilter !== 'All' && c.country !== countryFilter) return false;
      if (q) {
        const hay = `${c.title} ${c.tagline || ''} ${c.purposeTag} ${c.category} ${c.beneficiaryName} ${c.ownerName} ${c.ownerUsername} ${c.country} ${c.locationName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      const aFeat = Number(a.featured || donationSettings.featuredCampaignId === a.id);
      const bFeat = Number(b.featured || donationSettings.featuredCampaignId === b.id);
      if (sortBy === 'featured') {
        if (bFeat !== aFeat) return bFeat - aFeat;
        const urgOrder = { emergency: 3, urgent: 2, standard: 1 };
        if (urgOrder[b.urgencyLevel] !== urgOrder[a.urgencyLevel]) {
          return urgOrder[b.urgencyLevel] - urgOrder[a.urgencyLevel];
        }
        return b.raisedUsd - a.raisedUsd;
      }
      if (sortBy === 'most_funded') return b.raisedUsd - a.raisedUsd;
      if (sortBy === 'closest') {
        const pctA = a.goalUsd > 0 ? a.raisedUsd / a.goalUsd : 0;
        const pctB = b.goalUsd > 0 ? b.raisedUsd / b.goalUsd : 0;
        return pctB - pctA;
      }
      return getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt);
    });
  }, [
    approvedCampaigns,
    selectedCategory,
    urgencyFilter,
    countryFilter,
    searchText,
    sortBy,
    donationSettings.featuredCampaignId,
  ]);

  const kpiStats = useMemo(() => {
    const totalRaisedUsd = approvedCampaigns.reduce((sum, c) => sum + (c.raisedUsd || 0), 0);
    const totalDonors = approvedCampaigns.reduce((sum, c) => sum + (c.donorsCount || 0), 0);
    const countries = new Set(approvedCampaigns.map((c) => c.country).filter(Boolean)).size;
    return {
      totalRaisedUsd,
      liveCount: approvedCampaigns.filter((c) => c.status === 'approved').length,
      totalDonors,
      countries,
    };
  }, [approvedCampaigns]);

  const handleToggleDonationsPage = async () => {
    if (!profile || !isAdAdmin || !isOnline) return;
    setTogglingGlobal(true);
    setFeedback(null);
    try {
      const nextEnabled = !donationSettings.donationsPageEnabled;
      await setDoc(
        doc(db, 'donationSettings', 'global'),
        {
          ...donationSettings,
          donationsPageEnabled: nextEnabled,
          updatedBy: profile.uid,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      setFeedback({
        type: 'success',
        text: `Donations Page turned ${nextEnabled ? 'ON' : 'OFF'} for the entire platform.`,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'donationSettings/global');
    } finally {
      setTogglingGlobal(false);
    }
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file, 720, 0.72);
      setCoverUrl(compressed.slice(0, 65536));
    } catch {
      setFeedback({ type: 'error', text: 'Could not process selected cover image.' });
    }
  };

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) {
      onRequireAuth();
      return;
    }
    if (!isOnline) {
      setFeedback({ type: 'error', text: 'Internet connection is required to submit a campaign.' });
      return;
    }
    if (!donationSettings.donationsPageEnabled && !isAdAdmin) {
      setFeedback({ type: 'error', text: 'Donations Page is currently turned off by Administration.' });
      return;
    }
    if (!canCreateByVerification) {
      setFeedback({ type: 'error', text: 'Only Verified Users can create a donation campaign.' });
      return;
    }
    if (!canCreateByAccess) {
      setFeedback({
        type: 'error',
        text: 'Your current user access tier does not permit creating donation pages.',
      });
      return;
    }

    const parsedGoal = Number(goalUsd);
    if (
      !Number.isFinite(parsedGoal) ||
      parsedGoal < donationSettings.minGoalUsd ||
      parsedGoal > donationSettings.maxGoalUsd
    ) {
      setFeedback({
        type: 'error',
        text: `Goal must be between ${formatMoney(donationSettings.minGoalUsd, preferredCurrency)} and ${formatMoney(donationSettings.maxGoalUsd, preferredCurrency)}.`,
      });
      return;
    }
    if (!allowWalletDonations && !allowDirectPledge) {
      setFeedback({
        type: 'error',
        text: 'Enable at least one collection mode (ShareKaroo Wallet or Direct Pledge).',
      });
      return;
    }
    const cleanCover = coverUrl.trim();
    if (cleanCover && !cleanCover.startsWith('data:image/') && !isSafeHttpUrl(cleanCover)) {
      setFeedback({ type: 'error', text: 'Provide a valid HTTPS image URL or upload a photo.' });
      return;
    }
    const cleanVideo = videoUrl.trim();
    if (cleanVideo && !isSafeHttpUrl(cleanVideo)) {
      setFeedback({ type: 'error', text: 'Video link must be a valid HTTP or HTTPS URL.' });
      return;
    }

    setCreating(true);
    setFeedback(null);
    try {
      const ref = doc(collection(db, 'donationCampaigns'));
      const autoApproved = !donationSettings.requireAdminApproval || isAdAdmin;
      const days = Number(deadlineDays);
      const deadlineMs = days > 0 ? Date.now() + days * 24 * 60 * 60 * 1000 : 0;

      await setDoc(ref, {
        ownerId: profile.uid,
        ownerUsername: profile.username,
        ownerName: profile.displayName.slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX),
        ownerAvatar: (profile.avatarUrl || '').slice(0, 65536),
        ownerVerified: Boolean(profile.verifiedIdentity || isAdAdmin),
        title: title.trim().slice(0, VALIDATION_LIMITS.DONATION_TITLE_MAX),
        tagline: tagline.trim().slice(0, VALIDATION_LIMITS.DONATION_TAGLINE_MAX),
        story: story.trim().slice(0, VALIDATION_LIMITS.DONATION_STORY_MAX),
        category,
        purposeTag: purposeTag.trim().slice(0, VALIDATION_LIMITS.DONATION_PURPOSE_MAX),
        coverUrl: (cleanCover || MARKET_ASSET_PATHS.heroArtisan).slice(0, 65536),
        videoUrl: cleanVideo.slice(0, 512),
        beneficiaryName: (beneficiaryName.trim() || profile.displayName).slice(0, 80),
        goalUsd: Number(parsedGoal.toFixed(2)),
        raisedUsd: 0,
        donorsCount: 0,
        currency: preferredCurrency,
        country: (country.trim() || profile.country).slice(0, VALIDATION_LIMITS.COUNTRY_MAX),
        locationName: (locationName.trim() || profile.cityOrVillage).slice(0, VALIDATION_LIMITS.LOCATION_MAX),
        settlementType,
        urgencyLevel,
        allowWalletDonations,
        allowDirectPledge,
        payoutNote: payoutNote.trim().slice(0, 240),
        featured: false,
        status: autoApproved ? 'approved' : 'pending_review',
        deadlineMs,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      addDoc(collection(db, 'notifications'), {
        recipientId: profile.uid,
        actorId: profile.uid,
        actorName: profile.displayName.slice(0, 64),
        type: autoApproved ? 'donation_approved' : 'donation_submitted',
        title: autoApproved
          ? `Fundraiser Live: ${title.trim().slice(0, 70)}`
          : `Fundraiser Submitted: ${title.trim().slice(0, 65)}`,
        body: autoApproved
          ? 'Your verified fundraiser is now open to receive community donations.'
          : 'Your verified donation page has been queued for Admin approval before collecting donations.',
        targetSection: 'donations',
        targetId: ref.id,
        read: false,
        createdAt: serverTimestamp(),
      }).catch(() => {});

      setTitle('');
      setTagline('');
      setStory('');
      setCoverUrl('');
      setVideoUrl('');
      setFeedback({
        type: 'success',
        text: autoApproved
          ? 'Fundraiser published live and ready for donations.'
          : 'Campaign submitted! Once an Administrator approves it, it will appear publicly and collect donations.',
      });
      setActiveTab('manage');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'donationCampaigns');
      setFeedback({
        type: 'error',
        text: 'Could not publish campaign. Verify your account status and required fields.',
      });
    } finally {
      setCreating(false);
    }
  };

  const openDonateDialog = (campaign: DonationCampaign) => {
    if (!profile) {
      onRequireAuth();
      return;
    }
    if (!donationSettings.donationsPageEnabled) {
      setFeedback({ type: 'error', text: 'Donations are currently paused by Administration.' });
      return;
    }
    if (campaign.status !== 'approved') {
      setFeedback({ type: 'error', text: 'This campaign is not currently open for donations.' });
      return;
    }
    if (!memberAccess.permissions.canDonate && !isAdAdmin) {
      setFeedback({
        type: 'error',
        text: 'Your current account permissions do not include contributing to donations.',
      });
      return;
    }
    setDonateTarget(campaign);
    setDonateMethod(campaign.allowWalletDonations ? 'wallet' : 'pledge');
    setDonateAmountUsd('25');
    setDonateAnonymous(false);
    setDonateMessage('');
  };

  const handleSubmitDonation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !donateTarget || !isOnline) return;
    const amt = Number(Number(donateAmountUsd).toFixed(2));
    if (!Number.isFinite(amt) || amt <= 0 || amt > 100000) {
      setFeedback({ type: 'error', text: 'Enter a valid contribution between $1 and $100,000 USD.' });
      return;
    }
    if (donateMethod === 'wallet') {
      if (!wallet) {
        onOpenWallet();
        return;
      }
      if (wallet.balanceUsd < amt) {
        setFeedback({
          type: 'error',
          text: `Insufficient Wallet balance (${formatMoney(wallet.balanceUsd, preferredCurrency)} available). Top up your Wallet or choose Community Pledge.`,
        });
        return;
      }
    }

    setSubmittingDonation(true);
    setFeedback(null);
    try {
      let txId = '';
      const cleanMsg = donateMessage.trim().slice(0, VALIDATION_LIMITS.DONATION_MESSAGE_MAX);

      if (donateMethod === 'wallet' && wallet) {
        if (donateTarget.ownerId === profile.uid) {
          setFeedback({ type: 'error', text: 'Organizers can record pledges, or receive wallet donations from community donors.' });
          setSubmittingDonation(false);
          return;
        }
        const txRef = doc(collection(db, 'transactions'));
        txId = txRef.id;
        await setDoc(txRef, {
          senderId: profile.uid,
          senderUsername: profile.username,
          senderName: donateAnonymous ? 'Supporter' : profile.displayName.slice(0, 64),
          recipientId: donateTarget.ownerId,
          recipientUsername: donateTarget.ownerUsername,
          recipientName: donateTarget.ownerName.slice(0, 64),
          kind: 'donation',
          amountUsd: amt,
          currency: preferredCurrency,
          campaignId: donateTarget.id,
          note: (`Donation: ${donateTarget.title.slice(0, 80)}${cleanMsg ? ` — ${cleanMsg}` : ''}`).slice(0, 240),
          status: 'pending_claim',
          createdAt: serverTimestamp(),
        });

        await updateDoc(doc(db, 'wallets', profile.uid), {
          balanceUsd: Number(Math.max(0, wallet.balanceUsd - amt).toFixed(2)),
          totalSentUsd: Number((wallet.totalSentUsd + amt).toFixed(2)),
          updatedAt: serverTimestamp(),
        });
      }

      const donationRef = doc(collection(db, 'donations'));
      await setDoc(donationRef, {
        campaignId: donateTarget.id,
        campaignTitle: donateTarget.title.slice(0, 120),
        organizerId: donateTarget.ownerId,
        organizerUsername: donateTarget.ownerUsername,
        donorId: profile.uid,
        donorUsername: profile.username,
        donorName: profile.displayName.slice(0, 64),
        amountUsd: amt,
        currency: preferredCurrency,
        paymentMethod: donateMethod,
        ...(txId ? { transactionId: txId } : {}),
        anonymous: donationSettings.allowAnonymousDonors ? donateAnonymous : false,
        ...(cleanMsg ? { message: cleanMsg } : {}),
        status: donateMethod === 'wallet' ? 'completed' : 'pledged',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await updateDoc(doc(db, 'donationCampaigns', donateTarget.id), {
        raisedUsd: Number((donateTarget.raisedUsd + amt).toFixed(2)),
        donorsCount: donateTarget.donorsCount + 1,
        updatedAt: serverTimestamp(),
      });

      if (donateTarget.ownerId !== profile.uid) {
        addDoc(collection(db, 'notifications'), {
          recipientId: donateTarget.ownerId,
          actorId: profile.uid,
          actorName: donateAnonymous ? 'Anonymous Supporter' : profile.displayName.slice(0, 64),
          type: 'donation_received',
          title: `New Donation (${formatMoney(amt, preferredCurrency)})`,
          body: `${donateAnonymous ? 'A supporter' : profile.displayName} contributed ${formatMoney(amt, preferredCurrency)} to "${donateTarget.title}".`.slice(0, 300),
          targetSection: 'donations',
          targetId: donateTarget.id,
          read: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }

      setFeedback({
        type: 'success',
        text:
          donateMethod === 'wallet'
            ? `Thank you! ${formatMoney(amt, preferredCurrency)} donated to "${donateTarget.title}".`
            : `Thank you! Community pledge of ${formatMoney(amt, preferredCurrency)} recorded for "${donateTarget.title}".`,
      });
      setDonateTarget(null);
      setDetailCampaign(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'donations');
      setFeedback({
        type: 'error',
        text: 'Unable to complete donation. Confirm campaign is still open and approved.',
      });
    } finally {
      setSubmittingDonation(false);
    }
  };

  const handleToggleOwnCampaignStatus = async (
    camp: DonationCampaign,
    nextStatus: 'paused' | 'pending_review' | 'completed'
  ) => {
    if (!profile || camp.ownerId !== profile.uid || !isOnline) return;
    try {
      await updateDoc(doc(db, 'donationCampaigns', camp.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      setFeedback({
        type: 'success',
        text: `Campaign "${camp.title}" updated to ${nextStatus.replace('_', ' ')}.`,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `donationCampaigns/${camp.id}`);
    }
  };

  const handleSendThankYou = async (record: DonationRecord) => {
    const reply = (thankReplies[record.id] || '').trim().slice(0, 300);
    if (!reply || !isOnline) return;
    setSavingThankId(record.id);
    try {
      await updateDoc(doc(db, 'donations', record.id), {
        thankYouReply: reply,
        status: 'thanked',
        updatedAt: serverTimestamp(),
      });
      setFeedback({ type: 'success', text: `Thank-you note delivered to @${record.donorUsername}.` });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `donations/${record.id}`);
    } finally {
      setSavingThankId(null);
    }
  };

  // Master OFF Gate for Non-Admin Users
  if (!donationSettings.donationsPageEnabled && !isAdAdmin) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 sm:p-10 text-center space-y-4">
        <div className="w-12 h-12 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 flex items-center justify-center mx-auto">
          <PauseCircle className="w-6 h-6 text-amber-600 dark:text-amber-400" />
        </div>
        <h1 className="text-lg font-bold text-slate-900 dark:text-white">
          Donations Hub Temporarily Paused
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
          The Donation &amp; Humanitarian Fundraising page is currently switched off by Platform Administration. New fundraisers and contributions will resume once re-enabled.
        </p>
        {donationSettings.platformNotice && (
          <div className="max-w-md mx-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-4 py-3 text-xs text-slate-700 dark:text-slate-300">
            {donationSettings.platformNotice}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Admin Master Bar if Admin views the page */}
      {isAdAdmin && (
        <section
          className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            donationSettings.donationsPageEnabled
              ? 'border-teal-300 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/30'
              : 'border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30'
          }`}
        >
          <div className="flex items-start gap-3">
            <ShieldCheck
              className={`w-5 h-5 shrink-0 mt-0.5 ${
                donationSettings.donationsPageEnabled
                  ? 'text-teal-600 dark:text-teal-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            />
            <div>
              <p className="text-xs font-bold text-slate-900 dark:text-white">
                Admin Donation Control · Page is currently{' '}
                {donationSettings.donationsPageEnabled ? 'LIVE (ON)' : 'PAUSED (OFF for Users)'}
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                {donationSettings.requireVerifiedCreator ? 'Verified creators only' : 'Open creators'}
                {' · '}
                {donationSettings.requireAdminApproval ? 'Admin approval required before collecting' : 'Auto-live'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={togglingGlobal || !isOnline}
              onClick={handleToggleDonationsPage}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold min-h-[40px] ${
                donationSettings.donationsPageEnabled
                  ? 'bg-amber-600 text-white hover:bg-amber-700'
                  : 'bg-teal-600 text-white hover:bg-teal-700'
              }`}
            >
              {donationSettings.donationsPageEnabled ? (
                <>
                  <PauseCircle className="w-3.5 h-3.5" />
                  <span>Turn Donations OFF</span>
                </>
              ) : (
                <>
                  <PlayCircle className="w-3.5 h-3.5" />
                  <span>Turn Donations ON</span>
                </>
              )}
            </button>
            {onOpenAdminDonations && (
              <button
                type="button"
                onClick={onOpenAdminDonations}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px]"
              >
                <span>Approval Queue ({campaigns.filter((c) => c.status === 'pending_review').length})</span>
              </button>
            )}
          </div>
        </section>
      )}

      {/* Header + Verified Safeguard Callout */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <HandHeart className="w-5 h-5 text-teal-600 dark:text-teal-400" />
              <h1 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
                ShareKaroo Verified Donations Hub
              </h1>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-2xl">
              Launch transparent fundraising pages for medical aid, education, disaster relief, local villages, or any meaningful cause. Only Verified organizers can submit, and every page collects funds strictly after Admin approval.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('browse')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold min-h-[40px] ${
                activeTab === 'browse'
                  ? 'bg-slate-900 dark:bg-teal-600 text-white'
                  : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              Browse Causes ({approvedCampaigns.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('create')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold min-h-[40px] ${
                activeTab === 'create'
                  ? 'bg-slate-900 dark:bg-teal-600 text-white'
                  : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Donation Page</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('manage')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold min-h-[40px] ${
                activeTab === 'manage'
                  ? 'bg-slate-900 dark:bg-teal-600 text-white'
                  : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              My Fundraisers ({ownCampaigns.length})
            </button>
          </div>
        </div>

        {donationSettings.platformNotice && (
          <div className="rounded-lg border border-teal-200 dark:border-teal-900 bg-teal-50/60 dark:bg-teal-950/30 px-3.5 py-2.5 text-xs text-teal-800 dark:text-teal-200 flex items-center gap-2">
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>{donationSettings.platformNotice}</span>
          </div>
        )}

        {/* 4 Clean Tabular KPI Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Community Raised</p>
            <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
              {formatMoney(kpiStats.totalRaisedUsd, preferredCurrency)}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Approved Causes</p>
            <p className="text-lg font-bold font-mono tabular-nums text-teal-600 dark:text-teal-400 mt-0.5">
              {kpiStats.liveCount}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Verified Contributions</p>
            <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
              {kpiStats.totalDonors}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Countries Reached</p>
            <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
              {kpiStats.countries}
            </p>
          </div>
        </div>

        {feedback && (
          <div
            className={`rounded-lg border px-3.5 py-2.5 text-xs flex items-center justify-between gap-2 ${
              feedback.type === 'success'
                ? 'border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-200'
                : 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
            }`}
          >
            <span>{feedback.text}</span>
            <button type="button" onClick={() => setFeedback(null)} aria-label="Dismiss notice">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </section>

      {/* TAB 1: BROWSE APPROVED DONATION CAUSES */}
      {activeTab === 'browse' && (
        <div className="space-y-5">
          {/* Search & Multi-Facet Filter Bar */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
              <div className="relative md:col-span-5">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Search purpose, beneficiary, organizer, or city..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-xs min-h-[40px]"
                />
              </div>
              <select
                aria-label="Filter by urgency"
                value={urgencyFilter}
                onChange={(e) => setUrgencyFilter(e.target.value as 'all' | DonationUrgencyLevel)}
                className="md:col-span-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
              >
                <option value="all">All Urgency</option>
                <option value="emergency">Emergency</option>
                <option value="urgent">Urgent</option>
                <option value="standard">Standard</option>
              </select>
              <select
                aria-label="Filter by country"
                value={countryFilter}
                onChange={(e) => setCountryFilter(e.target.value)}
                className="md:col-span-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
              >
                {availableCountries.map((c) => (
                  <option key={c} value={c}>
                    {c === 'All' ? 'All Countries' : c}
                  </option>
                ))}
              </select>
              <select
                aria-label="Sort donation campaigns"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as DonationSort)}
                className="md:col-span-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
              >
                <option value="featured">Sort: Featured &amp; Urgent</option>
                <option value="most_funded">Sort: Most Funded</option>
                <option value="closest">Sort: Closest to Goal</option>
                <option value="newest">Sort: Newest</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setSelectedCategory('All')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 min-h-[36px] border ${
                  selectedCategory === 'All'
                    ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                All Causes
              </button>
              {DONATION_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 min-h-[36px] border ${
                    selectedCategory === cat.id
                      ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <span>{cat.emoji}</span>
                  <span>{cat.label}</span>
                </button>
              ))}
            </div>
          </section>

          {filteredBrowseCampaigns.length === 0 ? (
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-3">
              <HeartHandshake className="w-8 h-8 text-teal-600 dark:text-teal-400 mx-auto" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                No Approved Fundraisers Match Right Now
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Verified members can submit a new fundraising campaign for Admin review and community support.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('create')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 min-h-[40px]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Start a Verified Campaign</span>
              </button>
            </section>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredBrowseCampaigns.map((camp) => {
                const pct = camp.goalUsd > 0 ? Math.min(100, Math.round((camp.raisedUsd / camp.goalUsd) * 100)) : 0;
                const isFeatured = camp.featured || donationSettings.featuredCampaignId === camp.id;
                const orgProfile = directoryProfiles.find((p) => p.uid === camp.ownerId);
                const orgGov = resolveMemberClassification(
                  orgProfile,
                  governance,
                  userClassifications[camp.ownerId]
                );
                const tintClass = GOVERNANCE_TINT_CLASSES[orgGov.primaryClass.colorTint];

                return (
                  <article
                    key={camp.id}
                    className={`rounded-xl border bg-white dark:bg-slate-900 overflow-hidden flex flex-col justify-between ${
                      isFeatured
                        ? 'border-teal-400 dark:border-teal-700'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div>
                      <div className="relative h-44 bg-slate-100 dark:bg-slate-950 overflow-hidden">
                        <img
                          src={camp.coverUrl || MARKET_ASSET_PATHS.heroArtisan}
                          alt={camp.title}
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            e.currentTarget.onerror = null;
                            e.currentTarget.src = MARKET_ASSET_PATHS.heroArtisan;
                          }}
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent p-3 flex items-end justify-between gap-2">
                          <span className="text-[11px] font-semibold text-white">
                            {camp.category}
                            {isFeatured ? ' · Featured' : ''}
                            {camp.urgencyLevel !== 'standard' ? ` · ${camp.urgencyLevel.toUpperCase()}` : ''}
                          </span>
                          <span className="text-[11px] font-mono tabular-nums text-teal-200">
                            {pct}% funded
                          </span>
                        </div>
                      </div>

                      <div className="p-4 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setDetailCampaign(camp)}
                            className="text-left group"
                          >
                            <h2 className="text-sm font-bold text-slate-900 dark:text-white group-hover:underline line-clamp-2">
                              {camp.title}
                            </h2>
                          </button>
                        </div>

                        <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                          {camp.tagline || camp.story}
                        </p>

                        {/* Organizer Trust Row */}
                        <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                          <button
                            type="button"
                            onClick={() => {
                              if (orgProfile) {
                                onVisitProfile(orgProfile);
                              }
                            }}
                            className="inline-flex items-center gap-1.5 min-w-0 text-left hover:underline"
                          >
                            <img
                              src={camp.ownerAvatar || HERO_ASSET_PATHS.explorerAvatar}
                              alt={camp.ownerName}
                              referrerPolicy="no-referrer"
                              className="w-5 h-5 rounded-full object-cover shrink-0"
                            />
                            <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                              {camp.ownerName}
                            </span>
                            {camp.ownerVerified && (
                              <ShieldCheck className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                            )}
                            {orgGov.badgeVisible && (
                              <span className={`font-semibold truncate ${tintClass.text}`}>
                                · {orgGov.primaryClass.emoji} {orgGov.primaryClass.label}
                              </span>
                            )}
                          </button>
                          <span className="inline-flex items-center gap-1 shrink-0">
                            <MapPin className="w-3 h-3" />
                            {camp.country}
                          </span>
                        </div>

                        {orgGov.badgeVisible && orgGov.keywords.length > 0 && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            Traits: {orgGov.keywords.slice(0, 4).join(' · ')}
                          </p>
                        )}

                        {/* Progress Meter */}
                        <div className="space-y-1.5 pt-1">
                          <div className="h-2 w-full rounded-sm bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full bg-teal-600 dark:bg-teal-500 transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <div className="flex items-baseline justify-between gap-2 text-xs font-mono tabular-nums">
                            <span className="font-bold text-slate-900 dark:text-white">
                              {formatMoney(camp.raisedUsd, preferredCurrency)} raised
                            </span>
                            <span className="text-slate-500 dark:text-slate-400">
                              Goal {formatMoney(camp.goalUsd, preferredCurrency)} · {camp.donorsCount} donors
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setDetailCampaign(camp)}
                        className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px]"
                      >
                        Read Story
                      </button>
                      {camp.status === 'approved' ? (
                        <button
                          type="button"
                          onClick={() => openDonateDialog(camp)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 min-h-[40px]"
                        >
                          <HandHeart className="w-3.5 h-3.5" />
                          <span>Donate Now</span>
                        </button>
                      ) : (
                        <span className="flex-1 text-center text-xs font-semibold text-teal-700 dark:text-teal-300">
                          Goal Completed
                        </span>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: CREATE VERIFIED DONATION PAGE */}
      {activeTab === 'create' && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
          {!profile ? (
            <div className="text-center py-8 space-y-3">
              <Lock className="w-8 h-8 text-teal-600 mx-auto" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Sign In With a Verified Account
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Only Verified Users can create a donation campaign, and Administration must approve each fundraiser before it opens to donors.
              </p>
              <button
                type="button"
                onClick={onRequireAuth}
                className="px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 min-h-[40px]"
              >
                Sign In to Continue
              </button>
            </div>
          ) : !canCreateCampaign ? (
            <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-6 space-y-3">
              <div className="flex items-start gap-3">
                <ShieldAlert className="w-6 h-6 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1.5">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    {!canCreateByVerification
                      ? 'Verified Identity Required to Launch a Donation Page'
                      : 'Donation Creation Restricted by Admin Feature Access'}
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    {!canCreateByVerification
                      ? 'To protect donors worldwide, ShareKaroo allows only Verified Users to submit fundraising campaigns. Complete AI Identity Verification (or request Admin verification) and return here.'
                      : `Your assigned classification (${memberAccess.primaryClass.label}) or custom access profile currently has "Create Donation Campaigns" turned off by Administration.`}
                  </p>
                  {!canCreateByVerification && (
                    <button
                      type="button"
                      onClick={onOpenSecurity}
                      className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 min-h-[40px]"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      <span>Verify Identity Now</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <form onSubmit={handleCreateCampaign} className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Launch a Verified Fundraising Campaign
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {donationSettings.requireAdminApproval && !isAdAdmin
                      ? 'Your campaign enters the Admin Approval Queue after submission and starts collecting once approved.'
                      : 'Campaigns created by Admins publish immediately.'}
                  </p>
                </div>
                <span className="text-xs font-semibold text-teal-600 dark:text-teal-400 inline-flex items-center gap-1">
                  <ShieldCheck className="w-4 h-4" />
                  Verified Organizer Ready
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Fundraiser Title *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={VALIDATION_LIMITS.DONATION_TITLE_MAX}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Clean Solar Water Well for Kumarakom Families"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Short Tagline
                  </label>
                  <input
                    type="text"
                    maxLength={VALIDATION_LIMITS.DONATION_TAGLINE_MAX}
                    value={tagline}
                    onChange={(e) => setTagline(e.target.value)}
                    placeholder="One-sentence summary of the urgent need"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Specific Purpose Tag *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={VALIDATION_LIMITS.DONATION_PURPOSE_MAX}
                    value={purposeTag}
                    onChange={(e) => setPurposeTag(e.target.value)}
                    placeholder="e.g., Surgery Aid, School Lab, Flood Relief, Business Restart"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Cause Category *
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
                  >
                    {DONATION_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.emoji} {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Beneficiary Name / Recipient *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={beneficiaryName}
                    onChange={(e) => setBeneficiaryName(e.target.value)}
                    placeholder={profile.displayName}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Target Goal (USD Base) *
                  </label>
                  <input
                    type="number"
                    required
                    min={donationSettings.minGoalUsd}
                    max={donationSettings.maxGoalUsd}
                    step="1"
                    value={goalUsd}
                    onChange={(e) => setGoalUsd(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono tabular-nums min-h-[40px]"
                  />
                  {Number(goalUsd) > 0 && preferredCurrency !== 'USD' && (
                    <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
                      ≈ {formatMoney(Number(goalUsd), preferredCurrency)}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Urgency Level
                  </label>
                  <select
                    value={urgencyLevel}
                    onChange={(e) => setUrgencyLevel(e.target.value as DonationUrgencyLevel)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
                  >
                    <option value="standard">Standard Fundraiser</option>
                    <option value="urgent">Urgent (Time-Sensitive)</option>
                    <option value="emergency">Emergency Relief</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Country *
                  </label>
                  <select
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
                  >
                    {ALL_COUNTRIES_LIST.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    City / Island / Village *
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={locationName}
                      onChange={(e) => setLocationName(e.target.value)}
                      className="flex-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
                    />
                    <select
                      value={settlementType}
                      onChange={(e) => setSettlementType(e.target.value as SettlementType)}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs min-h-[40px]"
                    >
                      <option value="city">City</option>
                      <option value="island">Island</option>
                      <option value="village">Village</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Campaign Duration
                  </label>
                  <select
                    value={deadlineDays}
                    onChange={(e) => setDeadlineDays(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
                  >
                    <option value="7">7 Days</option>
                    <option value="14">14 Days</option>
                    <option value="30">30 Days</option>
                    <option value="60">60 Days</option>
                    <option value="90">90 Days</option>
                    <option value="0">Open / No Expiry</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Cover Photo (Upload or URL)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="url"
                      value={coverUrl.startsWith('data:image/') ? '' : coverUrl}
                      onChange={(e) => setCoverUrl(e.target.value)}
                      placeholder="https://... or upload photo"
                      className="flex-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
                    />
                    <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px]">
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>Upload</span>
                      <input type="file" accept="image/*" onChange={handleCoverUpload} className="hidden" />
                    </label>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Optional Video Appeal URL (HTTPS)
                  </label>
                  <input
                    type="url"
                    maxLength={512}
                    value={videoUrl}
                    onChange={(e) => setVideoUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Fund Allocation &amp; Transparency Note
                  </label>
                  <input
                    type="text"
                    maxLength={240}
                    value={payoutNote}
                    onChange={(e) => setPayoutNote(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Full Story &amp; Breakdown *
                  </label>
                  <textarea
                    required
                    minLength={10}
                    maxLength={VALIDATION_LIMITS.DONATION_STORY_MAX}
                    rows={5}
                    value={story}
                    onChange={(e) => setStory(e.target.value)}
                    placeholder="Explain who is helped, exact cost breakdown, timeline, and how donors will receive progress updates..."
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowWalletDonations}
                    onChange={(e) => setAllowWalletDonations(e.target.checked)}
                    className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                  />
                  <span>Accept Instant Wallet Transfers</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowDirectPledge}
                    onChange={(e) => setAllowDirectPledge(e.target.checked)}
                    className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                  />
                  <span>Accept Direct Community Pledges</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setActiveTab('browse')}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold min-h-[40px]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating || !isOnline}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-50 min-h-[42px]"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{creating ? 'Submitting...' : 'Submit for Approval & Launch'}</span>
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      {/* TAB 3: MY FUNDRAISERS & INCOMING / GIVEN DONATIONS */}
      {activeTab === 'manage' && (
        <div className="space-y-5">
          {!profile ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Sign in to manage your fundraising campaigns and track donations.
              </p>
            </div>
          ) : (
            <>
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                      My Fundraising Campaigns ({ownCampaigns.length})
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Only approved pages collect donations. Claim instant wallet contributions directly in your ShareKaroo Wallet.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenWallet}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold min-h-[38px]"
                  >
                    <Wallet className="w-3.5 h-3.5 text-teal-600" />
                    <span>Open Wallet Payouts</span>
                  </button>
                </div>

                {ownCampaigns.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
                    You have not created any donation campaigns yet.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {ownCampaigns.map((camp) => (
                      <div
                        key={camp.id}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {camp.title}
                            </h3>
                            <span
                              className={`text-[11px] font-semibold capitalize ${
                                camp.status === 'approved'
                                  ? 'text-teal-600 dark:text-teal-400'
                                  : camp.status === 'pending_review'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : camp.status === 'completed'
                                  ? 'text-indigo-600 dark:text-indigo-400'
                                  : camp.status === 'rejected'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-slate-500'
                              }`}
                            >
                              {camp.status.replace('_', ' ')}
                            </span>
                          </div>
                          <p className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {formatMoney(camp.raisedUsd, preferredCurrency)} raised of{' '}
                            {formatMoney(camp.goalUsd, preferredCurrency)} · {camp.donorsCount} donors
                          </p>
                          {camp.adminNote && (
                            <p className="text-[11px] text-amber-700 dark:text-amber-300">
                              Admin Note: {camp.adminNote}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {camp.status === 'approved' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleToggleOwnCampaignStatus(camp, 'paused')}
                                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold min-h-[36px]"
                              >
                                Pause
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleOwnCampaignStatus(camp, 'completed')}
                                className="px-3 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold min-h-[36px]"
                              >
                                Mark Completed
                              </button>
                            </>
                          )}
                          {camp.status === 'paused' && (
                            <button
                              type="button"
                              onClick={() => handleToggleOwnCampaignStatus(camp, 'pending_review')}
                              className="px-3 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold min-h-[36px]"
                            >
                              Resubmit for Review
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Incoming Donor Ledger with Organizer Thank-You Tool */}
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Received Contributions ({ownIncomingDonations.length})
                </h2>
                {ownIncomingDonations.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No contributions received yet.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {ownIncomingDonations.map((rec) => (
                      <div key={rec.id} className="py-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                              {rec.anonymous ? 'Anonymous Supporter' : `${rec.donorName} (@${rec.donorUsername})`}
                              {' · '}
                              <span className="font-normal text-slate-500">{rec.campaignTitle}</span>
                            </p>
                            {rec.message && (
                              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                                &ldquo;{rec.message}&rdquo;
                              </p>
                            )}
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-xs font-bold font-mono tabular-nums text-teal-600 dark:text-teal-400">
                              +{formatMoney(rec.amountUsd, preferredCurrency)}
                            </p>
                            <p className="text-[10px] text-slate-400 capitalize">
                              {rec.paymentMethod} · {rec.status}
                            </p>
                          </div>
                        </div>

                        {rec.thankYouReply ? (
                          <p className="text-[11px] text-teal-700 dark:text-teal-300">
                            Your Thank-You: &ldquo;{rec.thankYouReply}&rdquo;
                          </p>
                        ) : (
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              maxLength={300}
                              value={thankReplies[rec.id] || ''}
                              onChange={(e) =>
                                setThankReplies((prev) => ({ ...prev, [rec.id]: e.target.value }))
                              }
                              placeholder="Send a public thank-you note to this donor..."
                              className="flex-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs min-h-[36px]"
                            />
                            <button
                              type="button"
                              disabled={savingThankId === rec.id || !(thankReplies[rec.id] || '').trim()}
                              onClick={() => handleSendThankYou(rec)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold disabled:opacity-40 min-h-[36px]"
                            >
                              <Send className="w-3 h-3" />
                              <span>Thank</span>
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* My Given Donations */}
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  My Contributions History ({ownGivenDonations.length})
                </h2>
                {ownGivenDonations.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    You have not made any donations yet.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {ownGivenDonations.map((rec) => (
                      <div key={rec.id} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {rec.campaignTitle}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            @{rec.organizerUsername} · {formatCompactTime(rec.createdAt) || 'Just now'}
                            {rec.thankYouReply ? ` · Organizer replied: "${rec.thankYouReply}"` : ''}
                          </p>
                        </div>
                        <span className="text-xs font-bold font-mono tabular-nums text-slate-900 dark:text-white shrink-0">
                          {formatMoney(rec.amountUsd, preferredCurrency)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      )}

      {/* Campaign Story & Donor Wall Modal */}
      <AnimatePresence>
        {detailCampaign && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl max-h-[90vh] overflow-y-auto"
            >
              <div className="relative h-56 bg-slate-100 dark:bg-slate-950">
                <img
                  src={detailCampaign.coverUrl || MARKET_ASSET_PATHS.heroArtisan}
                  alt={detailCampaign.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => setDetailCampaign(null)}
                  aria-label="Close fundraiser details"
                  className="absolute top-3 right-3 p-2 rounded-lg bg-black/60 text-white hover:bg-black/80"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 sm:p-6 space-y-4">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-teal-600 dark:text-teal-400">
                    {detailCampaign.category} · {detailCampaign.purposeTag} · {detailCampaign.country}
                  </p>
                  <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                    {detailCampaign.title}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Beneficiary: <span className="font-semibold text-slate-800 dark:text-slate-200">{detailCampaign.beneficiaryName}</span>
                    {' · '}Organized by @{detailCampaign.ownerUsername}
                    {detailCampaign.ownerVerified ? ' (Verified)' : ''}
                  </p>
                </div>

                {/* Progress Summary */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-2">
                  <div className="flex items-baseline justify-between gap-2 font-mono tabular-nums">
                    <span className="text-lg font-extrabold text-slate-900 dark:text-white">
                      {formatMoney(detailCampaign.raisedUsd, preferredCurrency)} raised
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Goal: {formatMoney(detailCampaign.goalUsd, preferredCurrency)} · {detailCampaign.donorsCount} supporters
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-sm bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-teal-600"
                      style={{
                        width: `${
                          detailCampaign.goalUsd > 0
                            ? Math.min(100, Math.round((detailCampaign.raisedUsd / detailCampaign.goalUsd) * 100))
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                  {detailCampaign.payoutNote && (
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                      Transparency: {detailCampaign.payoutNote}
                    </p>
                  )}
                </div>

                <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                  {detailCampaign.story}
                </p>

                {isSafeHttpUrl(detailCampaign.videoUrl) && (
                  <a
                    href={detailCampaign.videoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-600 dark:text-teal-400 hover:underline"
                  >
                    <Film className="w-4 h-4" />
                    <span>Watch Campaign Video Appeal</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}

                {/* Recent Supporters Wall */}
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                    Recent Supporters
                  </h3>
                  {donations.filter((d) => d.campaignId === detailCampaign.id).length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Be the first verified supporter to contribute to this cause.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-48 overflow-y-auto">
                      {donations
                        .filter((d) => d.campaignId === detailCampaign.id)
                        .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt))
                        .slice(0, 12)
                        .map((d) => (
                          <div
                            key={d.id}
                            className="rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-2.5 flex items-start justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                                {d.anonymous ? 'Anonymous Supporter' : d.donorName}
                              </p>
                              {d.message && (
                                <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                                  &ldquo;{d.message}&rdquo;
                                </p>
                              )}
                            </div>
                            <span className="text-xs font-bold font-mono tabular-nums text-teal-600 dark:text-teal-400 shrink-0">
                              {formatMoney(d.amountUsd, preferredCurrency)}
                            </span>
                          </div>
                        ))}
                    </div>
                  )}
                </div>

                {detailCampaign.status === 'approved' && (
                  <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => openDonateDialog(detailCampaign)}
                      className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 min-h-[42px]"
                    >
                      <HandHeart className="w-4 h-4" />
                      <span>Contribute to This Cause</span>
                    </button>
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Donate Contribution Modal */}
      <AnimatePresence>
        {donateTarget && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
          >
            <motion.form
              onSubmit={handleSubmitDonation}
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <HandHeart className="w-5 h-5 text-teal-600 shrink-0" />
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    Support: {donateTarget.title}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setDonateTarget(null)}
                  aria-label="Close donate dialog"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {[5, 15, 25, 50, 100, 250].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setDonateAmountUsd(String(preset))}
                    className={`py-2 rounded-lg border text-xs font-bold font-mono tabular-nums min-h-[40px] ${
                      Number(donateAmountUsd) === preset
                        ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300'
                        : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {formatMoney(preset, preferredCurrency)}
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Contribution Amount (USD Base)
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  max={100000}
                  step="0.01"
                  value={donateAmountUsd}
                  onChange={(e) => setDonateAmountUsd(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums min-h-[42px]"
                />
                {preferredCurrency !== 'USD' && Number(donateAmountUsd) > 0 && (
                  <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
                    ≈ {formatMoney(Number(donateAmountUsd), preferredCurrency)}
                  </p>
                )}
              </div>

              {/* Payment Method */}
              <div className="grid grid-cols-2 gap-2">
                {donateTarget.allowWalletDonations && (
                  <button
                    type="button"
                    onClick={() => setDonateMethod('wallet')}
                    className={`p-2.5 rounded-lg border text-left text-xs ${
                      donateMethod === 'wallet'
                        ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/40'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <p className="font-bold text-slate-900 dark:text-white">ShareKaroo Wallet</p>
                    <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                      Bal: {wallet ? formatMoney(wallet.balanceUsd, preferredCurrency) : '$0'}
                    </p>
                  </button>
                )}
                {donateTarget.allowDirectPledge && (
                  <button
                    type="button"
                    onClick={() => setDonateMethod('pledge')}
                    className={`p-2.5 rounded-lg border text-left text-xs ${
                      donateMethod === 'pledge'
                        ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/40'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <p className="font-bold text-slate-900 dark:text-white">Community Pledge</p>
                    <p className="text-[11px] text-slate-500">Direct commitment</p>
                  </button>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Encouragement Message (Optional)
                </label>
                <input
                  type="text"
                  maxLength={VALIDATION_LIMITS.DONATION_MESSAGE_MAX}
                  value={donateMessage}
                  onChange={(e) => setDonateMessage(e.target.value)}
                  placeholder="Share words of hope & support..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
                />
              </div>

              {donationSettings.allowAnonymousDonors && (
                <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={donateAnonymous}
                    onChange={(e) => setDonateAnonymous(e.target.checked)}
                    className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                  />
                  <span>Donate anonymously on the public supporters wall</span>
                </label>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setDonateTarget(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold min-h-[40px]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingDonation || !isOnline}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-50 min-h-[42px]"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {submittingDonation
                      ? 'Processing...'
                      : `Confirm ${formatMoney(Number(donateAmountUsd) || 0, preferredCurrency)}`}
                  </span>
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
