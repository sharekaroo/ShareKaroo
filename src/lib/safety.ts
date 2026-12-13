import { useCallback, useEffect, useState } from 'react';
import { PublicProfile, UserPrivate } from '../types/sharekaroo';

const BLOCK_STORAGE_PREFIX = 'sharekaroo_blocked_users_v1_';
const BLOCK_CHANGE_EVENT = 'sharekaroo:blocked-users-changed';

export interface BlockedUserEntry {
  uid: string;
  username: string;
  displayName: string;
  blockedAt: number;
}

export function sanitizeExternalUrl(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    if (!/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed) && trimmed.includes('.')) {
      try {
        const withHttps = new URL(`https://${trimmed}`);
        return withHttps.toString();
      } catch {
        return '';
      }
    }
  }
  return '';
}

function getBlockStorageKey(uid?: string | null): string {
  return `${BLOCK_STORAGE_PREFIX}${uid || 'guest'}`;
}

export function readBlockedUsers(uid?: string | null): BlockedUserEntry[] {
  try {
    const raw = localStorage.getItem(getBlockStorageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is BlockedUserEntry =>
        Boolean(entry && typeof entry.uid === 'string' && typeof entry.username === 'string')
    );
  } catch {
    return [];
  }
}

export function writeBlockedUsers(uid: string | null | undefined, entries: BlockedUserEntry[]): void {
  try {
    localStorage.setItem(getBlockStorageKey(uid), JSON.stringify(entries));
    window.dispatchEvent(
      new CustomEvent(BLOCK_CHANGE_EVENT, { detail: { uid: uid || 'guest', entries } })
    );
  } catch {
    // ignore storage quota errors
  }
}

export function useBlockedUsers(uid?: string | null) {
  const [blockedUsers, setBlockedUsers] = useState<BlockedUserEntry[]>(() => readBlockedUsers(uid));

  useEffect(() => {
    setBlockedUsers(readBlockedUsers(uid));
  }, [uid]);

  useEffect(() => {
    const handleEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ uid: string; entries: BlockedUserEntry[] }>).detail;
      if (!detail || detail.uid === (uid || 'guest')) {
        setBlockedUsers(detail?.entries || readBlockedUsers(uid));
      }
    };
    const handleStorage = (e: StorageEvent) => {
      if (e.key === getBlockStorageKey(uid)) {
        setBlockedUsers(readBlockedUsers(uid));
      }
    };
    window.addEventListener(BLOCK_CHANGE_EVENT, handleEvent);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(BLOCK_CHANGE_EVENT, handleEvent);
      window.removeEventListener('storage', handleStorage);
    };
  }, [uid]);

  const blockUser = useCallback(
    (target: Pick<PublicProfile, 'uid' | 'username' | 'displayName'>) => {
      if (!target.uid || target.uid === uid) return;
      setBlockedUsers((prev) => {
        if (prev.some((b) => b.uid === target.uid)) return prev;
        const next: BlockedUserEntry[] = [
          {
            uid: target.uid,
            username: target.username,
            displayName: target.displayName,
            blockedAt: Date.now(),
          },
          ...prev,
        ];
        writeBlockedUsers(uid, next);
        return next;
      });
    },
    [uid]
  );

  const unblockUser = useCallback(
    (targetUid: string) => {
      setBlockedUsers((prev) => {
        const next = prev.filter((b) => b.uid !== targetUid);
        writeBlockedUsers(uid, next);
        return next;
      });
    },
    [uid]
  );

  const isBlocked = useCallback(
    (targetUid?: string | null) => {
      if (!targetUid) return false;
      return blockedUsers.some((b) => b.uid === targetUid);
    },
    [blockedUsers]
  );

  return {
    blockedUsers,
    blockedUidSet: new Set(blockedUsers.map((b) => b.uid)),
    blockUser,
    unblockUser,
    isBlocked,
  };
}

export interface SafetyChecklistItem {
  id: string;
  label: string;
  passed: boolean;
  hint: string;
}

export function computeAccountSafetyChecklist(
  profile: PublicProfile | null,
  userPrivate: UserPrivate | null,
  hasWalletPin: boolean
): { score: number; items: SafetyChecklistItem[] } {
  if (!profile) {
    return { score: 0, items: [] };
  }
  const items: SafetyChecklistItem[] = [
    {
      id: 'k_kyc',
      label: 'Identity Verification (KYC)',
      passed: Boolean(profile.verifiedIdentity),
      hint: profile.verifiedIdentity ? 'Verified member badge active' : 'Verify ID below for trust badge',
    },
    {
      id: 'k_mfa',
      label: '2FA Authenticator Shield',
      passed: Boolean(userPrivate?.mfaEnabled),
      hint: userPrivate?.mfaEnabled ? 'TOTP + recovery codes enabled' : 'Turn on 2FA to protect logins',
    },
    {
      id: 'k_pin',
      label: 'Wallet Privacy PIN',
      passed: hasWalletPin,
      hint: hasWalletPin ? '4–6 digit PIN locks wallet balances' : 'Set a Wallet PIN in Wallet Privacy',
    },
    {
      id: 'k_loc',
      label: 'Location Coordinate Guard',
      passed: userPrivate?.locationSharing !== 'exact',
      hint:
        userPrivate?.locationSharing === 'hidden'
          ? 'Coordinates hidden from posts'
          : userPrivate?.locationSharing === 'city'
          ? 'City/Village level only'
          : 'Exact GPS is shared on posts',
    },
    {
      id: 'k_presence',
      label: 'Encrypted DMs Ready',
      passed: Boolean(profile.publicKeyJwk),
      hint: profile.publicKeyJwk ? 'ECDH P-256 key active' : 'Generated automatically on device',
    },
  ];
  const passedCount = items.filter((i) => i.passed).length;
  const score = Math.round((passedCount / items.length) * 100);
  return { score, items };
}

export type AppSafetyPreset = 'open' | 'balanced' | 'maximum';

export interface AppSafetySettings {
  preset: AppSafetyPreset;
  safeLinkGuard: boolean;
  mutedKeywords: string[];
  verifiedSellersOnly: boolean;
  maskOrderShippingPii: boolean;
  dmStrangerShield: boolean;
  panicScreenBlur: boolean;
}

export const DEFAULT_APP_SAFETY_SETTINGS: AppSafetySettings = {
  preset: 'balanced',
  safeLinkGuard: true,
  mutedKeywords: [],
  verifiedSellersOnly: false,
  maskOrderShippingPii: true,
  dmStrangerShield: false,
  panicScreenBlur: false,
};

const APP_SAFETY_PREFIX = 'sharekaroo_app_safety_v1_';
const APP_SAFETY_EVENT = 'sharekaroo:app-safety-changed';
const REPORTS_PREFIX = 'sharekaroo_safety_reports_v1_';
const REPORTS_EVENT = 'sharekaroo:safety-reports-changed';

function getAppSafetyKey(uid?: string | null): string {
  return `${APP_SAFETY_PREFIX}${uid || 'guest'}`;
}

export function readAppSafetySettings(uid?: string | null): AppSafetySettings {
  try {
    const raw = localStorage.getItem(getAppSafetyKey(uid));
    if (!raw) return { ...DEFAULT_APP_SAFETY_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AppSafetySettings>;
    return {
      ...DEFAULT_APP_SAFETY_SETTINGS,
      ...parsed,
      preset:
        parsed.preset === 'open' || parsed.preset === 'maximum' || parsed.preset === 'balanced'
          ? parsed.preset
          : 'balanced',
      mutedKeywords: Array.isArray(parsed.mutedKeywords)
        ? parsed.mutedKeywords
            .filter((k): k is string => typeof k === 'string')
            .map((k) => k.trim().toLowerCase())
            .filter(Boolean)
            .slice(0, 40)
        : [],
    };
  } catch {
    return { ...DEFAULT_APP_SAFETY_SETTINGS };
  }
}

export function writeAppSafetySettings(uid: string | null | undefined, next: AppSafetySettings): void {
  try {
    localStorage.setItem(getAppSafetyKey(uid), JSON.stringify(next));
    window.dispatchEvent(
      new CustomEvent(APP_SAFETY_EVENT, { detail: { uid: uid || 'guest', settings: next } })
    );
  } catch {
    // ignore storage errors
  }
}

export function useAppSafetySettings(uid?: string | null) {
  const [settings, setSettings] = useState<AppSafetySettings>(() => readAppSafetySettings(uid));

  useEffect(() => {
    setSettings(readAppSafetySettings(uid));
  }, [uid]);

  useEffect(() => {
    const onEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ uid: string; settings: AppSafetySettings }>).detail;
      if (!detail || detail.uid === (uid || 'guest')) {
        setSettings(detail?.settings || readAppSafetySettings(uid));
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === getAppSafetyKey(uid)) {
        setSettings(readAppSafetySettings(uid));
      }
    };
    window.addEventListener(APP_SAFETY_EVENT, onEvent);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(APP_SAFETY_EVENT, onEvent);
      window.removeEventListener('storage', onStorage);
    };
  }, [uid]);

  const updateSafetySettings = useCallback(
    (patch: Partial<AppSafetySettings>) => {
      setSettings((prev) => {
        const next: AppSafetySettings = {
          ...prev,
          ...patch,
          mutedKeywords: patch.mutedKeywords
            ? Array.from(
                new Set(
                  patch.mutedKeywords
                    .map((k) => k.trim().toLowerCase())
                    .filter((k) => k.length >= 2 && k.length <= 40)
                )
              ).slice(0, 40)
            : prev.mutedKeywords,
        };
        writeAppSafetySettings(uid, next);
        return next;
      });
    },
    [uid]
  );

  const addMutedKeyword = useCallback(
    (keyword: string) => {
      const clean = keyword.trim().toLowerCase();
      if (clean.length < 2 || clean.length > 40) return;
      setSettings((prev) => {
        if (prev.mutedKeywords.includes(clean)) return prev;
        const next: AppSafetySettings = {
          ...prev,
          mutedKeywords: [clean, ...prev.mutedKeywords].slice(0, 40),
        };
        writeAppSafetySettings(uid, next);
        return next;
      });
    },
    [uid]
  );

  const removeMutedKeyword = useCallback(
    (keyword: string) => {
      setSettings((prev) => {
        const next: AppSafetySettings = {
          ...prev,
          mutedKeywords: prev.mutedKeywords.filter((k) => k !== keyword),
        };
        writeAppSafetySettings(uid, next);
        return next;
      });
    },
    [uid]
  );

  return {
    safetySettings: settings,
    updateSafetySettings,
    addMutedKeyword,
    removeMutedKeyword,
  };
}

export type ReportTargetType = 'user' | 'post' | 'group' | 'page' | 'listing' | 'shop' | 'chat';

export interface SafetyReportEntry {
  id: string;
  targetType: ReportTargetType;
  targetId: string;
  targetLabel: string;
  reason: string;
  createdAt: number;
}

function getReportsKey(uid?: string | null): string {
  return `${REPORTS_PREFIX}${uid || 'guest'}`;
}

export function readSafetyReports(uid?: string | null): SafetyReportEntry[] {
  try {
    const raw = localStorage.getItem(getReportsKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (r): r is SafetyReportEntry =>
        Boolean(r && typeof r.id === 'string' && typeof r.targetId === 'string')
    );
  } catch {
    return [];
  }
}

export function writeSafetyReports(uid: string | null | undefined, entries: SafetyReportEntry[]): void {
  try {
    localStorage.setItem(getReportsKey(uid), JSON.stringify(entries.slice(0, 50)));
    window.dispatchEvent(
      new CustomEvent(REPORTS_EVENT, { detail: { uid: uid || 'guest', entries } })
    );
  } catch {
    // ignore storage quota errors
  }
}

export function useSafetyReports(uid?: string | null) {
  const [reports, setReports] = useState<SafetyReportEntry[]>(() => readSafetyReports(uid));

  useEffect(() => {
    setReports(readSafetyReports(uid));
  }, [uid]);

  useEffect(() => {
    const onEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ uid: string; entries: SafetyReportEntry[] }>).detail;
      if (!detail || detail.uid === (uid || 'guest')) {
        setReports(detail?.entries || readSafetyReports(uid));
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === getReportsKey(uid)) {
        setReports(readSafetyReports(uid));
      }
    };
    window.addEventListener(REPORTS_EVENT, onEvent);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(REPORTS_EVENT, onEvent);
      window.removeEventListener('storage', onStorage);
    };
  }, [uid]);

  const submitReport = useCallback(
    (entry: Omit<SafetyReportEntry, 'id' | 'createdAt'>) => {
      setReports((prev) => {
        const filtered = prev.filter(
          (r) => !(r.targetType === entry.targetType && r.targetId === entry.targetId)
        );
        const next: SafetyReportEntry[] = [
          {
            ...entry,
            id: `rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            createdAt: Date.now(),
          },
          ...filtered,
        ].slice(0, 50);
        writeSafetyReports(uid, next);
        return next;
      });
    },
    [uid]
  );

  const removeReport = useCallback(
    (reportId: string) => {
      setReports((prev) => {
        const next = prev.filter((r) => r.id !== reportId);
        writeSafetyReports(uid, next);
        return next;
      });
    },
    [uid]
  );

  const hasReported = useCallback(
    (targetType: ReportTargetType, targetId: string) =>
      reports.some((r) => r.targetType === targetType && r.targetId === targetId),
    [reports]
  );

  return {
    reports,
    submitReport,
    removeReport,
    hasReported,
  };
}

export function textMatchesMutedKeywords(text: string | undefined | null, keywords: string[]): boolean {
  if (!text || !keywords || keywords.length === 0) return false;
  const hay = text.toLowerCase();
  return keywords.some((kw) => kw.length >= 2 && hay.includes(kw));
}

export function maskAddressPreview(address: string, country?: string, postalCode?: string): string {
  const parts = (address || '').trim().split(/\s+/);
  const first = parts[0] ? `${parts[0].slice(0, 2)}••` : '••••';
  return `${first} ••••••••${country ? `, ${country}` : ''}${postalCode ? ` (${postalCode.slice(0, 2)}•••)` : ''}`;
}

export function maskPhonePreview(phone: string): string {
  const clean = (phone || '').trim();
  if (!clean) return '••••••••';
  if (clean.length <= 4) return '••••';
  return `${'•'.repeat(Math.min(8, clean.length - 4))}${clean.slice(-4)}`;
}

