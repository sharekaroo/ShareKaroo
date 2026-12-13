import React, { useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Compass,
  Globe2,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  MapPin,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { generateIdentityKeyPair, hashRecoveryCode, verifyTotpCode } from '../lib/crypto';
import { compressImageToDataUrl, safeParseJson } from '../lib/imageUtils';
import {
  DEFAULT_NOTIFICATION_PREFS,
  PrivacyLevel,
  SettlementType,
  UserPrivate,
  VALIDATION_LIMITS,
} from '../types/sharekaroo';
import { ALL_COUNTRIES_LIST, HERO_ASSET_PATHS } from '../data/globalLocations';
import {
  detectUserCountryAndCurrency,
  getCurrencyForCountry,
  matchKnownCountry,
} from '../lib/geoCurrency';
import { CurrencySelector } from './CurrencySelector';
import { SUPPORTED_LANGUAGES } from '../i18n/translations';

interface AuthOnboardingModalProps {
  mode: 'signin' | 'username' | 'mfa' | null;
  firebaseUser: User | null;
  userPrivate: UserPrivate | null;
  authError?: string | null;
  signingIn?: boolean;
  language: string;
  darkMode: boolean;
  preferredCurrency: string;
  communityStats?: {
    members: number;
    activeNow: number;
    stories: number;
  };
  onChangeLanguage: (code: string) => void;
  onToggleDarkMode: () => void;
  onChangeCurrency: (code: string) => void;
  onGoogleSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onCompleteOnboarding: () => void;
  onMfaSuccess: () => void;
  onClose: () => void;
}

export const AuthOnboardingModal: React.FC<AuthOnboardingModalProps> = ({
  mode,
  firebaseUser,
  userPrivate,
  authError,
  signingIn = false,
  language,
  darkMode,
  preferredCurrency,
  communityStats,
  onChangeLanguage,
  onToggleDarkMode,
  onChangeCurrency,
  onGoogleSignIn,
  onSignOut,
  onCompleteOnboarding,
  onMfaSuccess,
  onClose,
}) => {
  const [step, setStep] = useState<1 | 2>(1);
  const [username, setUsername] = useState('');
  const [handleStatus, setHandleStatus] = useState<'idle' | 'invalid' | 'checking' | 'available' | 'taken'>('idle');
  const [displayName, setDisplayName] = useState(firebaseUser?.displayName || '');
  const [bio, setBio] = useState('');
  const [avatarUrl, setAvatarUrl] = useState(firebaseUser?.photoURL || '');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const initialGeoRef = useRef(detectUserCountryAndCurrency());
  const [country, setCountry] = useState(() => initialGeoRef.current.country);
  const [cityOrVillage, setCityOrVillage] = useState('Global Hub');
  const [settlementType, setSettlementType] = useState<SettlementType>('city');
  const [selectedLang, setSelectedLang] = useState(language || 'en');
  const [selectedCurrency, setSelectedCurrency] = useState(
    preferredCurrency || initialGeoRef.current.currencyCode || 'USD'
  );
  const [privacyLevel, setPrivacyLevel] = useState<PrivacyLevel>('public');
  const [showOnlineStatus, setShowOnlineStatus] = useState(true);
  const [autoTranslate, setAutoTranslate] = useState(false);
  const [detectingGps, setDetectingGps] = useState(false);
  const [gpsHint, setGpsHint] = useState<string | null>(null);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // MFA challenge state
  const [mfaMethod, setMfaMethod] = useState<'totp' | 'recovery'>('totp');
  const [mfaCode, setMfaCode] = useState('');
  const [verifyingMfa, setVerifyingMfa] = useState(false);

  const lastSyncedUidRef = useRef<string | null>(null);

  // Sync & cleanly reset onboarding/MFA fields whenever Google user changes or signs out
  useEffect(() => {
    const currentUid = firebaseUser?.uid || null;
    if (lastSyncedUidRef.current === currentUid) return;
    lastSyncedUidRef.current = currentUid;
    const detected = detectUserCountryAndCurrency();
    initialGeoRef.current = detected;

    setStep(1);
    setBio('');
    setHandleStatus('idle');
    setGpsHint(null);
    setErrorMsg(null);
    setMfaCode('');
    setMfaMethod('totp');
    setCountry(detected.country);
    setCityOrVillage('Global Hub');
    setSettlementType('city');
    setPrivacyLevel('public');
    setShowOnlineStatus(true);
    setAutoTranslate(false);

    if (firebaseUser) {
      setDisplayName((firebaseUser.displayName || '').slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX));
      const safePhoto =
        firebaseUser.photoURL && firebaseUser.photoURL.length <= 65536
          ? firebaseUser.photoURL
          : '';
      setAvatarUrl(safePhoto);
      const suggested = firebaseUser.email
        ? firebaseUser.email
            .split('@')[0]
            .toLowerCase()
            .replace(/[^a-z0-9_]/g, '_')
            .replace(/^_+|_+$/g, '')
            .slice(0, 20)
        : '';
      setUsername(suggested.length >= 3 ? suggested : '');
    } else {
      setUsername('');
      setDisplayName('');
      setAvatarUrl('');
    }
  }, [firebaseUser]);

  // Clear transient challenge/form errors when switching modal modes
  useEffect(() => {
    setErrorMsg(null);
    if (mode !== 'mfa') {
      setMfaCode('');
    }
  }, [mode]);

  useEffect(() => {
    setSelectedLang(language || 'en');
  }, [language]);

  useEffect(() => {
    setSelectedCurrency(preferredCurrency || 'USD');
  }, [preferredCurrency]);

  // Debounced live @username availability check
  useEffect(() => {
    if (mode !== 'username') return;
    const cleanHandle = username.trim().toLowerCase();
    if (!cleanHandle) {
      setHandleStatus('idle');
      return;
    }
    if (!VALIDATION_LIMITS.USERNAME_REGEX.test(cleanHandle)) {
      setHandleStatus('invalid');
      return;
    }

    let cancelled = false;
    setHandleStatus('checking');
    const timer = window.setTimeout(async () => {
      try {
        const snap = await getDoc(doc(db, 'usernames', cleanHandle));
        if (!cancelled) {
          setHandleStatus(snap.exists() ? 'taken' : 'available');
        }
      } catch {
        if (!cancelled) {
          setHandleStatus('idle');
        }
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [username, mode]);

  if (!mode) return null;

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingAvatar(true);
    setErrorMsg(null);
    try {
      const compressed = await compressImageToDataUrl(file, 360, 0.72);
      if (compressed.length > 65536) {
        setErrorMsg('Compressed photo is still too large. Please try a smaller image.');
        return;
      }
      setAvatarUrl(compressed);
    } catch {
      setErrorMsg('Could not process that image. Please choose a standard JPG or PNG photo.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleDetectHomeGps = () => {
    if (!navigator.geolocation) {
      setGpsHint('Location access is unavailable in this browser. Enter your city or village manually.');
      return;
    }
    setDetectingGps(true);
    setGpsHint(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        try {
          if (!navigator.onLine) {
            setGpsHint(`Coordinates verified (${lat.toFixed(2)}, ${lng.toFixed(2)}). Confirm city & country below.`);
            return;
          }
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`,
            { headers: { Accept: 'application/json' } }
          );
          if (res.ok) {
            const data = await safeParseJson<{
              address?: {
                city?: string;
                town?: string;
                village?: string;
                hamlet?: string;
                island?: string;
                county?: string;
                country?: string;
              };
            }>(res);
            const addr = data?.address || {};
            const detectedPlace =
              addr.city || addr.town || addr.village || addr.hamlet || addr.island || addr.county;
            const matchedCountry = matchKnownCountry(addr.country);
            if (detectedPlace) {
              setCityOrVillage(String(detectedPlace).slice(0, 80));
            }
            if (matchedCountry) {
              setCountry(matchedCountry);
              const matchedCur = getCurrencyForCountry(matchedCountry);
              setSelectedCurrency(matchedCur);
              onChangeCurrency(matchedCur);
            }
            if (addr.village || addr.hamlet) {
              setSettlementType('village');
            } else if (addr.island) {
              setSettlementType('island');
            } else {
              setSettlementType('city');
            }
            setGpsHint(
              detectedPlace
                ? `Detected ${detectedPlace}${matchedCountry ? `, ${matchedCountry} (${getCurrencyForCountry(matchedCountry)})` : ''}`
                : `Coordinates verified (${lat.toFixed(2)}, ${lng.toFixed(2)})`
            );
          } else {
            setGpsHint(`Coordinates verified (${lat.toFixed(2)}, ${lng.toFixed(2)}). Confirm city & country below.`);
          }
        } catch {
          setGpsHint(`Coordinates verified (${lat.toFixed(2)}, ${lng.toFixed(2)}). Confirm city & country below.`);
        } finally {
          setDetectingGps(false);
        }
      },
      () => {
        setDetectingGps(false);
        setGpsHint('Location permission denied. You can choose your country and settlement manually.');
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  };

  const handleContinueStepTwo = () => {
    const cleanHandle = username.trim().toLowerCase();
    if (!VALIDATION_LIMITS.USERNAME_REGEX.test(cleanHandle)) {
      setErrorMsg('Username must be 3–24 characters using lowercase letters, numbers, or underscores.');
      return;
    }
    if (handleStatus === 'taken') {
      setErrorMsg(`@${cleanHandle} is already claimed. Please pick another handle.`);
      return;
    }
    if (!displayName.trim()) {
      setErrorMsg('Please enter your display name.');
      return;
    }
    setErrorMsg(null);
    setStep(2);
  };

  const handleRegisterUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    if (!firebaseUser.emailVerified) {
      setErrorMsg(
        'Your Google account email is not verified yet. Please sign in with a verified Google account to register.'
      );
      return;
    }

    const cleanHandle = username.trim().toLowerCase();
    const cleanDisplayName = (displayName.trim() || firebaseUser.displayName || cleanHandle).slice(0, 64);
    const cleanCity = cityOrVillage.trim().slice(0, 80);
    const cleanCountry = (country.trim() || 'United States').slice(0, 64);
    const fallbackPhoto =
      firebaseUser.photoURL && firebaseUser.photoURL.length <= 65536 ? firebaseUser.photoURL : '';
    const cleanAvatar = avatarUrl || fallbackPhoto;
    const cleanEmail = (firebaseUser.email || 'unknown@sharekaroo.app').slice(0, 160);

    if (!VALIDATION_LIMITS.USERNAME_REGEX.test(cleanHandle)) {
      setErrorMsg('Username must be 3–24 characters using lowercase letters, numbers, or underscores.');
      setStep(1);
      return;
    }
    if (!cleanDisplayName) {
      setErrorMsg('Please enter your display name.');
      setStep(1);
      return;
    }
    if (!cleanCity) {
      setErrorMsg('Please enter your city, island, or village.');
      return;
    }
    if (cleanAvatar.length > 65536) {
      setErrorMsg('Profile photo exceeds size limit. Choose the preset or a smaller image.');
      setStep(1);
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    const usernameRef = doc(db, 'usernames', cleanHandle);
    try {
      const existingHandle = await getDoc(usernameRef);
      const ownedBySelf = existingHandle.exists() && existingHandle.data()?.uid === firebaseUser.uid;
      if (existingHandle.exists() && !ownedBySelf) {
        setErrorMsg(`@${cleanHandle} is already taken. Choose another handle.`);
        setHandleStatus('taken');
        setStep(1);
        setSubmitting(false);
        return;
      }

      const keyPair = await generateIdentityKeyPair();
      localStorage.setItem(`sharekaroo_e2ee_priv_${firebaseUser.uid}`, keyPair.privateKeyJwk);

      const batch = writeBatch(db);
      if (!ownedBySelf) {
        batch.set(usernameRef, {
          uid: firebaseUser.uid,
          username: cleanHandle,
          createdAt: serverTimestamp(),
        });
      }

      batch.set(doc(db, 'publicProfiles', firebaseUser.uid), {
        uid: firebaseUser.uid,
        username: cleanHandle,
        displayName: cleanDisplayName,
        bio: bio.trim().slice(0, VALIDATION_LIMITS.BIO_MAX),
        avatarUrl: cleanAvatar,
        country: cleanCountry,
        cityOrVillage: cleanCity,
        settlementType,
        language: selectedLang,
        preferredCurrency: selectedCurrency,
        autoTranslate,
        verifiedIdentity: false,
        publicKeyJwk: keyPair.publicKeyJwk,
        privacyLevel,
        activeProfileType: 'personal',
        activeProfileLabel: 'Personal Profile',
        backgroundMode: 'preset',
        backgroundPreset: 'ocean_horizon',
        backgroundTint: 'teal',
        followersCount: 0,
        followingCount: 0,
        subscribersCount: 0,
        friendsCount: 0,
        giftsReceivedCount: 0,
        postsCount: 0,
        showOnlineStatus,
        lastSeenAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'userPrivate', firebaseUser.uid), {
        uid: firebaseUser.uid,
        email: cleanEmail,
        mfaEnabled: false,
        totpSecret: '',
        recoveryCodeHashes: [],
        locationSharing: 'city',
        analyticsOptIn: true,
        backupEnabled: true,
        notificationPrefs: DEFAULT_NOTIFICATION_PREFS,
        lastCloudBackupAt: new Date().toISOString(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await batch.commit();

      onChangeLanguage(selectedLang);
      onChangeCurrency(selectedCurrency);
      onCompleteOnboarding();
    } catch (error) {
      const code = (error as { code?: string })?.code || '';
      const msg = error instanceof Error ? error.message : String(error);
      const isPermissionError =
        code === 'permission-denied' || msg.toLowerCase().includes('insufficient permissions');

      if (isPermissionError) {
        const recheck = await getDoc(usernameRef).catch(() => null);
        if (recheck?.exists() && recheck.data()?.uid !== firebaseUser.uid) {
          setErrorMsg(`@${cleanHandle} was just claimed by another explorer. Choose another handle.`);
          setHandleStatus('taken');
          setStep(1);
          return;
        }
        setErrorMsg('Permission check failed while saving your profile.');
        handleFirestoreError(error, OperationType.WRITE, `publicProfiles/${firebaseUser.uid}`);
      } else {
        setErrorMsg('Unable to save your profile right now. Please check your connection and try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyMfaChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userPrivate || !firebaseUser) return;
    setErrorMsg(null);
    setVerifyingMfa(true);

    try {
      const trimmed = mfaCode.trim();
      if (mfaMethod === 'totp' && userPrivate.totpSecret && (await verifyTotpCode(userPrivate.totpSecret, trimmed))) {
        onMfaSuccess();
        return;
      }

      const hashed = await hashRecoveryCode(trimmed.toUpperCase());
      const hashes = userPrivate.recoveryCodeHashes || [];
      if (hashes.includes(hashed)) {
        const remaining = hashes.filter((h) => h !== hashed);
        await updateDoc(doc(db, 'userPrivate', firebaseUser.uid), {
          recoveryCodeHashes: remaining,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
        onMfaSuccess();
        return;
      }

      setErrorMsg(
        mfaMethod === 'totp'
          ? 'That 6-digit authenticator code did not match. Try the current code or switch to a recovery code.'
          : 'Invalid or already used recovery code. Format is XXXX-XXXX.'
      );
    } finally {
      setVerifyingMfa(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-md p-3 sm:p-6 overflow-y-auto">
      <div className="w-full max-w-4xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden grid grid-cols-1 md:grid-cols-12 my-auto">
        {/* Left Calm Editorial Welcome Panel */}
        <div className="md:col-span-5 relative bg-slate-950 text-white p-6 sm:p-7 flex flex-col justify-between gap-6 overflow-hidden">
          <img
            src={HERO_ASSET_PATHS.heroBanner}
            alt="Global cities, islands, and villages connected peacefully on ShareKaroo"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-35"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-slate-950/75 via-slate-950/70 to-slate-950/95" />

          <div className="relative z-10 flex items-center justify-between gap-2">
            <span className="text-lg font-extrabold tracking-tight text-white">ShareKaroo</span>
            <div className="flex items-center gap-1.5">
              <select
                aria-label="Choose welcome language"
                value={language}
                onChange={(e) => onChangeLanguage(e.target.value)}
                className="rounded-lg border border-white/20 bg-slate-900/80 px-2 py-1.5 text-[11px] text-white min-h-[34px]"
              >
                {SUPPORTED_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code} className="bg-slate-900 text-white">
                    {l.nativeName}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={onToggleDarkMode}
                aria-label="Toggle theme"
                className="p-2 rounded-lg border border-white/20 bg-slate-900/80 text-white hover:bg-slate-800"
              >
                {darkMode ? <Sun className="w-3.5 h-3.5 text-amber-300" /> : <Moon className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          <div className="relative z-10 space-y-4">
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-teal-300">
                Peaceful Global Commons
              </p>
              <h2 className="text-xl sm:text-2xl font-bold leading-snug text-white [text-wrap:balance]">
                Connect comfortably across cities, islands, and villages.
              </h2>
              <p className="text-xs text-slate-300 leading-relaxed">
                A calm, international social space built for authentic stories, encrypted conversations, verified identity, and global peer-to-peer exchange.
              </p>
            </div>

            {communityStats && (communityStats.members > 0 || communityStats.stories > 0) && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums text-teal-200 border-t border-white/15 pt-3">
                <span>{communityStats.members} explorers</span>
                <span aria-hidden="true">·</span>
                <span>{communityStats.activeNow} active now</span>
                <span aria-hidden="true">·</span>
                <span>{communityStats.stories} stories</span>
              </div>
            )}
          </div>

          <div className="relative z-10 space-y-2.5 text-xs text-slate-200">
            <div className="flex items-start gap-2.5">
              <Lock className="w-4 h-4 text-teal-300 shrink-0 mt-0.5" />
              <span>AES-GCM-256 encrypted direct messages &amp; optional 2FA recovery codes</span>
            </div>
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-teal-300 shrink-0 mt-0.5" />
              <span>AI biometric &amp; document verification for trusted global badges</span>
            </div>
            <div className="flex items-start gap-2.5">
              <Globe2 className="w-4 h-4 text-teal-300 shrink-0 mt-0.5" />
              <span>196 countries, 50 languages, 22 currencies &amp; offline reading vault</span>
            </div>
          </div>
        </div>

        {/* Right Interactive Auth / Registration / MFA Area */}
        <div className="md:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  {mode === 'signin'
                    ? 'Sign in or create account'
                    : mode === 'username'
                    ? step === 1
                      ? 'Create your ShareKaroo identity'
                      : 'Set your home, language & comfort'
                    : 'Two-Factor Security Check'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {mode === 'signin'
                    ? 'One peaceful click with Google signs you in or starts your new @username profile.'
                    : mode === 'username'
                    ? `Signed in as ${firebaseUser?.email || 'your Google account'}`
                    : 'Your account is protected with two-factor authentication.'}
                </p>
              </div>
              {mode === 'signin' && (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close modal"
                  className="p-2 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* SIGN IN / WELCOME ENTRY */}
            {mode === 'signin' && (
              <div className="space-y-5">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Interface Language
                      </label>
                      <select
                        value={language}
                        onChange={(e) => onChangeLanguage(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                      >
                        {SUPPORTED_LANGUAGES.map((l) => (
                          <option key={l.code} value={l.code}>
                            {l.nativeName} ({l.label})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Display Currency
                      </label>
                      <CurrencySelector
                        value={preferredCurrency}
                        onChange={onChangeCurrency}
                        ariaLabel="Display Currency"
                        showFullName
                        showQuickDefaults
                        className="bg-white dark:bg-slate-900"
                        title="Select Default Currency"
                      />
                    </div>
                  </div>
                </div>

                {authError && (
                  <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 p-3.5 flex items-start gap-2.5 text-xs text-rose-800 dark:text-rose-200">
                    <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="font-semibold">Sign-in could not complete</p>
                      <p className="leading-relaxed">{authError}</p>
                    </div>
                  </div>
                )}

                <div className="space-y-3">
                  <button
                    type="button"
                    disabled={signingIn}
                    onClick={onGoogleSignIn}
                    className="w-full py-3 px-4 rounded-xl bg-slate-900 dark:bg-teal-600 text-white text-sm font-semibold hover:opacity-95 disabled:opacity-60 transition-opacity flex items-center justify-center gap-3 min-h-[48px] shadow-sm"
                  >
                    {signingIn ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Connecting with Google...</span>
                      </>
                    ) : (
                      <>
                        <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                          <path
                            fill="#EA4335"
                            d="M12 10.2v3.9h5.4c-.2 1.2-1.5 3.6-5.4 3.6-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.2 14.6 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12z"
                          />
                          <path
                            fill="#4285F4"
                            d="M21.4 12.2c0-.6-.1-1.1-.2-1.6H12v3.9h5.4c-.3 1.3-1.1 2.4-2.3 3.1l3.6 2.8c2.1-1.9 2.7-4.8 2.7-8.2z"
                          />
                          <path
                            fill="#FBBC05"
                            d="M6 14.3c-.2-.7-.4-1.5-.4-2.3s.1-1.6.4-2.3L2.3 6.8C1.5 8.4 1.1 10.1 1.1 12s.4 3.6 1.2 5.2l3.7-2.9z"
                          />
                          <path
                            fill="#34A853"
                            d="M12 21.8c2.7 0 5-.9 6.7-2.4l-3.6-2.8c-.9.6-2.1 1-3.1 1-2.4 0-4.4-1.6-5.1-3.8l-3.7 2.9c1.7 3.4 5.1 5.1 8.8 5.1z"
                          />
                        </svg>
                        <span>Continue with Google</span>
                      </>
                    )}
                  </button>

                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                    <span>Zero passwords to forget · Encrypted keypair on device</span>
                    <button
                      type="button"
                      onClick={onClose}
                      className="font-semibold text-teal-600 dark:text-teal-400 hover:underline whitespace-nowrap shrink-0"
                    >
                      Browse public feed →
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* MULTI-STEP REGISTRATION */}
            {mode === 'username' && (
              <form onSubmit={handleRegisterUsername} className="space-y-4">
                {/* Step Indicator */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold text-left border transition-colors ${
                      step === 1
                        ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300'
                        : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    1. Identity &amp; @handle
                  </button>
                  <button
                    type="button"
                    onClick={handleContinueStepTwo}
                    className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold text-left border transition-colors ${
                      step === 2
                        ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300'
                        : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    2. Home &amp; Comfort
                  </button>
                </div>

                {step === 1 && (
                  <div className="space-y-3.5">
                    {/* Avatar Picker */}
                    <div className="flex items-center gap-3.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                      <img
                        src={avatarUrl || HERO_ASSET_PATHS.explorerAvatar}
                        alt="Profile avatar preview"
                        referrerPolicy="no-referrer"
                        onError={() => setAvatarUrl(HERO_ASSET_PATHS.explorerAvatar)}
                        className="w-14 h-14 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                      />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          Profile Photo
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800">
                            <Upload className="w-3 h-3" />
                            <span>{uploadingAvatar ? 'Compressing...' : 'Upload Photo'}</span>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={handleAvatarUpload}
                              className="hidden"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => setAvatarUrl(HERO_ASSET_PATHS.explorerAvatar)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            Explorer Preset
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Username with Live Availability */}
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Choose Unique @username
                        </label>
                        <span className="text-[11px] font-medium">
                          {handleStatus === 'checking' && (
                            <span className="text-slate-400">Checking availability...</span>
                          )}
                          {handleStatus === 'available' && (
                            <span className="text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" /> Available
                            </span>
                          )}
                          {handleStatus === 'taken' && (
                            <span className="text-rose-600 dark:text-rose-400">Already taken</span>
                          )}
                          {handleStatus === 'invalid' && (
                            <span className="text-amber-600 dark:text-amber-400">3–24 chars: a–z, 0–9, _</span>
                          )}
                        </span>
                      </div>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400">
                          @
                        </span>
                        <input
                          type="text"
                          required
                          value={username}
                          onChange={(e) =>
                            setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))
                          }
                          placeholder="maya_island"
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 pl-7 pr-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 min-h-[42px]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Display Name
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={VALIDATION_LIMITS.DISPLAY_NAME_MAX}
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Your full or creator name"
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[42px]"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Short Bio (Optional)
                        </label>
                        <span className="text-[11px] font-mono tabular-nums text-slate-400">
                          {bio.length}/{VALIDATION_LIMITS.BIO_MAX}
                        </span>
                      </div>
                      <textarea
                        rows={2}
                        maxLength={VALIDATION_LIMITS.BIO_MAX}
                        value={bio}
                        onChange={(e) => setBio(e.target.value)}
                        placeholder="Share what brings you here—local life, travel, art, community..."
                        className="w-full resize-none rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                      />
                    </div>

                    {errorMsg && (
                      <p className="text-xs text-rose-600 dark:text-rose-400">{errorMsg}</p>
                    )}

                    <button
                      type="button"
                      onClick={handleContinueStepTwo}
                      className="w-full py-2.5 px-4 rounded-xl bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold hover:opacity-95 min-h-[44px] inline-flex items-center justify-center gap-2"
                    >
                      <span>Continue to Home &amp; Comfort</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {step === 2 && (
                  <div className="space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Your Home Settlement
                      </p>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            const detected = detectUserCountryAndCurrency();
                            setCountry(detected.country);
                            setSelectedCurrency(detected.currencyCode);
                            onChangeCurrency(detected.currencyCode);
                            setGpsHint(`Auto-detected ${detected.country} (${detected.currencyCode})`);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <Globe2 className="w-3 h-3 text-teal-600" />
                          <span>My Country</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleDetectHomeGps}
                          disabled={detectingGps}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-teal-700 dark:text-teal-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          {detectingGps ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <MapPin className="w-3 h-3" />
                          )}
                          <span>{detectingGps ? 'Locating...' : 'Auto-Detect GPS'}</span>
                        </button>
                      </div>
                    </div>

                    {gpsHint && (
                      <p className="text-[11px] text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-900 rounded-lg px-3 py-2">
                        {gpsHint}
                      </p>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <select
                        aria-label="Country"
                        value={country}
                        onChange={(e) => {
                          const nextCountry = e.target.value;
                          setCountry(nextCountry);
                          const localCur = getCurrencyForCountry(nextCountry);
                          setSelectedCurrency(localCur);
                          onChangeCurrency(localCur);
                        }}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                      >
                        {ALL_COUNTRIES_LIST.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                      <input
                        type="text"
                        required
                        value={cityOrVillage}
                        onChange={(e) => setCityOrVillage(e.target.value)}
                        placeholder="City, island, or village name"
                        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                      />
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      {(['city', 'island', 'village'] as const).map((type) => (
                        <button
                          key={type}
                          type="button"
                          onClick={() => setSettlementType(type)}
                          className={`py-2 rounded-lg border text-xs font-semibold capitalize transition-colors min-h-[38px] ${
                            settlementType === type
                              ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300'
                              : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {type}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                          Language
                        </label>
                        <select
                          value={selectedLang}
                          onChange={(e) => {
                            setSelectedLang(e.target.value);
                            onChangeLanguage(e.target.value);
                          }}
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                        >
                          {SUPPORTED_LANGUAGES.map((l) => (
                            <option key={l.code} value={l.code}>
                              {l.nativeName}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                          Currency
                        </label>
                        <CurrencySelector
                          value={selectedCurrency}
                          onChange={(code) => {
                            setSelectedCurrency(code);
                            onChangeCurrency(code);
                          }}
                          ariaLabel="Registration currency"
                          showQuickDefaults
                          title="Select Default Account Currency"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                          Profile Privacy
                        </label>
                        <select
                          value={privacyLevel}
                          onChange={(e) => setPrivacyLevel(e.target.value as PrivacyLevel)}
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                        >
                          <option value="public">Public Global</option>
                          <option value="followers">Followers Only</option>
                          <option value="private">Private</option>
                        </select>
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 space-y-2">
                      <label className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                        <span>Show when I am Active Now</span>
                        <input
                          type="checkbox"
                          checked={showOnlineStatus}
                          onChange={(e) => setShowOnlineStatus(e.target.checked)}
                          className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                        />
                      </label>
                      <label className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                        <span>Auto-translate global posts &amp; DMs to my language</span>
                        <input
                          type="checkbox"
                          checked={autoTranslate}
                          onChange={(e) => setAutoTranslate(e.target.checked)}
                          className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                        />
                      </label>
                    </div>

                    {errorMsg && (
                      <p className="text-xs text-rose-600 dark:text-rose-400">{errorMsg}</p>
                    )}

                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => setStep(1)}
                        className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[44px] inline-flex items-center gap-1.5"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Back</span>
                      </button>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="flex-1 py-2.5 px-4 rounded-xl bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-50 min-h-[44px] inline-flex items-center justify-center gap-2"
                      >
                        {submitting ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Creating Account...</span>
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-4 h-4" />
                            <span>Complete Registration</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </form>
            )}

            {/* TWO-FACTOR AUTHENTICATION & RECOVERY */}
            {mode === 'mfa' && (
              <form onSubmit={handleVerifyMfaChallenge} className="space-y-4">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMfaMethod('totp');
                      setMfaCode('');
                      setErrorMsg(null);
                    }}
                    className={`py-2 px-3 rounded-lg border text-xs font-semibold transition-colors ${
                      mfaMethod === 'totp'
                        ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300'
                        : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Authenticator App
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMfaMethod('recovery');
                      setMfaCode('');
                      setErrorMsg(null);
                    }}
                    className={`py-2 px-3 rounded-lg border text-xs font-semibold transition-colors ${
                      mfaMethod === 'recovery'
                        ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300'
                        : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Recovery Code
                  </button>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {mfaMethod === 'totp'
                      ? 'Enter 6-digit TOTP authenticator code'
                      : 'Enter a single-use recovery code (XXXX-XXXX)'}
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={mfaCode}
                      onChange={(e) => setMfaCode(e.target.value)}
                      placeholder={mfaMethod === 'totp' ? '123456' : 'ABCD-1234'}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2.5 text-sm font-mono tracking-wider text-slate-900 dark:text-slate-100 min-h-[44px]"
                    />
                  </div>
                </div>

                {errorMsg && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">{errorMsg}</p>
                )}

                <button
                  type="submit"
                  disabled={verifyingMfa}
                  className="w-full py-2.5 px-4 rounded-xl bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-50 min-h-[44px]"
                >
                  {verifyingMfa ? 'Verifying...' : 'Verify & Unlock Session'}
                </button>
              </form>
            )}
          </div>

          {/* Peaceful Footer Escape / Switch Account */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
              <span>Cloud-synced &amp; offline ready</span>
            </span>
            {firebaseUser && (
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 font-semibold text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out / Switch account</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
