import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  Ban,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  CreditCard,
  Download,
  Eye,
  EyeOff,
  FileText,
  Gift,
  HandHeart,
  KeyRound,
  Landmark,
  Lock,
  MoreHorizontal,
  PiggyBank,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Target,
  Unlock,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  increment,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatMoney, HERO_ASSET_PATHS } from '../data/globalLocations';
import { CurrencySelector } from './CurrencySelector';
import { formatFullDateTime, getDateKey, getTimestampMillis } from '../lib/presence';
import {
  DEFAULT_WALLET_PRIVACY_PREFS,
  hashWalletPin,
  loadWalletPrivacyPrefs,
  maskCounterpartyText,
  useWalletPrivacyPrefs,
  verifyWalletPin,
  WalletPrivacyPrefs,
} from '../lib/walletPrivacy';
import {
  ADMIN_TREASURY_TARGET_USD,
  calculateTransferFee,
  DEFAULT_WALLET_SETTINGS,
  doesTransferNeedApproval,
  PublicProfile,
  WalletAccount,
  WalletGlobalSettings,
  WalletSendPrefill,
  WalletTransaction,
  WalletUserPermission,
  WalletVaultKind,
} from '../types/sharekaroo';
import { t } from '../i18n/translations';

interface WalletViewProps {
  profile: PublicProfile | null;
  wallet: WalletAccount | null;
  transactions: WalletTransaction[];
  directoryProfiles: PublicProfile[];
  preferredCurrency: string;
  onChangeCurrency: (code: string) => void;
  language: string;
  isOnline: boolean;
  isPrimaryAdmin?: boolean;
  walletSettings?: WalletGlobalSettings;
  walletPermission?: WalletUserPermission | null;
  blockedUidSet?: Set<string>;
  hideBalance: boolean;
  onToggleHideBalance: () => void;
  onOpenSendModal: (prefill: WalletSendPrefill) => void;
  onOpenAdminWallet?: () => void;
  onRequireAuth: () => void;
}

type LedgerTypeFilter =
  | 'all'
  | 'incoming'
  | 'sent'
  | 'vault'
  | 'gifts'
  | 'donations'
  | 'market'
  | 'topup'
  | 'pending_admin';

type DatePreset = 'all' | 'today' | '7d' | '30d' | 'custom';
type SortMode = 'newest' | 'oldest' | 'highest' | 'lowest';
type ActionHubTab = 'send' | 'receive' | 'vault' | 'topup';

const MASK = '••••••••';

const AUTO_LOCK_STOPS = [
  { seconds: 0, label: 'Off' },
  { seconds: 30, label: '30s' },
  { seconds: 60, label: '1m' },
  { seconds: 180, label: '3m' },
  { seconds: 300, label: '5m' },
] as const;

export const WalletView: React.FC<WalletViewProps> = ({
  profile,
  wallet,
  transactions,
  directoryProfiles,
  preferredCurrency,
  onChangeCurrency,
  language,
  isOnline,
  isPrimaryAdmin = false,
  walletSettings = DEFAULT_WALLET_SETTINGS,
  walletPermission = null,
  blockedUidSet,
  hideBalance,
  onToggleHideBalance,
  onOpenSendModal,
  onOpenAdminWallet,
  onRequireAuth,
}) => {
  // Privacy prefs & Lock state
  const [privacyPrefs, setPrivacyPrefs] = useWalletPrivacyPrefs(profile?.uid);
  const [pinUnlocked, setPinUnlocked] = useState<boolean>(() => {
    const loaded = loadWalletPrivacyPrefs(profile?.uid);
    return !loaded.pinHash;
  });
  const [autoBlurred, setAutoBlurred] = useState(false);
  const [peekUntilMs, setPeekUntilMs] = useState<number>(0);
  const [pinEntry, setPinEntry] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [showPinSetupModal, setShowPinSetupModal] = useState(false);
  const [currentPinInput, setCurrentPinInput] = useState('');
  const [newPinInput, setNewPinInput] = useState('');
  const [confirmPinInput, setConfirmPinInput] = useState('');
  const [pinSetupError, setPinSetupError] = useState<string | null>(null);
  const [savingPin, setSavingPin] = useState(false);

  // Menus & Drawers
  const [slideDrawerOpen, setSlideDrawerOpen] = useState(false);
  const [cardMenuOpen, setCardMenuOpen] = useState<'current' | 'save' | null>(null);
  const [openTxMenuId, setOpenTxMenuId] = useState<string | null>(null);
  const [revealedTxIds, setRevealedTxIds] = useState<Record<string, boolean>>({});

  // Action Hub
  const [actionTab, setActionTab] = useState<ActionHubTab>('send');
  const [quickSendAmount, setQuickSendAmount] = useState<string>('25');
  const [quickSendNote, setQuickSendNote] = useState<string>('');
  const [explorerSlideSearch, setExplorerSlideSearch] = useState('');
  const explorerRailRef = useRef<HTMLDivElement | null>(null);

  // Receive & Request Money state
  const [requestTargetUid, setRequestTargetUid] = useState<string>('');
  const [requestAmountUsd, setRequestAmountUsd] = useState<string>('25');
  const [requestNote, setRequestNote] = useState<string>('');
  const [sendingRequest, setSendingRequest] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [claimingAll, setClaimingAll] = useState(false);

  // Ledger state
  const [filter, setFilter] = useState<LedgerTypeFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('newest');
  const ledgerSectionRef = useRef<HTMLElement | null>(null);
  const hubSectionRef = useRef<HTMLElement | null>(null);

  // Top-up state
  const [topUpAmount, setTopUpAmount] = useState<string>('100');
  const [topUpSource, setTopUpSource] = useState<string>('Global Card •••• 4242');
  const [toppingUp, setToppingUp] = useState(false);

  // Vault internal transfer state (Current <-> Save) — always FREE
  const [vaultDirection, setVaultDirection] = useState<'current_to_save' | 'save_to_current'>('current_to_save');
  const [vaultAmount, setVaultAmount] = useState<string>('50');
  const [vaultNote, setVaultNote] = useState<string>('');
  const [movingVault, setMovingVault] = useState(false);

  // Savings goal editor
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalInput, setGoalInput] = useState<string>('');
  const [savingGoal, setSavingGoal] = useState(false);

  // Claim / Refund / Admin Treasury Sync / Receipt state
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [refundingId, setRefundingId] = useState<string | null>(null);
  const [syncingTreasury, setSyncingTreasury] = useState(false);
  const [receiptTx, setReceiptTx] = useState<WalletTransaction | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Reset PIN unlock gate whenever active profile switches
  useEffect(() => {
    const loaded = loadWalletPrivacyPrefs(profile?.uid);
    setPinUnlocked(!loaded.pinHash);
    setAutoBlurred(false);
    setPinEntry('');
    setPinError(null);
  }, [profile?.uid]);



  // Peek 5-second countdown clear
  useEffect(() => {
    if (!peekUntilMs) return;
    const remaining = peekUntilMs - Date.now();
    if (remaining <= 0) {
      setPeekUntilMs(0);
      return;
    }
    const timer = window.setTimeout(() => setPeekUntilMs(0), remaining);
    return () => window.clearTimeout(timer);
  }, [peekUntilMs]);

  // Tab switch / Window blur auto-guard
  useEffect(() => {
    if (!privacyPrefs.autoBlurOnTabSwitch) return;
    const triggerGuard = () => {
      if (privacyPrefs.pinHash) {
        setPinUnlocked(false);
      } else {
        setAutoBlurred(true);
      }
    };
    const handleVisibility = () => {
      if (document.hidden) {
        triggerGuard();
      }
    };
    window.addEventListener('blur', triggerGuard);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('blur', triggerGuard);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [privacyPrefs.autoBlurOnTabSwitch, privacyPrefs.pinHash]);

  // Idle auto-lock timer when PIN is configured
  useEffect(() => {
    if (!privacyPrefs.pinHash || !pinUnlocked || privacyPrefs.autoLockSeconds <= 0) return;
    let timerId = window.setTimeout(() => setPinUnlocked(false), privacyPrefs.autoLockSeconds * 1000);
    const resetIdle = () => {
      window.clearTimeout(timerId);
      timerId = window.setTimeout(() => setPinUnlocked(false), privacyPrefs.autoLockSeconds * 1000);
    };
    const events: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, resetIdle, { passive: true }));
    return () => {
      window.clearTimeout(timerId);
      events.forEach((ev) => window.removeEventListener(ev, resetIdle));
    };
  }, [privacyPrefs.pinHash, privacyPrefs.autoLockSeconds, pinUnlocked]);

  // Close floating dropdowns on outside click
  useEffect(() => {
    if (!cardMenuOpen && !openTxMenuId) return;
    const handleDocClick = () => {
      setCardMenuOpen(null);
      setOpenTxMenuId(null);
    };
    window.addEventListener('click', handleDocClick);
    return () => window.removeEventListener('click', handleDocClick);
  }, [cardMenuOpen, openTxMenuId]);

  const updatePrivacyPref = <K extends keyof WalletPrivacyPrefs>(
    key: K,
    value: WalletPrivacyPrefs[K]
  ) => {
    setPrivacyPrefs((prev) => ({ ...prev, [key]: value }));
  };

  const peerExplorers = useMemo(() => {
    const q = explorerSlideSearch.trim().toLowerCase();
    return directoryProfiles.filter((u) => {
      if (profile && u.uid === profile.uid) return false;
      if (blockedUidSet?.has(u.uid)) return false;
      if (!q) return true;
      return `${u.displayName} ${u.username} ${u.country}`.toLowerCase().includes(q);
    });
  }, [directoryProfiles, profile, blockedUidSet, explorerSlideSearch]);

  const allOtherExplorers = useMemo(
    () =>
      directoryProfiles.filter(
        (u) => (!profile || u.uid !== profile.uid) && !blockedUidSet?.has(u.uid)
      ),
    [directoryProfiles, profile, blockedUidSet]
  );

  useEffect(() => {
    if (!requestTargetUid && allOtherExplorers.length > 0) {
      setRequestTargetUid(allOtherExplorers[0].uid);
    }
  }, [requestTargetUid, allOtherExplorers]);

  const currentBalance = wallet?.balanceUsd ?? 0;
  const savingsBalance = wallet?.savingsUsd ?? 0;
  const totalBalance = Number((currentBalance + savingsBalance).toFixed(2));
  const savingsGoal = wallet?.savingsGoalUsd ?? 0;

  const isPeeking = peekUntilMs > Date.now();
  const effectiveHideCurrent = !isPeeking && (hideBalance || privacyPrefs.hideCurrentWallet || autoBlurred);
  const effectiveHideSave = !isPeeking && (hideBalance || privacyPrefs.hideSaveWallet || autoBlurred);
  const effectiveHideTotal = !isPeeking && (hideBalance || privacyPrefs.hideCurrentWallet || privacyPrefs.hideSaveWallet || autoBlurred);

  const isTeamWalletAdmin = Boolean(walletPermission?.teamApproved);
  const isAccountBanned = !isPrimaryAdmin && walletPermission?.accountStatus === 'banned';
  const isAccountBlocked = !isPrimaryAdmin && walletPermission?.accountStatus === 'blocked';
  const isWalletHiddenByAdmin =
    !isPrimaryAdmin &&
    !isTeamWalletAdmin &&
    (walletSettings.walletsEnabled === false || walletPermission?.walletVisible === false);
  const canTransferOut =
    isPrimaryAdmin ||
    (!isAccountBanned && !isAccountBlocked && walletPermission?.canTransfer !== false);
  const canUseSavings =
    isPrimaryAdmin ||
    (!isAccountBanned && !isAccountBlocked && walletPermission?.canUseSavings !== false);

  const displayAmount = (usd: number, vaultScope: 'total' | 'current' | 'save' = 'total') => {
    const hidden =
      vaultScope === 'current'
        ? effectiveHideCurrent
        : vaultScope === 'save'
        ? effectiveHideSave
        : effectiveHideTotal;
    return hidden ? MASK : formatMoney(usd, preferredCurrency);
  };

  const sortedBaseTxs = useMemo(() => {
    return [...transactions].sort(
      (a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt)
    );
  }, [transactions]);

  const pendingClaims = useMemo(() => {
    if (!profile) return [];
    return sortedBaseTxs.filter(
      (tx) => tx.recipientId === profile.uid && tx.status === 'pending_claim'
    );
  }, [sortedBaseTxs, profile]);

  const pendingAdminApprovalTxs = useMemo(() => {
    if (!profile) return [];
    return sortedBaseTxs.filter(
      (tx) => tx.senderId === profile.uid && tx.status === 'pending_admin'
    );
  }, [sortedBaseTxs, profile]);

  const recentSentPeers = useMemo(() => {
    if (!profile) return [];
    const seen = new Set<string>();
    const list: WalletTransaction[] = [];
    for (const tx of sortedBaseTxs) {
      if (
        tx.senderId === profile.uid &&
        tx.recipientId !== profile.uid &&
        tx.kind !== 'vault_transfer' &&
        tx.kind !== 'topup' &&
        !seen.has(tx.recipientId)
      ) {
        seen.add(tx.recipientId);
        list.push(tx);
        if (list.length >= 4) break;
      }
    }
    return list;
  }, [sortedBaseTxs, profile]);

  const filteredTxs = useMemo(() => {
    if (!profile) return [];
    const q = searchQuery.trim().toLowerCase();
    const now = Date.now();
    const todayKey = getDateKey(now);

    const list = sortedBaseTxs.filter((tx) => {
      if (filter === 'incoming' && (tx.recipientId !== profile.uid || tx.kind === 'vault_transfer')) return false;
      if (filter === 'sent' && (tx.senderId !== profile.uid || tx.kind === 'topup' || tx.kind === 'vault_transfer')) return false;
      if (filter === 'vault' && tx.kind !== 'vault_transfer') return false;
      if (filter === 'gifts' && tx.kind !== 'gift') return false;
      if (filter === 'donations' && tx.kind !== 'donation') return false;
      if (filter === 'market' && tx.kind !== 'market_payment') return false;
      if (filter === 'topup' && tx.kind !== 'topup') return false;
      if (filter === 'pending_admin' && tx.status !== 'pending_admin') return false;

      if (q) {
        const hay = `${tx.id} ${tx.senderName} ${tx.senderUsername} ${tx.recipientName} ${tx.recipientUsername} ${tx.note} ${tx.giftName || ''} ${tx.adminNote || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      const ms = getTimestampMillis(tx.createdAt);
      if (datePreset === 'today') {
        if (getDateKey(ms) !== todayKey) return false;
      } else if (datePreset === '7d') {
        if (ms > 0 && now - ms > 7 * 86_400_000) return false;
      } else if (datePreset === '30d') {
        if (ms > 0 && now - ms > 30 * 86_400_000) return false;
      } else if (datePreset === 'custom') {
        const key = getDateKey(ms);
        if (fromDate && key && key < fromDate) return false;
        if (toDate && key && key > toDate) return false;
      }

      return true;
    });

    if (sortMode === 'oldest') {
      list.sort((a, b) => getTimestampMillis(a.createdAt) - getTimestampMillis(b.createdAt));
    } else if (sortMode === 'highest') {
      list.sort((a, b) => b.amountUsd - a.amountUsd);
    } else if (sortMode === 'lowest') {
      list.sort((a, b) => a.amountUsd - b.amountUsd);
    }
    return list;
  }, [sortedBaseTxs, filter, searchQuery, datePreset, fromDate, toDate, sortMode, profile]);

  const filteredTotals = useMemo(() => {
    if (!profile) return { inflow: 0, outflow: 0, vault: 0 };
    let inflow = 0;
    let outflow = 0;
    let vault = 0;
    for (const tx of filteredTxs) {
      if (tx.kind === 'vault_transfer') {
        vault += tx.amountUsd;
      } else if (tx.kind === 'topup' || tx.recipientId === profile.uid) {
        inflow += tx.amountUsd;
      } else if (tx.senderId === profile.uid) {
        outflow += tx.amountUsd;
      }
    }
    return {
      inflow: Number(inflow.toFixed(2)),
      outflow: Number(outflow.toFixed(2)),
      vault: Number(vault.toFixed(2)),
    };
  }, [filteredTxs, profile]);

  if (!profile || !wallet) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
        <Wallet className="w-8 h-8 text-teal-600 dark:text-teal-400 mx-auto mb-3" />
        <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
          {t(language, 'wallet')}
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
          Sign in to unlock your dual Current &amp; Save Wallets, send or request money globally, unwrap gifts, and inspect timestamped records.
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="mt-4 px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 min-h-[40px]"
        >
          {t(language, 'signIn')}
        </button>
      </div>
    );
  }

  if (isWalletHiddenByAdmin || isAccountBanned) {
    return (
      <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
        <ShieldAlert className="w-9 h-9 text-rose-600 dark:text-rose-400 mx-auto" />
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          {isAccountBanned
            ? 'Wallet Access Suspended by Administration'
            : walletSettings.walletsEnabled === false
            ? 'Wallet Module Temporarily Paused by Administration'
            : 'Wallet Access Disabled for Your Account'}
        </h2>
        <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md mx-auto">
          {walletPermission?.adminNote
            ? walletPermission.adminNote
            : 'An administrator has hidden or suspended wallet visibility for this account. Contact ShareKaroo Administration if you need review.'}
        </p>
      </div>
    );
  }

  // PIN Privacy Lock Screen — renders before exposing any financial values in DOM
  if (privacyPrefs.pinHash && !pinUnlocked) {
    const handleUnlockSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!pinEntry.trim()) {
        setPinError('Enter your Wallet Privacy PIN.');
        return;
      }
      const ok = await verifyWalletPin(pinEntry, profile.uid, privacyPrefs.pinHash);
      if (!ok) {
        setPinError('Incorrect Wallet Privacy PIN.');
        return;
      }
      setPinUnlocked(true);
      setAutoBlurred(false);
      setPinEntry('');
      setPinError(null);
    };

    return (
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-10 text-center max-w-md mx-auto space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-slate-900 dark:bg-teal-600 text-white flex items-center justify-center mx-auto">
          <Lock className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Wallet Privacy Guard Locked
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Enter your 4–6 digit Wallet Privacy PIN for @{profile.username} to reveal Current Wallet, Save Wallet, Send &amp; Receive tools.
          </p>
        </div>
        <form onSubmit={handleUnlockSubmit} className="space-y-3">
          <input
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            value={pinEntry}
            onChange={(e) => {
              setPinEntry(e.target.value.replace(/\D/g, ''));
              setPinError(null);
            }}
            placeholder="••••"
            aria-label="Wallet Privacy PIN"
            className="w-full text-center tracking-[0.5em] text-lg font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-3 text-slate-900 dark:text-white min-h-[48px]"
          />
          {pinError && (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{pinError}</p>
          )}
          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 min-h-[44px]"
          >
            <Unlock className="w-4 h-4" />
            <span>Unlock Wallets</span>
          </button>
        </form>
      </section>
    );
  }

  const feeSample = calculateTransferFee(100, walletSettings, isPrimaryAdmin);
  const approvalNeededSample = doesTransferNeedApproval(100, walletSettings, walletPermission, isPrimaryAdmin);

  const currentSharePct =
    totalBalance > 0 ? Math.round((currentBalance / totalBalance) * 100) : 100;
  const saveSharePct = Math.max(0, 100 - currentSharePct);
  const savingsPct =
    savingsGoal > 0 ? Math.min(100, Math.round((savingsBalance / savingsGoal) * 100)) : 0;
  const maxVaultSource = vaultDirection === 'current_to_save' ? currentBalance : savingsBalance;
  const numericVaultAmount = Math.max(0, Math.min(maxVaultSource, Number(vaultAmount) || 0));
  const projectedCurrentAfterMove =
    vaultDirection === 'current_to_save'
      ? Math.max(0, Number((currentBalance - numericVaultAmount).toFixed(2)))
      : Number((currentBalance + numericVaultAmount).toFixed(2));
  const projectedSaveAfterMove =
    vaultDirection === 'current_to_save'
      ? Number((savingsBalance + numericVaultAmount).toFixed(2))
      : Math.max(0, Number((savingsBalance - numericVaultAmount).toFixed(2)));

  const jumpToHub = (tab: ActionHubTab) => {
    setActionTab(tab);
    setSlideDrawerOpen(false);
    hubSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const jumpToLedger = (nextFilter?: LedgerTypeFilter) => {
    if (nextFilter) setFilter(nextFilter);
    setSlideDrawerOpen(false);
    ledgerSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleCopyText = async (key: string, value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setFeedback({ type: 'success', text: `${label} copied cleanly.` });
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      setFeedback({ type: 'error', text: 'Clipboard permission unavailable in this browser.' });
    }
  };

  const handleSyncAdminTreasury = async () => {
    if (!isPrimaryAdmin || !isOnline || syncingTreasury) return;
    setSyncingTreasury(true);
    setFeedback(null);
    try {
      await updateDoc(doc(db, 'wallets', profile.uid), {
        balanceUsd: ADMIN_TREASURY_TARGET_USD,
        updatedAt: serverTimestamp(),
      });
      setFeedback({
        type: 'success',
        text: `Admin Current Wallet synchronized to ${formatMoney(ADMIN_TREASURY_TARGET_USD, preferredCurrency)} ($100,000,000,000,000 USD).`,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `wallets/${profile.uid}`);
      setFeedback({ type: 'error', text: 'Unable to sync Admin Treasury balance right now.' });
    } finally {
      setSyncingTreasury(false);
    }
  };

  const handleTopUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline || isAccountBlocked || isAccountBanned) return;
    const amt = Number(topUpAmount);
    const maxTopup = isPrimaryAdmin ? 1_000_000_000_000 : 2500;
    if (!Number.isFinite(amt) || amt <= 0 || amt > maxTopup) {
      setFeedback({
        type: 'error',
        text: isPrimaryAdmin
          ? 'Enter a valid deposit amount up to $1,000,000,000,000 USD.'
          : 'Enter a top-up amount between $1 and $2,500 USD.',
      });
      return;
    }
    setToppingUp(true);
    setFeedback(null);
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
        kind: 'topup',
        amountUsd: rounded,
        feeUsd: 0,
        netAmountUsd: rounded,
        currency: preferredCurrency,
        toVault: 'current' as WalletVaultKind,
        note: `Current Wallet deposit via ${topUpSource}`,
        status: 'claimed',
        createdAt: serverTimestamp(),
      });

      await updateDoc(doc(db, 'wallets', profile.uid), {
        balanceUsd: Number((currentBalance + rounded).toFixed(2)),
        updatedAt: serverTimestamp(),
      });
      setFeedback({
        type: 'success',
        text: `Deposited ${formatMoney(rounded, preferredCurrency)} into your Current Wallet.`,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `wallets/${profile.uid}`);
      setFeedback({ type: 'error', text: 'Top-up failed. Please verify connection and limits.' });
    } finally {
      setToppingUp(false);
    }
  };

  const executeVaultMove = async (
    direction: 'current_to_save' | 'save_to_current',
    rawAmount: number,
    customMemo?: string
  ) => {
    if (!isOnline || !canUseSavings || movingVault) return;
    const fromVault: WalletVaultKind = direction === 'current_to_save' ? 'current' : 'savings';
    const toVault: WalletVaultKind = direction === 'current_to_save' ? 'savings' : 'current';
    const availableSource = fromVault === 'current' ? currentBalance : savingsBalance;

    if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
      setFeedback({ type: 'error', text: 'Enter a valid amount to transfer between Current & Save wallets.' });
      return;
    }
    const rounded = Number(rawAmount.toFixed(2));
    if (rounded > availableSource) {
      setFeedback({
        type: 'error',
        text: `Insufficient funds in ${fromVault === 'current' ? 'Current Wallet' : 'Save Wallet'} (${formatMoney(availableSource, preferredCurrency)} available).`,
      });
      return;
    }

    setMovingVault(true);
    setFeedback(null);
    try {
      const nextCurrent =
        fromVault === 'current'
          ? Number(Math.max(0, currentBalance - rounded).toFixed(2))
          : Number((currentBalance + rounded).toFixed(2));
      const nextSavings =
        fromVault === 'savings'
          ? Number(Math.max(0, savingsBalance - rounded).toFixed(2))
          : Number((savingsBalance + rounded).toFixed(2));

      const txRef = doc(collection(db, 'transactions'));
      const cleanNote = (customMemo ?? vaultNote).trim().slice(0, 180);
      const ledgerNote = privacyPrefs.incognitoVaultMemos
        ? 'Private Vault Rebalance'
        : cleanNote ||
          `Free instant transfer: ${fromVault === 'current' ? 'Current' : 'Save'} Wallet → ${toVault === 'current' ? 'Current' : 'Save'} Wallet`;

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
        note: ledgerNote,
        status: 'claimed',
        createdAt: serverTimestamp(),
      });

      await updateDoc(doc(db, 'wallets', profile.uid), {
        balanceUsd: nextCurrent,
        savingsUsd: nextSavings,
        updatedAt: serverTimestamp(),
      });

      setVaultNote('');
      setFeedback({
        type: 'success',
        text: `Free instant transfer complete: moved ${formatMoney(rounded, preferredCurrency)} (${fromVault === 'current' ? 'Current → Save' : 'Save → Current'}).`,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `wallets/${profile.uid}`);
      setFeedback({ type: 'error', text: 'Unable to move funds between vaults right now.' });
    } finally {
      setMovingVault(false);
    }
  };

  const handleVaultTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeVaultMove(vaultDirection, Number(vaultAmount));
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline || savingGoal) return;
    const val = Math.max(0, Number(goalInput) || 0);
    setSavingGoal(true);
    try {
      await updateDoc(doc(db, 'wallets', profile.uid), {
        savingsGoalUsd: Number(val.toFixed(2)),
        updatedAt: serverTimestamp(),
      });
      setEditingGoal(false);
      setFeedback({ type: 'success', text: 'Save Wallet goal updated.' });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `wallets/${profile.uid}`);
    } finally {
      setSavingGoal(false);
    }
  };

  const handleClaimTransaction = async (tx: WalletTransaction) => {
    if (!isOnline || tx.status !== 'pending_claim' || tx.recipientId !== profile.uid || claimingId === tx.id) return;
    setClaimingId(tx.id);
    setFeedback(null);
    try {
      const txRef = doc(db, 'transactions', tx.id);
      const freshTx = await getDoc(txRef);
      if (!freshTx.exists() || freshTx.data()?.status !== 'pending_claim') {
        setFeedback({ type: 'error', text: 'This transfer has already been claimed or updated.' });
        return;
      }
      await updateDoc(txRef, {
        status: 'claimed',
        claimedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'wallets', profile.uid), {
        balanceUsd: Number((currentBalance + tx.amountUsd).toFixed(2)),
        totalReceivedUsd: Number((wallet.totalReceivedUsd + tx.amountUsd).toFixed(2)),
        totalGiftsReceived: tx.kind === 'gift' ? increment(1) : wallet.totalGiftsReceived,
        updatedAt: serverTimestamp(),
      });
      if (tx.kind === 'gift') {
        await updateDoc(doc(db, 'publicProfiles', profile.uid), {
          giftsReceivedCount: increment(1),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      setFeedback({
        type: 'success',
        text:
          tx.kind === 'gift'
            ? `Unwrapped ${tx.giftEmoji || '🎁'} ${tx.giftName || 'Gift'} (+${formatMoney(tx.amountUsd, preferredCurrency)} credited to Current Wallet).`
            : `Claimed ${formatMoney(tx.amountUsd, preferredCurrency)} into your Current Wallet from @${tx.senderUsername}.`,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `transactions/${tx.id}`);
    } finally {
      setClaimingId(null);
    }
  };

  const handleClaimAllPending = async () => {
    if (!isOnline || claimingAll || pendingClaims.length === 0) return;
    setClaimingAll(true);
    setFeedback(null);
    let runningBalance = currentBalance;
    let runningReceived = wallet.totalReceivedUsd;
    let claimedCount = 0;
    let totalClaimedUsd = 0;
    let giftsIncremented = 0;

    try {
      for (const tx of pendingClaims) {
        const txRef = doc(db, 'transactions', tx.id);
        const freshTx = await getDoc(txRef);
        if (!freshTx.exists() || freshTx.data()?.status !== 'pending_claim') continue;

        await updateDoc(txRef, {
          status: 'claimed',
          claimedAt: serverTimestamp(),
        });

        runningBalance = Number((runningBalance + tx.amountUsd).toFixed(2));
        runningReceived = Number((runningReceived + tx.amountUsd).toFixed(2));
        totalClaimedUsd = Number((totalClaimedUsd + tx.amountUsd).toFixed(2));
        claimedCount += 1;

        await updateDoc(doc(db, 'wallets', profile.uid), {
          balanceUsd: runningBalance,
          totalReceivedUsd: runningReceived,
          totalGiftsReceived: tx.kind === 'gift' ? increment(1) : wallet.totalGiftsReceived,
          updatedAt: serverTimestamp(),
        });

        if (tx.kind === 'gift') {
          giftsIncremented += 1;
        }
      }

      if (giftsIncremented > 0) {
        await updateDoc(doc(db, 'publicProfiles', profile.uid), {
          giftsReceivedCount: increment(giftsIncremented),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }

      if (claimedCount > 0) {
        setFeedback({
          type: 'success',
          text: `Claimed ${claimedCount} incoming transfer${claimedCount === 1 ? '' : 's'} (+${formatMoney(totalClaimedUsd, preferredCurrency)}) into Current Wallet.`,
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `wallets/${profile.uid}`);
      setFeedback({ type: 'error', text: 'Batch claim interrupted; please retry remaining items.' });
    } finally {
      setClaimingAll(false);
    }
  };

  const handleSendPaymentRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline || sendingRequest) return;
    const recipient = allOtherExplorers.find((u) => u.uid === requestTargetUid);
    const amt = Number(requestAmountUsd);
    if (!recipient) {
      setFeedback({ type: 'error', text: 'Select an explorer to send your Receive Request to.' });
      return;
    }
    if (!Number.isFinite(amt) || amt <= 0 || amt > 50000) {
      setFeedback({ type: 'error', text: 'Enter a request amount between $0.50 and $50,000 USD.' });
      return;
    }
    setSendingRequest(true);
    setFeedback(null);
    try {
      const rounded = Number(amt.toFixed(2));
      const senderLabel = privacyPrefs.hideReceiveName
        ? `@${profile.username}`
        : `${profile.displayName} (@${profile.username})`;
      const cleanNote = requestNote.trim().slice(0, 140);
      await addDoc(collection(db, 'notifications'), {
        recipientId: recipient.uid,
        actorId: profile.uid,
        actorName: (privacyPrefs.hideReceiveName ? `@${profile.username}` : profile.displayName).slice(0, 64),
        type: 'wallet_alert',
        title: `Payment Request: ${formatMoney(rounded, preferredCurrency)}`.slice(0, 120),
        body: `${senderLabel} requested ${formatMoney(rounded, preferredCurrency)}${cleanNote ? ` — "${cleanNote}"` : '. Open Wallet to send.'}`.slice(0, 300),
        targetSection: 'wallet',
        targetId: profile.uid,
        read: false,
        createdAt: serverTimestamp(),
      });
      setRequestNote('');
      setFeedback({
        type: 'success',
        text: `Receive request for ${formatMoney(rounded, preferredCurrency)} sent to @${recipient.username}.`,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'notifications');
      setFeedback({ type: 'error', text: 'Unable to send payment request right now.' });
    } finally {
      setSendingRequest(false);
    }
  };

  const handleRefundRejected = async (tx: WalletTransaction) => {
    if (!isOnline || tx.status !== 'rejected' || tx.senderId !== profile.uid || refundingId === tx.id) return;
    setRefundingId(tx.id);
    setFeedback(null);
    try {
      const txRef = doc(db, 'transactions', tx.id);
      const fresh = await getDoc(txRef);
      if (!fresh.exists() || fresh.data()?.status !== 'rejected') {
        setFeedback({ type: 'error', text: 'Transfer refund already processed.' });
        return;
      }
      const refundTotal = Number((tx.amountUsd + (tx.feeUsd || 0)).toFixed(2));
      await updateDoc(txRef, { status: 'refunded' });
      await updateDoc(doc(db, 'wallets', profile.uid), {
        balanceUsd: Number((currentBalance + refundTotal).toFixed(2)),
        updatedAt: serverTimestamp(),
      });
      setFeedback({
        type: 'success',
        text: `Refunded ${formatMoney(refundTotal, preferredCurrency)} back to your Current Wallet.`,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `transactions/${tx.id}`);
    } finally {
      setRefundingId(null);
    }
  };

  const handleExportLedgerCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const headers = [
      'TransactionID',
      'DateTime',
      'Kind',
      'Direction',
      'Sender',
      'Recipient',
      'AmountUSD',
      'FeeUSD',
      'NetUSD',
      'Status',
      'Note',
    ];
    const rows = filteredTxs.map((tx) => {
      const dir =
        tx.kind === 'vault_transfer'
          ? `${tx.fromVault || 'current'}->${tx.toVault || 'savings'}`
          : tx.senderId === profile.uid && tx.recipientId === profile.uid
          ? 'self'
          : tx.recipientId === profile.uid
          ? 'received'
          : 'sent';
      return [
        tx.id,
        formatFullDateTime(tx.createdAt),
        tx.kind,
        dir,
        `@${tx.senderUsername}`,
        `@${tx.recipientUsername}`,
        tx.amountUsd,
        tx.feeUsd ?? 0,
        tx.netAmountUsd ?? tx.amountUsd,
        tx.status,
        tx.note,
      ];
    });
    const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sharekaroo-wallet-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback({ type: 'success', text: `Exported ${filteredTxs.length} ledger records to CSV.` });
  };

  const handleSavePinSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinSetupError(null);
    if (privacyPrefs.pinHash) {
      const validOld = await verifyWalletPin(currentPinInput, profile.uid, privacyPrefs.pinHash);
      if (!validOld) {
        setPinSetupError('Current PIN does not match.');
        return;
      }
    }
    if (!/^\d{4,6}$/.test(newPinInput)) {
      setPinSetupError('Enter a 4 to 6 digit numeric PIN.');
      return;
    }
    if (newPinInput !== confirmPinInput) {
      setPinSetupError('New PIN and confirmation do not match.');
      return;
    }
    setSavingPin(true);
    try {
      const hash = await hashWalletPin(newPinInput, profile.uid);
      updatePrivacyPref('pinHash', hash);
      setPinUnlocked(true);
      setShowPinSetupModal(false);
      setCurrentPinInput('');
      setNewPinInput('');
      setConfirmPinInput('');
      setFeedback({ type: 'success', text: 'Wallet Privacy PIN enabled and secured locally.' });
    } finally {
      setSavingPin(false);
    }
  };

  const handleRemovePin = async () => {
    if (privacyPrefs.pinHash) {
      const validOld = await verifyWalletPin(currentPinInput, profile.uid, privacyPrefs.pinHash);
      if (!validOld) {
        setPinSetupError('Enter your current PIN above to remove PIN protection.');
        return;
      }
    }
    updatePrivacyPref('pinHash', '');
    setPinUnlocked(true);
    setShowPinSetupModal(false);
    setCurrentPinInput('');
    setNewPinInput('');
    setConfirmPinInput('');
    setFeedback({ type: 'success', text: 'Wallet Privacy PIN removed.' });
  };

  const scrollExplorerRail = (dir: -1 | 1) => {
    explorerRailRef.current?.scrollBy({ left: dir * 240, behavior: 'smooth' });
  };

  const receiveHandle = `@${profile.username}`;
  const receiveLink =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?pay=${encodeURIComponent(profile.username)}`
      : `https://sharekaroo.app/?pay=${encodeURIComponent(profile.username)}`;

  return (
    <div className="space-y-5">
      {/* Screen Blur Auto-Guard Strip when Tab-Switch Privacy is triggered without PIN */}
      {autoBlurred && !privacyPrefs.pinHash && (
        <section className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 p-3.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-amber-900 dark:text-amber-200">
            <ShieldCheck className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>
              <strong>Tab-Switch Privacy Guard</strong> masked balances when you switched windows.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setAutoBlurred(false)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold min-h-[34px]"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Reveal Safely</span>
          </button>
        </section>
      )}

      {/* Primary Admin $100T Treasury Sync Bar */}
      {isPrimaryAdmin && (
        <section className="rounded-xl border border-teal-200 dark:border-teal-900 bg-teal-50/70 dark:bg-teal-950/30 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Landmark className="w-5 h-5 text-teal-600 dark:text-teal-400 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 dark:text-white">
                Primary Admin Treasury ($100,000,000,000,000 USD Allocation)
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                Treasury Current: {displayAmount(currentBalance, 'current')} · Reserve Save:{' '}
                {displayAmount(savingsBalance, 'save')}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {currentBalance < ADMIN_TREASURY_TARGET_USD && (
              <button
                type="button"
                onClick={handleSyncAdminTreasury}
                disabled={syncingTreasury || !isOnline}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-50 min-h-[38px]"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingTreasury ? 'animate-spin' : ''}`} />
                <span>{syncingTreasury ? 'Syncing...' : 'Sync $100T Treasury'}</span>
              </button>
            )}
            {onOpenAdminWallet && (
              <button
                type="button"
                onClick={onOpenAdminWallet}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold hover:opacity-90 min-h-[38px]"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-teal-400" />
                <span>Admin Wallet Console</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </section>
      )}

      {/* Account Restriction Alert (if Blocked or Restricted by Admin) */}
      {(isAccountBlocked || (!isPrimaryAdmin && walletPermission?.accountStatus === 'restricted')) && (
        <section className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 p-4 flex items-start gap-3">
          <Ban className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-900 dark:text-amber-200 space-y-0.5">
            <p className="font-bold">
              {isAccountBlocked
                ? 'Outgoing Transfers Blocked by Administration'
                : 'Wallet Account Restricted — Transfers Under Admin Review'}
            </p>
            <p>
              {walletPermission?.adminNote ||
                'Contact ShareKaroo Administration for instant permission restoration.'}
            </p>
          </div>
        </section>
      )}

      {/* Primary Total Balance & Privacy Command Header */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Total Portfolio (Current + Save) · @{profile.username}
              </p>
              <button
                type="button"
                onClick={onToggleHideBalance}
                aria-label={hideBalance ? 'Show all wallet balances' : 'Hide all wallet balances'}
                title={hideBalance ? 'Show Balances' : 'Hide Balances'}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                {hideBalance ? <Eye className="w-3.5 h-3.5 text-teal-600" /> : <EyeOff className="w-3.5 h-3.5" />}
                <span>{hideBalance ? 'Show All' : 'Hide All'}</span>
              </button>
              <button
                type="button"
                onClick={() => setSlideDrawerOpen(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                <span>
                  {privacyPrefs.pinHash ? 'PIN Shield Active' : 'Privacy Guard'}
                  {privacyPrefs.maskCounterparties ? ' · Stealth' : ''}
                </span>
              </button>
              {isPeeking && (
                <span className="text-[11px] font-mono font-semibold text-teal-600 dark:text-teal-400">
                  Peeking 5s
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-baseline gap-3 mt-1.5">
              <h1 className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white break-all">
                {displayAmount(totalBalance, 'total')}
              </h1>
              {!effectiveHideTotal && preferredCurrency !== 'USD' && (
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  (${totalBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD)
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <CurrencySelector
              value={preferredCurrency}
              onChange={onChangeCurrency}
              ariaLabel="Wallet display currency"
              compact
              showQuickDefaults
              title="Default Wallet & App Currency (USD, EUR, GBP & 160+ World Currencies)"
            />

            <button
              type="button"
              onClick={() => {
                const engagingStealth = !(
                  privacyPrefs.hideSaveWallet &&
                  privacyPrefs.maskCounterparties &&
                  privacyPrefs.autoBlurOnTabSwitch
                );
                setPrivacyPrefs((prev) => ({
                  ...prev,
                  hideCurrentWallet: engagingStealth,
                  hideSaveWallet: engagingStealth,
                  maskCounterparties: engagingStealth,
                  autoBlurOnTabSwitch: engagingStealth,
                  incognitoVaultMemos: engagingStealth,
                }));
                setFeedback({
                  type: 'success',
                  text: engagingStealth
                    ? 'Maximum Privacy Stealth Mode enabled: balances, counterparties, and vault memos are shielded.'
                    : 'Standard Wallet visibility restored.',
                });
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold min-h-[40px] whitespace-nowrap ${
                privacyPrefs.hideSaveWallet && privacyPrefs.maskCounterparties
                  ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-200'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
              title="1-Tap toggle to hide balances, mask names, and enable auto-guard"
            >
              <Lock className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
              <span>
                {privacyPrefs.hideSaveWallet && privacyPrefs.maskCounterparties
                  ? 'Stealth On'
                  : '1-Tap Stealth'}
              </span>
            </button>

            <button
              type="button"
              disabled={!canTransferOut}
              onClick={() => onOpenSendModal({ mode: 'money', target: null })}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold hover:opacity-90 disabled:opacity-40 min-h-[40px] whitespace-nowrap"
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>{t(language, 'sendMoney')}</span>
            </button>

            <button
              type="button"
              onClick={() => jumpToHub('receive')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px] whitespace-nowrap"
            >
              <ArrowDownLeft className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
              <span>Receive</span>
            </button>

            {/* Single Consolidated Privacy & Tools Drawer Trigger */}
            <button
              type="button"
              aria-label="Open wallet privacy and tools drawer"
              onClick={() => {
                setCardMenuOpen(null);
                setOpenTxMenuId(null);
                setSlideDrawerOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px] whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
              <span>Privacy &amp; Tools</span>
            </button>
          </div>
        </div>

        {/* Visual Portfolio Allocation Slidebar (Current vs Save Ratio) */}
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5 text-teal-700 dark:text-teal-300 font-semibold">
              <ArrowUpRight className="w-3.5 h-3.5" />
              Current Wallet {effectiveHideTotal ? '••%' : `${currentSharePct}%`}
            </span>
            <span>Vault Ratio Slidebar</span>
            <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-300 font-semibold">
              <ShieldCheck className="w-3.5 h-3.5" />
              Save Wallet {effectiveHideTotal ? '••%' : `${saveSharePct}%`}
            </span>
          </div>
          <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden flex">
            <div
              className="h-full bg-teal-600 transition-all duration-300"
              style={{ width: `${effectiveHideTotal ? 50 : currentSharePct}%` }}
            />
            <div
              className="h-full bg-amber-500 transition-all duration-300"
              style={{ width: `${effectiveHideTotal ? 50 : saveSharePct}%` }}
            />
          </div>
        </div>

        {/* Dual Wallet Cards: Current Wallet vs Save Wallet */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {/* Current Wallet Card */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3 relative">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Wallet className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  Current Wallet · Everyday Spend &amp; Send
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() =>
                    updatePrivacyPref('hideCurrentWallet', !privacyPrefs.hideCurrentWallet)
                  }
                  aria-label="Toggle Current Wallet visibility"
                  title={privacyPrefs.hideCurrentWallet ? 'Show Current Wallet' : 'Hide Current Wallet'}
                  className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800"
                >
                  {effectiveHideCurrent ? (
                    <Eye className="w-3.5 h-3.5 text-teal-600" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5" />
                  )}
                </button>
                <div className="relative">
                  <button
                    type="button"
                    aria-label="Current Wallet menu"
                    onClick={() =>
                      setCardMenuOpen((prev) => (prev === 'current' ? null : 'current'))
                    }
                    className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800"
                  >
                    <MoreHorizontal className="w-3.5 h-3.5" />
                  </button>
                  {cardMenuOpen === 'current' && (
                    <div className="absolute right-0 mt-1.5 w-48 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1 z-30 text-xs">
                      <button
                        type="button"
                        disabled={!canTransferOut}
                        onClick={() => {
                          setCardMenuOpen(null);
                          onOpenSendModal({ mode: 'money', target: null });
                        }}
                        className="w-full px-3 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2"
                      >
                        <ArrowUpRight className="w-3.5 h-3.5 text-teal-600" />
                        <span>Send Money ↗</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCardMenuOpen(null);
                          setVaultDirection('current_to_save');
                          jumpToHub('vault');
                        }}
                        className="w-full px-3 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2"
                      >
                        <ArrowRight className="w-3.5 h-3.5 text-amber-600" />
                        <span>Move to Save Wallet →</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCardMenuOpen(null);
                          jumpToHub('topup');
                        }}
                        className="w-full px-3 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2"
                      >
                        <Plus className="w-3.5 h-3.5 text-teal-600" />
                        <span>Deposit to Current +</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCardMenuOpen(null);
                          jumpToLedger('sent');
                        }}
                        className="w-full px-3 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2"
                      >
                        <Search className="w-3.5 h-3.5 text-slate-500" />
                        <span>Filter Outgoing Activity</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white break-all">
              {displayAmount(currentBalance, 'current')}
            </p>

            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isPrimaryAdmin
                ? 'Admin Treasury Checking · $0 fee · Instant settlement'
                : canTransferOut
                ? walletSettings.transferFeeEnabled
                  ? `P2P Fee: ${walletSettings.transferFeePercent}% + $${walletSettings.flatFeeUsd} ($100 → ${formatMoney(feeSample.feeUsd, preferredCurrency)})`
                  : 'P2P Transfers: FREE ($0 Fee)'
                : 'Outgoing transfers paused by Admin'}
              {' · '}
              {approvalNeededSample ? 'Check & Balance Approval Active' : 'Instant Speed'}
            </p>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={!canTransferOut}
                onClick={() => onOpenSendModal({ mode: 'money', target: null })}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-slate-900 dark:bg-teal-600 text-white text-[11px] font-semibold hover:opacity-90 disabled:opacity-40"
              >
                <ArrowUpRight className="w-3 h-3" />
                <span>Send ↗</span>
              </button>
              <button
                type="button"
                onClick={() => jumpToHub('receive')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800"
              >
                <ArrowDownLeft className="w-3 h-3 text-teal-600" />
                <span>Receive ↘</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setVaultDirection('current_to_save');
                  jumpToHub('vault');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800"
              >
                <ArrowRight className="w-3 h-3 text-amber-600" />
                <span>Save Vault</span>
              </button>
            </div>
          </div>

          {/* Save Wallet Card */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3 relative">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <PiggyBank className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  Save Wallet · Protected Vault (Free Moves)
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() =>
                    updatePrivacyPref('hideSaveWallet', !privacyPrefs.hideSaveWallet)
                  }
                  aria-label="Toggle Save Wallet stealth visibility"
                  title={privacyPrefs.hideSaveWallet ? 'Show Save Wallet' : 'Stealth Hide Save Wallet'}
                  className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800"
                >
                  {effectiveHideSave ? (
                    <Eye className="w-3.5 h-3.5 text-amber-600" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5" />
                  )}
                </button>
                <div className="relative">
                  <button
                    type="button"
                    aria-label="Save Wallet menu"
                    onClick={() => setCardMenuOpen((prev) => (prev === 'save' ? null : 'save'))}
                    className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800"
                  >
                    <MoreHorizontal className="w-3.5 h-3.5" />
                  </button>
                  {cardMenuOpen === 'save' && (
                    <div className="absolute right-0 mt-1.5 w-52 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1 z-30 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setCardMenuOpen(null);
                          setVaultDirection('current_to_save');
                          jumpToHub('vault');
                        }}
                        className="w-full px-3 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2"
                      >
                        <ArrowRight className="w-3.5 h-3.5 text-teal-600" />
                        <span>Add from Current → Save</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCardMenuOpen(null);
                          setVaultDirection('save_to_current');
                          jumpToHub('vault');
                        }}
                        className="w-full px-3 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2"
                      >
                        <ArrowLeftRight className="w-3.5 h-3.5 text-amber-600" />
                        <span>Withdraw Save → Current</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCardMenuOpen(null);
                          setGoalInput(savingsGoal > 0 ? String(savingsGoal) : '');
                          setEditingGoal((prev) => !prev);
                        }}
                        className="w-full px-3 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2"
                      >
                        <Target className="w-3.5 h-3.5 text-teal-600" />
                        <span>{savingsGoal > 0 ? 'Edit Savings Goal' : 'Set Savings Goal'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCardMenuOpen(null);
                          jumpToLedger('vault');
                        }}
                        className="w-full px-3 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2"
                      >
                        <Search className="w-3.5 h-3.5 text-slate-500" />
                        <span>Filter Save ↔ Current Ledger</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white break-all">
              {displayAmount(savingsBalance, 'save')}
            </p>

            {savingsGoal > 0 ? (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  <span>Goal: {displayAmount(savingsGoal, 'save')}</span>
                  <span className="text-teal-600 dark:text-teal-400 font-semibold">{savingsPct}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-teal-600 transition-all"
                    style={{ width: `${savingsPct}%` }}
                  />
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Locked from external charges · 100% Free &amp; Instant moves with Current Wallet.
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={movingVault || !canUseSavings || currentBalance < 1 || !isOnline}
                onClick={() =>
                  executeVaultMove(
                    'current_to_save',
                    Math.max(1, Number((currentBalance * 0.1).toFixed(2))),
                    'Auto-save 10% into Protected Save Wallet'
                  )
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-amber-600 text-white text-[11px] font-semibold hover:bg-amber-700 disabled:opacity-40"
              >
                <PiggyBank className="w-3 h-3" />
                <span>Save 10% Now →</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setGoalInput(savingsGoal > 0 ? String(savingsGoal) : '');
                  setEditingGoal((prev) => !prev);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800"
              >
                <Target className="w-3 h-3 text-teal-600" />
                <span>{savingsGoal > 0 ? 'Goal' : 'Set Goal'}</span>
              </button>
            </div>

            {editingGoal && (
              <form onSubmit={handleSaveGoal} className="pt-2 space-y-2 border-t border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    step="1"
                    value={goalInput}
                    onChange={(e) => setGoalInput(e.target.value)}
                    placeholder="Savings Goal (USD)"
                    className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-mono tabular-nums min-h-[34px]"
                  />
                  <button
                    type="submit"
                    disabled={savingGoal}
                    className="px-3 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold min-h-[34px]"
                  >
                    Save
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[500, 1000, 5000, 10000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setGoalInput(String(preset))}
                      className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-[10px] font-mono text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800"
                    >
                      ${preset.toLocaleString()}
                    </button>
                  ))}
                </div>
              </form>
            )}
          </div>
        </div>

        {/* 4 Summary Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <ArrowDownLeft className="w-3.5 h-3.5 text-teal-600" />
              <span>Total Received</span>
            </p>
            <p className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
              {displayAmount(wallet.totalReceivedUsd, 'current')}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <ArrowUpRight className="w-3.5 h-3.5 text-slate-500" />
              <span>Total Sent</span>
            </p>
            <p className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
              {displayAmount(wallet.totalSentUsd, 'current')}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Gifts Received / Sent</p>
            <p className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
              {wallet.totalGiftsReceived} / {wallet.totalGiftsSent}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Fees Paid</p>
            <p className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
              {displayAmount(wallet.totalFeesPaidUsd ?? 0, 'current')}
            </p>
          </div>
        </div>
      </section>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-medium flex items-center justify-between gap-2 ${
            feedback.type === 'error'
              ? 'border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300'
              : 'border-teal-200 dark:border-teal-900 bg-teal-50 dark:bg-teal-950/30 text-teal-800 dark:text-teal-200'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss notification"
            className="p-1 opacity-70 hover:opacity-100"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Awaiting Admin Check & Balance Queue (Outgoing) */}
      {pendingAdminApprovalTxs.length > 0 && (
        <section className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/60 dark:bg-amber-950/20 p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>Awaiting Admin Check &amp; Balance Approval ({pendingAdminApprovalTxs.length})</span>
            </h2>
            <span className="text-[11px] font-mono text-amber-700 dark:text-amber-300">
              Held Safely
            </span>
          </div>
          <div className="divide-y divide-amber-200/70 dark:divide-amber-900/50">
            {pendingAdminApprovalTxs.map((tx) => (
              <div key={tx.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    To {maskCounterpartyText(tx.recipientName, privacyPrefs.maskCounterparties)} (
                    {maskCounterpartyText(`@${tx.recipientUsername}`, privacyPrefs.maskCounterparties)}) ·{' '}
                    <span className="uppercase">{tx.kind}</span>
                  </p>
                  <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    Submitted {formatFullDateTime(tx.createdAt)}
                    {tx.feeUsd ? ` · Fee ${formatMoney(tx.feeUsd, preferredCurrency)}` : ''}
                  </p>
                </div>
                <span className="text-xs font-bold font-mono tabular-nums text-amber-700 dark:text-amber-300">
                  {displayAmount(tx.amountUsd, 'current')}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Interactive Send (↗) / Receive (↘) / Vault (⇄) / Top Up (+) Hub */}
      <section
        ref={hubSectionRef}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
      >
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 overflow-x-auto">
          {(
            [
              { id: 'send', label: 'Send ↗', icon: ArrowUpRight },
              {
                id: 'receive',
                label: `Receive ↘${pendingClaims.length > 0 ? ` (${pendingClaims.length})` : ''}`,
                icon: ArrowDownLeft,
              },
              { id: 'vault', label: 'Current ⇄ Save', icon: ArrowLeftRight },
              { id: 'topup', label: 'Deposit +', icon: Plus },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = actionTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActionTab(tab.id)}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold whitespace-nowrap min-h-[38px] transition-colors ${
                  active
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* HUB TAB 1: SEND HUB (↗) */}
        {actionTab === 'send' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <ArrowUpRight className="w-4 h-4 text-teal-600" />
                  <span>Quick Send Explorer Slidebar</span>
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Slide across explorers and tap anyone to launch private encrypted Send Money or Gift dispatch.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="search"
                  value={explorerSlideSearch}
                  onChange={(e) => setExplorerSlideSearch(e.target.value)}
                  placeholder="Find explorer..."
                  aria-label="Filter quick send explorers"
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs min-h-[34px] w-36 sm:w-44"
                />
                <button
                  type="button"
                  aria-label="Slide explorers left"
                  onClick={() => scrollExplorerRail(-1)}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="Slide explorers right"
                  onClick={() => scrollExplorerRail(1)}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {peerExplorers.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                No matching explorers found in directory.
              </p>
            ) : (
              <div
                ref={explorerRailRef}
                className="flex items-stretch gap-2.5 overflow-x-auto pb-1 scroll-smooth"
              >
                {peerExplorers.slice(0, 24).map((peer) => (
                  <button
                    key={peer.uid}
                    type="button"
                    disabled={!canTransferOut}
                    onClick={() =>
                      onOpenSendModal({
                        mode: 'money',
                        target: peer,
                        amountUsd: Number(quickSendAmount) > 0 ? Number(quickSendAmount) : undefined,
                        note: quickSendNote.trim() || undefined,
                      })
                    }
                    className="shrink-0 w-32 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-2.5 text-left hover:border-teal-500 dark:hover:border-teal-500 transition-colors disabled:opacity-40"
                  >
                    <div className="flex items-center justify-between gap-1 mb-1.5">
                      <img
                        src={peer.avatarUrl || HERO_ASSET_PATHS.explorerAvatar}
                        alt={peer.displayName}
                        referrerPolicy="no-referrer"
                        className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                      />
                      <ArrowUpRight className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                    </div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate flex items-center gap-1">
                      <span>{maskCounterpartyText(peer.displayName, privacyPrefs.maskCounterparties)}</span>
                      {peer.verifiedIdentity && <ShieldCheck className="w-3 h-3 text-teal-600 shrink-0" />}
                    </p>
                    <p className="text-[10px] font-mono text-slate-500 truncate">
                      {maskCounterpartyText(`@${peer.username}`, privacyPrefs.maskCounterparties)}
                    </p>
                  </button>
                ))}
              </div>
            )}

            {/* Quick Amount & Note Prefill Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="sm:col-span-4 flex items-center gap-1.5">
                {[10, 25, 50, 100].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setQuickSendAmount(String(amt))}
                    className={`flex-1 py-1.5 rounded-md border text-[11px] font-mono font-semibold ${
                      Number(quickSendAmount) === amt
                        ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    ${amt}
                  </button>
                ))}
              </div>
              <input
                type="text"
                maxLength={140}
                value={quickSendNote}
                onChange={(e) => setQuickSendNote(e.target.value)}
                placeholder="Optional transfer note..."
                className="sm:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[38px]"
              />
              <div className="sm:col-span-4 flex items-center gap-2">
                <button
                  type="button"
                  disabled={!canTransferOut}
                  onClick={() =>
                    onOpenSendModal({
                      mode: 'money',
                      target: null,
                      amountUsd: Number(quickSendAmount) > 0 ? Number(quickSendAmount) : undefined,
                      note: quickSendNote.trim() || undefined,
                    })
                  }
                  className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold hover:opacity-90 disabled:opacity-40 min-h-[38px]"
                >
                  <ArrowUpRight className="w-3.5 h-3.5" />
                  <span>Send Money</span>
                </button>
                <button
                  type="button"
                  disabled={!canTransferOut}
                  onClick={() =>
                    onOpenSendModal({
                      mode: 'gift',
                      target: null,
                      amountUsd: Number(quickSendAmount) > 0 ? Number(quickSendAmount) : undefined,
                      note: quickSendNote.trim() || undefined,
                    })
                  }
                  className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 min-h-[38px]"
                >
                  <Gift className="w-3.5 h-3.5 text-teal-600" />
                  <span>Gift</span>
                </button>
              </div>
            </div>

            {/* 1-Tap Recent Repeats */}
            {recentSentPeers.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Recent Recipients (1-Tap Repeat →)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {recentSentPeers.map((tx) => {
                    const targetProfile =
                      directoryProfiles.find((u) => u.uid === tx.recipientId) || null;
                    return (
                      <button
                        key={tx.id}
                        type="button"
                        disabled={!canTransferOut}
                        onClick={() =>
                          onOpenSendModal({
                            mode: tx.kind === 'gift' ? 'gift' : 'money',
                            target: targetProfile,
                            amountUsd: tx.amountUsd,
                            note: tx.note,
                          })
                        }
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 hover:border-teal-500 text-left text-xs disabled:opacity-40"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-white truncate">
                            {maskCounterpartyText(tx.recipientName, privacyPrefs.maskCounterparties)} (
                            {maskCounterpartyText(`@${tx.recipientUsername}`, privacyPrefs.maskCounterparties)})
                          </p>
                          <p className="text-[10px] font-mono text-slate-500">
                            Last: {displayAmount(tx.amountUsd, 'current')}
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-600 dark:text-teal-400 shrink-0">
                          <span>Repeat</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* HUB TAB 2: RECEIVE HUB (↘) */}
        {actionTab === 'receive' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Receive Address & Privacy Share Card */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <ArrowDownLeft className="w-4 h-4 text-teal-600" />
                    <span>Receive Address &amp; Private Share Card</span>
                  </h2>
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={privacyPrefs.hideReceiveName}
                      onChange={(e) => updatePrivacyPref('hideReceiveName', e.target.checked)}
                      className="rounded text-teal-600"
                    />
                    <span>Hide Display Name</span>
                  </label>
                </div>

                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-1">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {privacyPrefs.hideReceiveName ? 'Anonymous Handle Only' : profile.displayName}
                  </p>
                  <p className="text-sm font-bold font-mono text-slate-900 dark:text-white">
                    {receiveHandle}
                  </p>
                  <p className="text-[11px] text-teal-600 dark:text-teal-400">
                    Settles directly into Current Wallet · Claimable anytime
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopyText('handle', receiveHandle, 'Receive Handle')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold hover:opacity-90 min-h-[36px]"
                  >
                    {copiedKey === 'handle' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === 'handle' ? 'Copied Handle' : 'Copy @Handle'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopyText('link', receiveLink, 'Receive Link')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 min-h-[36px]"
                  >
                    {copiedKey === 'link' ? <Check className="w-3.5 h-3.5 text-teal-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>Copy Payment Link</span>
                  </button>
                </div>
              </div>

              {/* Send Payment Request to Explorer */}
              <form
                onSubmit={handleSendPaymentRequest}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Send className="w-4 h-4 text-teal-600" />
                    <span>Request Money from Explorer (↘)</span>
                  </h2>
                  <span className="text-[10px] font-mono text-slate-500">Notifies Peer</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    aria-label="Select explorer to request payment from"
                    value={requestTargetUid}
                    onChange={(e) => setRequestTargetUid(e.target.value)}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs min-h-[38px]"
                  >
                    {allOtherExplorers.length === 0 ? (
                      <option value="">No explorers available</option>
                    ) : (
                      allOtherExplorers.map((u) => (
                        <option key={u.uid} value={u.uid}>
                          {u.displayName} (@{u.username})
                        </option>
                      ))
                    )}
                  </select>
                  <input
                    type="number"
                    min={0.5}
                    max={50000}
                    step="0.5"
                    value={requestAmountUsd}
                    onChange={(e) => setRequestAmountUsd(e.target.value)}
                    placeholder="Amount USD"
                    aria-label="Request amount USD"
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mono tabular-nums min-h-[38px]"
                  />
                </div>

                <input
                  type="range"
                  min={1}
                  max={1000}
                  step={1}
                  value={Math.min(1000, Math.max(1, Number(requestAmountUsd) || 1))}
                  onChange={(e) => setRequestAmountUsd(e.target.value)}
                  aria-label="Request amount slider"
                  className="w-full accent-teal-600"
                />

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    maxLength={140}
                    value={requestNote}
                    onChange={(e) => setRequestNote(e.target.value)}
                    placeholder="Reason (e.g. Split dinner, invoice #42)..."
                    className="flex-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs min-h-[38px]"
                  />
                  <button
                    type="submit"
                    disabled={sendingRequest || !isOnline || allOtherExplorers.length === 0}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-40 min-h-[38px] whitespace-nowrap"
                  >
                    <ArrowDownLeft className="w-3.5 h-3.5" />
                    <span>{sendingRequest ? 'Requesting...' : 'Send Request'}</span>
                  </button>
                </div>
              </form>
            </div>

            {/* Incoming Pending Claims List */}
            {pendingClaims.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-3">
                No unclaimed incoming money or gifts right now. Share your @{profile.username} handle above to receive funds.
              </p>
            ) : (
              <div className="rounded-xl border border-teal-200 dark:border-teal-900 bg-teal-50/60 dark:bg-teal-950/30 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Ready to Claim into Current Wallet ({pendingClaims.length})
                  </h3>
                  {pendingClaims.length > 1 && (
                    <button
                      type="button"
                      disabled={claimingAll || !isOnline}
                      onClick={handleClaimAllPending}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-50 min-h-[36px]"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{claimingAll ? 'Claiming All...' : `Claim All Eligible (${pendingClaims.length})`}</span>
                    </button>
                  )}
                </div>
                <div className="divide-y divide-teal-200/70 dark:divide-teal-900/60">
                  {pendingClaims.map((tx) => (
                    <div key={tx.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {tx.kind === 'gift'
                            ? `${tx.giftEmoji || '🎁'} ${tx.giftName || 'Gift'} from ${maskCounterpartyText(tx.senderName, privacyPrefs.maskCounterparties)} (${maskCounterpartyText(`@${tx.senderUsername}`, privacyPrefs.maskCounterparties)})`
                            : tx.kind === 'admin_grant'
                            ? `Official Admin Treasury Transfer from @${tx.senderUsername}`
                            : tx.kind === 'donation'
                            ? `Donation for fundraiser from ${maskCounterpartyText(tx.senderName, privacyPrefs.maskCounterparties)}`
                            : tx.kind === 'market_payment'
                            ? `Marketplace payout from ${maskCounterpartyText(tx.senderName, privacyPrefs.maskCounterparties)}`
                            : `Transfer from ${maskCounterpartyText(tx.senderName, privacyPrefs.maskCounterparties)} (${maskCounterpartyText(`@${tx.senderUsername}`, privacyPrefs.maskCounterparties)})`}
                        </p>
                        <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                          {formatFullDateTime(tx.createdAt)}
                          {tx.note ? ` · "${tx.note}"` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-sm font-bold font-mono tabular-nums text-teal-700 dark:text-teal-300">
                          +{displayAmount(tx.amountUsd, 'current')}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleClaimTransaction(tx)}
                          disabled={claimingId === tx.id || claimingAll || !isOnline}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-50 min-h-[38px]"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>
                            {claimingId === tx.id
                              ? 'Claiming...'
                              : tx.kind === 'gift'
                              ? 'Unwrap & Claim'
                              : 'Claim Funds'}
                          </span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* HUB TAB 3: CURRENT ⇄ SAVE VAULT MOVER */}
        {actionTab === 'vault' && (
          <form onSubmit={handleVaultTransfer} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <ArrowLeftRight className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                  <span>Move Between Current &amp; Save Wallet</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Always 100% Free ($0 Fee) &amp; Instant settlement between your two personal vaults.
                </p>
              </div>
              <span className="text-[11px] font-bold font-mono text-teal-700 dark:text-teal-300">
                $0.00 FEE · INSTANT
              </span>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setVaultDirection('current_to_save')}
                className={`flex-1 py-2 rounded-md text-xs font-semibold transition-colors min-h-[36px] ${
                  vaultDirection === 'current_to_save'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Current Wallet → Save Wallet
              </button>
              <button
                type="button"
                onClick={() => setVaultDirection('save_to_current')}
                className={`flex-1 py-2 rounded-md text-xs font-semibold transition-colors min-h-[36px] ${
                  vaultDirection === 'save_to_current'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Save Wallet → Current Wallet
              </button>
            </div>

            {/* Interactive Range Slider */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                <span>
                  Slide Amount (0% – 100% of {vaultDirection === 'current_to_save' ? 'Current' : 'Save'})
                </span>
                <strong>{displayAmount(maxVaultSource, vaultDirection === 'current_to_save' ? 'current' : 'save')} available</strong>
              </div>
              <input
                type="range"
                min={0}
                max={Math.max(1, maxVaultSource)}
                step={Math.max(0.01, Number((maxVaultSource / 100).toFixed(2)))}
                disabled={maxVaultSource <= 0}
                value={Math.min(maxVaultSource, Math.max(0, Number(vaultAmount) || 0))}
                onChange={(e) => setVaultAmount(String(Number(Number(e.target.value).toFixed(2))))}
                aria-label="Vault transfer percentage slider"
                className="w-full accent-teal-600"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-1.5">
                  {[
                    ['25%', 0.25],
                    ['50%', 0.5],
                    ['75%', 0.75],
                    ['Max', 1],
                  ].map(([label, factor]) => (
                    <button
                      key={String(label)}
                      type="button"
                      onClick={() =>
                        setVaultAmount(String(Number((maxVaultSource * Number(factor)).toFixed(2))))
                      }
                      disabled={maxVaultSource <= 0}
                      className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 font-mono text-[11px] font-semibold hover:bg-white dark:hover:bg-slate-800 disabled:opacity-40"
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <span className="font-mono tabular-nums text-slate-500">
                  After Move: Current {displayAmount(projectedCurrentAfterMove, 'current')} → Save{' '}
                  {displayAmount(projectedSaveAfterMove, 'save')}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="number"
                min={0.01}
                step="0.01"
                value={vaultAmount}
                onChange={(e) => setVaultAmount(e.target.value)}
                placeholder="Amount USD"
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 min-h-[40px]"
              />
              <input
                type="text"
                maxLength={180}
                disabled={privacyPrefs.incognitoVaultMemos}
                value={privacyPrefs.incognitoVaultMemos ? '' : vaultNote}
                onChange={(e) => setVaultNote(e.target.value)}
                placeholder={
                  privacyPrefs.incognitoVaultMemos
                    ? 'Incognito Vault Memo ON (auto-redacted)'
                    : 'Vault memo (optional)'
                }
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px] disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={movingVault || !canUseSavings || !isOnline}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-40 min-h-[40px]"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span>{movingVault ? 'Moving...' : 'Transfer Free Instantly'}</span>
              </button>
            </div>
          </form>
        )}

        {/* HUB TAB 4: DEPOSIT INTO CURRENT WALLET (+) */}
        {actionTab === 'topup' && (
          <form onSubmit={handleTopUp} className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Deposit Funds into Current Wallet
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Instant deposit for Marketplace checkout, donations, gifts, and global transfers.
                </p>
              </div>
              <CreditCard className="w-4 h-4 text-slate-400" />
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
                <span>Deposit Slider ($10 – $2,500)</span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {formatMoney(Number(topUpAmount) || 0, preferredCurrency)}
                </span>
              </div>
              <input
                type="range"
                min={10}
                max={2500}
                step={10}
                value={Math.min(2500, Math.max(10, Number(topUpAmount) || 100))}
                onChange={(e) => setTopUpAmount(e.target.value)}
                aria-label="Deposit amount slider"
                className="w-full accent-teal-600"
              />
              <div className="flex flex-wrap gap-1.5">
                {[25, 100, 250, 500, 1000].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setTopUpAmount(String(amt))}
                    className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-mono font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800"
                  >
                    ${amt}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <select
                value={topUpSource}
                onChange={(e) => setTopUpSource(e.target.value)}
                aria-label="Deposit payment method"
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
              >
                <option value="Global Card •••• 4242">Global Card •••• 4242</option>
                <option value="SEPA / SWIFT Bank Transfer">SEPA / SWIFT Bank Transfer</option>
                <option value="Mobile Money (M-Pesa / UPI / GrabPay)">Mobile Money (UPI / M-Pesa)</option>
              </select>
              <input
                type="number"
                min={1}
                max={isPrimaryAdmin ? 1_000_000_000_000 : 2500}
                step="1"
                value={topUpAmount}
                onChange={(e) => setTopUpAmount(e.target.value)}
                placeholder="Amount USD"
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 min-h-[40px]"
              />
              <button
                type="submit"
                disabled={toppingUp || isAccountBlocked || isAccountBanned || !isOnline}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50 min-h-[40px]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{toppingUp ? 'Depositing...' : 'Top Up Current Wallet'}</span>
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Full Date & Time Activity Ledger */}
      <section
        ref={ledgerSectionRef}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              All Transactions Record ({filteredTxs.length})
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Complete send, receive, Save ↔ Current, and gift history with exact date &amp; time stamps.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                updatePrivacyPref('maskCounterparties', !privacyPrefs.maskCounterparties)
              }
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold min-h-[36px] ${
                privacyPrefs.maskCounterparties
                  ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/30 text-teal-700 dark:text-teal-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{privacyPrefs.maskCounterparties ? 'Stealth Names ON' : 'Stealth Names'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportLedgerCsv}
              disabled={filteredTxs.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 min-h-[36px]"
            >
              <Download className="w-3.5 h-3.5 text-teal-600" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* Filtered Inflow / Outflow / Vault Strip */}
        <div className="grid grid-cols-3 gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-xs">
          <div>
            <p className="text-[11px] text-slate-500 flex items-center gap-1">
              <ArrowDownLeft className="w-3 h-3 text-teal-600" />
              <span>Inflow</span>
            </p>
            <p className="font-mono font-bold tabular-nums text-teal-700 dark:text-teal-300">
              +{displayAmount(filteredTotals.inflow, 'current')}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500 flex items-center gap-1">
              <ArrowUpRight className="w-3 h-3 text-slate-500" />
              <span>Outflow</span>
            </p>
            <p className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
              -{displayAmount(filteredTotals.outflow, 'current')}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500 flex items-center gap-1">
              <ArrowLeftRight className="w-3 h-3 text-amber-600" />
              <span>Vault Moves</span>
            </p>
            <p className="font-mono font-bold tabular-nums text-amber-700 dark:text-amber-300">
              ⇄ {displayAmount(filteredTotals.vault, 'save')}
            </p>
          </div>
        </div>

        {/* Search, Date Range & Sort Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <div className="relative sm:col-span-5">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search @username, name, note, TX ID..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 py-2 text-xs min-h-[38px]"
            />
          </div>
          <select
            aria-label="Date range preset"
            value={datePreset}
            onChange={(e) => setDatePreset(e.target.value as DatePreset)}
            className="sm:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[38px]"
          >
            <option value="all">All Dates &amp; Times</option>
            <option value="today">Today</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
            <option value="custom">Custom Date Range</option>
          </select>
          <select
            aria-label="Sort ledger"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            className="sm:col-span-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[38px]"
          >
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
            <option value="highest">Highest Amount</option>
            <option value="lowest">Lowest Amount</option>
          </select>
        </div>

        {datePreset === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            <label className="inline-flex items-center gap-1.5">
              <span className="text-slate-500">From:</span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs"
              />
            </label>
            <label className="inline-flex items-center gap-1.5">
              <span className="text-slate-500">To:</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs"
              />
            </label>
          </div>
        )}

        {/* Type Filter Strip */}
        <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto">
          {(
            [
              ['all', 'All'],
              ['incoming', 'Received ↘'],
              ['sent', 'Sent ↗'],
              ['vault', 'Save ↔ Current'],
              ['gifts', 'Gifts'],
              ['donations', 'Donations'],
              ['market', 'Market'],
              ['topup', 'Deposits'],
              ['pending_admin', 'Pending Check'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                filter === id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {filteredTxs.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
            No transactions match the selected filters or date range.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredTxs.map((tx) => {
              const isVault = tx.kind === 'vault_transfer';
              const isSelfTopup = tx.kind === 'topup';
              const isIncoming = isSelfTopup || (tx.recipientId === profile.uid && !isVault);
              const rowRevealed = Boolean(revealedTxIds[tx.id]);
              const shouldMaskName = privacyPrefs.maskCounterparties && !rowRevealed;
              const statusLabel =
                tx.status === 'pending_admin'
                  ? 'Pending Admin Check'
                  : tx.status === 'pending_claim'
                  ? 'Ready to Claim'
                  : tx.status === 'rejected'
                  ? 'Rejected'
                  : tx.status === 'refunded'
                  ? 'Refunded'
                  : 'Settled';
              const counterpartUid = isIncoming ? tx.senderId : tx.recipientId;
              const counterpartUsername = isIncoming ? tx.senderUsername : tx.recipientUsername;
              const counterpartProfile =
                directoryProfiles.find((u) => u.uid === counterpartUid) || null;

              return (
                <div
                  key={tx.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0 text-sm">
                      {tx.kind === 'gift' ? (
                        <span>{tx.giftEmoji || '🎁'}</span>
                      ) : isVault ? (
                        <ArrowLeftRight className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                      ) : tx.kind === 'admin_grant' ? (
                        <Landmark className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                      ) : tx.kind === 'donation' ? (
                        <HandHeart className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                      ) : tx.kind === 'market_payment' ? (
                        <ShoppingBag className="w-4 h-4 text-slate-600 dark:text-slate-300" />
                      ) : isIncoming ? (
                        <ArrowDownLeft className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                      ) : (
                        <ArrowUpRight className="w-4 h-4 text-slate-600 dark:text-slate-300" />
                      )}
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {isSelfTopup
                          ? 'Deposit to Current Wallet'
                          : isVault
                          ? `Internal Vault Move: ${tx.fromVault === 'savings' ? 'Save Wallet' : 'Current Wallet'} → ${tx.toVault === 'savings' ? 'Save Wallet' : 'Current Wallet'}`
                          : tx.kind === 'admin_grant'
                          ? isIncoming
                            ? `Admin Treasury Grant from ${maskCounterpartyText(`@${tx.senderUsername}`, shouldMaskName)}`
                            : `Admin Treasury Grant to ${maskCounterpartyText(`@${tx.recipientUsername}`, shouldMaskName)}`
                          : isIncoming
                          ? `${tx.kind === 'gift' ? `${tx.giftName} from` : tx.kind === 'donation' ? 'Donation from' : 'From'} ${maskCounterpartyText(tx.senderName, shouldMaskName)} (${maskCounterpartyText(`@${tx.senderUsername}`, shouldMaskName)})`
                          : `${tx.kind === 'gift' ? `${tx.giftName} to` : tx.kind === 'donation' ? 'Donation to' : 'To'} ${maskCounterpartyText(tx.recipientName, shouldMaskName)} (${maskCounterpartyText(`@${tx.recipientUsername}`, shouldMaskName)})`}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {formatFullDateTime(tx.createdAt)}
                        {' · '}
                        <span
                          className={
                            tx.status === 'rejected'
                              ? 'text-rose-600 dark:text-rose-400 font-semibold'
                              : tx.status === 'pending_admin'
                              ? 'text-amber-600 dark:text-amber-400 font-semibold'
                              : tx.status === 'claimed'
                              ? 'text-teal-600 dark:text-teal-400 font-semibold'
                              : 'font-semibold'
                          }
                        >
                          {statusLabel}
                        </span>
                        {(tx.feeUsd ?? 0) > 0 && !effectiveHideCurrent
                          ? ` · Fee: ${formatMoney(tx.feeUsd || 0, preferredCurrency)}`
                          : ''}
                      </p>
                      {(tx.note || tx.adminNote) && (
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                          {shouldMaskName && !isVault ? '•••••• (masked note)' : tx.note}
                          {tx.adminNote ? ` · Admin: ${tx.adminNote}` : ''}
                        </p>
                      )}
                    </div>
                  </div>

                  <div
                    className="flex items-center justify-between sm:justify-end gap-2 shrink-0 pl-12 sm:pl-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {tx.status === 'rejected' && tx.senderId === profile.uid && (
                      <button
                        type="button"
                        onClick={() => handleRefundRejected(tx)}
                        disabled={refundingId === tx.id || !isOnline}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-600 text-white text-[11px] font-semibold hover:bg-amber-700 disabled:opacity-50"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>{refundingId === tx.id ? 'Refunding...' : 'Refund'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setReceiptTx(tx)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <FileText className="w-3 h-3" />
                      <span>Receipt</span>
                    </button>

                    <span
                      className={`text-xs font-bold font-mono tabular-nums ${
                        isVault
                          ? 'text-amber-600 dark:text-amber-400'
                          : isIncoming
                          ? 'text-teal-600 dark:text-teal-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {isVault ? '⇄ ' : isIncoming ? '↘ +' : '↗ -'}
                      {rowRevealed
                        ? formatMoney(tx.amountUsd, preferredCurrency)
                        : displayAmount(tx.amountUsd, isVault ? 'save' : 'current')}
                    </span>

                    {/* Three-Dot Row Menu */}
                    <div className="relative">
                      <button
                        type="button"
                        aria-label="Transaction actions menu"
                        onClick={() =>
                          setOpenTxMenuId((prev) => (prev === tx.id ? null : tx.id))
                        }
                        className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                      >
                        <MoreHorizontal className="w-3.5 h-3.5" />
                      </button>
                      {openTxMenuId === tx.id && (
                        <div className="absolute right-0 mt-1.5 w-52 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1 z-30 text-xs">
                          <button
                            type="button"
                            onClick={() => {
                              setOpenTxMenuId(null);
                              setReceiptTx(tx);
                            }}
                            className="w-full px-3 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2"
                          >
                            <FileText className="w-3.5 h-3.5 text-teal-600" />
                            <span>Official Receipt</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenTxMenuId(null);
                              setRevealedTxIds((prev) => ({ ...prev, [tx.id]: !prev[tx.id] }));
                            }}
                            className="w-full px-3 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2"
                          >
                            <Eye className="w-3.5 h-3.5 text-teal-600" />
                            <span>{rowRevealed ? 'Hide Row Details' : 'Peek Row Details'}</span>
                          </button>
                          {!isVault && !isSelfTopup && (
                            <button
                              type="button"
                              disabled={!canTransferOut}
                              onClick={() => {
                                setOpenTxMenuId(null);
                                onOpenSendModal({
                                  mode: tx.kind === 'gift' ? 'gift' : 'money',
                                  target: counterpartProfile,
                                  amountUsd: tx.amountUsd,
                                  note: tx.note,
                                });
                              }}
                              className="w-full px-3 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2"
                            >
                              <ArrowUpRight className="w-3.5 h-3.5 text-teal-600" />
                              <span>Repeat Transfer ↗</span>
                            </button>
                          )}
                          {!isVault && counterpartUsername && (
                            <button
                              type="button"
                              onClick={() => {
                                setOpenTxMenuId(null);
                                setSearchQuery(counterpartUsername);
                              }}
                              className="w-full px-3 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2"
                            >
                              <Search className="w-3.5 h-3.5 text-slate-500" />
                              <span>Filter by Explorer</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setOpenTxMenuId(null);
                              handleCopyText(`tx_${tx.id}`, tx.id, 'Transaction ID');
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
              );
            })}
          </div>
        )}
      </section>

      {/* Three-Line (☰) Slide-Out Wallet Privacy & Navigation Drawer */}
      <AnimatePresence>
        {slideDrawerOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setSlideDrawerOpen(false)}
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
                  <SlidersHorizontal className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Wallet Privacy &amp; Quick Menu
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setSlideDrawerOpen(false)}
                  aria-label="Close wallet menu"
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-5">
                {/* Quick Jump Links */}
                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                    Quick Wallet Navigation
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => jumpToHub('send')}
                      className="flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs font-semibold hover:border-teal-500"
                    >
                      <span>Send Hub</span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-teal-600" />
                    </button>
                    <button
                      type="button"
                      onClick={() => jumpToHub('receive')}
                      className="flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs font-semibold hover:border-teal-500"
                    >
                      <span>Receive Hub</span>
                      <ArrowDownLeft className="w-3.5 h-3.5 text-teal-600" />
                    </button>
                    <button
                      type="button"
                      onClick={() => jumpToHub('vault')}
                      className="flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs font-semibold hover:border-teal-500"
                    >
                      <span>Vault Mover</span>
                      <ArrowLeftRight className="w-3.5 h-3.5 text-amber-600" />
                    </button>
                    <button
                      type="button"
                      onClick={() => jumpToLedger('all')}
                      className="flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs font-semibold hover:border-teal-500"
                    >
                      <span>Ledger History</span>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-500" />
                    </button>
                  </div>
                  {isPrimaryAdmin && onOpenAdminWallet && (
                    <button
                      type="button"
                      onClick={() => {
                        setSlideDrawerOpen(false);
                        onOpenAdminWallet();
                      }}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold"
                    >
                      <span>Open Admin Wallet Governance</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Quick Security & Export Tools */}
                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                    Security &amp; Ledger Tools
                  </p>
                  <div className="grid grid-cols-1 gap-1.5 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setPeekUntilMs(Date.now() + 5000);
                        setAutoBlurred(false);
                        setSlideDrawerOpen(false);
                      }}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 font-semibold hover:border-teal-500"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Eye className="w-3.5 h-3.5 text-teal-600" />
                        <span>Peek Balances for 5 Seconds</span>
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSlideDrawerOpen(false);
                        setShowPinSetupModal(true);
                      }}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 font-semibold hover:border-teal-500"
                    >
                      <span className="inline-flex items-center gap-2">
                        <KeyRound className="w-3.5 h-3.5 text-teal-600" />
                        <span>{privacyPrefs.pinHash ? 'Manage / Change PIN' : 'Set 4–6 Digit Privacy PIN'}</span>
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                    </button>
                    {privacyPrefs.pinHash && (
                      <button
                        type="button"
                        onClick={() => {
                          setSlideDrawerOpen(false);
                          setPinUnlocked(false);
                        }}
                        className="w-full flex items-center justify-between px-3 py-2 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 font-semibold"
                      >
                        <span className="inline-flex items-center gap-2">
                          <Lock className="w-3.5 h-3.5" />
                          <span>Panic Lock Wallet Now</span>
                        </span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSlideDrawerOpen(false);
                        handleExportLedgerCsv();
                      }}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 font-semibold hover:border-teal-500"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Download className="w-3.5 h-3.5 text-teal-600" />
                        <span>Export Timestamped CSV</span>
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSlideDrawerOpen(false);
                        setFilter('all');
                        setSearchQuery('');
                        setDatePreset('all');
                        setSortMode('newest');
                      }}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 font-semibold hover:border-teal-500"
                    >
                      <span className="inline-flex items-center gap-2">
                        <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                        <span>Reset All Ledger Filters</span>
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                    </button>
                  </div>
                </div>

                {/* High-Level Privacy Toggles */}
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                    High-Level Privacy Switches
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
                  {(
                    [
                      ['hideCurrentWallet', 'Hide Current Wallet Balance Independently'],
                      ['hideSaveWallet', 'Stealth Hide Save Wallet Vault'],
                      ['maskCounterparties', 'Mask @Usernames & Names in Ledger'],
                      ['autoBlurOnTabSwitch', 'Auto-Guard Screen on Tab Switch'],
                      ['incognitoVaultMemos', 'Incognito Vault Move Memos'],
                      ['confirmBeforeSend', 'Require 2-Step Send Safety Review'],
                      ['hideReceiveName', 'Hide Display Name on Receive Card'],
                    ] as const
                  ).map(([prefKey, label]) => (
                    <label
                      key={prefKey}
                      className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 cursor-pointer text-xs gap-2"
                    >
                      <span>{label}</span>
                      <input
                        type="checkbox"
                        checked={Boolean(privacyPrefs[prefKey])}
                        onChange={(e) => updatePrivacyPref(prefKey, e.target.checked)}
                        className="rounded text-teal-600"
                      />
                    </label>
                  ))}
                </div>

                {/* Auto-Lock Idle Slider */}
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      Idle Auto-Lock Timeout
                    </span>
                    <span className="font-mono font-bold text-teal-600 dark:text-teal-400">
                      {AUTO_LOCK_STOPS.find((s) => s.seconds === privacyPrefs.autoLockSeconds)?.label || 'Off'}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={AUTO_LOCK_STOPS.length - 1}
                    step={1}
                    value={Math.max(
                      0,
                      AUTO_LOCK_STOPS.findIndex((s) => s.seconds === privacyPrefs.autoLockSeconds)
                    )}
                    onChange={(e) => {
                      const stop = AUTO_LOCK_STOPS[Number(e.target.value)] || AUTO_LOCK_STOPS[0];
                      updatePrivacyPref('autoLockSeconds', stop.seconds);
                    }}
                    aria-label="Wallet idle auto-lock slider"
                    className="w-full accent-teal-600"
                  />
                  <div className="flex justify-between text-[10px] font-mono text-slate-500">
                    {AUTO_LOCK_STOPS.map((s) => (
                      <span key={s.seconds}>{s.label}</span>
                    ))}
                  </div>
                </div>

                {/* Currency & PIN Actions */}
                <div className="space-y-2.5">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                    Currency &amp; PIN Shield
                  </p>
                  <CurrencySelector
                    value={preferredCurrency}
                    onChange={onChangeCurrency}
                    ariaLabel="Drawer currency selector"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSlideDrawerOpen(false);
                        setShowPinSetupModal(true);
                      }}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold min-h-[38px]"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>{privacyPrefs.pinHash ? 'Change PIN' : 'Set Privacy PIN'}</span>
                    </button>
                    {privacyPrefs.pinHash && (
                      <button
                        type="button"
                        onClick={() => {
                          setSlideDrawerOpen(false);
                          setPinUnlocked(false);
                        }}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold min-h-[38px]"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span>Lock Now</span>
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPrivacyPrefs({ ...DEFAULT_WALLET_PRIVACY_PREFS, pinHash: privacyPrefs.pinHash });
                      setFeedback({ type: 'success', text: 'Privacy switches restored to defaults.' });
                    }}
                    className="w-full text-[11px] text-slate-500 hover:text-slate-900 dark:hover:text-white underline pt-1"
                  >
                    Reset Privacy Switches to Defaults
                  </button>
                </div>
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* PIN Setup / Management Modal */}
      {showPinSetupModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleSavePinSetup}
            className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-3.5"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-teal-600" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {privacyPrefs.pinHash ? 'Manage Wallet Privacy PIN' : 'Set Wallet Privacy PIN'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowPinSetupModal(false);
                  setPinSetupError(null);
                }}
                aria-label="Close PIN modal"
                className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Your 4–6 digit PIN is hashed locally on this device via SHA-256 and protects balances, transfers, and receipts.
            </p>

            {privacyPrefs.pinHash && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Current PIN
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={currentPinInput}
                  onChange={(e) => setCurrentPinInput(e.target.value.replace(/\D/g, ''))}
                  placeholder="••••"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono tracking-widest min-h-[38px]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                New 4–6 Digit PIN
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={newPinInput}
                onChange={(e) => setNewPinInput(e.target.value.replace(/\D/g, ''))}
                placeholder="Enter 4–6 digits"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono tracking-widest min-h-[38px]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Confirm New PIN
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={confirmPinInput}
                onChange={(e) => setConfirmPinInput(e.target.value.replace(/\D/g, ''))}
                placeholder="Re-enter PIN"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono tracking-widest min-h-[38px]"
              />
            </div>

            {pinSetupError && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{pinSetupError}</p>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={savingPin}
                className="flex-1 px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 min-h-[38px]"
              >
                {savingPin ? 'Saving...' : 'Save Privacy PIN'}
              </button>
              {privacyPrefs.pinHash && (
                <button
                  type="button"
                  onClick={handleRemovePin}
                  className="px-3 py-2 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/30 min-h-[38px]"
                >
                  Remove PIN
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {/* Transaction Receipt Modal */}
      {receiptTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  ShareKaroo Official Receipt
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setReceiptTx(null)}
                aria-label="Close receipt"
                className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500">Transaction ID</span>
                <span className="font-mono text-slate-900 dark:text-slate-100">{receiptTx.id}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500">Created Date &amp; Time</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {formatFullDateTime(receiptTx.createdAt)}
                </span>
              </div>
              {Boolean(receiptTx.claimedAt) && (
                <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500">Settled Date &amp; Time</span>
                  <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {formatFullDateTime(receiptTx.claimedAt)}
                  </span>
                </div>
              )}
              {Boolean(receiptTx.approvedAt) && (
                <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500">Admin Checked At</span>
                  <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {formatFullDateTime(receiptTx.approvedAt)}
                  </span>
                </div>
              )}
              <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500">From</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {maskCounterpartyText(receiptTx.senderName, privacyPrefs.maskCounterparties)} (
                  {maskCounterpartyText(`@${receiptTx.senderUsername}`, privacyPrefs.maskCounterparties)})
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500">To</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {maskCounterpartyText(receiptTx.recipientName, privacyPrefs.maskCounterparties)} (
                  {maskCounterpartyText(`@${receiptTx.recipientUsername}`, privacyPrefs.maskCounterparties)})
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500">Type / Status</span>
                <span className="uppercase font-mono font-semibold text-teal-600 dark:text-teal-400">
                  {receiptTx.kind} · {receiptTx.status}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500">Amount</span>
                <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                  {displayAmount(receiptTx.amountUsd, receiptTx.kind === 'vault_transfer' ? 'save' : 'current')}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500">Transfer Fee</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-white">
                  {(receiptTx.feeUsd ?? 0) > 0 ? displayAmount(receiptTx.feeUsd || 0, 'current') : '$0.00 (Free)'}
                </span>
              </div>
              {receiptTx.note && (
                <div className="pt-1">
                  <p className="text-slate-500 mb-0.5">Note</p>
                  <p className="rounded-lg bg-slate-50 dark:bg-slate-950 p-2.5 text-slate-700 dark:text-slate-200">
                    {receiptTx.note}
                  </p>
                </div>
              )}
              {receiptTx.adminNote && (
                <div className="pt-1">
                  <p className="text-slate-500 mb-0.5 flex items-center gap-1">
                    {receiptTx.status === 'rejected' ? <XCircle className="w-3 h-3 text-rose-500" /> : null}
                    <span>Admin Review Note</span>
                  </p>
                  <p className="rounded-lg bg-amber-50 dark:bg-amber-950/30 p-2.5 text-amber-800 dark:text-amber-200">
                    {receiptTx.adminNote}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
