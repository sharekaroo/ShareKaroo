import type React from 'react';
import {
  IdentityProfileType,
  ProfileAccentTint,
  ProfileBackgroundMode,
} from '../types/sharekaroo';
import { HERO_ASSET_PATHS, MARKET_ASSET_PATHS } from './globalLocations';

export interface ProfileBackgroundPreset {
  id: string;
  label: string;
  subtitle: string;
  mode: ProfileBackgroundMode;
  emoji: string;
  gradientClass: string;
  patternStyle?: React.CSSProperties;
  imageUrl?: string;
  defaultTint: ProfileAccentTint;
}

export interface AccentTintTokens {
  label: string;
  dotClass: string;
  borderClass: string;
  ringClass: string;
  textClass: string;
  softBgClass: string;
}

export const PROFILE_ACCENT_TINTS: Record<ProfileAccentTint, AccentTintTokens> = {
  teal: {
    label: 'Ocean Teal',
    dotClass: 'bg-teal-500',
    borderClass: 'border-teal-500/50 dark:border-teal-500/40',
    ringClass: 'ring-teal-500/40',
    textClass: 'text-teal-700 dark:text-teal-300',
    softBgClass: 'bg-teal-50 dark:bg-teal-950/40',
  },
  amber: {
    label: 'Karoo Gold',
    dotClass: 'bg-amber-500',
    borderClass: 'border-amber-500/50 dark:border-amber-500/40',
    ringClass: 'ring-amber-500/40',
    textClass: 'text-amber-700 dark:text-amber-300',
    softBgClass: 'bg-amber-50 dark:bg-amber-950/40',
  },
  indigo: {
    label: 'Cobalt Indigo',
    dotClass: 'bg-indigo-500',
    borderClass: 'border-indigo-500/50 dark:border-indigo-500/40',
    ringClass: 'ring-indigo-500/40',
    textClass: 'text-indigo-700 dark:text-indigo-300',
    softBgClass: 'bg-indigo-50 dark:bg-indigo-950/40',
  },
  emerald: {
    label: 'Botanical Emerald',
    dotClass: 'bg-emerald-500',
    borderClass: 'border-emerald-500/50 dark:border-emerald-500/40',
    ringClass: 'ring-emerald-500/40',
    textClass: 'text-emerald-700 dark:text-emerald-300',
    softBgClass: 'bg-emerald-50 dark:bg-emerald-950/40',
  },
  rose: {
    label: 'Coral Rose',
    dotClass: 'bg-rose-500',
    borderClass: 'border-rose-500/50 dark:border-rose-500/40',
    ringClass: 'ring-rose-500/40',
    textClass: 'text-rose-700 dark:text-rose-300',
    softBgClass: 'bg-rose-50 dark:bg-rose-950/40',
  },
  violet: {
    label: 'Studio Violet',
    dotClass: 'bg-violet-500',
    borderClass: 'border-violet-500/50 dark:border-violet-500/40',
    ringClass: 'ring-violet-500/40',
    textClass: 'text-violet-700 dark:text-violet-300',
    softBgClass: 'bg-violet-50 dark:bg-violet-950/40',
  },
  slate: {
    label: 'Obsidian Slate',
    dotClass: 'bg-slate-600',
    borderClass: 'border-slate-500/50 dark:border-slate-500/40',
    ringClass: 'ring-slate-500/40',
    textClass: 'text-slate-700 dark:text-slate-300',
    softBgClass: 'bg-slate-100 dark:bg-slate-800/70',
  },
};

export const PROFILE_BG_PRESETS: ProfileBackgroundPreset[] = [
  {
    id: 'ocean_horizon',
    label: 'Ocean Horizon',
    subtitle: 'Signature Personal coastal blend',
    mode: 'preset',
    emoji: '🌊',
    gradientClass: 'bg-gradient-to-r from-slate-900 via-teal-800 to-cyan-900',
    defaultTint: 'teal',
  },
  {
    id: 'obsidian_weave',
    label: 'Obsidian Stealth',
    subtitle: 'Encrypted Private Vault weave',
    mode: 'pattern',
    emoji: '🔐',
    gradientClass: 'bg-gradient-to-r from-slate-950 via-zinc-900 to-slate-900',
    patternStyle: {
      backgroundImage:
        'repeating-linear-gradient(135deg, rgba(255,255,255,0.06) 0px, rgba(255,255,255,0.06) 1px, transparent 1px, transparent 14px), repeating-linear-gradient(45deg, rgba(245,158,11,0.06) 0px, rgba(245,158,11,0.06) 1px, transparent 1px, transparent 14px)',
    },
    defaultTint: 'amber',
  },
  {
    id: 'artisan_market',
    label: 'Artisan Storefront',
    subtitle: 'Signature Business merchant craft',
    mode: 'image',
    emoji: '🏪',
    gradientClass: 'bg-gradient-to-r from-amber-950 via-stone-900 to-amber-900',
    imageUrl: MARKET_ASSET_PATHS.heroArtisan,
    defaultTint: 'amber',
  },
  {
    id: 'executive_blueprint',
    label: 'Executive Blueprint',
    subtitle: 'Signature Professional consulting grid',
    mode: 'pattern',
    emoji: '💼',
    gradientClass: 'bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900',
    patternStyle: {
      backgroundImage:
        'linear-gradient(rgba(129,140,248,0.14) 1px, transparent 1px), linear-gradient(90deg, rgba(129,140,248,0.14) 1px, transparent 1px)',
      backgroundSize: '22px 22px',
    },
    defaultTint: 'indigo',
  },
  {
    id: 'emerald_tower',
    label: 'Corporate Skyline',
    subtitle: 'Signature Company HQ authority',
    mode: 'pattern',
    emoji: '🏢',
    gradientClass: 'bg-gradient-to-r from-slate-950 via-emerald-950 to-teal-950',
    patternStyle: {
      backgroundImage:
        'radial-gradient(circle at 20% 25%, rgba(16,185,129,0.22) 0%, transparent 45%), radial-gradient(circle at 82% 75%, rgba(20,184,166,0.18) 0%, transparent 45%), linear-gradient(90deg, rgba(255,255,255,0.05) 1px, transparent 1px)',
      backgroundSize: 'auto, auto, 28px 28px',
    },
    defaultTint: 'emerald',
  },
  {
    id: 'career_trajectory',
    label: 'Career Trajectory',
    subtitle: 'Signature Job & Talent meridian',
    mode: 'pattern',
    emoji: '🎯',
    gradientClass: 'bg-gradient-to-r from-slate-900 via-sky-900 to-teal-900',
    patternStyle: {
      backgroundImage:
        'radial-gradient(rgba(56,189,248,0.22) 1.25px, transparent 1.25px)',
      backgroundSize: '18px 18px',
    },
    defaultTint: 'teal',
  },
  {
    id: 'studio_aurora',
    label: 'Studio Aurora',
    subtitle: 'Signature Creator stage glow',
    mode: 'preset',
    emoji: '✨',
    gradientClass: 'bg-gradient-to-r from-violet-950 via-fuchsia-900 to-rose-900',
    defaultTint: 'violet',
  },
  {
    id: 'sandstone_dunes',
    label: 'Karoo Sandstone',
    subtitle: 'Warm desert twilight',
    mode: 'preset',
    emoji: '🏜️',
    gradientClass: 'bg-gradient-to-r from-stone-900 via-amber-900 to-orange-950',
    defaultTint: 'amber',
  },
  {
    id: 'topographic_mesh',
    label: 'Global Contour',
    subtitle: 'Topographic island & village rings',
    mode: 'pattern',
    emoji: '🗺️',
    gradientClass: 'bg-gradient-to-r from-teal-950 via-slate-900 to-emerald-950',
    patternStyle: {
      backgroundImage:
        'repeating-radial-gradient(circle at 85% 20%, rgba(45,212,191,0.14) 0, rgba(45,212,191,0.14) 1px, transparent 1px, transparent 18px)',
    },
    defaultTint: 'teal',
  },
  {
    id: 'coral_dusk',
    label: 'Pacific Dusk',
    subtitle: 'Island sunset gradient',
    mode: 'preset',
    emoji: '🌅',
    gradientClass: 'bg-gradient-to-r from-rose-950 via-pink-900 to-amber-900',
    defaultTint: 'rose',
  },
  {
    id: 'global_horizon_photo',
    label: 'Global Horizon',
    subtitle: 'Verified editorial photography',
    mode: 'image',
    emoji: '🌍',
    gradientClass: 'bg-gradient-to-r from-slate-900 via-teal-900 to-slate-900',
    imageUrl: HERO_ASSET_PATHS.heroBanner,
    defaultTint: 'teal',
  },
  {
    id: 'island_collective_photo',
    label: 'Island Collective',
    subtitle: 'Coastal community backdrop',
    mode: 'image',
    emoji: '🏝️',
    gradientClass: 'bg-gradient-to-r from-sky-950 via-teal-900 to-slate-900',
    imageUrl: HERO_ASSET_PATHS.islandGroup,
    defaultTint: 'teal',
  },
  {
    id: 'urban_makers_photo',
    label: 'Urban Makers',
    subtitle: 'Metropolitan studio scene',
    mode: 'image',
    emoji: '🏙️',
    gradientClass: 'bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900',
    imageUrl: HERO_ASSET_PATHS.urbanCreators,
    defaultTint: 'indigo',
  },
];

export const DEFAULT_BG_BY_TYPE: Record<IdentityProfileType, string> = {
  personal: 'ocean_horizon',
  private: 'obsidian_weave',
  business: 'artisan_market',
  professional: 'executive_blueprint',
  company_owner: 'emerald_tower',
  job: 'career_trajectory',
  creator: 'studio_aurora',
};

export interface ProfileBackgroundSource {
  backgroundMode?: ProfileBackgroundMode;
  backgroundPreset?: string;
  backgroundImageUrl?: string;
  backgroundTint?: ProfileAccentTint;
}

export interface ResolvedProfileBackground {
  mode: ProfileBackgroundMode;
  presetId: string;
  presetMeta: ProfileBackgroundPreset;
  gradientClass: string;
  patternStyle?: React.CSSProperties;
  imageUrl?: string;
  tint: ProfileAccentTint;
  tintTokens: AccentTintTokens;
  label: string;
}

export function resolveProfileBackground(
  source?: ProfileBackgroundSource | null,
  fallbackType: IdentityProfileType = 'personal'
): ResolvedProfileBackground {
  const defaultPresetId = DEFAULT_BG_BY_TYPE[fallbackType] || 'ocean_horizon';
  const requestedPresetId = source?.backgroundPreset || defaultPresetId;
  const presetMeta =
    PROFILE_BG_PRESETS.find((p) => p.id === requestedPresetId) ||
    PROFILE_BG_PRESETS.find((p) => p.id === defaultPresetId) ||
    PROFILE_BG_PRESETS[0];

  const mode: ProfileBackgroundMode = source?.backgroundMode || presetMeta.mode;
  const customImage = source?.backgroundImageUrl?.trim();
  const effectiveImageUrl =
    mode === 'image' ? customImage || presetMeta.imageUrl : undefined;

  const tint: ProfileAccentTint = source?.backgroundTint || presetMeta.defaultTint || 'teal';
  const tintTokens = PROFILE_ACCENT_TINTS[tint] || PROFILE_ACCENT_TINTS.teal;

  return {
    mode,
    presetId: presetMeta.id,
    presetMeta,
    gradientClass: presetMeta.gradientClass,
    patternStyle: mode === 'pattern' ? presetMeta.patternStyle : undefined,
    imageUrl: effectiveImageUrl,
    tint,
    tintTokens,
    label: mode === 'image' && customImage ? 'Custom Photo Banner' : presetMeta.label,
  };
}
