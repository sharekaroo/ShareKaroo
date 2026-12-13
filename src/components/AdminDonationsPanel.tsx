import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Download,
  ExternalLink,
  HandHeart,
  PauseCircle,
  PlayCircle,
  Search,
  ShieldCheck,
  Star,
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
import { formatCompactTime, getTimestampMillis } from '../lib/presence';
import { isSafeHttpUrl } from '../lib/imageUtils';
import { formatMoney, MARKET_ASSET_PATHS } from '../data/globalLocations';
import {
  DonationCampaign,
  DonationCampaignStatus,
  DonationRecord,
  DonationSettings,
  PublicProfile,
} from '../types/sharekaroo';

interface AdminDonationsPanelProps {
  profile: PublicProfile | null;
  isPrimaryAdmin: boolean;
  isAdAdmin: boolean;
  donationSettings: DonationSettings;
  campaigns: DonationCampaign[];
  donations: DonationRecord[];
  preferredCurrency: string;
  isOnline: boolean;
  onFeedback: (msg: { type: 'success' | 'error'; text: string }) => void;
  onOpenDonationsPage?: () => void;
}

const escapeCsv = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;

export const AdminDonationsPanel: React.FC<AdminDonationsPanelProps> = ({
  profile,
  isPrimaryAdmin,
  isAdAdmin,
  donationSettings,
  campaigns,
  donations,
  preferredCurrency,
  isOnline,
  onFeedback,
  onOpenDonationsPage,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | DonationCampaignStatus>('all');
  const [savingSettings, setSavingSettings] = useState(false);
  const [moderatingId, setModeratingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [notesMap, setNotesMap] = useState<Record<string, string>>({});
  const [minGoalDraft, setMinGoalDraft] = useState<string>(String(donationSettings.minGoalUsd || 25));
  const [maxGoalDraft, setMaxGoalDraft] = useState<string>(String(donationSettings.maxGoalUsd || 5000000));
  const [noticeDraft, setNoticeDraft] = useState<string>(donationSettings.platformNotice || '');

  const stats = useMemo(() => {
    const pending = campaigns.filter((c) => c.status === 'pending_review').length;
    const approved = campaigns.filter((c) => c.status === 'approved').length;
    const totalRaisedUsd = campaigns.reduce((s, c) => s + (c.raisedUsd || 0), 0);
    return { pending, approved, totalRaisedUsd };
  }, [campaigns]);

  const filteredCampaigns = useMemo(() => {
    const q = search.trim().toLowerCase();
    return campaigns
      .filter((c) => {
        if (statusFilter !== 'all' && c.status !== statusFilter) return false;
        if (q) {
          const hay = `${c.title} ${c.purposeTag} ${c.beneficiaryName} ${c.ownerName} ${c.ownerUsername} ${c.country}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.status === 'pending_review' && b.status !== 'pending_review') return -1;
        if (b.status === 'pending_review' && a.status !== 'pending_review') return 1;
        return getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt);
      });
  }, [campaigns, statusFilter, search]);

  const recentDonations = useMemo(
    () =>
      [...donations]
        .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt))
        .slice(0, 25),
    [donations]
  );

  const saveSettings = async (patch: Partial<DonationSettings>, msg: string) => {
    if (!profile || !isAdAdmin || !isOnline) return;
    setSavingSettings(true);
    try {
      const nextMin = Math.max(1, Math.min(100000, Number(patch.minGoalUsd ?? donationSettings.minGoalUsd) || 25));
      const nextMax = Math.max(nextMin, Math.min(50000000, Number(patch.maxGoalUsd ?? donationSettings.maxGoalUsd) || 5000000));
      await setDoc(
        doc(db, 'donationSettings', 'global'),
        {
          donationsPageEnabled: patch.donationsPageEnabled ?? donationSettings.donationsPageEnabled,
          requireVerifiedCreator: patch.requireVerifiedCreator ?? donationSettings.requireVerifiedCreator,
          requireAdminApproval: patch.requireAdminApproval ?? donationSettings.requireAdminApproval,
          allowAnonymousDonors: patch.allowAnonymousDonors ?? donationSettings.allowAnonymousDonors,
          minGoalUsd: nextMin,
          maxGoalUsd: nextMax,
          featuredCampaignId: patch.featuredCampaignId ?? donationSettings.featuredCampaignId ?? '',
          platformNotice: (patch.platformNotice ?? donationSettings.platformNotice ?? '').slice(0, 300),
          updatedBy: profile.uid,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      onFeedback({ type: 'success', text: msg });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'donationSettings/global');
      onFeedback({ type: 'error', text: 'Unable to update donation governance settings.' });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleModerate = async (
    camp: DonationCampaign,
    nextStatus: DonationCampaignStatus,
    featuredOverride?: boolean
  ) => {
    if (!profile || !isAdAdmin || !isOnline) return;
    setModeratingId(camp.id);
    const note = (notesMap[camp.id] ?? camp.adminNote ?? '').trim().slice(0, 300);
    try {
      await updateDoc(doc(db, 'donationCampaigns', camp.id), {
        status: nextStatus,
        adminNote: note,
        featured: featuredOverride ?? camp.featured,
        updatedAt: serverTimestamp(),
      });

      if (camp.ownerId !== profile.uid && (nextStatus === 'approved' || nextStatus === 'rejected')) {
        addDoc(collection(db, 'notifications'), {
          recipientId: camp.ownerId,
          actorId: profile.uid,
          actorName: profile.displayName.slice(0, 64),
          type: nextStatus === 'approved' ? 'donation_approved' : 'donation_rejected',
          title:
            nextStatus === 'approved'
              ? `Donation Page Approved: ${camp.title.slice(0, 65)}`
              : `Donation Review Update: ${camp.title.slice(0, 65)}`,
          body: (
            note ||
            (nextStatus === 'approved'
              ? 'Your verified fundraiser is now live and collecting donations.'
              : 'Your fundraiser requires edits before Admin approval.')
          ).slice(0, 300),
          targetSection: 'donations',
          targetId: camp.id,
          read: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }

      onFeedback({
        type: 'success',
        text: `Fundraiser "${camp.title}" updated to ${nextStatus.replace('_', ' ')}.`,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `donationCampaigns/${camp.id}`);
    } finally {
      setModeratingId(null);
    }
  };

  const handleToggleFeatured = async (camp: DonationCampaign) => {
    if (!profile || !isAdAdmin || !isOnline) return;
    setModeratingId(camp.id);
    try {
      const nextFeat = !camp.featured;
      await updateDoc(doc(db, 'donationCampaigns', camp.id), {
        featured: nextFeat,
        updatedAt: serverTimestamp(),
      });
      onFeedback({
        type: 'success',
        text: `${camp.title} ${nextFeat ? 'pinned as Featured Cause' : 'removed from Featured'}.`,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `donationCampaigns/${camp.id}`);
    } finally {
      setModeratingId(null);
    }
  };

  const handleDeleteCampaign = async (camp: DonationCampaign) => {
    if (!isAdAdmin || !isOnline) return;
    try {
      await deleteDoc(doc(db, 'donationCampaigns', camp.id));
      setConfirmDeleteId(null);
      onFeedback({ type: 'success', text: `Deleted fundraiser "${camp.title}".` });
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `donationCampaigns/${camp.id}`);
    }
  };

  const exportCsv = () => {
    const headers = [
      'ID',
      'Title',
      'Category',
      'Purpose',
      'OrganizerUsername',
      'VerifiedCreator',
      'Status',
      'RaisedUSD',
      'GoalUSD',
      'Donors',
      'Country',
    ];
    const rows = campaigns.map((c) => [
      c.id,
      c.title,
      c.category,
      c.purposeTag,
      c.ownerUsername,
      c.ownerVerified ? 'Yes' : 'No',
      c.status,
      c.raisedUsd,
      c.goalUsd,
      c.donorsCount,
      c.country,
    ]);
    const lines = [headers.map(escapeCsv).join(','), ...rows.map((r) => r.map(escapeCsv).join(','))];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sharekaroo-donations-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Master ON/OFF Switch & Policy Controls */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <HandHeart className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              <span>Donations Page Master Control &amp; Policy</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Turn the public Donations page ON or OFF globally, enforce Verified creator rules, and review campaigns before they collect donations.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={savingSettings || !isOnline}
              onClick={() =>
                saveSettings(
                  { donationsPageEnabled: !donationSettings.donationsPageEnabled },
                  `Donations Page turned ${!donationSettings.donationsPageEnabled ? 'ON' : 'OFF'} globally.`
                )
              }
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold min-h-[40px] ${
                donationSettings.donationsPageEnabled
                  ? 'bg-teal-600 text-white hover:bg-teal-700'
                  : 'bg-amber-600 text-white hover:bg-amber-700'
              }`}
            >
              {donationSettings.donationsPageEnabled ? (
                <>
                  <PlayCircle className="w-4 h-4" />
                  <span>Page Status: ON (Click to Turn OFF)</span>
                </>
              ) : (
                <>
                  <PauseCircle className="w-4 h-4" />
                  <span>Page Status: OFF (Click to Turn ON)</span>
                </>
              )}
            </button>
            {onOpenDonationsPage && (
              <button
                type="button"
                onClick={onOpenDonationsPage}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold min-h-[40px]"
              >
                Open Donations View
              </button>
            )}
          </div>
        </div>

        {/* Governance Rule Toggles */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {(
            [
              ['requireVerifiedCreator', 'Verified Users Only', 'Only ID-verified members may submit donation campaigns'],
              ['requireAdminApproval', 'Admin Approval Required', 'Campaigns cannot collect until approved by Admin'],
              ['allowAnonymousDonors', 'Anonymous Donors Allowed', 'Donors can hide their name on the public wall'],
            ] as const
          ).map(([key, label, desc]) => {
            const val = donationSettings[key];
            return (
              <div
                key={key}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">{label}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{desc}</p>
                </div>
                <button
                  type="button"
                  disabled={savingSettings}
                  onClick={() => saveSettings({ [key]: !val }, `${label} updated.`)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 min-h-[36px] ${
                    val
                      ? 'bg-teal-600 text-white'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {val ? 'ON' : 'OFF'}
                </button>
              </div>
            );
          })}
        </div>

        {/* Min/Max Goal + Platform Notice */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end pt-1">
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Min Goal (USD)
            </label>
            <input
              type="number"
              min={1}
              max={100000}
              value={minGoalDraft}
              onChange={(e) => setMinGoalDraft(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono tabular-nums min-h-[38px]"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Max Goal (USD)
            </label>
            <input
              type="number"
              min={25}
              max={50000000}
              value={maxGoalDraft}
              onChange={(e) => setMaxGoalDraft(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono tabular-nums min-h-[38px]"
            />
          </div>
          <div className="sm:col-span-5">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Global Donations Banner Notice (Optional)
            </label>
            <input
              type="text"
              maxLength={300}
              value={noticeDraft}
              onChange={(e) => setNoticeDraft(e.target.value)}
              placeholder="e.g., Relief grants matched or maintenance notice..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[38px]"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="button"
              disabled={savingSettings}
              onClick={() =>
                saveSettings(
                  {
                    minGoalUsd: Number(minGoalDraft) || 25,
                    maxGoalUsd: Number(maxGoalDraft) || 5000000,
                    platformNotice: noticeDraft.trim(),
                  },
                  'Donation policy thresholds & banner saved.'
                )
              }
              className="w-full px-3 py-2 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold min-h-[38px]"
            >
              Save Policy
            </button>
          </div>
        </div>
      </section>

      {/* Campaign Approval Queue */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Fundraising Approval Queue ({stats.pending} pending · {stats.approved} live ·{' '}
              {formatMoney(stats.totalRaisedUsd, preferredCurrency)} raised)
            </h2>
            {!isPrimaryAdmin && (
              <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-0.5">
                Delegated moderators see live/own campaigns; Primary Admin sees all pending submissions network-wide.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold min-h-[38px]"
          >
            <Download className="w-3.5 h-3.5 text-teal-600" />
            <span>Export Fundraisers CSV</span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search fundraisers by title, beneficiary, organizer, purpose, or country..."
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
                ['completed', 'Completed'],
                ['rejected', 'Rejected'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setStatusFilter(k)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold min-h-[36px] ${
                  statusFilter === k
                    ? 'bg-slate-900 dark:bg-teal-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-950 text-slate-600 dark:text-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filteredCampaigns.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
            No donation campaigns match this filter.
          </p>
        ) : (
          <div className="space-y-3">
            {filteredCampaigns.map((camp) => {
              const busy = moderatingId === camp.id;
              return (
                <div
                  key={camp.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <img
                        src={camp.coverUrl || MARKET_ASSET_PATHS.heroArtisan}
                        alt={camp.title}
                        referrerPolicy="no-referrer"
                        className="w-16 h-14 rounded-lg object-cover border border-slate-200 dark:border-slate-800 shrink-0"
                      />
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                            {camp.title}
                          </h3>
                          <span
                            className={`text-xs font-semibold capitalize ${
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
                          {camp.featured && (
                            <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                              · Featured
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          @{camp.ownerUsername}
                          {camp.ownerVerified ? ' (Verified ID)' : ' (Unverified)'} · {camp.category} ·{' '}
                          {camp.purposeTag} · Beneficiary: {camp.beneficiaryName} · {camp.country}
                        </p>
                        <p className="text-xs text-slate-700 dark:text-slate-300 line-clamp-2 pt-0.5">
                          {camp.story}
                        </p>
                        {isSafeHttpUrl(camp.videoUrl) && (
                          <a
                            href={camp.videoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-teal-600 dark:text-teal-400 hover:underline pt-0.5"
                          >
                            <span>Inspect Video Appeal</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </div>

                    <div className="text-right shrink-0 font-mono tabular-nums text-xs">
                      <p className="font-bold text-slate-900 dark:text-white">
                        {formatMoney(camp.raisedUsd, preferredCurrency)} /{' '}
                        {formatMoney(camp.goalUsd, preferredCurrency)}
                      </p>
                      <p className="text-[11px] text-slate-500">{camp.donorsCount} donors</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      type="text"
                      maxLength={300}
                      value={notesMap[camp.id] ?? camp.adminNote ?? ''}
                      onChange={(e) =>
                        setNotesMap((prev) => ({ ...prev, [camp.id]: e.target.value }))
                      }
                      placeholder="Optional Admin review note sent to organizer..."
                      className="flex-1 min-w-[200px] rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs min-h-[38px]"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleModerate(camp, 'approved')}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-40"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Approve</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleToggleFeatured(camp)}
                      className={`inline-flex items-center gap-1 px-3 py-2 rounded-lg border text-xs font-semibold ${
                        camp.featured
                          ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <Star className="w-3.5 h-3.5" />
                      <span>{camp.featured ? 'Featured' : 'Feature'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleModerate(camp, 'paused')}
                      className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                    >
                      Pause
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleModerate(camp, 'rejected')}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-40"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Reject</span>
                    </button>

                    {confirmDeleteId === camp.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDeleteCampaign(camp)}
                          className="px-2.5 py-2 rounded-lg bg-rose-700 text-white text-xs font-semibold"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(camp.id)}
                        aria-label={`Delete fundraiser ${camp.title}`}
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

      {/* Donations Contribution Ledger */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">
          Recent Contributions Ledger ({recentDonations.length})
        </h2>
        {recentDonations.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">No donations logged yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                  <th className="py-2 pr-3 font-semibold">Campaign</th>
                  <th className="py-2 px-3 font-semibold">Donor</th>
                  <th className="py-2 px-3 font-semibold">Organizer</th>
                  <th className="py-2 px-3 font-semibold">Method</th>
                  <th className="py-2 px-3 font-semibold">When</th>
                  <th className="py-2 pl-3 font-semibold text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {recentDonations.map((d) => (
                  <tr key={d.id}>
                    <td className="py-2.5 pr-3 font-semibold text-slate-900 dark:text-slate-100 max-w-[180px] truncate">
                      {d.campaignTitle}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                      {d.anonymous ? 'Anonymous' : `@${d.donorUsername}`}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                      @{d.organizerUsername}
                    </td>
                    <td className="py-2.5 px-3 capitalize text-slate-500">
                      {d.paymentMethod}
                    </td>
                    <td className="py-2.5 px-3 text-slate-500">
                      {formatCompactTime(d.createdAt) || 'Just now'}
                    </td>
                    <td className="py-2.5 pl-3 text-right font-mono tabular-nums font-bold text-teal-600 dark:text-teal-400">
                      {formatMoney(d.amountUsd, preferredCurrency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
