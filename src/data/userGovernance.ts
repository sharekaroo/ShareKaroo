import {
  AdminGovernanceConfig,
  FeatureAccessPermissions,
  GovernanceTint,
  PublicProfile,
  UserClassificationAssignment,
  UserClassificationDef,
} from '../types/sharekaroo';

export const GOVERNANCE_TINT_CLASSES: Record<
  GovernanceTint,
  { border: string; bg: string; text: string; dot: string }
> = {
  teal: {
    border: 'border-teal-300 dark:border-teal-800',
    bg: 'bg-teal-50 dark:bg-teal-950/40',
    text: 'text-teal-700 dark:text-teal-300',
    dot: 'bg-teal-500',
  },
  amber: {
    border: 'border-amber-300 dark:border-amber-800',
    bg: 'bg-amber-50 dark:bg-amber-950/40',
    text: 'text-amber-700 dark:text-amber-300',
    dot: 'bg-amber-500',
  },
  indigo: {
    border: 'border-indigo-300 dark:border-indigo-800',
    bg: 'bg-indigo-50 dark:bg-indigo-950/40',
    text: 'text-indigo-700 dark:text-indigo-300',
    dot: 'bg-indigo-500',
  },
  emerald: {
    border: 'border-emerald-300 dark:border-emerald-800',
    bg: 'bg-emerald-50 dark:bg-emerald-950/40',
    text: 'text-emerald-700 dark:text-emerald-300',
    dot: 'bg-emerald-500',
  },
  rose: {
    border: 'border-rose-300 dark:border-rose-800',
    bg: 'bg-rose-50 dark:bg-rose-950/40',
    text: 'text-rose-700 dark:text-rose-300',
    dot: 'bg-rose-500',
  },
  violet: {
    border: 'border-violet-300 dark:border-violet-800',
    bg: 'bg-violet-50 dark:bg-violet-950/40',
    text: 'text-violet-700 dark:text-violet-300',
    dot: 'bg-violet-500',
  },
  slate: {
    border: 'border-slate-300 dark:border-slate-700',
    bg: 'bg-slate-100 dark:bg-slate-800/60',
    text: 'text-slate-700 dark:text-slate-300',
    dot: 'bg-slate-500',
  },
};

export const FEATURE_ACCESS_META: {
  key: keyof FeatureAccessPermissions;
  label: string;
  description: string;
}[] = [
  {
    key: 'canCreateDonations',
    label: 'Create Donation Campaigns',
    description: 'Submit verified fundraisers for Admin approval & collection',
  },
  {
    key: 'canDonate',
    label: 'Contribute & Donate',
    description: 'Support approved fundraising causes via Wallet or Pledge',
  },
  {
    key: 'canPublishAds',
    label: 'Publish Promotions & Ads',
    description: 'Submit product, service, and offer promotions to Ads Studio',
  },
  {
    key: 'canCreateVideoAds',
    label: 'Publish Video Ads',
    description: 'Run high-visibility promotional video stories and feed reels',
  },
  {
    key: 'canCreateShop',
    label: 'Open Branded Storefront',
    description: 'Launch customized Marketplace Shop storefronts',
  },
  {
    key: 'canSellMarketplace',
    label: 'Sell on Marketplace',
    description: 'Publish items, services, and digital goods in Commerce',
  },
  {
    key: 'canCreateGroups',
    label: 'Create Pages & Groups',
    description: 'Launch public or private regional community hubs',
  },
  {
    key: 'canUseMultiProfile',
    label: '7-Profile Identity Vault',
    description: 'Use Personal, Business, Pro, Company, Job & Creator personas',
  },
  {
    key: 'badgeVisible',
    label: 'Public Tier & Traits Display',
    description: 'Display assigned trust tier & personality traits on profile',
  },
  {
    key: 'prioritySupport',
    label: 'Priority Review Queue',
    description: 'Fast-tracked campaign, shop, and verification review priority',
  },
];

const BASE_USER_PERMISSIONS: FeatureAccessPermissions = {
  canCreateDonations: true,
  canDonate: true,
  canPublishAds: true,
  canCreateVideoAds: true,
  canCreateShop: true,
  canSellMarketplace: true,
  canCreateGroups: true,
  canUseMultiProfile: true,
  badgeVisible: true,
  prioritySupport: false,
};

const ELEVATED_USER_PERMISSIONS: FeatureAccessPermissions = {
  ...BASE_USER_PERMISSIONS,
  prioritySupport: true,
};

export const DEFAULT_USER_CLASSIFICATION_LIST: UserClassificationDef[] = [
  {
    id: 'administration',
    label: 'Administration',
    emoji: '🛡️',
    colorTint: 'indigo',
    description: 'Core platform administrators overseeing safety, approvals & policies.',
    isSystem: true,
    permissions: ELEVATED_USER_PERMISSIONS,
  },
  {
    id: 'team_app',
    label: 'Team App',
    emoji: '⚙️',
    colorTint: 'teal',
    description: 'Official ShareKaroo operations, community, and product team members.',
    isSystem: true,
    permissions: ELEVATED_USER_PERMISSIONS,
  },
  {
    id: 'new_user',
    label: 'New User',
    emoji: '🌱',
    colorTint: 'emerald',
    description: 'Recently joined global members getting started in the community.',
    isSystem: true,
    permissions: {
      ...BASE_USER_PERMISSIONS,
      canCreateVideoAds: false,
      canCreateShop: true,
      prioritySupport: false,
    },
  },
  {
    id: 'old_user',
    label: 'Old User',
    emoji: '🏛️',
    colorTint: 'slate',
    description: 'Long-standing veteran community members with established history.',
    isSystem: true,
    permissions: ELEVATED_USER_PERMISSIONS,
  },
  {
    id: 'loyal_user',
    label: 'Loyal User',
    emoji: '💎',
    colorTint: 'teal',
    description: 'Consistently engaged members who actively uplift global hubs.',
    isSystem: true,
    permissions: ELEVATED_USER_PERMISSIONS,
  },
  {
    id: 'honest_user',
    label: 'Honest User',
    emoji: '⚖️',
    colorTint: 'indigo',
    description: 'Recognized for transparent trade, integrity, and truthful reporting.',
    isSystem: true,
    permissions: ELEVATED_USER_PERMISSIONS,
  },
  {
    id: 'caring_user',
    label: 'Caring User',
    emoji: '🫶',
    colorTint: 'rose',
    description: 'Compassionate members supporting mutual aid, relief, and neighbors.',
    isSystem: true,
    permissions: ELEVATED_USER_PERMISSIONS,
  },
  {
    id: 'respectful_user',
    label: 'Respectful User',
    emoji: '🤝',
    colorTint: 'emerald',
    description: 'Courteous contributors who maintain welcoming, respectful dialogue.',
    isSystem: true,
    permissions: BASE_USER_PERMISSIONS,
  },
  {
    id: 'good_user',
    label: 'Good User',
    emoji: '👍',
    colorTint: 'teal',
    description: 'Reliable member in good standing across feed and marketplace.',
    isSystem: true,
    permissions: BASE_USER_PERMISSIONS,
  },
  {
    id: 'great_user',
    label: 'Great User',
    emoji: '🌟',
    colorTint: 'amber',
    description: 'High-impact contributor praised for excellence and generosity.',
    isSystem: true,
    permissions: ELEVATED_USER_PERMISSIONS,
  },
  {
    id: 'good_personality_user',
    label: 'Good Personality User',
    emoji: '✨',
    colorTint: 'violet',
    description: 'Warm, inspiring communicator appreciated by local & global peers.',
    isSystem: true,
    permissions: ELEVATED_USER_PERMISSIONS,
  },
  {
    id: 'popular_user',
    label: 'Popular User',
    emoji: '🔥',
    colorTint: 'amber',
    description: 'Widely followed creator or merchant generating strong engagement.',
    isSystem: true,
    permissions: ELEVATED_USER_PERMISSIONS,
  },
  {
    id: 'famous_user',
    label: 'Famous User',
    emoji: '👑',
    colorTint: 'amber',
    description: 'Renowned public figure, cultural icon, or flagship partner.',
    isSystem: true,
    permissions: ELEVATED_USER_PERMISSIONS,
  },
  {
    id: 'special_user',
    label: 'Special User',
    emoji: '🎖️',
    colorTint: 'violet',
    description: 'Invited ambassador, humanitarian partner, or VIP grant recipient.',
    isSystem: true,
    permissions: ELEVATED_USER_PERMISSIONS,
  },
  {
    id: 'normal_user',
    label: 'Normal User',
    emoji: '👤',
    colorTint: 'slate',
    description: 'Standard verified community account with balanced default tools.',
    isSystem: true,
    permissions: BASE_USER_PERMISSIONS,
  },
  {
    id: 'public_user',
    label: 'Public User',
    emoji: '🌐',
    colorTint: 'teal',
    description: 'Open public profile discoverable across cities, islands & villages.',
    isSystem: true,
    permissions: BASE_USER_PERMISSIONS,
  },
];

export const DEFAULT_PERSONALITY_KEYWORDS: string[] = [
  'Honest',
  'Caring',
  'Respectful',
  'Loyal',
  'Kind-Hearted',
  'Trustworthy',
  'Helpful',
  'Generous',
  'Good Personality',
  'Empathetic',
  'Transparent',
  'Fair & Ethical',
  'Community Builder',
  'Humanitarian',
  'Reliable',
  'Peacemaker',
  'Positive Energy',
  'Supportive',
  'Mentor',
  'Inspiring',
  'Hardworking',
  'Creative',
  'Courteous',
  'Dedicated',
  'Civic Champion',
  'Friendly',
  'Ambassador',
  'Welcoming',
  'Visionary',
  'Rising Star',
  'Veteran Steward',
  'Local Hero',
  'Calm & Wise',
  'Volunteer Spirit',
  'Ethical Seller',
  'Verified Steward',
];

export const DEFAULT_ADMIN_GOVERNANCE: AdminGovernanceConfig = {
  classOrder: DEFAULT_USER_CLASSIFICATION_LIST.map((c) => c.id),
  classifications: Object.fromEntries(
    DEFAULT_USER_CLASSIFICATION_LIST.map((c) => [c.id, c])
  ),
  availableKeywords: DEFAULT_PERSONALITY_KEYWORDS,
  platformFeatures: {
    donationsModuleEnabled: true,
    marketplaceModuleEnabled: true,
    adsModuleEnabled: true,
    communitiesModuleEnabled: true,
    multiProfileModuleEnabled: true,
    walletGiftsModuleEnabled: true,
  },
};

export const DONATION_CATEGORIES: {
  id: string;
  label: string;
  emoji: string;
  summary: string;
}[] = [
  { id: 'Medical & Health', label: 'Medical & Health', emoji: '🏥', summary: 'Treatments, clinics, medicines & surgeries' },
  { id: 'Education & Youth', label: 'Education & Youth', emoji: '📚', summary: 'Scholarships, school supplies & digital labs' },
  { id: 'Disaster Relief', label: 'Disaster Relief', emoji: '🛟', summary: 'Emergency shelter, food & flood recovery' },
  { id: 'Community & Clean Water', label: 'Community & Water', emoji: '💧', summary: 'Clean wells, solar grids & village infrastructure' },
  { id: 'Family & Emergency', label: 'Family & Emergency', emoji: '🏡', summary: 'Urgent household hardship & bereavement aid' },
  { id: 'Food & Hunger Aid', label: 'Food & Hunger', emoji: '🍲', summary: 'Community kitchens, harvests & nutrition packs' },
  { id: 'Environment & Climate', label: 'Environment', emoji: '🌱', summary: 'Reforestation, coral reefs & conservation' },
  { id: 'Animals & Rescue', label: 'Animals & Rescue', emoji: '🐾', summary: 'Shelters, wildlife care & veterinary rescue' },
  { id: 'Arts, Culture & Tech', label: 'Arts & Open Tech', emoji: '🎨', summary: 'Local heritage, civic tools & open research' },
  { id: 'Livelihood & Small Business', label: 'Livelihood Support', emoji: '🛠️', summary: 'Tools, micro-grants & artisan workshops' },
];

export function mergeGovernanceConfig(
  raw?: Partial<AdminGovernanceConfig> | null
): AdminGovernanceConfig {
  const mergedClasses: Record<string, UserClassificationDef> = {
    ...DEFAULT_ADMIN_GOVERNANCE.classifications,
    ...(raw?.classifications || {}),
  };
  const orderSet = new Set<string>([
    ...(raw?.classOrder || []),
    ...DEFAULT_ADMIN_GOVERNANCE.classOrder,
    ...Object.keys(mergedClasses),
  ]);
  const availableKeywords = Array.from(
    new Set([
      ...(raw?.availableKeywords || []),
      ...DEFAULT_PERSONALITY_KEYWORDS,
    ])
  );
  return {
    classOrder: Array.from(orderSet).filter((id) => Boolean(mergedClasses[id])),
    classifications: mergedClasses,
    availableKeywords,
    platformFeatures: {
      ...DEFAULT_ADMIN_GOVERNANCE.platformFeatures,
      ...(raw?.platformFeatures || {}),
    },
    updatedBy: raw?.updatedBy,
    updatedAt: raw?.updatedAt,
  };
}

export function resolveMemberClassification(
  profile: PublicProfile | null | undefined,
  governance: AdminGovernanceConfig,
  assignment?: UserClassificationAssignment | null,
  isPrimaryAdmin?: boolean
): {
  primaryClass: UserClassificationDef;
  extraClasses: UserClassificationDef[];
  keywords: string[];
  permissions: FeatureAccessPermissions;
  badgeVisible: boolean;
  publicEndorsement?: string;
} {
  const fallbackId = isPrimaryAdmin
    ? 'administration'
    : profile?.verifiedIdentity
    ? 'loyal_user'
    : 'public_user';
  const primaryId = assignment?.primaryClassId || fallbackId;
  const primaryClass =
    governance.classifications[primaryId] ||
    governance.classifications.public_user ||
    DEFAULT_USER_CLASSIFICATION_LIST[0];

  const extraIds = (assignment?.assignedClasses || []).filter((id) => id !== primaryClass.id);
  const extraClasses = extraIds
    .map((id) => governance.classifications[id])
    .filter((c): c is UserClassificationDef => Boolean(c));

  const mergedPermissions: FeatureAccessPermissions = { ...primaryClass.permissions };
  for (const extra of extraClasses) {
    for (const meta of FEATURE_ACCESS_META) {
      if (extra.permissions[meta.key]) {
        mergedPermissions[meta.key] = true;
      }
    }
  }
  if (assignment?.featureOverrides) {
    for (const meta of FEATURE_ACCESS_META) {
      const ov = assignment.featureOverrides[meta.key];
      if (typeof ov === 'boolean') {
        mergedPermissions[meta.key] = ov;
      }
    }
  }
  if (isPrimaryAdmin) {
    for (const meta of FEATURE_ACCESS_META) {
      mergedPermissions[meta.key] = true;
    }
  }

  return {
    primaryClass,
    extraClasses,
    keywords: assignment?.personalityKeywords || [],
    permissions: mergedPermissions,
    badgeVisible: assignment ? assignment.badgeVisible !== false : primaryClass.permissions.badgeVisible,
    publicEndorsement: assignment?.publicEndorsement,
  };
}
