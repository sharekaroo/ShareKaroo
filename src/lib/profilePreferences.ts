import { useCallback, useEffect, useState } from 'react';
import { IdentityProfileType } from '../types/sharekaroo';
import { PROFILE_TYPE_BLUEPRINTS } from '../data/globalLocations';

export interface UserProfilePreferences {
  pinnedTypes: IdentityProfileType[];
  syncCoverOnSwitch: boolean;
  showQuickSwitchBar: boolean;
  defaultFallbackType: IdentityProfileType;
  autoPrivateDmLock: boolean;
}

export const DEFAULT_PROFILE_PREFERENCES: UserProfilePreferences = {
  pinnedTypes: ['personal', 'business', 'creator'],
  syncCoverOnSwitch: false,
  showQuickSwitchBar: true,
  defaultFallbackType: 'personal',
  autoPrivateDmLock: true,
};

const STORAGE_PREFIX = 'sharekaroo_profile_prefs_v2_';
const LEGACY_SYNC_KEY = 'sharekaroo_sync_cover_on_switch';
const CHANGE_EVENT = 'sharekaroo:profile-prefs-changed';

function getStorageKey(uid?: string | null): string {
  return `${STORAGE_PREFIX}${uid || 'guest'}`;
}

export function readProfilePreferences(uid?: string | null): UserProfilePreferences {
  try {
    const raw = localStorage.getItem(getStorageKey(uid));
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UserProfilePreferences>;
      const validTypes = new Set<IdentityProfileType>(
        PROFILE_TYPE_BLUEPRINTS.map((b) => b.type)
      );
      const pinnedTypes = Array.isArray(parsed.pinnedTypes)
        ? parsed.pinnedTypes.filter((t): t is IdentityProfileType => validTypes.has(t))
        : DEFAULT_PROFILE_PREFERENCES.pinnedTypes;
      const defaultFallbackType =
        parsed.defaultFallbackType && validTypes.has(parsed.defaultFallbackType)
          ? parsed.defaultFallbackType
          : 'personal';
      return {
        pinnedTypes: pinnedTypes.slice(0, 7),
        syncCoverOnSwitch:
          typeof parsed.syncCoverOnSwitch === 'boolean'
            ? parsed.syncCoverOnSwitch
            : localStorage.getItem(LEGACY_SYNC_KEY) === 'true',
        showQuickSwitchBar:
          typeof parsed.showQuickSwitchBar === 'boolean' ? parsed.showQuickSwitchBar : true,
        defaultFallbackType,
        autoPrivateDmLock:
          typeof parsed.autoPrivateDmLock === 'boolean' ? parsed.autoPrivateDmLock : true,
      };
    }
    return {
      ...DEFAULT_PROFILE_PREFERENCES,
      syncCoverOnSwitch: localStorage.getItem(LEGACY_SYNC_KEY) === 'true',
    };
  } catch {
    return DEFAULT_PROFILE_PREFERENCES;
  }
}

export function writeProfilePreferences(
  uid: string | null | undefined,
  next: UserProfilePreferences
): void {
  try {
    localStorage.setItem(getStorageKey(uid), JSON.stringify(next));
    localStorage.setItem(LEGACY_SYNC_KEY, String(next.syncCoverOnSwitch));
    window.dispatchEvent(
      new CustomEvent(CHANGE_EVENT, { detail: { uid: uid || 'guest', prefs: next } })
    );
  } catch {
    // ignore storage quota errors
  }
}

export function useProfilePreferences(uid?: string | null) {
  const [prefs, setPrefs] = useState<UserProfilePreferences>(() => readProfilePreferences(uid));

  useEffect(() => {
    setPrefs(readProfilePreferences(uid));
  }, [uid]);

  useEffect(() => {
    const onCustomChange = (e: Event) => {
      const detail = (e as CustomEvent<{ uid: string; prefs: UserProfilePreferences }>).detail;
      if (!detail || detail.uid === (uid || 'guest')) {
        setPrefs(detail?.prefs || readProfilePreferences(uid));
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === getStorageKey(uid)) {
        setPrefs(readProfilePreferences(uid));
      }
    };
    window.addEventListener(CHANGE_EVENT, onCustomChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(CHANGE_EVENT, onCustomChange);
      window.removeEventListener('storage', onStorage);
    };
  }, [uid]);

  const updatePrefs = useCallback(
    (updater: Partial<UserProfilePreferences> | ((prev: UserProfilePreferences) => UserProfilePreferences)) => {
      setPrefs((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
        writeProfilePreferences(uid, next);
        return next;
      });
    },
    [uid]
  );

  const togglePinType = useCallback(
    (type: IdentityProfileType) => {
      updatePrefs((prev) => {
        const exists = prev.pinnedTypes.includes(type);
        const pinnedTypes = exists
          ? prev.pinnedTypes.filter((t) => t !== type)
          : [type, ...prev.pinnedTypes].slice(0, 7);
        return { ...prev, pinnedTypes };
      });
    },
    [updatePrefs]
  );

  const movePinOrder = useCallback(
    (type: IdentityProfileType, direction: 'left' | 'right') => {
      updatePrefs((prev) => {
        const list = [...prev.pinnedTypes];
        const idx = list.indexOf(type);
        if (idx === -1) return prev;
        const swapIdx = direction === 'left' ? idx - 1 : idx + 1;
        if (swapIdx < 0 || swapIdx >= list.length) return prev;
        const temp = list[idx];
        list[idx] = list[swapIdx];
        list[swapIdx] = temp;
        return { ...prev, pinnedTypes: list };
      });
    },
    [updatePrefs]
  );

  return {
    prefs,
    updatePrefs,
    togglePinType,
    movePinOrder,
  };
}

export interface RoleToolkitMeta {
  ownershipScope: string;
  primaryActionLabel: string;
  visibilityRule: string;
  keyControls: string[];
}

export const ROLE_TOOLKIT_META: Record<IdentityProfileType, RoleToolkitMeta> = {
  personal: {
    ownershipScope: 'Owned by Main Account · Everyday Identity',
    primaryActionLabel: 'Share Personal Update',
    visibilityRule: 'Public or Friends-Only Circle',
    keyControls: ['Mood Status Slider', 'Personal Circle Visibility', 'Wallet & Gift Links'],
  },
  private: {
    ownershipScope: 'Owner-Only Vault · Strictly Hidden from Others',
    primaryActionLabel: 'Exit to Main Personal',
    visibilityRule: 'Locked Private (Hidden from Search & Directory)',
    keyControls: ['Auto-Purge Timer Slider', 'Stealth Alias Rotator', 'GPS & Search Shield'],
  },
  business: {
    ownershipScope: 'Merchant Persona Linked to Main ID',
    primaryActionLabel: 'Open Linked Shop',
    visibilityRule: 'Public Storefront & Customer Order Desk',
    keyControls: ['Storefront Linker', 'Operating Hours & CTA', 'Wallet & COD Toggles'],
  },
  professional: {
    ownershipScope: 'Independent Expert Card Linked to Main ID',
    primaryActionLabel: 'Update Consulting Rates',
    visibilityRule: 'Public Credentials & Proposal Inbox',
    keyControls: ['Experience Years Slider', 'Hourly Rate Slider', '1-on-1 Booking Switch'],
  },
  company_owner: {
    ownershipScope: 'Executive HQ Profile Linked to Main ID',
    primaryActionLabel: 'Post Company Update',
    visibilityRule: 'Public Organization & Hiring Registry',
    keyControls: ['Headcount & Stage Dropdown', 'Hiring Status Switch', 'Corporate Shop Link'],
  },
  job: {
    ownershipScope: 'Global Career Profile Linked to Main ID',
    primaryActionLabel: 'Broadcast Career Mode',
    visibilityRule: 'Public Candidate / Recruiter Desk',
    keyControls: ['Min–Max Salary Sliders', 'Remote / Hybrid / Onsite', 'Relocation Switch'],
  },
  creator: {
    ownershipScope: 'Creator & Supporter Hub Linked to Main ID',
    primaryActionLabel: 'Publish Creator Dispatch',
    visibilityRule: 'Public Audience & Sponsorship Desk',
    keyControls: ['Monthly Gift Goal Slider', 'Publishing Cadence Menu', 'Sponsor Open Switch'],
  },
};
