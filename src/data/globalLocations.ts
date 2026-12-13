import { IdentityProfileType, PrivacyLevel, SettlementType } from '../types/sharekaroo';

export interface GlobalHub {
  id: string;
  name: string;
  country: string;
  continent: string;
  settlementType: SettlementType;
  lat: number;
  lng: number;
  language: string;
}

export interface GiftCatalogItem {
  id: string;
  name: string;
  emoji: string;
  priceUsd: number;
  description: string;
}

export const GLOBAL_HUBS: GlobalHub[] = [
  { id: 'tokyo', name: 'Tokyo', country: 'Japan', continent: 'Asia', settlementType: 'city', lat: 35.6762, lng: 139.6503, language: 'ja' },
  { id: 'santorini', name: 'Oia, Santorini', country: 'Greece', continent: 'Europe', settlementType: 'island', lat: 36.4618, lng: 25.3753, language: 'en' },
  { id: 'shirakawa', name: 'Shirakawa-go', country: 'Japan', continent: 'Asia', settlementType: 'village', lat: 36.2578, lng: 136.9062, language: 'ja' },
  { id: 'cape-town', name: 'Cape Town', country: 'South Africa', continent: 'Africa', settlementType: 'city', lat: -33.9249, lng: 18.4241, language: 'en' },
  { id: 'bora-bora', name: 'Vaitape, Bora Bora', country: 'French Polynesia', continent: 'Oceania', settlementType: 'island', lat: -16.5004, lng: -151.7415, language: 'fr' },
  { id: 'zanzibar', name: 'Stone Town, Zanzibar', country: 'Tanzania', continent: 'Africa', settlementType: 'island', lat: -6.1659, lng: 39.2026, language: 'sw' },
  { id: 'reykjavik', name: 'Reykjavík', country: 'Iceland', continent: 'Europe', settlementType: 'island', lat: 64.1466, lng: -21.9426, language: 'en' },
  { id: 'kerala-backwaters', name: 'Kumarakom Village', country: 'India', continent: 'Asia', settlementType: 'village', lat: 9.6175, lng: 76.4301, language: 'hi' },
  { id: 'lisbon', name: 'Lisbon', country: 'Portugal', continent: 'Europe', settlementType: 'city', lat: 38.7223, lng: -9.1393, language: 'pt' },
  { id: 'bali-ubud', name: 'Ubud, Bali', country: 'Indonesia', continent: 'Asia', settlementType: 'island', lat: -8.5069, lng: 115.2625, language: 'id' },
  { id: 'cusco-ollantaytambo', name: 'Ollantaytambo', country: 'Peru', continent: 'South America', settlementType: 'village', lat: -13.2584, lng: -72.2636, language: 'es' },
  { id: 'san-francisco', name: 'San Francisco', country: 'United States', continent: 'North America', settlementType: 'city', lat: 37.7749, lng: -122.4194, language: 'en' },
];

// Complete Global Countries & Territories Directory (196 Sovereign States & Major Territories)
export const ALL_COUNTRIES_LIST: string[] = [
  'Afghanistan', 'Albania', 'Algeria', 'Andorra', 'Angola', 'Antigua and Barbuda',
  'Argentina', 'Armenia', 'Australia', 'Austria', 'Azerbaijan', 'Bahamas',
  'Bahrain', 'Bangladesh', 'Barbados', 'Belarus', 'Belgium', 'Belize',
  'Benin', 'Bhutan', 'Bolivia', 'Bosnia and Herzegovina', 'Botswana', 'Brazil',
  'Brunei', 'Bulgaria', 'Burkina Faso', 'Burundi', 'Cabo Verde', 'Cambodia',
  'Cameroon', 'Canada', 'Central African Republic', 'Chad', 'Chile', 'China',
  'Colombia', 'Comoros', 'Congo (DRC)', 'Congo (Republic)', 'Costa Rica', "Côte d'Ivoire",
  'Croatia', 'Cuba', 'Cyprus', 'Czechia', 'Denmark', 'Djibouti',
  'Dominica', 'Dominican Republic', 'Ecuador', 'Egypt', 'El Salvador', 'Equatorial Guinea',
  'Eritrea', 'Estonia', 'Eswatini', 'Ethiopia', 'Fiji', 'Finland',
  'France', 'French Polynesia', 'Gabon', 'Gambia', 'Georgia', 'Germany',
  'Ghana', 'Greece', 'Greenland', 'Grenada', 'Guatemala', 'Guinea',
  'Guinea-Bissau', 'Guyana', 'Haiti', 'Honduras', 'Hong Kong', 'Hungary',
  'Iceland', 'India', 'Indonesia', 'Iran', 'Iraq', 'Ireland',
  'Israel', 'Italy', 'Jamaica', 'Japan', 'Jordan', 'Kazakhstan',
  'Kenya', 'Kiribati', 'Kuwait', 'Kyrgyzstan', 'Laos', 'Latvia',
  'Lebanon', 'Lesotho', 'Liberia', 'Libya', 'Liechtenstein', 'Lithuania',
  'Luxembourg', 'Madagascar', 'Malawi', 'Malaysia', 'Maldives', 'Mali',
  'Malta', 'Marshall Islands', 'Mauritania', 'Mauritius', 'Mexico', 'Micronesia',
  'Moldova', 'Monaco', 'Mongolia', 'Montenegro', 'Morocco', 'Mozambique',
  'Myanmar', 'Namibia', 'Nauru', 'Nepal', 'Netherlands', 'New Zealand',
  'Nicaragua', 'Niger', 'Nigeria', 'North Korea', 'North Macedonia', 'Norway',
  'Oman', 'Pakistan', 'Palau', 'Palestine', 'Panama', 'Papua New Guinea',
  'Paraguay', 'Peru', 'Philippines', 'Poland', 'Portugal', 'Puerto Rico',
  'Qatar', 'Romania', 'Russia', 'Rwanda', 'Saint Kitts and Nevis', 'Saint Lucia',
  'Saint Vincent and the Grenadines', 'Samoa', 'San Marino', 'Sao Tome and Principe',
  'Saudi Arabia', 'Senegal', 'Serbia', 'Seychelles', 'Sierra Leone', 'Singapore',
  'Slovakia', 'Slovenia', 'Solomon Islands', 'Somalia', 'South Africa', 'South Korea',
  'South Sudan', 'Spain', 'Sri Lanka', 'Sudan', 'Suriname', 'Sweden',
  'Switzerland', 'Syria', 'Taiwan', 'Tajikistan', 'Tanzania', 'Thailand',
  'Timor-Leste', 'Togo', 'Tonga', 'Trinidad and Tobago', 'Tunisia', 'Turkey',
  'Turkmenistan', 'Tuvalu', 'Uganda', 'Ukraine', 'United Arab Emirates', 'United Kingdom',
  'United States', 'Uruguay', 'Uzbekistan', 'Vanuatu', 'Vatican City', 'Venezuela',
  'Vietnam', 'Yemen', 'Zambia', 'Zimbabwe',
];

export const GLOBAL_COUNTRIES: string[] = ['Global', ...ALL_COUNTRIES_LIST];

import {
  convertCurrencyToUsd,
  convertUsdToCurrency,
  CURRENCIES,
  CURRENCY_MAP,
  CurrencyOption,
  DEFAULT_FEATURED_CURRENCIES,
  formatMoney,
  POPULAR_CURRENCY_CODES,
} from './currencies';

export {
  convertCurrencyToUsd,
  convertUsdToCurrency,
  CURRENCIES,
  CURRENCY_MAP,
  DEFAULT_FEATURED_CURRENCIES,
  formatMoney,
  POPULAR_CURRENCY_CODES,
};
export type { CurrencyOption };

export const GIFT_CATALOG: GiftCatalogItem[] = [
  { id: 'coffee', name: 'Artisan Coffee', emoji: '☕', priceUsd: 5, description: 'Brighten a creator or friend’s day' },
  { id: 'bouquet', name: 'Global Bouquet', emoji: '💐', priceUsd: 10, description: 'Celebrate milestones across borders' },
  { id: 'lantern', name: 'Golden Lantern', emoji: '🏮', priceUsd: 15, description: 'Warm wishes from afar' },
  { id: 'pearl', name: 'Island Pearl', emoji: '🫧', priceUsd: 25, description: 'Rare coastal appreciation gift' },
  { id: 'crown', name: 'Creator Crown', emoji: '👑', priceUsd: 50, description: 'Highlight standout community stories' },
  { id: 'compass', name: 'Explorer Compass', emoji: '🧭', priceUsd: 75, description: 'Support remote expeditions' },
  { id: 'trophy', name: 'Heritage Trophy', emoji: '🏆', priceUsd: 100, description: 'Recognize exceptional craft' },
  { id: 'beacon', name: 'Global Beacon', emoji: '🌍', priceUsd: 150, description: 'Premier ShareKaroo sponsorship' },
];

export const MARKET_CATEGORIES: string[] = [
  'All',
  'Electronics & Tech',
  'Fashion & Apparel',
  'Home & Living',
  'Art & Crafts',
  'Vehicles & Mobility',
  'Books & Media',
  'Food & Artisanal',
  'Services & Digital',
  'Real Estate & Stays',
  'Collectibles & Gifts',
  'Health & Beauty',
  'Sports & Outdoor',
];

export const HERO_ASSET_PATHS = {
  heroBanner: '/src/assets/images/sharekaroo_hero_banner_1794940471235.jpg',
  islandGroup: '/src/assets/images/community_island_group_1794940471813.jpg',
  urbanCreators: '/src/assets/images/community_urban_creators_1794940471211.jpg',
  explorerAvatar: '/src/assets/images/avatar_global_explorer_1794940471129.jpg',
};

export const MARKET_ASSET_PATHS = {
  heroArtisan: '/src/assets/images/market_hero_artisan_1794942545412.jpg',
  camera: '/src/assets/images/market_product_camera_1794942545502.jpg',
  ceramics: '/src/assets/images/market_product_ceramics_1794942546730.jpg',
  headphones: '/src/assets/images/market_product_headphones_1794942546336.jpg',
};

export interface ProfileTypeBlueprint {
  type: IdentityProfileType;
  label: string;
  shortLabel: string;
  emoji: string;
  tagline: string;
  defaultHeadline: string;
  defaultVisibility: PrivacyLevel;
  features: string[];
  tools: string[];
}

export const PROFILE_TYPE_BLUEPRINTS: ProfileTypeBlueprint[] = [
  {
    type: 'personal',
    label: 'Personal Profile',
    shortLabel: 'Personal',
    emoji: '👤',
    tagline: 'Daily life stories, hobbies, mood updates, and close friends & family circle.',
    defaultHeadline: 'Sharing life stories across borders',
    defaultVisibility: 'public',
    features: ['Mood & Status Emoji', 'Interests Matrix', 'Friends & Family Circle', 'Feed Persona'],
    tools: ['Life Story Composer', 'Friend Circle Filter', 'Gift Wishlist', 'Local Hub Check-In'],
  },
  {
    type: 'private',
    label: 'Private Vault Profile',
    shortLabel: 'Private Vault',
    emoji: '🔐',
    tagline: 'Owner-locked stealth identity hidden from search, public directories, and GPS logs.',
    defaultHeadline: 'Encrypted Stealth Identity',
    defaultVisibility: 'private',
    features: ['Zero Public Directory Indexing', 'GPS Coordinate Redaction', 'Auto-Disappearing Posts', 'E2EE Allowlist'],
    tools: ['Stealth Alias Switch', 'Key Fingerprint Audit', 'Ephemeral Dispatch Default', 'Strict Vault Lock'],
  },
  {
    type: 'business',
    label: 'Business & Merchant',
    shortLabel: 'Business',
    emoji: '🏪',
    tagline: 'Retail merchant profile with connected Shop storefront, tax ID badge, and order desk.',
    defaultHeadline: 'Global Merchant & Local Storefront',
    defaultVisibility: 'public',
    features: ['Connected ShareKaroo Shop', 'GST / VAT / Tax Registration', 'Business Hours & CTA', 'Wallet & COD Ready'],
    tools: ['Storefront Linker', 'Order Desk DM Routing', 'Invoice Currency Preset', 'Catalog Publisher'],
  },
  {
    type: 'professional',
    label: 'Professional & Expert',
    shortLabel: 'Professional',
    emoji: '💼',
    tagline: 'Showcase skills, verified credentials, consulting rates, and client booking availability.',
    defaultHeadline: 'Independent Specialist & Consultant',
    defaultVisibility: 'public',
    features: ['Skills & Credentials Matrix', 'Consulting Rate Calculator', 'Portfolio Showcase', '1-on-1 Client Bookings'],
    tools: ['Hourly Rate Card', 'Client Booking Switch', 'Encrypted Proposal DMs', 'Portfolio Verifier'],
  },
  {
    type: 'company_owner',
    label: 'Company Owner / HQ',
    shortLabel: 'Company HQ',
    emoji: '🏢',
    tagline: 'Founder & executive headquarters for registered companies, teams, hiring, and press.',
    defaultHeadline: 'Founder & Managing Director',
    defaultVisibility: 'public',
    features: ['Incorporation Registry', 'Team Size & Stage', 'Corporate Storefront Link', 'Hiring & Investor Desk'],
    tools: ['Enterprise HQ Card', 'Hiring Status Toggle', 'Corporate Shop Sync', 'Press & Investor Inbox'],
  },
  {
    type: 'job',
    label: 'Job & Career Profile',
    shortLabel: 'Jobs & Career',
    emoji: '🎯',
    tagline: 'International career profile for candidates & recruiters with salary range and relocation.',
    defaultHeadline: 'Open to Global Remote & Hybrid Opportunities',
    defaultVisibility: 'public',
    features: ['Open-to-Work / Hiring Switch', 'Salary Range in Local Currency', 'Remote / Hybrid / Onsite', 'Visa & Relocation'],
    tools: ['Global Salary Band', 'Notice Period Badge', 'Executive Resume Summary', 'Direct Interview DM'],
  },
  {
    type: 'creator',
    label: 'Creator & Public Figure',
    shortLabel: 'Creator',
    emoji: '✨',
    tagline: 'Publish media, set supporter gift goals, offer subscriber perks, and open sponsorships.',
    defaultHeadline: 'Global Creator & Cultural Storyteller',
    defaultVisibility: 'public',
    features: ['Supporter Gift Goal', 'Subscriber Perks', 'Publishing Schedule', 'Brand Sponsorship Desk'],
    tools: ['Media Kit Card', 'Gift Tip Tracker', 'Subscriber Dispatch Badge', 'Sponsor Inquiry Toggle'],
  },
];

export const SHOP_EMOJI_OPTIONS = ['🏪', '🛍️', '🎨', '📱', '👗', '☕', '🌿', '📚', '💎', '🏺', '🚲', '🎧'];

export const SHOP_BANNER_PRESETS = [
  { label: 'Artisan Studio', url: MARKET_ASSET_PATHS.heroArtisan },
  { label: 'Global Horizon', url: HERO_ASSET_PATHS.heroBanner },
  { label: 'Island Collective', url: HERO_ASSET_PATHS.islandGroup },
  { label: 'Urban Makers', url: HERO_ASSET_PATHS.urbanCreators },
];
