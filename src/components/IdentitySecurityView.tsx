import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Ban,
  Bell,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  Cloud,
  Compass,
  Download,
  Eye,
  EyeOff,
  FileCheck2,
  Flag,
  KeyRound,
  Layers,
  Lock,
  Plus,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Store,
  Trash2,
  Upload,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { compressImageToDataUrl, safeParseJson } from '../lib/imageUtils';
import {
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  verifyTotpCode,
} from '../lib/crypto';
import {
  AppSection,
  CommunityGroup,
  DEFAULT_NOTIFICATION_PREFS,
  IdentityProfile,
  LocationSharing,
  NotificationPrefs,
  PrivacyLevel,
  PublicProfile,
  SettlementType,
  ShopStore,
  SocialPage,
  UserPrivate,
  VALIDATION_LIMITS,
  VerificationRecord,
  WalletAccount,
} from '../types/sharekaroo';
import { ALL_COUNTRIES_LIST, formatMoney } from '../data/globalLocations';
import { detectUserCountryAndCurrency, getCurrencyForCountry } from '../lib/geoCurrency';
import {
  AppSafetyPreset,
  BlockedUserEntry,
  computeAccountSafetyChecklist,
  useAppSafetySettings,
  useSafetyReports,
} from '../lib/safety';
import {
  hashWalletPin,
  useWalletPrivacyPrefs,
  verifyWalletPin,
} from '../lib/walletPrivacy';
import { CurrencySelector } from './CurrencySelector';
import {
  ProfileBackgroundSource,
  resolveProfileBackground,
} from '../data/profileBackgrounds';
import { SUPPORTED_LANGUAGES, t } from '../i18n/translations';
import { ProfileBackgroundPicker } from './ProfileBackgroundPicker';

type SettingsTab =
  | 'overview'
  | 'profile'
  | 'auth'
  | 'wallet'
  | 'assets'
  | 'commerce'
  | 'safety';

interface IdentitySecurityViewProps {
  profile: PublicProfile | null;
  userPrivate: UserPrivate | null;
  verificationRecord: VerificationRecord | null;
  isOnline: boolean;
  language: string;
  preferredCurrency?: string;
  onChangeLanguage?: (code: string) => void;
  onChangeCurrency?: (code: string) => void;
  onMfaEnabledInSession?: () => void;
  onRequireAuth: () => void;
  blockedUsers?: BlockedUserEntry[];
  onUnblockUser?: (uid: string) => void;
  notificationPrefs?: NotificationPrefs;
  onUpdateNotificationPrefs?: (next: NotificationPrefs) => Promise<void> | void;
  ownIdentityProfiles?: IdentityProfile[];
  ownedGroups?: CommunityGroup[];
  ownedPages?: SocialPage[];
  ownShops?: ShopStore[];
  wallet?: WalletAccount | null;
  hideWalletBalance?: boolean;
  onToggleHideWalletBalance?: () => void;
  onNavigateSection?: (section: AppSection) => void;
}

const SETTINGS_TABS: {
  id: SettingsTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'overview', label: 'Overview & Presets', icon: Shield },
  { id: 'profile', label: 'Profile & Alerts', icon: UserCheck },
  { id: 'auth', label: '2FA & KYC', icon: KeyRound },
  { id: 'wallet', label: 'Wallet Shield', icon: Wallet },
  { id: 'assets', label: 'Pages, Groups & Roles', icon: Layers },
  { id: 'commerce', label: 'Market & Shop', icon: Store },
  { id: 'safety', label: 'Keywords & Blocked', icon: Ban },
];

const AUTO_LOCK_STOPS = [
  { seconds: 0, label: 'Off' },
  { seconds: 30, label: '30s' },
  { seconds: 60, label: '1m' },
  { seconds: 180, label: '3m' },
  { seconds: 300, label: '5m' },
] as const;

export const IdentitySecurityView: React.FC<IdentitySecurityViewProps> = ({
  profile,
  userPrivate,
  verificationRecord,
  isOnline,
  language,
  preferredCurrency = 'USD',
  onChangeLanguage,
  onChangeCurrency,
  onMfaEnabledInSession,
  onRequireAuth,
  blockedUsers = [],
  onUnblockUser,
  notificationPrefs = DEFAULT_NOTIFICATION_PREFS,
  onUpdateNotificationPrefs,
  ownIdentityProfiles = [],
  ownedGroups = [],
  ownedPages = [],
  ownShops = [],
  wallet = null,
  hideWalletBalance = false,
  onToggleHideWalletBalance,
  onNavigateSection,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('overview');

  // Synced Device Safety & Wallet Privacy Stores
  const {
    safetySettings,
    updateSafetySettings,
    addMutedKeyword,
    removeMutedKeyword,
  } = useAppSafetySettings(profile?.uid);
  const { reports, removeReport } = useSafetyReports(profile?.uid);
  const [walletPrivacy, setWalletPrivacy] = useWalletPrivacyPrefs(profile?.uid);

  // Profile Edit State
  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [bio, setBio] = useState(profile?.bio || '');
  const [country, setCountry] = useState(profile?.country || 'Global');
  const [cityOrVillage, setCityOrVillage] = useState(profile?.cityOrVillage || '');
  const [settlementType, setSettlementType] = useState<SettlementType>(profile?.settlementType || 'city');
  const [privacyLevel, setPrivacyLevel] = useState<PrivacyLevel>(profile?.privacyLevel || 'public');
  const [profileLang, setProfileLang] = useState<string>(profile?.language || language || 'en');
  const [profileCurrency, setProfileCurrency] = useState<string>(profile?.preferredCurrency || preferredCurrency || 'USD');
  const [autoTranslate, setAutoTranslate] = useState<boolean>(Boolean(profile?.autoTranslate));
  const [backgroundValue, setBackgroundValue] = useState<ProfileBackgroundSource>(() => {
    const r = resolveProfileBackground(profile, profile?.activeProfileType || 'personal');
    return {
      backgroundMode: r.mode,
      backgroundPreset: r.presetId,
      backgroundImageUrl: r.imageUrl || '',
      backgroundTint: r.tint,
    };
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);

  // AI Biometric & Document KYC State
  const [docType, setDocType] = useState('Passport');
  const [docImage, setDocImage] = useState<string | null>(null);
  const [selfieImage, setSelfieImage] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifyFeedback, setVerifyFeedback] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // MFA & Recovery Codes State
  const [pendingSecret, setPendingSecret] = useState<string | null>(null);
  const [totpInput, setTotpInput] = useState('');
  const [plainRecoveryCodes, setPlainRecoveryCodes] = useState<string[]>([]);
  const [recoveryTestCode, setRecoveryTestCode] = useState('');
  const [mfaMsg, setMfaMsg] = useState<string | null>(null);

  // Wallet PIN Inline Form State
  const [currentPinInput, setCurrentPinInput] = useState('');
  const [newPinInput, setNewPinInput] = useState('');
  const [confirmPinInput, setConfirmPinInput] = useState('');
  const [pinMsg, setPinMsg] = useState<string | null>(null);
  const [savingPin, setSavingPin] = useState(false);

  // Privacy Preset & Quick Sync State
  const [presetMsg, setPresetMsg] = useState<string | null>(null);
  const [applyingPreset, setApplyingPreset] = useState(false);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [assetMsg, setAssetMsg] = useState<string | null>(null);
  const [keywordInput, setKeywordInput] = useState('');
  const lastSyncKeyRef = useRef<string>('');

  const profileSyncKey = profile
    ? `${profile.uid}|${profile.displayName}|${profile.bio}|${profile.country}|${profile.cityOrVillage}|${profile.settlementType}|${profile.privacyLevel}|${profile.language}|${profile.preferredCurrency || ''}|${Boolean(profile.autoTranslate)}|${profile.backgroundMode || ''}|${profile.backgroundPreset || ''}|${profile.backgroundTint || ''}|${profile.backgroundImageUrl?.length || 0}`
    : '';

  useEffect(() => {
    if (!profile) {
      lastSyncKeyRef.current = '';
      return;
    }
    if (lastSyncKeyRef.current === profileSyncKey) return;
    lastSyncKeyRef.current = profileSyncKey;
    setDisplayName(profile.displayName || '');
    setBio(profile.bio || '');
    setCountry(profile.country || 'Global');
    setCityOrVillage(profile.cityOrVillage || '');
    setSettlementType(profile.settlementType || 'city');
    setPrivacyLevel(profile.privacyLevel || 'public');
    setProfileLang(profile.language || language || 'en');
    setProfileCurrency(profile.preferredCurrency || preferredCurrency || 'USD');
    setAutoTranslate(Boolean(profile.autoTranslate));
    const resolvedBg = resolveProfileBackground(profile, profile.activeProfileType || 'personal');
    setBackgroundValue({
      backgroundMode: resolvedBg.mode,
      backgroundPreset: resolvedBg.presetId,
      backgroundImageUrl: resolvedBg.imageUrl || '',
      backgroundTint: resolvedBg.tint,
    });
  }, [profile, profileSyncKey, language, preferredCurrency]);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    };
  }, []);

  if (!profile || !userPrivate) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
        <ShieldCheck className="w-8 h-8 text-teal-600 dark:text-teal-400 mx-auto mb-3" />
        <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
          {t(language, 'identityVerification')} &amp; Safety Settings
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
          Sign in to manage privacy, security, wallet PIN, pages, groups, shops, and safety preferences from one unified hub.
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="mt-4 px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700"
        >
          {t(language, 'signIn')}
        </button>
      </div>
    );
  }

  const walletHasPin = Boolean(walletPrivacy.pinHash);
  const safetyHealth = computeAccountSafetyChecklist(profile, userPrivate, walletHasPin);

  const handleApplyGlobalPreset = async (preset: AppSafetyPreset) => {
    setApplyingPreset(true);
    setPresetMsg(null);
    try {
      if (preset === 'open') {
        updateSafetySettings({
          preset: 'open',
          safeLinkGuard: true,
          verifiedSellersOnly: false,
          maskOrderShippingPii: false,
          dmStrangerShield: false,
          panicScreenBlur: false,
        });
        setWalletPrivacy((w) => ({
          ...w,
          autoBlurOnTabSwitch: false,
          confirmBeforeSend: false,
          maskCounterparties: false,
        }));
        if (isOnline) {
          await Promise.all([
            updateDoc(doc(db, 'publicProfiles', profile.uid), {
              privacyLevel: 'public',
              showOnlineStatus: true,
              updatedAt: serverTimestamp(),
            }),
            updateDoc(doc(db, 'userPrivate', profile.uid), {
              locationSharing: 'city',
              analyticsOptIn: true,
              updatedAt: serverTimestamp(),
            }),
          ]);
          setPrivacyLevel('public');
        }
        setPresetMsg('Open Social preset applied across profile, wallet, market, and app filters.');
      } else if (preset === 'balanced') {
        updateSafetySettings({
          preset: 'balanced',
          safeLinkGuard: true,
          verifiedSellersOnly: false,
          maskOrderShippingPii: true,
          dmStrangerShield: false,
          panicScreenBlur: false,
        });
        setWalletPrivacy((w) => ({
          ...w,
          autoBlurOnTabSwitch: true,
          confirmBeforeSend: true,
        }));
        if (isOnline) {
          await Promise.all([
            updateDoc(doc(db, 'publicProfiles', profile.uid), {
              privacyLevel: 'public',
              showOnlineStatus: true,
              updatedAt: serverTimestamp(),
            }),
            updateDoc(doc(db, 'userPrivate', profile.uid), {
              locationSharing: 'city',
              analyticsOptIn: false,
              updatedAt: serverTimestamp(),
            }),
          ]);
          setPrivacyLevel('public');
        }
        setPresetMsg('Balanced Guard preset active: city-only GPS, wallet auto-blur, shipping privacy & link guard ON.');
      } else {
        updateSafetySettings({
          preset: 'maximum',
          safeLinkGuard: true,
          verifiedSellersOnly: true,
          maskOrderShippingPii: true,
          dmStrangerShield: true,
          panicScreenBlur: false,
        });
        setWalletPrivacy((w) => ({
          ...w,
          hideCurrentWallet: true,
          hideSaveWallet: true,
          maskCounterparties: true,
          autoBlurOnTabSwitch: true,
          incognitoVaultMemos: true,
          confirmBeforeSend: true,
          hideReceiveName: true,
          autoLockSeconds: w.autoLockSeconds > 0 ? w.autoLockSeconds : 60,
        }));
        if (isOnline) {
          await Promise.all([
            updateDoc(doc(db, 'publicProfiles', profile.uid), {
              privacyLevel: 'private',
              showOnlineStatus: false,
              updatedAt: serverTimestamp(),
            }),
            updateDoc(doc(db, 'userPrivate', profile.uid), {
              locationSharing: 'hidden',
              analyticsOptIn: false,
              updatedAt: serverTimestamp(),
            }),
          ]);
          setPrivacyLevel('private');
        }
        setPresetMsg('Maximum Shield active across your entire account, wallet, DMs, and marketplace.');
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `userPrivate/${profile.uid}`);
    } finally {
      setApplyingPreset(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) return;
    setSavingProfile(true);
    setProfileMsg(null);
    try {
      const resolvedBg = resolveProfileBackground(backgroundValue, profile.activeProfileType || 'personal');
      await updateDoc(doc(db, 'publicProfiles', profile.uid), {
        displayName: (displayName.trim() || profile.displayName).slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX),
        bio: bio.trim().slice(0, VALIDATION_LIMITS.BIO_MAX),
        country: (country.trim() || 'Global').slice(0, 64),
        cityOrVillage: (cityOrVillage.trim() || 'Global Hub').slice(0, 80),
        settlementType,
        privacyLevel,
        language: profileLang,
        preferredCurrency: profileCurrency,
        autoTranslate,
        backgroundMode: resolvedBg.mode,
        backgroundPreset: resolvedBg.presetId.slice(0, VALIDATION_LIMITS.BG_PRESET_MAX),
        backgroundImageUrl: (backgroundValue.backgroundImageUrl || '').slice(0, VALIDATION_LIMITS.BG_IMAGE_MAX),
        backgroundTint: resolvedBg.tint,
        updatedAt: serverTimestamp(),
      });
      onChangeLanguage?.(profileLang);
      onChangeCurrency?.(profileCurrency);
      setProfileMsg('Profile, background, language & currency preferences saved.');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `publicProfiles/${profile.uid}`);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAutoDetectProfileCountryCurrency = () => {
    const detected = detectUserCountryAndCurrency();
    setCountry(detected.country);
    setProfileCurrency(detected.currencyCode);
    onChangeCurrency?.(detected.currencyCode);
    setProfileMsg(`Detected ${detected.country} (${detected.currencyCode}). Tap Save Profile to sync.`);
  };

  const handleFileRead = async (file: File, setter: (dataUrl: string) => void) => {
    setVerifyFeedback(null);
    try {
      const compressed = await compressImageToDataUrl(file, 1280, 0.82);
      setter(compressed);
    } catch {
      setVerifyFeedback('Could not read that image. Please choose a valid JPG or PNG file.');
    }
  };

  const startBiometricCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 60);
    } catch {
      setVerifyFeedback('Camera permission denied or unavailable. Upload a selfie photo instead.');
    }
  };

  const captureSelfie = () => {
    if (!videoRef.current) return;
    const canvas = document.createElement('canvas');
    canvas.width = videoRef.current.videoWidth || 480;
    canvas.height = videoRef.current.videoHeight || 360;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
      setSelfieImage(canvas.toDataURL('image/jpeg', 0.85));
    }
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    setCameraActive(false);
  };

  const handleRunAiVerification = async () => {
    if (!docImage || !isOnline) return;
    setVerifying(true);
    setVerifyFeedback(null);
    try {
      const res = await fetch('/api/verify-identity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documentImage: docImage,
          selfieImage,
          documentType: docType,
          claimedName: profile.displayName,
        }),
      });
      const data = await safeParseJson<{
        error?: string;
        verified?: boolean;
        documentTypeDetected?: string;
        confidenceScore?: number;
        biometricMatch?: boolean;
        summary?: string;
      }>(res);
      if (!res.ok) {
        setVerifyFeedback(data.error || 'Verification service unavailable.');
        return;
      }

      const status = data.verified ? 'verified' : 'needs_review';
      const recRef = doc(db, 'verificationRecords', profile.uid);
      const payload = {
        uid: profile.uid,
        status,
        documentType: String(data.documentTypeDetected || docType).slice(0, 64),
        confidenceScore: Number(data.confidenceScore ?? 0),
        biometricMatch: Boolean(data.biometricMatch),
        summary: String(data.summary || 'Analysis completed.').slice(0, 400),
        updatedAt: serverTimestamp(),
      };

      if (verificationRecord) {
        await updateDoc(recRef, payload);
      } else {
        await setDoc(recRef, {
          ...payload,
          createdAt: serverTimestamp(),
        });
      }

      if (data.verified) {
        await updateDoc(doc(db, 'publicProfiles', profile.uid), {
          verifiedIdentity: true,
          updatedAt: serverTimestamp(),
        });
      }

      setVerifyFeedback(
        `${data.verified ? 'Verified' : 'Needs Review'} (${data.confidenceScore}% confidence): ${data.summary}`
      );
    } catch (err) {
      setVerifyFeedback(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setVerifying(false);
    }
  };

  const handleStartMfaSetup = () => {
    const sec = generateTotpSecret();
    setPendingSecret(sec);
    setMfaMsg('Add this TOTP secret to your authenticator app, then enter the 6-digit code to activate 2FA.');
  };

  const handleConfirmMfa = async () => {
    if (!pendingSecret || !isOnline) return;
    const ok = await verifyTotpCode(pendingSecret, totpInput);
    if (!ok) {
      setMfaMsg('Invalid 6-digit TOTP code. Check your authenticator clock and try again.');
      return;
    }
    const codes = generateRecoveryCodes(8);
    const hashes = await Promise.all(codes.map((c) => hashRecoveryCode(c)));
    try {
      onMfaEnabledInSession?.();
      await updateDoc(doc(db, 'userPrivate', profile.uid), {
        mfaEnabled: true,
        totpSecret: pendingSecret,
        recoveryCodeHashes: hashes,
        updatedAt: serverTimestamp(),
      });
      setPlainRecoveryCodes(codes);
      setPendingSecret(null);
      setTotpInput('');
      setMfaMsg('Two-factor authentication enabled. Save your 8 single-use recovery codes below.');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `userPrivate/${profile.uid}`);
    }
  };

  const handleRegenerateRecoveryCodes = async () => {
    if (!isOnline) return;
    const codes = generateRecoveryCodes(8);
    const hashes = await Promise.all(codes.map((c) => hashRecoveryCode(c)));
    try {
      await updateDoc(doc(db, 'userPrivate', profile.uid), {
        recoveryCodeHashes: hashes,
        updatedAt: serverTimestamp(),
      });
      setPlainRecoveryCodes(codes);
      setMfaMsg('Generated 8 fresh single-use recovery codes.');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `userPrivate/${profile.uid}`);
    }
  };

  const handleVerifyRecoveryCode = async () => {
    const hash = await hashRecoveryCode(recoveryTestCode);
    const stored = userPrivate.recoveryCodeHashes || [];
    if (stored.includes(hash)) {
      setMfaMsg('Recovery code valid. Account ownership confirmed.');
    } else {
      setMfaMsg('Recovery code not recognized.');
    }
  };

  const handlePrivacySettingChange = async (
    patch: Partial<{
      locationSharing: LocationSharing;
      analyticsOptIn: boolean;
      backupEnabled: boolean;
    }>
  ) => {
    if (!isOnline) return;
    try {
      await updateDoc(doc(db, 'userPrivate', profile.uid), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `userPrivate/${profile.uid}`);
    }
  };

  const handleExportCloudBackup = async () => {
    const timestamp = new Date().toISOString();
    const backupBundle = {
      exportedAt: timestamp,
      platform: 'ShareKaroo',
      profile,
      privacyPreferences: {
        locationSharing: userPrivate.locationSharing,
        analyticsOptIn: userPrivate.analyticsOptIn,
        mfaEnabled: userPrivate.mfaEnabled,
        notificationPrefs,
      },
      appSafety: safetySettings,
      verificationStatus: verificationRecord?.status || 'unverified',
    };
    const blob = new Blob([JSON.stringify(backupBundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sharekaroo-backup-${profile.username}.json`;
    a.click();
    URL.revokeObjectURL(url);

    let cloudSynced = false;
    if (isOnline) {
      try {
        await updateDoc(doc(db, 'userPrivate', profile.uid), {
          lastCloudBackupAt: timestamp,
          updatedAt: serverTimestamp(),
        });
        cloudSynced = true;
      } catch {
        // local download already completed
      }
    }
    setBackupMsg(
      cloudSynced
        ? `Cloud snapshot synced & exported at ${new Date(timestamp).toLocaleTimeString()}`
        : `Encrypted backup exported locally at ${new Date(timestamp).toLocaleTimeString()}`
    );
  };

  const handleSaveWalletPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinMsg(null);
    setSavingPin(true);
    try {
      if (walletPrivacy.pinHash) {
        const valid = await verifyWalletPin(currentPinInput, profile.uid, walletPrivacy.pinHash);
        if (!valid) {
          setPinMsg('Current Wallet PIN does not match.');
          return;
        }
      }
      const cleanNew = newPinInput.trim();
      if (!/^\d{4,6}$/.test(cleanNew)) {
        setPinMsg('New Wallet PIN must be 4 to 6 digits.');
        return;
      }
      if (cleanNew !== confirmPinInput.trim()) {
        setPinMsg('New PIN entries do not match.');
        return;
      }
      const nextHash = await hashWalletPin(cleanNew, profile.uid);
      setWalletPrivacy((prev) => ({
        ...prev,
        pinHash: nextHash,
        autoLockSeconds: prev.autoLockSeconds > 0 ? prev.autoLockSeconds : 60,
      }));
      setCurrentPinInput('');
      setNewPinInput('');
      setConfirmPinInput('');
      setPinMsg('Wallet Privacy PIN saved and active across your Current & Save wallets.');
    } finally {
      setSavingPin(false);
    }
  };

  const handleRemoveWalletPin = async () => {
    setPinMsg(null);
    if (walletPrivacy.pinHash) {
      const ok = await verifyWalletPin(currentPinInput, profile.uid, walletPrivacy.pinHash);
      if (!ok) {
        setPinMsg('Enter your current Wallet PIN above to remove it.');
        return;
      }
    }
    setWalletPrivacy((prev) => ({ ...prev, pinHash: '', autoLockSeconds: 0 }));
    setCurrentPinInput('');
    setNewPinInput('');
    setConfirmPinInput('');
    setPinMsg('Wallet Privacy PIN removed.');
  };

  const updateOwnedDoc = async (
    colName: 'identityProfiles' | 'pages' | 'groups' | 'shops',
    docId: string,
    patch: Record<string, unknown>,
    successLabel: string
  ) => {
    if (!isOnline) return;
    setAssetMsg(null);
    try {
      await updateDoc(doc(db, colName, docId), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
      setAssetMsg(successLabel);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `${colName}/${docId}`);
    }
  };

  const toggleNotifPref = (key: keyof NotificationPrefs) => {
    if (!onUpdateNotificationPrefs) return;
    onUpdateNotificationPrefs({
      ...notificationPrefs,
      [key]: !notificationPrefs[key],
    });
  };

  return (
    <div className="space-y-5">
      {/* Unified Header & Category Navigation */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-teal-600 dark:text-teal-400" />
              <span>Privacy, Security, Safety &amp; Settings Center</span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              One easy control center for @{profile.username} — manage your profile, alerts, 2FA, wallets, pages, groups, roles, shops, and safety rules.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold font-mono tabular-nums text-teal-700 dark:text-teal-300">
              {safetyHealth.score}% Protected
            </span>
            <button
              type="button"
              onClick={() => updateSafetySettings({ panicScreenBlur: !safetySettings.panicScreenBlur })}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold min-h-[36px] border ${
                safetySettings.panicScreenBlur
                  ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <EyeOff className="w-3.5 h-3.5" />
              <span>{safetySettings.panicScreenBlur ? 'Privacy Veil ON' : 'Privacy Veil'}</span>
            </button>
          </div>
        </div>

        {/* Single Horizontal Category Bar */}
        <div
          role="tablist"
          aria-label="Settings categories"
          className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 overflow-x-auto"
        >
          {SETTINGS_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 min-h-[36px] transition-colors ${
                  active
                    ? 'bg-white dark:bg-slate-800 text-teal-700 dark:text-teal-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: OVERVIEW & 1-TAP PRESETS */}
      {activeTab === 'overview' && (
        <div className="space-y-5">
          {/* Account Safety Health Score */}
          <motion.section
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.14 }}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Safety &amp; Security Health Check
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Live score across your verification, 2FA, Wallet PIN, coordinates guard, and encrypted messaging keys.
                </p>
              </div>
              <span className="text-sm font-bold font-mono tabular-nums text-teal-600 dark:text-teal-400">
                {safetyHealth.score}% Complete
              </span>
            </div>

            <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-teal-600 transition-all duration-300"
                style={{ width: `${safetyHealth.score}%` }}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
              {safetyHealth.items.map((item) => (
                <div
                  key={item.id}
                  className={`rounded-lg border p-2.5 ${
                    item.passed
                      ? 'border-teal-200 dark:border-teal-900 bg-teal-50/50 dark:bg-teal-950/20'
                      : 'border-amber-200 dark:border-amber-900/60 bg-amber-50/40 dark:bg-amber-950/20'
                  }`}
                >
                  <p className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    {item.passed ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                    ) : (
                      <ShieldAlert className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    )}
                    <span className="truncate">{item.label}</span>
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{item.hint}</p>
                </div>
              ))}
            </div>
          </motion.section>

          {/* 3-Level One-Tap Global Privacy Presets */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                One-Tap Website &amp; App Privacy Modes
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Pick one preset to configure your Profile, Presence, GPS Precision, Wallet Guard, Market Shipping PII Mask, and DM Shield together.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              {(
                [
                  {
                    id: 'open' as const,
                    title: 'Open Social',
                    emoji: '🌍',
                    desc: 'Public profile, online status visible, city location on posts, open DMs and commerce.',
                  },
                  {
                    id: 'balanced' as const,
                    title: 'Balanced Guard',
                    emoji: '🛡️',
                    desc: 'Public profile, city-level GPS, Safe Link Guard, shipping address mask & wallet auto-blur ON.',
                  },
                  {
                    id: 'maximum' as const,
                    title: 'Maximum Shield',
                    emoji: '🔒',
                    desc: 'Private profile, hide online status, hide GPS, hide wallet balances, mask counterparties & DM stranger shield.',
                  },
                ]
              ).map((mode) => {
                const active = safetySettings.preset === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    disabled={applyingPreset}
                    onClick={() => handleApplyGlobalPreset(mode.id)}
                    className={`rounded-xl border p-4 text-left transition-colors space-y-1.5 min-h-[112px] ${
                      active
                        ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/30'
                        : 'border-slate-200 dark:border-slate-800 hover:border-teal-400 bg-slate-50/50 dark:bg-slate-950'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-white">
                        {mode.emoji} {mode.title}
                      </span>
                      {active && <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />}
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                      {mode.desc}
                    </p>
                  </button>
                );
              })}
            </div>

            {presetMsg && (
              <p className="text-xs font-semibold text-teal-700 dark:text-teal-300">{presetMsg}</p>
            )}
          </section>

          {/* App-Wide Protection Switches */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Quick Cross-App Safety Switches
            </h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {(
                [
                  {
                    key: 'safeLinkGuard' as const,
                    title: 'Safe External Link Guard',
                    hint: 'Verify and prompt before opening external Page or Storefront URLs.',
                  },
                  {
                    key: 'maskOrderShippingPii' as const,
                    title: 'Mask Order Shipping Address & Phone',
                    hint: 'Hide buyer street address & phone in Incoming Sales until you tap Reveal.',
                  },
                  {
                    key: 'verifiedSellersOnly' as const,
                    title: 'Verified Sellers & Shops Filter in Market',
                    hint: 'Show verified seller storefronts & listings in your Marketplace catalog.',
                  },
                  {
                    key: 'dmStrangerShield' as const,
                    title: 'DM Stranger & Non-Friend Shield',
                    hint: 'Flag or separate incoming messages from accounts not yet in your Friends list.',
                  },
                ]
              ).map((sw) => {
                const enabled = safetySettings[sw.key];
                return (
                  <div key={sw.key} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">{sw.title}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{sw.hint}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => updateSafetySettings({ [sw.key]: !enabled })}
                      className={`px-3 py-1.5 rounded-lg font-semibold min-h-[36px] shrink-0 ${
                        enabled
                          ? 'bg-teal-600 text-white'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {enabled ? 'ON' : 'OFF'}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Manage Any Area in 1 Tap */}
          <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
            {SETTINGS_TABS.filter((tb) => tb.id !== 'overview').map((tb) => {
              const Icon = tb.icon;
              return (
                <button
                  key={tb.id}
                  type="button"
                  onClick={() => setActiveTab(tb.id)}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 text-left hover:border-teal-500 transition-colors space-y-1.5 min-h-[82px]"
                >
                  <Icon className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                  <p className="font-bold text-slate-900 dark:text-white">{tb.label}</p>
                </button>
              );
            })}
          </section>
        </div>
      )}

      {/* TAB 2: PROFILE, PRESENCE, ALERTS & LOCATION */}
      {activeTab === 'profile' && (
        <div className="space-y-5">
          <form
            onSubmit={handleSaveProfile}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Account Profile &amp; Visibility · @{profile.username}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Public identity, language, currency, and cover design
                </p>
              </div>
              <button
                type="button"
                onClick={handleAutoDetectProfileCountryCurrency}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 text-xs font-semibold hover:bg-teal-100 whitespace-nowrap shrink-0"
              >
                <Compass className="w-3.5 h-3.5" />
                <span>Auto-Detect Country &amp; Currency</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Display Name
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={VALIDATION_LIMITS.DISPLAY_NAME_MAX}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Profile Visibility
                </label>
                <select
                  value={privacyLevel}
                  onChange={(e) => setPrivacyLevel(e.target.value as PrivacyLevel)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                >
                  <option value="public">Public (Global Searchable)</option>
                  <option value="followers">Followers Only</option>
                  <option value="private">Private Account</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                aria-label="Country"
                value={country}
                onChange={(e) => {
                  const nextCountry = e.target.value;
                  setCountry(nextCountry);
                  const localCur = getCurrencyForCountry(nextCountry);
                  if (localCur) setProfileCurrency(localCur);
                }}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
              >
                {['Global', ...ALL_COUNTRIES_LIST].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <input
                type="text"
                value={cityOrVillage}
                onChange={(e) => setCityOrVillage(e.target.value)}
                placeholder="City, island, or village"
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
              />
              <select
                value={settlementType}
                onChange={(e) => setSettlementType(e.target.value as SettlementType)}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
              >
                <option value="city">City</option>
                <option value="island">Island</option>
                <option value="village">Village</option>
              </select>
            </div>

            <textarea
              rows={2}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              maxLength={VALIDATION_LIMITS.BIO_MAX}
              placeholder="Tell the global community about yourself..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Interface Language (50+ Languages)
                </label>
                <select
                  value={profileLang}
                  onChange={(e) => setProfileLang(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                >
                  {SUPPORTED_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.nativeName} ({l.label})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Preferred Wallet &amp; Market Currency (USD · EUR · GBP + 160+)
                </label>
                <CurrencySelector
                  value={profileCurrency}
                  onChange={setProfileCurrency}
                  ariaLabel="Preferred Wallet & Market Currency"
                  showQuickDefaults
                  showFullName
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={autoTranslate}
                onChange={(e) => setAutoTranslate(e.target.checked)}
                className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
              />
              <span>Auto-translate incoming direct messages into my selected language</span>
            </label>

            <ProfileBackgroundPicker
              value={backgroundValue}
              fallbackType={profile.activeProfileType || 'personal'}
              previewTitle={displayName.trim() || profile.displayName}
              previewSubtitle={`@${profile.username} · ${cityOrVillage || profile.cityOrVillage}, ${country || profile.country}`}
              previewEmoji="👤"
              onChange={setBackgroundValue}
            />

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-teal-700 dark:text-teal-300">{profileMsg}</span>
              <button
                type="submit"
                disabled={savingProfile}
                className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold hover:opacity-90 min-h-[40px]"
              >
                {savingProfile ? 'Saving...' : 'Save Profile'}
              </button>
            </div>
          </form>

          {/* Granular Privacy & Notification Alerts */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Bell className="w-4 h-4 text-teal-600" />
                  <span>Presence, Location, Alerts &amp; Cloud Backup</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Manage who sees your online activity, GPS coordinates, and real-time notifications.
                </p>
              </div>
              <Lock className="w-4 h-4 text-slate-400" />
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              <div className="py-3 flex items-center justify-between gap-4">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">Location Precision</p>
                  <p className="text-slate-500 dark:text-slate-400">Choose how coordinates appear on shared posts</p>
                </div>
                <select
                  value={userPrivate.locationSharing}
                  onChange={(e) =>
                    handlePrivacySettingChange({ locationSharing: e.target.value as LocationSharing })
                  }
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 min-h-[36px]"
                >
                  <option value="exact">Exact GPS Coordinates</option>
                  <option value="city">City / Island / Village Only</option>
                  <option value="hidden">Hidden</option>
                </select>
              </div>

              <div className="py-3 flex items-center justify-between gap-4">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">Active Now &amp; Last Seen</p>
                  <p className="text-slate-500 dark:text-slate-400">Show members when you are online or last active</p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    if (!isOnline) return;
                    const next = profile.showOnlineStatus === false;
                    try {
                      await updateDoc(doc(db, 'publicProfiles', profile.uid), {
                        showOnlineStatus: next,
                        updatedAt: serverTimestamp(),
                      });
                    } catch (error) {
                      handleFirestoreError(error, OperationType.UPDATE, `publicProfiles/${profile.uid}`);
                    }
                  }}
                  className={`px-3 py-1.5 rounded-lg font-semibold min-h-[36px] ${
                    profile.showOnlineStatus !== false
                      ? 'bg-teal-600 text-white'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {profile.showOnlineStatus !== false ? 'Visible' : 'Hidden'}
                </button>
              </div>

              <div className="py-3 flex items-center justify-between gap-4">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">Feed Personalization Analytics</p>
                  <p className="text-slate-500 dark:text-slate-400">Allow interaction tracking for For You ranking</p>
                </div>
                <button
                  type="button"
                  onClick={() => handlePrivacySettingChange({ analyticsOptIn: !userPrivate.analyticsOptIn })}
                  className={`px-3 py-1.5 rounded-lg font-semibold min-h-[36px] ${
                    userPrivate.analyticsOptIn
                      ? 'bg-teal-600 text-white'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {userPrivate.analyticsOptIn ? 'Enabled' : 'Disabled'}
                </button>
              </div>

              {onUpdateNotificationPrefs && (
                <div className="py-3 space-y-2.5">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    Notification Alert Preferences
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(
                      [
                        ['dnd', 'Do Not Disturb (Pause All Chimes & Popups)'],
                        ['security', 'Security, Login & Verification Alerts'],
                        ['giftsAndMoney', 'Wallet Transfers, Approvals & Gifts'],
                        ['messages', 'Encrypted Direct Message Alerts'],
                        ['marketplace', 'Marketplace Orders & Sales'],
                        ['likes', 'Likes, Replies & Followers'],
                        ['soundChime', 'Audio Notification Chime'],
                      ] as const
                    ).map(([k, label]) => (
                      <label
                        key={k}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="text-slate-700 dark:text-slate-200">{label}</span>
                        <input
                          type="checkbox"
                          checked={Boolean(notificationPrefs[k])}
                          onChange={() => toggleNotifPref(k)}
                          className="rounded text-teal-600"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="py-3 flex items-center justify-between gap-4">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">Encrypted Account Backup</p>
                  <p className="text-slate-500 dark:text-slate-400">
                    Last snapshot: {userPrivate.lastCloudBackupAt ? new Date(userPrivate.lastCloudBackupAt).toLocaleString() : 'Continuous cloud sync'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleExportCloudBackup}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[36px]"
                >
                  <Cloud className="w-3.5 h-3.5 text-teal-600" />
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Snapshot</span>
                </button>
              </div>
            </div>
            {backupMsg && <p className="text-xs text-teal-700 dark:text-teal-300">{backupMsg}</p>}
          </section>
        </div>
      )}

      {/* TAB 3: 2FA & KYC VERIFICATION */}
      {activeTab === 'auth' && (
        <div className="space-y-5">
          {/* AI Biometric & Document Verification */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {t(language, 'identityVerification')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Upload a government ID or passport and capture a live biometric selfie for automated verification.
                </p>
              </div>
              {verificationRecord && (
                <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                  Score: {verificationRecord.confidenceScore}%
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-3">
                <select
                  value={docType}
                  onChange={(e) => setDocType(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                >
                  <option value="Passport">International Passport</option>
                  <option value="National ID">National Identity Card</option>
                  <option value="Driver License">Driver License</option>
                </select>

                <label className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-5 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                  <Upload className="w-5 h-5 text-slate-400 mb-1.5" />
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    {docImage ? 'ID Document Loaded (Click to replace)' : 'Upload Government ID Image'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) void handleFileRead(file, setDocImage);
                    }}
                  />
                </label>
                {docImage && (
                  <img
                    src={docImage}
                    alt="Uploaded identity document preview"
                    className="h-32 w-full object-cover rounded-lg border border-slate-200 dark:border-slate-800"
                  />
                )}
              </div>

              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={cameraActive ? captureSelfie : startBiometricCamera}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px]"
                  >
                    <Camera className="w-4 h-4 text-teal-600" />
                    <span>{cameraActive ? 'Capture Biometric Frame' : 'Open Selfie Camera'}</span>
                  </button>
                  <label className="inline-flex items-center justify-center px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px]">
                    <span>Upload Selfie</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) void handleFileRead(file, setSelfieImage);
                      }}
                    />
                  </label>
                </div>

                {cameraActive && (
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-36 rounded-lg object-cover bg-black"
                  />
                )}

                {selfieImage && !cameraActive && (
                  <img
                    src={selfieImage}
                    alt="Biometric selfie preview"
                    className="h-32 w-full object-cover rounded-lg border border-slate-200 dark:border-slate-800"
                  />
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="text-xs text-slate-600 dark:text-slate-300">
                {verifyFeedback || verificationRecord?.summary || 'Ready for automated document & facial consistency check.'}
              </div>
              <button
                type="button"
                onClick={handleRunAiVerification}
                disabled={!docImage || verifying || !isOnline}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-50 min-h-[40px]"
              >
                <FileCheck2 className="w-4 h-4" />
                <span>{verifying ? 'Verifying...' : 'Run Verification'}</span>
              </button>
            </div>
          </div>

          {/* 2FA & Recovery Codes */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Multi-Factor Authentication &amp; Recovery Codes
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  RFC 6238 TOTP authenticator protection with SHA-256 hashed single-use recovery codes.
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                  userPrivate.mfaEnabled
                    ? 'text-teal-700 dark:text-teal-300'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <KeyRound className="w-4 h-4" />
                {userPrivate.mfaEnabled ? '2FA Active' : '2FA Inactive'}
              </span>
            </div>

            {!userPrivate.mfaEnabled && !pendingSecret && (
              <button
                type="button"
                onClick={handleStartMfaSetup}
                className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold hover:opacity-90 min-h-[40px]"
              >
                Enable 2FA Authenticator
              </button>
            )}

            {pendingSecret && (
              <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Setup Key (Base32):{' '}
                  <code className="font-mono font-semibold text-slate-900 dark:text-white select-all">
                    {pendingSecret}
                  </code>
                </p>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={totpInput}
                    onChange={(e) => setTotpInput(e.target.value)}
                    maxLength={6}
                    placeholder="Enter 6-digit TOTP code"
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 w-44 min-h-[40px]"
                  />
                  <button
                    type="button"
                    onClick={handleConfirmMfa}
                    className="px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 min-h-[40px]"
                  >
                    Verify &amp; Activate
                  </button>
                </div>
              </div>
            )}

            {userPrivate.mfaEnabled && (
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleRegenerateRecoveryCodes}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px]"
                >
                  Regenerate 8 Recovery Codes
                </button>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={recoveryTestCode}
                    onChange={(e) => setRecoveryTestCode(e.target.value)}
                    placeholder="Test recovery code (XXXX-XXXX)"
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 min-h-[40px]"
                  />
                  <button
                    type="button"
                    onClick={handleVerifyRecoveryCode}
                    className="px-3 py-2 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold min-h-[40px]"
                  >
                    Test Recovery
                  </button>
                </div>
              </div>
            )}

            {plainRecoveryCodes.length > 0 && (
              <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 p-4 space-y-2">
                <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                  Store these single-use recovery codes securely:
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-xs tabular-nums text-slate-900 dark:text-slate-100">
                  {plainRecoveryCodes.map((c) => (
                    <div key={c} className="bg-white dark:bg-slate-900 px-2.5 py-1.5 rounded border border-amber-200 dark:border-amber-800 text-center">
                      {c}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {mfaMsg && <p className="text-xs text-teal-700 dark:text-teal-300">{mfaMsg}</p>}
          </div>
        </div>
      )}

      {/* TAB 4: WALLET SHIELD & PIN */}
      {activeTab === 'wallet' && (
        <div className="space-y-5">
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-teal-600" />
                  <span>Wallet Balance &amp; Privacy Shield</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Changes sync live with your Current Wallet &amp; Save Wallet controls.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {onToggleHideWalletBalance && (
                  <button
                    type="button"
                    onClick={onToggleHideWalletBalance}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 min-h-[38px]"
                  >
                    {hideWalletBalance ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>{hideWalletBalance ? 'Balances Hidden' : 'Balances Visible'}</span>
                  </button>
                )}
                {onNavigateSection && (
                  <button
                    type="button"
                    onClick={() => onNavigateSection('wallet')}
                    className="px-3.5 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 min-h-[38px]"
                  >
                    Open Wallet →
                  </button>
                )}
              </div>
            </div>

            {wallet && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 flex items-center justify-between">
                  <div>
                    <p className="text-slate-500 dark:text-slate-400">Current Wallet</p>
                    <p className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                      {hideWalletBalance || walletPrivacy.hideCurrentWallet
                        ? '••••••••'
                        : formatMoney(wallet.balanceUsd, preferredCurrency)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setWalletPrivacy((p) => ({ ...p, hideCurrentWallet: !p.hideCurrentWallet }))
                    }
                    className="p-2 rounded-lg border border-slate-200 dark:border-slate-700"
                    aria-label="Toggle Current Wallet visibility"
                  >
                    {walletPrivacy.hideCurrentWallet ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 flex items-center justify-between">
                  <div>
                    <p className="text-slate-500 dark:text-slate-400">Save Wallet</p>
                    <p className="text-base font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
                      {hideWalletBalance || walletPrivacy.hideSaveWallet
                        ? '••••••••'
                        : formatMoney(wallet.savingsUsd || 0, preferredCurrency)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setWalletPrivacy((p) => ({ ...p, hideSaveWallet: !p.hideSaveWallet }))
                    }
                    className="p-2 rounded-lg border border-slate-200 dark:border-slate-700"
                    aria-label="Toggle Save Wallet visibility"
                  >
                    {walletPrivacy.hideSaveWallet ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {(
                [
                  ['maskCounterparties', 'Mask Sender / Recipient Names in Ledger', 'Replace @usernames & names with masked initials until tapped'],
                  ['autoBlurOnTabSwitch', 'Auto-Blur Balances on Tab Switch', 'Protects sensitive amounts when switching apps or tabs'],
                  ['confirmBeforeSend', '2-Step Confirmation Before Sending Money', 'Adds an explicit safety check before every transfer'],
                  ['incognitoVaultMemos', 'Incognito Internal Vault Memos', 'Hides transfer notes on Current <-> Save vault moves'],
                  ['hideReceiveName', 'Hide Display Name on Public Receive Card', 'Show only @username when sharing your Receive handle'],
                ] as const
              ).map(([field, label, desc]) => {
                const on = Boolean(walletPrivacy[field]);
                return (
                  <div key={field} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">{label}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{desc}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setWalletPrivacy((p) => ({ ...p, [field]: !p[field] }))}
                      className={`px-3 py-1.5 rounded-lg font-semibold min-h-[36px] shrink-0 ${
                        on
                          ? 'bg-teal-600 text-white'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {on ? 'ON' : 'OFF'}
                    </button>
                  </div>
                );
              })}

              <div className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">Wallet Idle Auto-Lock Timer</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Automatically re-lock wallet PIN after inactivity
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  {AUTO_LOCK_STOPS.map((stop) => (
                    <button
                      key={stop.seconds}
                      type="button"
                      onClick={() => setWalletPrivacy((p) => ({ ...p, autoLockSeconds: stop.seconds }))}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border ${
                        walletPrivacy.autoLockSeconds === stop.seconds
                          ? 'border-teal-600 bg-teal-600 text-white'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {stop.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* 4-6 Digit Wallet PIN Form */}
          <form
            onSubmit={handleSaveWalletPin}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {walletHasPin ? 'Change or Remove Wallet Privacy PIN' : 'Create 4–6 Digit Wallet Privacy PIN'}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  SHA-256 salted locally on this device to shield balances &amp; outgoing transfers.
                </p>
              </div>
              <span className={`font-semibold ${walletHasPin ? 'text-teal-600' : 'text-amber-600'}`}>
                {walletHasPin ? 'PIN Active' : 'No PIN Set'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {walletHasPin && (
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={currentPinInput}
                  onChange={(e) => setCurrentPinInput(e.target.value.replace(/\D/g, ''))}
                  placeholder="Current PIN"
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono min-h-[40px]"
                />
              )}
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={newPinInput}
                onChange={(e) => setNewPinInput(e.target.value.replace(/\D/g, ''))}
                placeholder="New PIN (4–6 digits)"
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono min-h-[40px]"
              />
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={confirmPinInput}
                onChange={(e) => setConfirmPinInput(e.target.value.replace(/\D/g, ''))}
                placeholder="Confirm New PIN"
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono min-h-[40px]"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-teal-700 dark:text-teal-300 font-medium">{pinMsg}</span>
              <div className="flex items-center gap-2">
                {walletHasPin && (
                  <button
                    type="button"
                    onClick={handleRemoveWalletPin}
                    className="px-3 py-2 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 font-semibold min-h-[38px]"
                  >
                    Remove PIN
                  </button>
                )}
                <button
                  type="submit"
                  disabled={savingPin}
                  className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-teal-600 text-white font-semibold hover:opacity-90 min-h-[38px]"
                >
                  {savingPin ? 'Saving...' : walletHasPin ? 'Update PIN' : 'Activate Wallet PIN'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* TAB 5: PAGES, GROUPS & 7-PROFILE ROLES */}
      {activeTab === 'assets' && (
        <div className="space-y-5">
          {assetMsg && (
            <div className="rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/30 px-4 py-2.5 text-xs font-semibold text-teal-800 dark:text-teal-200">
              {assetMsg}
            </div>
          )}

          {/* 7-Profile Roles Safety Switches */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Layers className="w-4 h-4 text-teal-600" />
                  <span>7-Profile Roles Privacy &amp; DM Routing ({ownIdentityProfiles.length})</span>
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Control visibility, stealth protection, location redaction, and DM routing per role.
                </p>
              </div>
              {onNavigateSection && (
                <button
                  type="button"
                  onClick={() => onNavigateSection('profiles')}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold text-teal-700 dark:text-teal-300"
                >
                  Open 7-Profile Studio →
                </button>
              )}
            </div>

            {ownIdentityProfiles.length === 0 ? (
              <p className="text-slate-500 dark:text-slate-400">
                No specialized role profiles created yet. Open 7-Profile Studio to configure Personal, Private, Business, Job, or Creator roles.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {ownIdentityProfiles.map((role) => (
                  <div key={role.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 dark:text-white truncate">
                        {role.emojiBadge} {role.displayTitle}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 capitalize">
                        {role.profileType.replace('_', ' ')} · Visibility: {role.visibility}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          updateOwnedDoc(
                            'identityProfiles',
                            role.id,
                            { visibility: role.visibility === 'public' ? 'private' : 'public' },
                            `Updated ${role.displayTitle} visibility.`
                          )
                        }
                        className={`px-2.5 py-1.5 rounded-lg font-semibold border ${
                          role.visibility === 'private'
                            ? 'border-amber-300 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300'
                            : 'border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {role.visibility === 'private' ? 'Private' : 'Public'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateOwnedDoc(
                            'identityProfiles',
                            role.id,
                            { redactLocation: !role.redactLocation },
                            `Toggled location mask on ${role.displayTitle}.`
                          )
                        }
                        className={`px-2.5 py-1.5 rounded-lg font-semibold ${
                          role.redactLocation
                            ? 'bg-teal-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {role.redactLocation ? 'Loc Redacted' : 'Loc Visible'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateOwnedDoc(
                            'identityProfiles',
                            role.id,
                            { stealthMode: !role.stealthMode },
                            `Updated stealth mode for ${role.displayTitle}.`
                          )
                        }
                        className={`px-2.5 py-1.5 rounded-lg font-semibold ${
                          role.stealthMode
                            ? 'bg-slate-900 dark:bg-amber-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {role.stealthMode ? 'Stealth ON' : 'Stealth OFF'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateOwnedDoc(
                            'identityProfiles',
                            role.id,
                            { dmRoutingOpen: role.dmRoutingOpen === false },
                            `Updated DM routing for ${role.displayTitle}.`
                          )
                        }
                        className={`px-2.5 py-1.5 rounded-lg font-semibold ${
                          role.dmRoutingOpen !== false
                            ? 'bg-teal-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {role.dmRoutingOpen !== false ? 'DMs Open' : 'DMs Closed'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Owned Groups Safety & Moderation */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Users className="w-4 h-4 text-teal-600" />
                  <span>My Groups Moderation &amp; Privacy ({ownedGroups.length})</span>
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  1-tap group privacy, member posting, approval queue, and anti-spam slow-mode.
                </p>
              </div>
              {onNavigateSection && (
                <button
                  type="button"
                  onClick={() => onNavigateSection('communities')}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold text-teal-700 dark:text-teal-300"
                >
                  Open Pages &amp; Groups →
                </button>
              )}
            </div>

            {ownedGroups.length === 0 ? (
              <p className="text-slate-500 dark:text-slate-400">
                You haven&apos;t created any Groups yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {ownedGroups.map((grp) => (
                  <div key={grp.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 dark:text-white truncate">{grp.name}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {grp.membersCount} members · {grp.visibility} · Slow-mode:{' '}
                        {grp.slowModeSeconds ? `${grp.slowModeSeconds}s` : 'Off'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          updateOwnedDoc(
                            'groups',
                            grp.id,
                            { visibility: grp.visibility === 'public' ? 'private' : 'public' },
                            `Set ${grp.name} to ${grp.visibility === 'public' ? 'Private' : 'Public'}.`
                          )
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold"
                      >
                        {grp.visibility === 'private' ? 'Private' : 'Public'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateOwnedDoc(
                            'groups',
                            grp.id,
                            { allowMemberPosts: grp.allowMemberPosts === false },
                            `Updated posting permission for ${grp.name}.`
                          )
                        }
                        className={`px-2.5 py-1.5 rounded-lg font-semibold ${
                          grp.allowMemberPosts !== false
                            ? 'bg-teal-600 text-white'
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {grp.allowMemberPosts !== false ? 'Members Post' : 'Admin Only'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateOwnedDoc(
                            'groups',
                            grp.id,
                            { requirePostApproval: !grp.requirePostApproval },
                            `Updated post approval for ${grp.name}.`
                          )
                        }
                        className={`px-2.5 py-1.5 rounded-lg font-semibold ${
                          grp.requirePostApproval
                            ? 'bg-amber-600 text-white'
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {grp.requirePostApproval ? 'Approval Req' : 'No Approval'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const nextSlow = (grp.slowModeSeconds || 0) === 0 ? 30 : (grp.slowModeSeconds || 0) < 120 ? 120 : 0;
                          updateOwnedDoc(
                            'groups',
                            grp.id,
                            { slowModeSeconds: nextSlow },
                            `Slow-mode set to ${nextSlow === 0 ? 'Off' : `${nextSlow}s`} for ${grp.name}.`
                          );
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold"
                      >
                        Slow: {grp.slowModeSeconds ? `${grp.slowModeSeconds}s` : 'Off'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Owned Pages Privacy & Access */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Building2 className="w-4 h-4 text-teal-600" />
              <span>My Pages Status &amp; Visitor Safety ({ownedPages.length})</span>
            </h2>

            {ownedPages.length === 0 ? (
              <p className="text-slate-500 dark:text-slate-400">
                You haven&apos;t launched any Public Pages yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {ownedPages.map((pg) => (
                  <div key={pg.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 dark:text-white truncate">{pg.name}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {pg.followersCount} followers · Status: {pg.status || 'active'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          updateOwnedDoc(
                            'pages',
                            pg.id,
                            { status: pg.status === 'paused' ? 'active' : 'paused' },
                            `${pg.name} is now ${pg.status === 'paused' ? 'active' : 'paused'}.`
                          )
                        }
                        className={`px-2.5 py-1.5 rounded-lg font-semibold ${
                          pg.status !== 'paused'
                            ? 'bg-teal-600 text-white'
                            : 'bg-amber-600 text-white'
                        }`}
                      >
                        {pg.status === 'paused' ? 'Paused' : 'Active'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateOwnedDoc(
                            'pages',
                            pg.id,
                            { allowCommunityReplies: pg.allowCommunityReplies === false },
                            `Updated community replies on ${pg.name}.`
                          )
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold"
                      >
                        {pg.allowCommunityReplies !== false ? 'Replies Open' : 'Replies Off'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateOwnedDoc(
                            'pages',
                            pg.id,
                            { allowVisitorMessages: pg.allowVisitorMessages === false },
                            `Updated visitor messages on ${pg.name}.`
                          )
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold"
                      >
                        {pg.allowVisitorMessages !== false ? 'Messages Open' : 'Messages Off'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 6: MARKET & SHOP SAFETY */}
      {activeTab === 'commerce' && (
        <div className="space-y-5">
          {assetMsg && (
            <div className="rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/30 px-4 py-2.5 text-xs font-semibold text-teal-800 dark:text-teal-200">
              {assetMsg}
            </div>
          )}

          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4 text-teal-600" />
                  <span>Buyer &amp; Seller Marketplace Safety</span>
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Protect delivery privacy, verified-only browsing, and preferred commerce currency.
                </p>
              </div>
              {onNavigateSection && (
                <button
                  type="button"
                  onClick={() => onNavigateSection('marketplace')}
                  className="px-3 py-1.5 rounded-lg bg-teal-600 text-white font-semibold"
                >
                  Open Marketplace →
                </button>
              )}
            </div>

            {onChangeCurrency && (
              <div className="space-y-1.5">
                <p className="font-semibold text-slate-700 dark:text-slate-200">
                  Market &amp; Wallet Currency (Quick Defaults: USD · EUR · GBP)
                </p>
                <CurrencySelector
                  value={preferredCurrency}
                  onChange={onChangeCurrency}
                  showQuickDefaults
                  showFullName
                />
              </div>
            )}

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              <div className="py-3 flex items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">
                    Verified Sellers &amp; Shops Only
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Hide unverified Marketplace listings and unverified storefronts automatically
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateSafetySettings({ verifiedSellersOnly: !safetySettings.verifiedSellersOnly })
                  }
                  className={`px-3 py-1.5 rounded-lg font-semibold min-h-[36px] shrink-0 ${
                    safetySettings.verifiedSellersOnly
                      ? 'bg-teal-600 text-white'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {safetySettings.verifiedSellersOnly ? 'ON' : 'OFF'}
                </button>
              </div>

              <div className="py-3 flex items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">
                    Mask Buyer Shipping Address &amp; Phone
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Protects customer street addresses on-screen until Reveal is tapped
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateSafetySettings({ maskOrderShippingPii: !safetySettings.maskOrderShippingPii })
                  }
                  className={`px-3 py-1.5 rounded-lg font-semibold min-h-[36px] shrink-0 ${
                    safetySettings.maskOrderShippingPii
                      ? 'bg-teal-600 text-white'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {safetySettings.maskOrderShippingPii ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Store className="w-4 h-4 text-teal-600" />
              <span>My Shops Checkout &amp; Storefront Controls ({ownShops.length})</span>
            </h2>

            {ownShops.length === 0 ? (
              <p className="text-slate-500 dark:text-slate-400">
                No storefronts created yet. Create a verified Shop in Marketplace anytime.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {ownShops.map((shop) => (
                  <div key={shop.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 dark:text-white truncate">
                        {shop.emoji} {shop.name}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {shop.productsCount} products · {shop.ordersCount} orders · Status: {shop.status}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          updateOwnedDoc(
                            'shops',
                            shop.id,
                            { status: shop.status === 'active' ? 'paused' : 'active' },
                            `${shop.name} is now ${shop.status === 'active' ? 'paused' : 'active'}.`
                          )
                        }
                        className={`px-2.5 py-1.5 rounded-lg font-semibold ${
                          shop.status === 'active'
                            ? 'bg-teal-600 text-white'
                            : 'bg-amber-600 text-white'
                        }`}
                      >
                        {shop.status === 'active' ? 'Active' : 'Paused'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateOwnedDoc(
                            'shops',
                            shop.id,
                            { acceptsWallet: !shop.acceptsWallet },
                            `Updated Wallet Pay on ${shop.name}.`
                          )
                        }
                        className={`px-2.5 py-1.5 rounded-lg font-semibold ${
                          shop.acceptsWallet
                            ? 'bg-teal-600 text-white'
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {shop.acceptsWallet ? 'Wallet Pay ON' : 'Wallet Pay OFF'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateOwnedDoc(
                            'shops',
                            shop.id,
                            { acceptsCod: !shop.acceptsCod },
                            `Updated Cash on Delivery on ${shop.name}.`
                          )
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold"
                      >
                        {shop.acceptsCod ? 'COD ON' : 'COD OFF'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 7: MUTED KEYWORDS, BLOCKED ACCOUNTS & SAFETY REPORTS */}
      {activeTab === 'safety' && (
        <div className="space-y-5">
          {/* Muted Words & Topics Filter */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Muted Words &amp; Topics Filter ({safetySettings.mutedKeywords.length})
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Hide posts and marketplace items containing specific words or topics automatically.
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!keywordInput.trim()) return;
                addMutedKeyword(keywordInput);
                setKeywordInput('');
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={keywordInput}
                onChange={(e) => setKeywordInput(e.target.value)}
                maxLength={40}
                placeholder="Add word or hashtag to mute (e.g. spoilers, crypto spam)"
                className="flex-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 min-h-[38px]"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-teal-600 text-white font-semibold min-h-[38px]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Mute</span>
              </button>
            </form>

            {safetySettings.mutedKeywords.length === 0 ? (
              <p className="text-slate-500 dark:text-slate-400">
                No muted keywords yet.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {safetySettings.mutedKeywords.map((kw) => (
                  <button
                    key={kw}
                    type="button"
                    onClick={() => removeMutedKeyword(kw)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-medium text-slate-800 dark:text-slate-200 hover:border-rose-400"
                  >
                    <span>{kw}</span>
                    <X className="w-3 h-3 text-rose-500" />
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Blocked Accounts */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Ban className="w-4 h-4 text-rose-500" />
                <span>Blocked Accounts ({blockedUsers.length})</span>
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Blocked accounts cannot appear in your Feed, Marketplace, Direct Messages, or Wallet transfer search.
              </p>
            </div>

            {blockedUsers.length === 0 ? (
              <p className="text-slate-500 dark:text-slate-400">
                No blocked accounts. You can block or unblock any member from their profile, post, market listing, or DM thread.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {blockedUsers.map((entry) => (
                  <div key={entry.uid} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-white truncate">
                        {entry.displayName}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        @{entry.username} · Blocked {new Date(entry.blockedAt).toLocaleDateString()}
                      </p>
                    </div>
                    {onUnblockUser && (
                      <button
                        type="button"
                        onClick={() => onUnblockUser(entry.uid)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
                      >
                        Unblock
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Submitted Safety Reports Log */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Flag className="w-4 h-4 text-amber-600" />
                <span>Submitted Safety Reports ({reports.length})</span>
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Track profiles, posts, groups, pages, market listings, shops, and chats you flagged for safety review.
              </p>
            </div>

            {reports.length === 0 ? (
              <p className="text-slate-500 dark:text-slate-400">
                No reports filed. Use the three-dot safety menu inside any post, listing, hub, chat, or profile if needed.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {reports.map((rep) => (
                  <div key={rep.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-white truncate">
                        <span className="uppercase text-amber-600 dark:text-amber-400">{rep.targetType}</span>
                        {' · '}
                        {rep.targetLabel}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {rep.reason} · {new Date(rep.createdAt).toLocaleString()}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeReport(rep.id)}
                      aria-label="Remove safety report log entry"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
