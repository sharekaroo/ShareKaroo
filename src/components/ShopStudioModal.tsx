import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { CheckCircle2, Compass, Store, Upload, X } from 'lucide-react';
import { doc, collection, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { compressImageToDataUrl } from '../lib/imageUtils';
import { detectUserCountryAndCurrency, getCurrencyForCountry } from '../lib/geoCurrency';
import {
  ALL_COUNTRIES_LIST,
  MARKET_CATEGORIES,
  SHOP_BANNER_PRESETS,
  SHOP_EMOJI_OPTIONS,
} from '../data/globalLocations';
import { CurrencySelector } from './CurrencySelector';
import {
  PublicProfile,
  SettlementType,
  ShopStore,
  VALIDATION_LIMITS,
} from '../types/sharekaroo';

interface ShopStudioModalProps {
  open: boolean;
  editingShop: ShopStore | null;
  profile: PublicProfile | null;
  preferredCurrency: string;
  isOnline: boolean;
  onClose: () => void;
  onSuccess: (shop: ShopStore, isNew: boolean) => void;
  onRequireAuth: () => void;
}

function slugifyShopName(input: string): string {
  const clean = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  if (clean.length >= 3) return clean;
  return `shop-${Math.random().toString(36).slice(2, 7)}`;
}

export const ShopStudioModal: React.FC<ShopStudioModalProps> = ({
  open,
  editingShop,
  profile,
  preferredCurrency,
  isOnline,
  onClose,
  onSuccess,
  onRequireAuth,
}) => {
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEditedManually, setSlugEditedManually] = useState(false);
  const [emoji, setEmoji] = useState('🏪');
  const [tagline, setTagline] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState(MARKET_CATEGORIES[1]);
  const [country, setCountry] = useState(profile?.country || 'United States');
  const [cityOrVillage, setCityOrVillage] = useState(profile?.cityOrVillage || 'San Francisco');
  const [settlementType, setSettlementType] = useState<SettlementType>(profile?.settlementType || 'city');
  const [currency, setCurrency] = useState(preferredCurrency || 'USD');
  const [linkedProfileType, setLinkedProfileType] = useState<
    'personal' | 'business' | 'company_owner' | 'creator'
  >('business');
  const [businessHours, setBusinessHours] = useState('Mon–Sat · 09:00–20:00');
  const [returnPolicy, setReturnPolicy] = useState('14-day hassle-free returns & buyer protection');
  const [bannerUrl, setBannerUrl] = useState(SHOP_BANNER_PRESETS[0].url);
  const [logoUrl, setLogoUrl] = useState('');
  const [acceptsWallet, setAcceptsWallet] = useState(true);
  const [acceptsCod, setAcceptsCod] = useState(true);
  const [globalShipping, setGlobalShipping] = useState(true);
  const [localPickup, setLocalPickup] = useState(true);
  const [status, setStatus] = useState<'active' | 'paused'>('active');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const detectedGeo = React.useMemo(() => detectUserCountryAndCurrency(), []);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    if (editingShop) {
      setName(editingShop.name);
      setSlug(editingShop.slug);
      setSlugEditedManually(true);
      setEmoji(editingShop.emoji || '🏪');
      setTagline(editingShop.tagline || '');
      setDescription(editingShop.description || '');
      setCategory(editingShop.category || MARKET_CATEGORIES[1]);
      setCountry(editingShop.country || profile?.country || detectedGeo.country);
      setCityOrVillage(editingShop.cityOrVillage || profile?.cityOrVillage || 'Global Hub');
      setSettlementType(editingShop.settlementType || 'city');
      setCurrency(editingShop.currency || preferredCurrency || detectedGeo.currencyCode);
      setLinkedProfileType(editingShop.linkedProfileType || 'business');
      setBusinessHours(editingShop.businessHours || 'Mon–Sat · 09:00–20:00');
      setReturnPolicy(editingShop.returnPolicy || '14-day buyer protection');
      setBannerUrl(editingShop.bannerUrl || SHOP_BANNER_PRESETS[0].url);
      setLogoUrl(editingShop.logoUrl || '');
      setAcceptsWallet(editingShop.acceptsWallet);
      setAcceptsCod(editingShop.acceptsCod);
      setGlobalShipping(editingShop.globalShipping);
      setLocalPickup(editingShop.localPickup);
      setStatus(editingShop.status);
    } else {
      const defaultCountry = profile?.country || detectedGeo.country;
      setName('');
      setSlug('');
      setSlugEditedManually(false);
      setEmoji('🏪');
      setTagline('');
      setDescription('');
      setCategory(MARKET_CATEGORIES[1]);
      setCountry(defaultCountry);
      setCityOrVillage(profile?.cityOrVillage || 'Global Hub');
      setSettlementType(profile?.settlementType || 'city');
      setCurrency(preferredCurrency || getCurrencyForCountry(defaultCountry));
      setLinkedProfileType('business');
      setBusinessHours('Mon–Sat · 09:00–20:00');
      setReturnPolicy('14-day hassle-free returns & ShareKaroo Wallet protection');
      setBannerUrl(SHOP_BANNER_PRESETS[0].url);
      setLogoUrl(profile?.avatarUrl || '');
      setAcceptsWallet(true);
      setAcceptsCod(true);
      setGlobalShipping(true);
      setLocalPickup(true);
      setStatus('active');
    }
  }, [open, editingShop, profile, preferredCurrency, detectedGeo]);

  const handleNameChange = (val: string) => {
    setName(val);
    if (!slugEditedManually) {
      setSlug(slugifyShopName(val));
    }
  };

  const handleUploadImage = async (file: File, target: 'banner' | 'logo') => {
    setErrorMsg(null);
    try {
      const compressed = await compressImageToDataUrl(
        file,
        target === 'banner' ? 720 : 280,
        0.72
      );
      if (compressed.length > 65536) {
        setErrorMsg('Compressed image exceeds storage limit. Please upload a smaller image.');
        return;
      }
      if (target === 'banner') {
        setBannerUrl(compressed);
      } else {
        setLogoUrl(compressed);
      }
    } catch {
      setErrorMsg('Unable to process image. Please use a smaller JPG or PNG photo.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) {
      onRequireAuth();
      return;
    }
    if (!isOnline) {
      setErrorMsg('Internet connection required to publish your Shop storefront.');
      return;
    }

    const cleanName = name.trim().slice(0, VALIDATION_LIMITS.SHOP_NAME_MAX);
    const cleanDesc = description.trim().slice(0, VALIDATION_LIMITS.SHOP_DESC_MAX);
    const finalSlug = slugifyShopName(slug.trim() || cleanName);

    if (cleanName.length < 2) {
      setErrorMsg('Shop name must be at least 2 characters.');
      return;
    }
    if (cleanDesc.length < 4) {
      setErrorMsg('Please enter at least 4 characters describing what your shop offers.');
      return;
    }
    if (!VALIDATION_LIMITS.SHOP_SLUG_REGEX.test(finalSlug)) {
      setErrorMsg('Shop handle must be 3–36 lowercase letters, numbers, or hyphens.');
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      const payload = {
        name: cleanName,
        slug: finalSlug,
        emoji,
        tagline: tagline.trim().slice(0, VALIDATION_LIMITS.SHOP_TAGLINE_MAX),
        description: cleanDesc,
        category,
        logoUrl,
        bannerUrl,
        country: (country.trim() || profile.country).slice(0, 64),
        cityOrVillage: (cityOrVillage.trim() || profile.cityOrVillage).slice(0, 80),
        settlementType,
        currency: currency || 'USD',
        linkedProfileType,
        businessHours: businessHours.trim().slice(0, 64),
        returnPolicy: returnPolicy.trim().slice(0, 200),
        acceptsWallet,
        acceptsCod,
        globalShipping,
        localPickup,
        status,
        updatedAt: serverTimestamp(),
      };

      if (editingShop) {
        await updateDoc(doc(db, 'shops', editingShop.id), payload);
        onSuccess(
          {
            ...editingShop,
            ...payload,
          },
          false
        );
      } else {
        const shopRef = doc(collection(db, 'shops'));
        const createData = {
          ownerId: profile.uid,
          ownerUsername: profile.username,
          ownerName: profile.displayName,
          ownerVerified: profile.verifiedIdentity,
          ...payload,
          followersCount: 0,
          productsCount: 0,
          ordersCount: 0,
          createdAt: serverTimestamp(),
        };
        await setDoc(shopRef, createData);
        onSuccess(
          {
            id: shopRef.id,
            ...createData,
          },
          true
        );
      }
      onClose();
    } catch (error) {
      setErrorMsg('Failed to save shop settings. Please verify your inputs and try again.');
      handleFirestoreError(
        error,
        editingShop ? OperationType.UPDATE : OperationType.CREATE,
        editingShop ? `shops/${editingShop.id}` : 'shops'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[92vh] flex flex-col overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/60 flex items-center justify-center text-lg">
                  {emoji}
                </span>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Store className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                    <span>{editingShop ? 'Edit Shop Storefront' : 'Create Your Global Shop'}</span>
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Launch a branded multi-currency storefront linked to your Business, Company, or Creator profile.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close shop builder"
                className="p-2 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
              {/* Banner Preview */}
              <div className="space-y-2">
                <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 h-32 bg-slate-900">
                  <img
                    src={bannerUrl}
                    alt="Shop storefront cover"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover opacity-80"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-transparent flex items-end justify-between p-3">
                    <div className="flex items-center gap-2.5">
                      <span className="w-10 h-10 rounded-xl bg-white/95 dark:bg-slate-900 border border-white/40 flex items-center justify-center text-xl shadow-sm">
                        {emoji}
                      </span>
                      <div>
                        <p className="text-sm font-bold text-white">
                          {name.trim() || 'Your Shop Name'}
                        </p>
                        <p className="text-[11px] text-teal-200 font-mono">
                          sharekaroo.shop/{slug || 'your-store'}
                        </p>
                      </div>
                    </div>

                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/90 text-slate-900 text-[11px] font-semibold cursor-pointer hover:bg-white">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload Cover</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (f) handleUploadImage(f, 'banner');
                        }}
                      />
                    </label>
                  </div>
                </div>

                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {SHOP_BANNER_PRESETS.map((preset) => (
                    <button
                      key={preset.url}
                      type="button"
                      onClick={() => setBannerUrl(preset.url)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border whitespace-nowrap shrink-0 ${
                        bannerUrl === preset.url
                          ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300'
                          : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Shop Emblem Emojis */}
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Shop Emblem Emoji
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {SHOP_EMOJI_OPTIONS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setEmoji(em)}
                      className={`w-9 h-9 rounded-lg border text-base flex items-center justify-center transition-transform ${
                        emoji === em
                          ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/60 scale-105'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {em}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Shop Name *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={VALIDATION_LIMITS.SHOP_NAME_MAX}
                    value={name}
                    onChange={(e) => handleNameChange(e.target.value)}
                    placeholder="e.g., Kyoto Craft Collective"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Storefront Handle (slug)
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={36}
                    value={slug}
                    onChange={(e) => {
                      setSlugEditedManually(true);
                      setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
                    }}
                    placeholder="kyoto-craft-collective"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 min-h-[40px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Tagline
                  </label>
                  <input
                    type="text"
                    maxLength={VALIDATION_LIMITS.SHOP_TAGLINE_MAX}
                    value={tagline}
                    onChange={(e) => setTagline(e.target.value)}
                    placeholder="Handcrafted goods shipped from island artisans"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Primary Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                  >
                    {MARKET_CATEGORIES.filter((c) => c !== 'All').map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Shop Description *
                </label>
                <textarea
                  rows={2}
                  required
                  maxLength={VALIDATION_LIMITS.SHOP_DESC_MAX}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Share your brand story, quality standards, and fulfillment speeds..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                    Shop Location &amp; Currency
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const geo = detectUserCountryAndCurrency();
                      setCountry(geo.country);
                      setCurrency(geo.currencyCode);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/50 text-[11px] font-semibold text-teal-700 dark:text-teal-300 hover:bg-teal-100"
                  >
                    <Compass className="w-3 h-3" />
                    <span>Auto-Detect ({detectedGeo.country} · {detectedGeo.currencyCode})</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <select
                    aria-label="Shop country"
                    value={country}
                    onChange={(e) => {
                      const nextCountry = e.target.value;
                      setCountry(nextCountry);
                      if (!editingShop) {
                        setCurrency(getCurrencyForCountry(nextCountry));
                      }
                    }}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                  >
                    {ALL_COUNTRIES_LIST.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={cityOrVillage}
                    onChange={(e) => setCityOrVillage(e.target.value)}
                    placeholder="City / Island / Village"
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                  />
                  <select
                    aria-label="Shop settlement type"
                    value={settlementType}
                    onChange={(e) => setSettlementType(e.target.value as SettlementType)}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                  >
                    <option value="city">🏙️ City</option>
                    <option value="island">🏝️ Island</option>
                    <option value="village">🏡 Village</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Shop Currency (Defaults: USD, EUR, GBP or choose from 160+ world currencies)
                  </span>
                  <CurrencySelector
                    value={currency}
                    onChange={setCurrency}
                    showQuickDefaults
                    ariaLabel="Shop base currency"
                    title="Shop Base Currency"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">
                    Linked Profile Role
                  </label>
                  <select
                    value={linkedProfileType}
                    onChange={(e) =>
                      setLinkedProfileType(
                        e.target.value as 'personal' | 'business' | 'company_owner' | 'creator'
                      )
                    }
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[38px]"
                  >
                    <option value="business">🏪 Business &amp; Merchant</option>
                    <option value="company_owner">🏢 Company Owner HQ</option>
                    <option value="creator">✨ Creator Merch</option>
                    <option value="personal">👤 Personal Store</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">
                    Store Hours
                  </label>
                  <input
                    type="text"
                    maxLength={64}
                    value={businessHours}
                    onChange={(e) => setBusinessHours(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[38px]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">
                    Shop Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as 'active' | 'paused')}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[38px]"
                  >
                    <option value="active">✅ Open for Orders</option>
                    <option value="paused">⏸️ Temporarily Paused</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-slate-500 mb-1">
                  Return &amp; Buyer Protection Policy
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={returnPolicy}
                  onChange={(e) => setReturnPolicy(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[38px]"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                <label className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acceptsWallet}
                    onChange={(e) => setAcceptsWallet(e.target.checked)}
                    className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                  />
                  <span>💳 Wallet Escrow</span>
                </label>
                <label className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acceptsCod}
                    onChange={(e) => setAcceptsCod(e.target.checked)}
                    className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                  />
                  <span>💵 Cash on Delivery</span>
                </label>
                <label className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={globalShipping}
                    onChange={(e) => setGlobalShipping(e.target.checked)}
                    className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                  />
                  <span>✈️ Global Shipping</span>
                </label>
                <label className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={localPickup}
                    onChange={(e) => setLocalPickup(e.target.checked)}
                    className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                  />
                  <span>📍 Local Pickup</span>
                </label>
              </div>

              {errorMsg && (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {errorMsg}
                </p>
              )}

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 min-h-[40px]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || !isOnline}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-50 min-h-[40px]"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{saving ? 'Saving Shop...' : editingShop ? 'Update Storefront' : 'Launch Shop Now'}</span>
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
