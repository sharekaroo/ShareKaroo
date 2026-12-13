import { useCallback, useEffect, useState } from 'react';

export interface WalletPrivacyPrefs {
  hideCurrentWallet: boolean;
  hideSaveWallet: boolean;
  maskCounterparties: boolean;
  autoBlurOnTabSwitch: boolean;
  incognitoVaultMemos: boolean;
  confirmBeforeSend: boolean;
  hideReceiveName: boolean;
  autoLockSeconds: number; // 0 = off, 30, 60, 180, 300
  pinHash: string;
}

export const DEFAULT_WALLET_PRIVACY_PREFS: WalletPrivacyPrefs = {
  hideCurrentWallet: false,
  hideSaveWallet: false,
  maskCounterparties: false,
  autoBlurOnTabSwitch: true,
  incognitoVaultMemos: false,
  confirmBeforeSend: true,
  hideReceiveName: false,
  autoLockSeconds: 0,
  pinHash: '',
};

const STORAGE_PREFIX = 'sharekaroo_wallet_privacy_v1_';
const WALLET_PRIVACY_EVENT = 'sharekaroo:wallet-privacy-changed';

export function loadWalletPrivacyPrefs(uid: string | undefined): WalletPrivacyPrefs {
  if (!uid) return { ...DEFAULT_WALLET_PRIVACY_PREFS };
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${uid}`);
    if (!raw) return { ...DEFAULT_WALLET_PRIVACY_PREFS };
    const parsed = JSON.parse(raw) as Partial<WalletPrivacyPrefs>;
    return {
      ...DEFAULT_WALLET_PRIVACY_PREFS,
      ...parsed,
      autoLockSeconds: Number(parsed.autoLockSeconds) || 0,
      pinHash: typeof parsed.pinHash === 'string' ? parsed.pinHash : '',
    };
  } catch {
    return { ...DEFAULT_WALLET_PRIVACY_PREFS };
  }
}

export function saveWalletPrivacyPrefs(uid: string | undefined, prefs: WalletPrivacyPrefs): void {
  if (!uid) return;
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${uid}`, JSON.stringify(prefs));
    window.dispatchEvent(
      new CustomEvent(WALLET_PRIVACY_EVENT, { detail: { uid, prefs } })
    );
  } catch {
    // Ignore quota errors
  }
}

export function useWalletPrivacyPrefs(uid: string | undefined) {
  const [prefs, setPrefs] = useState<WalletPrivacyPrefs>(() => loadWalletPrivacyPrefs(uid));

  useEffect(() => {
    setPrefs(loadWalletPrivacyPrefs(uid));
  }, [uid]);

  useEffect(() => {
    if (!uid) return;
    const onCustom = (e: Event) => {
      const detail = (e as CustomEvent<{ uid: string; prefs: WalletPrivacyPrefs }>).detail;
      if (detail?.uid === uid && detail.prefs) {
        setPrefs(detail.prefs);
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === `${STORAGE_PREFIX}${uid}`) {
        setPrefs(loadWalletPrivacyPrefs(uid));
      }
    };
    window.addEventListener(WALLET_PRIVACY_EVENT, onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(WALLET_PRIVACY_EVENT, onCustom);
      window.removeEventListener('storage', onStorage);
    };
  }, [uid]);

  const setAndSavePrefs = useCallback(
    (updater: WalletPrivacyPrefs | ((prev: WalletPrivacyPrefs) => WalletPrivacyPrefs)) => {
      setPrefs((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        if (uid) saveWalletPrivacyPrefs(uid, next);
        return next;
      });
    },
    [uid]
  );

  return [prefs, setAndSavePrefs] as const;
}

export async function hashWalletPin(pin: string, uid: string): Promise<string> {
  const clean = pin.trim();
  const data = new TextEncoder().encode(`sharekaroo::wallet-pin::${uid}::${clean}`);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic hash when subtle crypto is unavailable
  let h = 2166136261;
  for (let i = 0; i < data.length; i += 1) {
    h ^= data[i];
    h = Math.imul(h, 16777619);
  }
  return `fnv_${(h >>> 0).toString(16)}`;
}

export async function verifyWalletPin(pin: string, uid: string, expectedHash: string): Promise<boolean> {
  if (!expectedHash) return true;
  const candidate = await hashWalletPin(pin, uid);
  return candidate === expectedHash;
}

export function maskCounterpartyText(label: string, enabled: boolean): string {
  if (!enabled) return label;
  const trimmed = (label || '').trim();
  if (!trimmed) return '••••••';
  if (trimmed.startsWith('@')) {
    const core = trimmed.slice(1);
    return `@${core.slice(0, 1)}${'•'.repeat(Math.min(6, Math.max(3, core.length - 1)))}`;
  }
  return `${trimmed.slice(0, 1)}${'•'.repeat(Math.min(6, Math.max(3, trimmed.length - 1)))}`;
}
