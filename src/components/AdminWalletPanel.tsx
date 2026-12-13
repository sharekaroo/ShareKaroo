import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeftRight,
  ArrowRight,
  Ban,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  EyeOff,
  Landmark,
  Lock,
  MoreHorizontal,
  PiggyBank,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatMoney, HERO_ASSET_PATHS } from '../data/globalLocations';
import { formatFullDateTime, getDateKey, getTimestampMillis } from '../lib/presence';
import { maskCounterpartyText } from '../lib/walletPrivacy';
import {
  ADMIN_PRIMARY_EMAIL,
  ADMIN_TREASURY_TARGET_USD,
  DEFAULT_TEAM_WALLET_RIGHTS,
  PublicProfile,
  TeamWalletRights,
  WalletAccount,
  WalletAccountStatus,
  WalletApprovalOverride,
  WalletGlobalSettings,
  WalletTransaction,
  WalletUserPermission,
} from '../types/sharekaroo';

interface AdminWalletPanelProps {
  profile: PublicProfile | null;
  isPrimaryAdmin: boolean;
  adminWallet: WalletAccount | null;
  walletSettings: WalletGlobalSettings;
  allWallets: Record<string, WalletAccount>;
  allTransactions: WalletTransaction[];
  walletPermissions: Record<string, WalletUserPermission>;
  ownWalletPermission: WalletUserPermission | null;
  directoryProfiles: PublicProfile[];
  preferredCurrency: string;
  hideBalance: boolean;
  onToggleHideBalance: () => void;
  isOnline: boolean;
  onFeedback: (msg: { type: 'success' | 'error'; text: string } | null) => void;
  onVisitProfile: (target: PublicProfile) => void;
}

type AdminWalletSubTab = 'treasury' | 'approvals' | 'ledger' | 'users' | 'team_rights';

const MASK = '••••••••';

const STATUS_LABELS: Record<WalletAccountStatus, string> = {
  active: 'Active',
  restricted: 'Restricted',
  blocked: 'Blocked',
  banned: 'Banned',
};

export const AdminWalletPanel: React.FC<AdminWalletPanelProps> = ({
  profile,
  isPrimaryAdmin,
  adminWallet,
  walletSettings,
  allWallets,
  allTransactions,
  walletPermissions,
  ownWalletPermission,
  directoryProfiles,
  preferredCurrency,
  hideBalance,
  onToggleHideBalance,
  isOnline,
  onFeedback,
  onVisitProfile,
}) => {
  const [subTab, setSubTab] = useState<AdminWalletSubTab>('treasury');

  // Privacy & Navigation UI State
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [stealthAudit, setStealthAudit] = useState(false);
  const [hideAdminCurrent, setHideAdminCurrent] = useState(false);
  const [hideAdminSave, setHideAdminSave] = useState(false);
  const [confirmSensitiveActions, setConfirmSensitiveActions] = useState(true);
  const [revealedRowIds, setRevealedRowIds] = useState<Record<string, boolean>>({});
  const [openRowMenuId, setOpenRowMenuId] = useState<string | null>(null);
  const [pendingStatusConfirm, setPendingStatusConfirm] = useState<{
    member: PublicProfile;
    status: WalletAccountStatus;
  } | null>(null);

  // Fee & Check-and-Balance Policy draft
  const [policyDraft, setPolicyDraft] = useState<WalletGlobalSettings>(walletSettings);
  const [savingPolicy, setSavingPolicy] = useState(false);

  // Admin Treasury internal move & dispatch
  const [syncingTreasury, setSyncingTreasury] = useState(false);
  const [vaultDirection, setVaultDirection] = useState<'current_to_save' | 'save_to_current'>('current_to_save');
  const [vaultAmount, setVaultAmount] = useState('1000000');
  const [movingVault, setMovingVault] = useState(false);
  const [grantRecipientUid, setGrantRecipientUid] = useState('');
  const [grantAmount, setGrantAmount] = useState('500');
  const [grantNote, setGrantNote] = useState('Official ShareKaroo Admin Treasury Allocation');
  const [dispatchingGrant, setDispatchingGrant] = useState(false);

  // Approvals & Ledger state
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerStatusFilter, setLedgerStatusFilter] = useState<
    'all' | 'pending_admin' | 'pending_claim' | 'claimed' | 'rejected' | 'refunded'
  >('all');
  const [ledgerFromDate, setLedgerFromDate] = useState('');
  const [ledgerToDate, setLedgerToDate] = useState('');

  // Per-User wallet controls & delegated team rights
  const [userSearch, setUserSearch] = useState('');
  const [teamSearch, setTeamSearch] = useState('');
  const [savingUid, setSavingUid] = useState<string | null>(null);
  const [userNotesDraft, setUserNotesDraft] = useState<Record<string, string>>({});
  const [inspectedWallets, setInspectedWallets] = useState<Record<string, WalletAccount>>({});

  useEffect(() => {
    setPolicyDraft(walletSettings);
  }, [walletSettings]);

  useEffect(() => {
    if (!openRowMenuId) return;
    const closeAll = () => {
      setOpenRowMenuId(null);
    };
    window.addEventListener('click', closeAll);
    return () => window.removeEventListener('click', closeAll);
  }, [openRowMenuId]);

  const rights: TeamWalletRights = isPrimaryAdmin
    ? {
        canViewAllLedgers: true,
        canApproveTransfers: true,
        canManageUserWallets: true,
        canConfigureFees: true,
      }
    : ownWalletPermission?.teamApproved
    ? ownWalletPermission.teamRights
    : DEFAULT_TEAM_WALLET_RIGHTS;

  const hasAnyWalletRight =
    isPrimaryAdmin ||
    Boolean(
      ownWalletPermission?.teamApproved &&
        (rights.canViewAllLedgers ||
          rights.canApproveTransfers ||
          rights.canManageUserWallets ||
          rights.canConfigureFees)
    );

  const maskVal = (usd: number, rowId?: string) => {
    const rowRevealed = rowId ? Boolean(revealedRowIds[rowId]) : false;
    if (!rowRevealed && (hideBalance || stealthAudit)) return MASK;
    return formatMoney(usd, preferredCurrency);
  };

  const maskIdentity = (text: string, rowId?: string) => {
    const rowRevealed = rowId ? Boolean(revealedRowIds[rowId]) : false;
    return maskCounterpartyText(text, stealthAudit && !rowRevealed);
  };

  const sortedTxs = useMemo(() => {
    return [...allTransactions].sort(
      (a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt)
    );
  }, [allTransactions]);

  const pendingApprovals = useMemo(
    () => sortedTxs.filter((tx) => tx.status === 'pending_admin'),
    [sortedTxs]
  );

  const filteredLedger = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    return sortedTxs.filter((tx) => {
      if (ledgerStatusFilter !== 'all' && tx.status !== ledgerStatusFilter) return false;
      if (q) {
        const hay = `${tx.id} ${tx.senderUsername} ${tx.senderName} ${tx.recipientUsername} ${tx.recipientName} ${tx.note} ${tx.kind}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      const key = getDateKey(tx.createdAt);
      if (ledgerFromDate && key && key < ledgerFromDate) return false;
      if (ledgerToDate && key && key > ledgerToDate) return false;
      return true;
    });
  }, [sortedTxs, ledgerSearch, ledgerStatusFilter, ledgerFromDate, ledgerToDate]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return directoryProfiles.filter((u) => {
      if (!q) return true;
      return `${u.displayName} ${u.username} ${u.country} ${u.uid}`.toLowerCase().includes(q);
    });
  }, [directoryProfiles, userSearch]);

  const filteredTeamCandidates = useMemo(() => {
    const q = teamSearch.trim().toLowerCase();
    return directoryProfiles.filter((u) => {
      if (u.uid === profile?.uid) return false;
      if (!q) return true;
      return `${u.displayName} ${u.username} ${u.uid}`.toLowerCase().includes(q);
    });
  }, [directoryProfiles, teamSearch, profile?.uid]);

  if (!hasAnyWalletRight) {
    return (
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
        <ShieldAlert className="w-8 h-8 text-amber-500 mx-auto" />
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">
          Wallet Administration Rights Not Assigned
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          Only Primary Admin ({ADMIN_PRIMARY_EMAIL}) or Team Administrators explicitly approved with Wallet Rights can access treasury controls, approvals, and user wallet permissions.
        </p>
      </section>
    );
  }

  const getEffectivePermission = (member: PublicProfile): WalletUserPermission => {
    const existing = walletPermissions[member.uid];
    if (existing) return existing;
    return {
      uid: member.uid,
      username: member.username,
      walletVisible: true,
      canTransfer: true,
      canUseSavings: true,
      accountStatus: 'active',
      requireApprovalOverride: 'inherit',
      teamApproved: false,
      teamRights: { ...DEFAULT_TEAM_WALLET_RIGHTS },
      adminNote: '',
      reviewerUids: walletSettings.teamAdminUids || [],
      updatedBy: profile?.uid || '',
    };
  };

  const inspectUserWallet = async (uid: string) => {
    if (!isOnline) return;
    try {
      const snap = await getDoc(doc(db, 'wallets', uid));
      if (snap.exists()) {
        setInspectedWallets((prev) => ({ ...prev, [uid]: snap.data() as WalletAccount }));
      }
    } catch {
      // Ignore if user has not initialized wallet yet
    }
  };

  const handleCopyId = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      onFeedback({ type: 'success', text: `${label} copied.` });
    } catch {
      onFeedback({ type: 'error', text: 'Clipboard permission unavailable.' });
    }
  };

  const handleSyncTreasury100T = async () => {
    if (!profile || !isPrimaryAdmin || !isOnline || syncingTreasury) return;
    setSyncingTreasury(true);
    onFeedback(null);
    try {
      if (adminWallet) {
        await updateDoc(doc(db, 'wallets', profile.uid), {
          balanceUsd: ADMIN_TREASURY_TARGET_USD,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'wallets', profile.uid), {
          uid: profile.uid,
          balanceUsd: ADMIN_TREASURY_TARGET_USD,
          savingsUsd: 0,
          hideBalance: false,
          currency: preferredCurrency || 'USD',
          totalSentUsd: 0,
          totalReceivedUsd: 0,
          totalFeesPaidUsd: 0,
          totalGiftsSent: 0,
          totalGiftsReceived: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      onFeedback({
        type: 'success',
        text: `Primary Admin Current Wallet set to $100,000,000,000,000 USD (${formatMoney(ADMIN_TREASURY_TARGET_USD, preferredCurrency)}).`,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `wallets/${profile.uid}`);
      onFeedback({ type: 'error', text: 'Failed to sync Admin $100T Treasury wallet.' });
    } finally {
      setSyncingTreasury(false);
    }
  };

  const handleAdminVaultTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !adminWallet || !isOnline || movingVault) return;
    const amt = Number(vaultAmount);
    const curBal = adminWallet.balanceUsd ?? 0;
    const savBal = adminWallet.savingsUsd ?? 0;
    const fromVault = vaultDirection === 'current_to_save' ? 'current' : 'savings';
    const toVault = vaultDirection === 'current_to_save' ? 'savings' : 'current';
    const available = fromVault === 'current' ? curBal : savBal;
    if (!Number.isFinite(amt) || amt <= 0 || amt > available) {
      onFeedback({
        type: 'error',
        text: `Enter a valid amount up to available ${fromVault} vault balance.`,
      });
      return;
    }
    setMovingVault(true);
    onFeedback(null);
    try {
      const rounded = Number(amt.toFixed(2));
      const txRef = doc(collection(db, 'transactions'));
      await setDoc(txRef, {
        senderId: profile.uid,
        senderUsername: profile.username,
        senderName: profile.displayName.slice(0, 64),
        recipientId: profile.uid,
        recipientUsername: profile.username,
        recipientName: profile.displayName.slice(0, 64),
        kind: 'vault_transfer',
        amountUsd: rounded,
        feeUsd: 0,
        netAmountUsd: rounded,
        currency: preferredCurrency,
        fromVault,
        toVault,
        note: `Admin Free Vault Move: ${fromVault} → ${toVault}`,
        status: 'claimed',
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'wallets', profile.uid), {
        balanceUsd:
          fromVault === 'current'
            ? Number((curBal - rounded).toFixed(2))
            : Number((curBal + rounded).toFixed(2)),
        savingsUsd:
          fromVault === 'savings'
            ? Number((savBal - rounded).toFixed(2))
            : Number((savBal + rounded).toFixed(2)),
        updatedAt: serverTimestamp(),
      });
      onFeedback({
        type: 'success',
        text: `Moved ${formatMoney(rounded, preferredCurrency)} (${fromVault} → ${toVault}) with $0 fee.`,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `wallets/${profile.uid}`);
    } finally {
      setMovingVault(false);
    }
  };

  const handleDispatchTreasuryGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !adminWallet || !isPrimaryAdmin || !isOnline || dispatchingGrant) return;
    const recipient = directoryProfiles.find((u) => u.uid === grantRecipientUid);
    const amt = Number(grantAmount);
    if (!recipient) {
      onFeedback({ type: 'error', text: 'Select a target explorer to dispatch funds.' });
      return;
    }
    if (!Number.isFinite(amt) || amt <= 0 || amt > adminWallet.balanceUsd) {
      onFeedback({ type: 'error', text: 'Enter a valid grant amount within Admin Current Wallet balance.' });
      return;
    }
    setDispatchingGrant(true);
    onFeedback(null);
    try {
      const rounded = Number(amt.toFixed(2));
      const txRef = doc(collection(db, 'transactions'));
      const cleanNote = grantNote.trim().slice(0, 240) || 'Admin Treasury Transfer';

      await setDoc(txRef, {
        senderId: profile.uid,
        senderUsername: profile.username,
        senderName: profile.displayName.slice(0, 64),
        recipientId: recipient.uid,
        recipientUsername: recipient.username,
        recipientName: recipient.displayName.slice(0, 64),
        kind: 'admin_grant',
        amountUsd: rounded,
        feeUsd: 0,
        netAmountUsd: rounded,
        requiresApproval: false,
        reviewerUids: (walletSettings.teamAdminUids || []).slice(0, 12),
        currency: preferredCurrency,
        note: cleanNote,
        status: 'pending_claim',
        createdAt: serverTimestamp(),
      });

      await updateDoc(doc(db, 'wallets', profile.uid), {
        balanceUsd: Number(Math.max(0, adminWallet.balanceUsd - rounded).toFixed(2)),
        totalSentUsd: Number((adminWallet.totalSentUsd + rounded).toFixed(2)),
        updatedAt: serverTimestamp(),
      });

      addDoc(collection(db, 'notifications'), {
        recipientId: recipient.uid,
        actorId: profile.uid,
        actorName: profile.displayName.slice(0, 64),
        type: 'money_received',
        title: `Official Treasury Transfer (${formatMoney(rounded, preferredCurrency)})`.slice(0, 120),
        body: `ShareKaroo Administration sent you ${formatMoney(rounded, preferredCurrency)}: "${cleanNote}"`.slice(0, 300),
        targetSection: 'wallet',
        targetId: txRef.id,
        read: false,
        createdAt: serverTimestamp(),
      }).catch(() => {});

      onFeedback({
        type: 'success',
        text: `Dispatched ${formatMoney(rounded, preferredCurrency)} from Admin Treasury to @${recipient.username} (ready to claim).`,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'transactions');
    } finally {
      setDispatchingGrant(false);
    }
  };

  const handleSaveGlobalPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !rights.canConfigureFees || !isOnline || savingPolicy) return;
    setSavingPolicy(true);
    onFeedback(null);
    try {
      const payload: Record<string, unknown> = {
        walletsEnabled: policyDraft.walletsEnabled,
        transferFeeEnabled: policyDraft.transferFeeEnabled,
        transferFeePercent: Math.max(0, Math.min(25, Number(policyDraft.transferFeePercent) || 0)),
        flatFeeUsd: Math.max(0, Math.min(500, Number(policyDraft.flatFeeUsd) || 0)),
        requireAdminApprovalForTransfers: policyDraft.requireAdminApprovalForTransfers,
        approvalThresholdUsd: Math.max(0, Math.min(10_000_000, Number(policyDraft.approvalThresholdUsd) || 0)),
        updatedBy: profile.uid,
        updatedAt: serverTimestamp(),
      };
      if (isPrimaryAdmin) {
        payload.teamAdminUids = (policyDraft.teamAdminUids || []).slice(0, 10);
      } else {
        payload.teamAdminUids = walletSettings.teamAdminUids || [];
      }
      await setDoc(doc(db, 'walletSettings', 'global'), payload, { merge: true });
      onFeedback({
        type: 'success',
        text: 'Global wallet policy, transfer fees, and Check & Balance rules saved.',
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'walletSettings/global');
      onFeedback({ type: 'error', text: 'Unable to save global wallet settings.' });
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleApproveOrRejectTx = async (
    tx: WalletTransaction,
    decision: 'pending_claim' | 'rejected'
  ) => {
    if (!profile || !rights.canApproveTransfers || !isOnline || reviewingId === tx.id) return;
    setReviewingId(tx.id);
    onFeedback(null);
    const noteText = (reviewNotes[tx.id] || '').trim().slice(0, 240);
    try {
      await updateDoc(doc(db, 'transactions', tx.id), {
        status: decision,
        approvedBy: profile.uid,
        approvedAt: serverTimestamp(),
        adminNote:
          noteText ||
          (decision === 'pending_claim'
            ? 'Verified and cleared by Wallet Administration'
            : 'Declined during Admin check and balance review — sender can refund'),
      });

      if (decision === 'pending_claim') {
        addDoc(collection(db, 'notifications'), {
          recipientId: tx.recipientId,
          actorId: profile.uid,
          actorName: profile.displayName.slice(0, 64),
          type: tx.kind === 'gift' ? 'gift_received' : 'transfer_approved',
          title: `Transfer Cleared (${formatMoney(tx.amountUsd, preferredCurrency)})`.slice(0, 120),
          body: `${tx.senderName} (@${tx.senderUsername}) sent you ${formatMoney(tx.amountUsd, preferredCurrency)}. Open Wallet to claim it now.`.slice(0, 300),
          targetSection: 'wallet',
          targetId: tx.id,
          read: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});

        addDoc(collection(db, 'notifications'), {
          recipientId: tx.senderId,
          actorId: profile.uid,
          actorName: profile.displayName.slice(0, 64),
          type: 'transfer_approved',
          title: `Your transfer to @${tx.recipientUsername} was approved`.slice(0, 120),
          body: `Admin approved your ${formatMoney(tx.amountUsd, preferredCurrency)} transfer. Recipient can now claim funds.`.slice(0, 300),
          targetSection: 'wallet',
          targetId: tx.id,
          read: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});
      } else {
        addDoc(collection(db, 'notifications'), {
          recipientId: tx.senderId,
          actorId: profile.uid,
          actorName: profile.displayName.slice(0, 64),
          type: 'transfer_rejected',
          title: `Transfer Rejected — Click Refund in Wallet`.slice(0, 120),
          body: `Your ${formatMoney(tx.amountUsd, preferredCurrency)} transfer to @${tx.recipientUsername} was declined${noteText ? `: "${noteText}"` : '.'} Open Wallet to restore funds.`.slice(0, 300),
          targetSection: 'wallet',
          targetId: tx.id,
          read: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }

      onFeedback({
        type: 'success',
        text:
          decision === 'pending_claim'
            ? `Approved transfer of ${formatMoney(tx.amountUsd, preferredCurrency)} from @${tx.senderUsername} to @${tx.recipientUsername}.`
            : `Rejected transfer from @${tx.senderUsername}. Sender notified to reclaim refund.`,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `transactions/${tx.id}`);
    } finally {
      setReviewingId(null);
    }
  };

  const saveUserPermission = async (
    member: PublicProfile,
    patch: Partial<WalletUserPermission>,
    notifyTitle?: string
  ) => {
    if (!profile || !isOnline) return;
    setSavingUid(member.uid);
    onFeedback(null);
    const current = getEffectivePermission(member);
    const merged: WalletUserPermission = {
      ...current,
      ...patch,
      uid: member.uid,
      username: member.username,
      teamRights: patch.teamRights ? patch.teamRights : current.teamRights,
      reviewerUids: (walletSettings.teamAdminUids || []).slice(0, 12),
      updatedBy: profile.uid,
    };

    try {
      const payload: Record<string, unknown> = {
        uid: merged.uid,
        username: merged.username,
        walletVisible: merged.walletVisible,
        canTransfer: merged.canTransfer,
        canUseSavings: merged.canUseSavings,
        accountStatus: merged.accountStatus,
        requireApprovalOverride: merged.requireApprovalOverride,
        teamApproved: isPrimaryAdmin ? merged.teamApproved : current.teamApproved,
        teamRights: isPrimaryAdmin ? merged.teamRights : current.teamRights,
        adminNote: (userNotesDraft[member.uid] ?? merged.adminNote ?? '').slice(0, 240),
        reviewerUids: (walletSettings.teamAdminUids || []).slice(0, 12),
        updatedBy: profile.uid,
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'walletPermissions', member.uid), payload, { merge: true });

      if (isPrimaryAdmin && patch.teamApproved !== undefined) {
        const nextTeamUids = patch.teamApproved
          ? Array.from(new Set([...(walletSettings.teamAdminUids || []), member.uid])).slice(0, 10)
          : (walletSettings.teamAdminUids || []).filter((id) => id !== member.uid);
        await setDoc(
          doc(db, 'walletSettings', 'global'),
          {
            ...walletSettings,
            teamAdminUids: nextTeamUids,
            updatedBy: profile.uid,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      }

      if (notifyTitle && member.uid !== profile.uid) {
        addDoc(collection(db, 'notifications'), {
          recipientId: member.uid,
          actorId: profile.uid,
          actorName: profile.displayName.slice(0, 64),
          type: 'wallet_alert',
          title: notifyTitle.slice(0, 120),
          body: (
            (userNotesDraft[member.uid] ?? merged.adminNote) ||
            `Your wallet permission status is now: ${STATUS_LABELS[merged.accountStatus]}${merged.walletVisible ? '' : ' (Wallet Hidden)'}.`
          ).slice(0, 300),
          targetSection: 'wallet',
          targetId: member.uid,
          read: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }

      onFeedback({
        type: 'success',
        text: `Updated wallet controls for @${member.username}.`,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `walletPermissions/${member.uid}`);
      onFeedback({ type: 'error', text: 'Unable to update wallet permissions. Confirm Admin rights.' });
    } finally {
      setSavingUid(null);
    }
  };

  const requestMemberStatusChange = (member: PublicProfile, status: WalletAccountStatus) => {
    if (confirmSensitiveActions && (status === 'blocked' || status === 'banned')) {
      setPendingStatusConfirm({ member, status });
      return;
    }
    saveUserPermission(
      member,
      {
        accountStatus: status,
        canTransfer: status === 'active' || status === 'restricted',
      },
      `Wallet status updated: ${STATUS_LABELS[status]}`
    );
  };

  const handleExportAdminLedgerCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const headers = [
      'TX_ID',
      'DateTime',
      'Kind',
      'Status',
      'Sender',
      'Recipient',
      'AmountUSD',
      'FeeUSD',
      'Note',
      'AdminNote',
    ];
    const rows = filteredLedger.map((tx) => [
      tx.id,
      formatFullDateTime(tx.createdAt),
      tx.kind,
      tx.status,
      `@${tx.senderUsername}`,
      `@${tx.recipientUsername}`,
      tx.amountUsd,
      tx.feeUsd ?? 0,
      tx.note,
      tx.adminNote || '',
    ]);
    const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sharekaroo-admin-wallet-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onFeedback({ type: 'success', text: `Exported ${filteredLedger.length} system wallet records.` });
  };

  const adminCurrentUsd = adminWallet?.balanceUsd ?? 0;
  const adminSaveUsd = adminWallet?.savingsUsd ?? 0;
  const adminVaultTotal = adminCurrentUsd + adminSaveUsd;
  const adminCurPct =
    adminVaultTotal > 0 ? Math.round((adminCurrentUsd / adminVaultTotal) * 100) : 100;
  const adminSavPct = Math.max(0, 100 - adminCurPct);
  const maxAdminVaultSrc = vaultDirection === 'current_to_save' ? adminCurrentUsd : adminSaveUsd;
  const numericAdminVaultMove = Math.max(0, Math.min(maxAdminVaultSrc, Number(vaultAmount) || 0));

  return (
    <div className="space-y-4">
      {/* Admin Treasury & Privacy Governance Header */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Landmark className="w-5 h-5 text-teal-600 dark:text-teal-400" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Admin Wallet Treasury &amp; Financial Governance
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              $100T Admin Reserve · Dual Current &amp; Save Wallets · Fee Sliders · Stealth Audit · Check &amp; Balance · Team Rights
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={onToggleHideBalance}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[38px]"
            >
              {hideBalance ? <Eye className="w-3.5 h-3.5 text-teal-600" /> : <EyeOff className="w-3.5 h-3.5" />}
              <span>{hideBalance ? 'Show All' : 'Hide All'}</span>
            </button>

            <button
              type="button"
              onClick={() => setStealthAudit((p) => !p)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold min-h-[38px] ${
                stealthAudit
                  ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/30 text-teal-700 dark:text-teal-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 text-teal-600" />
              <span>{stealthAudit ? 'Stealth Audit ON' : 'Stealth Audit'}</span>
            </button>

            {isPrimaryAdmin && adminCurrentUsd < ADMIN_TREASURY_TARGET_USD && (
              <button
                type="button"
                onClick={handleSyncTreasury100T}
                disabled={syncingTreasury || !isOnline}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-50 min-h-[38px]"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingTreasury ? 'animate-spin' : ''}`} />
                <span>{syncingTreasury ? 'Restoring...' : 'Restore $100T'}</span>
              </button>
            )}

            {/* Single Consolidated Treasury Tools Drawer Trigger */}
            <button
              type="button"
              aria-label="Open admin governance and treasury tools"
              onClick={() => {
                setOpenRowMenuId(null);
                setDrawerOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[38px]"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
              <span>Treasury Tools</span>
            </button>
          </div>
        </div>

        {/* Admin Current vs Save Ratio Slidebar */}
        <div className="space-y-1">
          <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-500">
            <span className="text-teal-700 dark:text-teal-300 font-semibold">
              Current Checking {hideBalance || hideAdminCurrent || stealthAudit ? '••%' : `${adminCurPct}%`}
            </span>
            <span>Admin Treasury Vault Allocation</span>
            <span className="text-amber-700 dark:text-amber-300 font-semibold">
              Save Vault {hideBalance || hideAdminSave || stealthAudit ? '••%' : `${adminSavPct}%`}
            </span>
          </div>
          <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden flex">
            <div
              className="h-full bg-teal-600 transition-all"
              style={{ width: `${hideBalance || stealthAudit ? 50 : adminCurPct}%` }}
            />
            <div
              className="h-full bg-amber-500 transition-all"
              style={{ width: `${hideBalance || stealthAudit ? 50 : adminSavPct}%` }}
            />
          </div>
        </div>

        {/* Admin Dual Wallet Strip with Independent Eyes */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Wallet className="w-3.5 h-3.5 text-teal-600" />
                <span>Admin Current Wallet (Treasury)</span>
              </p>
              <button
                type="button"
                aria-label="Toggle Admin Current Wallet visibility"
                onClick={() => setHideAdminCurrent((p) => !p)}
                className="p-1 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                {hideBalance || hideAdminCurrent || stealthAudit ? (
                  <Eye className="w-3 h-3 text-teal-600" />
                ) : (
                  <EyeOff className="w-3 h-3" />
                )}
              </button>
            </div>
            <p className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1 break-all">
              {hideBalance || hideAdminCurrent || stealthAudit
                ? MASK
                : formatMoney(adminCurrentUsd, preferredCurrency)}
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <PiggyBank className="w-3.5 h-3.5 text-amber-600" />
                <span>Admin Save Wallet (Vault)</span>
              </p>
              <button
                type="button"
                aria-label="Toggle Admin Save Wallet visibility"
                onClick={() => setHideAdminSave((p) => !p)}
                className="p-1 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                {hideBalance || hideAdminSave || stealthAudit ? (
                  <Eye className="w-3 h-3 text-amber-600" />
                ) : (
                  <EyeOff className="w-3 h-3" />
                )}
              </button>
            </div>
            <p className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1 break-all">
              {hideBalance || hideAdminSave || stealthAudit
                ? MASK
                : formatMoney(adminSaveUsd, preferredCurrency)}
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-amber-500" />
              <span>Pending Check &amp; Policy</span>
            </p>
            <p className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
              {pendingApprovals.length} queued
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {walletSettings.transferFeeEnabled
                ? `Fee: ${walletSettings.transferFeePercent}% + $${walletSettings.flatFeeUsd}`
                : 'Fees: FREE ($0)'}
              {' · '}
              {walletSettings.requireAdminApprovalForTransfers ? 'Approval ON' : 'Instant ON'}
            </p>
          </div>
        </div>
      </section>

      {/* Sub-Navigation Bar */}
      <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
        {(
          [
            { id: 'treasury', label: 'Treasury & Fee Sliders', icon: SlidersHorizontal },
            {
              id: 'approvals',
              label: `Approvals Queue (${pendingApprovals.length})`,
              icon: Clock,
            },
            { id: 'ledger', label: `All Records (${allTransactions.length})`, icon: Lock },
            { id: 'users', label: `User Wallets & Ban (${directoryProfiles.length})`, icon: Ban },
            ...(isPrimaryAdmin
              ? [{ id: 'team_rights' as const, label: `Team Rights (${walletSettings.teamAdminUids?.length || 0})`, icon: UserCheck }]
              : []),
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold whitespace-nowrap min-h-[36px] ${
                subTab === tab.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* SUBTAB 1: TREASURY, FEE ENGINE & POLICY SLIDERS */}
      {subTab === 'treasury' && (
        <div className="space-y-4">
          <form
            onSubmit={handleSaveGlobalPolicy}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
          >
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Global Transfer Fee &amp; Check-and-Balance Policy
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Adjust toggles and live sliders to control whether inter-account transfers are Free or Fee-charged and Instant or Admin-checked.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label className="flex items-center justify-between p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 cursor-pointer">
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    Global Wallets Module Enabled
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Turn OFF to hide wallets across all user accounts
                  </p>
                </div>
                <input
                  type="checkbox"
                  disabled={!rights.canConfigureFees}
                  checked={policyDraft.walletsEnabled}
                  onChange={(e) =>
                    setPolicyDraft((p) => ({ ...p, walletsEnabled: e.target.checked }))
                  }
                  className="rounded text-teal-600"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 cursor-pointer">
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    Require Admin Check &amp; Balance Approval
                  </p>
                  <p className="text-[11px] text-slate-500">
                    OFF = Instant transfer · ON = Admin approval above threshold
                  </p>
                </div>
                <input
                  type="checkbox"
                  disabled={!rights.canConfigureFees}
                  checked={policyDraft.requireAdminApprovalForTransfers}
                  onChange={(e) =>
                    setPolicyDraft((p) => ({
                      ...p,
                      requireAdminApprovalForTransfers: e.target.checked,
                    }))
                  }
                  className="rounded text-teal-600"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 cursor-pointer">
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    Charge Inter-Account Transfer Fee
                  </p>
                  <p className="text-[11px] text-slate-500">
                    OFF = $0 Free P2P · Save ↔ Current is ALWAYS Free
                  </p>
                </div>
                <input
                  type="checkbox"
                  disabled={!rights.canConfigureFees}
                  checked={policyDraft.transferFeeEnabled}
                  onChange={(e) =>
                    setPolicyDraft((p) => ({ ...p, transferFeeEnabled: e.target.checked }))
                  }
                  className="rounded text-teal-600"
                />
              </label>

              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-900 dark:text-white">
                    Approval Threshold USD ($0 = Check All)
                  </label>
                  <span className="text-xs font-mono font-bold text-teal-600">
                    ${Number(policyDraft.approvalThresholdUsd || 0).toLocaleString()}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={25000}
                  step={50}
                  disabled={!rights.canConfigureFees}
                  value={Math.min(25000, Math.max(0, Number(policyDraft.approvalThresholdUsd) || 0))}
                  onChange={(e) =>
                    setPolicyDraft((p) => ({ ...p, approvalThresholdUsd: Number(e.target.value) }))
                  }
                  aria-label="Approval threshold slider"
                  className="w-full accent-teal-600"
                />
                <input
                  type="number"
                  min={0}
                  max={10000000}
                  step="1"
                  disabled={!rights.canConfigureFees}
                  value={policyDraft.approvalThresholdUsd}
                  onChange={(e) =>
                    setPolicyDraft((p) => ({ ...p, approvalThresholdUsd: Number(e.target.value) }))
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-mono tabular-nums"
                />
              </div>
            </div>

            {policyDraft.transferFeeEnabled && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <label className="font-semibold text-slate-800 dark:text-slate-100">
                      Percentage Fee (0% – 25%)
                    </label>
                    <span className="font-mono font-bold text-teal-600">
                      {Number(policyDraft.transferFeePercent || 0)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={25}
                    step={0.1}
                    disabled={!rights.canConfigureFees}
                    value={Math.min(25, Math.max(0, Number(policyDraft.transferFeePercent) || 0))}
                    onChange={(e) =>
                      setPolicyDraft((p) => ({ ...p, transferFeePercent: Number(e.target.value) }))
                    }
                    aria-label="Percentage fee slider"
                    className="w-full accent-teal-600"
                  />
                  <input
                    type="number"
                    min={0}
                    max={25}
                    step="0.1"
                    disabled={!rights.canConfigureFees}
                    value={policyDraft.transferFeePercent}
                    onChange={(e) =>
                      setPolicyDraft((p) => ({ ...p, transferFeePercent: Number(e.target.value) }))
                    }
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-mono tabular-nums"
                  />
                </div>

                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <label className="font-semibold text-slate-800 dark:text-slate-100">
                      Flat Fee per Transfer ($0 – $500)
                    </label>
                    <span className="font-mono font-bold text-teal-600">
                      ${Number(policyDraft.flatFeeUsd || 0)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={500}
                    step={0.5}
                    disabled={!rights.canConfigureFees}
                    value={Math.min(500, Math.max(0, Number(policyDraft.flatFeeUsd) || 0))}
                    onChange={(e) =>
                      setPolicyDraft((p) => ({ ...p, flatFeeUsd: Number(e.target.value) }))
                    }
                    aria-label="Flat fee slider"
                    className="w-full accent-teal-600"
                  />
                  <input
                    type="number"
                    min={0}
                    max={500}
                    step="0.25"
                    disabled={!rights.canConfigureFees}
                    value={policyDraft.flatFeeUsd}
                    onChange={(e) =>
                      setPolicyDraft((p) => ({ ...p, flatFeeUsd: Number(e.target.value) }))
                    }
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-mono tabular-nums"
                  />
                </div>
              </div>
            )}

            {rights.canConfigureFees && (
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingPolicy || !isOnline}
                  className="px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-50 min-h-[40px]"
                >
                  {savingPolicy ? 'Saving Policy...' : 'Save Global Wallet Policy'}
                </button>
              </div>
            )}
          </form>

          {/* Primary Admin Own Vault Move + Instant Treasury Dispatch */}
          {isPrimaryAdmin && adminWallet && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <form
                onSubmit={handleAdminVaultTransfer}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <ArrowLeftRight className="w-4 h-4 text-teal-600" />
                    <span>Admin Current ⇄ Save Wallet (Free)</span>
                  </h3>
                  <span className="text-[11px] font-mono text-teal-600 font-semibold">$0 FEE</span>
                </div>

                <select
                  aria-label="Admin vault direction"
                  value={vaultDirection}
                  onChange={(e) =>
                    setVaultDirection(e.target.value as 'current_to_save' | 'save_to_current')
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[38px]"
                >
                  <option value="current_to_save">Admin Current Wallet → Admin Save Wallet</option>
                  <option value="save_to_current">Admin Save Wallet → Admin Current Wallet</option>
                </select>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px] font-mono text-slate-500">
                    <span>Allocation Slider</span>
                    <span>
                      Moving:{' '}
                      {hideBalance || stealthAudit
                        ? MASK
                        : formatMoney(numericAdminVaultMove, preferredCurrency)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(1, maxAdminVaultSrc)}
                    step={Math.max(1, Math.round(maxAdminVaultSrc / 100))}
                    disabled={maxAdminVaultSrc <= 0}
                    value={Math.min(maxAdminVaultSrc, Math.max(0, Number(vaultAmount) || 0))}
                    onChange={(e) => setVaultAmount(e.target.value)}
                    aria-label="Admin vault move slider"
                    className="w-full accent-teal-600"
                  />
                  <div className="flex items-center gap-1.5">
                    {[
                      ['10%', 0.1],
                      ['25%', 0.25],
                      ['50%', 0.5],
                    ].map(([label, factor]) => (
                      <button
                        key={String(label)}
                        type="button"
                        onClick={() =>
                          setVaultAmount(
                            String(Number((maxAdminVaultSrc * Number(factor)).toFixed(2)))
                          )
                        }
                        disabled={maxAdminVaultSrc <= 0}
                        className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-mono font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <input
                  type="number"
                  min={1}
                  step="0.01"
                  value={vaultAmount}
                  onChange={(e) => setVaultAmount(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono tabular-nums min-h-[38px]"
                />
                <button
                  type="submit"
                  disabled={movingVault || !isOnline}
                  className="w-full px-4 py-2 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold hover:opacity-90 min-h-[38px]"
                >
                  {movingVault ? 'Moving...' : 'Execute Free Admin Vault Transfer →'}
                </button>
              </form>

              <form
                onSubmit={handleDispatchTreasuryGrant}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
              >
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Send className="w-4 h-4 text-teal-600" />
                  <span>Instant Dispatch from $100T Admin Treasury ↗</span>
                </h3>
                <select
                  aria-label="Treasury grant recipient"
                  value={grantRecipientUid}
                  onChange={(e) => setGrantRecipientUid(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[38px]"
                >
                  <option value="">Select explorer to fund...</option>
                  {directoryProfiles
                    .filter((u) => u.uid !== profile?.uid)
                    .map((u) => (
                      <option key={u.uid} value={u.uid}>
                        {u.displayName} (@{u.username}) — {u.country}
                      </option>
                    ))}
                </select>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px] font-mono text-slate-500">
                    <span>Grant Slider ($10 – $100,000)</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      ${Number(grantAmount || 0).toLocaleString()} USD
                    </span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={100000}
                    step={50}
                    value={Math.min(100000, Math.max(10, Number(grantAmount) || 500))}
                    onChange={(e) => setGrantAmount(e.target.value)}
                    aria-label="Treasury grant amount slider"
                    className="w-full accent-teal-600"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {[100, 500, 1000, 5000, 25000].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setGrantAmount(String(amt))}
                        className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-mono font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        ${amt.toLocaleString()}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="number"
                    min={1}
                    step="0.01"
                    required
                    value={grantAmount}
                    onChange={(e) => setGrantAmount(e.target.value)}
                    placeholder="Amount USD"
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono tabular-nums min-h-[38px]"
                  />
                  <input
                    type="text"
                    maxLength={240}
                    value={grantNote}
                    onChange={(e) => setGrantNote(e.target.value)}
                    placeholder="Treasury memo"
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[38px]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={dispatchingGrant || !isOnline}
                  className="w-full px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-50 min-h-[38px]"
                >
                  {dispatchingGrant ? 'Dispatching...' : 'Send From Admin Treasury →'}
                </button>
              </form>
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 2: CHECK & BALANCE TRANSFER APPROVAL QUEUE */}
      {subTab === 'approvals' && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Check &amp; Balance Transfer Queue ({pendingApprovals.length})
            </h3>
            <span className="text-[11px] text-slate-500">
              {rights.canApproveTransfers ? 'Approval Authorized' : 'Read-Only'}
            </span>
          </div>

          {pendingApprovals.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
              All inter-account transfers are currently cleared.
            </p>
          ) : (
            <div className="space-y-3">
              {pendingApprovals.map((tx) => (
                <div
                  key={tx.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        {maskIdentity(`@${tx.senderUsername}`, tx.id)} →{' '}
                        {maskIdentity(`@${tx.recipientUsername}`, tx.id)} ·{' '}
                        <span className="uppercase text-teal-600 dark:text-teal-400">{tx.kind}</span>
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        Submitted: {formatFullDateTime(tx.createdAt)} · TX: {tx.id}
                      </p>
                      {tx.note && (
                        <p className="text-xs text-slate-700 dark:text-slate-300 mt-1">
                          Note: &ldquo;{tx.note}&rdquo;
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                      <div className="text-right">
                        <p className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                          {maskVal(tx.amountUsd, tx.id)}
                        </p>
                        {(tx.feeUsd ?? 0) > 0 && (
                          <p className="text-[11px] font-mono text-slate-500">
                            Fee: {maskVal(tx.feeUsd || 0, tx.id)}
                          </p>
                        )}
                      </div>

                      {/* Three-Dot Row Menu */}
                      <div className="relative">
                        <button
                          type="button"
                          aria-label="Approval actions menu"
                          onClick={() =>
                            setOpenRowMenuId((p) => (p === `app_${tx.id}` ? null : `app_${tx.id}`))
                          }
                          className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                        >
                          <MoreHorizontal className="w-3.5 h-3.5" />
                        </button>
                        {openRowMenuId === `app_${tx.id}` && (
                          <div className="absolute right-0 mt-1.5 w-48 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1 z-30 text-xs">
                            <button
                              type="button"
                              onClick={() => {
                                setOpenRowMenuId(null);
                                setRevealedRowIds((p) => ({ ...p, [tx.id]: !p[tx.id] }));
                              }}
                              className="w-full px-3 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2"
                            >
                              <Eye className="w-3.5 h-3.5 text-teal-600" />
                              <span>{revealedRowIds[tx.id] ? 'Re-Mask Row' : 'Peek Row Details'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenRowMenuId(null);
                                handleCopyId(tx.id, 'Transaction ID');
                              }}
                              className="w-full px-3 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2"
                            >
                              <Copy className="w-3.5 h-3.5 text-slate-500" />
                              <span>Copy TX ID</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {rights.canApproveTransfers && (
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        maxLength={240}
                        value={reviewNotes[tx.id] || ''}
                        onChange={(e) =>
                          setReviewNotes((prev) => ({ ...prev, [tx.id]: e.target.value }))
                        }
                        placeholder="Optional check & balance note for sender/recipient..."
                        className="flex-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs min-h-[36px]"
                      />
                      <button
                        type="button"
                        disabled={reviewingId === tx.id || !isOnline}
                        onClick={() => handleApproveOrRejectTx(tx, 'pending_claim')}
                        className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 min-h-[36px]"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Approve &amp; Release →</span>
                      </button>
                      <button
                        type="button"
                        disabled={reviewingId === tx.id || !isOnline}
                        onClick={() => handleApproveOrRejectTx(tx, 'rejected')}
                        className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/30 min-h-[36px]"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Reject (Allow Refund)</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* SUBTAB 3: SYSTEM-WIDE DATE & TIME LEDGER */}
      {subTab === 'ledger' && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Global Date &amp; Time Transactions Ledger ({filteredLedger.length})
            </h3>
            <button
              type="button"
              onClick={handleExportAdminLedgerCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 min-h-[36px]"
            >
              <Download className="w-3.5 h-3.5 text-teal-600" />
              <span>Export CSV</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <div className="relative sm:col-span-5">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={ledgerSearch}
                onChange={(e) => setLedgerSearch(e.target.value)}
                placeholder="Search sender, recipient, TX ID, note..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 py-2 text-xs min-h-[36px]"
              />
            </div>
            <select
              aria-label="Filter status"
              value={ledgerStatusFilter}
              onChange={(e) =>
                setLedgerStatusFilter(e.target.value as typeof ledgerStatusFilter)
              }
              className="sm:col-span-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs min-h-[36px]"
            >
              <option value="all">All Statuses</option>
              <option value="pending_admin">Pending Admin Check</option>
              <option value="pending_claim">Ready to Claim</option>
              <option value="claimed">Settled</option>
              <option value="rejected">Rejected</option>
              <option value="refunded">Refunded</option>
            </select>
            <input
              type="date"
              aria-label="Ledger from date"
              value={ledgerFromDate}
              onChange={(e) => setLedgerFromDate(e.target.value)}
              className="sm:col-span-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2 py-2 text-xs min-h-[36px]"
            />
            <input
              type="date"
              aria-label="Ledger to date"
              value={ledgerToDate}
              onChange={(e) => setLedgerToDate(e.target.value)}
              className="sm:col-span-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2 py-2 text-xs min-h-[36px]"
            />
          </div>

          {filteredLedger.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-6">No matching transactions.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[520px] overflow-y-auto">
              {filteredLedger.slice(0, 80).map((tx) => (
                <div
                  key={tx.id}
                  className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      {maskIdentity(`@${tx.senderUsername}`, tx.id)} →{' '}
                      {maskIdentity(`@${tx.recipientUsername}`, tx.id)} ·{' '}
                      <span className="uppercase text-[11px] text-teal-600 dark:text-teal-400">
                        {tx.kind}
                      </span>
                      {' · '}
                      <span className="font-mono text-[11px]">{tx.status}</span>
                    </p>
                    <p className="text-[11px] font-mono tabular-nums text-slate-500">
                      {formatFullDateTime(tx.createdAt)} ·{' '}
                      {stealthAudit && !revealedRowIds[tx.id] ? tx.id : tx.note || tx.id}
                    </p>
                  </div>
                  <div
                    className="flex items-center gap-2 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span className="text-right font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                      {maskVal(tx.amountUsd, tx.id)}
                    </span>
                    <div className="relative">
                      <button
                        type="button"
                        aria-label="Ledger row menu"
                        onClick={() =>
                          setOpenRowMenuId((p) => (p === `led_${tx.id}` ? null : `led_${tx.id}`))
                        }
                        className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                      >
                        <MoreHorizontal className="w-3.5 h-3.5" />
                      </button>
                      {openRowMenuId === `led_${tx.id}` && (
                        <div className="absolute right-0 mt-1.5 w-48 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1 z-30 text-xs">
                          <button
                            type="button"
                            onClick={() => {
                              setOpenRowMenuId(null);
                              setRevealedRowIds((p) => ({ ...p, [tx.id]: !p[tx.id] }));
                            }}
                            className="w-full px-3 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2"
                          >
                            <Eye className="w-3.5 h-3.5 text-teal-600" />
                            <span>{revealedRowIds[tx.id] ? 'Re-Mask Row' : 'Peek Row Details'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenRowMenuId(null);
                              handleCopyId(tx.id, 'TX ID');
                            }}
                            className="w-full px-3 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2"
                          >
                            <Copy className="w-3.5 h-3.5 text-slate-500" />
                            <span>Copy TX ID</span>
                          </button>
                          {tx.status === 'pending_admin' && rights.canApproveTransfers && (
                            <button
                              type="button"
                              onClick={() => {
                                setOpenRowMenuId(null);
                                handleApproveOrRejectTx(tx, 'pending_claim');
                              }}
                              className="w-full px-3 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 text-teal-600"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Approve Now →</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* SUBTAB 4: PER-USER WALLET PERMISSIONS, SHOW/HIDE WALLET & BLOCK/BAN */}
      {subTab === 'users' && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Search members by @username, name, country, UID..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-xs min-h-[40px]"
            />
          </div>

          <div className="space-y-3">
            {filteredUsers.map((member) => {
              const perm = getEffectivePermission(member);
              const memberWallet = allWallets[member.uid] || inspectedWallets[member.uid];
              const isSelfPrimary = isPrimaryAdmin && member.uid === profile?.uid;
              const isBusy = savingUid === member.uid;

              return (
                <div
                  key={member.uid}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => onVisitProfile(member)}
                      className="flex items-center gap-2.5 text-left group"
                    >
                      <img
                        src={member.avatarUrl || HERO_ASSET_PATHS.explorerAvatar}
                        alt={member.displayName}
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                      />
                      <div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white group-hover:underline">
                          {maskIdentity(member.displayName, member.uid)} (
                          {maskIdentity(`@${member.username}`, member.uid)})
                        </p>
                        <p className="text-[11px] font-mono tabular-nums text-slate-500">
                          {memberWallet
                            ? `Current: ${maskVal(memberWallet.balanceUsd, member.uid)} · Save: ${maskVal(memberWallet.savingsUsd ?? 0, member.uid)}`
                            : 'Wallet balance not fetched yet'}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                      {!memberWallet && rights.canViewAllLedgers && (
                        <button
                          type="button"
                          onClick={() => inspectUserWallet(member.uid)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold"
                        >
                          Load Balances
                        </button>
                      )}

                      {/* Three-Dot User Governance Menu */}
                      {!isSelfPrimary && (
                        <div className="relative">
                          <button
                            type="button"
                            aria-label={`Wallet governance menu for @${member.username}`}
                            onClick={() =>
                              setOpenRowMenuId((p) =>
                                p === `usr_${member.uid}` ? null : `usr_${member.uid}`
                              )
                            }
                            className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                          >
                            <MoreHorizontal className="w-3.5 h-3.5" />
                          </button>
                          {openRowMenuId === `usr_${member.uid}` && (
                            <div className="absolute right-0 mt-1.5 w-56 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1 z-30 text-xs">
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenRowMenuId(null);
                                  setRevealedRowIds((p) => ({
                                    ...p,
                                    [member.uid]: !p[member.uid],
                                  }));
                                }}
                                className="w-full px-3 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2"
                              >
                                <Eye className="w-3.5 h-3.5 text-teal-600" />
                                <span>
                                  {revealedRowIds[member.uid] ? 'Mask Member Info' : 'Peek Member Info'}
                                </span>
                              </button>
                              {isPrimaryAdmin && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenRowMenuId(null);
                                    setGrantRecipientUid(member.uid);
                                    setSubTab('treasury');
                                  }}
                                  className="w-full px-3 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 text-teal-600"
                                >
                                  <Send className="w-3.5 h-3.5" />
                                  <span>Fund from $100T Treasury →</span>
                                </button>
                              )}
                              {rights.canManageUserWallets && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenRowMenuId(null);
                                      saveUserPermission(
                                        member,
                                        {
                                          accountStatus: 'active',
                                          canTransfer: true,
                                          walletVisible: true,
                                          requireApprovalOverride: 'instant',
                                        },
                                        'Instant Wallet Permission Granted'
                                      );
                                    }}
                                    className="w-full px-3 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" />
                                    <span>Grant Instant Permission</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenRowMenuId(null);
                                      requestMemberStatusChange(member, 'blocked');
                                    }}
                                    className="w-full px-3 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 text-amber-600"
                                  >
                                    <Ban className="w-3.5 h-3.5" />
                                    <span>Block Outgoing Transfers</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenRowMenuId(null);
                                      requestMemberStatusChange(member, 'banned');
                                    }}
                                    className="w-full px-3 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 text-rose-600"
                                  >
                                    <XCircle className="w-3.5 h-3.5" />
                                    <span>Ban Wallet Access</span>
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {rights.canManageUserWallets && !isSelfPrimary && (
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center pt-2 border-t border-slate-200/70 dark:border-slate-800">
                      <select
                        aria-label={`Account status for @${member.username}`}
                        disabled={isBusy}
                        value={perm.accountStatus}
                        onChange={(e) =>
                          requestMemberStatusChange(member, e.target.value as WalletAccountStatus)
                        }
                        className="md:col-span-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold min-h-[36px]"
                      >
                        <option value="active">Status: Active</option>
                        <option value="restricted">Status: Restricted</option>
                        <option value="blocked">Status: Blocked</option>
                        <option value="banned">Status: Banned</option>
                      </select>

                      <select
                        aria-label={`Approval override for @${member.username}`}
                        disabled={isBusy}
                        value={perm.requireApprovalOverride}
                        onChange={(e) =>
                          saveUserPermission(member, {
                            requireApprovalOverride: e.target.value as WalletApprovalOverride,
                          })
                        }
                        className="md:col-span-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs min-h-[36px]"
                      >
                        <option value="inherit">Speed: Inherit Global</option>
                        <option value="instant">Speed: Instant Permission</option>
                        <option value="always_approve">Speed: Always Check &amp; Balance</option>
                      </select>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          saveUserPermission(
                            member,
                            { walletVisible: !perm.walletVisible },
                            perm.walletVisible
                              ? 'Wallet Access Hidden by Admin'
                              : 'Wallet Access Restored by Admin'
                          )
                        }
                        className={`md:col-span-2 px-2.5 py-1.5 rounded-lg text-xs font-semibold min-h-[36px] ${
                          perm.walletVisible
                            ? 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                            : 'bg-rose-600 text-white'
                        }`}
                      >
                        {perm.walletVisible ? 'Wallet Shown' : 'Wallet Hidden'}
                      </button>

                      <input
                        type="text"
                        maxLength={240}
                        value={userNotesDraft[member.uid] ?? perm.adminNote ?? ''}
                        onChange={(e) =>
                          setUserNotesDraft((prev) => ({
                            ...prev,
                            [member.uid]: e.target.value,
                          }))
                        }
                        placeholder="Admin reason note..."
                        className="md:col-span-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs min-h-[36px]"
                      />

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => saveUserPermission(member, {}, 'Wallet Preferences Updated')}
                        className="md:col-span-1 px-2.5 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold min-h-[36px]"
                      >
                        Save
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* SUBTAB 5: PRIMARY ADMIN ONLY — TEAM ADMINISTRATION WALLET RIGHTS */}
      {subTab === 'team_rights' && isPrimaryAdmin && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-teal-600" />
              <span>Team Administration Wallet Rights (Primary Admin Approval Only)</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Approve trusted team administrators and choose which exact wallet powers they hold (up to 10 delegated team admins).
            </p>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={teamSearch}
              onChange={(e) => setTeamSearch(e.target.value)}
              placeholder="Search team members by @username or name..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-xs min-h-[40px]"
            />
          </div>

          <div className="space-y-3">
            {filteredTeamCandidates.slice(0, 25).map((member) => {
              const perm = getEffectivePermission(member);
              const isBusy = savingUid === member.uid;
              return (
                <div
                  key={member.uid}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        {maskIdentity(member.displayName, member.uid)} (
                        {maskIdentity(`@${member.username}`, member.uid)})
                      </p>
                      <p className="text-[11px] font-mono text-slate-500">UID: {member.uid}</p>
                    </div>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        saveUserPermission(
                          member,
                          { teamApproved: !perm.teamApproved },
                          !perm.teamApproved
                            ? 'Approved for ShareKaroo Wallet Admin Team'
                            : 'Wallet Team Access Revoked'
                        )
                      }
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold min-h-[36px] ${
                        perm.teamApproved
                          ? 'bg-teal-600 text-white'
                          : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {perm.teamApproved ? 'Team Approved (Click to Revoke)' : 'Approve Wallet Team Access'}
                    </button>
                  </div>

                  {perm.teamApproved && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800 text-xs">
                      {(
                        [
                          ['canViewAllLedgers', 'View Ledgers & Wallets'],
                          ['canApproveTransfers', 'Approve Check & Balance'],
                          ['canManageUserWallets', 'Block / Ban / Hide Wallets'],
                          ['canConfigureFees', 'Edit Fees & Policies'],
                        ] as const
                      ).map(([rightKey, label]) => (
                        <label
                          key={rightKey}
                          className="flex items-center gap-2 p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            disabled={isBusy}
                            checked={perm.teamRights[rightKey]}
                            onChange={(e) =>
                              saveUserPermission(member, {
                                teamRights: {
                                  ...perm.teamRights,
                                  [rightKey]: e.target.checked,
                                },
                              })
                            }
                            className="rounded text-teal-600"
                          />
                          <span>{label}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Three-Line (☰) Admin Governance Slide-Out Drawer */}
      <AnimatePresence>
        {drawerOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setDrawerOpen(false)}
            className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs"
          >
            <motion.aside
              initial={{ x: 340 }}
              animate={{ x: 0 }}
              exit={{ x: 340 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-white dark:bg-slate-900 h-full flex flex-col border-l border-slate-200 dark:border-slate-800 shadow-2xl"
            >
              <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-teal-600" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Admin Governance &amp; Privacy Drawer
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close admin slide drawer"
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-5">
                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                    Jump to Admin Tab
                  </p>
                  <div className="space-y-1.5">
                    {(
                      [
                        ['treasury', 'Treasury & Fee Sliders'],
                        ['approvals', `Approvals Queue (${pendingApprovals.length})`],
                        ['ledger', `All System Records (${allTransactions.length})`],
                        ['users', `User Wallets & Ban (${directoryProfiles.length})`],
                        ...(isPrimaryAdmin ? [['team_rights', 'Team Wallet Rights'] as const] : []),
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          setSubTab(id as AdminWalletSubTab);
                          setDrawerOpen(false);
                        }}
                        className="w-full flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs font-semibold hover:border-teal-500"
                      >
                        <span>{label}</span>
                        <ArrowRight className="w-3.5 h-3.5 text-teal-600" />
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                    Admin Privacy &amp; Safety Toggles
                  </p>
                  <label className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 cursor-pointer text-xs">
                    <span>Master Hide All Balances</span>
                    <input
                      type="checkbox"
                      checked={hideBalance}
                      onChange={onToggleHideBalance}
                      className="rounded text-teal-600"
                    />
                  </label>
                  <label className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 cursor-pointer text-xs">
                    <span>Stealth Audit (Mask Usernames &amp; Totals)</span>
                    <input
                      type="checkbox"
                      checked={stealthAudit}
                      onChange={(e) => setStealthAudit(e.target.checked)}
                      className="rounded text-teal-600"
                    />
                  </label>
                  <label className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 cursor-pointer text-xs">
                    <span>Confirm Before Blocking / Banning User</span>
                    <input
                      type="checkbox"
                      checked={confirmSensitiveActions}
                      onChange={(e) => setConfirmSensitiveActions(e.target.checked)}
                      className="rounded text-teal-600"
                    />
                  </label>
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      handleExportAdminLedgerCsv();
                    }}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px]"
                  >
                    <Download className="w-3.5 h-3.5 text-teal-600" />
                    <span>Export Global Ledger CSV</span>
                  </button>
                  {isPrimaryAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setDrawerOpen(false);
                        handleSyncTreasury100T();
                      }}
                      disabled={syncingTreasury || !isOnline}
                      className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 min-h-[40px]"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${syncingTreasury ? 'animate-spin' : ''}`} />
                      <span>Sync $100T Admin Treasury</span>
                    </button>
                  )}
                </div>
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Inline Safety Confirmation Modal for Block / Ban */}
      {pendingStatusConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4">
            <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
              <ShieldAlert className="w-5 h-5 shrink-0" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Confirm Wallet {STATUS_LABELS[pendingStatusConfirm.status]}
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Are you sure you want to mark{' '}
              <strong>@{pendingStatusConfirm.member.username}</strong> as{' '}
              <strong>{STATUS_LABELS[pendingStatusConfirm.status]}</strong>? This takes effect immediately.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingStatusConfirm(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = pendingStatusConfirm;
                  setPendingStatusConfirm(null);
                  saveUserPermission(
                    target.member,
                    {
                      accountStatus: target.status,
                      canTransfer: target.status === 'active' || target.status === 'restricted',
                    },
                    `Wallet status updated: ${STATUS_LABELS[target.status]}`
                  );
                }}
                className="px-4 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
              >
                Confirm {STATUS_LABELS[pendingStatusConfirm.status]}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
