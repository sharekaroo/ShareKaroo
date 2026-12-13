export type SettlementType = 'city' | 'island' | 'village';
export type PostVisibility = 'public' | 'followers' | 'group' | 'private';
export type PrivacyLevel = 'public' | 'followers' | 'private';
export type LocationSharing = 'exact' | 'city' | 'hidden';

export type IdentityProfileType =
  | 'personal'
  | 'private'
  | 'business'
  | 'professional'
  | 'company_owner'
  | 'job'
  | 'creator';

export type CareerMode = 'open_to_work' | 'hiring_talent' | 'networking';
export type WorkMode = 'remote' | 'hybrid' | 'onsite';
export type ProfileBackgroundMode = 'preset' | 'pattern' | 'image';
export type ProfileAccentTint = 'teal' | 'amber' | 'indigo' | 'emerald' | 'rose' | 'violet' | 'slate';

// Validation constants synchronized with firebase-blueprint.json & firestore.rules
export const VALIDATION_LIMITS = {
  USERNAME_REGEX: /^[a-z0-9_]{3,24}$/,
  ID_REGEX: /^[a-zA-Z0-9_-]{1,128}$/,
  SHOP_SLUG_REGEX: /^[a-z0-9-]{3,36}$/,
  DISPLAY_NAME_MAX: 64,
  BIO_MAX: 320,
  IDENTITY_TITLE_MAX: 64,
  IDENTITY_HEADLINE_MAX: 120,
  IDENTITY_BIO_MAX: 600,
  SHOP_NAME_MAX: 64,
  SHOP_TAGLINE_MAX: 120,
  SHOP_DESC_MAX: 600,
  POST_CONTENT_MAX: 2000,
  COMMENT_MAX: 600,
  PAGE_NAME_MAX: 80,
  GROUP_NAME_MAX: 80,
  DESCRIPTION_MAX: 500,
  COUNTRY_MAX: 64,
  LOCATION_MAX: 120,
  LISTING_TITLE_MAX: 120,
  LISTING_DESC_MAX: 2000,
  NOTE_MAX: 240,
  AD_TITLE_MAX: 120,
  AD_TAGLINE_MAX: 120,
  AD_DESC_MAX: 1200,
  OFFER_CODE_MAX: 32,
  DISCOUNT_LABEL_MAX: 40,
  CTA_LABEL_MAX: 36,
  STORY_CAPTION_MAX: 300,
  BG_PRESET_MAX: 40,
  BG_IMAGE_MAX: 65536,
  DONATION_TITLE_MAX: 120,
  DONATION_TAGLINE_MAX: 160,
  DONATION_STORY_MAX: 3000,
  DONATION_PURPOSE_MAX: 64,
  DONATION_MESSAGE_MAX: 300,
  CLASS_LABEL_MAX: 48,
  KEYWORD_MAX: 36,
};

export interface NotificationPrefs {
  likes: boolean;
  messages: boolean;
  giftsAndMoney: boolean;
  marketplace: boolean;
  security: boolean;
  soundChime: boolean;
  dnd: boolean;
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  likes: true,
  messages: true,
  giftsAndMoney: true,
  marketplace: true,
  security: true,
  soundChime: true,
  dnd: false,
};

export interface PublicProfile {
  uid: string;
  username: string;
  displayName: string;
  bio: string;
  avatarUrl: string;
  country: string;
  cityOrVillage: string;
  settlementType: SettlementType;
  language: string;
  preferredCurrency?: string;
  autoTranslate?: boolean;
  verifiedIdentity: boolean;
  publicKeyJwk?: string;
  privacyLevel: PrivacyLevel;
  activeProfileType?: IdentityProfileType;
  activeProfileLabel?: string;
  followersCount: number;
  followingCount: number;
  subscribersCount?: number;
  friendsCount?: number;
  giftsReceivedCount?: number;
  postsCount: number;
  showOnlineStatus?: boolean;
  lastSeenAt?: unknown;
  backgroundMode?: ProfileBackgroundMode;
  backgroundPreset?: string;
  backgroundImageUrl?: string;
  backgroundTint?: ProfileAccentTint;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface IdentityProfile {
  id: string;
  ownerId: string;
  ownerUsername: string;
  profileType: IdentityProfileType;
  displayTitle: string;
  headline?: string;
  bio?: string;
  emojiBadge: string;
  visibility: PrivacyLevel;
  country: string;
  locationName: string;
  currency: string;
  category?: string;
  skills?: string[];
  experienceYears?: number;
  hourlyRateUsd?: number;
  companyName?: string;
  companyStage?: string;
  teamSize?: string;
  regCountry?: string;
  taxIdLabel?: string;
  businessHours?: string;
  ctaLabel?: string;
  shopId?: string;
  jobTitle?: string;
  careerMode?: CareerMode;
  workMode?: WorkMode;
  salaryMinUsd?: number;
  salaryMaxUsd?: number;
  noticePeriod?: string;
  relocationReady?: boolean;
  resumeSummary?: string;
  portfolioUrl?: string;
  statusMood?: string;
  subscriberPerk?: string;
  giftGoalUsd?: number;
  publishCadence?: string;
  disappearingHours?: number;
  redactLocation?: boolean;
  stealthMode?: boolean;
  bookingEnabled?: boolean;
  sponsorsOpen?: boolean;
  hiringActive?: boolean;
  acceptsWallet?: boolean;
  acceptsCod?: boolean;
  dmRoutingOpen?: boolean;
  backgroundMode?: ProfileBackgroundMode;
  backgroundPreset?: string;
  backgroundImageUrl?: string;
  backgroundTint?: ProfileAccentTint;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ShopStore {
  id: string;
  ownerId: string;
  ownerUsername: string;
  ownerName: string;
  ownerVerified: boolean;
  name: string;
  slug: string;
  emoji: string;
  tagline?: string;
  description: string;
  category: string;
  logoUrl?: string;
  bannerUrl?: string;
  country: string;
  cityOrVillage: string;
  settlementType: SettlementType;
  currency: string;
  linkedProfileType?: 'personal' | 'business' | 'company_owner' | 'creator';
  businessHours?: string;
  returnPolicy?: string;
  acceptsWallet: boolean;
  acceptsCod: boolean;
  globalShipping: boolean;
  localPickup: boolean;
  status: 'active' | 'paused';
  followersCount: number;
  productsCount: number;
  ordersCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserPrivate {
  uid: string;
  email: string;
  mfaEnabled: boolean;
  totpSecret?: string;
  recoveryCodeHashes?: string[];
  locationSharing: LocationSharing;
  analyticsOptIn: boolean;
  backupEnabled: boolean;
  notificationPrefs?: NotificationPrefs;
  lastCloudBackupAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type PostStatus = 'published' | 'scheduled' | 'draft';

export interface PostItem {
  id: string;
  authorId: string;
  authorUsername: string;
  authorName: string;
  authorAvatar?: string;
  authorVerified: boolean;
  profileType?: IdentityProfileType;
  profileLabel?: string;
  content: string;
  mediaUrl?: string;
  category: string;
  locationName: string;
  country: string;
  settlementType: SettlementType;
  lat?: number;
  lng?: number;
  visibility: PostVisibility;
  intendedVisibility?: PostVisibility;
  postStatus?: PostStatus;
  scheduledForMs?: number;
  editCount?: number;
  lastEditedAtMs?: number;
  editHistory?: string[];
  tags?: string[];
  feelingMood?: string;
  allowComments?: boolean;
  isPinned?: boolean;
  isDeleted?: boolean;
  deletedAtMs?: number;
  groupId?: string;
  groupName?: string;
  pageId?: string;
  pageName?: string;
  language: string;
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
  isOfflineQueued?: boolean;
}

export type BookmarkCollection = 'Saved' | 'Favorites' | 'Read Later' | 'Inspiration' | 'Local';

export interface PostBookmark {
  id: string;
  userId: string;
  postId: string;
  collectionName: BookmarkCollection;
  note?: string;
  createdAt?: unknown;
}

export interface PostComment {
  id: string;
  authorId: string;
  authorUsername: string;
  authorName: string;
  content: string;
  createdAt?: unknown;
}

export interface SocialPage {
  id: string;
  ownerId: string;
  name: string;
  handle?: string;
  tagline?: string;
  category: string;
  description: string;
  coverUrl?: string;
  country: string;
  locationName: string;
  websiteUrl?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  operatingHours?: string;
  pinnedNotice?: string;
  tags?: string[];
  allowVisitorMessages?: boolean;
  allowCommunityReplies?: boolean;
  linkedShopId?: string;
  status?: 'active' | 'paused';
  followersCount: number;
  postsCount?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CommunityGroup {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  coverUrl?: string;
  region: string;
  category?: string;
  rulesText?: string;
  pinnedAnnouncement?: string;
  tags?: string[];
  allowMemberPosts?: boolean;
  requirePostApproval?: boolean;
  allowEvents?: boolean;
  allowMarketPosts?: boolean;
  slowModeSeconds?: number;
  welcomeMessage?: string;
  visibility: 'public' | 'private';
  membersCount: number;
  postsCount?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GroupMemberItem {
  uid: string;
  username?: string;
  displayName?: string;
  role: 'owner' | 'moderator' | 'member';
  joinedAt?: unknown;
}

export interface ConversationThread {
  id: string;
  participantIds: string[];
  participantNames: Record<string, string>;
  lastMessageCiphertext?: string;
  mutedBy?: string[];
  disappearingHours?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EncryptedMessageItem {
  id: string;
  senderId: string;
  ciphertext: string;
  iv: string;
  algorithm: 'AES-GCM-256';
  readBy?: string[];
  reactions?: Record<string, string>;
  deleted?: boolean;
  createdAt?: unknown;
}

export type NotificationType =
  | 'like'
  | 'comment'
  | 'follow'
  | 'subscribe'
  | 'friend_request'
  | 'friend_accept'
  | 'message'
  | 'group'
  | 'security'
  | 'system'
  | 'gift_received'
  | 'money_received'
  | 'market_order'
  | 'market_sold'
  | 'market_shipped'
  | 'ad_submitted'
  | 'ad_approved'
  | 'ad_rejected'
  | 'donation_submitted'
  | 'donation_approved'
  | 'donation_rejected'
  | 'donation_received'
  | 'tier_updated'
  | 'transfer_approved'
  | 'transfer_rejected'
  | 'wallet_alert';

export interface NotificationItem {
  id: string;
  recipientId: string;
  actorId: string;
  actorName: string;
  type: NotificationType;
  title: string;
  body: string;
  targetSection?: AppSection;
  targetId?: string;
  read: boolean;
  createdAt?: unknown;
}

export interface FriendshipEdge {
  id: string;
  users: string[];
  requesterId: string;
  recipientId: string;
  status: 'pending' | 'accepted';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AnalyticsEventItem {
  id: string;
  userId: string;
  eventType: 'view' | 'like' | 'bookmark' | 'share' | 'poi_discover' | 'offline_save';
  targetId: string;
  category: string;
  region: string;
  latencyMs: number;
  createdAt?: unknown;
}

export interface VerificationRecord {
  uid: string;
  status: 'unverified' | 'verified' | 'needs_review';
  documentType: string;
  confidenceScore: number;
  biometricMatch: boolean;
  summary: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface NearbyPlace {
  id: string;
  displayName?: { text: string; languageCode?: string };
  formattedAddress?: string;
  location?: { latitude: number; longitude: number };
  primaryType?: string;
  primaryTypeDisplayName?: { text: string };
  rating?: number;
  userRatingCount?: number;
  googleMapsUri?: string;
}

export const ADMIN_TREASURY_TARGET_USD = 100_000_000_000_000;

export interface WalletAccount {
  uid: string;
  balanceUsd: number;
  savingsUsd?: number;
  savingsGoalUsd?: number;
  hideBalance?: boolean;
  currency: string;
  totalSentUsd: number;
  totalReceivedUsd: number;
  totalFeesPaidUsd?: number;
  totalGiftsSent: number;
  totalGiftsReceived: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WalletSendPrefill {
  mode: 'money' | 'gift';
  target?: PublicProfile | null;
  amountUsd?: number;
  note?: string;
}

export type WalletVaultKind = 'current' | 'savings';

export type WalletTransactionKind =
  | 'money'
  | 'gift'
  | 'market_payment'
  | 'topup'
  | 'donation'
  | 'vault_transfer'
  | 'admin_grant';

export type WalletTransactionStatus =
  | 'pending_admin'
  | 'pending_claim'
  | 'claimed'
  | 'rejected'
  | 'refunded';

export interface WalletTransaction {
  id: string;
  senderId: string;
  senderUsername: string;
  senderName: string;
  recipientId: string;
  recipientUsername: string;
  recipientName: string;
  kind: WalletTransactionKind;
  amountUsd: number;
  feeUsd?: number;
  netAmountUsd?: number;
  currency: string;
  fromVault?: WalletVaultKind;
  toVault?: WalletVaultKind;
  requiresApproval?: boolean;
  approvedBy?: string;
  approvedAt?: unknown;
  adminNote?: string;
  reviewerUids?: string[];
  giftId?: string;
  giftName?: string;
  giftEmoji?: string;
  listingId?: string;
  orderId?: string;
  campaignId?: string;
  note: string;
  status: WalletTransactionStatus;
  createdAt?: unknown;
  claimedAt?: unknown;
}

export type WalletAccountStatus = 'active' | 'restricted' | 'blocked' | 'banned';
export type WalletApprovalOverride = 'inherit' | 'instant' | 'always_approve';

export interface TeamWalletRights {
  canViewAllLedgers: boolean;
  canApproveTransfers: boolean;
  canManageUserWallets: boolean;
  canConfigureFees: boolean;
}

export const DEFAULT_TEAM_WALLET_RIGHTS: TeamWalletRights = {
  canViewAllLedgers: false,
  canApproveTransfers: false,
  canManageUserWallets: false,
  canConfigureFees: false,
};

export interface WalletUserPermission {
  uid: string;
  username: string;
  walletVisible: boolean;
  canTransfer: boolean;
  canUseSavings: boolean;
  accountStatus: WalletAccountStatus;
  requireApprovalOverride: WalletApprovalOverride;
  teamApproved: boolean;
  teamRights: TeamWalletRights;
  adminNote?: string;
  reviewerUids?: string[];
  updatedBy: string;
  updatedAt?: unknown;
}

export interface WalletGlobalSettings {
  id?: string;
  walletsEnabled: boolean;
  transferFeeEnabled: boolean;
  transferFeePercent: number;
  flatFeeUsd: number;
  requireAdminApprovalForTransfers: boolean;
  approvalThresholdUsd: number;
  teamAdminUids: string[];
  updatedBy?: string;
  updatedAt?: unknown;
}

export const DEFAULT_WALLET_SETTINGS: WalletGlobalSettings = {
  walletsEnabled: true,
  transferFeeEnabled: false,
  transferFeePercent: 0,
  flatFeeUsd: 0,
  requireAdminApprovalForTransfers: false,
  approvalThresholdUsd: 0,
  teamAdminUids: [],
};

export function calculateTransferFee(
  amountUsd: number,
  settings: WalletGlobalSettings,
  isPrimaryAdmin = false
): { feeUsd: number; netAmountUsd: number; totalDebitUsd: number } {
  const safeAmount = Number.isFinite(amountUsd) && amountUsd > 0 ? Number(amountUsd.toFixed(2)) : 0;
  if (isPrimaryAdmin || !settings.transferFeeEnabled || safeAmount <= 0) {
    return {
      feeUsd: 0,
      netAmountUsd: safeAmount,
      totalDebitUsd: safeAmount,
    };
  }
  const pct = Math.max(0, Math.min(25, Number(settings.transferFeePercent) || 0));
  const flat = Math.max(0, Math.min(500, Number(settings.flatFeeUsd) || 0));
  const rawFee = (safeAmount * pct) / 100 + flat;
  const feeUsd = Number(Math.max(0, rawFee).toFixed(2));
  return {
    feeUsd,
    netAmountUsd: safeAmount,
    totalDebitUsd: Number((safeAmount + feeUsd).toFixed(2)),
  };
}

export function doesTransferNeedApproval(
  amountUsd: number,
  settings: WalletGlobalSettings,
  permission: WalletUserPermission | null | undefined,
  isPrimaryAdmin = false
): boolean {
  if (isPrimaryAdmin) return false;
  if (permission?.requireApprovalOverride === 'instant') return false;
  if (permission?.requireApprovalOverride === 'always_approve') return true;
  if (!settings.requireAdminApprovalForTransfers) return false;
  const threshold = Math.max(0, Number(settings.approvalThresholdUsd) || 0);
  if (threshold <= 0) return true;
  return amountUsd > threshold;
}

export type MarketCondition = 'new' | 'like_new' | 'good' | 'vintage' | 'digital';
export type MarketDeliveryMethod = 'global_shipping' | 'local_pickup' | 'digital';

export interface MarketListing {
  id: string;
  sellerId: string;
  sellerUsername: string;
  sellerName: string;
  sellerAvatar?: string;
  sellerVerified: boolean;
  shopId?: string;
  shopName?: string;
  title: string;
  description: string;
  category: string;
  condition: MarketCondition;
  priceUsd: number;
  currency: string;
  stock: number;
  soldCount: number;
  country: string;
  locationName: string;
  settlementType: SettlementType;
  deliveryMethod: MarketDeliveryMethod;
  imageUrl?: string;
  status: 'active' | 'sold_out' | 'paused';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MarketOrder {
  id: string;
  listingId: string;
  listingTitle: string;
  listingImageUrl?: string;
  buyerId: string;
  buyerUsername: string;
  buyerName: string;
  sellerId: string;
  sellerUsername: string;
  sellerName: string;
  quantity: number;
  unitPriceUsd: number;
  totalUsd: number;
  currency: string;
  paymentMethod: 'wallet' | 'cod';
  shippingName: string;
  shippingPhone: string;
  shippingAddress: string;
  shippingCountry: string;
  shippingPostalCode: string;
  status: 'confirmed' | 'shipped' | 'delivered' | 'cancelled';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CartItem {
  listing: MarketListing;
  quantity: number;
}

export type MarketDeviceMode = 'auto' | 'mobile' | 'desktop' | 'tv';
export type MarketViewLayout = 'grid' | 'compact' | 'list';
export type MarketSortOption = 'newest' | 'sold_desc' | 'price_asc' | 'price_desc' | 'stock_desc';

export interface MarketPinnedEntry {
  kind: 'category' | 'shop' | 'listing';
  id: string;
  label: string;
  emoji?: string;
}

export interface MarketplacePrefs {
  deviceMode: MarketDeviceMode;
  viewLayout: MarketViewLayout;
  toolbarPinned: boolean;
  oneTapAdd: boolean;
  inStockOnly: boolean;
  verifiedOnly: boolean;
  codOnly: boolean;
  globalShipOnly: boolean;
  tvFocusMode: boolean;
  autoSlideHero: boolean;
}

export type AdPlacement =
  | 'status'
  | 'feed'
  | 'profile'
  | 'marketplace'
  | 'communities'
  | 'explore'
  | 'sidebar';

export type AdPromoType = 'service' | 'product' | 'offer' | 'video_ad' | 'brand';
export type AdMediaType = 'image' | 'video';
export type AdStatus = 'pending_review' | 'approved' | 'paused' | 'rejected';
export type AdvertiserRole = 'user' | 'advertiser' | 'publisher' | 'shop_owner';
export type AdCtaActionType = 'shop' | 'marketplace' | 'profile' | 'message' | 'external';

export interface AdPlacementMap {
  status: boolean;
  feed: boolean;
  profile: boolean;
  marketplace: boolean;
  communities: boolean;
  explore: boolean;
  sidebar: boolean;
}

export interface AdSettings {
  id?: string;
  enabledPlacements: AdPlacementMap;
  requireAdminApproval: boolean;
  allowVideoAds: boolean;
  allowUserPromotions: boolean;
  allowPublisherCampaigns: boolean;
  feedInsertInterval: number;
  maxAdsPerFeedPage: number;
  moderatorUids?: string[];
  updatedBy?: string;
  updatedAt?: unknown;
}

export const ADMIN_PRIMARY_EMAIL = 'sharekaroo@gmail.com';

export const DEFAULT_AD_SETTINGS: AdSettings = {
  enabledPlacements: {
    status: true,
    feed: true,
    profile: true,
    marketplace: true,
    communities: true,
    explore: true,
    sidebar: true,
  },
  requireAdminApproval: true,
  allowVideoAds: true,
  allowUserPromotions: true,
  allowPublisherCampaigns: true,
  feedInsertInterval: 3,
  maxAdsPerFeedPage: 6,
  moderatorUids: [],
};

export interface AdvertisementItem {
  id: string;
  ownerId: string;
  ownerUsername: string;
  ownerName: string;
  ownerAvatar?: string;
  ownerVerified: boolean;
  advertiserRole: AdvertiserRole;
  title: string;
  tagline?: string;
  description: string;
  promoType: AdPromoType;
  mediaType: AdMediaType;
  mediaUrl?: string;
  videoUrl?: string;
  offerCode?: string;
  discountLabel?: string;
  ctaLabel: string;
  ctaActionType: AdCtaActionType;
  targetId?: string;
  ctaUrl?: string;
  category: string;
  country: string;
  settlementType: SettlementType;
  placements: AdPlacement[];
  linkedShopId?: string;
  budgetUsd: number;
  dailyCapUsd?: number;
  status: AdStatus;
  adminNote?: string;
  impressionsCount: number;
  clicksCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StatusStoryItem {
  id: string;
  authorId: string;
  authorUsername: string;
  authorName: string;
  authorAvatar?: string;
  authorVerified: boolean;
  mediaType: 'image' | 'video' | 'text';
  caption?: string;
  mediaUrl?: string;
  videoUrl?: string;
  bgGradient?: string;
  isSponsored: boolean;
  adId?: string;
  offerCode?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  visibility: 'public';
  viewsCount: number;
  expiresAtMs: number;
  createdAt?: unknown;
}

export type DonationCampaignStatus =
  | 'pending_review'
  | 'approved'
  | 'paused'
  | 'completed'
  | 'rejected';

export type DonationUrgencyLevel = 'standard' | 'urgent' | 'emergency';

export interface DonationSettings {
  id?: string;
  donationsPageEnabled: boolean;
  requireVerifiedCreator: boolean;
  requireAdminApproval: boolean;
  allowAnonymousDonors: boolean;
  minGoalUsd: number;
  maxGoalUsd: number;
  featuredCampaignId?: string;
  platformNotice?: string;
  updatedBy?: string;
  updatedAt?: unknown;
}

export const DEFAULT_DONATION_SETTINGS: DonationSettings = {
  donationsPageEnabled: true,
  requireVerifiedCreator: true,
  requireAdminApproval: true,
  allowAnonymousDonors: true,
  minGoalUsd: 25,
  maxGoalUsd: 5000000,
  featuredCampaignId: '',
  platformNotice: '',
};

export interface DonationCampaign {
  id: string;
  ownerId: string;
  ownerUsername: string;
  ownerName: string;
  ownerAvatar?: string;
  ownerVerified: boolean;
  title: string;
  tagline?: string;
  story: string;
  category: string;
  purposeTag: string;
  coverUrl?: string;
  videoUrl?: string;
  beneficiaryName: string;
  goalUsd: number;
  raisedUsd: number;
  donorsCount: number;
  currency: string;
  country: string;
  locationName: string;
  settlementType: SettlementType;
  urgencyLevel: DonationUrgencyLevel;
  allowWalletDonations: boolean;
  allowDirectPledge: boolean;
  payoutNote?: string;
  featured: boolean;
  status: DonationCampaignStatus;
  adminNote?: string;
  deadlineMs?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DonationRecord {
  id: string;
  campaignId: string;
  campaignTitle: string;
  organizerId: string;
  organizerUsername: string;
  donorId: string;
  donorUsername: string;
  donorName: string;
  amountUsd: number;
  currency: string;
  paymentMethod: 'wallet' | 'pledge';
  transactionId?: string;
  anonymous: boolean;
  message?: string;
  thankYouReply?: string;
  status: 'completed' | 'pledged' | 'thanked';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type GovernanceTint = 'teal' | 'amber' | 'indigo' | 'emerald' | 'rose' | 'violet' | 'slate';

export interface FeatureAccessPermissions {
  canCreateDonations: boolean;
  canDonate: boolean;
  canPublishAds: boolean;
  canCreateVideoAds: boolean;
  canCreateShop: boolean;
  canSellMarketplace: boolean;
  canCreateGroups: boolean;
  canUseMultiProfile: boolean;
  badgeVisible: boolean;
  prioritySupport: boolean;
}

export interface UserClassificationDef {
  id: string;
  label: string;
  emoji: string;
  colorTint: GovernanceTint;
  description: string;
  isSystem: boolean;
  permissions: FeatureAccessPermissions;
}

export interface AdminGovernanceConfig {
  id?: string;
  classOrder: string[];
  classifications: Record<string, UserClassificationDef>;
  availableKeywords: string[];
  platformFeatures: {
    donationsModuleEnabled: boolean;
    marketplaceModuleEnabled: boolean;
    adsModuleEnabled: boolean;
    communitiesModuleEnabled: boolean;
    multiProfileModuleEnabled: boolean;
    walletGiftsModuleEnabled: boolean;
  };
  updatedBy?: string;
  updatedAt?: unknown;
}

export interface UserClassificationAssignment {
  uid: string;
  username: string;
  primaryClassId: string;
  assignedClasses: string[];
  personalityKeywords: string[];
  badgeVisible: boolean;
  publicEndorsement?: string;
  featureOverrides?: Partial<FeatureAccessPermissions>;
  assignedBy?: string;
  updatedAt?: unknown;
}

export type AppSection =
  | 'feed'
  | 'donations'
  | 'marketplace'
  | 'ads'
  | 'profiles'
  | 'wallet'
  | 'explore'
  | 'communities'
  | 'messages'
  | 'security'
  | 'analytics'
  | 'admin'
  | 'profile';
