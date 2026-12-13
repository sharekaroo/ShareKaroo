import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  Flag,
  Gift,
  Heart,
  LayoutGrid,
  List,
  Lock,
  Maximize2,
  Minimize2,
  Minus,
  Package,
  Pause,
  Play,
  Pin,
  Plus,
  RotateCcw,
  Scale,
  Search,
  Share2,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Store,
  Trash2,
  Truck,
  Upload,
  Users,
  UserX,
  X,
} from 'lucide-react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  increment,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { compressImageToDataUrl } from '../lib/imageUtils';
import { detectUserCountryAndCurrency } from '../lib/geoCurrency';
import { formatPresence, getTimestampMillis } from '../lib/presence';
import {
  maskAddressPreview,
  maskPhonePreview,
  textMatchesMutedKeywords,
  useAppSafetySettings,
  useSafetyReports,
} from '../lib/safety';
import {
  ALL_COUNTRIES_LIST,
  convertCurrencyToUsd,
  convertUsdToCurrency,
  formatMoney,
  HERO_ASSET_PATHS,
  MARKET_ASSET_PATHS,
  MARKET_CATEGORIES,
  SHOP_BANNER_PRESETS,
} from '../data/globalLocations';
import {
  AdvertisementItem,
  CartItem,
  MarketCondition,
  MarketDeliveryMethod,
  MarketListing,
  MarketOrder,
  MarketplacePrefs,
  MarketPinnedEntry,
  MarketSortOption,
  PublicProfile,
  SettlementType,
  ShopStore,
  VALIDATION_LIMITS,
  WalletAccount,
} from '../types/sharekaroo';
import { t } from '../i18n/translations';
import { CurrencySelector } from './CurrencySelector';
import { ShopStudioModal } from './ShopStudioModal';
import { SponsoredAdCard } from './SponsoredAdCard';
import {
  MarketplaceCompareModal,
  MarketplaceDropdown,
  MarketplaceFilterSlidebar,
  MarketplacePinMenu,
  MarketplaceSlideMenu,
  MarketplaceThreeDotMenu,
  ThreeDotAction,
} from './MarketplaceControls';

interface MarketplaceViewProps {
  profile: PublicProfile | null;
  directoryProfiles: PublicProfile[];
  listings: MarketListing[];
  orders: MarketOrder[];
  shops?: ShopStore[];
  followedShopIds?: string[];
  blockedUidSet?: Set<string>;
  onToggleBlockUser?: (target: PublicProfile) => void;
  initialShopId?: string | null;
  onClearInitialShop?: () => void;
  onShopFollowChange?: (shopId: string, followed: boolean) => void;
  marketplaceAds?: AdvertisementItem[];
  allowMarketplaceAds?: boolean;
  onAdImpression?: (ad: AdvertisementItem) => void;
  onAdCtaClick?: (ad: AdvertisementItem) => void;
  onOpenAdsStudio?: () => void;
  wallet: WalletAccount | null;
  preferredCurrency: string;
  onChangeCurrency?: (code: string) => void;
  theaterMode?: boolean;
  onToggleTheaterMode?: () => void;
  language: string;
  isOnline: boolean;
  nowMs: number;
  onVisitProfile: (target: PublicProfile) => void;
  onOpenMessage: (target: PublicProfile) => void;
  onOpenSendGift: (target: PublicProfile) => void;
  onRequireAuth: () => void;
}

const CATEGORY_EMOJIS: Record<string, string> = {
  All: '🛍️',
  'Electronics & Tech': '📱',
  'Fashion & Apparel': '👗',
  'Home & Living': '🪴',
  'Art & Crafts': '🎨',
  'Vehicles & Mobility': '🚲',
  'Books & Media': '📚',
  'Food & Artisanal': '🍯',
  'Services & Digital': '💻',
  'Real Estate & Stays': '🏡',
  'Collectibles & Gifts': '🎁',
  'Health & Beauty': '✨',
  'Sports & Outdoor': '⛰️',
};

const PRESET_PRODUCT_IMAGES = [
  { label: 'Studio Camera', url: MARKET_ASSET_PATHS.camera },
  { label: 'Artisan Ceramics', url: MARKET_ASSET_PATHS.ceramics },
  { label: 'Studio Headphones', url: MARKET_ASSET_PATHS.headphones },
  { label: 'Curated Gallery', url: MARKET_ASSET_PATHS.heroArtisan },
];

const DEFAULT_PREFS: MarketplacePrefs = {
  deviceMode: 'auto',
  viewLayout: 'grid',
  toolbarPinned: true,
  oneTapAdd: false,
  inStockOnly: false,
  verifiedOnly: false,
  codOnly: false,
  globalShipOnly: false,
  tvFocusMode: false,
  autoSlideHero: true,
};

function readStorageJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export const MarketplaceView: React.FC<MarketplaceViewProps> = ({
  profile,
  directoryProfiles,
  listings,
  orders,
  shops = [],
  followedShopIds = [],
  blockedUidSet,
  onToggleBlockUser,
  initialShopId = null,
  onClearInitialShop,
  onShopFollowChange,
  marketplaceAds = [],
  allowMarketplaceAds = true,
  onAdImpression,
  onAdCtaClick,
  onOpenAdsStudio,
  wallet,
  preferredCurrency,
  onChangeCurrency,
  theaterMode = false,
  onToggleTheaterMode,
  language,
  isOnline,
  nowMs,
  onVisitProfile,
  onOpenMessage,
  onOpenSendGift,
  onRequireAuth,
}) => {
  const storageSuffix = profile?.uid || 'guest';
  const detectedGeo = useMemo(() => detectUserCountryAndCurrency(), []);
  const { safetySettings } = useAppSafetySettings(profile?.uid);
  const { submitReport, hasReported } = useSafetyReports(profile?.uid);
  const [revealedOrderIds, setRevealedOrderIds] = useState<Record<string, boolean>>({});

  const [subView, setSubView] = useState<'browse' | 'shops' | 'saved' | 'orders'>('browse');
  const [selectedShopId, setSelectedShopId] = useState<string | null>(null);
  const [shopSearch, setShopSearch] = useState('');
  const [shopCatalogSearch, setShopCatalogSearch] = useState('');
  const [shopModalOpen, setShopModalOpen] = useState(false);
  const [editingShop, setEditingShop] = useState<ShopStore | null>(null);
  const [confirmDeleteShopId, setConfirmDeleteShopId] = useState<string | null>(null);
  const [confirmDeleteListingId, setConfirmDeleteListingId] = useState<string | null>(null);

  // Filters & Sliders
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [countryFilter, setCountryFilter] = useState('Global');
  const [conditionFilter, setConditionFilter] = useState<'all' | MarketCondition>('all');
  const [deliveryFilter, setDeliveryFilter] = useState<'all' | MarketDeliveryMethod>('all');
  const [settlementFilter, setSettlementFilter] = useState<'all' | SettlementType>('all');
  const [sortBy, setSortBy] = useState<MarketSortOption>('newest');

  const maxCatalogPriceUsd = useMemo(() => {
    const peak = listings.reduce((m, l) => Math.max(m, Number(l.priceUsd) || 0), 0);
    return Math.max(250, Math.ceil(peak / 50) * 50);
  }, [listings]);

  const [priceRange, setPriceRange] = useState<[number, number]>([0, 5000]);
  const [priceCeilingInitialized, setPriceCeilingInitialized] = useState(false);
  const [minStock, setMinStock] = useState(0);

  useEffect(() => {
    if (!priceCeilingInitialized && maxCatalogPriceUsd > 0) {
      setPriceRange([0, maxCatalogPriceUsd]);
      setPriceCeilingInitialized(true);
    } else if (priceRange[1] > maxCatalogPriceUsd && priceRange[0] === 0) {
      setPriceRange([0, maxCatalogPriceUsd]);
    }
  }, [maxCatalogPriceUsd, priceCeilingInitialized, priceRange]);

  // Persistent User Marketplace Tools & Preferences (Wishlist, Pins, Compare, Recently Viewed, Device Mode)
  const [prefs, setPrefs] = useState<MarketplacePrefs>(() => ({
    ...DEFAULT_PREFS,
    ...readStorageJson<Partial<MarketplacePrefs>>(`sk_market_prefs_${storageSuffix}`, {}),
  }));
  const [wishlistIds, setWishlistIds] = useState<string[]>(() =>
    readStorageJson<string[]>(`sk_market_wishlist_${storageSuffix}`, [])
  );
  const [pinnedItems, setPinnedItems] = useState<MarketPinnedEntry[]>(() =>
    readStorageJson<MarketPinnedEntry[]>(`sk_market_pins_${storageSuffix}`, [])
  );
  const [recentIds, setRecentIds] = useState<string[]>(() =>
    readStorageJson<string[]>(`sk_market_recent_${storageSuffix}`, [])
  );
  const [compareIds, setCompareIds] = useState<string[]>([]);

  useEffect(() => {
    setPrefs({
      ...DEFAULT_PREFS,
      ...readStorageJson<Partial<MarketplacePrefs>>(`sk_market_prefs_${storageSuffix}`, {}),
    });
    setWishlistIds(readStorageJson<string[]>(`sk_market_wishlist_${storageSuffix}`, []));
    setPinnedItems(readStorageJson<MarketPinnedEntry[]>(`sk_market_pins_${storageSuffix}`, []));
    setRecentIds(readStorageJson<string[]>(`sk_market_recent_${storageSuffix}`, []));
  }, [storageSuffix]);

  const updatePrefs = (patch: Partial<MarketplacePrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(`sk_market_prefs_${storageSuffix}`, JSON.stringify(next));
      } catch {
        // ignore storage quota
      }
      return next;
    });
  };

  useEffect(() => {
    try {
      localStorage.setItem(`sk_market_wishlist_${storageSuffix}`, JSON.stringify(wishlistIds));
    } catch {
      // ignore
    }
  }, [wishlistIds, storageSuffix]);

  useEffect(() => {
    try {
      localStorage.setItem(`sk_market_pins_${storageSuffix}`, JSON.stringify(pinnedItems));
    } catch {
      // ignore
    }
  }, [pinnedItems, storageSuffix]);

  useEffect(() => {
    try {
      localStorage.setItem(`sk_market_recent_${storageSuffix}`, JSON.stringify(recentIds));
    } catch {
      // ignore
    }
  }, [recentIds, storageSuffix]);

  // Drawers & Modals
  const [slideMenuOpen, setSlideMenuOpen] = useState(false);
  const [filterSlidebarOpen, setFilterSlidebarOpen] = useState(false);
  const [compareModalOpen, setCompareModalOpen] = useState(false);
  const [selectedListing, setSelectedListing] = useState<MarketListing | null>(null);
  const [pdpQuantity, setPdpQuantity] = useState(1);
  const [sellModalOpen, setSellModalOpen] = useState(false);
  const [editingListing, setEditingListing] = useState<MarketListing | null>(null);
  const [cartOpen, setCartOpen] = useState(false);

  // Hero Carousel Slider
  const [heroSlideIndex, setHeroSlideIndex] = useState(0);
  const categorySliderRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Shopping Cart State
  const [cart, setCart] = useState<CartItem[]>([]);
  const [checkoutMethod, setCheckoutMethod] = useState<'wallet' | 'cod'>('wallet');
  const [shippingName, setShippingName] = useState(profile?.displayName || '');
  const [shippingPhone, setShippingPhone] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [shippingCountry, setShippingCountry] = useState(profile?.country || detectedGeo.country);
  const [shippingPostal, setShippingPostal] = useState('');
  const [checkingOut, setCheckingOut] = useState(false);
  const [marketMsg, setMarketMsg] = useState<string | null>(null);
  const [sellError, setSellError] = useState<string | null>(null);
  const [cartError, setCartError] = useState<string | null>(null);
  const syncedProfileUidRef = useRef<string | null>(null);

  // Sell / Edit Form State
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState(MARKET_CATEGORIES[1]);
  const [condition, setCondition] = useState<MarketCondition>('new');
  const [priceUsdInput, setPriceUsdInput] = useState('45');
  const [stockInput, setStockInput] = useState('5');
  const [deliveryMethod, setDeliveryMethod] = useState<MarketDeliveryMethod>('global_shipping');
  const [itemCountry, setItemCountry] = useState(profile?.country || detectedGeo.country);
  const [itemLocation, setItemLocation] = useState(profile?.cityOrVillage || 'Global Hub');
  const [itemSettlement, setItemSettlement] = useState<SettlementType>(profile?.settlementType || 'city');
  const [imageUrl, setImageUrl] = useState<string>(MARKET_ASSET_PATHS.ceramics);
  const [selectedShopForListing, setSelectedShopForListing] = useState<string>('');
  const [listingStatusInput, setListingStatusInput] = useState<'active' | 'paused'>('active');
  const [creatingListing, setCreatingListing] = useState(false);

  // Sync defaults once when profile authenticates
  useEffect(() => {
    if (!profile) {
      syncedProfileUidRef.current = null;
      return;
    }
    if (syncedProfileUidRef.current === profile.uid) return;
    syncedProfileUidRef.current = profile.uid;
    setShippingName((prev) => prev || profile.displayName);
    setShippingCountry(profile.country || detectedGeo.country);
    setItemCountry(profile.country || detectedGeo.country);
    setItemLocation(profile.cityOrVillage || 'Global Hub');
    setItemSettlement(profile.settlementType || 'city');
  }, [profile, detectedGeo.country]);

  // Open specific shop or Shops directory if routed from Profile / 7-Profile Hub
  useEffect(() => {
    if (!initialShopId) return;
    setSubView('shops');
    setSelectedShopId(initialShopId === 'all' ? null : initialShopId);
    onClearInitialShop?.();
  }, [initialShopId, onClearInitialShop]);

  // Keyboard "/" quick search focus (universal desktop/TV keyboard support)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        document.activeElement?.tagName !== 'SELECT'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const myShops = useMemo(
    () => shops.filter((s) => s.ownerId === profile?.uid),
    [shops, profile?.uid]
  );

  const visibleShops = useMemo(() => {
    const q = shopSearch.trim().toLowerCase();
    return shops.filter((s) => {
      if (blockedUidSet?.has(s.ownerId) && s.ownerId !== profile?.uid) return false;
      if (s.status !== 'active' && s.ownerId !== profile?.uid) return false;
      if (safetySettings.verifiedSellersOnly && !s.ownerVerified && s.ownerId !== profile?.uid) return false;
      if (!q) return true;
      return `${s.name} ${s.slug} ${s.category} ${s.country} ${s.cityOrVillage} ${s.ownerName}`
        .toLowerCase()
        .includes(q);
    });
  }, [shops, shopSearch, profile?.uid, blockedUidSet, safetySettings.verifiedSellersOnly]);

  const activeShop = useMemo(
    () => (selectedShopId ? shops.find((s) => s.id === selectedShopId) || null : null),
    [shops, selectedShopId]
  );

  const activeShopListings = useMemo(() => {
    if (!activeShop) return [];
    const q = shopCatalogSearch.trim().toLowerCase();
    return listings.filter((l) => {
      if (l.shopId !== activeShop.id) return false;
      if (blockedUidSet?.has(l.sellerId) && l.sellerId !== profile?.uid) return false;
      if (l.status !== 'active' && l.sellerId !== profile?.uid) return false;
      if (q && !`${l.title} ${l.category} ${l.description}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [listings, activeShop, profile?.uid, shopCatalogSearch, blockedUidSet]);

  const filteredListings = useMemo(() => {
    const qLower = searchQuery.trim().toLowerCase();
    const minP = Math.min(priceRange[0], priceRange[1]);
    const maxP = Math.max(priceRange[0], priceRange[1]);

    const list = listings.filter((item) => {
      if (blockedUidSet?.has(item.sellerId) && item.sellerId !== profile?.uid) return false;
      if (item.status !== 'active' && item.sellerId !== profile?.uid) return false;
      if (safetySettings.verifiedSellersOnly && !item.sellerVerified && item.sellerId !== profile?.uid) {
        return false;
      }
      if (
        safetySettings.mutedKeywords.length > 0 &&
        item.sellerId !== profile?.uid &&
        textMatchesMutedKeywords(
          `${item.title} ${item.description} ${item.category}`,
          safetySettings.mutedKeywords
        )
      ) {
        return false;
      }
      if (categoryFilter !== 'All' && item.category !== categoryFilter) return false;
      if (countryFilter !== 'Global' && item.country !== countryFilter) return false;
      if (conditionFilter !== 'all' && item.condition !== conditionFilter) return false;
      if (deliveryFilter !== 'all' && item.deliveryMethod !== deliveryFilter) return false;
      if (settlementFilter !== 'all' && item.settlementType !== settlementFilter) return false;
      if (prefs.inStockOnly && item.stock <= 0) return false;
      if (prefs.verifiedOnly && !item.sellerVerified) return false;
      if (prefs.globalShipOnly && item.deliveryMethod !== 'global_shipping') return false;
      if (minStock > 0 && item.stock < minStock) return false;
      if (item.priceUsd < minP || item.priceUsd > maxP) return false;

      if (qLower) {
        const hay = `${item.title} ${item.description} ${item.category} ${item.locationName} ${item.country} ${item.sellerName} ${item.shopName || ''}`.toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'price_asc') return a.priceUsd - b.priceUsd;
      if (sortBy === 'price_desc') return b.priceUsd - a.priceUsd;
      if (sortBy === 'sold_desc') return (b.soldCount || 0) - (a.soldCount || 0);
      if (sortBy === 'stock_desc') return (b.stock || 0) - (a.stock || 0);
      return getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt);
    });
  }, [
    listings,
    profile?.uid,
    blockedUidSet,
    safetySettings.verifiedSellersOnly,
    safetySettings.mutedKeywords,
    categoryFilter,
    countryFilter,
    conditionFilter,
    deliveryFilter,
    settlementFilter,
    prefs.inStockOnly,
    prefs.verifiedOnly,
    prefs.globalShipOnly,
    minStock,
    priceRange,
    searchQuery,
    sortBy,
  ]);

  const activeFilterCount = useMemo(() => {
    let n = 0;
    if (categoryFilter !== 'All') n++;
    if (countryFilter !== 'Global') n++;
    if (conditionFilter !== 'all') n++;
    if (deliveryFilter !== 'all') n++;
    if (settlementFilter !== 'all') n++;
    if (minStock > 0) n++;
    if (priceRange[0] > 0 || priceRange[1] < maxCatalogPriceUsd) n++;
    if (prefs.inStockOnly) n++;
    if (prefs.verifiedOnly) n++;
    if (prefs.globalShipOnly) n++;
    return n;
  }, [
    categoryFilter,
    countryFilter,
    conditionFilter,
    deliveryFilter,
    settlementFilter,
    minStock,
    priceRange,
    maxCatalogPriceUsd,
    prefs.inStockOnly,
    prefs.verifiedOnly,
    prefs.globalShipOnly,
  ]);

  const resetAllFilters = () => {
    setSearchQuery('');
    setCategoryFilter('All');
    setCountryFilter('Global');
    setConditionFilter('all');
    setDeliveryFilter('all');
    setSettlementFilter('all');
    setMinStock(0);
    setPriceRange([0, maxCatalogPriceUsd]);
    setSortBy('newest');
    updatePrefs({
      inStockOnly: false,
      verifiedOnly: false,
      globalShipOnly: false,
    });
  };

  const wishlistListings = useMemo(
    () => listings.filter((l) => wishlistIds.includes(l.id)),
    [listings, wishlistIds]
  );

  const recentListings = useMemo(
    () =>
      recentIds
        .map((id) => listings.find((l) => l.id === id))
        .filter((l): l is MarketListing => Boolean(l)),
    [recentIds, listings]
  );

  const compareListings = useMemo(
    () =>
      compareIds
        .map((id) => listings.find((l) => l.id === id))
        .filter((l): l is MarketListing => Boolean(l)),
    [compareIds, listings]
  );

  const openProductDetail = (listing: MarketListing) => {
    setSelectedListing(listing);
    setPdpQuantity(1);
    setRecentIds((prev) => [listing.id, ...prev.filter((id) => id !== listing.id)].slice(0, 8));
  };

  // Hero Slides (Main Commerce Banner + Spotlight Shops & Products)
  const heroSlides = useMemo(() => {
    const slides: Array<{
      id: string;
      eyebrow: string;
      title: string;
      subtitle: string;
      imageUrl: string;
      actionLabel?: string;
      onAction?: () => void;
    }> = [
      {
        id: 'flagship',
        eyebrow: 'Global Commerce · Branded Shops · Wallet Escrow or COD',
        title: 'ShareKaroo Marketplace & Shops',
        subtitle: 'Buy and sell across cities, islands, and villages with multi-currency checkout and verified storefronts.',
        imageUrl: MARKET_ASSET_PATHS.heroArtisan,
      },
    ];

    const spotlightShops = shops.filter((s) => s.status === 'active').slice(0, 2);
    for (const sp of spotlightShops) {
      slides.push({
        id: `shop_${sp.id}`,
        eyebrow: `${sp.emoji} Featured Storefront · ${sp.cityOrVillage}, ${sp.country}`,
        title: sp.name,
        subtitle: sp.tagline || sp.description,
        imageUrl: sp.bannerUrl || SHOP_BANNER_PRESETS[0].url,
        actionLabel: 'Visit Storefront',
        onAction: () => {
          setSelectedShopId(sp.id);
          setSubView('shops');
        },
      });
    }

    const spotlightItems = listings.filter((l) => l.status === 'active' && l.stock > 0).slice(0, 2);
    for (const item of spotlightItems) {
      slides.push({
        id: `item_${item.id}`,
        eyebrow: `Spotlight · ${item.category} · ${formatMoney(item.priceUsd, preferredCurrency)}`,
        title: item.title,
        subtitle: `${item.locationName}, ${item.country} · Sold by @${item.sellerUsername}`,
        imageUrl: item.imageUrl || MARKET_ASSET_PATHS.ceramics,
        actionLabel: 'Inspect Listing',
        onAction: () => openProductDetail(item),
      });
    }

    return slides;
  }, [shops, listings, preferredCurrency]);

  useEffect(() => {
    if (heroSlideIndex >= heroSlides.length) {
      setHeroSlideIndex(0);
    }
  }, [heroSlides.length, heroSlideIndex]);

  useEffect(() => {
    if (!prefs.autoSlideHero || heroSlides.length <= 1) return;
    const id = window.setInterval(() => {
      setHeroSlideIndex((prev) => (prev + 1) % heroSlides.length);
    }, 6000);
    return () => window.clearInterval(id);
  }, [prefs.autoSlideHero, heroSlides.length]);

  const myPurchases = useMemo(
    () =>
      orders
        .filter((o) => o.buyerId === profile?.uid)
        .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt)),
    [orders, profile?.uid]
  );

  const mySales = useMemo(
    () =>
      orders
        .filter((o) => o.sellerId === profile?.uid)
        .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt)),
    [orders, profile?.uid]
  );

  const myListings = useMemo(
    () => listings.filter((l) => l.sellerId === profile?.uid),
    [listings, profile?.uid]
  );

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const cartSubtotalUsd = cart.reduce((sum, item) => sum + item.listing.priceUsd * item.quantity, 0);

  const toggleWishlist = (listing: MarketListing) => {
    setWishlistIds((prev) => {
      const exists = prev.includes(listing.id);
      setMarketMsg(
        exists
          ? `Removed "${listing.title}" from Saved Wishlist.`
          : `Saved "${listing.title}" to Wishlist.`
      );
      return exists ? prev.filter((id) => id !== listing.id) : [listing.id, ...prev];
    });
  };

  const toggleCompare = (listing: MarketListing) => {
    setCompareIds((prev) => {
      if (prev.includes(listing.id)) {
        return prev.filter((id) => id !== listing.id);
      }
      if (prev.length >= 3) {
        setMarketMsg('Compare holds up to 3 listings at once. Remove one to add another.');
        return prev;
      }
      setMarketMsg(`Added "${listing.title}" to Compare (${prev.length + 1}/3).`);
      return [...prev, listing.id];
    });
  };

  const isPinned = (kind: MarketPinnedEntry['kind'], id: string) =>
    pinnedItems.some((p) => p.kind === kind && p.id === id);

  const togglePinEntry = (entry: MarketPinnedEntry) => {
    setPinnedItems((prev) => {
      const exists = prev.some((p) => p.kind === entry.kind && p.id === entry.id);
      if (exists) {
        setMarketMsg(`Unpinned "${entry.label}" from your Pin Bar.`);
        return prev.filter((p) => !(p.kind === entry.kind && p.id === entry.id));
      }
      setMarketMsg(`Pinned "${entry.label}" to your top Pin Bar.`);
      return [entry, ...prev].slice(0, 12);
    });
  };

  const handleSelectPinned = (entry: MarketPinnedEntry) => {
    if (entry.kind === 'category') {
      setCategoryFilter(entry.id);
      setSubView('browse');
      setSelectedShopId(null);
    } else if (entry.kind === 'shop') {
      setSelectedShopId(entry.id);
      setSubView('shops');
    } else if (entry.kind === 'listing') {
      const found = listings.find((l) => l.id === entry.id);
      if (found) {
        openProductDetail(found);
      } else {
        setMarketMsg(`Listing "${entry.label}" is no longer available.`);
      }
    }
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setMarketMsg(`${label} copied to clipboard.`);
    } catch {
      setMarketMsg(`${label}: ${text}`);
    }
  };

  const openCreateListingModal = (preselectedShopId = '') => {
    if (!profile) {
      onRequireAuth();
      return;
    }
    setEditingListing(null);
    setTitle('');
    setDescription('');
    setCategory(MARKET_CATEGORIES[1]);
    setCondition('new');
    const starterLocal = Number(convertUsdToCurrency(45, preferredCurrency).toFixed(2));
    setPriceUsdInput(String(starterLocal));
    setStockInput('5');
    setDeliveryMethod('global_shipping');
    setItemCountry(profile.country || detectedGeo.country);
    setItemLocation(profile.cityOrVillage || 'Global Hub');
    setItemSettlement(profile.settlementType || 'city');
    setImageUrl(MARKET_ASSET_PATHS.ceramics);
    setSelectedShopForListing(preselectedShopId);
    setListingStatusInput('active');
    setSellError(null);
    setSellModalOpen(true);
  };

  const openEditListingModal = (listing: MarketListing) => {
    if (!profile || listing.sellerId !== profile.uid) return;
    setEditingListing(listing);
    setTitle(listing.title);
    setDescription(listing.description);
    setCategory(listing.category);
    setCondition(listing.condition);
    const localVal = Number(convertUsdToCurrency(listing.priceUsd, preferredCurrency).toFixed(2));
    setPriceUsdInput(String(localVal));
    setStockInput(String(listing.stock));
    setDeliveryMethod(listing.deliveryMethod);
    setItemCountry(listing.country);
    setItemLocation(listing.locationName);
    setItemSettlement(listing.settlementType);
    setImageUrl(listing.imageUrl || MARKET_ASSET_PATHS.ceramics);
    setSelectedShopForListing(listing.shopId || '');
    setListingStatusInput(listing.status === 'paused' ? 'paused' : 'active');
    setSellError(null);
    setSellModalOpen(true);
  };

  const handleQuickRestock = async (listing: MarketListing, addQty = 5) => {
    if (!profile || listing.sellerId !== profile.uid || !isOnline) return;
    const nextStock = Math.min(10000, (listing.stock || 0) + addQty);
    try {
      await updateDoc(doc(db, 'marketListings', listing.id), {
        stock: nextStock,
        status: listing.status === 'sold_out' && nextStock > 0 ? 'active' : listing.status,
        updatedAt: serverTimestamp(),
      });
      setMarketMsg(`Restocked "${listing.title}" (+${addQty} -> ${nextStock} in stock).`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `marketListings/${listing.id}`);
    }
  };

  const addToCart = (listing: MarketListing, qty = 1, openDrawer = false) => {
    if (!profile) {
      onRequireAuth();
      return;
    }
    if (listing.sellerId === profile.uid) {
      setMarketMsg('You cannot purchase your own listing.');
      return;
    }
    if (listing.stock <= 0) return;
    setCart((prev) => {
      const maxAllowed = Math.min(100, listing.stock);
      const existing = prev.find((c) => c.listing.id === listing.id);
      if (existing) {
        return prev.map((c) =>
          c.listing.id === listing.id
            ? { ...c, quantity: Math.min(maxAllowed, c.quantity + qty) }
            : c
        );
      }
      return [...prev, { listing, quantity: Math.min(maxAllowed, qty) }];
    });
    setCartError(null);
    setMarketMsg(`Added "${listing.title}" (${qty}x) to Shopping Bag.`);
    if (openDrawer) setCartOpen(true);
  };

  const updateCartQty = (listingId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => {
          if (c.listing.id !== listingId) return c;
          const next = c.quantity + delta;
          if (next <= 0) return null;
          return { ...c, quantity: Math.min(100, c.listing.stock, next) };
        })
        .filter((c): c is CartItem => Boolean(c))
    );
  };

  const handleImageUpload = async (file: File) => {
    setSellError(null);
    try {
      const compressed = await compressImageToDataUrl(file, 480, 0.72);
      if (compressed.length > 65536) {
        setSellError('Compressed product image still exceeds storage limit. Choose a smaller photo.');
        return;
      }
      setImageUrl(compressed);
    } catch {
      setSellError('Unable to process image. Try a smaller JPEG or PNG photo.');
    }
  };

  const handleToggleFollowShop = async (shop: ShopStore) => {
    if (!profile) {
      onRequireAuth();
      return;
    }
    if (!isOnline) return;
    const isFollowing = followedShopIds.includes(shop.id);
    const followerRef = doc(db, `shops/${shop.id}/followers`, profile.uid);
    const shopRef = doc(db, 'shops', shop.id);
    try {
      if (isFollowing) {
        onShopFollowChange?.(shop.id, false);
        await deleteDoc(followerRef);
        await updateDoc(shopRef, {
          followersCount: Math.max(0, shop.followersCount - 1),
          updatedAt: serverTimestamp(),
        });
      } else {
        onShopFollowChange?.(shop.id, true);
        await setDoc(followerRef, {
          uid: profile.uid,
          createdAt: serverTimestamp(),
        });
        await updateDoc(shopRef, {
          followersCount: shop.followersCount + 1,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      onShopFollowChange?.(shop.id, isFollowing);
      handleFirestoreError(error, OperationType.WRITE, `shops/${shop.id}/followers`);
    }
  };

  const handleToggleShopStatus = async (shop: ShopStore) => {
    if (!profile || shop.ownerId !== profile.uid || !isOnline) return;
    try {
      await updateDoc(doc(db, 'shops', shop.id), {
        status: shop.status === 'active' ? 'paused' : 'active',
        updatedAt: serverTimestamp(),
      });
      setMarketMsg(
        shop.status === 'active'
          ? `${shop.emoji} ${shop.name} paused from public discovery.`
          : `${shop.emoji} ${shop.name} is now live in Global Shops!`
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `shops/${shop.id}`);
    }
  };

  const handleDeleteShop = async (shop: ShopStore) => {
    if (!profile || shop.ownerId !== profile.uid || !isOnline) return;
    try {
      await deleteDoc(doc(db, 'shops', shop.id));
      if (selectedShopId === shop.id) setSelectedShopId(null);
      setConfirmDeleteShopId(null);
      setMarketMsg(`Shop "${shop.name}" removed.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `shops/${shop.id}`);
    }
  };

  const handleDeleteListingById = async (listing: MarketListing) => {
    if (!isOnline || !profile || listing.sellerId !== profile.uid) return;
    try {
      await deleteDoc(doc(db, 'marketListings', listing.id));
      setConfirmDeleteListingId(null);
      if (listing.shopId) {
        const sSnap = await getDoc(doc(db, 'shops', listing.shopId)).catch(() => null);
        const count = Number(sSnap?.data()?.productsCount ?? 0);
        if (count > 0) {
          updateDoc(doc(db, 'shops', listing.shopId), {
            productsCount: Math.max(0, count - 1),
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
      }
      setMarketMsg(`Listing "${listing.title}" deleted.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `marketListings/${listing.id}`);
    }
  };

  const handleSaveListing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) {
      onRequireAuth();
      return;
    }
    if (!isOnline) {
      setSellError('Internet connection required to save a listing.');
      return;
    }
    const cleanTitle = title.trim();
    const cleanDesc = description.trim();
    const enteredLocalPrice = Number(priceUsdInput);
    const price = convertCurrencyToUsd(enteredLocalPrice, preferredCurrency);
    const minQty = editingListing ? 0 : 1;
    const stock = Math.max(minQty, Math.min(10000, Math.round(Number(stockInput) || 0)));

    if (cleanTitle.length < 2) {
      setSellError('Listing title must be at least 2 characters.');
      return;
    }
    if (cleanDesc.length < 4) {
      setSellError('Description must be at least 4 characters.');
      return;
    }
    if (!Number.isFinite(enteredLocalPrice) || enteredLocalPrice <= 0 || !Number.isFinite(price) || price <= 0 || price > 1000000) {
      setSellError('Price must convert to between $0.01 and $1,000,000 USD.');
      return;
    }
    if (imageUrl.length > 65536) {
      setSellError('Product image exceeds size limit. Choose a preset or smaller image.');
      return;
    }

    const linkedShop = selectedShopForListing
      ? myShops.find((s) => s.id === selectedShopForListing)
      : undefined;

    setCreatingListing(true);
    setSellError(null);
    setMarketMsg(null);
    try {
      if (editingListing) {
        const nextStatus: 'active' | 'paused' | 'sold_out' =
          listingStatusInput === 'paused'
            ? 'paused'
            : stock === 0
            ? 'sold_out'
            : 'active';

        await updateDoc(doc(db, 'marketListings', editingListing.id), {
          title: cleanTitle.slice(0, VALIDATION_LIMITS.LISTING_TITLE_MAX),
          description: cleanDesc.slice(0, VALIDATION_LIMITS.LISTING_DESC_MAX),
          category: category.slice(0, 40),
          condition,
          priceUsd: Number(price.toFixed(2)),
          currency: preferredCurrency,
          stock,
          deliveryMethod,
          imageUrl,
          shopId: linkedShop ? linkedShop.id : '',
          shopName: linkedShop ? linkedShop.name.slice(0, 64) : '',
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });

        const prevShopId = editingListing.shopId || '';
        const newShopId = linkedShop?.id || '';
        if (prevShopId !== newShopId) {
          if (prevShopId) {
            const oldSnap = await getDoc(doc(db, 'shops', prevShopId)).catch(() => null);
            const oldCount = Number(oldSnap?.data()?.productsCount ?? 0);
            if (oldCount > 0) {
              updateDoc(doc(db, 'shops', prevShopId), {
                productsCount: Math.max(0, oldCount - 1),
                updatedAt: serverTimestamp(),
              }).catch(() => {});
            }
          }
          if (newShopId) {
            updateDoc(doc(db, 'shops', newShopId), {
              productsCount: increment(1),
              updatedAt: serverTimestamp(),
            }).catch(() => {});
          }
        }

        setEditingListing(null);
        setSellModalOpen(false);
        setMarketMsg(`Updated "${cleanTitle}" successfully.`);
      } else {
        const listingRef = doc(collection(db, 'marketListings'));
        await setDoc(listingRef, {
          sellerId: profile.uid,
          sellerUsername: profile.username,
          sellerName: profile.displayName.slice(0, 64),
          sellerAvatar: profile.avatarUrl || '',
          sellerVerified: profile.verifiedIdentity,
          ...(linkedShop ? { shopId: linkedShop.id, shopName: linkedShop.name.slice(0, 64) } : {}),
          title: cleanTitle.slice(0, VALIDATION_LIMITS.LISTING_TITLE_MAX),
          description: cleanDesc.slice(0, VALIDATION_LIMITS.LISTING_DESC_MAX),
          category: category.slice(0, 40),
          condition,
          priceUsd: Number(price.toFixed(2)),
          currency: preferredCurrency,
          stock,
          soldCount: 0,
          country: (itemCountry.trim() || profile.country).slice(0, 64),
          locationName: (itemLocation.trim() || profile.cityOrVillage).slice(0, 80),
          settlementType: itemSettlement,
          deliveryMethod,
          imageUrl,
          status: 'active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (linkedShop) {
          updateDoc(doc(db, 'shops', linkedShop.id), {
            productsCount: increment(1),
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }

        setTitle('');
        setDescription('');
        setSellError(null);
        setSellModalOpen(false);
        setMarketMsg(
          linkedShop
            ? `Listing published live inside ${linkedShop.emoji} ${linkedShop.name}!`
            : 'Listing published live to ShareKaroo Global Marketplace.'
        );
      }
    } catch (error) {
      setSellError('Unable to save listing. Please check your fields and try again.');
      handleFirestoreError(
        error,
        editingListing ? OperationType.UPDATE : OperationType.CREATE,
        editingListing ? `marketListings/${editingListing.id}` : 'marketListings'
      );
    } finally {
      setCreatingListing(false);
    }
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !isOnline || cart.length === 0) return;

    const cleanName = (shippingName.trim() || profile.displayName).slice(0, 80);
    const cleanPhone = shippingPhone.trim();
    const cleanAddress = shippingAddress.trim();
    const cleanCountry = (shippingCountry.trim() || profile.country).slice(0, 64);
    const cleanPostal = shippingPostal.trim();

    if (cleanName.length < 1) {
      setCartError('Please enter a recipient name.');
      return;
    }
    if (cleanPhone.length < 4 || cleanPhone.length > 32) {
      setCartError('Please enter a valid phone number (4 to 32 characters).');
      return;
    }
    if (cleanAddress.length < 4 || cleanAddress.length > 240) {
      setCartError('Please enter a complete street address (at least 4 characters).');
      return;
    }
    if (cleanPostal.length < 1 || cleanPostal.length > 24) {
      setCartError('Please enter a postal/ZIP code (up to 24 characters).');
      return;
    }

    if (checkoutMethod === 'wallet') {
      if (!wallet || wallet.balanceUsd < cartSubtotalUsd) {
        setCartError(
          `Insufficient Wallet balance (${formatMoney(wallet?.balanceUsd ?? 0, preferredCurrency)} available). Top up Wallet or choose Cash on Delivery.`
        );
        return;
      }
    }

    setCheckingOut(true);
    setCartError(null);
    setMarketMsg(null);
    try {
      const verifiedItems: Array<{
        item: CartItem;
        freshStock: number;
        freshSoldCount: number;
        unitPriceUsd: number;
      }> = [];

      for (const item of cart) {
        if (item.quantity < 1 || item.quantity > 100) {
          setCartError(`Quantity for "${item.listing.title}" must be between 1 and 100.`);
          setCheckingOut(false);
          return;
        }
        const snap = await getDoc(doc(db, 'marketListings', item.listing.id));
        if (!snap.exists()) {
          setCartError(`"${item.listing.title}" is no longer available. Please remove it from your bag.`);
          setCheckingOut(false);
          return;
        }
        const liveData = snap.data() as MarketListing;
        if (liveData.status !== 'active' || liveData.stock < item.quantity) {
          setCartError(
            `"${liveData.title}" only has ${Math.max(0, liveData.stock)} unit(s) available right now.`
          );
          setCheckingOut(false);
          return;
        }
        verifiedItems.push({
          item,
          freshStock: liveData.stock,
          freshSoldCount: liveData.soldCount ?? item.listing.soldCount ?? 0,
          unitPriceUsd: liveData.priceUsd ?? item.listing.priceUsd,
        });
      }

      const verifiedSubtotal = verifiedItems.reduce(
        (sum, v) => sum + v.unitPriceUsd * v.item.quantity,
        0
      );
      if (checkoutMethod === 'wallet' && (!wallet || wallet.balanceUsd < verifiedSubtotal)) {
        setCartError(
          `Insufficient Wallet balance (${formatMoney(wallet?.balanceUsd ?? 0, preferredCurrency)} available) for updated order total ${formatMoney(verifiedSubtotal, preferredCurrency)}.`
        );
        setCheckingOut(false);
        return;
      }

      let runningWalletBalance = wallet?.balanceUsd ?? 0;
      let runningTotalSent = wallet?.totalSentUsd ?? 0;
      const shopOrderCounts: Record<string, number> = {};

      for (const { item, freshStock, freshSoldCount, unitPriceUsd } of verifiedItems) {
        const orderRef = doc(collection(db, 'marketOrders'));
        const itemTotal = Number((unitPriceUsd * item.quantity).toFixed(2));
        const safeListingTitle = item.listing.title.slice(0, VALIDATION_LIMITS.LISTING_TITLE_MAX);

        await setDoc(orderRef, {
          listingId: item.listing.id,
          listingTitle: safeListingTitle,
          listingImageUrl: item.listing.imageUrl || '',
          buyerId: profile.uid,
          buyerUsername: profile.username,
          buyerName: profile.displayName.slice(0, 64),
          sellerId: item.listing.sellerId,
          sellerUsername: item.listing.sellerUsername,
          sellerName: item.listing.sellerName.slice(0, 64),
          quantity: item.quantity,
          unitPriceUsd,
          totalUsd: itemTotal,
          currency: preferredCurrency,
          paymentMethod: checkoutMethod,
          shippingName: cleanName,
          shippingPhone: cleanPhone,
          shippingAddress: cleanAddress,
          shippingCountry: cleanCountry,
          shippingPostalCode: cleanPostal,
          status: 'confirmed',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const nextStock = Math.max(0, freshStock - item.quantity);
        await updateDoc(doc(db, 'marketListings', item.listing.id), {
          stock: nextStock,
          soldCount: freshSoldCount + item.quantity,
          status: nextStock === 0 ? 'sold_out' : 'active',
          updatedAt: serverTimestamp(),
        });

        if (item.listing.shopId) {
          shopOrderCounts[item.listing.shopId] = (shopOrderCounts[item.listing.shopId] || 0) + 1;
        }

        if (checkoutMethod === 'wallet' && wallet) {
          const txRef = doc(collection(db, 'transactions'));
          await setDoc(txRef, {
            senderId: profile.uid,
            senderUsername: profile.username,
            senderName: profile.displayName.slice(0, 64),
            recipientId: item.listing.sellerId,
            recipientUsername: item.listing.sellerUsername,
            recipientName: item.listing.sellerName.slice(0, 64),
            kind: 'market_payment',
            amountUsd: itemTotal,
            currency: preferredCurrency,
            listingId: item.listing.id,
            orderId: orderRef.id,
            note: `Marketplace order: ${item.quantity}x ${safeListingTitle}`.slice(0, 240),
            status: 'pending_claim',
            createdAt: serverTimestamp(),
          });
          runningWalletBalance = Number((runningWalletBalance - itemTotal).toFixed(2));
          runningTotalSent = Number((runningTotalSent + itemTotal).toFixed(2));
        }

        addDoc(collection(db, 'notifications'), {
          recipientId: item.listing.sellerId,
          actorId: profile.uid,
          actorName: profile.displayName.slice(0, 64),
          type: 'market_sold',
          title: `New order: ${safeListingTitle}`.slice(0, 120),
          body: `${profile.displayName} (@${profile.username}) ordered ${item.quantity} unit(s) for ${formatMoney(itemTotal, preferredCurrency)}.`.slice(0, 300),
          targetSection: 'marketplace',
          targetId: orderRef.id,
          read: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }

      for (const [shopId, count] of Object.entries(shopOrderCounts)) {
        const linkedShop = shops.find((s) => s.id === shopId);
        if (linkedShop && linkedShop.status === 'active') {
          updateDoc(doc(db, 'shops', shopId), {
            ordersCount: increment(count),
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
      }

      if (checkoutMethod === 'wallet' && wallet) {
        await updateDoc(doc(db, 'wallets', profile.uid), {
          balanceUsd: Math.max(0, runningWalletBalance),
          totalSentUsd: runningTotalSent,
          updatedAt: serverTimestamp(),
        });
      }

      setCart([]);
      setCartError(null);
      setCartOpen(false);
      setSubView('orders');
      setMarketMsg('Order confirmed! Track shipment and seller updates in Orders & Sales.');
    } catch (error) {
      setCartError('Unable to complete order right now. Please try again.');
      handleFirestoreError(error, OperationType.CREATE, 'marketOrders');
    } finally {
      setCheckingOut(false);
    }
  };

  const handleOrderStatusChange = async (
    order: MarketOrder,
    nextStatus: 'shipped' | 'delivered' | 'cancelled'
  ) => {
    if (!isOnline || !profile) return;
    try {
      await updateDoc(doc(db, 'marketOrders', order.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      if (nextStatus === 'shipped') {
        addDoc(collection(db, 'notifications'), {
          recipientId: order.buyerId,
          actorId: profile.uid,
          actorName: profile.displayName.slice(0, 64),
          type: 'market_shipped',
          title: `Order shipped: ${order.listingTitle}`.slice(0, 120),
          body: `${profile.displayName} marked your order as shipped to ${order.shippingCountry}.`.slice(0, 300),
          targetSection: 'marketplace',
          targetId: order.id,
          read: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }
      setMarketMsg(`Order for "${order.listingTitle}" marked as ${nextStatus}.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `marketOrders/${order.id}`);
    }
  };

  const resolveSellerProfile = (item: MarketListing): PublicProfile => {
    const found = directoryProfiles.find((p) => p.uid === item.sellerId);
    if (found) return found;
    return {
      uid: item.sellerId,
      username: item.sellerUsername,
      displayName: item.sellerName,
      bio: '',
      avatarUrl: item.sellerAvatar || '',
      country: item.country,
      cityOrVillage: item.locationName,
      settlementType: item.settlementType,
      language: 'en',
      verifiedIdentity: item.sellerVerified,
      privacyLevel: 'public',
      followersCount: 0,
      followingCount: 0,
      postsCount: 0,
    };
  };

  const buildListingActions = (item: MarketListing): ThreeDotAction[] => {
    const isOwner = item.sellerId === profile?.uid;
    const saved = wishlistIds.includes(item.id);
    const pinned = isPinned('listing', item.id);
    const inCompare = compareIds.includes(item.id);

    const actions: ThreeDotAction[] = [
      {
        id: 'detail',
        label: 'Inspect Details',
        icon: <Eye className="w-3.5 h-3.5" />,
        onClick: () => openProductDetail(item),
      },
      {
        id: 'wishlist',
        label: saved ? 'Remove from Wishlist' : 'Save to Wishlist',
        icon: <Heart className={`w-3.5 h-3.5 ${saved ? 'fill-rose-500 text-rose-500' : ''}`} />,
        onClick: () => toggleWishlist(item),
      },
      {
        id: 'pin',
        label: pinned ? 'Unpin from Top Bar' : 'Pin to Top Bar',
        icon: <Pin className={`w-3.5 h-3.5 ${pinned ? 'text-teal-600' : ''}`} />,
        onClick: () =>
          togglePinEntry({
            kind: 'listing',
            id: item.id,
            label: item.title,
            emoji: CATEGORY_EMOJIS[item.category] || '📦',
          }),
      },
      {
        id: 'compare',
        label: inCompare ? 'Remove from Compare' : 'Add to Compare',
        icon: <Scale className="w-3.5 h-3.5" />,
        onClick: () => toggleCompare(item),
      },
      {
        id: 'copy',
        label: 'Copy Share Details',
        icon: <Share2 className="w-3.5 h-3.5" />,
        onClick: () =>
          handleCopyText(
            `${item.title} (${formatMoney(item.priceUsd, preferredCurrency)}) by @${item.sellerUsername} on ShareKaroo`,
            'Listing details'
          ),
      },
    ];

    if (item.shopId && item.shopName) {
      actions.push({
        id: 'shop',
        label: `Visit ${item.shopName}`,
        icon: <Store className="w-3.5 h-3.5 text-teal-600" />,
        onClick: () => {
          setSelectedShopId(item.shopId || null);
          setSubView('shops');
        },
      });
    }

    if (isOwner) {
      actions.push(
        {
          id: 'edit',
          label: 'Edit Listing',
          icon: <Edit3 className="w-3.5 h-3.5 text-teal-600" />,
          onClick: () => openEditListingModal(item),
        },
        {
          id: 'restock',
          label: 'Quick +5 Restock',
          icon: <Plus className="w-3.5 h-3.5 text-emerald-600" />,
          onClick: () => handleQuickRestock(item, 5),
        },
        {
          id: 'pause',
          label: item.status === 'paused' ? 'Resume Listing' : 'Pause Listing',
          icon: item.status === 'paused' ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />,
          onClick: async () => {
            if (!isOnline) return;
            try {
              await updateDoc(doc(db, 'marketListings', item.id), {
                status: item.status === 'paused' ? 'active' : 'paused',
                updatedAt: serverTimestamp(),
              });
            } catch (err) {
              handleFirestoreError(err, OperationType.UPDATE, `marketListings/${item.id}`);
            }
          },
        },
        ...(onOpenAdsStudio
          ? [
              {
                id: 'promote',
                label: 'Promote in Ads Studio',
                icon: <Sparkles className="w-3.5 h-3.5 text-amber-500" />,
                onClick: onOpenAdsStudio,
              },
            ]
          : []),
        {
          id: 'delete',
          label: 'Delete Listing',
          icon: <Trash2 className="w-3.5 h-3.5" />,
          danger: true,
          onClick: () => setConfirmDeleteListingId(item.id),
        }
      );
    } else {
      actions.push(
        {
          id: 'message',
          label: 'Message Seller (E2EE)',
          icon: <Lock className="w-3.5 h-3.5 text-teal-600" />,
          onClick: () => onOpenMessage(resolveSellerProfile(item)),
        },
        {
          id: 'report_listing',
          label: hasReported('listing', item.id) ? 'Listing Reported' : 'Report Listing',
          icon: <Flag className="w-3.5 h-3.5 text-amber-600" />,
          onClick: () => {
            submitReport({
              targetType: 'listing',
              targetId: item.id,
              targetLabel: `${item.title} by @${item.sellerUsername}`,
              reason: 'Reported from marketplace catalog',
            });
            setMarketMsg(`Report logged for "${item.title}".`);
          },
        },
        ...(onToggleBlockUser
          ? [
              {
                id: 'block_seller',
                label: `Block @${item.sellerUsername}`,
                icon: <UserX className="w-3.5 h-3.5" />,
                danger: true,
                onClick: () => onToggleBlockUser(resolveSellerProfile(item)),
              },
            ]
          : [])
      );
    }

    return actions;
  };

  const buildShopActions = (shop: ShopStore): ThreeDotAction[] => {
    const isOwner = shop.ownerId === profile?.uid;
    const pinned = isPinned('shop', shop.id);
    const actions: ThreeDotAction[] = [
      {
        id: 'open',
        label: 'Visit Storefront',
        icon: <Store className="w-3.5 h-3.5" />,
        onClick: () => setSelectedShopId(shop.id),
      },
      {
        id: 'pin',
        label: pinned ? 'Unpin Shop' : 'Pin Shop to Top Bar',
        icon: <Pin className={`w-3.5 h-3.5 ${pinned ? 'text-teal-600' : ''}`} />,
        onClick: () =>
          togglePinEntry({
            kind: 'shop',
            id: shop.id,
            label: shop.name,
            emoji: shop.emoji || '🏪',
          }),
      },
      {
        id: 'copy',
        label: 'Copy Storefront Link',
        icon: <Copy className="w-3.5 h-3.5" />,
        onClick: () => handleCopyText(`sharekaroo.shop/${shop.slug}`, 'Storefront handle'),
      },
    ];

    if (isOwner) {
      actions.push(
        {
          id: 'add_item',
          label: 'Add Product to Shop',
          icon: <Plus className="w-3.5 h-3.5 text-teal-600" />,
          onClick: () => openCreateListingModal(shop.id),
        },
        {
          id: 'edit',
          label: 'Edit Storefront',
          icon: <Edit3 className="w-3.5 h-3.5" />,
          onClick: () => {
            setEditingShop(shop);
            setShopModalOpen(true);
          },
        },
        {
          id: 'status',
          label: shop.status === 'active' ? 'Pause Shop' : 'Reopen Shop',
          icon: shop.status === 'active' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />,
          onClick: () => handleToggleShopStatus(shop),
        }
      );
    } else {
      actions.push(
        {
          id: 'follow',
          label: followedShopIds.includes(shop.id) ? 'Unfollow Shop' : 'Follow Shop',
          icon: <Users className="w-3.5 h-3.5" />,
          onClick: () => handleToggleFollowShop(shop),
        },
        {
          id: 'report_shop',
          label: hasReported('shop', shop.id) ? 'Shop Reported' : 'Report Shop',
          icon: <Flag className="w-3.5 h-3.5 text-amber-600" />,
          onClick: () => {
            submitReport({
              targetType: 'shop',
              targetId: shop.id,
              targetLabel: `${shop.name} (@${shop.ownerUsername})`,
              reason: 'Reported from storefront menu',
            });
            setMarketMsg(`Report logged for shop "${shop.name}".`);
          },
        }
      );
    }

    return actions;
  };

  // Compute grid classes across devices & theater/TV preferences
  const catalogGridClass = useMemo(() => {
    if (prefs.viewLayout === 'list') {
      return 'grid grid-cols-1 gap-3';
    }
    if (prefs.deviceMode === 'mobile') {
      return prefs.viewLayout === 'compact'
        ? 'grid grid-cols-2 gap-3'
        : 'grid grid-cols-1 gap-4';
    }
    if (prefs.deviceMode === 'tv' || theaterMode) {
      return prefs.viewLayout === 'compact'
        ? 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4'
        : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5';
    }
    return prefs.viewLayout === 'compact'
      ? 'grid grid-cols-2 sm:grid-cols-3 gap-3.5'
      : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5';
  }, [prefs.deviceMode, prefs.viewLayout, theaterMode]);

  const tvFocusClass = prefs.tvFocusMode
    ? 'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-teal-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900'
    : 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500';

  const currentHeroSlide = heroSlides[heroSlideIndex] || heroSlides[0];

  const slideCategoriesBy = (delta: number) => {
    categorySliderRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  return (
    <div className={`space-y-5 ${prefs.tvFocusMode ? 'text-[15px]' : ''}`}>
      {/* Universal Pinnable Top Commerce Control Bar */}
      <div
        className={`${
          prefs.toolbarPinned ? 'sticky top-14 z-20' : ''
        } rounded-xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md p-2.5 flex flex-wrap items-center justify-between gap-2 shadow-xs`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {/* View & Tools Drawer Trigger */}
          <button
            type="button"
            onClick={() => setSlideMenuOpen(true)}
            aria-label="Open Marketplace View and Tools"
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[40px] whitespace-nowrap shrink-0 ${tvFocusClass}`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
            <span className="hidden sm:inline">View &amp; Tools</span>
          </button>

          {/* Compact Scrollable Primary Tabs */}
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 overflow-x-auto">
            {(
              [
                ['browse', 'Catalog', filteredListings.length, ShoppingBag],
                ['shops', 'Shops', visibleShops.length, Store],
                ['saved', 'Wishlist', wishlistListings.length, Heart],
                ['orders', 'Orders & Hub', myShops.length + myPurchases.length + mySales.length, Package],
              ] as const
            ).map(([id, label, count, Icon]) => {
              const active = subView === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setSubView(id);
                    if (id !== 'shops') setSelectedShopId(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${tvFocusClass} ${
                    active
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                  <span className="font-mono tabular-nums text-[11px] opacity-75">({count})</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Quick Controls: Pin Menu, Compare, Wide/TV Toggle, Bag */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <MarketplacePinMenu
            pinnedItems={pinnedItems}
            toolbarPinned={prefs.toolbarPinned}
            onToggleToolbarPinned={(next) => updatePrefs({ toolbarPinned: next })}
            onSelectPinned={handleSelectPinned}
            onRemovePinned={togglePinEntry}
            currentCategoryLabel={categoryFilter}
            onPinCurrentCategory={() =>
              togglePinEntry({
                kind: 'category',
                id: categoryFilter,
                label: categoryFilter,
                emoji: CATEGORY_EMOJIS[categoryFilter] || '🛍️',
              })
            }
          />

          {compareIds.length > 0 && (
            <button
              type="button"
              onClick={() => setCompareModalOpen(true)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[40px] whitespace-nowrap ${tvFocusClass}`}
            >
              <Scale className="w-3.5 h-3.5 text-teal-600" />
              <span className="tabular-nums">Compare ({compareIds.length}/3)</span>
            </button>
          )}

          {onToggleTheaterMode && (
            <button
              type="button"
              onClick={onToggleTheaterMode}
              title={theaterMode ? 'Return to Standard Width' : 'Expand to Wide / Smart TV View'}
              aria-label={theaterMode ? 'Exit Wide Theater Mode' : 'Enter Wide TV Theater Mode'}
              className={`hidden lg:inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border text-xs font-semibold min-h-[40px] whitespace-nowrap ${tvFocusClass} ${
                theaterMode
                  ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200'
              }`}
            >
              {theaterMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              <span>{theaterMode ? 'Compact Canvas' : 'Wide / TV'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold hover:opacity-95 min-h-[40px] whitespace-nowrap ${tvFocusClass}`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span className="tabular-nums">Bag ({cartCount})</span>
          </button>
        </div>
      </div>

      {/* Easy 1-Tap Global Currency & Country Detection Strip */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Prices In:
          </span>
          {onChangeCurrency ? (
            <CurrencySelector
              value={preferredCurrency}
              onChange={onChangeCurrency}
              compact
              showQuickDefaults
              ariaLabel="Switch Marketplace currency"
              title="Marketplace Currency (USD, EUR, GBP & 160+ World Currencies)"
            />
          ) : (
            <span className="text-xs font-mono font-bold text-teal-600 dark:text-teal-400">
              {preferredCurrency}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const geo = detectUserCountryAndCurrency();
              onChangeCurrency?.(geo.currencyCode);
              setCountryFilter(geo.country);
              setMarketMsg(`Auto-detected ${geo.country} (${geo.currencyCode}). Showing matching currency & local filter.`);
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 text-[11px] font-semibold text-teal-800 dark:text-teal-200 hover:bg-teal-100 min-h-[36px]"
          >
            <Compass className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
            <span>My Country ({detectedGeo.country})</span>
          </button>
          {countryFilter !== 'Global' && (
            <button
              type="button"
              onClick={() => setCountryFilter('Global')}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[36px]"
            >
              Show Worldwide
            </button>
          )}
        </div>
      </div>

      {/* Pinned Shortcuts Bar (appears whenever user pins items, shops, or categories) */}
      {pinnedItems.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
            <Pin className="w-3 h-3 text-teal-600" />
            Pinned:
          </span>
          {pinnedItems.map((entry) => (
            <div
              key={`${entry.kind}_${entry.id}`}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-2.5 pr-1 py-1 shrink-0"
            >
              <button
                type="button"
                onClick={() => handleSelectPinned(entry)}
                className="text-xs font-medium text-slate-800 dark:text-slate-100 hover:text-teal-600 dark:hover:text-teal-400 whitespace-nowrap inline-flex items-center gap-1.5"
              >
                <span>{entry.emoji || '📌'}</span>
                <span className="max-w-[140px] truncate">{entry.label}</span>
              </button>
              <button
                type="button"
                onClick={() => togglePinEntry(entry)}
                aria-label={`Unpin ${entry.label}`}
                className="p-1 text-slate-400 hover:text-rose-500"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Storefront Showcase Hero Carousel / Slider */}
      <section
        tabIndex={0}
        onKeyDown={(e) => {
          if (heroSlides.length <= 1) return;
          if (e.key === 'ArrowLeft') {
            setHeroSlideIndex((prev) => (prev - 1 + heroSlides.length) % heroSlides.length);
          } else if (e.key === 'ArrowRight') {
            setHeroSlideIndex((prev) => (prev + 1) % heroSlides.length);
          }
        }}
        className={`relative overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-900 ${tvFocusClass}`}
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={currentHeroSlide.id}
            initial={{ opacity: 0.4 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0.4 }}
            transition={{ duration: 0.25 }}
            className="relative h-48 sm:h-56"
          >
            <img
              src={currentHeroSlide.imageUrl}
              alt={currentHeroSlide.title}
              referrerPolicy="no-referrer"
              decoding="async"
              fetchPriority="high"
              onError={(e) => {
                e.currentTarget.onerror = null;
                e.currentTarget.src = MARKET_ASSET_PATHS.heroArtisan;
              }}
              className="w-full h-full object-cover opacity-70"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/92 via-slate-950/55 to-transparent flex flex-col justify-between p-4 sm:p-6">
              {/* Top Slider Controls */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {heroSlides.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setHeroSlideIndex((prev) => (prev - 1 + heroSlides.length) % heroSlides.length)
                        }
                        aria-label="Previous showcase slide"
                        className="p-2 rounded-lg bg-slate-950/60 text-white hover:bg-slate-900 border border-white/15 min-w-[36px] min-h-[36px] flex items-center justify-center"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setHeroSlideIndex((prev) => (prev + 1) % heroSlides.length)}
                        aria-label="Next showcase slide"
                        className="p-2 rounded-lg bg-slate-950/60 text-white hover:bg-slate-900 border border-white/15 min-w-[36px] min-h-[36px] flex items-center justify-center"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => updatePrefs({ autoSlideHero: !prefs.autoSlideHero })}
                        aria-label={prefs.autoSlideHero ? 'Pause hero slider' : 'Auto-play hero slider'}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-950/60 text-white hover:bg-slate-900 border border-white/15 text-[11px] font-medium inline-flex items-center gap-1 min-h-[36px]"
                      >
                        {prefs.autoSlideHero ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                        <span>{prefs.autoSlideHero ? 'Auto' : 'Paused'}</span>
                      </button>
                    </>
                  )}
                </div>

                {heroSlides.length > 1 && (
                  <div className="flex items-center gap-1.5">
                    {heroSlides.map((s, idx) => (
                      <button
                        key={s.id}
                        type="button"
                        aria-label={`Slide ${idx + 1}: ${s.title}`}
                        onClick={() => setHeroSlideIndex(idx)}
                        className={`h-1.5 rounded-full transition-all ${
                          idx === heroSlideIndex ? 'w-6 bg-teal-400' : 'w-2 bg-white/40 hover:bg-white/70'
                        }`}
                      />
                    ))}
                  </div>
                )}
              </div>

              {/* Slide Content + Primary Commerce Actions */}
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div className="max-w-xl">
                  <p className="text-xs font-medium text-teal-300 truncate">
                    {currentHeroSlide.eyebrow}
                  </p>
                  <h1 className="mt-1 text-xl sm:text-2xl font-bold text-white leading-tight [text-wrap:balance]">
                    {currentHeroSlide.title}
                  </h1>
                  <p className="mt-1 text-xs text-slate-200 line-clamp-1">
                    {currentHeroSlide.subtitle}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {currentHeroSlide.actionLabel && currentHeroSlide.onAction && (
                    <button
                      type="button"
                      onClick={currentHeroSlide.onAction}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white text-slate-900 text-xs font-bold hover:bg-slate-100 min-h-[40px] whitespace-nowrap"
                    >
                      <span>{currentHeroSlide.actionLabel}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (!profile) {
                        onRequireAuth();
                        return;
                      }
                      setEditingShop(null);
                      setShopModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold hover:bg-amber-400 min-h-[40px] whitespace-nowrap"
                  >
                    <Store className="w-4 h-4" />
                    <span>Create Shop</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openCreateListingModal('')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 min-h-[40px] whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{t(language, 'sellItem')}</span>
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </AnimatePresence>
      </section>

      {marketMsg && (
        <div className="rounded-lg border border-teal-200 dark:border-teal-900 bg-teal-50 dark:bg-teal-950/40 px-4 py-2.5 flex items-center justify-between gap-2 text-xs text-teal-800 dark:text-teal-200">
          <span>{marketMsg}</span>
          <button
            type="button"
            onClick={() => setMarketMsg(null)}
            aria-label="Dismiss notice"
            className="p-1 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {allowMarketplaceAds && marketplaceAds.length > 0 && (
        <SponsoredAdCard
          ad={marketplaceAds[0]}
          variant="banner"
          onImpression={onAdImpression}
          onCtaClick={(clicked) => onAdCtaClick?.(clicked)}
          onVisitAdvertiser={onVisitProfile}
          onOpenAdsStudio={onOpenAdsStudio}
        />
      )}

      {subView === 'browse' ? (
        <>
          {/* Search, Custom Dropdowns, Filter Slidebar Trigger, Layout & Quick Toggles */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex-1 min-w-[200px] relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder='Search products, shops, hubs... (press "/" to focus)'
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 pl-8 pr-8 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <MarketplaceDropdown
                label="Sort Catalog"
                value={sortBy}
                onChange={(val) => setSortBy(val as MarketSortOption)}
                options={[
                  { value: 'newest', label: 'Newest Arrivals' },
                  { value: 'sold_desc', label: 'Best Selling' },
                  { value: 'price_asc', label: 'Price: Low to High' },
                  { value: 'price_desc', label: 'Price: High to Low' },
                  { value: 'stock_desc', label: 'Highest Availability' },
                ]}
              />

              <MarketplaceDropdown
                label="Country Hub"
                value={countryFilter}
                onChange={setCountryFilter}
                options={[
                  { value: 'Global', label: 'All Countries (Global)' },
                  ...(profile?.country
                    ? [{ value: profile.country, label: `My Hub: ${profile.country}` }]
                    : []),
                  ...ALL_COUNTRIES_LIST.slice(0, 35)
                    .filter((c) => c !== profile?.country)
                    .map((c) => ({ value: c, label: c })),
                ]}
              />

              <button
                type="button"
                onClick={() => setFilterSlidebarOpen(true)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border text-xs font-semibold min-h-[40px] whitespace-nowrap transition-colors ${tvFocusClass} ${
                  activeFilterCount > 0
                    ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Sliders &amp; Filters</span>
                {activeFilterCount > 0 && (
                  <span className="font-mono tabular-nums text-[11px]">({activeFilterCount})</span>
                )}
              </button>

              {/* View Density Segmented Control */}
              <div className="flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                <button
                  type="button"
                  onClick={() => updatePrefs({ viewLayout: 'grid' })}
                  aria-label="Gallery grid layout"
                  className={`p-2 rounded-md min-w-[34px] min-h-[34px] flex items-center justify-center ${
                    prefs.viewLayout === 'grid'
                      ? 'bg-white dark:bg-slate-800 text-teal-600 dark:text-teal-400 shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => updatePrefs({ viewLayout: 'list' })}
                  aria-label="List row layout"
                  className={`p-2 rounded-md min-w-[34px] min-h-[34px] flex items-center justify-center ${
                    prefs.viewLayout === 'list'
                      ? 'bg-white dark:bg-slate-800 text-teal-600 dark:text-teal-400 shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Horizontal Category Slider Strip with Slide Arrows */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => slideCategoriesBy(-220)}
                aria-label="Slide categories left"
                className="hidden sm:flex p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 min-w-[34px] min-h-[34px] items-center justify-center"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div
                ref={categorySliderRef}
                className="flex-1 flex items-center gap-1.5 overflow-x-auto pb-1 scroll-smooth"
              >
                {MARKET_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 min-h-[36px] transition-colors ${tvFocusClass} ${
                      categoryFilter === cat
                        ? 'bg-slate-900 dark:bg-teal-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    {CATEGORY_EMOJIS[cat] ? `${CATEGORY_EMOJIS[cat]} ` : ''}
                    {cat}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => slideCategoriesBy(220)}
                aria-label="Slide categories right"
                className="hidden sm:flex p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 min-w-[34px] min-h-[34px] items-center justify-center"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Quick Interactive Filter Toggles Row */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    ['inStockOnly', 'In-Stock Only'],
                    ['verifiedOnly', 'Verified Sellers'],
                    ['globalShipOnly', 'Global Shipping'],
                    ['oneTapAdd', '1-Tap Quick Add'],
                  ] as const
                ).map(([key, label]) => {
                  const active = prefs[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      role="switch"
                      aria-checked={active}
                      onClick={() => updatePrefs({ [key]: !active })}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors min-h-[32px] ${
                        active
                          ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300'
                          : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`w-2 h-2 rounded-full ${
                          active ? 'bg-teal-600 dark:bg-teal-400' : 'bg-slate-300 dark:bg-slate-600'
                        }`}
                      />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-600 dark:text-teal-400 hover:underline"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset filters ({activeFilterCount})</span>
                </button>
              )}
            </div>
          </div>

          {/* Product Grid / List */}
          {filteredListings.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-3">
              <ShoppingBag className="w-8 h-8 text-slate-400 mx-auto" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                No listings match these filters yet
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Adjust your price range slider or filters, or be the first merchant to publish in this category.
              </p>
              <div className="flex items-center justify-center gap-2 pt-1">
                {activeFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 min-h-[40px]"
                  >
                    Reset Filters
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openCreateListingModal('')}
                  className="px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 min-h-[40px]"
                >
                  List an Item for Sale
                </button>
              </div>
            </div>
          ) : (
            <div className={catalogGridClass}>
              {filteredListings.map((item) => {
                const seller = resolveSellerProfile(item);
                const sellerPresence = formatPresence(
                  seller.lastSeenAt,
                  seller.showOnlineStatus !== false,
                  nowMs
                );
                const isWishlisted = wishlistIds.includes(item.id);
                const isList = prefs.viewLayout === 'list';

                return (
                  <motion.article
                    key={item.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    whileHover={{ y: -2 }}
                    transition={{ duration: 0.16 }}
                    className={`rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex ${
                      isList ? 'flex-col sm:flex-row' : 'flex-col'
                    }`}
                  >
                    <div
                      className={`relative bg-slate-100 dark:bg-slate-950 overflow-hidden shrink-0 ${
                        isList ? 'sm:w-52 aspect-[4/3] sm:aspect-auto sm:min-h-[160px]' : 'w-full aspect-[4/3]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => openProductDetail(item)}
                        className={`block w-full h-full text-left ${tvFocusClass}`}
                      >
                        <img
                          src={item.imageUrl || MARKET_ASSET_PATHS.ceramics}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          decoding="async"
                          onError={(e) => {
                            e.currentTarget.onerror = null;
                            e.currentTarget.src = MARKET_ASSET_PATHS.ceramics;
                          }}
                          className="w-full h-full object-cover"
                        />
                      </button>

                      {/* Minimal Top-Right Wishlist Action */}
                      <button
                        type="button"
                        onClick={() => toggleWishlist(item)}
                        aria-label={isWishlisted ? `Remove ${item.title} from wishlist` : `Save ${item.title} to wishlist`}
                        className="absolute top-2.5 right-2.5 w-9 h-9 rounded-lg bg-slate-950/65 text-white hover:bg-slate-950/85 backdrop-blur-xs flex items-center justify-center transition-colors"
                      >
                        <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-rose-500 text-rose-500' : ''}`} />
                      </button>
                    </div>

                    <div className="p-4 flex-1 flex flex-col justify-between gap-3 min-w-0">
                      <div className="space-y-1">
                        <div className="flex items-start justify-between gap-1.5">
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate pt-1">
                            {CATEGORY_EMOJIS[item.category] || '📦'} {item.category}
                            <span aria-hidden="true"> · </span>
                            <span className="capitalize">{item.condition.replace('_', ' ')}</span>
                          </p>
                          <MarketplaceThreeDotMenu
                            ariaLabel={`Actions for ${item.title}`}
                            actions={buildListingActions(item)}
                          />
                        </div>

                        <button
                          type="button"
                          onClick={() => openProductDetail(item)}
                          className={`text-left block w-full ${tvFocusClass}`}
                        >
                          <h3
                            className={`font-semibold text-slate-900 dark:text-slate-100 line-clamp-2 hover:underline ${
                              prefs.tvFocusMode ? 'text-base' : 'text-sm'
                            }`}
                          >
                            {item.title}
                          </h3>
                        </button>

                        {isList && (
                          <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                            {item.description}
                          </p>
                        )}

                        {item.shopId && item.shopName && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedShopId(item.shopId || null);
                              setSubView('shops');
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-600 dark:text-teal-400 hover:underline truncate max-w-full"
                          >
                            <Store className="w-3 h-3 shrink-0" />
                            <span className="truncate">{item.shopName}</span>
                          </button>
                        )}

                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {item.locationName}, {item.country}
                          {item.deliveryMethod === 'global_shipping' && ' · Ships Worldwide'}
                          {seller.lastSeenAt != null && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span
                                className={
                                  sellerPresence.isOnline
                                    ? 'text-teal-600 dark:text-teal-400 font-medium'
                                    : ''
                                }
                              >
                                {sellerPresence.shortLabel}
                              </span>
                            </>
                          )}
                        </p>
                      </div>

                      {confirmDeleteListingId === item.id ? (
                        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-rose-600">Delete listing?</span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleDeleteListingById(item)}
                              className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteListingId(null)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                          <div>
                            <p className="text-[15px] font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                              {formatMoney(item.priceUsd, preferredCurrency)}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              {item.stock > 0 ? `${item.stock} in stock` : 'Sold out'}
                              {item.soldCount > 0 ? ` · ${item.soldCount} sold` : ''}
                            </p>
                          </div>
                          {item.sellerId === profile?.uid ? (
                            <button
                              type="button"
                              onClick={() => openEditListingModal(item)}
                              className={`px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 min-h-[38px] ${tvFocusClass}`}
                            >
                              Edit
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={item.stock <= 0}
                              onClick={() => addToCart(item, 1, !prefs.oneTapAdd)}
                              className={`px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold hover:opacity-90 disabled:opacity-40 min-h-[38px] whitespace-nowrap ${tvFocusClass}`}
                            >
                              {prefs.oneTapAdd ? '+ Quick Bag' : 'Add to Bag'}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </motion.article>
                );
              })}
            </div>
          )}

          {/* Recently Viewed Horizontal Strip */}
          {recentListings.length > 0 && (
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-teal-600" />
                  <span>Recently Viewed</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setRecentIds([])}
                  className="text-[11px] text-slate-500 hover:underline"
                >
                  Clear History
                </button>
              </div>
              <div className="flex items-stretch gap-3 overflow-x-auto pb-1">
                {recentListings.map((rl) => (
                  <button
                    key={rl.id}
                    type="button"
                    onClick={() => openProductDetail(rl)}
                    className="w-44 shrink-0 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 overflow-hidden text-left hover:border-teal-500 transition-colors"
                  >
                    <img
                      src={rl.imageUrl || MARKET_ASSET_PATHS.ceramics}
                      alt={rl.title}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      decoding="async"
                      className="w-full h-24 object-cover"
                    />
                    <div className="p-2.5">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {rl.title}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-teal-600 dark:text-teal-400 font-bold mt-0.5">
                        {formatMoney(rl.priceUsd, preferredCurrency)}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}
        </>
      ) : subView === 'saved' ? (
        /* Saved Wishlist Sub-View */
        <section className="space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Heart className="w-4 h-4 text-rose-500 fill-rose-500" />
                <span>Saved Wishlist ({wishlistListings.length})</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Keep track of items you want to purchase, compare, or follow.
              </p>
            </div>
            {wishlistListings.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  wishlistListings.forEach((item) => {
                    if (item.stock > 0 && item.sellerId !== profile?.uid) {
                      addToCart(item, 1, false);
                    }
                  });
                  setCartOpen(true);
                }}
                className="px-3.5 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 min-h-[38px]"
              >
                Move All to Bag
              </button>
            )}
          </div>

          {wishlistListings.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-2.5">
              <Heart className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                Your Wishlist is empty
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tap the Heart button on any listing to save it here across sessions.
              </p>
              <button
                type="button"
                onClick={() => setSubView('browse')}
                className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold min-h-[38px]"
              >
                Explore Global Catalog
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {wishlistListings.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col"
                >
                  <button
                    type="button"
                    onClick={() => openProductDetail(item)}
                    className="block w-full aspect-[4/3] bg-slate-100 dark:bg-slate-950 overflow-hidden"
                  >
                    <img
                      src={item.imageUrl || MARKET_ASSET_PATHS.ceramics}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover"
                    />
                  </button>
                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white line-clamp-2">
                          {item.title}
                        </h3>
                        <MarketplaceThreeDotMenu
                          ariaLabel={`Wishlist actions for ${item.title}`}
                          actions={buildListingActions(item)}
                        />
                      </div>
                      <p className="text-sm font-bold font-mono tabular-nums text-teal-600 dark:text-teal-400 mt-1">
                        {formatMoney(item.priceUsd, preferredCurrency)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        disabled={item.stock <= 0 || item.sellerId === profile?.uid}
                        onClick={() => addToCart(item, 1, false)}
                        className="flex-1 py-2 px-3 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold disabled:opacity-40 min-h-[36px]"
                      >
                        Add to Bag
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleWishlist(item)}
                        aria-label={`Remove ${item.title} from wishlist`}
                        className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : subView === 'shops' ? (
        /* Branded Shops Directory & Dedicated Storefront View */
        activeShop ? (
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setSelectedShopId(null)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 min-h-[38px]"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>All Shops</span>
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopyText(`sharekaroo.shop/${activeShop.slug}`, 'Storefront handle')}
                  className="text-xs font-mono text-slate-500 dark:text-slate-400 hover:text-teal-600 inline-flex items-center gap-1"
                >
                  <span>sharekaroo.shop/{activeShop.slug}</span>
                  <Copy className="w-3 h-3" />
                </button>
                <MarketplaceThreeDotMenu
                  ariaLabel={`Actions for ${activeShop.name}`}
                  actions={buildShopActions(activeShop)}
                />
              </div>
            </div>

            {/* Dedicated Shop Storefront Header */}
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              <div className="relative h-36 sm:h-44 bg-slate-900">
                <img
                  src={activeShop.bannerUrl || SHOP_BANNER_PRESETS[0].url}
                  alt={activeShop.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover opacity-75"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/30 to-transparent" />
              </div>

              <div className="p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 -mt-12 relative z-10">
                  <div className="flex items-end gap-3.5">
                    <div className="w-16 h-16 rounded-2xl bg-white dark:bg-slate-900 border-4 border-white dark:border-slate-900 shadow-md flex items-center justify-center text-3xl shrink-0">
                      {activeShop.emoji || '🏪'}
                    </div>
                    <div className="pt-2 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h2 className="text-lg font-bold text-slate-900 dark:text-white truncate">
                          {activeShop.name}
                        </h2>
                        {activeShop.ownerVerified && (
                          <ShieldCheck className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {activeShop.category} · {activeShop.cityOrVillage}, {activeShop.country} · by @{activeShop.ownerUsername}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {activeShop.ownerId === profile?.uid ? (
                      <>
                        <button
                          type="button"
                          onClick={() => openCreateListingModal(activeShop.id)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 min-h-[38px]"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add Product</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingShop(activeShop);
                            setShopModalOpen(true);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 min-h-[38px]"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Edit Shop</span>
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => handleToggleFollowShop(activeShop)}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold min-h-[38px] ${
                            followedShopIds.includes(activeShop.id)
                              ? 'border border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300'
                              : 'bg-slate-900 dark:bg-teal-600 text-white'
                          }`}
                        >
                          {followedShopIds.includes(activeShop.id) ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Users className="w-3.5 h-3.5" />
                          )}
                          <span>{followedShopIds.includes(activeShop.id) ? 'Following Shop' : 'Follow Shop'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const owner = directoryProfiles.find((p) => p.uid === activeShop.ownerId);
                            if (owner) onOpenMessage(owner);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 min-h-[38px]"
                        >
                          <Lock className="w-3.5 h-3.5 text-teal-600" />
                          <span>Message Seller</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {activeShop.tagline && (
                  <p className="text-xs font-semibold text-teal-700 dark:text-teal-300">
                    {activeShop.tagline}
                  </p>
                )}
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {activeShop.description}
                </p>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-slate-600 dark:text-slate-300 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div>
                    <span className="text-slate-400">Followers:</span>{' '}
                    <strong className="font-mono tabular-nums">{activeShop.followersCount}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400">Products:</span>{' '}
                    <strong className="font-mono tabular-nums">{activeShopListings.length}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400">Orders:</span>{' '}
                    <strong className="font-mono tabular-nums">{activeShop.ordersCount}</strong>
                  </div>
                  <div className="truncate">
                    <Clock className="w-3 h-3 inline mr-1 text-teal-600" />
                    {activeShop.businessHours || 'Flexible hours'}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                  {activeShop.acceptsWallet && <span>ShareKaroo Wallet</span>}
                  {activeShop.acceptsCod && <span>· Cash on Delivery</span>}
                  {activeShop.globalShipping && <span>· Ships Worldwide</span>}
                  {activeShop.localPickup && <span>· Local Pickup</span>}
                  {activeShop.returnPolicy && <span>· {activeShop.returnPolicy}</span>}
                </div>
              </div>
            </section>

            {/* In-Shop Catalog Search */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={shopCatalogSearch}
                onChange={(e) => setShopCatalogSearch(e.target.value)}
                placeholder={`Search items inside ${activeShop.name}...`}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-8 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
              />
            </div>

            {/* Shop Catalog */}
            {activeShopListings.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-2">
                <Store className="w-7 h-7 text-slate-400 mx-auto" />
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  No matching products in {activeShop.name} yet
                </p>
                {activeShop.ownerId === profile?.uid && (
                  <button
                    type="button"
                    onClick={() => openCreateListingModal(activeShop.id)}
                    className="mt-2 px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold"
                  >
                    Add Product to This Shop
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {activeShopListings.map((item) => (
                  <motion.article
                    key={item.id}
                    whileHover={{ y: -2 }}
                    transition={{ duration: 0.16 }}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col"
                  >
                    <button
                      type="button"
                      onClick={() => openProductDetail(item)}
                      className="block w-full aspect-[4/3] bg-slate-100 dark:bg-slate-950 overflow-hidden"
                    >
                      <img
                        src={item.imageUrl || MARKET_ASSET_PATHS.ceramics}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover"
                      />
                    </button>
                    <div className="p-4 flex-1 flex flex-col justify-between gap-2">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                            {item.category} · {item.stock} left
                          </p>
                          <MarketplaceThreeDotMenu
                            ariaLabel={`Actions for ${item.title}`}
                            actions={buildListingActions(item)}
                          />
                        </div>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white line-clamp-2">
                          {item.title}
                        </h3>
                      </div>
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                        <span className="text-sm font-bold font-mono tabular-nums text-teal-600 dark:text-teal-400">
                          {formatMoney(item.priceUsd, preferredCurrency)}
                        </span>
                        {item.sellerId === profile?.uid ? (
                          <button
                            type="button"
                            onClick={() => openEditListingModal(item)}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                          >
                            Edit
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={item.stock <= 0}
                            onClick={() => addToCart(item, 1, false)}
                            className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold disabled:opacity-40"
                          >
                            Add to Bag
                          </button>
                        )}
                      </div>
                    </div>
                  </motion.article>
                ))}
              </div>
            )}
          </div>
        ) : (
          /* Global Shops Directory */
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={shopSearch}
                  onChange={(e) => setShopSearch(e.target.value)}
                  placeholder="Search global shops by name, category, city, or creator..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!profile) {
                    onRequireAuth();
                    return;
                  }
                  setEditingShop(null);
                  setShopModalOpen(true);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 min-h-[40px] whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Launch New Shop</span>
              </button>
            </div>

            {visibleShops.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-3">
                <Store className="w-8 h-8 text-teal-600 mx-auto" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Be the first merchant to launch a Branded Shop
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  Create your own global storefront with custom handle, currency, payment rules, and linked products.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    if (!profile) {
                      onRequireAuth();
                      return;
                    }
                    setEditingShop(null);
                    setShopModalOpen(true);
                  }}
                  className="px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 min-h-[40px]"
                >
                  Create Your Shop
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {visibleShops.map((shop) => {
                  const isFollowing = followedShopIds.includes(shop.id);
                  const countProducts = listings.filter((l) => l.shopId === shop.id && l.status === 'active').length;
                  return (
                    <motion.div
                      key={shop.id}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      whileHover={{ y: -2 }}
                      transition={{ duration: 0.16 }}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col"
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedShopId(shop.id)}
                        className="relative h-28 bg-slate-900 block w-full text-left overflow-hidden"
                      >
                        <img
                          src={shop.bannerUrl || SHOP_BANNER_PRESETS[0].url}
                          alt={shop.name}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover opacity-75"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-transparent flex items-end p-3.5">
                          <div className="flex items-center gap-2.5">
                            <span className="w-10 h-10 rounded-xl bg-white dark:bg-slate-900 flex items-center justify-center text-xl shadow-sm shrink-0">
                              {shop.emoji}
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-white truncate flex items-center gap-1">
                                <span>{shop.name}</span>
                                {shop.ownerVerified && <ShieldCheck className="w-3.5 h-3.5 text-teal-300 shrink-0" />}
                              </p>
                              <p className="text-[11px] text-teal-200 truncate">
                                {shop.cityOrVillage}, {shop.country} · {shop.category}
                              </p>
                            </div>
                          </div>
                        </div>
                      </button>

                      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                        <div className="space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 pt-1">
                              {countProducts} items · {shop.followersCount} followers · {shop.status === 'paused' ? 'Paused' : 'Open'}
                            </p>
                            <MarketplaceThreeDotMenu
                              ariaLabel={`Shop options for ${shop.name}`}
                              actions={buildShopActions(shop)}
                            />
                          </div>
                          {shop.tagline && (
                            <p className="text-xs font-semibold text-teal-700 dark:text-teal-300">
                              {shop.tagline}
                            </p>
                          )}
                          <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                            {shop.description}
                          </p>
                        </div>

                        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedShopId(shop.id)}
                            className="px-3.5 py-1.5 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold hover:opacity-90 min-h-[36px]"
                          >
                            Visit Storefront
                          </button>
                          {shop.ownerId === profile?.uid ? (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingShop(shop);
                                setShopModalOpen(true);
                              }}
                              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 min-h-[36px]"
                            >
                              Manage Shop
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleToggleFollowShop(shop)}
                              className={`px-3 py-1.5 rounded-lg text-xs font-semibold min-h-[36px] ${
                                isFollowing
                                  ? 'border border-teal-600 text-teal-700 dark:text-teal-300'
                                  : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                              }`}
                            >
                              {isFollowing ? 'Following' : 'Follow'}
                            </button>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            )}
          </div>
        )
      ) : (
        /* Orders & Seller Storefront Management */
        <div className="space-y-6">
          {/* My Branded Shops Management */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                My Shops &amp; Storefronts ({myShops.length})
              </h2>
              <button
                type="button"
                onClick={() => {
                  if (!profile) {
                    onRequireAuth();
                    return;
                  }
                  setEditingShop(null);
                  setShopModalOpen(true);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Shop</span>
              </button>
            </div>

            {myShops.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                You haven’t launched a branded shop yet. Create one to group products and showcase your brand.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {myShops.map((shop) => (
                  <div key={shop.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedShopId(shop.id);
                        setSubView('shops');
                      }}
                      className="flex items-center gap-3 min-w-0 text-left"
                    >
                      <span className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-lg shrink-0">
                        {shop.emoji}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate hover:underline">
                          {shop.name}
                        </p>
                        <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                          /{shop.slug} · {shop.followersCount} followers · {shop.ordersCount} orders · {shop.status}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingShop(shop);
                          setShopModalOpen(true);
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleShopStatus(shop)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                      >
                        {shop.status === 'active' ? 'Pause' : 'Reopen'}
                      </button>
                      {confirmDeleteShopId === shop.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleDeleteShop(shop)}
                            className="px-2 py-1 rounded bg-rose-600 text-white text-[11px] font-semibold"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteShopId(null)}
                            className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteShopId(shop.id)}
                          aria-label={`Delete ${shop.name}`}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Seller Listings */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                My Marketplace Listings ({myListings.length})
              </h2>
              <button
                type="button"
                onClick={() => openCreateListingModal('')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Listing</span>
              </button>
            </div>

            {myListings.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                You have no active listings yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {myListings.map((l) => (
                  <div key={l.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={l.imageUrl || MARKET_ASSET_PATHS.ceramics}
                        alt={l.title}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-lg object-cover border border-slate-200 dark:border-slate-800 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {l.title}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          {formatMoney(l.priceUsd, preferredCurrency)} · {l.stock} left · {l.soldCount} sold · {l.status}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => openEditListingModal(l)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleQuickRestock(l, 5)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
                      >
                        +5 Stock
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!isOnline) return;
                          try {
                            await updateDoc(doc(db, 'marketListings', l.id), {
                              status: l.status === 'paused' ? 'active' : 'paused',
                              updatedAt: serverTimestamp(),
                            });
                          } catch (error) {
                            handleFirestoreError(error, OperationType.UPDATE, `marketListings/${l.id}`);
                          }
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                      >
                        {l.status === 'paused' ? 'Resume' : 'Pause'}
                      </button>
                      {confirmDeleteListingId === l.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDeleteListingById(l)}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteListingId(null)}
                            className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteListingId(l.id)}
                          aria-label={`Delete ${l.title}`}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Incoming Sales */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Incoming Sales Orders ({mySales.length})
            </h2>
            {mySales.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Orders from buyers worldwide appear here in real time.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {mySales.map((order) => {
                  const piiMasked = safetySettings.maskOrderShippingPii && !revealedOrderIds[order.id];
                  const shownAddress = piiMasked
                    ? maskAddressPreview(order.shippingAddress)
                    : order.shippingAddress;
                  const shownPhone = piiMasked
                    ? maskPhonePreview(order.shippingPhone)
                    : order.shippingPhone;
                  return (
                  <div key={order.id} className="py-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {order.quantity}x {order.listingTitle}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Buyer: {order.buyerName} (@{order.buyerUsername}) · {shownAddress}, {order.shippingCountry} ({piiMasked ? '••••' : order.shippingPostalCode}){shownPhone ? ` · ${shownPhone}` : ''} · {order.paymentMethod.toUpperCase()}
                        </p>
                        {safetySettings.maskOrderShippingPii && (
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedOrderIds((prev) => ({ ...prev, [order.id]: !prev[order.id] }))
                            }
                            className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-teal-600 dark:text-teal-400 hover:underline"
                          >
                            {piiMasked ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                            <span>{piiMasked ? 'Reveal Full Shipping PII' : 'Mask Shipping PII'}</span>
                          </button>
                        )}
                      </div>
                      <div className="text-right">
                        <p className="text-xs font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                          {formatMoney(order.totalUsd, preferredCurrency)}
                        </p>
                        <button
                          type="button"
                          onClick={() => handleCopyText(order.id, 'Order ID')}
                          className="text-[11px] font-mono text-slate-400 hover:text-teal-600 inline-flex items-center gap-1"
                        >
                          <span>#{order.id.slice(0, 8)}</span>
                          <Copy className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    </div>

                    {/* Progress indicator */}
                    <div className="flex items-center gap-2 text-[11px] font-semibold">
                      <span className="capitalize text-teal-600 dark:text-teal-400">
                        Status: {order.status}
                      </span>
                      {order.status !== 'cancelled' && (
                        <span className="text-slate-400 font-normal">
                          · Confirmed {order.status === 'shipped' || order.status === 'delivered' ? '✓' : '…'} → Shipped{' '}
                          {order.status === 'shipped' || order.status === 'delivered' ? '✓' : '…'} → Delivered{' '}
                          {order.status === 'delivered' ? '✓' : '…'}
                        </span>
                      )}
                    </div>

                    {(order.status === 'confirmed' || order.status === 'shipped') && (
                      <div className="flex flex-wrap items-center gap-2">
                        {order.status === 'confirmed' && (
                          <button
                            type="button"
                            onClick={() => handleOrderStatusChange(order, 'shipped')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700"
                          >
                            <Truck className="w-3.5 h-3.5" />
                            <span>Mark Shipped</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleOrderStatusChange(order, 'delivered')}
                          className="px-3 py-1.5 rounded-lg border border-teal-600 text-teal-700 dark:text-teal-300 text-xs font-semibold"
                        >
                          Mark Delivered
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOrderStatusChange(order, 'cancelled')}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300"
                        >
                          Cancel Order
                        </button>
                      </div>
                    )}
                  </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* My Purchases */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              My Purchases ({myPurchases.length})
            </h2>
            {myPurchases.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No purchases yet. Browse the global catalog to buy from creators and sellers.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {myPurchases.map((order) => (
                  <div key={order.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {order.quantity}x {order.listingTitle}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Seller: {order.sellerName} (@{order.sellerUsername}) · {order.paymentMethod.toUpperCase()} · Status:{' '}
                        <strong className="capitalize text-slate-800 dark:text-slate-200">{order.status}</strong>
                      </p>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                        {formatMoney(order.totalUsd, preferredCurrency)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyText(order.id, 'Order Reference')}
                        aria-label="Copy order ID"
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-teal-600"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      {order.status === 'shipped' && (
                        <button
                          type="button"
                          onClick={() => handleOrderStatusChange(order, 'delivered')}
                          className="px-3 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700"
                        >
                          Confirm Delivery
                        </button>
                      )}
                      {order.status === 'confirmed' && (
                        <button
                          type="button"
                          onClick={() => handleOrderStatusChange(order, 'cancelled')}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-rose-600 dark:text-rose-400"
                        >
                          Cancel Order
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Product Detail Modal (PDP) */}
      <AnimatePresence>
        {selectedListing && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setSelectedListing(null)}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-sm sm:p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 10 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl rounded-t-3xl sm:rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden shadow-2xl max-h-[92vh] flex flex-col"
            >
              {/* Mobile Bottom-Sheet Drag Affordance */}
              <div className="sm:hidden w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto mt-2.5" />

              <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {selectedListing.category} · {selectedListing.locationName}, {selectedListing.country}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => toggleWishlist(selectedListing)}
                    aria-label="Save to Wishlist"
                    className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Heart
                      className={`w-4 h-4 ${
                        wishlistIds.includes(selectedListing.id) ? 'fill-rose-500 text-rose-500' : ''
                      }`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      togglePinEntry({
                        kind: 'listing',
                        id: selectedListing.id,
                        label: selectedListing.title,
                        emoji: CATEGORY_EMOJIS[selectedListing.category] || '📦',
                      })
                    }
                    aria-label="Pin item"
                    className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Pin
                      className={`w-4 h-4 ${
                        isPinned('listing', selectedListing.id) ? 'text-teal-600' : ''
                      }`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleCompare(selectedListing)}
                    aria-label="Compare item"
                    className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Scale
                      className={`w-4 h-4 ${
                        compareIds.includes(selectedListing.id) ? 'text-teal-600' : ''
                      }`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedListing(null)}
                    aria-label="Close product detail"
                    className="p-2 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="p-5 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="aspect-[4/3] rounded-lg overflow-hidden bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <img
                    src={selectedListing.imageUrl || MARKET_ASSET_PATHS.ceramics}
                    alt={selectedListing.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>

                <div className="space-y-4">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white leading-snug">
                      {selectedListing.title}
                    </h2>
                    <p className="text-xl font-bold font-mono tabular-nums text-teal-600 dark:text-teal-400 mt-1">
                      {formatMoney(selectedListing.priceUsd, preferredCurrency)}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 capitalize">
                      Condition: {selectedListing.condition.replace('_', ' ')} · Delivery:{' '}
                      {selectedListing.deliveryMethod.replace('_', ' ')} · {selectedListing.stock} available
                    </p>
                  </div>

                  <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                    {selectedListing.description}
                  </p>

                  {selectedListing.shopId && selectedListing.shopName && (
                    <button
                      type="button"
                      onClick={() => {
                        const targetShopId = selectedListing.shopId || null;
                        setSelectedListing(null);
                        setSelectedShopId(targetShopId);
                        setSubView('shops');
                      }}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/40 text-xs font-semibold text-teal-800 dark:text-teal-200 hover:bg-teal-100 dark:hover:bg-teal-900/50"
                    >
                      <span className="inline-flex items-center gap-1.5 truncate">
                        <Store className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Sold in Shop: {selectedListing.shopName}</span>
                      </span>
                      <span className="shrink-0 text-[11px]">Visit →</span>
                    </button>
                  )}

                  {/* Quantity Selector & Slider for Buyers */}
                  {selectedListing.sellerId !== profile?.uid && selectedListing.stock > 0 && (
                    <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">
                          Quantity
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setPdpQuantity((q) => Math.max(1, q - 1))}
                            aria-label="Decrease quantity"
                            className="p-1.5 rounded border border-slate-200 dark:border-slate-700"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="font-mono tabular-nums font-bold w-6 text-center">
                            {pdpQuantity}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setPdpQuantity((q) => Math.min(100, selectedListing.stock, q + 1))
                            }
                            aria-label="Increase quantity"
                            className="p-1.5 rounded border border-slate-200 dark:border-slate-700"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      {selectedListing.stock > 1 && (
                        <input
                          type="range"
                          aria-label="Quantity slider"
                          min={1}
                          max={Math.min(100, selectedListing.stock)}
                          value={pdpQuantity}
                          onChange={(e) => setPdpQuantity(Number(e.target.value))}
                          className="w-full accent-teal-600 h-1.5 cursor-pointer"
                        />
                      )}
                    </div>
                  )}

                  {/* Seller Block */}
                  <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        const sp = resolveSellerProfile(selectedListing);
                        setSelectedListing(null);
                        onVisitProfile(sp);
                      }}
                      className="flex items-center gap-2.5 text-left w-full"
                    >
                      <img
                        src={selectedListing.sellerAvatar || HERO_ASSET_PATHS.explorerAvatar}
                        alt={selectedListing.sellerName}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          e.currentTarget.onerror = null;
                          e.currentTarget.src = HERO_ASSET_PATHS.explorerAvatar;
                        }}
                        className="w-8 h-8 rounded-full object-cover shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {selectedListing.sellerName}
                          </p>
                          {selectedListing.sellerVerified && (
                            <ShieldCheck className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          @{selectedListing.sellerUsername}
                        </p>
                      </div>
                    </button>
                    {selectedListing.sellerId !== profile?.uid && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const sp = resolveSellerProfile(selectedListing);
                            setSelectedListing(null);
                            onOpenMessage(sp);
                          }}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                        >
                          <Lock className="w-3 h-3 text-teal-600" />
                          <span>Message Seller</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const sp = resolveSellerProfile(selectedListing);
                            setSelectedListing(null);
                            onOpenSendGift(sp);
                          }}
                          className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                        >
                          <Gift className="w-3 h-3 text-teal-600" />
                          <span>Tip</span>
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="rounded-lg border border-teal-200 dark:border-teal-900 bg-teal-50/70 dark:bg-teal-950/25 px-3 py-2 text-[11px] text-teal-900 dark:text-teal-200 flex items-start gap-2">
                    <ShieldCheck className="w-4 h-4 shrink-0 text-teal-600 mt-0.5" />
                    <span>
                      <strong>Buyer Protection Guarantee:</strong> Wallet checkout is verified on-platform, shipping PII stays masked to authorized order fulfillment, and all DMs are encrypted.
                    </span>
                  </div>

                  {selectedListing.sellerId === profile?.uid ? (
                    <button
                      type="button"
                      onClick={() => {
                        const target = selectedListing;
                        setSelectedListing(null);
                        openEditListingModal(target);
                      }}
                      className="w-full py-2.5 px-4 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold min-h-[44px]"
                    >
                      Edit This Listing
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={selectedListing.stock <= 0}
                        onClick={() => {
                          addToCart(selectedListing, pdpQuantity, false);
                          setSelectedListing(null);
                        }}
                        className="flex-1 py-2.5 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 min-h-[44px]"
                      >
                        Add {pdpQuantity > 1 ? `${pdpQuantity} ` : ''}to Bag
                      </button>
                      <button
                        type="button"
                        disabled={selectedListing.stock <= 0}
                        onClick={() => {
                          addToCart(selectedListing, pdpQuantity, true);
                          setSelectedListing(null);
                        }}
                        className="flex-1 py-2.5 px-4 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-40 min-h-[44px]"
                      >
                        Buy Now ({formatMoney(selectedListing.priceUsd * pdpQuantity, preferredCurrency)})
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Create / Edit Item Modal */}
      <AnimatePresence>
        {sellModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => {
              setSellModalOpen(false);
              setEditingListing(null);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 6 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl max-h-[92vh] overflow-y-auto space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {editingListing ? 'Edit Marketplace Listing' : 'Sell Anything on ShareKaroo'}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setSellModalOpen(false);
                    setEditingListing(null);
                  }}
                  aria-label="Close sell modal"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSaveListing} className="space-y-3">
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={VALIDATION_LIMITS.LISTING_TITLE_MAX}
                  placeholder="Item title (e.g. Mirrorless Camera, Handwoven Rug, Web Design Service)"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                />

                {myShops.length > 0 && (
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">
                      Attach to Your Shop (Optional)
                    </label>
                    <select
                      value={selectedShopForListing}
                      onChange={(e) => setSelectedShopForListing(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                    >
                      <option value="">Independent Marketplace Listing</option>
                      {myShops.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.emoji} {s.name} ({s.cityOrVillage})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <textarea
                  rows={3}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  maxLength={VALIDATION_LIMITS.LISTING_DESC_MAX}
                  placeholder="Describe specifications, dimensions, shipping terms, or digital delivery..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />

                <div className="grid grid-cols-2 gap-2.5">
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                  >
                    {MARKET_CATEGORIES.filter((c) => c !== 'All').map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                  <select
                    value={condition}
                    onChange={(e) => setCondition(e.target.value as MarketCondition)}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                  >
                    <option value="new">Brand New</option>
                    <option value="like_new">Like New</option>
                    <option value="good">Good Used</option>
                    <option value="vintage">Vintage / Collectible</option>
                    <option value="digital">Digital / Service</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <label className="block text-[11px] text-slate-500">
                        Price ({preferredCurrency})
                      </label>
                      {preferredCurrency !== 'USD' && Number(priceUsdInput) > 0 && (
                        <span className="text-[10px] font-mono text-teal-600 dark:text-teal-400">
                          ≈ ${convertCurrencyToUsd(Number(priceUsdInput), preferredCurrency).toFixed(2)} USD
                        </span>
                      )}
                    </div>
                    <input
                      type="number"
                      min={0.01}
                      max={1000000000}
                      step="any"
                      required
                      value={priceUsdInput}
                      onChange={(e) => setPriceUsdInput(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 min-h-[40px]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Stock Qty</label>
                    <input
                      type="number"
                      min={editingListing ? 0 : 1}
                      max={10000}
                      required
                      value={stockInput}
                      onChange={(e) => setStockInput(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 min-h-[40px]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Delivery</label>
                    <select
                      value={deliveryMethod}
                      onChange={(e) => setDeliveryMethod(e.target.value as MarketDeliveryMethod)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                    >
                      <option value="global_shipping">Global Ship</option>
                      <option value="local_pickup">Local Pickup</option>
                      <option value="digital">Digital</option>
                    </select>
                  </div>
                </div>

                {onChangeCurrency && (
                  <div className="space-y-1">
                    <span className="block text-[11px] text-slate-500">
                      Quick Price Currency (USD, EUR, GBP or any country currency)
                    </span>
                    <CurrencySelector
                      value={preferredCurrency}
                      onChange={(nextCode) => {
                        const currentUsd = convertCurrencyToUsd(Number(priceUsdInput) || 0, preferredCurrency);
                        onChangeCurrency(nextCode);
                        if (currentUsd > 0) {
                          setPriceUsdInput(String(Number(convertUsdToCurrency(currentUsd, nextCode).toFixed(2))));
                        }
                      }}
                      compact
                      showQuickDefaults
                      ariaLabel="Select listing currency"
                    />
                  </div>
                )}

                {editingListing ? (
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Listing Status</label>
                    <select
                      value={listingStatusInput}
                      onChange={(e) => setListingStatusInput(e.target.value as 'active' | 'paused')}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                    >
                      <option value="active">Active (Visible in Catalog)</option>
                      <option value="paused">Paused (Hidden from Buyers)</option>
                    </select>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-500">Item Location</span>
                      <button
                        type="button"
                        onClick={() => {
                          const geo = detectUserCountryAndCurrency();
                          setItemCountry(geo.country);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-600 dark:text-teal-400 hover:underline"
                      >
                        <Compass className="w-3 h-3" />
                        <span>Auto-Detect Country ({detectedGeo.country})</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-2.5">
                      <select
                        value={itemCountry}
                        onChange={(e) => setItemCountry(e.target.value)}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                      >
                        {ALL_COUNTRIES_LIST.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                      <input
                        type="text"
                        required
                        value={itemLocation}
                        onChange={(e) => setItemLocation(e.target.value)}
                        placeholder="City / Island / Village"
                        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                      />
                      <select
                        value={itemSettlement}
                        onChange={(e) => setItemSettlement(e.target.value as SettlementType)}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                      >
                        <option value="city">City</option>
                        <option value="island">Island</option>
                        <option value="village">Village</option>
                      </select>
                    </div>
                  </div>
                )}

                {/* Photo Selection or Upload */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                      Product Photo
                    </span>
                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-600 dark:text-teal-400 cursor-pointer hover:underline">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload Photo</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (file) handleImageUpload(file);
                        }}
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-4 gap-2">
                    {PRESET_PRODUCT_IMAGES.map((preset) => (
                      <button
                        key={preset.url}
                        type="button"
                        onClick={() => setImageUrl(preset.url)}
                        className={`rounded-lg overflow-hidden border-2 aspect-[4/3] ${
                          imageUrl === preset.url
                            ? 'border-teal-600'
                            : 'border-transparent opacity-75 hover:opacity-100'
                        }`}
                      >
                        <img
                          src={preset.url}
                          alt={preset.label}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                </div>

                {sellError && (
                  <p className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                    {sellError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={creatingListing || !isOnline}
                  className="w-full py-2.5 px-4 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-50 min-h-[44px]"
                >
                  {creatingListing
                    ? 'Saving Listing...'
                    : editingListing
                    ? 'Save Listing Changes'
                    : 'Publish Item to Global Marketplace'}
                </button>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Shopping Bag & Checkout Slide-Over Drawer */}
      <AnimatePresence>
        {cartOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setCartOpen(false)}
            className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-xs"
          >
            <motion.div
              initial={{ x: 40, opacity: 0.8 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: 40, opacity: 0.8 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 h-full flex flex-col"
            >
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Shopping Bag ({cartCount})
                  </h2>
                </div>
                <div className="flex items-center gap-1">
                  {cart.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setCart([])}
                      className="px-2.5 py-1 text-[11px] font-semibold text-slate-500 hover:text-rose-600"
                    >
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setCartOpen(false)}
                    aria-label="Close shopping bag"
                    className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-5">
                {cart.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-12">
                    Your shopping bag is empty. Add items from the global catalog to check out.
                  </p>
                ) : (
                  <>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {cart.map((c) => (
                        <div key={c.listing.id} className="py-3 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={c.listing.imageUrl || MARKET_ASSET_PATHS.ceramics}
                              alt={c.listing.title}
                              referrerPolicy="no-referrer"
                              className="w-12 h-12 rounded-lg object-cover shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {c.listing.title}
                              </p>
                              <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                {formatMoney(c.listing.priceUsd, preferredCurrency)} each
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => updateCartQty(c.listing.id, -1)}
                              aria-label="Decrease quantity"
                              className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="text-xs font-mono tabular-nums w-5 text-center">
                              {c.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateCartQty(c.listing.id, 1)}
                              aria-label="Increase quantity"
                              className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Shipping & Payment Checkout Form */}
                    <form onSubmit={handleCheckout} className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                      <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        Delivery &amp; Payment
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setCheckoutMethod('wallet')}
                          className={`p-2.5 rounded-lg border text-left text-xs ${
                            checkoutMethod === 'wallet'
                              ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/40 font-semibold text-slate-900 dark:text-white'
                              : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          <p>ShareKaroo Wallet</p>
                          <p className="text-[11px] font-mono tabular-nums text-teal-700 dark:text-teal-300">
                            {formatMoney(wallet?.balanceUsd ?? 0, preferredCurrency)}
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => setCheckoutMethod('cod')}
                          className={`p-2.5 rounded-lg border text-left text-xs ${
                            checkoutMethod === 'cod'
                              ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/40 font-semibold text-slate-900 dark:text-white'
                              : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          <p>Cash on Delivery</p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Pay on arrival
                          </p>
                        </button>
                      </div>

                      <input
                        type="text"
                        required
                        value={shippingName}
                        onChange={(e) => setShippingName(e.target.value)}
                        placeholder="Recipient Full Name"
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[38px]"
                      />
                      <input
                        type="tel"
                        required
                        value={shippingPhone}
                        onChange={(e) => setShippingPhone(e.target.value)}
                        placeholder="Phone Number (+Country Code)"
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[38px]"
                      />
                      <input
                        type="text"
                        required
                        value={shippingAddress}
                        onChange={(e) => setShippingAddress(e.target.value)}
                        placeholder="Street Address, Building, Apartment"
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[38px]"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={shippingCountry}
                          onChange={(e) => setShippingCountry(e.target.value)}
                          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[38px]"
                        >
                          {ALL_COUNTRIES_LIST.map((c) => (
                            <option key={c} value={c}>{c}</option>
                          ))}
                        </select>
                        <input
                          type="text"
                          required
                          value={shippingPostal}
                          onChange={(e) => setShippingPostal(e.target.value)}
                          placeholder="Postal Code"
                          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[38px]"
                        />
                      </div>

                      {onChangeCurrency && (
                        <div className="pt-2 space-y-1">
                          <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                            View Total In Currency
                          </span>
                          <CurrencySelector
                            value={preferredCurrency}
                            onChange={onChangeCurrency}
                            compact
                            showQuickDefaults
                            ariaLabel="Checkout display currency"
                          />
                        </div>
                      )}

                      <div className="rounded-lg border border-teal-200 dark:border-teal-900 bg-teal-50/70 dark:bg-teal-950/25 px-3 py-2 text-[11px] text-teal-900 dark:text-teal-200 flex items-start gap-2">
                        <ShieldAlert className="w-4 h-4 shrink-0 text-teal-600 mt-0.5" />
                        <span>
                          <strong>Privacy &amp; Escrow Shield:</strong> Your shipping phone and address are only visible to the seller fulfilling this order{safetySettings.maskOrderShippingPii ? ' (with automatic preview masking active).' : '.'}
                        </span>
                      </div>

                      <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-sm font-bold text-slate-900 dark:text-white">
                        <span>Order Total</span>
                        <span className="font-mono tabular-nums">
                          {formatMoney(cartSubtotalUsd, preferredCurrency)}
                        </span>
                      </div>

                      {cartError && (
                        <p className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                          {cartError}
                        </p>
                      )}

                      <button
                        type="submit"
                        disabled={checkingOut || !isOnline}
                        className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-50 min-h-[44px]"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>
                          {checkingOut
                            ? 'Placing Order...'
                            : `Complete Order (${formatMoney(cartSubtotalUsd, preferredCurrency)})`}
                        </span>
                      </button>
                    </form>
                  </>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Market View & Tools Drawer */}
      <MarketplaceSlideMenu
        open={slideMenuOpen}
        onClose={() => setSlideMenuOpen(false)}
        counts={{
          compare: compareListings.length,
          cart: cartCount,
        }}
        prefs={prefs}
        onUpdatePrefs={updatePrefs}
        theaterMode={theaterMode}
        onToggleTheaterMode={onToggleTheaterMode}
        preferredCurrency={preferredCurrency}
        onChangeCurrency={onChangeCurrency}
        onOpenSell={() => openCreateListingModal('')}
        onOpenCreateShop={() => {
          if (!profile) {
            onRequireAuth();
            return;
          }
          setEditingShop(null);
          setShopModalOpen(true);
        }}
        onOpenBag={() => setCartOpen(true)}
        onOpenCompare={() => setCompareModalOpen(true)}
        onOpenFilters={() => setFilterSlidebarOpen(true)}
        onOpenAdsStudio={onOpenAdsStudio}
      />

      {/* Right Slide-Over Filter, Price Slider & Toggle Slidebar */}
      <MarketplaceFilterSlidebar
        open={filterSlidebarOpen}
        onClose={() => setFilterSlidebarOpen(false)}
        preferredCurrency={preferredCurrency}
        maxCatalogPriceUsd={maxCatalogPriceUsd}
        priceRange={priceRange}
        onChangePriceRange={setPriceRange}
        minStock={minStock}
        onChangeMinStock={setMinStock}
        categoryFilter={categoryFilter}
        onChangeCategory={setCategoryFilter}
        countryFilter={countryFilter}
        onChangeCountry={setCountryFilter}
        conditionFilter={conditionFilter}
        onChangeCondition={setConditionFilter}
        deliveryFilter={deliveryFilter}
        onChangeDelivery={setDeliveryFilter}
        settlementFilter={settlementFilter}
        onChangeSettlement={setSettlementFilter}
        prefs={prefs}
        onUpdatePrefs={updatePrefs}
        onResetAll={resetAllFilters}
        resultCount={filteredListings.length}
      />

      {/* Side-by-Side Compare Modal */}
      <MarketplaceCompareModal
        open={compareModalOpen}
        items={compareListings}
        preferredCurrency={preferredCurrency}
        onClose={() => setCompareModalOpen(false)}
        onRemoveItem={(id) => setCompareIds((prev) => prev.filter((item) => item !== id))}
        onAddToCart={(item) => addToCart(item, 1, false)}
        onOpenDetail={openProductDetail}
      />

      {/* Branded Shop Builder Modal */}
      <ShopStudioModal
        open={shopModalOpen}
        editingShop={editingShop}
        profile={profile}
        preferredCurrency={preferredCurrency}
        isOnline={isOnline}
        onClose={() => {
          setShopModalOpen(false);
          setEditingShop(null);
        }}
        onSuccess={(savedShop, isNew) => {
          setSelectedShopId(savedShop.id);
          setSubView('shops');
          setMarketMsg(
            isNew
              ? `${savedShop.emoji} "${savedShop.name}" is now live! Add products or share your storefront.`
              : `${savedShop.emoji} "${savedShop.name}" storefront updated.`
          );
        }}
        onRequireAuth={onRequireAuth}
      />
    </div>
  );
};
