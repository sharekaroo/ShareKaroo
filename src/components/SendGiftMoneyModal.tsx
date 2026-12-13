import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Gift,
  Lock,
  Search,
  Send,
  ShieldCheck,
  Wallet,
  X,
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
import { encryptMessage } from '../lib/crypto';
import { formatMoney, GIFT_CATALOG, HERO_ASSET_PATHS } from '../data/globalLocations';
import { CurrencySelector } from './CurrencySelector';
import {
  calculateTransferFee,
  DEFAULT_WALLET_SETTINGS,
  doesTransferNeedApproval,
  PublicProfile,
  VALIDATION_LIMITS,
  WalletAccount,
  WalletGlobalSettings,
  WalletUserPermission,
} from '../types/sharekaroo';

interface SendGiftMoneyModalProps {
  open: boolean;
  initialMode: 'money' | 'gift';
  initialRecipient: PublicProfile | null;
  initialAmountUsd?: number;
  initialNote?: string;
  currentUser: PublicProfile | null;
  wallet: WalletAccount | null;
  directoryProfiles: PublicProfile[];
  blockedUidSet?: Set<string>;
  preferredCurrency: string;
  onChangeCurrency?: (code: string) => void;
  isOnline: boolean;
  isPrimaryAdmin?: boolean;
  walletSettings?: WalletGlobalSettings;
  walletPermission?: WalletUserPermission | null;
  hideBalance?: boolean;
  onToggleHideBalance?: () => void;
  onClose: () => void;
  onRequireAuth: () => void;
  onSuccess?: (summary: string) => void;
}

const MASK = '••••••••';

export const SendGiftMoneyModal: React.FC<SendGiftMoneyModalProps> = ({
  open,
  initialMode,
  initialRecipient,
  initialAmountUsd,
  initialNote,
  currentUser,
  wallet,
  directoryProfiles,
  blockedUidSet,
  preferredCurrency,
  onChangeCurrency,
  isOnline,
  isPrimaryAdmin = false,
  walletSettings = DEFAULT_WALLET_SETTINGS,
  walletPermission = null,
  hideBalance = false,
  onToggleHideBalance,
  onClose,
  onRequireAuth,
  onSuccess,
}) => {
  const [mode, setMode] = useState<'money' | 'gift'>(initialMode);
  const [recipientUid, setRecipientUid] = useState<string>(initialRecipient?.uid || '');
  const [recipientSearch, setRecipientSearch] = useState<string>('');
  const [amountInput, setAmountInput] = useState<string>('15');
  const [selectedGiftId, setSelectedGiftId] = useState<string>(GIFT_CATALOG[0].id);
  const [note, setNote] = useState<string>('');
  const [shareInDm, setShareInDm] = useState<boolean>(true);
  const [stealthPrivacy, setStealthPrivacy] = useState<boolean>(false);
  const [requireConfirmStep, setRequireConfirmStep] = useState<boolean>(true);
  const [confirmStage, setConfirmStage] = useState<boolean>(false);
  const [localHideBal, setLocalHideBal] = useState<boolean>(hideBalance);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setLocalHideBal(hideBalance);
  }, [hideBalance]);

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setErrorMsg(null);
    setConfirmStage(false);
    setRecipientSearch('');
    setAmountInput(
      initialAmountUsd && Number.isFinite(initialAmountUsd) && initialAmountUsd > 0
        ? String(Number(initialAmountUsd.toFixed(2)))
        : '15'
    );
    setNote(initialNote || '');
    if (initialRecipient) {
      setRecipientUid(initialRecipient.uid);
    } else {
      const firstOther = directoryProfiles.find((p) => p.uid !== currentUser?.uid);
      setRecipientUid(firstOther?.uid || '');
    }
  }, [open, initialMode, initialRecipient, initialAmountUsd, initialNote, directoryProfiles, currentUser?.uid]);

  const eligibleRecipients = useMemo(
    () =>
      directoryProfiles.filter(
        (p) => p.uid !== currentUser?.uid && !blockedUidSet?.has(p.uid)
      ),
    [directoryProfiles, currentUser?.uid, blockedUidSet]
  );

  const filteredRecipients = useMemo(() => {
    const q = recipientSearch.trim().toLowerCase();
    if (!q) return eligibleRecipients;
    return eligibleRecipients.filter((p) =>
      `${p.displayName} ${p.username} ${p.cityOrVillage} ${p.country}`.toLowerCase().includes(q)
    );
  }, [eligibleRecipients, recipientSearch]);

  const activeRecipient =
    eligibleRecipients.find((p) => p.uid === recipientUid) || initialRecipient || null;
  const selectedGift = GIFT_CATALOG.find((g) => g.id === selectedGiftId) || GIFT_CATALOG[0];

  const amountUsd = mode === 'gift' ? selectedGift.priceUsd : Number(amountInput);
  const currentBalance = wallet?.balanceUsd ?? 0;
  const feeBreakdown = calculateTransferFee(amountUsd, walletSettings, isPrimaryAdmin);
  const needsApproval = doesTransferNeedApproval(
    amountUsd,
    walletSettings,
    walletPermission,
    isPrimaryAdmin
  );
  const maxTransferUsd = isPrimaryAdmin ? 1_000_000_000_000 : 50000;
  const sliderMaxUsd = Math.max(
    1,
    Math.min(currentBalance > 0 ? currentBalance : 500, isPrimaryAdmin ? 100000 : 5000)
  );
  const transferBlocked =
    !isPrimaryAdmin &&
    (walletSettings.walletsEnabled === false ||
      walletPermission?.walletVisible === false ||
      walletPermission?.canTransfer === false ||
      walletPermission?.accountStatus === 'blocked' ||
      walletPermission?.accountStatus === 'banned');

  const handleTogglePrivacyEye = () => {
    if (onToggleHideBalance) {
      onToggleHideBalance();
    } else {
      setLocalHideBal((prev) => !prev);
    }
  };

  const displayBal = (usd: number) =>
    localHideBal ? MASK : formatMoney(usd, preferredCurrency);

  const validateBeforeSend = (): boolean => {
    if (!currentUser || !wallet) {
      onRequireAuth();
      return false;
    }
    if (!isOnline) {
      setErrorMsg('Internet connection required to execute verified transfers.');
      return false;
    }
    if (transferBlocked) {
      setErrorMsg(
        walletPermission?.adminNote ||
          'Wallet transfers are currently disabled or restricted for your account by Administration.'
      );
      return false;
    }
    if (!activeRecipient) {
      setErrorMsg('Select a recipient from the global directory.');
      return false;
    }
    const roundedAmount = Number(amountUsd.toFixed(2));
    if (!Number.isFinite(amountUsd) || roundedAmount <= 0 || roundedAmount > maxTransferUsd) {
      setErrorMsg(
        `Enter a valid amount between $0.01 and ${formatMoney(maxTransferUsd, preferredCurrency)}.`
      );
      return false;
    }
    if (feeBreakdown.totalDebitUsd > currentBalance) {
      setErrorMsg(
        `Insufficient Current Wallet balance (${displayBal(currentBalance)} available; total with fee is ${formatMoney(feeBreakdown.totalDebitUsd, preferredCurrency)}).`
      );
      return false;
    }
    return true;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!validateBeforeSend()) return;
    if (requireConfirmStep && !confirmStage) {
      setConfirmStage(true);
      return;
    }
    if (!currentUser || !wallet || !activeRecipient) return;

    setSubmitting(true);
    try {
      const roundedAmount = Number(amountUsd.toFixed(2));
      const txRef = doc(collection(db, 'transactions'));
      const cleanNote = stealthPrivacy
        ? 'Private encrypted wallet transfer'
        : note.trim().slice(0, VALIDATION_LIMITS.NOTE_MAX);
      const txStatus = needsApproval ? 'pending_admin' : 'pending_claim';

      await setDoc(txRef, {
        senderId: currentUser.uid,
        senderUsername: currentUser.username,
        senderName: currentUser.displayName.slice(0, 64),
        recipientId: activeRecipient.uid,
        recipientUsername: activeRecipient.username,
        recipientName: activeRecipient.displayName.slice(0, 64),
        kind: mode,
        amountUsd: roundedAmount,
        feeUsd: feeBreakdown.feeUsd,
        netAmountUsd: feeBreakdown.netAmountUsd,
        requiresApproval: needsApproval,
        reviewerUids: (walletSettings.teamAdminUids || []).slice(0, 12),
        currency: preferredCurrency,
        ...(mode === 'gift'
          ? {
              giftId: selectedGift.id,
              giftName: selectedGift.name,
              giftEmoji: selectedGift.emoji,
            }
          : {}),
        note: cleanNote,
        status: txStatus,
        createdAt: serverTimestamp(),
      });

      await updateDoc(doc(db, 'wallets', currentUser.uid), {
        balanceUsd: Number(Math.max(0, currentBalance - feeBreakdown.totalDebitUsd).toFixed(2)),
        totalSentUsd: Number((wallet.totalSentUsd + roundedAmount).toFixed(2)),
        totalFeesPaidUsd: Number(((wallet.totalFeesPaidUsd ?? 0) + feeBreakdown.feeUsd).toFixed(2)),
        totalGiftsSent: mode === 'gift' ? wallet.totalGiftsSent + 1 : wallet.totalGiftsSent,
        updatedAt: serverTimestamp(),
      });

      if (!needsApproval) {
        addDoc(collection(db, 'notifications'), {
          recipientId: activeRecipient.uid,
          actorId: currentUser.uid,
          actorName: currentUser.displayName.slice(0, 64),
          type: mode === 'gift' ? 'gift_received' : 'money_received',
          title: (mode === 'gift'
            ? `${selectedGift.emoji} ${selectedGift.name} received`
            : `Money transfer received (${formatMoney(roundedAmount, preferredCurrency)})`
          ).slice(0, 120),
          body: (mode === 'gift'
            ? `${currentUser.displayName} sent you ${selectedGift.name} (${formatMoney(roundedAmount, preferredCurrency)})${cleanNote && !stealthPrivacy ? `: "${cleanNote}"` : '.'}`
            : `${currentUser.displayName} sent you ${formatMoney(roundedAmount, preferredCurrency)}${cleanNote && !stealthPrivacy ? `: "${cleanNote}"` : '.'}`
          ).slice(0, 300),
          targetSection: 'wallet',
          targetId: txRef.id,
          read: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }

      if (shareInDm) {
        try {
          const sorted = [currentUser.uid, activeRecipient.uid].sort();
          const convId = `${sorted[0]}_${sorted[1]}`;
          const convRef = doc(db, 'conversations', convId);
          const convSnap = await getDoc(convRef);
          if (!convSnap.exists()) {
            await setDoc(convRef, {
              participantIds: sorted,
              participantNames: {
                [currentUser.uid]: currentUser.displayName,
                [activeRecipient.uid]: activeRecipient.displayName,
              },
              lastMessageCiphertext: '',
              mutedBy: [],
              disappearingHours: 0,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          const rawDmNote = note.trim().slice(0, VALIDATION_LIMITS.NOTE_MAX);
          const dmEnvelope = {
            v: 2,
            text:
              mode === 'gift'
                ? `Sent ${selectedGift.emoji} ${selectedGift.name} (${formatMoney(roundedAmount, preferredCurrency)})${needsApproval ? ' [Awaiting Admin Check]' : ''}${rawDmNote ? ` — "${rawDmNote}"` : ''}`
                : `Sent ${formatMoney(roundedAmount, preferredCurrency)} via ShareKaroo Wallet${needsApproval ? ' [Awaiting Admin Check]' : ''}${rawDmNote ? ` — "${rawDmNote}"` : ''}`,
            transfer: {
              kind: mode,
              amountUsd: roundedAmount,
              giftName: mode === 'gift' ? selectedGift.name : undefined,
              giftEmoji: mode === 'gift' ? selectedGift.emoji : undefined,
              note: rawDmNote,
            },
          };
          const encrypted = await encryptMessage(JSON.stringify(dmEnvelope), convId, sorted);
          await setDoc(doc(collection(db, `conversations/${convId}/messages`)), {
            senderId: currentUser.uid,
            ciphertext: encrypted.ciphertext,
            iv: encrypted.iv,
            algorithm: encrypted.algorithm,
            readBy: [currentUser.uid],
            createdAt: serverTimestamp(),
          });
          await updateDoc(convRef, {
            lastMessageCiphertext: encrypted.ciphertext.slice(0, 80),
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Non-fatal if DM thread note fails
        }
      }

      onSuccess?.(
        stealthPrivacy
          ? `Private transfer dispatched (${formatMoney(roundedAmount, preferredCurrency)}).`
          : needsApproval
          ? `Transfer of ${formatMoney(roundedAmount, preferredCurrency)} to @${activeRecipient.username} submitted for Admin Check & Balance approval.`
          : mode === 'gift'
          ? `Sent ${selectedGift.emoji} ${selectedGift.name} to @${activeRecipient.username}.`
          : `Sent ${formatMoney(roundedAmount, preferredCurrency)} to @${activeRecipient.username}.`
      );
      onClose();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'transactions');
      setErrorMsg('Unable to complete transfer. Please verify permissions or try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className="w-full max-w-lg rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto"
          >
            {/* Modal Header with Privacy Eye */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {mode === 'gift' ? (
                  <Gift className="w-5 h-5 text-teal-600 dark:text-teal-400" />
                ) : (
                  <Wallet className="w-5 h-5 text-teal-600 dark:text-teal-400" />
                )}
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {mode === 'gift' ? 'Send Global Gift' : 'Send Money Securely'}
                </h2>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleTogglePrivacyEye}
                  aria-label={localHideBal ? 'Show wallet balance' : 'Hide wallet balance'}
                  title={localHideBal ? 'Show Balance' : 'Hide Balance'}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[34px]"
                >
                  {localHideBal ? (
                    <Eye className="w-3.5 h-3.5 text-teal-600" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5" />
                  )}
                  <span>{localHideBal ? 'Show' : 'Hide'}</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close transfer modal"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white min-h-[34px] min-w-[34px] flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Transfer Route Indicator (Current Wallet -> Recipient Current Wallet) */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <p className="text-[10px] text-slate-500 dark:text-slate-400">From Current Wallet</p>
                <p className="font-mono font-bold tabular-nums text-slate-900 dark:text-white truncate">
                  {displayBal(currentBalance)}
                </p>
              </div>
              <div className="flex items-center gap-1 text-teal-600 dark:text-teal-400 font-semibold shrink-0">
                <ArrowRight className="w-4 h-4" />
                <span className="text-[11px]">{needsApproval ? 'Admin Check' : 'Instant'}</span>
                <ArrowRight className="w-4 h-4" />
              </div>
              <div className="text-right min-w-0">
                <p className="text-[10px] text-slate-500 dark:text-slate-400">To Recipient</p>
                <p className="font-semibold text-slate-900 dark:text-white truncate">
                  {activeRecipient ? `@${activeRecipient.username}` : 'Select member'}
                </p>
              </div>
            </div>

            {onChangeCurrency && (
              <div className="space-y-1">
                <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Preview Currency (USD, EUR, GBP or 160+ world currencies)
                </span>
                <CurrencySelector
                  value={preferredCurrency}
                  onChange={onChangeCurrency}
                  compact
                  showQuickDefaults
                  ariaLabel="Switch send currency preview"
                />
              </div>
            )}

            {/* Mode Segmented Control */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setMode('gift');
                  setConfirmStage(false);
                }}
                className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors min-h-[36px] ${
                  mode === 'gift'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Send Gift
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('money');
                  setConfirmStage(false);
                }}
                className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors min-h-[36px] ${
                  mode === 'money'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Send Money
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Recipient Search + Quick Slidebar + Dropdown */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Recipient
                </label>

                {!initialRecipient && eligibleRecipients.length > 0 && (
                  <>
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="search"
                        value={recipientSearch}
                        onChange={(e) => {
                          setRecipientSearch(e.target.value);
                          setConfirmStage(false);
                        }}
                        placeholder="Search member by name, @username, or country..."
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[38px]"
                      />
                    </div>

                    {/* Horizontal Quick Recipient Slidebar */}
                    <div className="flex items-center gap-2 overflow-x-auto pb-1">
                      {filteredRecipients.slice(0, 14).map((p) => {
                        const selected = p.uid === recipientUid;
                        return (
                          <button
                            key={p.uid}
                            type="button"
                            onClick={() => {
                              setRecipientUid(p.uid);
                              setConfirmStage(false);
                            }}
                            className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-left shrink-0 transition-colors min-h-[40px] ${
                              selected
                                ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/40'
                                : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            <img
                              src={p.avatarUrl || HERO_ASSET_PATHS.explorerAvatar}
                              alt={p.displayName}
                              referrerPolicy="no-referrer"
                              className="w-6 h-6 rounded-full object-cover shrink-0"
                            />
                            <div className="min-w-0 max-w-[110px]">
                              <p className="text-[11px] font-semibold text-slate-900 dark:text-slate-100 truncate flex items-center gap-1">
                                <span className="truncate">@{p.username}</span>
                                {p.verifiedIdentity && (
                                  <ShieldCheck className="w-3 h-3 text-teal-600 shrink-0" />
                                )}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}

                {initialRecipient ? (
                  <div className="flex items-center gap-3 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                    <img
                      src={initialRecipient.avatarUrl || HERO_ASSET_PATHS.explorerAvatar}
                      alt={initialRecipient.displayName}
                      referrerPolicy="no-referrer"
                      className="w-9 h-9 rounded-full object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {initialRecipient.displayName}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        @{initialRecipient.username} · {initialRecipient.cityOrVillage}, {initialRecipient.country}
                      </p>
                    </div>
                  </div>
                ) : eligibleRecipients.length === 0 ? (
                  <p className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400">
                    No public community members available in directory yet. Visit a member profile to send a direct transfer.
                  </p>
                ) : (
                  <select
                    aria-label="Select recipient"
                    value={recipientUid}
                    onChange={(e) => {
                      setRecipientUid(e.target.value);
                      setConfirmStage(false);
                    }}
                    required
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                  >
                    <option value="">Select member...</option>
                    {filteredRecipients.map((p) => (
                      <option key={p.uid} value={p.uid}>
                        {p.displayName} (@{p.username}) — {p.cityOrVillage}, {p.country}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {mode === 'gift' ? (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    Choose a Gift
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {GIFT_CATALOG.map((gift) => {
                      const selected = gift.id === selectedGiftId;
                      return (
                        <button
                          key={gift.id}
                          type="button"
                          onClick={() => {
                            setSelectedGiftId(gift.id);
                            setConfirmStage(false);
                          }}
                          className={`p-2.5 rounded-lg border text-left transition-colors ${
                            selected
                              ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/40'
                              : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <div className="text-xl">{gift.emoji}</div>
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 mt-1 truncate">
                            {gift.name}
                          </p>
                          <p className="text-[11px] font-mono tabular-nums text-teal-700 dark:text-teal-300">
                            {formatMoney(gift.priceUsd, preferredCurrency)}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Amount (USD Base)
                    </label>
                    <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      Available: {displayBal(currentBalance)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0.01}
                      max={maxTransferUsd}
                      step="0.01"
                      required
                      value={amountInput}
                      onChange={(e) => {
                        setAmountInput(e.target.value);
                        setConfirmStage(false);
                      }}
                      className="flex-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 min-h-[42px]"
                    />
                    {preferredCurrency !== 'USD' && Number.isFinite(amountUsd) && amountUsd > 0 && (
                      <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        ≈ {formatMoney(amountUsd, preferredCurrency)}
                      </span>
                    )}
                  </div>

                  {/* Interactive Amount Slider */}
                  <div className="space-y-1">
                    <input
                      type="range"
                      aria-label="Slide to pick transfer amount"
                      min={1}
                      max={sliderMaxUsd}
                      step={1}
                      value={Math.min(sliderMaxUsd, Math.max(1, Number(amountInput) || 1))}
                      onChange={(e) => {
                        setAmountInput(e.target.value);
                        setConfirmStage(false);
                      }}
                      className="w-full accent-teal-600 cursor-pointer"
                    />
                    <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-400">
                      <span>$1</span>
                      <span>Slide Amount</span>
                      <span>{displayBal(sliderMaxUsd)}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {[5, 10, 25, 50, 100, 250, 500].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setAmountInput(String(preset));
                          setConfirmStage(false);
                        }}
                        className={`px-2.5 py-1 rounded-md border text-xs font-mono tabular-nums transition-colors ${
                          Number(amountInput) === preset
                            ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 font-semibold'
                            : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        {preferredCurrency === 'USD' ? `$${preset}` : `${formatMoney(preset, preferredCurrency)} ($${preset})`}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Optional Note */}
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Personal Message (Optional)
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => {
                    setNote(e.target.value);
                    setConfirmStage(false);
                  }}
                  maxLength={VALIDATION_LIMITS.NOTE_MAX}
                  placeholder={mode === 'gift' ? 'Add a warm note with your gift...' : 'Reference or thank you note...'}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                />
              </div>

              {/* Privacy & Security Toggles */}
              <div className="space-y-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3">
                <label className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <span className="inline-flex items-center gap-2">
                    <Lock className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                    <span>Also notify inside AES-GCM-256 encrypted DM</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={shareInDm}
                    onChange={(e) => setShareInDm(e.target.checked)}
                    className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                  />
                </label>

                <label className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <span className="inline-flex items-center gap-2">
                    <EyeOff className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span>Stealth Ledger Note (Mask memo &amp; toast details)</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={stealthPrivacy}
                    onChange={(e) => setStealthPrivacy(e.target.checked)}
                    className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                  />
                </label>

                <label className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <span className="inline-flex items-center gap-2">
                    <ShieldCheck className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                    <span>2-Step Safety Review before dispatching</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={requireConfirmStep}
                    onChange={(e) => {
                      setRequireConfirmStep(e.target.checked);
                      setConfirmStage(false);
                    }}
                    className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                  />
                </label>
              </div>

              {/* Live Fee & Settlement Summary */}
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 space-y-1 text-[11px]">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Transfer Fee</span>
                  <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {feeBreakdown.feeUsd > 0
                      ? `${formatMoney(feeBreakdown.feeUsd, preferredCurrency)} (${walletSettings.transferFeePercent}% + $${walletSettings.flatFeeUsd})`
                      : '$0.00 (Free)'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Total Debited from Current Wallet</span>
                  <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                    {formatMoney(feeBreakdown.totalDebitUsd, preferredCurrency)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Delivery Mode</span>
                  <span
                    className={`font-semibold ${
                      needsApproval ? 'text-amber-600 dark:text-amber-400' : 'text-teal-600 dark:text-teal-400'
                    }`}
                  >
                    {needsApproval ? 'Requires Admin Check & Balance Approval' : 'Instant Dispatch'}
                  </span>
                </div>
              </div>

              {confirmStage && (
                <div className="rounded-lg border border-teal-300 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 p-3 text-xs text-teal-900 dark:text-teal-200 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">Confirm Transfer Details</p>
                    <p className="mt-0.5">
                      Send {formatMoney(feeBreakdown.totalDebitUsd, preferredCurrency)} from your Current Wallet to{' '}
                      <strong>@{activeRecipient?.username}</strong>. Click &ldquo;Confirm &amp; Dispatch&rdquo; below to authorize.
                    </p>
                  </div>
                </div>
              )}

              {transferBlocked && (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  Outgoing transfers are currently disabled or blocked for this account by Administration.
                </p>
              )}

              {errorMsg && <p className="text-xs text-rose-600 dark:text-rose-400">{errorMsg}</p>}

              <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 gap-3">
                <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  Current: {displayBal(currentBalance)}
                </div>
                <div className="flex items-center gap-2">
                  {confirmStage && (
                    <button
                      type="button"
                      onClick={() => setConfirmStage(false)}
                      className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 min-h-[42px]"
                    >
                      Edit
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={submitting || transferBlocked || !activeRecipient || !isOnline}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-50 min-h-[42px]"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>
                      {submitting
                        ? 'Sending...'
                        : confirmStage
                        ? `Confirm & Dispatch (${formatMoney(feeBreakdown.totalDebitUsd, preferredCurrency)})`
                        : needsApproval
                        ? `Review & Check (${formatMoney(feeBreakdown.totalDebitUsd, preferredCurrency)})`
                        : mode === 'gift'
                        ? `Review ${selectedGift.emoji} (${formatMoney(feeBreakdown.totalDebitUsd, preferredCurrency)})`
                        : `Review Send (${formatMoney(feeBreakdown.totalDebitUsd, preferredCurrency)})`}
                    </span>
                  </button>
                </div>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
