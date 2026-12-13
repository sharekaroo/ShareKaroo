import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  Briefcase,
  Building2,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Crown,
  ExternalLink,
  EyeOff,
  Globe,
  KeyRound,
  Layers,
  Lock,
  Megaphone,
  MoreVertical,
  Pin,
  PinOff,
  Plus,
  RotateCcw,
  Send,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Store,
  Target,
  Trash2,
  User,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { getTimestampMillis } from '../lib/presence';
import { ROLE_TOOLKIT_META, useProfilePreferences } from '../lib/profilePreferences';
import {
  ALL_COUNTRIES_LIST,
  formatMoney,
  MARKET_CATEGORIES,
  PROFILE_TYPE_BLUEPRINTS,
} from '../data/globalLocations';
import { CurrencySelector } from './CurrencySelector';
import {
  ProfileBackgroundSource,
  resolveProfileBackground,
} from '../data/profileBackgrounds';
import {
  CareerMode,
  IdentityProfile,
  IdentityProfileType,
  PrivacyLevel,
  PublicProfile,
  ShopStore,
  VALIDATION_LIMITS,
  WorkMode,
} from '../types/sharekaroo';
import { ProfileBannerSurface } from './ProfileBannerSurface';
import { ProfileBackgroundPicker } from './ProfileBackgroundPicker';

interface MultiProfileStudioViewProps {
  profile: PublicProfile | null;
  ownIdentityProfiles: IdentityProfile[];
  publicIdentityProfiles: IdentityProfile[];
  ownShops: ShopStore[];
  directoryProfiles: PublicProfile[];
  preferredCurrency: string;
  isOnline: boolean;
  initialSelectedType?: IdentityProfileType | null;
  onClearInitialType?: () => void;
  onQuickSwitchPersona?: (type: IdentityProfileType, options?: { syncCover?: boolean }) => Promise<void> | void;
  onPrefillFeedPost?: (text: string) => void;
  onOpenAdsStudio?: () => void;
  onOpenWallet?: () => void;
  onOpenSecurity?: () => void;
  onRequireAuth: () => void;
  onVisitProfile: (target: PublicProfile) => void;
  onOpenMessage: (target: PublicProfile) => void;
  onOpenMarketplaceShops: (shopId?: string) => void;
  onGoToFeed: () => void;
}

const QUICK_MOOD_PRESETS = [
  '☕ Café & Exploring',
  '🌿 Peaceful Day',
  '✈️ Traveling',
  '🎨 Creating',
  '📚 Learning',
  '🏡 Cozy at Home',
];

const STEALTH_ALIAS_PRESETS = [
  'Obsidian Vault',
  'Private Sanctuary',
  'Encrypted Journal',
  'Whisper Node',
];

const QUICK_SKILL_PRESETS = [
  'Product Design',
  'Software Engineering',
  'Strategy & Ops',
  'Legal Advisory',
  'Finance & Tax',
  'Medicine & Health',
  'Architecture',
  'Global Logistics',
];

const BUSINESS_HOUR_PRESETS = [
  'Mon–Sat · 09:00–19:00',
  'Daily · 08:00–22:00',
  'Mon–Fri · 09:00–17:00',
  '24/7 Global Digital',
];

const CREATOR_GOAL_PRESETS = [100, 250, 500, 1000];

function isSafeHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw.trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function getProfileTypeIcon(type: IdentityProfileType) {
  switch (type) {
    case 'personal':
      return User;
    case 'private':
      return Lock;
    case 'business':
      return Store;
    case 'professional':
      return Briefcase;
    case 'company_owner':
      return Building2;
    case 'job':
      return Target;
    case 'creator':
      return Sparkles;
  }
}

export const MultiProfileStudioView: React.FC<MultiProfileStudioViewProps> = ({
  profile,
  ownIdentityProfiles,
  publicIdentityProfiles,
  ownShops,
  directoryProfiles,
  preferredCurrency,
  isOnline,
  initialSelectedType,
  onClearInitialType,
  onQuickSwitchPersona,
  onPrefillFeedPost,
  onOpenAdsStudio,
  onOpenWallet,
  onOpenSecurity,
  onRequireAuth,
  onVisitProfile,
  onOpenMessage,
  onOpenMarketplaceShops,
  onGoToFeed,
}) => {
  const [studioMode, setStudioMode] = useState<'my_hub' | 'discover'>('my_hub');
  const [selectedType, setSelectedType] = useState<IdentityProfileType>(
    initialSelectedType || profile?.activeProfileType || 'personal'
  );
  const [discoverFilter, setDiscoverFilter] = useState<IdentityProfileType | 'all'>('all');

  // Form states synchronized to selected slot
  const [displayTitle, setDisplayTitle] = useState('');
  const [headline, setHeadline] = useState('');
  const [bio, setBio] = useState('');
  const [visibility, setVisibility] = useState<PrivacyLevel>('public');
  const [country, setCountry] = useState('United States');
  const [locationName, setLocationName] = useState('San Francisco');
  const [currency, setCurrency] = useState(preferredCurrency || 'USD');
  const [category, setCategory] = useState('Technology');
  const [skillsInput, setSkillsInput] = useState('');

  // Role-specific tool fields
  const [statusMood, setStatusMood] = useState('');
  const [disappearingHours, setDisappearingHours] = useState<number>(24);
  const [redactLocation, setRedactLocation] = useState(true);
  const [stealthMode, setStealthMode] = useState(true);

  const [shopId, setShopId] = useState('');
  const [taxIdLabel, setTaxIdLabel] = useState('');
  const [businessHours, setBusinessHours] = useState('Mon–Sat · 09:00–19:00');
  const [ctaLabel, setCtaLabel] = useState('Shop Catalog');
  const [acceptsWallet, setAcceptsWallet] = useState(true);
  const [acceptsCod, setAcceptsCod] = useState(true);

  const [experienceYears, setExperienceYears] = useState('5');
  const [hourlyRateUsd, setHourlyRateUsd] = useState('75');
  const [portfolioUrl, setPortfolioUrl] = useState('');
  const [bookingEnabled, setBookingEnabled] = useState(true);

  const [companyName, setCompanyName] = useState('');
  const [companyStage, setCompanyStage] = useState('Startup');
  const [teamSize, setTeamSize] = useState('1-10');
  const [regCountry, setRegCountry] = useState('United States');
  const [hiringActive, setHiringActive] = useState(true);

  const [jobTitle, setJobTitle] = useState('');
  const [careerMode, setCareerMode] = useState<CareerMode>('open_to_work');
  const [workMode, setWorkMode] = useState<WorkMode>('remote');
  const [salaryMinUsd, setSalaryMinUsd] = useState('60000');
  const [salaryMaxUsd, setSalaryMaxUsd] = useState('120000');
  const [noticePeriod, setNoticePeriod] = useState('2 Weeks');
  const [relocationReady, setRelocationReady] = useState(true);
  const [resumeSummary, setResumeSummary] = useState('');

  const [subscriberPerk, setSubscriberPerk] = useState('');
  const [giftGoalUsd, setGiftGoalUsd] = useState('250');
  const [publishCadence, setPublishCadence] = useState('3x Weekly');
  const [sponsorsOpen, setSponsorsOpen] = useState(true);
  const [dmRoutingOpen, setDmRoutingOpen] = useState(true);
  const [backgroundValue, setBackgroundValue] = useState<ProfileBackgroundSource>(() => {
    const r = resolveProfileBackground(null, 'personal');
    return {
      backgroundMode: r.mode,
      backgroundPreset: r.presetId,
      backgroundImageUrl: r.imageUrl || '',
      backgroundTint: r.tint,
    };
  });
  const [syncBgToMain, setSyncBgToMain] = useState(false);
  const [activateOnSave, setActivateOnSave] = useState(true);
  const [copiedCard, setCopiedCard] = useState(false);

  const [saving, setSaving] = useState(false);
  const [activating, setActivating] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [showMasterControls, setShowMasterControls] = useState(false);
  const [slotMenuOpen, setSlotMenuOpen] = useState<IdentityProfileType | null>(null);
  const [bulkUpdating, setBulkUpdating] = useState(false);
  const slotRailRef = useRef<HTMLDivElement | null>(null);

  const { prefs, updatePrefs, togglePinType, movePinOrder } = useProfilePreferences(profile?.uid);

  const handleBulkDmRouting = async (allowDm: boolean) => {
    if (!profile || !isOnline || ownIdentityProfiles.length === 0) return;
    setBulkUpdating(true);
    setFeedback(null);
    try {
      await Promise.all(
        ownIdentityProfiles.map((slot) =>
          updateDoc(doc(db, 'identityProfiles', slot.id), {
            dmRoutingOpen: slot.profileType === 'private' ? false : allowDm,
            updatedAt: serverTimestamp(),
          })
        )
      );
      setFeedback(
        allowDm
          ? 'Main Account enabled encrypted DMs across all public/circle role profiles.'
          : 'Main Account locked incoming DMs across all sub-profiles.'
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'identityProfiles');
    } finally {
      setBulkUpdating(false);
    }
  };

  const scrollSlotRail = (dir: 'left' | 'right') => {
    if (!slotRailRef.current) return;
    slotRailRef.current.scrollBy({ left: dir === 'left' ? -240 : 240, behavior: 'smooth' });
  };

  useEffect(() => {
    if (initialSelectedType) {
      setStudioMode('my_hub');
      setSelectedType(initialSelectedType);
      onClearInitialType?.();
    }
  }, [initialSelectedType, onClearInitialType]);

  const profileByType = useMemo(() => {
    const map: Partial<Record<IdentityProfileType, IdentityProfile>> = {};
    for (const item of ownIdentityProfiles) {
      map[item.profileType] = item;
    }
    return map;
  }, [ownIdentityProfiles]);

  const activeBlueprint = useMemo(
    () =>
      PROFILE_TYPE_BLUEPRINTS.find((b) => b.type === selectedType) ||
      PROFILE_TYPE_BLUEPRINTS[0],
    [selectedType]
  );

  const existingSlot = profileByType[selectedType];
  const lastSyncKeyRef = useRef<string>('');
  const syncKey = `${selectedType}_${existingSlot ? getTimestampMillis(existingSlot.updatedAt) || existingSlot.id : 'new'}_${profile?.uid || 'anon'}`;

  useEffect(() => {
    if (!existingSlot && !shopId && ownShops[0]?.id) {
      setShopId(ownShops[0].id);
    }
  }, [existingSlot, shopId, ownShops]);

  useEffect(() => {
    if (lastSyncKeyRef.current === syncKey) return;
    lastSyncKeyRef.current = syncKey;
    setConfirmDelete(false);
    setFeedback(null);
    const bp = PROFILE_TYPE_BLUEPRINTS.find((b) => b.type === selectedType) || PROFILE_TYPE_BLUEPRINTS[0];
    const ex = profileByType[selectedType];

    if (ex) {
      setDisplayTitle(ex.displayTitle || '');
      setHeadline(ex.headline || '');
      setBio(ex.bio || '');
      setVisibility(selectedType === 'private' ? 'private' : ex.visibility || 'public');
      setCountry(ex.country || profile?.country || 'United States');
      setLocationName(ex.locationName || profile?.cityOrVillage || 'San Francisco');
      setCurrency(ex.currency || preferredCurrency || 'USD');
      setCategory(ex.category || 'Technology');
      setSkillsInput((ex.skills || []).join(', '));
      setStatusMood(ex.statusMood || '');
      setDisappearingHours(ex.disappearingHours ?? 24);
      setRedactLocation(ex.redactLocation ?? true);
      setStealthMode(ex.stealthMode ?? true);
      setShopId(ex.shopId || '');
      setTaxIdLabel(ex.taxIdLabel || '');
      setBusinessHours(ex.businessHours || 'Mon–Sat · 09:00–19:00');
      setCtaLabel(ex.ctaLabel || 'Shop Catalog');
      setAcceptsWallet(ex.acceptsWallet ?? true);
      setAcceptsCod(ex.acceptsCod ?? true);
      setExperienceYears(String(ex.experienceYears ?? 5));
      setHourlyRateUsd(String(ex.hourlyRateUsd ?? 75));
      setPortfolioUrl(ex.portfolioUrl || '');
      setBookingEnabled(ex.bookingEnabled ?? true);
      setCompanyName(ex.companyName || '');
      setCompanyStage(ex.companyStage || 'Startup');
      setTeamSize(ex.teamSize || '1-10');
      setRegCountry(ex.regCountry || profile?.country || 'United States');
      setHiringActive(ex.hiringActive ?? true);
      setJobTitle(ex.jobTitle || '');
      setCareerMode(ex.careerMode || 'open_to_work');
      setWorkMode(ex.workMode || 'remote');
      setSalaryMinUsd(String(ex.salaryMinUsd ?? 60000));
      setSalaryMaxUsd(String(ex.salaryMaxUsd ?? 120000));
      setNoticePeriod(ex.noticePeriod || '2 Weeks');
      setRelocationReady(ex.relocationReady ?? true);
      setResumeSummary(ex.resumeSummary || '');
      setSubscriberPerk(ex.subscriberPerk || '');
      setGiftGoalUsd(String(ex.giftGoalUsd ?? 250));
      setPublishCadence(ex.publishCadence || '3x Weekly');
      setSponsorsOpen(ex.sponsorsOpen ?? true);
      setDmRoutingOpen(ex.dmRoutingOpen ?? true);
      const resolvedBg = resolveProfileBackground(ex, selectedType);
      setBackgroundValue({
        backgroundMode: resolvedBg.mode,
        backgroundPreset: resolvedBg.presetId,
        backgroundImageUrl: resolvedBg.imageUrl || '',
        backgroundTint: resolvedBg.tint,
      });
      setSyncBgToMain(false);
    } else {
      const baseName = profile?.displayName || 'Explorer';
      setDisplayTitle(
        selectedType === 'private'
          ? 'Private Vault'
          : selectedType === 'personal'
          ? baseName
          : `${baseName} · ${bp.shortLabel}`
      );
      setHeadline(bp.defaultHeadline);
      setBio('');
      setVisibility(bp.defaultVisibility);
      setCountry(profile?.country || 'United States');
      setLocationName(profile?.cityOrVillage || 'San Francisco');
      setCurrency(preferredCurrency || 'USD');
      setCategory('Technology');
      setSkillsInput('');
      setStatusMood('🌍 Connected globally');
      setDisappearingHours(24);
      setRedactLocation(true);
      setStealthMode(true);
      setShopId(ownShops[0]?.id || '');
      setTaxIdLabel('');
      setBusinessHours('Mon–Sat · 09:00–19:00');
      setCtaLabel('Shop Catalog');
      setAcceptsWallet(true);
      setAcceptsCod(true);
      setExperienceYears('4');
      setHourlyRateUsd('75');
      setPortfolioUrl('');
      setBookingEnabled(true);
      setCompanyName('');
      setCompanyStage('Startup');
      setTeamSize('1-10');
      setRegCountry(profile?.country || 'United States');
      setHiringActive(true);
      setJobTitle('');
      setCareerMode('open_to_work');
      setWorkMode('remote');
      setSalaryMinUsd('60000');
      setSalaryMaxUsd('120000');
      setNoticePeriod('2 Weeks');
      setRelocationReady(true);
      setResumeSummary('');
      setSubscriberPerk('Early access dispatches & Q&A');
      setGiftGoalUsd('250');
      setPublishCadence('3x Weekly');
      setSponsorsOpen(true);
      setDmRoutingOpen(selectedType !== 'private');
      const defaultBg = resolveProfileBackground(null, selectedType);
      setBackgroundValue({
        backgroundMode: defaultBg.mode,
        backgroundPreset: defaultBg.presetId,
        backgroundImageUrl: defaultBg.imageUrl || '',
        backgroundTint: defaultBg.tint,
      });
      setSyncBgToMain(false);
    }
  }, [syncKey, selectedType, profileByType, profile, preferredCurrency, ownShops]);

  const parsedSkills = useMemo(() => {
    return skillsInput
      .split(',')
      .map((s) => s.trim().slice(0, 40))
      .filter(Boolean)
      .slice(0, 12);
  }, [skillsInput]);

  const handleSaveSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) {
      onRequireAuth();
      return;
    }
    if (!isOnline) {
      setFeedback('Internet connection required to sync profile slot.');
      return;
    }

    const cleanTitle = (displayTitle.trim() || activeBlueprint.label).slice(
      0,
      VALIDATION_LIMITS.IDENTITY_TITLE_MAX
    );
    const docId = `${profile.uid}_${selectedType}`;
    const safeVisibility: PrivacyLevel = selectedType === 'private' ? 'private' : visibility;

    setSaving(true);
    setFeedback(null);
    try {
      const resolvedBg = resolveProfileBackground(backgroundValue, selectedType);
      const payload: Record<string, unknown> = {
        ownerId: profile.uid,
        ownerUsername: profile.username,
        profileType: selectedType,
        displayTitle: cleanTitle,
        headline: headline.trim().slice(0, VALIDATION_LIMITS.IDENTITY_HEADLINE_MAX),
        bio: bio.trim().slice(0, VALIDATION_LIMITS.IDENTITY_BIO_MAX),
        emojiBadge: activeBlueprint.emoji,
        visibility: safeVisibility,
        country: (country.trim() || profile.country).slice(0, 64),
        locationName: (locationName.trim() || profile.cityOrVillage).slice(0, 80),
        currency: (currency || 'USD').slice(0, 6),
        category: category.trim().slice(0, 48),
        skills: parsedSkills,
        dmRoutingOpen,
        backgroundMode: resolvedBg.mode,
        backgroundPreset: resolvedBg.presetId.slice(0, VALIDATION_LIMITS.BG_PRESET_MAX),
        backgroundImageUrl: (backgroundValue.backgroundImageUrl || '').slice(0, VALIDATION_LIMITS.BG_IMAGE_MAX),
        backgroundTint: resolvedBg.tint,
        updatedAt: serverTimestamp(),
      };

      if (selectedType === 'personal') {
        payload.statusMood = statusMood.trim().slice(0, 100);
      } else if (selectedType === 'private') {
        payload.disappearingHours = [0, 24, 168].includes(disappearingHours) ? disappearingHours : 24;
        payload.redactLocation = redactLocation;
        payload.stealthMode = stealthMode;
      } else if (selectedType === 'business') {
        payload.shopId = shopId.trim().slice(0, 128);
        payload.taxIdLabel = taxIdLabel.trim().slice(0, 48);
        payload.businessHours = businessHours.trim().slice(0, 64);
        payload.ctaLabel = ctaLabel.trim().slice(0, 40);
        payload.acceptsWallet = acceptsWallet;
        payload.acceptsCod = acceptsCod;
      } else if (selectedType === 'professional') {
        payload.experienceYears = Math.min(80, Math.max(0, Number(experienceYears) || 0));
        payload.hourlyRateUsd = Math.min(50000, Math.max(0, Number(hourlyRateUsd) || 0));
        payload.portfolioUrl = portfolioUrl.trim().slice(0, 240);
        payload.bookingEnabled = bookingEnabled;
      } else if (selectedType === 'company_owner') {
        payload.companyName = companyName.trim().slice(0, 80);
        payload.companyStage = companyStage.trim().slice(0, 32);
        payload.teamSize = teamSize.trim().slice(0, 24);
        payload.regCountry = regCountry.trim().slice(0, 64);
        payload.portfolioUrl = portfolioUrl.trim().slice(0, 240);
        payload.shopId = shopId.trim().slice(0, 128);
        payload.hiringActive = hiringActive;
      } else if (selectedType === 'job') {
        payload.jobTitle = jobTitle.trim().slice(0, 80);
        payload.careerMode = careerMode;
        payload.workMode = workMode;
        const parsedMin = Math.min(10000000, Math.max(0, Number(salaryMinUsd) || 0));
        const parsedMax = Math.min(10000000, Math.max(0, Number(salaryMaxUsd) || 0));
        payload.salaryMinUsd = parsedMin;
        payload.salaryMaxUsd = parsedMax > 0 && parsedMax < parsedMin ? parsedMin : parsedMax;
        payload.noticePeriod = noticePeriod.trim().slice(0, 40);
        payload.relocationReady = relocationReady;
        payload.resumeSummary = resumeSummary.trim().slice(0, 600);
      } else if (selectedType === 'creator') {
        payload.subscriberPerk = subscriberPerk.trim().slice(0, 160);
        payload.giftGoalUsd = Math.min(1000000, Math.max(0, Number(giftGoalUsd) || 0));
        payload.publishCadence = publishCadence.trim().slice(0, 32);
        payload.sponsorsOpen = sponsorsOpen;
        payload.portfolioUrl = portfolioUrl.trim().slice(0, 240);
      }

      if (existingSlot) {
        const updateFields = { ...payload };
        delete updateFields.ownerId;
        delete updateFields.ownerUsername;
        delete updateFields.profileType;
        await updateDoc(doc(db, 'identityProfiles', docId), updateFields);
      } else {
        await setDoc(doc(db, 'identityProfiles', docId), {
          ...payload,
          createdAt: serverTimestamp(),
        });
      }

      // Sync active label (when newly created/switched or matching active) and optionally main cover
      const shouldActivate =
        activateOnSave || !profile.activeProfileType || profile.activeProfileType === selectedType;
      if (shouldActivate || syncBgToMain) {
        const publicPatch: Record<string, unknown> = {
          updatedAt: serverTimestamp(),
        };
        if (shouldActivate) {
          publicPatch.activeProfileType = selectedType;
          publicPatch.activeProfileLabel = `${activeBlueprint.emoji} ${activeBlueprint.shortLabel}`;
        }
        if (syncBgToMain) {
          publicPatch.backgroundMode = resolvedBg.mode;
          publicPatch.backgroundPreset = resolvedBg.presetId.slice(0, VALIDATION_LIMITS.BG_PRESET_MAX);
          publicPatch.backgroundImageUrl = (backgroundValue.backgroundImageUrl || '').slice(0, VALIDATION_LIMITS.BG_IMAGE_MAX);
          publicPatch.backgroundTint = resolvedBg.tint;
        }
        await updateDoc(doc(db, 'publicProfiles', profile.uid), publicPatch);
      }

      setFeedback(
        shouldActivate
          ? `${activeBlueprint.emoji} ${activeBlueprint.label} saved and switched live under @${profile.username}.`
          : `${activeBlueprint.emoji} ${activeBlueprint.label} saved with unique background under @${profile.username}.`
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `identityProfiles/${docId}`);
    } finally {
      setSaving(false);
    }
  };

  const toggleSkillChip = (skill: string) => {
    const current = parsedSkills;
    if (current.some((s) => s.toLowerCase() === skill.toLowerCase())) {
      setSkillsInput(current.filter((s) => s.toLowerCase() !== skill.toLowerCase()).join(', '));
    } else if (current.length < 12) {
      setSkillsInput([...current, skill].join(', '));
    }
  };

  const buildRoleDispatchTemplate = (): string => {
    const baseName = displayTitle.trim() || profile?.displayName || activeBlueprint.shortLabel;
    switch (selectedType) {
      case 'personal':
        return `${statusMood || '✨'} ${baseName} check-in from ${locationName}, ${country}: `;
      case 'business':
        return `🏪 ${baseName} · ${category} (${businessHours}): New arrivals & ${ctaLabel}! Message us or browse our ShareKaroo shop.`;
      case 'professional':
        return `💼 ${baseName} · ${category} Consultant (${experienceYears || 0} yrs exp · ${formatMoney(Number(hourlyRateUsd) || 0, currency)}/hr). Booking open for consultations!`;
      case 'company_owner':
        return `🏢 ${companyName.trim() || baseName} (${companyStage} · ${teamSize}): ${hiringActive ? 'Actively hiring & building partnerships globally!' : 'Latest executive update:'} `;
      case 'job':
        return careerMode === 'hiring_talent'
          ? `📣 Hiring for ${jobTitle.trim() || 'Team Specialist'} (${workMode} · ${formatMoney(Number(salaryMinUsd) || 0, currency)}–${formatMoney(Number(salaryMaxUsd) || 0, currency)}/yr). Apply via encrypted DM!`
          : `🎯 Open to ${jobTitle.trim() || 'New Opportunities'} (${workMode} · Notice: ${noticePeriod}). ${resumeSummary.trim().slice(0, 140)}`;
      case 'creator':
        return `✨ ${baseName} Creator Dispatch (${publishCadence}): ${subscriberPerk || 'Exclusive stories & community updates'}!`;
      case 'private':
      default:
        return `🔒 Encrypted personal note from ${locationName}: `;
    }
  };

  const handleCopyRoleCard = async () => {
    if (!profile) return;
    const summaryLines = [
      `${activeBlueprint.emoji} ${displayTitle.trim() || activeBlueprint.label} (@${profile.username})`,
      headline.trim() ? headline.trim() : activeBlueprint.defaultHeadline,
      `Location: ${locationName}, ${country} · Currency: ${currency}`,
      selectedType === 'professional'
        ? `Rate: ${formatMoney(Number(hourlyRateUsd) || 0, currency)}/hr · ${experienceYears} yrs exp`
        : selectedType === 'job'
        ? `Role: ${jobTitle || 'Specialist'} (${workMode}) · ${formatMoney(Number(salaryMinUsd) || 0, currency)}–${formatMoney(Number(salaryMaxUsd) || 0, currency)}/yr`
        : selectedType === 'company_owner'
        ? `Company: ${companyName || displayTitle} (${companyStage} · ${teamSize})`
        : selectedType === 'business'
        ? `Hours: ${businessHours} · ${ctaLabel}`
        : selectedType === 'creator'
        ? `Cadence: ${publishCadence} · Goal: ${formatMoney(Number(giftGoalUsd) || 0, currency)}/mo`
        : statusMood
        ? `Mood: ${statusMood}`
        : '',
      isSafeHttpUrl(portfolioUrl) ? `Link: ${portfolioUrl.trim()}` : '',
    ].filter(Boolean);
    try {
      await navigator.clipboard.writeText(summaryLines.join('\n'));
      setCopiedCard(true);
      window.setTimeout(() => setCopiedCard(false), 2000);
    } catch {
      setFeedback('Could not access clipboard on this browser.');
    }
  };

  const handleActivateSlot = async (targetType: IdentityProfileType = selectedType) => {
    if (!profile || !isOnline) return;
    const targetBp =
      PROFILE_TYPE_BLUEPRINTS.find((b) => b.type === targetType) || activeBlueprint;
    if (!profileByType[targetType]) {
      setSelectedType(targetType);
      setFeedback(`Customize and save ${targetBp.shortLabel} first, then switch anytime in 1 tap.`);
      return;
    }
    setActivating(true);
    try {
      if (onQuickSwitchPersona) {
        await onQuickSwitchPersona(targetType);
      } else {
        await updateDoc(doc(db, 'publicProfiles', profile.uid), {
          activeProfileType: targetType,
          activeProfileLabel: `${targetBp.emoji} ${targetBp.shortLabel}`,
          updatedAt: serverTimestamp(),
        });
      }
      setFeedback(`Switched active persona to ${targetBp.emoji} ${targetBp.label}.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `publicProfiles/${profile.uid}`);
    } finally {
      setActivating(false);
    }
  };

  const handleDeleteSlot = async () => {
    if (!profile || !existingSlot || !isOnline) return;
    const docId = `${profile.uid}_${selectedType}`;
    try {
      await deleteDoc(doc(db, 'identityProfiles', docId));
      if (profile.activeProfileType === selectedType) {
        await updateDoc(doc(db, 'publicProfiles', profile.uid), {
          activeProfileType: 'personal',
          activeProfileLabel: '👤 Personal',
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      setConfirmDelete(false);
      setFeedback(`${activeBlueprint.label} removed from your 7-profile vault.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `identityProfiles/${docId}`);
    }
  };

  const createdCount = ownIdentityProfiles.length;

  const filteredPublicIdentities = useMemo(() => {
    return publicIdentityProfiles.filter((ip) => {
      if (ip.profileType === 'private') return false;
      if (discoverFilter !== 'all' && ip.profileType !== discoverFilter) return false;
      return true;
    });
  }, [publicIdentityProfiles, discoverFilter]);

  const resolveOwnerProfile = (ip: IdentityProfile): PublicProfile => {
    const found = directoryProfiles.find((p) => p.uid === ip.ownerId);
    if (found) return found;
    return {
      uid: ip.ownerId,
      username: ip.ownerUsername,
      displayName: ip.displayTitle,
      bio: ip.bio || '',
      avatarUrl: '',
      country: ip.country,
      cityOrVillage: ip.locationName,
      settlementType: 'city',
      language: 'en',
      verifiedIdentity: false,
      privacyLevel: 'public',
      followersCount: 0,
      followingCount: 0,
      postsCount: 0,
    };
  };

  return (
    <div className="space-y-6 relative">
      {/* Three-Line (☰) Studio Slide-Over Navigation Drawer */}
      {/* Studio Hero Header */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Layers className="w-5 h-5 text-teal-600 dark:text-teal-400" />
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                7-Profile Multi-Identity Studio
              </h1>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xl">
              Every role belongs to your single Main Account{' '}
              <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                {profile ? `@${profile.username}` : 'ShareKaroo'}
              </span>{' '}
              — customize role-only tools, pin favorites for 1-tap switching, and control everything from your Main Profile.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            {profile && (
              <button
                type="button"
                onClick={() => setShowMasterControls((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold min-h-[40px] ${
                  showMasterControls
                    ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Crown className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>Main Master Controls</span>
              </button>
            )}
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setStudioMode('my_hub')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap min-h-[34px] ${
                  studioMode === 'my_hub'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                My 7 Profiles ({createdCount}/7)
              </button>
              <button
                type="button"
                onClick={() => setStudioMode('discover')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap min-h-[34px] ${
                  studioMode === 'discover'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Global Directory ({filteredPublicIdentities.length})
              </button>
            </div>
          </div>
        </div>

        {/* Main Profile Master Control Center (Collapsible) */}
        {profile && studioMode === 'my_hub' && showMasterControls && (
          <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/40 dark:bg-amber-950/20 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Crown className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  Main Account Master Controller (@{profile.username})
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Manage global rules across all 7 role profiles, pinned shortcuts, and instant reset.
                </p>
              </div>
              <button
                type="button"
                disabled={activating || !isOnline}
                onClick={() => handleActivateSlot(prefs.defaultFallbackType)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold min-h-[36px]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Quick Reset to {prefs.defaultFallbackType === 'personal' ? 'Personal' : prefs.defaultFallbackType} →</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 space-y-1">
                <label className="block text-[11px] text-slate-500">
                  Instant Switch Active Persona
                </label>
                <select
                  value={profile.activeProfileType || 'personal'}
                  onChange={(e) => handleActivateSlot(e.target.value as IdentityProfileType)}
                  className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-1.5 text-xs font-semibold"
                >
                  {PROFILE_TYPE_BLUEPRINTS.map((bp) => (
                    <option key={bp.type} value={bp.type}>
                      {bp.emoji} {bp.shortLabel} {profileByType[bp.type] ? '' : '(Draft)'}
                    </option>
                  ))}
                </select>
              </div>

              <label className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 flex items-center justify-between gap-2 cursor-pointer">
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  Sync cover theme on switch
                </span>
                <input
                  type="checkbox"
                  checked={prefs.syncCoverOnSwitch}
                  onChange={(e) => updatePrefs({ syncCoverOnSwitch: e.target.checked })}
                  className="rounded text-teal-600"
                />
              </label>

              <label className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 flex items-center justify-between gap-2 cursor-pointer">
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  Show Pinned Slidebar in app
                </span>
                <input
                  type="checkbox"
                  checked={prefs.showQuickSwitchBar}
                  onChange={(e) => updatePrefs({ showQuickSwitchBar: e.target.checked })}
                  className="rounded text-teal-600"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Pinned order ({prefs.pinnedTypes.length}):{' '}
                {prefs.pinnedTypes
                  .map((t) => PROFILE_TYPE_BLUEPRINTS.find((b) => b.type === t)?.shortLabel || t)
                  .join(' · ') || 'None'}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={bulkUpdating || ownIdentityProfiles.length === 0 || !isOnline}
                  onClick={() => handleBulkDmRouting(true)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-teal-500/60"
                >
                  Open All Role DMs
                </button>
                <button
                  type="button"
                  disabled={bulkUpdating || ownIdentityProfiles.length === 0 || !isOnline}
                  onClick={() => handleBulkDmRouting(false)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-rose-700 dark:text-rose-300"
                >
                  Lock All Role DMs
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Capacity Progress Bar */}
        {profile && studioMode === 'my_hub' && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 flex-1 min-w-[220px]">
              <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <motion.div
                  className="h-full bg-teal-600 dark:bg-teal-400 rounded-full"
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.round((createdCount / 7) * 100)}%` }}
                  transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                />
              </div>
              <span className="text-xs font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {createdCount}/7 slots active
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Main Account: <strong className="text-slate-800 dark:text-slate-200">@{profile.username}</strong> · Live Role:{' '}
              <strong className="text-teal-700 dark:text-teal-300">
                {profile.activeProfileLabel || '👤 Personal'}
              </strong>
            </p>
          </div>
        )}
      </section>

      {studioMode === 'discover' ? (
        /* Global Role Discovery Grid */
        <div className="space-y-4">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setDiscoverFilter('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                discoverFilter === 'all'
                  ? 'bg-slate-900 dark:bg-teal-600 text-white'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              🌐 All Public Roles
            </button>
            {PROFILE_TYPE_BLUEPRINTS.filter((b) => b.type !== 'private').map((bp) => (
              <button
                key={bp.type}
                type="button"
                onClick={() => setDiscoverFilter(bp.type)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  discoverFilter === bp.type
                    ? 'bg-slate-900 dark:bg-teal-600 text-white'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {bp.emoji} {bp.shortLabel}
              </button>
            ))}
          </div>

          {filteredPublicIdentities.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-2">
              <Compass className="w-7 h-7 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                No public role profiles in this filter yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Create your own Business, Professional, Company Owner, or Job profile in “My 7 Profiles”.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredPublicIdentities.map((ip) => {
                const owner = resolveOwnerProfile(ip);
                const bp = PROFILE_TYPE_BLUEPRINTS.find((b) => b.type === ip.profileType);
                const cardBg = resolveProfileBackground(ip, ip.profileType);
                return (
                  <motion.div
                    key={ip.id}
                    whileHover={{ y: -2 }}
                    transition={{ duration: 0.16 }}
                    className={`rounded-xl border bg-white dark:bg-slate-900 overflow-hidden flex flex-col justify-between ${cardBg.tintTokens.borderClass}`}
                  >
                    <div>
                      <ProfileBannerSurface
                        source={ip}
                        fallbackType={ip.profileType}
                        alt={ip.displayTitle}
                        className="h-16"
                      >
                        <div className="absolute inset-x-3 bottom-2 flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-white/95 truncate">
                            {bp?.emoji} {bp?.shortLabel}
                          </span>
                          <span className="text-[10px] font-mono text-white/80 shrink-0">
                            {cardBg.label}
                          </span>
                        </div>
                      </ProfileBannerSurface>

                      <div className="p-4 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-lg shrink-0">
                              {ip.emojiBadge || bp?.emoji}
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                                {ip.displayTitle}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                @{ip.ownerUsername} · {ip.locationName}, {ip.country}
                              </p>
                            </div>
                          </div>
                        </div>

                        {ip.headline && (
                          <p className={`text-xs font-semibold ${cardBg.tintTokens.textClass}`}>
                            {ip.headline}
                          </p>
                        )}
                      {ip.bio && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                          {ip.bio}
                        </p>
                      )}

                      {/* Role Specific Highlights */}
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 space-y-0.5">
                        {ip.profileType === 'professional' && ip.hourlyRateUsd != null && (
                          <p className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
                            💼 Consulting Rate: {formatMoney(ip.hourlyRateUsd, preferredCurrency)}/hr · {ip.experienceYears || 0} yrs exp
                          </p>
                        )}
                        {ip.profileType === 'company_owner' && ip.companyName && (
                          <p className="text-slate-700 dark:text-slate-200">
                            🏢 {ip.companyName} ({ip.companyStage || 'Company'} · {ip.teamSize || 'Team'})
                          </p>
                        )}
                        {ip.profileType === 'job' && ip.jobTitle && (
                          <p className="text-slate-700 dark:text-slate-200">
                            🎯 {ip.jobTitle} · {ip.workMode || 'remote'} ·{' '}
                            {ip.careerMode === 'hiring_talent' ? 'Hiring' : 'Open to work'}
                          </p>
                        )}
                        {ip.profileType === 'business' && ip.businessHours && (
                          <p>🕒 {ip.businessHours} · {ip.taxIdLabel || 'Verified Merchant'}</p>
                        )}
                      </div>
                      </div>
                    </div>

                    <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onVisitProfile(owner)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        View Account
                      </button>
                      {ip.shopId && (
                        <button
                          type="button"
                          onClick={() => onOpenMarketplaceShops(ip.shopId)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 text-xs font-semibold"
                        >
                          <Store className="w-3.5 h-3.5" />
                          <span>Visit Shop</span>
                        </button>
                      )}
                      {profile?.uid !== ip.ownerId && ip.dmRoutingOpen !== false && (
                        <button
                          type="button"
                          onClick={() => onOpenMessage(owner)}
                          className="ml-auto inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold"
                        >
                          <Lock className="w-3 h-3" />
                          <span>Message</span>
                        </button>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
        </div>
      ) : !profile ? (
        /* Signed-out Gate */
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-4">
          <div className="grid grid-cols-4 sm:grid-cols-7 gap-2 max-w-xl mx-auto">
            {PROFILE_TYPE_BLUEPRINTS.map((bp) => (
              <div
                key={bp.type}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-2.5 text-center"
              >
                <div className="text-xl">{bp.emoji}</div>
                <p className="text-[10px] font-semibold text-slate-700 dark:text-slate-300 mt-1 truncate">
                  {bp.shortLabel}
                </p>
              </div>
            ))}
          </div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            1 ShareKaroo ID, 7 Specialized Profiles
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Sign in once to create Personal, Private Vault, Business, Professional, Company Owner, Job, and Creator profiles with dedicated tools.
          </p>
          <button
            type="button"
            onClick={onRequireAuth}
            className="px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 min-h-[40px]"
          >
            Sign In to Unlock 7 Profiles
          </button>
        </div>
      ) : (
        /* Authenticated 7-Slot Selector + Specialized Tools Editor */
        <div className="space-y-5">
          {/* Pinned Quick-Switch Slidebar with Left/Right Arrows */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <Pin className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                <span>Pinned &amp; Fast Profile Slidebar (1-Tap Switch or Edit)</span>
              </p>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => scrollSlotRail('left')}
                  aria-label="Scroll profile slidebar left"
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollSlotRail('right')}
                  aria-label="Scroll profile slidebar right"
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div
              ref={slotRailRef}
              className="flex items-center gap-2 overflow-x-auto pb-1 scroll-smooth"
            >
              {PROFILE_TYPE_BLUEPRINTS.slice()
                .sort((a, b) => {
                  const ap = prefs.pinnedTypes.includes(a.type);
                  const bp = prefs.pinnedTypes.includes(b.type);
                  if (ap && !bp) return -1;
                  if (!ap && bp) return 1;
                  return prefs.pinnedTypes.indexOf(a.type) - prefs.pinnedTypes.indexOf(b.type);
                })
                .map((bp) => {
                  const slotRecord = profileByType[bp.type];
                  const isLive = profile.activeProfileType === bp.type;
                  const isPinned = prefs.pinnedTypes.includes(bp.type);
                  return (
                    <div
                      key={`rail-${bp.type}`}
                      className={`inline-flex items-center gap-1 rounded-xl border px-2 py-1 shrink-0 ${
                        selectedType === bp.type
                          ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedType(bp.type)}
                        className="inline-flex items-center gap-1.5 px-1.5 py-1 text-xs font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap min-h-[32px]"
                      >
                        <span>{bp.emoji}</span>
                        <span>{bp.shortLabel}</span>
                        {isLive && (
                          <span className="text-[10px] font-bold text-teal-600 dark:text-teal-400">
                            · Live
                          </span>
                        )}
                      </button>
                      {slotRecord && !isLive && (
                        <button
                          type="button"
                          disabled={activating || !isOnline}
                          onClick={() => handleActivateSlot(bp.type)}
                          title={`Switch live persona to ${bp.shortLabel}`}
                          className="p-1.5 rounded-md bg-slate-900 dark:bg-teal-600 text-white hover:opacity-90"
                        >
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      )}
                      {isPinned && (
                        <button
                          type="button"
                          onClick={() => movePinOrder(bp.type, 'left')}
                          title="Move pinned profile left"
                          aria-label={`Move ${bp.shortLabel} earlier in pinned order`}
                          className="p-1 rounded text-teal-600 dark:text-teal-400 hover:bg-teal-100 dark:hover:bg-teal-900/40"
                        >
                          <Pin className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
            </div>
          </div>

          {/* 7-Profile Interactive Slot Strip — Select to Edit, Pin, Three-Dot Menu OR 1-Tap Switch Active */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
            {PROFILE_TYPE_BLUEPRINTS.map((bp) => {
              const Icon = getProfileTypeIcon(bp.type);
              const slotRecord = profileByType[bp.type];
              const created = Boolean(slotRecord);
              const isSelected = selectedType === bp.type;
              const isActivePersona = profile.activeProfileType === bp.type;
              const isPinned = prefs.pinnedTypes.includes(bp.type);
              const isMenuOpen = slotMenuOpen === bp.type;
              const slotBg = resolveProfileBackground(
                isSelected ? backgroundValue : slotRecord,
                bp.type
              );
              return (
                <motion.div
                  key={bp.type}
                  whileHover={{ y: -2 }}
                  transition={{ duration: 0.14 }}
                  className={`relative rounded-xl border transition-colors flex flex-col justify-between min-h-[132px] ${
                    isSelected
                      ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40 ring-1 ring-teal-500/40'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setSelectedType(bp.type)}
                      className="text-left w-full flex flex-col"
                    >
                      <ProfileBannerSurface
                        source={isSelected ? backgroundValue : slotRecord}
                        fallbackType={bp.type}
                        alt={`${bp.shortLabel} backdrop`}
                        className="h-9 w-full rounded-t-xl"
                        scrimClassName="bg-gradient-to-t from-black/55 to-transparent"
                      >
                        <div className="absolute inset-x-2 bottom-1 flex items-center justify-between">
                          <span className="text-sm leading-none" aria-hidden="true">
                            {bp.emoji}
                          </span>
                          <Icon className="w-3 h-3 text-white/90" />
                        </div>
                      </ProfileBannerSurface>
                      <div className="p-2.5 pb-1.5">
                        <p className="text-xs font-bold text-slate-900 dark:text-white leading-tight truncate">
                          {bp.shortLabel}
                        </p>
                        <p
                          className={`text-[10px] font-semibold mt-0.5 truncate ${
                            isActivePersona
                              ? 'text-teal-600 dark:text-teal-400'
                              : created
                              ? slotBg.tintTokens.textClass
                              : 'text-slate-400'
                          }`}
                        >
                          {isActivePersona ? 'Live Now' : created ? 'Ready' : '+ New Slot'}
                        </p>
                      </div>
                    </button>

                    {/* Top-right Pin + Three-Dot menu controls */}
                    <div className="absolute top-1 right-1 flex items-center gap-0.5 z-10">
                      <button
                        type="button"
                        onClick={() => togglePinType(bp.type)}
                        aria-label={isPinned ? `Unpin ${bp.shortLabel}` : `Pin ${bp.shortLabel}`}
                        title={isPinned ? 'Unpin' : 'Pin to quick bar'}
                        className={`p-1 rounded text-white ${
                          isPinned ? 'bg-teal-600/90' : 'bg-black/45 hover:bg-black/70'
                        }`}
                      >
                        {isPinned ? <Pin className="w-2.5 h-2.5" /> : <PinOff className="w-2.5 h-2.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setSlotMenuOpen((prev) => (prev === bp.type ? null : bp.type))
                        }
                        aria-label={`${bp.shortLabel} slot menu`}
                        className="p-1 rounded bg-black/45 hover:bg-black/70 text-white"
                      >
                        <MoreVertical className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  </div>

                  {isMenuOpen && (
                    <div className="absolute right-1 top-8 z-30 w-44 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl py-1 text-[11px]">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedType(bp.type);
                          setSlotMenuOpen(null);
                        }}
                        className="w-full px-3 py-1.5 text-left font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        Edit Tools &amp; Cover
                      </button>
                      {created && !isActivePersona && (
                        <button
                          type="button"
                          onClick={() => {
                            handleActivateSlot(bp.type);
                            setSlotMenuOpen(null);
                          }}
                          className="w-full px-3 py-1.5 text-left font-semibold text-teal-700 dark:text-teal-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between"
                        >
                          <span>Switch Live</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          togglePinType(bp.type);
                          setSlotMenuOpen(null);
                        }}
                        className="w-full px-3 py-1.5 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        {isPinned ? 'Unpin from Top Bar' : 'Pin to Top Bar'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedType(bp.type);
                          setBio(profile.bio || '');
                          setSlotMenuOpen(null);
                        }}
                        className="w-full px-3 py-1.5 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        Sync Bio from Main
                      </button>
                    </div>
                  )}

                  <div className="px-2 pb-2 pt-0.5">
                    {created ? (
                      isActivePersona ? (
                        <button
                          type="button"
                          onClick={() => setSelectedType(bp.type)}
                          className="w-full py-1 rounded-md bg-teal-600/15 text-teal-700 dark:text-teal-300 text-[10px] font-bold"
                        >
                          Live Now
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={activating || !isOnline}
                          onClick={() => handleActivateSlot(bp.type)}
                          className="w-full inline-flex items-center justify-center gap-1 py-1 rounded-md bg-slate-900 dark:bg-teal-600 text-white text-[10px] font-semibold hover:opacity-90 disabled:opacity-50"
                        >
                          <ArrowRightLeft className="w-2.5 h-2.5" />
                          <span>Switch →</span>
                        </button>
                      )
                    ) : (
                      <button
                        type="button"
                        onClick={() => setSelectedType(bp.type)}
                        className="w-full py-1 rounded-md border border-dashed border-slate-300 dark:border-slate-700 text-[10px] font-semibold text-slate-500 dark:text-slate-400 hover:border-teal-500 hover:text-teal-600"
                      >
                        + Create
                      </button>
                    )}
                  </div>
                </motion.div>
              );
            })}
          </div>

          {/* Active Slot Studio Card */}
          <AnimatePresence mode="wait">
            <motion.div
              key={selectedType}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
            >
              {/* Signature / Custom Banner Top Strip */}
              <ProfileBannerSurface
                source={backgroundValue}
                fallbackType={selectedType}
                alt={`${activeBlueprint.label} banner`}
                className="h-24 sm:h-28"
              >
                <div className="absolute inset-x-5 bottom-3 flex items-end justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-white/15 backdrop-blur-xs border border-white/25 flex items-center justify-center text-xl shrink-0">
                      {activeBlueprint.emoji}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm sm:text-base font-bold text-white truncate">
                        {displayTitle.trim() || activeBlueprint.label}
                      </p>
                      <p className="text-[11px] text-slate-200 truncate">
                        {headline.trim() || activeBlueprint.defaultHeadline}
                      </p>
                    </div>
                  </div>
                  <span className="hidden sm:inline-block text-[11px] font-semibold text-white/90 shrink-0">
                    {resolveProfileBackground(backgroundValue, selectedType).label}
                  </span>
                </div>
              </ProfileBannerSurface>

              <div className="p-5 sm:p-6 space-y-5">
              {/* Slot Header & Live Persona Switch */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-start gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-bold text-slate-900 dark:text-white">
                        {activeBlueprint.label}
                      </h2>
                      <span className="text-[11px] font-medium text-teal-700 dark:text-teal-300">
                        · {ROLE_TOOLKIT_META[selectedType].ownershipScope}
                      </span>
                      {selectedType === 'private' && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                          <Lock className="w-3 h-3" />
                          Owner-Only Stealth Vault
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {activeBlueprint.tagline}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {existingSlot && profile.activeProfileType !== selectedType && (
                    <button
                      type="button"
                      disabled={activating || !isOnline}
                      onClick={() => handleActivateSlot(selectedType)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold hover:opacity-90 min-h-[38px]"
                    >
                      <UserCheck className="w-3.5 h-3.5 text-teal-400" />
                      <span>{activating ? 'Switching...' : 'Set Active Persona'}</span>
                    </button>
                  )}
                  {profile.activeProfileType === selectedType && (
                    <button
                      type="button"
                      onClick={onGoToFeed}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300 text-xs font-semibold min-h-[38px]"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Active in Feed</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Interactive Quick Role Command Bar */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] font-bold text-slate-800 dark:text-slate-200">
                    {activeBlueprint.emoji} {activeBlueprint.shortLabel} Quick Workbench
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyRoleCard}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-teal-500/60 min-h-[34px]"
                    >
                      {copiedCard ? <Check className="w-3.5 h-3.5 text-teal-600" /> : <Copy className="w-3.5 h-3.5 text-slate-500" />}
                      <span>{copiedCard ? 'Card Copied' : 'Copy Role Card'}</span>
                    </button>

                    {onPrefillFeedPost && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (existingSlot && profile.activeProfileType !== selectedType) {
                            await handleActivateSlot(selectedType);
                          }
                          onPrefillFeedPost(buildRoleDispatchTemplate());
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-teal-600 text-white text-[11px] font-semibold hover:bg-teal-700 min-h-[34px]"
                      >
                        <Send className="w-3 h-3" />
                        <span>Share {activeBlueprint.shortLabel} Post</span>
                      </button>
                    )}

                    {onOpenAdsStudio &&
                      (selectedType === 'business' ||
                        selectedType === 'company_owner' ||
                        selectedType === 'creator' ||
                        selectedType === 'professional') && (
                        <button
                          type="button"
                          onClick={onOpenAdsStudio}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-[11px] font-semibold min-h-[34px]"
                        >
                          <Megaphone className="w-3 h-3" />
                          <span>Promote in Ads Studio</span>
                        </button>
                      )}

                    <button
                      type="button"
                      onClick={() => onVisitProfile(profile)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[34px]"
                    >
                      <User className="w-3 h-3" />
                      <span>Preview Public View</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                  <div>
                    <p className="text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
                      Included Role Features
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {activeBlueprint.features.join(' · ')}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
                      Specialized Tools &amp; Workflows
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {activeBlueprint.tools.join(' · ')}
                    </p>
                  </div>
                </div>
              </div>

              {/* Dynamic Form for Selected Profile Type */}
              <form onSubmit={handleSaveSlot} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Profile Title / Name
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={VALIDATION_LIMITS.IDENTITY_TITLE_MAX}
                      value={displayTitle}
                      onChange={(e) => setDisplayTitle(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Headline / Tagline
                    </label>
                    <input
                      type="text"
                      maxLength={VALIDATION_LIMITS.IDENTITY_HEADLINE_MAX}
                      value={headline}
                      onChange={(e) => setHeadline(e.target.value)}
                      placeholder={activeBlueprint.defaultHeadline}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    {selectedType === 'private' ? 'Encrypted Private Note / Bio' : 'Role Bio & Summary'}
                  </label>
                  <textarea
                    rows={2}
                    maxLength={VALIDATION_LIMITS.IDENTITY_BIO_MAX}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder={`Describe your ${activeBlueprint.shortLabel.toLowerCase()} focus, services, or story...`}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>

                {/* Global Region, Visibility & Currency */}
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Visibility
                    </label>
                    <select
                      value={selectedType === 'private' ? 'private' : visibility}
                      disabled={selectedType === 'private'}
                      onChange={(e) => setVisibility(e.target.value as PrivacyLevel)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px] disabled:opacity-60"
                    >
                      <option value="public">🌐 Public Directory</option>
                      <option value="followers">👥 Followers Only</option>
                      <option value="private">🔒 Private Vault</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Country
                    </label>
                    <select
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                    >
                      {ALL_COUNTRIES_LIST.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      City / Island / Village
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={locationName}
                      onChange={(e) => setLocationName(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Role Currency
                    </label>
                    <CurrencySelector
                      value={currency}
                      onChange={setCurrency}
                      ariaLabel="Role Currency"
                      title="Profile Role Currency"
                    />
                  </div>
                </div>

                {/* === SPECIALIZED PROFILE TYPE TOOLS & SETTINGS === */}

                {selectedType === 'personal' && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <User className="w-4 h-4 text-teal-600" />
                        <span>👤 Personal Circle, Mood &amp; Gift Tools</span>
                      </p>
                      <div className="flex items-center gap-2">
                        {onOpenWallet && (
                          <button
                            type="button"
                            onClick={onOpenWallet}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-600 dark:text-teal-400 hover:underline"
                          >
                            <Wallet className="w-3 h-3" />
                            <span>Open Wallet &amp; Gifts</span>
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-slate-500 mr-1">Quick Moods:</span>
                      {QUICK_MOOD_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setStatusMood(preset)}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors ${
                            statusMood === preset
                              ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300'
                              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-teal-500/50'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Current Mood / Status (with Emoji)
                        </label>
                        <input
                          type="text"
                          maxLength={100}
                          value={statusMood}
                          onChange={(e) => setStatusMood(e.target.value)}
                          placeholder="☕ Exploring coastal cafes · Open to chat"
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[38px]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Hobbies &amp; Interests (comma separated)
                        </label>
                        <input
                          type="text"
                          value={skillsInput}
                          onChange={(e) => setSkillsInput(e.target.value)}
                          placeholder="Photography, Sailing, Cooking, Hiking"
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[38px]"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {selectedType === 'private' && (
                  <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/40 dark:bg-amber-950/20 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Shield className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                        <span>🔐 Private Vault Hardening &amp; Key Inspector</span>
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const nextAlias =
                              STEALTH_ALIAS_PRESETS[
                                Math.floor(Math.random() * STEALTH_ALIAS_PRESETS.length)
                              ];
                            setDisplayTitle(`${nextAlias} #${Math.floor(100 + Math.random() * 899)}`);
                          }}
                          className="px-2.5 py-1 rounded-lg border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 text-[11px] font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                        >
                          Rotate Stealth Alias
                        </button>
                        {onOpenSecurity && (
                          <button
                            type="button"
                            onClick={onOpenSecurity}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 dark:text-teal-300 hover:underline"
                          >
                            <KeyRound className="w-3 h-3" />
                            <span>MFA &amp; Hardware Lock →</span>
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-500 dark:text-slate-400">
                        ECDSA Identity Key:{' '}
                        <strong className="font-mono text-slate-800 dark:text-slate-200">
                          {profile.publicKeyJwk ? 'Verified P-256 JWK Active' : 'Device E2EE Enforced'}
                        </strong>
                      </span>
                      {profile.activeProfileType === 'private' && profileByType.personal && (
                        <button
                          type="button"
                          onClick={() => handleActivateSlot('personal')}
                          className="font-semibold text-teal-600 dark:text-teal-400 hover:underline"
                        >
                          Quick Exit to Personal Profile
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                          <span>Auto-Purge Retention Slider</span>
                          <span className="font-mono font-bold text-amber-700 dark:text-amber-300">
                            {disappearingHours === 0
                              ? 'Manual'
                              : disappearingHours === 24
                              ? '24 Hours'
                              : '7 Days'}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={2}
                          step={1}
                          aria-label="Private Vault auto-purge retention slider"
                          value={disappearingHours === 0 ? 0 : disappearingHours === 24 ? 1 : 2}
                          onChange={(e) => {
                            const idx = Number(e.target.value);
                            setDisappearingHours(idx === 0 ? 0 : idx === 1 ? 24 : 168);
                          }}
                          className="w-full accent-amber-600 cursor-pointer"
                        />
                        <select
                          aria-label="Default disappearing posts timer"
                          value={disappearingHours}
                          onChange={(e) => setDisappearingHours(Number(e.target.value))}
                          className="w-full mt-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 min-h-[36px]"
                        >
                          <option value={0}>Keep until deleted</option>
                          <option value={24}>24 Hours Auto-Purge</option>
                          <option value={168}>7 Days Auto-Purge</option>
                        </select>
                      </div>
                      <label className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 flex items-center justify-between gap-2 text-xs cursor-pointer">
                        <span className="inline-flex items-center gap-1.5 font-medium">
                          <EyeOff className="w-3.5 h-3.5 text-amber-600" />
                          Hide from Search
                        </span>
                        <input
                          type="checkbox"
                          checked={stealthMode}
                          onChange={(e) => setStealthMode(e.target.checked)}
                          className="rounded text-teal-600"
                        />
                      </label>
                      <label className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 flex items-center justify-between gap-2 text-xs cursor-pointer">
                        <span className="inline-flex items-center gap-1.5 font-medium">
                          <ShieldCheck className="w-3.5 h-3.5 text-amber-600" />
                          Redact GPS Pins
                        </span>
                        <input
                          type="checkbox"
                          checked={redactLocation}
                          onChange={(e) => setRedactLocation(e.target.checked)}
                          className="rounded text-teal-600"
                        />
                      </label>
                    </div>
                  </div>
                )}

                {selectedType === 'business' && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Store className="w-4 h-4 text-teal-600" />
                        <span>🏪 Business &amp; Merchant Desk</span>
                      </p>
                      <button
                        type="button"
                        onClick={() => onOpenMarketplaceShops(shopId || undefined)}
                        className="text-xs font-semibold text-teal-600 dark:text-teal-400 hover:underline"
                      >
                        {ownShops.length > 0 ? 'Manage My Shop Storefront →' : '+ Create a Shop in Marketplace →'}
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Connected ShareKaroo Shop
                        </label>
                        <select
                          value={shopId}
                          onChange={(e) => setShopId(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[38px]"
                        >
                          <option value="">No shop linked yet</option>
                          {ownShops.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.emoji} {s.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Business Category
                        </label>
                        <select
                          value={category}
                          onChange={(e) => setCategory(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[38px]"
                        >
                          {MARKET_CATEGORIES.filter((c) => c !== 'All').map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Tax / GST / VAT Label
                        </label>
                        <input
                          type="text"
                          maxLength={48}
                          value={taxIdLabel}
                          onChange={(e) => setTaxIdLabel(e.target.value)}
                          placeholder="e.g. VAT Verified / Reg #"
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[38px]"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Operating Hours
                        </label>
                        <input
                          type="text"
                          maxLength={64}
                          value={businessHours}
                          onChange={(e) => setBusinessHours(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[38px]"
                        />
                        <div className="flex flex-wrap gap-1 mt-1.5">
                          {BUSINESS_HOUR_PRESETS.map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setBusinessHours(preset)}
                              className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[10px] text-slate-600 dark:text-slate-300 hover:border-teal-500/60"
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Primary Customer CTA
                        </label>
                        <select
                          value={ctaLabel}
                          onChange={(e) => setCtaLabel(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[38px]"
                        >
                          <option value="Shop Catalog">🛍️ Shop Catalog</option>
                          <option value="Request Quote">📋 Request Quote</option>
                          <option value="Book Appointment">📅 Book Appointment</option>
                          <option value="Order via DM">💬 Order via DM</option>
                        </select>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-4 text-xs">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={acceptsWallet}
                          onChange={(e) => setAcceptsWallet(e.target.checked)}
                          className="rounded text-teal-600"
                        />
                        <span>Accept ShareKaroo Wallet</span>
                      </label>
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={acceptsCod}
                          onChange={(e) => setAcceptsCod(e.target.checked)}
                          className="rounded text-teal-600"
                        />
                        <span>Accept Cash on Delivery</span>
                      </label>
                    </div>
                  </div>
                )}

                {selectedType === 'professional' && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3">
                    <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Briefcase className="w-4 h-4 text-teal-600" />
                      <span>💼 Professional Credentials &amp; Rate Card</span>
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                          <label htmlFor="prof-exp-input">Years Experience</label>
                          <span className="font-mono font-bold text-teal-700 dark:text-teal-300 tabular-nums">
                            {experienceYears || 0} yrs
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={50}
                          step={1}
                          aria-label="Years experience slider"
                          value={Math.min(50, Math.max(0, Number(experienceYears) || 0))}
                          onChange={(e) => setExperienceYears(e.target.value)}
                          className="w-full accent-teal-600 cursor-pointer mb-1"
                        />
                        <input
                          id="prof-exp-input"
                          type="number"
                          min={0}
                          max={80}
                          value={experienceYears}
                          onChange={(e) => setExperienceYears(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 min-h-[38px]"
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                          <label htmlFor="prof-rate-input">Consulting Rate/hr</label>
                          <span className="font-mono font-bold text-teal-700 dark:text-teal-300 tabular-nums">
                            {formatMoney(Number(hourlyRateUsd) || 0, currency)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={10}
                          max={1000}
                          step={5}
                          aria-label="Hourly consulting rate slider"
                          value={Math.min(1000, Math.max(10, Number(hourlyRateUsd) || 10))}
                          onChange={(e) => setHourlyRateUsd(e.target.value)}
                          className="w-full accent-teal-600 cursor-pointer mb-1"
                        />
                        <input
                          id="prof-rate-input"
                          type="number"
                          min={0}
                          max={50000}
                          value={hourlyRateUsd}
                          onChange={(e) => setHourlyRateUsd(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 min-h-[38px]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Specialty Domain
                        </label>
                        <input
                          type="text"
                          maxLength={48}
                          value={category}
                          onChange={(e) => setCategory(e.target.value)}
                          placeholder="Architecture, Medicine, Law..."
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[38px]"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Core Skills (comma separated, up to 12)
                        </label>
                        <input
                          type="text"
                          value={skillsInput}
                          onChange={(e) => setSkillsInput(e.target.value)}
                          placeholder="TypeScript, Cloud Architecture, Product Strategy"
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[38px]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Portfolio / Credential URL
                        </label>
                        <input
                          type="text"
                          maxLength={240}
                          value={portfolioUrl}
                          onChange={(e) => setPortfolioUrl(e.target.value)}
                          placeholder="https://portfolio.example.com"
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[38px]"
                        />
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <p className="text-[11px] text-slate-500">Quick Specialty Tags (tap to toggle):</p>
                      <div className="flex flex-wrap gap-1.5">
                        {QUICK_SKILL_PRESETS.map((chip) => {
                          const selected = parsedSkills.some((s) => s.toLowerCase() === chip.toLowerCase());
                          return (
                            <button
                              key={chip}
                              type="button"
                              onClick={() => toggleSkillChip(chip)}
                              className={`px-2 py-1 rounded-md border text-[11px] font-medium transition-colors ${
                                selected
                                  ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300'
                                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-teal-500/50'
                              }`}
                            >
                              {selected ? `✓ ${chip}` : `+ ${chip}`}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Live Consulting Rate Calculator */}
                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                      <div>
                        <p className="text-[10px] text-slate-500">30-Min Intro</p>
                        <p className="text-xs font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                          {formatMoney((Number(hourlyRateUsd) || 0) * 0.5, currency)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-500">1-Hour Session</p>
                        <p className="text-xs font-bold font-mono tabular-nums text-teal-700 dark:text-teal-300">
                          {formatMoney(Number(hourlyRateUsd) || 0, currency)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-500">Half-Day (4h)</p>
                        <p className="text-xs font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                          {formatMoney((Number(hourlyRateUsd) || 0) * 4, currency)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-500">Weekly Retainer (20h)</p>
                        <p className="text-xs font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                          {formatMoney((Number(hourlyRateUsd) || 0) * 20, currency)}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={bookingEnabled}
                          onChange={(e) => setBookingEnabled(e.target.checked)}
                          className="rounded text-teal-600"
                        />
                        <span>Accepting 1-on-1 paid client consultations</span>
                      </label>
                      {isSafeHttpUrl(portfolioUrl) && (
                        <a
                          href={portfolioUrl.trim()}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-600 dark:text-teal-400 hover:underline"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Verify Portfolio Link</span>
                        </a>
                      )}
                    </div>
                  </div>
                )}

                {selectedType === 'company_owner' && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3">
                    <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Building2 className="w-4 h-4 text-teal-600" />
                      <span>🏢 Company Owner &amp; Executive HQ</span>
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Registered Company Name
                        </label>
                        <input
                          type="text"
                          maxLength={80}
                          value={companyName}
                          onChange={(e) => setCompanyName(e.target.value)}
                          placeholder="Karoo Global Holdings Ltd."
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[38px]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Organization Stage
                        </label>
                        <select
                          value={companyStage}
                          onChange={(e) => setCompanyStage(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[38px]"
                        >
                          <option value="Startup">Startup</option>
                          <option value="SME">Small / Medium Enterprise</option>
                          <option value="Enterprise">Global Enterprise</option>
                          <option value="Cooperative">Artisan Cooperative</option>
                          <option value="Nonprofit">Nonprofit Foundation</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Team Headcount
                        </label>
                        <select
                          value={teamSize}
                          onChange={(e) => setTeamSize(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[38px]"
                        >
                          <option value="Solo Founder">Solo Founder</option>
                          <option value="2-10">2–10 Members</option>
                          <option value="11-50">11–50 Members</option>
                          <option value="51-250">51–250 Members</option>
                          <option value="250+">250+ Enterprise</option>
                        </select>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Incorporation Country
                        </label>
                        <select
                          value={regCountry}
                          onChange={(e) => setRegCountry(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[38px]"
                        >
                          {ALL_COUNTRIES_LIST.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Official Corporate Shop
                        </label>
                        <select
                          value={shopId}
                          onChange={(e) => setShopId(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[38px]"
                        >
                          <option value="">None linked</option>
                          {ownShops.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.emoji} {s.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Corporate Portal URL
                        </label>
                        <input
                          type="text"
                          maxLength={240}
                          value={portfolioUrl}
                          onChange={(e) => setPortfolioUrl(e.target.value)}
                          placeholder="https://company.com"
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[38px]"
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={hiringActive}
                          onChange={(e) => setHiringActive(e.target.checked)}
                          className="rounded text-teal-600"
                        />
                        <span>Actively hiring &amp; accepting partnership inquiries</span>
                      </label>
                      {shopId && (
                        <button
                          type="button"
                          onClick={() => onOpenMarketplaceShops(shopId)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-600 dark:text-teal-400 hover:underline"
                        >
                          <Store className="w-3 h-3" />
                          <span>Launch Corporate Shop →</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {selectedType === 'job' && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Target className="w-4 h-4 text-teal-600" />
                        <span>🎯 Job &amp; Career Hub Settings</span>
                      </p>
                      <span className="text-[11px] font-mono tabular-nums text-teal-700 dark:text-teal-300 font-semibold">
                        Monthly Est: {formatMoney(Math.round((Number(salaryMinUsd) || 0) / 12), currency)} –{' '}
                        {formatMoney(Math.round((Number(salaryMaxUsd) || 0) / 12), currency)}/mo
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Target Role / Position Title
                        </label>
                        <input
                          type="text"
                          maxLength={80}
                          value={jobTitle}
                          onChange={(e) => setJobTitle(e.target.value)}
                          placeholder="e.g. Senior Systems Architect"
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[38px]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Career Mode
                        </label>
                        <div className="grid grid-cols-3 gap-1">
                          {(
                            [
                              ['open_to_work', 'Open'],
                              ['hiring_talent', 'Hiring'],
                              ['networking', 'Network'],
                            ] as const
                          ).map(([mode, short]) => (
                            <button
                              key={mode}
                              type="button"
                              onClick={() => setCareerMode(mode)}
                              className={`py-2 rounded-lg border text-[11px] font-semibold transition-colors min-h-[38px] ${
                                careerMode === mode
                                  ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300'
                                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {short}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Preferred Work Mode
                        </label>
                        <div className="grid grid-cols-3 gap-1">
                          {(
                            [
                              ['remote', 'Remote'],
                              ['hybrid', 'Hybrid'],
                              ['onsite', 'On-site'],
                            ] as const
                          ).map(([mode, label]) => (
                            <button
                              key={mode}
                              type="button"
                              onClick={() => setWorkMode(mode)}
                              className={`py-2 rounded-lg border text-[11px] font-semibold transition-colors min-h-[38px] ${
                                workMode === mode
                                  ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300'
                                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                          <label htmlFor="job-min-salary">Min Salary/yr</label>
                          <span className="font-mono font-bold text-teal-700 dark:text-teal-300 tabular-nums">
                            {formatMoney(Number(salaryMinUsd) || 0, currency)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={10000}
                          max={400000}
                          step={5000}
                          aria-label="Minimum annual salary slider"
                          value={Math.min(400000, Math.max(10000, Number(salaryMinUsd) || 10000))}
                          onChange={(e) => setSalaryMinUsd(e.target.value)}
                          className="w-full accent-teal-600 cursor-pointer mb-1"
                        />
                        <input
                          id="job-min-salary"
                          type="number"
                          min={0}
                          max={10000000}
                          value={salaryMinUsd}
                          onChange={(e) => setSalaryMinUsd(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 min-h-[38px]"
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                          <label htmlFor="job-max-salary">Max Salary/yr</label>
                          <span className="font-mono font-bold text-teal-700 dark:text-teal-300 tabular-nums">
                            {formatMoney(Number(salaryMaxUsd) || 0, currency)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={20000}
                          max={500000}
                          step={5000}
                          aria-label="Maximum annual salary slider"
                          value={Math.min(500000, Math.max(20000, Number(salaryMaxUsd) || 20000))}
                          onChange={(e) => setSalaryMaxUsd(e.target.value)}
                          className="w-full accent-teal-600 cursor-pointer mb-1"
                        />
                        <input
                          id="job-max-salary"
                          type="number"
                          min={0}
                          max={10000000}
                          value={salaryMaxUsd}
                          onChange={(e) => setSalaryMaxUsd(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 min-h-[38px]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Notice Period
                        </label>
                        <input
                          type="text"
                          maxLength={40}
                          value={noticePeriod}
                          onChange={(e) => setNoticePeriod(e.target.value)}
                          placeholder="Immediate / 2 Weeks / 30 Days"
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[38px]"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">
                        Executive Resume / Experience Summary
                      </label>
                      <textarea
                        rows={2}
                        maxLength={600}
                        value={resumeSummary}
                        onChange={(e) => setResumeSummary(e.target.value)}
                        placeholder="Summarize key achievements, certifications, and languages spoken..."
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={relocationReady}
                        onChange={(e) => setRelocationReady(e.target.checked)}
                        className="rounded text-teal-600"
                      />
                      <span>Open to international relocation &amp; visa sponsorship</span>
                    </label>
                  </div>
                )}

                {selectedType === 'creator' && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4 text-teal-600" />
                        <span>✨ Creator Studio, Goals &amp; Monetization</span>
                      </p>
                      <div className="flex items-center gap-1">
                        {CREATOR_GOAL_PRESETS.map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => setGiftGoalUsd(String(amt))}
                            className={`px-2 py-0.5 rounded border text-[10px] font-mono tabular-nums ${
                              Number(giftGoalUsd) === amt
                                ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 font-bold'
                                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {formatMoney(amt, currency)}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Creator Niche
                        </label>
                        <input
                          type="text"
                          maxLength={48}
                          value={category}
                          onChange={(e) => setCategory(e.target.value)}
                          placeholder="Travel Film, Music, Tech..."
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[38px]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Publishing Schedule
                        </label>
                        <select
                          value={publishCadence}
                          onChange={(e) => setPublishCadence(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[38px]"
                        >
                          <option value="Daily">Daily Dispatches</option>
                          <option value="3x Weekly">3x Weekly</option>
                          <option value="Weekly">Weekly Deep Dives</option>
                          <option value="Monthly">Monthly Journal</option>
                        </select>
                      </div>
                      <div>
                        <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                          <label htmlFor="creator-goal-input">Monthly Gift Goal</label>
                          <span className="font-mono font-bold text-teal-700 dark:text-teal-300 tabular-nums">
                            {formatMoney(Number(giftGoalUsd) || 0, currency)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={25}
                          max={5000}
                          step={25}
                          aria-label="Creator monthly gift goal slider"
                          value={Math.min(5000, Math.max(25, Number(giftGoalUsd) || 25))}
                          onChange={(e) => setGiftGoalUsd(e.target.value)}
                          className="w-full accent-teal-600 cursor-pointer mb-1"
                        />
                        <input
                          id="creator-goal-input"
                          type="number"
                          min={0}
                          max={1000000}
                          value={giftGoalUsd}
                          onChange={(e) => setGiftGoalUsd(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 min-h-[38px]"
                        />
                      </div>
                    </div>
                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-600 dark:text-slate-300">
                        Supporter breakdown: ~10 supporters ×{' '}
                        <strong className="font-mono text-teal-700 dark:text-teal-300">
                          {formatMoney(Math.max(1, Math.round((Number(giftGoalUsd) || 0) / 10)), currency)}
                        </strong>{' '}
                        reaches your monthly goal.
                      </span>
                      {onOpenWallet && (
                        <button
                          type="button"
                          onClick={onOpenWallet}
                          className="font-semibold text-teal-600 dark:text-teal-400 hover:underline"
                        >
                          Gift Wallet Stats →
                        </button>
                      )}
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">
                        Priority Subscriber Perk
                      </label>
                      <input
                        type="text"
                        maxLength={160}
                        value={subscriberPerk}
                        onChange={(e) => setSubscriberPerk(e.target.value)}
                        placeholder="Exclusive behind-the-scenes stories & priority DM Q&A"
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[38px]"
                      />
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sponsorsOpen}
                        onChange={(e) => setSponsorsOpen(e.target.checked)}
                        className="rounded text-teal-600"
                      />
                      <span>Open for global brand collaborations &amp; sponsorships</span>
                    </label>
                  </div>
                )}

                {/* === UNIQUE BACKGROUND CUSTOMIZER FOR THIS PROFILE SLOT === */}
                <ProfileBackgroundPicker
                  value={backgroundValue}
                  fallbackType={selectedType}
                  previewTitle={displayTitle.trim() || activeBlueprint.label}
                  previewSubtitle={headline.trim() || activeBlueprint.defaultHeadline}
                  previewEmoji={activeBlueprint.emoji}
                  onChange={setBackgroundValue}
                />

                <div className="flex flex-col gap-2">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-teal-700 dark:text-teal-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activateOnSave}
                      onChange={(e) => setActivateOnSave(e.target.checked)}
                      className="rounded text-teal-600"
                    />
                    <span>Switch active persona to {activeBlueprint.shortLabel} immediately after saving</span>
                  </label>
                  {selectedType !== 'private' && (
                    <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={dmRoutingOpen}
                        onChange={(e) => setDmRoutingOpen(e.target.checked)}
                        className="rounded text-teal-600"
                      />
                      <Lock className="w-3.5 h-3.5 text-teal-600" />
                      <span>Allow encrypted direct messages for this {activeBlueprint.shortLabel} profile</span>
                    </label>
                  )}
                  <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={syncBgToMain}
                      onChange={(e) => setSyncBgToMain(e.target.checked)}
                      className="rounded text-teal-600"
                    />
                    <span>Also apply this background to my Main Account cover banner</span>
                  </label>
                </div>

                {feedback && (
                  <div className="rounded-lg border border-teal-200 dark:border-teal-900 bg-teal-50 dark:bg-teal-950/40 px-3.5 py-2.5 text-xs text-teal-800 dark:text-teal-200 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{feedback}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                  {existingSlot ? (
                    confirmDelete ? (
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-rose-600 dark:text-rose-400 font-medium">
                          Delete this profile slot?
                        </span>
                        <button
                          type="button"
                          onClick={handleDeleteSlot}
                          className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(false)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(true)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-rose-600 dark:hover:text-rose-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove Slot</span>
                      </button>
                    )
                  ) : (
                    <span className="text-[11px] text-slate-400 flex items-center gap-1">
                      <Globe className="w-3.5 h-3.5" />
                      Linked to 1 ID: @{profile.username}
                    </span>
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={saving || !isOnline}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-50 min-h-[40px]"
                    >
                      {existingSlot ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                      <span>
                        {saving
                          ? 'Saving...'
                          : existingSlot
                          ? `Update ${activeBlueprint.shortLabel}`
                          : `Create ${activeBlueprint.shortLabel}`}
                      </span>
                    </button>
                  </div>
                </div>
              </form>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      )}
    </div>
  );
};
