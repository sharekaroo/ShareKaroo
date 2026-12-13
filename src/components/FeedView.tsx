import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArchiveRestore,
  Bookmark,
  BookmarkCheck,
  CalendarClock,
  Check,
  Clock,
  Copy,
  Edit3,
  EyeOff,
  FileEdit,
  Flag,
  FolderHeart,
  Gift,
  Globe2,
  Hash,
  History,
  ImagePlus,
  Languages,
  Lock,
  MapPin,
  MessageSquare,
  MessageSquareOff,
  MoreVertical,
  Palette,
  Pin,
  PinOff,
  RotateCcw,
  Send,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Smile,
  Sparkles,
  ThumbsUp,
  Trash2,
  UserPlus,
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
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  AdSettings,
  AdvertisementItem,
  BookmarkCollection,
  CommunityGroup,
  DEFAULT_AD_SETTINGS,
  IdentityProfile,
  IdentityProfileType,
  PostBookmark,
  PostComment,
  PostItem,
  PostStatus,
  PostVisibility,
  PublicProfile,
  SettlementType,
  SocialPage,
  StatusStoryItem,
  VALIDATION_LIMITS,
} from '../types/sharekaroo';
import { GLOBAL_COUNTRIES, GLOBAL_HUBS, HERO_ASSET_PATHS } from '../data/globalLocations';
import { t } from '../i18n/translations';
import { queueOfflinePost, removeOfflinePost, savePostOffline } from '../lib/offlineStore';
import { compressImageToDataUrl, safeParseJson } from '../lib/imageUtils';
import { formatPresence, getTimestampMillis } from '../lib/presence';
import { textMatchesMutedKeywords, useAppSafetySettings, useSafetyReports } from '../lib/safety';
import { StatusStoriesStrip } from './StatusStoriesStrip';
import { SponsoredAdCard } from './SponsoredAdCard';
import { ProfileSwitcherButton } from './ProfileSwitcherButton';

interface FeedViewProps {
  profile: PublicProfile | null;
  directoryProfiles: PublicProfile[];
  posts: PostItem[];
  loadingPosts: boolean;
  isOnline: boolean;
  language: string;
  nowMs: number;
  offlinePostIds: string[];
  followingIds: string[];
  subscribedIds: string[];
  friendIds: string[];
  affinityWeights: Record<string, number>;
  statusStories?: StatusStoryItem[];
  feedAds?: AdvertisementItem[];
  statusAds?: AdvertisementItem[];
  adSettings?: AdSettings;
  onAdImpression?: (ad: AdvertisementItem) => void;
  onAdCtaClick?: (ad: AdvertisementItem) => void;
  onOpenAdsStudio?: () => void;
  onRefreshOffline: () => void;
  onTrackEvent: (
    eventType: 'view' | 'like' | 'bookmark' | 'share' | 'offline_save',
    targetId: string,
    category: string,
    region: string
  ) => void;
  onVisitProfile: (target: PublicProfile) => void;
  onFollowToggle?: (target: PublicProfile) => void;
  onOpenSendGift?: (target: PublicProfile) => void;
  onRequireAuth: () => void;
  ownIdentityProfiles?: IdentityProfile[];
  onQuickSwitchPersona?: (type: IdentityProfileType, options?: { syncCover?: boolean }) => Promise<void> | void;
  onOpenProfileStudio?: (type?: IdentityProfileType) => void;
  prefillContent?: string;
  onClearPrefill?: () => void;
  groups?: CommunityGroup[];
  pages?: SocialPage[];
  joinedGroupIds?: string[];
  followedPageIds?: string[];
  userBookmarks?: PostBookmark[];
  composerIntent?: { mode: 'published' | 'scheduled'; nonce: number } | null;
  initialFeedTab?: 'for_you' | 'saved' | 'drafts' | 'scheduled' | null;
  onClearFeedIntent?: () => void;
  showWelcomeGuide?: boolean;
  onDismissWelcomeGuide?: () => void;
  onQuickNavigateSection?: (section: 'marketplace' | 'wallet' | 'communities' | 'profiles' | 'donations') => void;
  onToggleBlockUser?: (target: PublicProfile) => void;
  onOpenSafetyCenter?: () => void;
}

interface FeedComfortPrefs {
  calmMode: boolean;
  density: 'comfortable' | 'compact';
  textSize: 'standard' | 'relaxed';
}

const CATEGORIES = ['Community', 'Travel', 'Culture', 'Climate', 'Technology', 'Food', 'Local News'];

const FEED_CATEGORY_EMOJIS: Record<string, string> = {
  Community: '🤝',
  Travel: '🧭',
  Culture: '🎭',
  Climate: '🌤️',
  Technology: '💻',
  Food: '🍲',
  'Local News': '📰',
};

const MOOD_OPTIONS = [
  '',
  '😊 Grateful',
  '🌅 Inspired',
  '🧭 Exploring',
  '🎉 Celebrating',
  '💼 Building',
  '☕ Relaxing',
  '🤝 Helping Out',
  '❤️ Loved',
];

type PostBgThemeId = 'none' | 'teal' | 'sunset' | 'indigo' | 'emerald' | 'midnight' | 'rose';

const POST_BG_THEMES: {
  id: PostBgThemeId;
  label: string;
  cardClass: string;
  swatchClass: string;
}[] = [
  {
    id: 'none',
    label: 'Plain',
    cardClass: '',
    swatchClass: 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-600',
  },
  {
    id: 'teal',
    label: 'Ocean',
    cardClass: 'bg-gradient-to-br from-teal-600 via-emerald-600 to-cyan-700 text-white',
    swatchClass: 'bg-gradient-to-br from-teal-500 to-cyan-600',
  },
  {
    id: 'sunset',
    label: 'Sunset',
    cardClass: 'bg-gradient-to-br from-amber-500 via-orange-500 to-rose-600 text-white',
    swatchClass: 'bg-gradient-to-br from-amber-500 to-rose-600',
  },
  {
    id: 'indigo',
    label: 'Royal',
    cardClass: 'bg-gradient-to-br from-indigo-600 via-blue-600 to-violet-700 text-white',
    swatchClass: 'bg-gradient-to-br from-indigo-600 to-violet-600',
  },
  {
    id: 'emerald',
    label: 'Meadow',
    cardClass: 'bg-gradient-to-br from-emerald-600 to-teal-800 text-white',
    swatchClass: 'bg-gradient-to-br from-emerald-500 to-teal-700',
  },
  {
    id: 'midnight',
    label: 'Night',
    cardClass: 'bg-gradient-to-br from-slate-900 via-slate-800 to-teal-950 text-white',
    swatchClass: 'bg-slate-900',
  },
  {
    id: 'rose',
    label: 'Rose',
    cardClass: 'bg-gradient-to-br from-rose-500 via-pink-600 to-amber-500 text-white',
    swatchClass: 'bg-gradient-to-br from-rose-500 to-pink-600',
  },
];

type ReactionType = 'like' | 'love' | 'haha' | 'wow' | 'sad' | 'care';

const POST_REACTIONS: {
  id: ReactionType;
  emoji: string;
  label: string;
  textClass: string;
  bgClass: string;
}[] = [
  {
    id: 'like',
    emoji: '👍',
    label: 'Like',
    textClass: 'text-teal-700 dark:text-teal-300',
    bgClass: 'bg-teal-50 dark:bg-teal-950/50',
  },
  {
    id: 'love',
    emoji: '❤️',
    label: 'Love',
    textClass: 'text-rose-600 dark:text-rose-400',
    bgClass: 'bg-rose-50 dark:bg-rose-950/40',
  },
  {
    id: 'haha',
    emoji: '😂',
    label: 'Haha',
    textClass: 'text-amber-600 dark:text-amber-400',
    bgClass: 'bg-amber-50 dark:bg-amber-950/40',
  },
  {
    id: 'wow',
    emoji: '😮',
    label: 'Wow',
    textClass: 'text-amber-600 dark:text-amber-400',
    bgClass: 'bg-amber-50 dark:bg-amber-950/40',
  },
  {
    id: 'sad',
    emoji: '😢',
    label: 'Sad',
    textClass: 'text-sky-600 dark:text-sky-400',
    bgClass: 'bg-sky-50 dark:bg-sky-950/40',
  },
  {
    id: 'care',
    emoji: '🙏',
    label: 'Care',
    textClass: 'text-emerald-700 dark:text-emerald-300',
    bgClass: 'bg-emerald-50 dark:bg-emerald-950/40',
  },
];

const COMMENT_QUICK_EMOJIS = ['👍', '❤️', '😂', '👏', '🙏'];

function extractPostBgAndTags(tags?: string[]): { bgTheme: PostBgThemeId; visibleTags: string[] } {
  const list = tags || [];
  let bgTheme: PostBgThemeId = 'none';
  const visibleTags: string[] = [];
  for (const tag of list) {
    if (tag.startsWith('bg:')) {
      const candidate = tag.slice(3) as PostBgThemeId;
      if (POST_BG_THEMES.some((t) => t.id === candidate)) {
        bgTheme = candidate;
      }
    } else {
      visibleTags.push(tag);
    }
  }
  return { bgTheme, visibleTags };
}

const BOOKMARK_COLLECTIONS: BookmarkCollection[] = [
  'Saved',
  'Favorites',
  'Read Later',
  'Inspiration',
  'Local',
];

const STORY_PROMPTS: { label: string; category: string; starter: string }[] = [
  {
    label: '🌤️ Quiet horizon',
    category: 'Climate',
    starter: 'Morning light and weather where I am today: ',
  },
  {
    label: '🍲 Local flavor',
    category: 'Food',
    starter: 'Something delicious or traditional from our neighborhood table: ',
  },
  {
    label: '🤝 Community note',
    category: 'Community',
    starter: 'A kind moment or helpful update from our local community: ',
  },
  {
    label: '🧭 Travel tip',
    category: 'Travel',
    starter: 'A peaceful spot worth visiting near here: ',
  },
];

const FEED_PREFS_KEY = 'sharekaroo_feed_comfort_prefs';
const FEED_DRAFT_KEY = 'sharekaroo_feed_composer_draft';
const FEED_HIDDEN_KEY = 'sharekaroo_hidden_posts';

function formatRelativePostTime(ts: unknown, nowMs: number): string {
  const ms = getTimestampMillis(ts);
  if (!ms) return 'Just now';
  const diff = Math.max(0, nowMs - ms);
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d`;
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function getTimeGreeting(nowMs: number): string {
  const hr = new Date(nowMs).getHours();
  if (hr < 12) return 'Good morning';
  if (hr < 18) return 'Good afternoon';
  return 'Good evening';
}

function toDatetimeLocalValue(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatCountdown(targetMs: number, nowMs: number): string {
  const diff = targetMs - nowMs;
  if (diff <= 0) return 'Publishing now...';
  const mins = Math.floor(diff / 60_000);
  if (mins < 60) return `In ${Math.max(1, mins)}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hrs < 24) return `In ${hrs}h ${remMins}m`;
  const days = Math.floor(hrs / 24);
  const remHrs = hrs % 24;
  return `In ${days}d ${remHrs}h`;
}

function parseTagsInput(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[,\s]+/)
        .map((s) => s.replace(/^#+/, '').trim())
        .filter((s) => s.length >= 1 && s.length <= 36)
    )
  ).slice(0, 8);
}

export const FeedView: React.FC<FeedViewProps> = ({
  profile,
  directoryProfiles,
  posts,
  loadingPosts,
  isOnline,
  language,
  nowMs,
  offlinePostIds,
  followingIds,
  subscribedIds,
  friendIds,
  affinityWeights,
  statusStories = [],
  feedAds = [],
  statusAds = [],
  adSettings = DEFAULT_AD_SETTINGS,
  onAdImpression,
  onAdCtaClick,
  onOpenAdsStudio,
  onRefreshOffline,
  onTrackEvent,
  onVisitProfile,
  onFollowToggle,
  onOpenSendGift,
  onRequireAuth,
  ownIdentityProfiles = [],
  onQuickSwitchPersona,
  onOpenProfileStudio,
  prefillContent,
  onClearPrefill,
  groups = [],
  pages = [],
  joinedGroupIds = [],
  followedPageIds = [],
  userBookmarks = [],
  composerIntent = null,
  initialFeedTab = null,
  onClearFeedIntent,
  showWelcomeGuide = false,
  onDismissWelcomeGuide,
  onQuickNavigateSection,
  onToggleBlockUser,
  onOpenSafetyCenter,
}) => {
  const { safetySettings } = useAppSafetySettings(profile?.uid);
  const { submitReport, hasReported } = useSafetyReports(profile?.uid);
  const [dismissMutedBanner, setDismissMutedBanner] = useState(false);

  // Feed Filtering & Sorting State
  const [feedTab, setFeedTab] = useState<
    | 'for_you'
    | 'following'
    | 'subscribed'
    | 'friends'
    | 'saved'
    | 'scheduled'
    | 'drafts'
    | 'trash'
    | 'city'
    | 'island'
    | 'village'
  >('for_you');
  const [savedCollectionFilter, setSavedCollectionFilter] = useState<'All' | BookmarkCollection | 'Offline'>('All');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [countryFilter, setCountryFilter] = useState<string>('All');
  const [sortBy, setSortBy] = useState<'smart' | 'newest' | 'liked' | 'discussed'>('smart');
  const [searchQuery, setSearchQuery] = useState('');

  // Peaceful Reading Comfort Settings
  const [comfortOpen, setComfortOpen] = useState(false);
  const [comfortPrefs, setComfortPrefs] = useState<FeedComfortPrefs>(() => {
    try {
      const raw = localStorage.getItem(FEED_PREFS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          calmMode: Boolean(parsed.calmMode),
          density: parsed.density === 'compact' ? 'compact' : 'comfortable',
          textSize: parsed.textSize === 'relaxed' ? 'relaxed' : 'standard',
        };
      }
    } catch {
      // ignore storage errors
    }
    return { calmMode: false, density: 'comfortable', textSize: 'standard' };
  });

  // Hidden / Muted Posts for Peaceful Feed Curation
  const [hiddenPostIds, setHiddenPostIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(FEED_HIDDEN_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [lastHiddenId, setLastHiddenId] = useState<string | null>(null);

  // Composer State (with Local Auto-Save + Cloud Draft + Schedule)
  const [content, setContent] = useState<string>(() => {
    try {
      return localStorage.getItem(FEED_DRAFT_KEY) || '';
    } catch {
      return '';
    }
  });
  const [draftRestored, setDraftRestored] = useState<boolean>(() => {
    try {
      return Boolean(localStorage.getItem(FEED_DRAFT_KEY)?.trim());
    } catch {
      return false;
    }
  });
  const [composerExpanded, setComposerExpanded] = useState(false);
  const [composerMoreOpen, setComposerMoreOpen] = useState(false);
  const [feelingPickerOpen, setFeelingPickerOpen] = useState(false);
  const [postBgTheme, setPostBgTheme] = useState<PostBgThemeId>('none');
  const [publishMode, setPublishMode] = useState<PostStatus>('published');
  const [scheduleDatetime, setScheduleDatetime] = useState<string>(() =>
    toDatetimeLocalValue(Date.now() + 3_600_000)
  );
  const [category, setCategory] = useState('Community');
  const [visibility, setVisibility] = useState<PostVisibility>('public');
  const [locationName, setLocationName] = useState(profile?.cityOrVillage || 'San Francisco');
  const [country, setCountry] = useState(profile?.country || 'United States');
  const [settlementType, setSettlementType] = useState<SettlementType>(profile?.settlementType || 'city');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [mediaUrl, setMediaUrl] = useState<string>('');
  const [feelingMood, setFeelingMood] = useState<string>('');
  const [tagsInput, setTagsInput] = useState<string>('');
  const [allowComments, setAllowComments] = useState<boolean>(true);
  const [pinOnCreate, setPinOnCreate] = useState<boolean>(false);
  const [targetDestination, setTargetDestination] = useState<string>('feed'); // 'feed' | `group:${id}` | `page:${id}`
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [composerFeedback, setComposerFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const composerTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const commentInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  // Post Interactions & Menus State
  const [expandedCommentsPostId, setExpandedCommentsPostId] = useState<string | null>(null);
  const [commentsMap, setCommentsMap] = useState<Record<string, PostComment[]>>({});
  const [commentInputs, setCommentInputs] = useState<Record<string, string>>({});
  const [likedPostIds, setLikedPostIds] = useState<Record<string, boolean>>({});
  const [reactionMap, setReactionMap] = useState<Record<string, ReactionType>>(() => {
    try {
      const raw = localStorage.getItem('sharekaroo_post_reactions');
      return raw ? (JSON.parse(raw) as Record<string, ReactionType>) : {};
    } catch {
      return {};
    }
  });
  const [reactionTrayPostId, setReactionTrayPostId] = useState<string | null>(null);
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);
  const syncedProfileUidRef = useRef<string | null>(null);
  const [translatedTextMap, setTranslatedTextMap] = useState<Record<string, string>>({});
  const [translatingId, setTranslatingId] = useState<string | null>(null);
  const [expandedStoryIds, setExpandedStoryIds] = useState<Record<string, boolean>>({});
  const [copiedPostId, setCopiedPostId] = useState<string | null>(null);
  const [openMenuPostId, setOpenMenuPostId] = useState<string | null>(null);
  const [historyModalPost, setHistoryModalPost] = useState<PostItem | null>(null);

  // Inline Rich Edit & Safe Delete Confirmation State
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    content: string;
    category: string;
    locationName: string;
    visibility: PostVisibility;
    feelingMood: string;
    tagsInput: string;
    mediaUrl: string;
    bgTheme: PostBgThemeId;
    allowComments: boolean;
    isPinned: boolean;
    scheduleDatetime: string;
  }>({
    content: '',
    category: 'Community',
    locationName: '',
    visibility: 'public',
    feelingMood: '',
    tagsInput: '',
    mediaUrl: '',
    bgTheme: 'none',
    allowComments: true,
    isPinned: false,
    scheduleDatetime: '',
  });
  const [uploadingEditPhoto, setUploadingEditPhoto] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmPermanentDeleteId, setConfirmPermanentDeleteId] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(FEED_PREFS_KEY, JSON.stringify(comfortPrefs));
    } catch {
      // ignore
    }
  }, [comfortPrefs]);

  useEffect(() => {
    try {
      localStorage.setItem(FEED_HIDDEN_KEY, JSON.stringify(hiddenPostIds));
    } catch {
      // ignore
    }
  }, [hiddenPostIds]);

  useEffect(() => {
    try {
      if (content.trim()) {
        localStorage.setItem(FEED_DRAFT_KEY, content);
      } else {
        localStorage.removeItem(FEED_DRAFT_KEY);
      }
    } catch {
      // ignore
    }
  }, [content]);

  useEffect(() => {
    if (prefillContent) {
      setContent(prefillContent);
      setComposerExpanded(true);
      onClearPrefill?.();
    }
  }, [prefillContent, onClearPrefill]);

  useEffect(() => {
    if (composerIntent) {
      setPublishMode(composerIntent.mode);
      setComposerExpanded(true);
      onClearFeedIntent?.();
    }
  }, [composerIntent, onClearFeedIntent]);

  useEffect(() => {
    if (initialFeedTab) {
      setFeedTab(initialFeedTab);
      onClearFeedIntent?.();
    }
  }, [initialFeedTab, onClearFeedIntent]);

  useEffect(() => {
    if (profile && syncedProfileUidRef.current !== profile.uid) {
      syncedProfileUidRef.current = profile.uid;
      setLocationName(profile.cityOrVillage);
      setCountry(profile.country);
      setSettlementType(profile.settlementType);
    } else if (!profile) {
      syncedProfileUidRef.current = null;
    }
  }, [profile]);

  const bookmarkByPostId = useMemo(() => {
    const map: Record<string, PostBookmark> = {};
    for (const bm of userBookmarks) {
      map[bm.postId] = bm;
    }
    return map;
  }, [userBookmarks]);

  const eligibleGroups = useMemo(() => {
    if (!profile) return [];
    return groups.filter(
      (g) => g.ownerId === profile.uid || (joinedGroupIds.includes(g.id) && g.allowMemberPosts !== false)
    );
  }, [groups, profile, joinedGroupIds]);

  const eligiblePages = useMemo(() => {
    if (!profile) return [];
    return pages.filter(
      (p) => p.ownerId === profile.uid || (followedPageIds.includes(p.id) && p.allowVisitorMessages === true)
    );
  }, [pages, profile, followedPageIds]);

  const postIdsKey = useMemo(
    () =>
      posts
        .filter((p) => !p.isOfflineQueued)
        .slice(0, 40)
        .map((p) => p.id)
        .join(','),
    [posts]
  );

  useEffect(() => {
    if (!profile?.uid || !isOnline || !postIdsKey) {
      setLikedPostIds({});
      return;
    }
    let cancelled = false;
    const ids = postIdsKey.split(',');
    (async () => {
      try {
        const entries = await Promise.all(
          ids.map(async (id) => {
            const snap = await getDoc(doc(db, `posts/${id}/likes`, profile.uid)).catch(() => null);
            return [id, Boolean(snap?.exists())] as const;
          })
        );
        if (!cancelled) {
          const nextMap: Record<string, boolean> = {};
          for (const [id, liked] of entries) {
            if (liked) nextMap[id] = true;
          }
          setLikedPostIds(nextMap);
        }
      } catch {
        // Ignore transient read error on likes hydration
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [profile?.uid, isOnline, postIdsKey]);

  useEffect(() => {
    if (!expandedCommentsPostId || !isOnline) return;
    const path = `posts/${expandedCommentsPostId}/comments`;
    const q = query(collection(db, path), orderBy('createdAt', 'asc'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const items: PostComment[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<PostComment, 'id'>),
        }));
        setCommentsMap((prev) => ({ ...prev, [expandedCommentsPostId]: items }));
      },
      (err) => {
        console.warn('Comments listener error:', err);
      }
    );
    return () => unsub();
  }, [expandedCommentsPostId, isOnline]);

  // Lifecycle Buckets
  const lifecycleCounts = useMemo(() => {
    const ownAll = profile ? posts.filter((p) => p.authorId === profile.uid) : [];
    const scheduled = ownAll.filter((p) => !p.isDeleted && p.postStatus === 'scheduled').length;
    const drafts = ownAll.filter((p) => !p.isDeleted && p.postStatus === 'draft').length;
    const trash = ownAll.filter((p) => Boolean(p.isDeleted)).length;
    const savedSet = new Set<string>([
      ...offlinePostIds,
      ...userBookmarks.map((b) => b.postId),
    ]);
    return { scheduled, drafts, trash, saved: savedSet.size };
  }, [posts, profile, offlinePostIds, userBookmarks]);

  const attachCurrentGps = () => {
    if (!navigator.geolocation) {
      setComposerFeedback({ type: 'error', text: 'Geolocation is not supported by your browser.' });
      return;
    }
    setComposerFeedback({ type: 'success', text: 'Reading GPS coordinates...' });
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        setCoords({ lat, lng });
        if (isOnline) {
          try {
            const res = await fetch(
              `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`,
              { headers: { Accept: 'application/json' } }
            );
            if (res.ok) {
              const data = await safeParseJson<{
                address?: {
                  city?: string;
                  town?: string;
                  village?: string;
                  hamlet?: string;
                  island?: string;
                  country?: string;
                };
              }>(res);
              const addr = data?.address || {};
              const place = addr.city || addr.town || addr.village || addr.hamlet || addr.island;
              if (place) setLocationName(String(place).slice(0, 80));
              if (addr.country && GLOBAL_COUNTRIES.includes(addr.country)) {
                setCountry(addr.country);
              }
            }
          } catch {
            // keep manual location if reverse lookup fails
          }
        }
        setComposerFeedback({ type: 'success', text: `GPS coordinates attached (${lat}, ${lng}).` });
      },
      () => {
        setComposerFeedback({
          type: 'error',
          text: 'Unable to read GPS location. Choose a hub or allow location permission.',
        });
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingPhoto(true);
    setComposerFeedback(null);
    try {
      const compressed = await compressImageToDataUrl(file, 720, 0.72);
      if (compressed.length > 65536) {
        setComposerFeedback({
          type: 'error',
          text: 'Compressed photo exceeds storage limit. Please choose a smaller image.',
        });
        return;
      }
      setMediaUrl(compressed);
      setComposerExpanded(true);
    } catch {
      setComposerFeedback({
        type: 'error',
        text: 'Could not load that image. Try a smaller JPG or PNG file.',
      });
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleEditPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingEditPhoto(true);
    try {
      const compressed = await compressImageToDataUrl(file, 720, 0.72);
      if (compressed.length <= 65536) {
        setEditDraft((prev) => ({ ...prev, mediaUrl: compressed }));
      }
    } catch {
      // ignore invalid image
    } finally {
      setUploadingEditPhoto(false);
    }
  };

  const applySchedulePreset = (offsetMs: number, setForEdit = false) => {
    const nextVal = toDatetimeLocalValue(Date.now() + offsetMs);
    if (setForEdit) {
      setEditDraft((prev) => ({ ...prev, scheduleDatetime: nextVal }));
    } else {
      setScheduleDatetime(nextVal);
      setPublishMode('scheduled');
      setComposerExpanded(true);
    }
  };

  const handlePublish = async (e: React.FormEvent, overrideMode?: PostStatus) => {
    e.preventDefault();
    if (!profile) {
      onRequireAuth();
      return;
    }
    const modeToUse: PostStatus = overrideMode || publishMode;
    const trimmed = content.trim();
    if (!trimmed) return;
    if (trimmed.length > VALIDATION_LIMITS.POST_CONTENT_MAX) {
      setComposerFeedback({
        type: 'error',
        text: `Post must be under ${VALIDATION_LIMITS.POST_CONTENT_MAX} characters.`,
      });
      return;
    }

    let scheduledMs: number | undefined;
    if (modeToUse === 'scheduled') {
      const parsed = new Date(scheduleDatetime).getTime();
      if (!Number.isFinite(parsed) || parsed <= Date.now() + 30_000) {
        setComposerFeedback({
          type: 'error',
          text: 'Please choose a future date & time at least 1 minute from now for scheduling.',
        });
        return;
      }
      scheduledMs = parsed;
    }

    setSubmitting(true);
    setComposerFeedback(null);

    const inlineHashMatches = Array.from(trimmed.matchAll(/#([a-zA-Z0-9_-]{2,32})/g)).map((m) => m[1]);
    const bgMarkerTag = !mediaUrl && postBgTheme !== 'none' ? [`bg:${postBgTheme}`] : [];
    const parsedTags = Array.from(
      new Set([...bgMarkerTag, ...parseTagsInput(tagsInput), ...inlineHashMatches])
    ).slice(0, 8);
    let resolvedGroupId: string | undefined;
    let resolvedGroupName: string | undefined;
    let resolvedPageId: string | undefined;
    let resolvedPageName: string | undefined;

    if (targetDestination.startsWith('group:')) {
      const gid = targetDestination.slice('group:'.length);
      const found = groups.find((g) => g.id === gid);
      if (found) {
        resolvedGroupId = found.id;
        resolvedGroupName = found.name.slice(0, 80);
      }
    } else if (targetDestination.startsWith('page:')) {
      const pid = targetDestination.slice('page:'.length);
      const found = pages.find((p) => p.id === pid);
      if (found) {
        resolvedPageId = found.id;
        resolvedPageName = found.name.slice(0, 80);
      }
    }

    // Isolate scheduled/draft posts using visibility='private' and preserve author's choice in intendedVisibility
    const effectiveVisibility: PostVisibility =
      modeToUse === 'published' ? visibility : 'private';

    try {
      const basePayload = {
        authorId: profile.uid,
        authorUsername: profile.username,
        authorName: profile.displayName,
        authorAvatar: profile.avatarUrl || '',
        authorVerified: profile.verifiedIdentity,
        ...(profile.activeProfileType
          ? {
              profileType: profile.activeProfileType,
              profileLabel: (profile.activeProfileLabel || '').slice(0, 64),
            }
          : {}),
        content: trimmed,
        ...(mediaUrl ? { mediaUrl } : {}),
        category,
        locationName: (locationName.trim() || profile.cityOrVillage).slice(0, 120),
        country: (country.trim() || profile.country).slice(0, 64),
        settlementType,
        visibility: effectiveVisibility,
        intendedVisibility: visibility,
        postStatus: modeToUse,
        ...(scheduledMs ? { scheduledForMs: scheduledMs } : {}),
        editCount: 0,
        editHistory: [] as string[],
        ...(parsedTags.length > 0 ? { tags: parsedTags } : {}),
        ...(feelingMood ? { feelingMood: feelingMood.slice(0, 48) } : {}),
        allowComments,
        isPinned: pinOnCreate,
        isDeleted: false,
        ...(resolvedGroupId ? { groupId: resolvedGroupId, groupName: resolvedGroupName } : {}),
        ...(resolvedPageId ? { pageId: resolvedPageId, pageName: resolvedPageName } : {}),
        language,
        likesCount: 0,
        commentsCount: 0,
        sharesCount: 0,
        ...(coords ? { lat: coords.lat, lng: coords.lng } : {}),
      };

      if (!isOnline) {
        const localId = `offline_${Date.now()}`;
        await queueOfflinePost({
          localId,
          payload: basePayload,
          createdAtIso: new Date().toISOString(),
        });
        await savePostOffline({
          id: localId,
          ...basePayload,
          createdAt: Date.now(),
          isOfflineQueued: true,
        });
        onRefreshOffline();
        setContent('');
        setMediaUrl('');
        setTagsInput('');
        setDraftRestored(false);
        setComposerFeedback({
          type: 'success',
          text: 'Saved to your offline outbox. It will sync automatically when online.',
        });
        return;
      }

      const postRef = doc(collection(db, 'posts'));
      await setDoc(postRef, {
        ...basePayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (modeToUse === 'published') {
        await updateDoc(doc(db, 'publicProfiles', profile.uid), {
          postsCount: increment(1),
          updatedAt: serverTimestamp(),
        });
        if (resolvedGroupId) {
          updateDoc(doc(db, 'groups', resolvedGroupId), {
            postsCount: increment(1),
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
        if (resolvedPageId) {
          const p = pages.find((item) => item.id === resolvedPageId);
          if (p?.ownerId === profile.uid) {
            updateDoc(doc(db, 'pages', resolvedPageId), {
              postsCount: increment(1),
              updatedAt: serverTimestamp(),
            }).catch(() => {});
          }
        }
        onTrackEvent('share', postRef.id, category, country);
      }

      setContent('');
      setMediaUrl('');
      setTagsInput('');
      setFeelingMood('');
      setPostBgTheme('none');
      setFeelingPickerOpen(false);
      setComposerExpanded(false);
      setPinOnCreate(false);
      setAllowComments(true);
      setCoords(null);
      setTargetDestination('feed');
      setPublishMode('published');
      setDraftRestored(false);
      localStorage.removeItem(FEED_DRAFT_KEY);

      setComposerFeedback({
        type: 'success',
        text:
          modeToUse === 'scheduled'
            ? `Scheduled for ${new Date(scheduledMs!).toLocaleString()}. Switch to Scheduled tab anytime to manage.`
            : modeToUse === 'draft'
            ? 'Saved to Cloud Drafts. Available across all your devices.'
            : 'Published live to ShareKaroo.',
      });
    } catch (error) {
      setComposerFeedback({
        type: 'error',
        text: 'Could not save right now. Please verify your connection and try again.',
      });
      handleFirestoreError(error, OperationType.CREATE, 'posts');
    } finally {
      setSubmitting(false);
    }
  };

  const openEditorForPost = (post: PostItem) => {
    const { bgTheme, visibleTags } = extractPostBgAndTags(post.tags);
    setEditingPostId(post.id);
    setOpenMenuPostId(null);
    setEditDraft({
      content: post.content,
      category: post.category,
      locationName: post.locationName,
      visibility: post.intendedVisibility || post.visibility,
      feelingMood: post.feelingMood || '',
      tagsInput: visibleTags.join(', '),
      mediaUrl: post.mediaUrl || '',
      bgTheme,
      allowComments: post.allowComments !== false,
      isPinned: Boolean(post.isPinned),
      scheduleDatetime: post.scheduledForMs
        ? toDatetimeLocalValue(post.scheduledForMs)
        : toDatetimeLocalValue(Date.now() + 3_600_000),
    });
  };

  const handleSaveEdit = async (post: PostItem) => {
    if (!profile || post.authorId !== profile.uid || !isOnline) return;
    const trimmed = editDraft.content.trim();
    if (!trimmed) return;
    setSavingEdit(true);

    try {
      const bgMarkerTag = !editDraft.mediaUrl && editDraft.bgTheme !== 'none' ? [`bg:${editDraft.bgTheme}`] : [];
      const nextTags = Array.from(new Set([...bgMarkerTag, ...parseTagsInput(editDraft.tagsInput)])).slice(0, 8);
      const nextEditCount = Math.min(10000, (post.editCount || 0) + 1);
      const stampLabel = new Date().toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
      const snapshotEntry = `[Edit #${nextEditCount} · ${stampLabel}] ${post.content.slice(0, 240)}`.slice(0, 320);
      const nextHistory = [snapshotEntry, ...(post.editHistory || [])].slice(0, 10);

      const status = post.postStatus || 'published';
      const effectiveVis: PostVisibility =
        status === 'published' && !post.isDeleted ? editDraft.visibility : 'private';

      const patch: Record<string, unknown> = {
        content: trimmed.slice(0, VALIDATION_LIMITS.POST_CONTENT_MAX),
        category: editDraft.category,
        locationName: (editDraft.locationName.trim() || post.locationName).slice(0, 120),
        visibility: effectiveVis,
        intendedVisibility: editDraft.visibility,
        feelingMood: editDraft.feelingMood.slice(0, 48),
        tags: nextTags,
        mediaUrl: editDraft.mediaUrl.slice(0, 65536),
        allowComments: editDraft.allowComments,
        isPinned: editDraft.isPinned,
        editCount: nextEditCount,
        lastEditedAtMs: Date.now(),
        editHistory: nextHistory,
        updatedAt: serverTimestamp(),
      };

      if (status === 'scheduled' && editDraft.scheduleDatetime) {
        const ms = new Date(editDraft.scheduleDatetime).getTime();
        if (Number.isFinite(ms) && ms > Date.now()) {
          patch.scheduledForMs = ms;
        }
      }

      await updateDoc(doc(db, 'posts', post.id), patch);
      setEditingPostId(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `posts/${post.id}`);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleLifecycleChange = async (
    post: PostItem,
    action: 'publish_now' | 'move_draft' | 'soft_delete' | 'restore' | 'toggle_pin' | 'toggle_comments'
  ) => {
    if (!profile || post.authorId !== profile.uid || !isOnline || post.isOfflineQueued) return;
    setOpenMenuPostId(null);
    const postRef = doc(db, 'posts', post.id);
    const wasLivePublished = !post.isDeleted && (!post.postStatus || post.postStatus === 'published');

    try {
      if (action === 'publish_now') {
        const targetVis = post.intendedVisibility || 'public';
        await updateDoc(postRef, {
          postStatus: 'published',
          visibility: targetVis,
          isDeleted: false,
          updatedAt: serverTimestamp(),
        });
        if (!wasLivePublished) {
          await updateDoc(doc(db, 'publicProfiles', profile.uid), {
            postsCount: increment(1),
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
      } else if (action === 'move_draft') {
        await updateDoc(postRef, {
          postStatus: 'draft',
          intendedVisibility: post.intendedVisibility || post.visibility,
          visibility: 'private',
          isDeleted: false,
          updatedAt: serverTimestamp(),
        });
        if (wasLivePublished) {
          await updateDoc(doc(db, 'publicProfiles', profile.uid), {
            postsCount: Math.max(0, (profile.postsCount || 1) - 1),
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
      } else if (action === 'soft_delete') {
        await updateDoc(postRef, {
          isDeleted: true,
          deletedAtMs: Date.now(),
          intendedVisibility: post.intendedVisibility || post.visibility,
          visibility: 'private',
          updatedAt: serverTimestamp(),
        });
        if (wasLivePublished) {
          await updateDoc(doc(db, 'publicProfiles', profile.uid), {
            postsCount: Math.max(0, (profile.postsCount || 1) - 1),
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
      } else if (action === 'restore') {
        const status = post.postStatus || 'published';
        const targetVis = status === 'published' ? post.intendedVisibility || 'public' : 'private';
        await updateDoc(postRef, {
          isDeleted: false,
          visibility: targetVis,
          updatedAt: serverTimestamp(),
        });
        if (status === 'published') {
          await updateDoc(doc(db, 'publicProfiles', profile.uid), {
            postsCount: increment(1),
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
      } else if (action === 'toggle_pin') {
        await updateDoc(postRef, {
          isPinned: !post.isPinned,
          updatedAt: serverTimestamp(),
        });
      } else if (action === 'toggle_comments') {
        await updateDoc(postRef, {
          allowComments: post.allowComments === false ? true : false,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `posts/${post.id}`);
    }
  };

  const handlePermanentDeletePost = async (post: PostItem) => {
    if (!profile || post.authorId !== profile.uid) return;
    const wasLivePublished = !post.isDeleted && (!post.postStatus || post.postStatus === 'published');
    try {
      await deleteDoc(doc(db, 'posts', post.id));
      if (wasLivePublished) {
        await updateDoc(doc(db, 'publicProfiles', profile.uid), {
          postsCount: Math.max(0, (profile.postsCount || 1) - 1),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      setConfirmPermanentDeleteId(null);
      setOpenMenuPostId(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `posts/${post.id}`);
    }
  };

  const handleCloudBookmark = async (post: PostItem, collectionName: BookmarkCollection) => {
    if (!profile) {
      onRequireAuth();
      return;
    }
    if (!isOnline || post.isOfflineQueued) return;
    const bmId = `${profile.uid}_${post.id}`;
    const existing = bookmarkByPostId[post.id];
    setOpenMenuPostId(null);
    try {
      if (existing && existing.collectionName === collectionName) {
        await deleteDoc(doc(db, 'bookmarks', existing.id));
      } else if (existing) {
        await updateDoc(doc(db, 'bookmarks', existing.id), {
          collectionName,
        });
      } else {
        await setDoc(doc(db, 'bookmarks', bmId), {
          userId: profile.uid,
          postId: post.id,
          collectionName,
          createdAt: serverTimestamp(),
        });
        onTrackEvent('bookmark', post.id, post.category, post.country);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `bookmarks/${bmId}`);
    }
  };

  const saveReactionChoice = (postId: string, reaction: ReactionType | null) => {
    setReactionMap((prev) => {
      const next = { ...prev };
      if (reaction) {
        next[postId] = reaction;
      } else {
        delete next[postId];
      }
      try {
        localStorage.setItem('sharekaroo_post_reactions', JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const handleLikeToggle = async (post: PostItem, chosenReaction?: ReactionType) => {
    if (!profile) {
      onRequireAuth();
      return;
    }
    if (!isOnline || post.isOfflineQueued) return;

    setReactionTrayPostId(null);
    const alreadyLiked = Boolean(likedPostIds[post.id]);
    const currentReaction = reactionMap[post.id] || 'like';
    const likeRef = doc(db, `posts/${post.id}/likes`, profile.uid);
    const postRef = doc(db, 'posts', post.id);

    // If user picked a different reaction emoji while already liked, just switch reaction smoothly
    if (alreadyLiked && chosenReaction && chosenReaction !== currentReaction) {
      saveReactionChoice(post.id, chosenReaction);
      return;
    }

    try {
      setLikedPostIds((prev) => ({ ...prev, [post.id]: !alreadyLiked }));
      if (alreadyLiked) {
        saveReactionChoice(post.id, null);
        await deleteDoc(likeRef);
        const freshSnap = await getDoc(postRef).catch(() => null);
        const currentLikes = Number(freshSnap?.data()?.likesCount ?? post.likesCount ?? 0);
        if (currentLikes > 0) {
          await updateDoc(postRef, {
            likesCount: Math.max(0, currentLikes - 1),
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        saveReactionChoice(post.id, chosenReaction || 'like');
        await setDoc(likeRef, {
          uid: profile.uid,
          createdAt: serverTimestamp(),
        });
        await updateDoc(postRef, {
          likesCount: increment(1),
          updatedAt: serverTimestamp(),
        });
        onTrackEvent('like', post.id, post.category, post.country);

        if (post.authorId !== profile.uid) {
          addDoc(collection(db, 'notifications'), {
            recipientId: post.authorId,
            actorId: profile.uid,
            actorName: profile.displayName.slice(0, 64),
            type: 'like',
            title: 'New reaction on your post',
            body: `${profile.displayName} (@${profile.username}) reacted to your post from ${post.locationName}.`.slice(0, 300),
            targetSection: 'feed',
            targetId: post.id,
            read: false,
            createdAt: serverTimestamp(),
          }).catch(() => {});
        }
      }
    } catch (error) {
      setLikedPostIds((prev) => ({ ...prev, [post.id]: alreadyLiked }));
      handleFirestoreError(error, OperationType.WRITE, `posts/${post.id}/likes`);
    }
  };

  const handleAddComment = async (post: PostItem) => {
    if (!profile) {
      onRequireAuth();
      return;
    }
    if (post.allowComments === false && post.authorId !== profile.uid) return;
    const text = (commentInputs[post.id] || '').trim();
    if (!text || text.length > VALIDATION_LIMITS.COMMENT_MAX || !isOnline) return;

    try {
      const commentRef = doc(collection(db, `posts/${post.id}/comments`));
      await setDoc(commentRef, {
        authorId: profile.uid,
        authorUsername: profile.username,
        authorName: profile.displayName.slice(0, 64),
        content: text,
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'posts', post.id), {
        commentsCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      setCommentInputs((prev) => ({ ...prev, [post.id]: '' }));

      if (post.authorId !== profile.uid) {
        addDoc(collection(db, 'notifications'), {
          recipientId: post.authorId,
          actorId: profile.uid,
          actorName: profile.displayName.slice(0, 64),
          type: 'comment',
          title: 'New reply on your story',
          body: `${profile.displayName} replied: "${text.slice(0, 80)}"`.slice(0, 300),
          targetSection: 'feed',
          targetId: post.id,
          read: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `posts/${post.id}/comments`);
    }
  };

  const handleDeleteComment = async (post: PostItem, comment: PostComment) => {
    if (!profile || !isOnline) return;
    if (profile.uid !== comment.authorId && profile.uid !== post.authorId) return;
    try {
      await deleteDoc(doc(db, `posts/${post.id}/comments`, comment.id));
      await updateDoc(doc(db, 'posts', post.id), {
        commentsCount: Math.max(0, post.commentsCount - 1),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `posts/${post.id}/comments/${comment.id}`);
    }
  };

  const handleOfflineToggle = async (post: PostItem) => {
    const isSaved = offlinePostIds.includes(post.id);
    if (isSaved) {
      await removeOfflinePost(post.id);
    } else {
      await savePostOffline(post);
      onTrackEvent('offline_save', post.id, post.category, post.country);
    }
    onRefreshOffline();
  };

  const handleTranslate = async (post: PostItem) => {
    if (translatedTextMap[post.id]) {
      setTranslatedTextMap((prev) => {
        const copy = { ...prev };
        delete copy[post.id];
        return copy;
      });
      return;
    }
    setTranslatingId(post.id);
    try {
      const res = await fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: post.content, targetLanguage: language }),
      });
      const data = await safeParseJson<{ translatedText?: string }>(res);
      if (res.ok && data.translatedText) {
        setTranslatedTextMap((prev) => ({ ...prev, [post.id]: data.translatedText! }));
      }
    } catch (err) {
      console.error('Translation failed:', err);
    } finally {
      setTranslatingId(null);
    }
  };

  const handleSharePost = async (post: PostItem) => {
    const shareText = `${post.authorName} (@${post.authorUsername}) from ${post.locationName}, ${post.country}:\n\n${post.content}`;
    if (navigator.share) {
      navigator.share({
        title: `ShareKaroo · ${post.authorName}`,
        text: shareText,
      }).catch(() => {});
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(shareText).catch(() => {});
      setCopiedPostId(post.id);
      window.setTimeout(() => setCopiedPostId((prev) => (prev === post.id ? null : prev)), 2000);
    }
    onTrackEvent('share', post.id, post.category, post.country);
    if (profile && isOnline && !post.isOfflineQueued && post.visibility === 'public') {
      updateDoc(doc(db, 'posts', post.id), {
        sharesCount: increment(1),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
  };

  const handleHidePost = (postId: string) => {
    setHiddenPostIds((prev) => Array.from(new Set([...prev, postId])));
    setLastHiddenId(postId);
    setOpenMenuPostId(null);
  };

  const activeNowCount = useMemo(() => {
    return directoryProfiles.filter(
      (u) => formatPresence(u.lastSeenAt, u.showOnlineStatus !== false, nowMs).isOnline
    ).length;
  }, [directoryProfiles, nowMs]);

  const { rankedPosts, mutedHiddenCount } = useMemo(() => {
    const queryLower = searchQuery.trim().toLowerCase();
    const isLifecycleStudioTab =
      feedTab === 'scheduled' || feedTab === 'drafts' || feedTab === 'trash';
    const mutedKeywords = safetySettings.mutedKeywords || [];
    let mutedSkipped = 0;

    const filtered = posts.filter((post) => {
      if (!isLifecycleStudioTab && hiddenPostIds.includes(post.id)) return false;

      if (feedTab === 'scheduled') {
        return Boolean(profile && post.authorId === profile.uid && !post.isDeleted && post.postStatus === 'scheduled');
      }
      if (feedTab === 'drafts') {
        return Boolean(profile && post.authorId === profile.uid && !post.isDeleted && post.postStatus === 'draft');
      }
      if (feedTab === 'trash') {
        return Boolean(profile && post.authorId === profile.uid && post.isDeleted);
      }

      // Main tabs & Saved tab only show live non-deleted published stories
      if (post.isDeleted) return false;
      if (post.postStatus === 'draft' || post.postStatus === 'scheduled') return false;

      if (
        mutedKeywords.length > 0 &&
        post.authorId !== profile?.uid &&
        textMatchesMutedKeywords(
          `${post.content} ${(post.tags || []).join(' ')} ${post.category} ${post.locationName}`,
          mutedKeywords
        )
      ) {
        mutedSkipped += 1;
        return false;
      }

      if (feedTab === 'following' && !followingIds.includes(post.authorId)) return false;
      if (feedTab === 'subscribed' && !subscribedIds.includes(post.authorId)) return false;
      if (feedTab === 'friends' && !friendIds.includes(post.authorId)) return false;
      if (feedTab === 'saved') {
        const bm = bookmarkByPostId[post.id];
        const isOffline = offlinePostIds.includes(post.id);
        if (savedCollectionFilter === 'All') {
          if (!bm && !isOffline) return false;
        } else if (savedCollectionFilter === 'Offline') {
          if (!isOffline) return false;
        } else {
          if (!bm || bm.collectionName !== savedCollectionFilter) return false;
        }
      }
      if ((feedTab === 'city' || feedTab === 'island' || feedTab === 'village') && post.settlementType !== feedTab) {
        return false;
      }
      if (categoryFilter !== 'All' && post.category !== categoryFilter) return false;
      if (countryFilter !== 'All' && post.country !== countryFilter) return false;
      if (queryLower) {
        const tagStr = (post.tags || []).join(' ');
        const haystack = `${post.content} ${post.authorName} ${post.authorUsername} ${post.locationName} ${post.country} ${post.category} ${tagStr} ${post.groupName || ''} ${post.pageName || ''}`.toLowerCase();
        if (!haystack.includes(queryLower)) return false;
      }
      return true;
    });

    if (feedTab === 'scheduled') {
      return {
        rankedPosts: [...filtered].sort((a, b) => (a.scheduledForMs || 0) - (b.scheduledForMs || 0)),
        mutedHiddenCount: mutedSkipped,
      };
    }
    if (feedTab === 'trash') {
      return {
        rankedPosts: [...filtered].sort((a, b) => (b.deletedAtMs || 0) - (a.deletedAtMs || 0)),
        mutedHiddenCount: mutedSkipped,
      };
    }
    if (sortBy === 'newest' || feedTab === 'drafts') {
      return {
        rankedPosts: [...filtered].sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt)),
        mutedHiddenCount: mutedSkipped,
      };
    }
    if (sortBy === 'liked') {
      return {
        rankedPosts: [...filtered].sort((a, b) => b.likesCount - a.likesCount),
        mutedHiddenCount: mutedSkipped,
      };
    }
    if (sortBy === 'discussed') {
      return {
        rankedPosts: [...filtered].sort((a, b) => b.commentsCount - a.commentsCount),
        mutedHiddenCount: mutedSkipped,
      };
    }

    if (feedTab !== 'for_you') {
      return {
        rankedPosts: [...filtered].sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt)),
        mutedHiddenCount: mutedSkipped,
      };
    }

    return {
      rankedPosts: [...filtered].sort((a, b) => {
        const scorePost = (p: PostItem) => {
          const catWeight = affinityWeights[p.category] || 0;
          const regWeight = affinityWeights[p.country] || 0;
          const engagement = p.likesCount * 2 + p.commentsCount * 3 + p.sharesCount * 2;
          const followBoost = followingIds.includes(p.authorId) ? 10 : 0;
          const subBoost = subscribedIds.includes(p.authorId) ? 12 : 0;
          const friendBoost = friendIds.includes(p.authorId) ? 14 : 0;
          const verifiedBoost = p.authorVerified ? 4 : 0;
          const pinBoost = p.isPinned ? 6 : 0;
          const recencyHours = Math.max(1, (nowMs - getTimestampMillis(p.createdAt)) / 3_600_000);
          const recencyBoost = Math.max(0, 24 - recencyHours * 0.5);
          return catWeight * 4 + regWeight * 3 + engagement + followBoost + subBoost + friendBoost + verifiedBoost + pinBoost + recencyBoost;
        };
        return scorePost(b) - scorePost(a);
      }),
      mutedHiddenCount: mutedSkipped,
    };
  }, [
    posts,
    profile,
    hiddenPostIds,
    feedTab,
    savedCollectionFilter,
    bookmarkByPostId,
    followingIds,
    subscribedIds,
    friendIds,
    offlinePostIds,
    categoryFilter,
    countryFilter,
    sortBy,
    searchQuery,
    affinityWeights,
    nowMs,
    safetySettings.mutedKeywords,
  ]);

  const resolveAuthorProfile = (post: PostItem): PublicProfile => {
    const existing = directoryProfiles.find((u) => u.uid === post.authorId);
    if (existing) return existing;
    if (profile && profile.uid === post.authorId) return profile;
    return {
      uid: post.authorId,
      username: post.authorUsername,
      displayName: post.authorName,
      bio: '',
      avatarUrl: post.authorAvatar || '',
      country: post.country,
      cityOrVillage: post.locationName,
      settlementType: post.settlementType,
      language: post.language,
      verifiedIdentity: post.authorVerified,
      privacyLevel: 'public',
      followersCount: 0,
      followingCount: 0,
      subscribersCount: 0,
      friendsCount: 0,
      postsCount: 1,
    };
  };

  return (
    <div className="space-y-5">
      {/* Full-Screen Post Photo Lightbox */}
      {lightboxImageUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightboxImageUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxImageUrl(null)}
            aria-label="Close full image preview"
            className="absolute top-4 right-4 p-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white min-h-[44px] min-w-[44px] flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxImageUrl}
            alt="Post photo full view"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[88vh] rounded-xl object-contain shadow-2xl"
          />
        </div>
      )}

      {/* Edit History Audit Modal */}
      {historyModalPost && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setHistoryModalPost(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden flex flex-col max-h-[82vh]"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <History className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  Post Edit Audit · Edited {historyModalPost.editCount || 0}{' '}
                  {(historyModalPost.editCount || 0) === 1 ? 'time' : 'times'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setHistoryModalPost(null)}
                aria-label="Close edit history"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3">
                <div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Created</p>
                  <p className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {getTimestampMillis(historyModalPost.createdAt)
                      ? new Date(getTimestampMillis(historyModalPost.createdAt)).toLocaleString()
                      : 'Recently'}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Last Edited</p>
                  <p className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {historyModalPost.lastEditedAtMs
                      ? new Date(historyModalPost.lastEditedAtMs).toLocaleString()
                      : 'Original version'}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-300">
                  Current Live Version
                </p>
                <div className="rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/50 dark:bg-teal-950/20 p-3 text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                  {historyModalPost.content}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Previous Versions ({(historyModalPost.editHistory || []).length})
                </p>
                {(historyModalPost.editHistory || []).length === 0 ? (
                  <p className="text-slate-500 dark:text-slate-400">
                    No prior text snapshots recorded yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {(historyModalPost.editHistory || []).map((entry, i) => (
                      <div
                        key={i}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-slate-700 dark:text-slate-300 leading-relaxed"
                      >
                        {entry}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Calm Greeting & Editorial Horizon */}
      <div className="relative overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-900">
        <img
          src={HERO_ASSET_PATHS.heroBanner}
          alt="Global coastal city and island overlook connected on ShareKaroo"
          referrerPolicy="no-referrer"
          decoding="async"
          fetchPriority="high"
          className="w-full h-44 sm:h-48 object-cover opacity-70"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/60 to-slate-950/35 flex flex-col justify-between p-4 sm:p-6">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="text-[11px] sm:text-xs font-medium text-teal-200 tabular-nums truncate">
              {activeNowCount} active now · {posts.filter((p) => !p.isDeleted && (!p.postStatus || p.postStatus === 'published')).length} stories · {lifecycleCounts.saved} saved
            </span>
            <button
              type="button"
              onClick={() => setComfortOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-white/25 bg-slate-950/75 text-[11px] sm:text-xs font-semibold text-white hover:bg-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-teal-300" />
              <span>Feed Comfort</span>
            </button>
          </div>

          <div className="max-w-xl">
            <h1 className="text-xl sm:text-2xl font-bold text-white leading-tight [text-wrap:balance]">
              {profile
                ? `${getTimeGreeting(nowMs)}, ${profile.displayName.split(' ')[0]}.`
                : 'Connect peacefully across cities, islands, and villages.'}
            </h1>
            <p className="mt-1 text-xs text-slate-200 line-clamp-2">
              {profile
                ? `Sharing from ${profile.cityOrVillage}, ${profile.country} · Schedule posts, save drafts, track edits & bookmark anywhere`
                : 'Read stories globally, translate any language, or sign in to share your voice.'}
            </p>
          </div>
        </div>
      </div>

      {/* Dismissible 1-Tap Easy Start Strip */}
      {showWelcomeGuide && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-bold text-slate-900 dark:text-white">
                Easy 1-Tap Shortcuts
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Jump straight to the tools you use most — or press Ctrl+K anytime to search everything.
              </p>
            </div>
            {onDismissWelcomeGuide && (
              <button
                type="button"
                onClick={onDismissWelcomeGuide}
                aria-label="Hide easy shortcuts guide"
                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 min-h-[36px]"
              >
                Hide
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              type="button"
              onClick={() => {
                setPublishMode('published');
                setComposerExpanded(true);
              }}
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/30 text-xs font-semibold text-teal-800 dark:text-teal-200 hover:bg-teal-100 dark:hover:bg-teal-900/40 min-h-[42px]"
            >
              <Send className="w-3.5 h-3.5 shrink-0" />
              <span>Write Post</span>
            </button>
            {onQuickNavigateSection && (
              <>
                <button
                  type="button"
                  onClick={() => onQuickNavigateSection('marketplace')}
                  className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-teal-500 min-h-[42px]"
                >
                  <Globe2 className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                  <span>Shop &amp; Sell</span>
                </button>
                <button
                  type="button"
                  onClick={() => onQuickNavigateSection('wallet')}
                  className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-teal-500 min-h-[42px]"
                >
                  <Bookmark className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Wallets</span>
                </button>
                <button
                  type="button"
                  onClick={() => onQuickNavigateSection('communities')}
                  className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-teal-500 min-h-[42px]"
                >
                  <Users className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span>Groups &amp; Pages</span>
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* 24-Hour Status Updates & Admin-Approved Promotional Status Reels */}
      <StatusStoriesStrip
        profile={profile}
        stories={statusStories}
        sponsoredStatusAds={statusAds}
        allowStatusAds={adSettings.enabledPlacements.status}
        allowVideoAds={adSettings.allowVideoAds}
        isOnline={isOnline}
        nowMs={nowMs}
        onRequireAuth={onRequireAuth}
        onAdImpression={onAdImpression}
        onAdCtaClick={(ad) => onAdCtaClick?.(ad)}
        onOpenAdsStudio={onOpenAdsStudio}
      />

      {/* Feed Comfort & Reading Preferences Drawer */}
      {comfortOpen && (
        <div className="rounded-xl border border-teal-200 dark:border-teal-900 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Peaceful Reading &amp; Comfort Preferences
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Customize how calm, spacious, and focused your feed feels on this device.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setComfortOpen(false)}
              aria-label="Close comfort settings"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 flex items-center justify-between gap-2 cursor-pointer">
              <div>
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">Zen Reading Mode</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Hide public like &amp; reply counts</p>
              </div>
              <input
                type="checkbox"
                checked={comfortPrefs.calmMode}
                onChange={(e) => setComfortPrefs((p) => ({ ...p, calmMode: e.target.checked }))}
                className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
              />
            </label>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 space-y-1.5">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">Card Spacing</p>
              <div className="grid grid-cols-2 gap-1.5">
                {(['comfortable', 'compact'] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setComfortPrefs((p) => ({ ...p, density: d }))}
                    className={`py-1 rounded text-[11px] font-semibold capitalize ${
                      comfortPrefs.density === d
                        ? 'bg-white dark:bg-slate-800 text-teal-700 dark:text-teal-300 border border-teal-500/40'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 space-y-1.5">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">Story Text Size</p>
              <div className="grid grid-cols-2 gap-1.5">
                {(['standard', 'relaxed'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setComfortPrefs((p) => ({ ...p, textSize: s }))}
                    className={`py-1 rounded text-[11px] font-semibold capitalize ${
                      comfortPrefs.textSize === s
                        ? 'bg-white dark:bg-slate-800 text-teal-700 dark:text-teal-300 border border-teal-500/40'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {hiddenPostIds.length > 0 && (
            <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
              <span className="text-slate-500 dark:text-slate-400">
                {hiddenPostIds.length} story(s) tucked away from your feed.
              </span>
              <button
                type="button"
                onClick={() => {
                  setHiddenPostIds([]);
                  setLastHiddenId(null);
                }}
                className="inline-flex items-center gap-1 font-semibold text-teal-600 dark:text-teal-400 hover:underline"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restore hidden posts</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Facebook-Style "What's on your mind?" Composer Card */}
      <form
        onSubmit={(e) => handlePublish(e)}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 space-y-3"
      >
        {!(composerExpanded || content.length > 0 || mediaUrl || feelingMood || postBgTheme !== 'none') ? (
          /* Compact 1-Tap Trigger Bar (Just like Facebook) */
          <div className="space-y-2.5">
            <div className="flex items-center gap-2.5">
              <img
                src={profile?.avatarUrl || HERO_ASSET_PATHS.explorerAvatar}
                alt={profile?.displayName || 'Guest explorer'}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = HERO_ASSET_PATHS.explorerAvatar;
                }}
                className="w-10 h-10 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
              />
              <button
                type="button"
                onClick={() => {
                  setComposerExpanded(true);
                  window.setTimeout(() => composerTextareaRef.current?.focus(), 40);
                }}
                className="flex-1 text-left px-4 py-2.5 rounded-full bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200/75 dark:hover:bg-slate-800 text-sm text-slate-500 dark:text-slate-300 transition-colors min-h-[42px] truncate"
              >
                {profile
                  ? `What's on your mind, ${profile.displayName.split(' ')[0]}?`
                  : t(language, 'whatsHappening')}
              </button>
            </div>

            <div className="grid grid-cols-4 gap-1 pt-2 border-t border-slate-100 dark:border-slate-800">
              <label className="inline-flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap min-h-[40px]">
                <ImagePlus className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>{uploadingPhoto ? 'Loading...' : 'Photo'}</span>
                <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
              </label>

              <button
                type="button"
                onClick={() => {
                  setComposerExpanded(true);
                  setFeelingPickerOpen(true);
                  window.setTimeout(() => composerTextareaRef.current?.focus(), 40);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap min-h-[40px]"
              >
                <Smile className="w-4 h-4 text-amber-500 shrink-0" />
                <span>Feeling</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setComposerExpanded(true);
                  attachCurrentGps();
                }}
                className="inline-flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap min-h-[40px]"
              >
                <MapPin className="w-4 h-4 text-rose-500 shrink-0" />
                <span>Check in</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setComposerExpanded(true);
                  setPublishMode('scheduled');
                  window.setTimeout(() => composerTextareaRef.current?.focus(), 40);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap min-h-[40px]"
              >
                <CalendarClock className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                <span>Schedule</span>
              </button>
            </div>
          </div>
        ) : (
          /* Expanded Facebook-Style Create Post Flow */
          <div className="space-y-3">
            {/* Top Mode Tabs + Collapse */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                {(
                  [
                    ['published', 'Post Now', Send],
                    ['scheduled', 'Schedule', CalendarClock],
                    ['draft', 'Save Draft', FileEdit],
                  ] as const
                ).map(([modeKey, modeLabel, ModeIcon]) => (
                  <button
                    key={modeKey}
                    type="button"
                    onClick={() => setPublishMode(modeKey)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                      publishMode === modeKey
                        ? 'bg-white dark:bg-slate-800 text-teal-700 dark:text-teal-300 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <ModeIcon className="w-3.5 h-3.5" />
                    <span>{modeLabel}</span>
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  setComposerExpanded(false);
                  setFeelingPickerOpen(false);
                  setComposerMoreOpen(false);
                }}
                aria-label="Minimize post composer"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[34px] min-w-[34px] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Facebook Author + Audience + Destination Header */}
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-start gap-2.5 min-w-0">
                <img
                  src={profile?.avatarUrl || HERO_ASSET_PATHS.explorerAvatar}
                  alt={profile?.displayName || 'Guest explorer'}
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    e.currentTarget.onerror = null;
                    e.currentTarget.src = HERO_ASSET_PATHS.explorerAvatar;
                  }}
                  className="w-10 h-10 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                />
                <div className="min-w-0 space-y-1">
                  <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white leading-tight">
                    <span>{profile?.displayName || 'Guest Explorer'}</span>
                    {feelingMood && (
                      <span className="font-normal text-slate-600 dark:text-slate-300">
                        {' '}is feeling <strong>{feelingMood}</strong>
                      </span>
                    )}
                    {coords && (
                      <span className="font-normal text-slate-500 dark:text-slate-400">
                        {' '}in <strong>{locationName || profile?.cityOrVillage}</strong>
                      </span>
                    )}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
                      aria-label="Post privacy visibility"
                      value={visibility}
                      onChange={(e) => setVisibility(e.target.value as PostVisibility)}
                      className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-800 dark:text-slate-100 min-h-[28px]"
                    >
                      <option value="public">🌐 Public</option>
                      <option value="followers">👥 Followers</option>
                      <option value="group">👨‍👩‍👧 Group</option>
                      <option value="private">🔒 Only Me</option>
                    </select>

                    <select
                      aria-label="Post category"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-800 dark:text-slate-100 min-h-[28px]"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {FEED_CATEGORY_EMOJIS[c] || '💬'} {c}
                        </option>
                      ))}
                    </select>

                    {profile && (eligibleGroups.length > 0 || eligiblePages.length > 0) && (
                      <select
                        aria-label="Destination feed, group, or page"
                        value={targetDestination}
                        onChange={(e) => setTargetDestination(e.target.value)}
                        className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-800 dark:text-slate-100 min-h-[28px] max-w-[180px]"
                      >
                        <option value="feed">Feed</option>
                        {eligibleGroups.map((g) => (
                          <option key={`g-${g.id}`} value={`group:${g.id}`}>
                            Group: {g.name}
                          </option>
                        ))}
                        {eligiblePages.map((p) => (
                          <option key={`p-${p.id}`} value={`page:${p.id}`}>
                            Page: {p.name}
                          </option>
                        ))}
                      </select>
                    )}

                    {profile && onQuickSwitchPersona && onOpenProfileStudio && (
                      <ProfileSwitcherButton
                        profile={profile}
                        ownIdentityProfiles={ownIdentityProfiles}
                        onSwitchPersona={onQuickSwitchPersona}
                        onOpenProfileStudio={onOpenProfileStudio}
                        onRequireAuth={onRequireAuth}
                        variant="inline"
                      />
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Colored Background Post Canvas OR Clean Writing Input */}
            {!mediaUrl && postBgTheme !== 'none' && content.length <= 260 ? (
              <div
                className={`rounded-xl min-h-[176px] p-5 flex items-center justify-center transition-all ${
                  POST_BG_THEMES.find((t) => t.id === postBgTheme)?.cardClass || ''
                }`}
              >
                <textarea
                  ref={composerTextareaRef}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && content.trim() && !submitting) {
                      e.preventDefault();
                      handlePublish(e as unknown as React.FormEvent);
                    }
                  }}
                  rows={3}
                  maxLength={VALIDATION_LIMITS.POST_CONTENT_MAX}
                  placeholder={`What's on your mind, ${profile?.displayName.split(' ')[0] || 'friend'}?`}
                  className="w-full resize-none bg-transparent text-center text-lg sm:text-xl font-bold text-white placeholder:text-white/75 focus:outline-none"
                />
              </div>
            ) : (
              <textarea
                ref={composerTextareaRef}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && content.trim() && !submitting) {
                    e.preventDefault();
                    handlePublish(e as unknown as React.FormEvent);
                  }
                }}
                rows={3}
                maxLength={VALIDATION_LIMITS.POST_CONTENT_MAX}
                placeholder={`${
                  profile ? `What's on your mind, ${profile.displayName.split(' ')[0]}?` : t(language, 'whatsHappening')
                } (Ctrl+Enter to publish)`}
                className="w-full resize-none rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3.5 py-3 text-[15px] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            )}

            {/* Facebook Background Swatch Picker (for text posts) */}
            {!mediaUrl && content.length <= 260 && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Palette className="w-3.5 h-3.5 text-slate-400 mr-0.5 shrink-0" />
                  {POST_BG_THEMES.map((theme) => (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() => setPostBgTheme(theme.id)}
                      title={`${theme.label} background`}
                      aria-label={`${theme.label} post background`}
                      className={`w-6 h-6 rounded-md border transition-transform ${theme.swatchClass} ${
                        postBgTheme === theme.id
                          ? 'ring-2 ring-teal-500 ring-offset-1 dark:ring-offset-slate-900 scale-110'
                          : 'opacity-80 hover:opacity-100'
                      }`}
                    />
                  ))}
                </div>
                {draftRestored && content.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      setContent('');
                      setDraftRestored(false);
                      localStorage.removeItem(FEED_DRAFT_KEY);
                    }}
                    className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline"
                  >
                    Clear local draft
                  </button>
                )}
              </div>
            )}

            {/* 1-Tap Feeling / Mood Picker Grid */}
            {feelingPickerOpen && (
              <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-amber-900 dark:text-amber-200 inline-flex items-center gap-1.5">
                    <Smile className="w-3.5 h-3.5 text-amber-500" />
                    How are you feeling?
                  </span>
                  {feelingMood && (
                    <button
                      type="button"
                      onClick={() => {
                        setFeelingMood('');
                        setFeelingPickerOpen(false);
                      }}
                      className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {MOOD_OPTIONS.filter(Boolean).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        setFeelingMood((prev) => (prev === m ? '' : m));
                        setFeelingPickerOpen(false);
                      }}
                      className={`px-2.5 py-2 rounded-lg text-xs font-semibold text-left border transition-colors ${
                        feelingMood === m
                          ? 'border-amber-500 bg-amber-100 dark:bg-amber-900/40 text-amber-900 dark:text-amber-100'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-amber-400'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Schedule Date/Time & Presets */}
            {publishMode === 'scheduled' && (
              <div className="rounded-xl border border-teal-200 dark:border-teal-900/70 bg-teal-50/50 dark:bg-teal-950/20 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-teal-800 dark:text-teal-200">
                    <CalendarClock className="w-4 h-4" />
                    Schedule Auto-Publish Time
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      ['+1h', 3_600_000],
                      ['+6h', 21_600_000],
                      ['+24h', 86_400_000],
                      ['+3 days', 259_200_000],
                    ].map(([label, ms]) => (
                      <button
                        key={String(label)}
                        type="button"
                        onClick={() => applySchedulePreset(Number(ms))}
                        className="px-2.5 py-1 rounded-md border border-teal-300 dark:border-teal-800 bg-white dark:bg-slate-900 text-[11px] font-semibold text-teal-700 dark:text-teal-300 hover:bg-teal-50"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="datetime-local"
                  aria-label="Schedule publish date and time"
                  value={scheduleDatetime}
                  min={toDatetimeLocalValue(Date.now() + 60_000)}
                  onChange={(e) => setScheduleDatetime(e.target.value)}
                  className="w-full sm:w-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[38px]"
                />
              </div>
            )}

            {/* Optional Photo Attachment Preview */}
            {mediaUrl && (
              <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                <img
                  src={mediaUrl}
                  alt="Post attachment preview"
                  className="w-full max-h-72 object-cover"
                />
                <button
                  type="button"
                  onClick={() => setMediaUrl('')}
                  aria-label="Remove attached photo"
                  className="absolute top-2 right-2 p-1.5 rounded-full bg-slate-950/75 text-white hover:bg-slate-900"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Quick Inspiration Prompts when empty */}
            {!content.trim() && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 mr-1">
                  <Sparkles className="w-3 h-3 text-teal-500" />
                  Prompts:
                </span>
                {STORY_PROMPTS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => {
                      setContent(p.starter);
                      setCategory(p.category);
                      composerTextareaRef.current?.focus();
                    }}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:border-teal-500/50 transition-colors"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            )}

            {/* Optional Extra Controls (Tags, Place, Replies, Pin) */}
            {composerMoreOpen && (
              <div className="space-y-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select
                    aria-label="Settlement type"
                    value={settlementType}
                    onChange={(e) => setSettlementType(e.target.value as SettlementType)}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 min-h-[38px]"
                  >
                    <option value="city">City</option>
                    <option value="island">Island</option>
                    <option value="village">Village</option>
                  </select>
                  <select
                    aria-label="Country"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 min-h-[38px]"
                  >
                    {GLOBAL_COUNTRIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={locationName}
                    onChange={(e) => setLocationName(e.target.value)}
                    placeholder="City or village name"
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-700 dark:text-slate-200 min-h-[38px]"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[180px]">
                    <Hash className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={tagsInput}
                      onChange={(e) => setTagsInput(e.target.value)}
                      placeholder="Tags or #hashtags"
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[38px]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setAllowComments((v) => !v)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold min-h-[38px] whitespace-nowrap ${
                      allowComments
                        ? 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                        : 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {allowComments ? 'Comments On' : 'Comments Off'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPinOnCreate((v) => !v)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold min-h-[38px] whitespace-nowrap ${
                      pinOnCreate
                        ? 'border-teal-500 bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {pinOnCreate ? '📌 Pinned' : 'Pin Post'}
                  </button>
                </div>
              </div>
            )}

            {/* Add to Your Post Tray + Primary Post Button */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-950/60">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Add to post
              </span>
              <div className="flex flex-wrap items-center gap-1">
                <label
                  title="Add photo"
                  className="p-2 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer min-h-[38px] min-w-[38px] flex items-center justify-center"
                >
                  <ImagePlus className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
                </label>
                <button
                  type="button"
                  onClick={() => setFeelingPickerOpen((v) => !v)}
                  title="Add feeling or mood"
                  className={`p-2 rounded-lg min-h-[38px] min-w-[38px] flex items-center justify-center ${
                    feelingPickerOpen || feelingMood
                      ? 'bg-amber-100 dark:bg-amber-900/40'
                      : 'hover:bg-slate-200/70 dark:hover:bg-slate-800'
                  }`}
                >
                  <Smile className="w-4 h-4 text-amber-500" />
                </button>
                <button
                  type="button"
                  onClick={attachCurrentGps}
                  title="Check in with GPS location"
                  className={`p-2 rounded-lg min-h-[38px] min-w-[38px] flex items-center justify-center ${
                    coords
                      ? 'bg-rose-100 dark:bg-rose-900/40'
                      : 'hover:bg-slate-200/70 dark:hover:bg-slate-800'
                  }`}
                >
                  <MapPin className="w-4 h-4 text-rose-500" />
                </button>
                <button
                  type="button"
                  onClick={() => setPublishMode((m) => (m === 'scheduled' ? 'published' : 'scheduled'))}
                  title="Schedule publish time"
                  className={`p-2 rounded-lg min-h-[38px] min-w-[38px] flex items-center justify-center ${
                    publishMode === 'scheduled'
                      ? 'bg-teal-100 dark:bg-teal-900/40'
                      : 'hover:bg-slate-200/70 dark:hover:bg-slate-800'
                  }`}
                >
                  <CalendarClock className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                </button>
                <button
                  type="button"
                  onClick={() => setComposerMoreOpen((v) => !v)}
                  title="Location, tags & reply settings"
                  className={`p-2 rounded-lg min-h-[38px] min-w-[38px] flex items-center justify-center ${
                    composerMoreOpen
                      ? 'bg-slate-200 dark:bg-slate-800 text-teal-600'
                      : 'hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <SlidersHorizontal className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-mono tabular-nums text-slate-400">
                {content.length}/{VALIDATION_LIMITS.POST_CONTENT_MAX}
                {coords ? ` · GPS ${coords.lat}, ${coords.lng}` : ''}
              </span>
              <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
                {isOnline && content.trim() && publishMode !== 'draft' && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={(e) => handlePublish(e as unknown as React.FormEvent, 'draft')}
                    className="px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap min-h-[42px]"
                  >
                    Save Draft
                  </button>
                )}
                <button
                  type="submit"
                  disabled={submitting || !content.trim()}
                  className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-lg bg-teal-600 text-white text-xs sm:text-sm font-bold hover:bg-teal-700 disabled:opacity-50 transition-colors whitespace-nowrap min-h-[42px]"
                >
                  {publishMode === 'scheduled' ? (
                    <CalendarClock className="w-4 h-4" />
                  ) : publishMode === 'draft' ? (
                    <FileEdit className="w-4 h-4" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  <span>
                    {submitting
                      ? 'Posting...'
                      : publishMode === 'scheduled'
                      ? 'Schedule Post'
                      : publishMode === 'draft'
                      ? 'Save Cloud Draft'
                      : 'Post'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}

        {composerFeedback && (
          <p
            className={`text-xs font-medium ${
              composerFeedback.type === 'error'
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-teal-700 dark:text-teal-300'
            }`}
          >
            {composerFeedback.text}
          </p>
        )}
      </form>

      {/* Primary Feed Tabs + Post Management Studio Tabs */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto">
          {(
            [
              ['for_you', t(language, 'forYou')],
              ['following', t(language, 'following')],
              ['subscribed', 'Subscribed'],
              ['friends', 'Friends'],
              ['saved', `Saved (${lifecycleCounts.saved})`],
              ...(profile
                ? ([
                    ['scheduled', `Scheduled (${lifecycleCounts.scheduled})`],
                    ['drafts', `Drafts (${lifecycleCounts.drafts})`],
                    ['trash', `Trash (${lifecycleCounts.trash})`],
                  ] as const)
                : []),
              ['city', t(language, 'cities')],
              ['island', t(language, 'islands')],
              ['village', t(language, 'villages')],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFeedTab(id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
                feedTab === id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {feedTab === 'saved' && (
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1">
              <FolderHeart className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
              Collection:
            </span>
            {(['All', ...BOOKMARK_COLLECTIONS, 'Offline'] as const).map((col) => (
              <button
                key={col}
                type="button"
                onClick={() => setSavedCollectionFilter(col)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                  savedCollectionFilter === col
                    ? 'bg-teal-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {col}
              </button>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search stories, #tags, creators, cities..."
            className="sm:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 min-h-[40px]"
          />

          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="sm:col-span-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs text-slate-700 dark:text-slate-200 min-h-[40px]"
          >
            <option value="All">All Topics</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <select
            aria-label="Filter by country"
            value={countryFilter}
            onChange={(e) => setCountryFilter(e.target.value)}
            className="sm:col-span-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs text-slate-700 dark:text-slate-200 min-h-[40px]"
          >
            <option value="All">All Countries</option>
            {GLOBAL_COUNTRIES.filter((c) => c !== 'Global').map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <select
            aria-label="Sort feed"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'smart' | 'newest' | 'liked' | 'discussed')}
            className="sm:col-span-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs text-slate-700 dark:text-slate-200 min-h-[40px]"
          >
            <option value="smart">Smart Rank</option>
            <option value="newest">Newest</option>
            <option value="liked">Most Liked</option>
            <option value="discussed">Most Replies</option>
          </select>
        </div>
      </div>

      {/* Undo Hide Bar */}
      {lastHiddenId && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 flex items-center justify-between text-xs">
          <span className="text-slate-600 dark:text-slate-300">
            Story tucked away from your feed for a quieter read.
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setHiddenPostIds((prev) => prev.filter((id) => id !== lastHiddenId));
                setLastHiddenId(null);
              }}
              className="font-semibold text-teal-600 dark:text-teal-400 hover:underline"
            >
              Undo
            </button>
            <button
              type="button"
              onClick={() => setLastHiddenId(null)}
              aria-label="Dismiss undo notice"
              className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {mutedHiddenCount > 0 && !dismissMutedBanner && (
        <div className="rounded-xl border border-teal-200 dark:border-teal-900 bg-teal-50/70 dark:bg-teal-950/25 px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
          <span className="text-teal-900 dark:text-teal-200 font-medium tabular-nums">
            <ShieldCheck className="w-3.5 h-3.5 inline mr-1.5 text-teal-600" />
            {mutedHiddenCount} post(s) filtered by your Muted Keywords Shield.
          </span>
          <div className="flex items-center gap-3 shrink-0">
            {onOpenSafetyCenter && (
              <button
                type="button"
                onClick={onOpenSafetyCenter}
                className="font-semibold text-teal-700 dark:text-teal-300 hover:underline"
              >
                Manage Filter
              </button>
            )}
            <button
              type="button"
              onClick={() => setDismissMutedBanner(true)}
              aria-label="Dismiss keyword filter notice"
              className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Feed List */}
      {loadingPosts ? (
        <div className="space-y-4">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 animate-pulse space-y-3"
            >
              <div className="h-4 w-48 bg-slate-200 dark:bg-slate-800 rounded" />
              <div className="h-3 w-full bg-slate-100 dark:bg-slate-800 rounded" />
              <div className="h-3 w-2/3 bg-slate-100 dark:bg-slate-800 rounded" />
            </div>
          ))}
        </div>
      ) : rankedPosts.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
          <Globe2 className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {feedTab === 'scheduled'
              ? 'No scheduled posts queued'
              : feedTab === 'drafts'
              ? 'No saved cloud drafts yet'
              : feedTab === 'trash'
              ? 'Trash is empty'
              : feedTab === 'saved'
              ? 'No saved or bookmarked stories yet'
              : 'No stories match this filter yet'}
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {feedTab === 'scheduled'
              ? 'Use Schedule in the composer above to queue future posts with automatic publishing.'
              : feedTab === 'drafts'
              ? 'Save unfinished stories to Cloud Drafts so you can polish and publish from any device.'
              : feedTab === 'trash'
              ? 'Deleted posts go to Trash first so you can restore or delete permanently.'
              : 'Try resetting filters, sharing a story above, or picking a global hub below.'}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {(categoryFilter !== 'All' || countryFilter !== 'All' || searchQuery || feedTab !== 'for_you') && (
              <button
                type="button"
                onClick={() => {
                  setFeedTab('for_you');
                  setCategoryFilter('All');
                  setCountryFilter('All');
                  setSearchQuery('');
                }}
                className="px-3.5 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700"
              >
                Back to For You
              </button>
            )}
            {GLOBAL_HUBS.slice(0, 4).map((hub) => (
              <button
                key={hub.id}
                type="button"
                onClick={() => {
                  setLocationName(hub.name);
                  setCountry(hub.country);
                  setSettlementType(hub.settlementType);
                  setComposerExpanded(true);
                  setFeedTab('for_you');
                  setSearchQuery('');
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Post from {hub.name}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className={comfortPrefs.density === 'compact' ? 'space-y-3' : 'space-y-4'}>
          {rankedPosts.map((post, idx) => {
            const isSavedOffline = offlinePostIds.includes(post.id);
            const bookmark = bookmarkByPostId[post.id];
            const isLiked = Boolean(likedPostIds[post.id]);
            const translated = translatedTextMap[post.id];
            const isCommentsOpen = expandedCommentsPostId === post.id;
            const postComments = commentsMap[post.id] || [];
            const authorProfile = resolveAuthorProfile(post);
            const authorPresence = formatPresence(
              authorProfile.lastSeenAt,
              authorProfile.showOnlineStatus !== false,
              nowMs
            );
            const isOwnPost = profile?.uid === post.authorId;
            const isFollowingAuthor = followingIds.includes(post.authorId);
            const displayBody = translated || post.content;
            const isLongStory = displayBody.length > 380;
            const isStoryExpanded = Boolean(expandedStoryIds[post.id]);
            const renderedBody =
              isLongStory && !isStoryExpanded
                ? `${displayBody.slice(0, 380).trimEnd()}...`
                : displayBody;
            const editCount = post.editCount || 0;
            const postStatus: PostStatus = post.postStatus || 'published';
            const { bgTheme, visibleTags } = extractPostBgAndTags(post.tags);
            const activeBgMeta = POST_BG_THEMES.find((t) => t.id === bgTheme);
            const showColoredCard = Boolean(
              activeBgMeta && activeBgMeta.id !== 'none' && !post.mediaUrl && displayBody.length <= 260
            );
            const myReactionId: ReactionType | null = isLiked ? reactionMap[post.id] || 'like' : null;
            const myReactionMeta = myReactionId
              ? POST_REACTIONS.find((r) => r.id === myReactionId) || POST_REACTIONS[0]
              : null;

            return (
              <React.Fragment key={post.id}>
                <motion.article
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.18 }}
                  className={`rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 transition-colors relative ${
                    comfortPrefs.density === 'compact' ? 'p-4 space-y-2.5' : 'p-5 sm:p-6 space-y-3.5'
                  }`}
                >
                  {/* Lifecycle Status Banner for Scheduled / Draft / Trashed / Pinned */}
                  {(post.isDeleted || postStatus !== 'published' || post.isPinned || post.groupName || post.pageName) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800 text-[11px]">
                      <div className="flex flex-wrap items-center gap-2 font-semibold">
                        {post.isDeleted && (
                          <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400">
                            <Trash2 className="w-3.5 h-3.5" />
                            In Trash · {post.deletedAtMs ? new Date(post.deletedAtMs).toLocaleDateString() : 'Removed'}
                          </span>
                        )}
                        {!post.isDeleted && postStatus === 'scheduled' && (
                          <span className="inline-flex items-center gap-1.5 text-teal-700 dark:text-teal-300">
                            <CalendarClock className="w-3.5 h-3.5" />
                            Scheduled ({post.scheduledForMs ? new Date(post.scheduledForMs).toLocaleString() : ''}) ·{' '}
                            {post.scheduledForMs ? formatCountdown(post.scheduledForMs, nowMs) : ''}
                          </span>
                        )}
                        {!post.isDeleted && postStatus === 'draft' && (
                          <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
                            <FileEdit className="w-3.5 h-3.5" />
                            Cloud Draft · Target: {post.intendedVisibility || 'public'}
                          </span>
                        )}
                        {post.isPinned && (
                          <span className="inline-flex items-center gap-1 text-teal-600 dark:text-teal-400">
                            <Pin className="w-3.5 h-3.5" />
                            Pinned
                          </span>
                        )}
                        {post.groupName && (
                          <span className="text-slate-600 dark:text-slate-300">
                            Group: <strong>{post.groupName}</strong>
                          </span>
                        )}
                        {post.pageName && (
                          <span className="text-slate-600 dark:text-slate-300">
                            Page: <strong>{post.pageName}</strong>
                          </span>
                        )}
                      </div>

                      {isOwnPost && (post.isDeleted || postStatus !== 'published') && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {post.isDeleted ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleLifecycleChange(post, 'restore')}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-teal-600 text-white font-semibold hover:bg-teal-700"
                              >
                                <ArchiveRestore className="w-3 h-3" />
                                Restore
                              </button>
                              {confirmPermanentDeleteId === post.id ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handlePermanentDeletePost(post)}
                                    className="px-2.5 py-1 rounded-md bg-rose-600 text-white font-semibold"
                                  >
                                    Delete Forever
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmPermanentDeleteId(null)}
                                    className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                                  >
                                    Cancel
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmPermanentDeleteId(post.id)}
                                  className="px-2.5 py-1 rounded-md border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 font-semibold"
                                >
                                  Delete Permanently
                                </button>
                              )}
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => handleLifecycleChange(post, 'publish_now')}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-teal-600 text-white font-semibold hover:bg-teal-700"
                              >
                                <Send className="w-3 h-3" />
                                Publish Now
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditorForPost(post)}
                                className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold"
                              >
                                {postStatus === 'scheduled' ? 'Reschedule / Edit' : 'Edit Draft'}
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Author Header — Clickable to Visit Profile + Edit Count + Three-Dot Menu */}
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => onVisitProfile(authorProfile)}
                      className="flex items-center gap-3 min-w-0 text-left group flex-1"
                    >
                      <div className="relative shrink-0">
                        <img
                          src={post.authorAvatar || HERO_ASSET_PATHS.explorerAvatar}
                          alt={post.authorName}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          decoding="async"
                          onError={(e) => {
                            e.currentTarget.onerror = null;
                            e.currentTarget.src = HERO_ASSET_PATHS.explorerAvatar;
                          }}
                          className="w-10 h-10 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                        />
                        {authorPresence.isOnline && (
                          <span
                            title="Active now"
                            className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white dark:border-slate-900"
                          />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate group-hover:underline">
                            {post.authorName}
                          </span>
                          {post.authorVerified && (
                            <ShieldCheck
                              className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0"
                              aria-label="Verified Identity"
                            />
                          )}
                          {post.feelingMood && (
                            <span className="text-xs text-slate-500 dark:text-slate-400">
                              is feeling <strong className="text-slate-700 dark:text-slate-200">{post.feelingMood}</strong>
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                          <span>@{post.authorUsername}</span>
                          {post.profileLabel && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-medium text-teal-700 dark:text-teal-300">
                                {post.profileLabel}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{formatRelativePostTime(post.createdAt, nowMs)}</span>
                          {editCount > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-teal-700 dark:text-teal-300 font-medium tabular-nums">
                                Edited {editCount}×
                              </span>
                            </>
                          )}
                          {authorProfile.lastSeenAt != null && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span
                                className={
                                  authorPresence.isOnline
                                    ? 'text-teal-600 dark:text-teal-400 font-medium'
                                    : ''
                                }
                              >
                                {authorPresence.shortLabel}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>{post.locationName}, {post.country}</span>
                          <span aria-hidden="true">·</span>
                          <span className="capitalize">{post.settlementType}</span>
                          <span aria-hidden="true">·</span>
                          <span>{FEED_CATEGORY_EMOJIS[post.category] || '🌐'} {post.category}</span>
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0 text-xs text-slate-400 relative">
                      {editCount > 0 && (
                        <button
                          type="button"
                          onClick={() => setHistoryModalPost(post)}
                          title="Inspect post edit counter and revision history"
                          className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-teal-600 dark:hover:text-teal-400"
                        >
                          <History className="w-3 h-3" />
                          <span>{editCount} edits</span>
                        </button>
                      )}

                      {post.visibility !== 'public' && (
                        <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 mr-1">
                          {post.visibility === 'private' ? (
                            <Lock className="w-3.5 h-3.5" />
                          ) : (
                            <Users className="w-3.5 h-3.5" />
                          )}
                          <span className="capitalize hidden sm:inline">{post.visibility}</span>
                        </span>
                      )}

                      {!isOwnPost && onFollowToggle && (
                        <button
                          type="button"
                          onClick={() => onFollowToggle(authorProfile)}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
                            isFollowingAuthor
                              ? 'border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                              : 'bg-slate-900 dark:bg-teal-600 text-white hover:opacity-90'
                          }`}
                        >
                          {isFollowingAuthor ? (
                            'Following'
                          ) : (
                            <span className="inline-flex items-center gap-1">
                              <UserPlus className="w-3 h-3" />
                              Follow
                            </span>
                          )}
                        </button>
                      )}

                      {isOwnPost && !post.isOfflineQueued && !post.isDeleted && (
                        <button
                          type="button"
                          onClick={() =>
                            editingPostId === post.id ? setEditingPostId(null) : openEditorForPost(post)
                          }
                          aria-label="Edit post"
                          title="Edit post"
                          className="p-2 rounded-lg text-slate-400 hover:text-teal-600 dark:hover:text-teal-400 transition-colors min-h-[36px] min-w-[36px] flex items-center justify-center"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                      )}

                      {/* Three-Dot Action & Lifecycle Menu */}
                      {!post.isOfflineQueued && (
                        <button
                          type="button"
                          aria-label="More post options"
                          onClick={() =>
                            setOpenMenuPostId((prev) => (prev === post.id ? null : post.id))
                          }
                          className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors min-h-[36px] min-w-[36px] flex items-center justify-center"
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>
                      )}

                      {openMenuPostId === post.id && (
                        <div className="absolute right-0 top-10 z-30 w-64 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl py-1.5 text-xs text-slate-700 dark:text-slate-200">
                          {editCount > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setHistoryModalPost(post);
                                setOpenMenuPostId(null);
                              }}
                              className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between gap-2"
                            >
                              <span className="inline-flex items-center gap-2">
                                <History className="w-3.5 h-3.5 text-teal-600" />
                                View Edit History
                              </span>
                              <span className="font-mono text-[11px] text-slate-400">{editCount}×</span>
                            </button>
                          )}

                          {/* Cloud Bookmark Collection Selector */}
                          <div className="px-3.5 py-2 border-b border-slate-100 dark:border-slate-800 space-y-1.5">
                            <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                              <BookmarkCheck className="w-3.5 h-3.5 text-teal-600" />
                              Save to Cloud Collection
                            </p>
                            <div className="flex flex-wrap gap-1">
                              {BOOKMARK_COLLECTIONS.map((col) => {
                                const active = bookmark?.collectionName === col;
                                return (
                                  <button
                                    key={col}
                                    type="button"
                                    onClick={() => handleCloudBookmark(post, col)}
                                    className={`px-2 py-1 rounded text-[10px] font-semibold border ${
                                      active
                                        ? 'border-teal-600 bg-teal-600 text-white'
                                        : 'border-slate-200 dark:border-slate-700 hover:border-teal-400'
                                    }`}
                                  >
                                    {col}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              handleOfflineToggle(post);
                              setOpenMenuPostId(null);
                            }}
                            className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                          >
                            <Bookmark className="w-3.5 h-3.5 text-teal-600" />
                            <span>{isSavedOffline ? 'Remove from Offline Vault' : 'Save for Offline Reading'}</span>
                          </button>

                          {isOwnPost && (
                            <div className="border-t border-slate-100 dark:border-slate-800 mt-1 pt-1">
                              {!post.isDeleted && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openEditorForPost(post)}
                                    className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                                  >
                                    <Edit3 className="w-3.5 h-3.5 text-teal-600" />
                                    <span>Edit Post ({editCount} edits)</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => handleLifecycleChange(post, 'toggle_pin')}
                                    className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                                  >
                                    {post.isPinned ? (
                                      <PinOff className="w-3.5 h-3.5 text-amber-600" />
                                    ) : (
                                      <Pin className="w-3.5 h-3.5 text-teal-600" />
                                    )}
                                    <span>{post.isPinned ? 'Unpin Post' : 'Pin Post to Profile'}</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => handleLifecycleChange(post, 'toggle_comments')}
                                    className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                                  >
                                    {post.allowComments === false ? (
                                      <MessageSquare className="w-3.5 h-3.5 text-teal-600" />
                                    ) : (
                                      <MessageSquareOff className="w-3.5 h-3.5 text-amber-600" />
                                    )}
                                    <span>
                                      {post.allowComments === false ? 'Turn Replies On' : 'Turn Replies Off'}
                                    </span>
                                  </button>

                                  {postStatus !== 'draft' && (
                                    <button
                                      type="button"
                                      onClick={() => handleLifecycleChange(post, 'move_draft')}
                                      className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                                    >
                                      <FileEdit className="w-3.5 h-3.5 text-amber-600" />
                                      <span>Move to Cloud Drafts</span>
                                    </button>
                                  )}

                                  {postStatus !== 'published' && (
                                    <button
                                      type="button"
                                      onClick={() => handleLifecycleChange(post, 'publish_now')}
                                      className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 text-teal-700 dark:text-teal-300 font-semibold"
                                    >
                                      <Send className="w-3.5 h-3.5" />
                                      <span>Publish Immediately</span>
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    onClick={() => handleLifecycleChange(post, 'soft_delete')}
                                    className="w-full px-3.5 py-2 text-left hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center gap-2 text-rose-600 dark:text-rose-400"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span>Move to Trash</span>
                                  </button>
                                </>
                              )}

                              {confirmPermanentDeleteId === post.id ? (
                                <div className="px-3.5 py-2 flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handlePermanentDeletePost(post)}
                                    className="flex-1 py-1.5 rounded bg-rose-600 text-white text-[11px] font-semibold"
                                  >
                                    Confirm Erase
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmPermanentDeleteId(null)}
                                    className="px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 text-[11px]"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmPermanentDeleteId(post.id)}
                                  className="w-full px-3.5 py-2 text-left hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center gap-2 text-rose-600 dark:text-rose-400 font-semibold"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Delete Permanently</span>
                                </button>
                              )}
                            </div>
                          )}

                          {!isOwnPost && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleHidePost(post.id)}
                                className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 text-slate-600 dark:text-slate-300"
                              >
                                <EyeOff className="w-3.5 h-3.5" />
                                <span>Hide Post from Feed</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  submitReport({
                                    targetType: 'post',
                                    targetId: post.id,
                                    targetLabel: `${post.authorName}: ${post.content.slice(0, 48)}`,
                                    reason: 'Reported from feed',
                                  });
                                  handleHidePost(post.id);
                                }}
                                className="w-full px-3.5 py-2 text-left hover:bg-amber-50 dark:hover:bg-amber-950/30 flex items-center gap-2 text-amber-700 dark:text-amber-300 font-semibold"
                              >
                                <Flag className="w-3.5 h-3.5" />
                                <span>
                                  {hasReported('post', post.id) ? 'Reported' : 'Report & Hide Post'}
                                </span>
                              </button>
                              {onToggleBlockUser && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onToggleBlockUser(authorProfile);
                                    setOpenMenuPostId(null);
                                  }}
                                  className="w-full px-3.5 py-2 text-left hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center gap-2 text-rose-600 dark:text-rose-400 font-semibold"
                                >
                                  <UserX className="w-3.5 h-3.5" />
                                  <span>Block @{post.authorUsername}</span>
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Rich Inline Post Editor OR Story Body */}
                  {editingPostId === post.id ? (
                    <div className="rounded-xl border border-teal-200 dark:border-teal-900 bg-slate-50 dark:bg-slate-950 p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-teal-800 dark:text-teal-200">
                          Editing Post · Next Revision #{editCount + 1}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          Every save increments the public edit counter &amp; audit trail
                        </span>
                      </div>
                      <textarea
                        rows={3}
                        maxLength={VALIDATION_LIMITS.POST_CONTENT_MAX}
                        value={editDraft.content}
                        onChange={(e) => setEditDraft((d) => ({ ...d, content: e.target.value }))}
                        className="w-full resize-none rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                      />
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <select
                          value={editDraft.category}
                          onChange={(e) => setEditDraft((d) => ({ ...d, category: e.target.value }))}
                          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs min-h-[38px]"
                        >
                          {CATEGORIES.map((c) => (
                            <option key={c} value={c}>{c}</option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={editDraft.locationName}
                          onChange={(e) => setEditDraft((d) => ({ ...d, locationName: e.target.value }))}
                          placeholder="Location"
                          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs min-h-[38px]"
                        />
                        <select
                          value={editDraft.visibility}
                          onChange={(e) =>
                            setEditDraft((d) => ({ ...d, visibility: e.target.value as PostVisibility }))
                          }
                          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs min-h-[38px]"
                        >
                          <option value="public">Public</option>
                          <option value="followers">Followers</option>
                          <option value="group">Group</option>
                          <option value="private">Private</option>
                        </select>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <select
                          value={editDraft.feelingMood}
                          onChange={(e) => setEditDraft((d) => ({ ...d, feelingMood: e.target.value }))}
                          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs min-h-[38px]"
                        >
                          <option value="">No Mood</option>
                          {MOOD_OPTIONS.filter(Boolean).map((m) => (
                            <option key={m} value={m}>{m}</option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={editDraft.tagsInput}
                          onChange={(e) => setEditDraft((d) => ({ ...d, tagsInput: e.target.value }))}
                          placeholder="Tags (comma-separated)"
                          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs min-h-[38px]"
                        />
                      </div>

                      {postStatus === 'scheduled' && (
                        <div className="flex flex-wrap items-center gap-2">
                          <Clock className="w-3.5 h-3.5 text-teal-600" />
                          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                            Reschedule:
                          </span>
                          <input
                            type="datetime-local"
                            value={editDraft.scheduleDatetime}
                            min={toDatetimeLocalValue(Date.now() + 60_000)}
                            onChange={(e) =>
                              setEditDraft((d) => ({ ...d, scheduleDatetime: e.target.value }))
                            }
                            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs min-h-[36px]"
                          />
                        </div>
                      )}

                      {!editDraft.mediaUrl && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-medium text-slate-500 mr-1">Card style:</span>
                          {POST_BG_THEMES.map((theme) => (
                            <button
                              key={theme.id}
                              type="button"
                              onClick={() => setEditDraft((d) => ({ ...d, bgTheme: theme.id }))}
                              title={`${theme.label} background`}
                              className={`w-5 h-5 rounded border ${theme.swatchClass} ${
                                editDraft.bgTheme === theme.id ? 'ring-2 ring-teal-500' : 'opacity-80'
                              }`}
                            />
                          ))}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium cursor-pointer">
                            <ImagePlus className="w-3.5 h-3.5 text-teal-600" />
                            <span>{uploadingEditPhoto ? 'Optimizing...' : editDraft.mediaUrl ? 'Replace Photo' : 'Add Photo'}</span>
                            <input type="file" accept="image/*" onChange={handleEditPhotoUpload} className="hidden" />
                          </label>
                          {editDraft.mediaUrl && (
                            <button
                              type="button"
                              onClick={() => setEditDraft((d) => ({ ...d, mediaUrl: '' }))}
                              className="px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-xs text-rose-600 dark:text-rose-400"
                            >
                              Remove Photo
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setEditDraft((d) => ({ ...d, allowComments: !d.allowComments }))}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs"
                          >
                            {editDraft.allowComments ? 'Replies On' : 'Replies Off'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditDraft((d) => ({ ...d, isPinned: !d.isPinned }))}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs"
                          >
                            {editDraft.isPinned ? 'Pinned' : 'Unpinned'}
                          </button>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingPostId(null)}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={savingEdit || !editDraft.content.trim()}
                            onClick={() => handleSaveEdit(post)}
                            className="px-3.5 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-50"
                          >
                            {savingEdit ? 'Saving...' : 'Save Revision'}
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {showColoredCard ? (
                        <div
                          className={`rounded-xl min-h-[190px] px-6 py-8 flex items-center justify-center text-center shadow-inner ${activeBgMeta?.cardClass}`}
                        >
                          <p className="text-lg sm:text-xl font-bold leading-snug whitespace-pre-wrap [text-wrap:balance]">
                            {displayBody}
                          </p>
                        </div>
                      ) : (
                        <p
                          className={`text-slate-800 dark:text-slate-200 whitespace-pre-wrap ${
                            comfortPrefs.textSize === 'relaxed'
                              ? 'text-base leading-loose'
                              : 'text-[15px] leading-relaxed'
                          }`}
                        >
                          {renderedBody}
                        </p>
                      )}
                      {isLongStory && !showColoredCard && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedStoryIds((prev) => ({ ...prev, [post.id]: !isStoryExpanded }))
                          }
                          className="text-xs font-semibold text-teal-600 dark:text-teal-400 hover:underline"
                        >
                          {isStoryExpanded ? 'Show less' : 'See more'}
                        </button>
                      )}
                      {visibleTags.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2 text-xs text-teal-700 dark:text-teal-300 font-medium">
                          {visibleTags.map((tg) => (
                            <button
                              key={tg}
                              type="button"
                              onClick={() => setSearchQuery(tg)}
                              className="hover:underline"
                            >
                              #{tg}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {post.mediaUrl && editingPostId !== post.id && (
                    <button
                      type="button"
                      onClick={() => setLightboxImageUrl(post.mediaUrl!)}
                      className="block w-full overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800 cursor-zoom-in"
                    >
                      <img
                        src={post.mediaUrl}
                        alt={`Shared media from ${post.locationName}`}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        decoding="async"
                        onError={(e) => {
                          e.currentTarget.onerror = null;
                          e.currentTarget.src = HERO_ASSET_PATHS.heroBanner;
                        }}
                        className="w-full max-h-96 object-cover hover:scale-[1.01] transition-transform"
                      />
                    </button>
                  )}

                  {typeof post.lat === 'number' && typeof post.lng === 'number' && (
                    <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      📍 GPS {post.lat.toFixed(4)}, {post.lng.toFixed(4)}
                    </p>
                  )}

                  {/* Facebook-Style Reaction & Comment Count Summary Strip */}
                  {!comfortPrefs.calmMode && (post.likesCount > 0 || post.commentsCount > 0 || post.sharesCount > 0) && (
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 pt-1">
                      <span className="inline-flex items-center gap-1.5 tabular-nums">
                        {post.likesCount > 0 && (
                          <>
                            <span>{myReactionMeta ? myReactionMeta.emoji : '👍'}</span>
                            <span>{post.likesCount}</span>
                          </>
                        )}
                      </span>
                      <div className="flex items-center gap-3 tabular-nums">
                        {post.commentsCount > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedCommentsPostId(isCommentsOpen ? null : post.id)
                            }
                            className="hover:underline"
                          >
                            {post.commentsCount} {post.commentsCount === 1 ? 'comment' : 'comments'}
                          </button>
                        )}
                        {post.sharesCount > 0 && (
                          <span>
                            {post.sharesCount} {post.sharesCount === 1 ? 'share' : 'shares'}
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Facebook-Style Action Bar with Floating Reaction Picker */}
                  <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-1 relative">
                    {/* Floating 6-Emoji Facebook Reaction Tray */}
                    {reactionTrayPostId === post.id && (
                      <div
                        onMouseEnter={() => setReactionTrayPostId(post.id)}
                        onMouseLeave={() => setReactionTrayPostId(null)}
                        className="absolute left-0 -top-12 z-30 inline-flex items-center gap-1 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 shadow-xl"
                      >
                        {POST_REACTIONS.map((rx) => (
                          <button
                            key={rx.id}
                            type="button"
                            onClick={() => handleLikeToggle(post, rx.id)}
                            title={rx.label}
                            className={`w-8 h-8 rounded-full flex items-center justify-center text-lg hover:scale-125 transition-transform ${
                              myReactionId === rx.id ? 'bg-teal-50 dark:bg-teal-950/60 scale-110' : ''
                            }`}
                          >
                            {rx.emoji}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-1 flex-1">
                      <div
                        className="inline-flex items-center rounded-lg overflow-hidden"
                        onMouseEnter={() => {
                          if (profile && isOnline && !post.isOfflineQueued) {
                            setReactionTrayPostId(post.id);
                          }
                        }}
                        onMouseLeave={() => {
                          setReactionTrayPostId((prev) => (prev === post.id ? null : prev));
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => handleLikeToggle(post)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-l-lg text-xs font-semibold transition-colors min-h-[40px] ${
                            myReactionMeta
                              ? `${myReactionMeta.textClass} ${myReactionMeta.bgClass}`
                              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {myReactionMeta ? (
                            <span className="text-sm leading-none">{myReactionMeta.emoji}</span>
                          ) : (
                            <ThumbsUp className="w-4 h-4" />
                          )}
                          <span>{myReactionMeta ? myReactionMeta.label : 'Like'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setReactionTrayPostId((prev) => (prev === post.id ? null : post.id))
                          }
                          aria-label="Choose reaction"
                          title="Choose reaction (Love, Haha, Wow, Sad, Care)"
                          className={`px-1.5 py-1.5 rounded-r-lg text-[10px] min-h-[40px] flex items-center justify-center transition-colors ${
                            myReactionMeta
                              ? `${myReactionMeta.textClass} ${myReactionMeta.bgClass} hover:opacity-80`
                              : 'text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700'
                          }`}
                        >
                          ▾
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          const opening = !isCommentsOpen;
                          setExpandedCommentsPostId(opening ? post.id : null);
                          if (opening) {
                            window.setTimeout(() => commentInputRefs.current[post.id]?.focus(), 80);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors min-h-[40px]"
                      >
                        {post.allowComments === false ? (
                          <MessageSquareOff className="w-4 h-4 text-slate-400" />
                        ) : (
                          <MessageSquare className="w-4 h-4" />
                        )}
                        <span>Comment</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSharePost(post)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors min-h-[40px]"
                      >
                        <Share2 className="w-4 h-4" />
                        <span>{copiedPostId === post.id ? 'Copied!' : 'Share'}</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleTranslate(post)}
                        disabled={translatingId === post.id || !isOnline}
                        title={translated ? 'Show original language' : 'Translate post'}
                        className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors min-h-[40px]"
                      >
                        <Languages className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">
                          {translatingId === post.id ? '...' : translated ? 'Orig' : 'Translate'}
                        </span>
                      </button>

                      {!isOwnPost && onOpenSendGift && (
                        <button
                          type="button"
                          onClick={() => onOpenSendGift(authorProfile)}
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 transition-colors min-h-[40px]"
                        >
                          <Gift className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Gift</span>
                        </button>
                      )}

                      {!post.isOfflineQueued && (
                        <button
                          type="button"
                          onClick={() => handleCloudBookmark(post, bookmark?.collectionName || 'Saved')}
                          className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium transition-colors min-h-[40px] ${
                            bookmark
                              ? 'text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50'
                              : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {bookmark ? (
                            <BookmarkCheck className="w-3.5 h-3.5" />
                          ) : (
                            <Bookmark className="w-3.5 h-3.5" />
                          )}
                          <span className="hidden sm:inline">{bookmark ? bookmark.collectionName : 'Save'}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          if (navigator.clipboard) {
                            navigator.clipboard.writeText(post.content).catch(() => {});
                            setCopiedPostId(post.id);
                            window.setTimeout(
                              () => setCopiedPostId((prev) => (prev === post.id ? null : prev)),
                              2000
                            );
                          }
                        }}
                        aria-label="Copy story text"
                        className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[40px] min-w-[40px] hidden sm:flex items-center justify-center"
                      >
                        {copiedPostId === post.id ? (
                          <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Facebook-Style Inline Comments Thread & Quick Comment Composer */}
                  {isCommentsOpen && (
                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
                      {postComments.length === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {post.allowComments === false
                            ? 'Comments are currently turned off for this post.'
                            : 'No comments yet. Be the first to comment!'}
                        </p>
                      ) : (
                        <div className="space-y-2.5">
                          {postComments.map((c) => {
                            const canDeleteComment =
                              profile && (profile.uid === c.authorId || profile.uid === post.authorId);
                            const commenterProfile = directoryProfiles.find((u) => u.uid === c.authorId);
                            return (
                              <div key={c.id} className="flex items-start gap-2">
                                <img
                                  src={commenterProfile?.avatarUrl || HERO_ASSET_PATHS.explorerAvatar}
                                  alt={c.authorName}
                                  referrerPolicy="no-referrer"
                                  onError={(e) => {
                                    e.currentTarget.onerror = null;
                                    e.currentTarget.src = HERO_ASSET_PATHS.explorerAvatar;
                                  }}
                                  className="w-7 h-7 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0 mt-0.5"
                                />
                                <div className="min-w-0 flex-1 space-y-1">
                                  <div className="inline-block max-w-full rounded-2xl bg-slate-100 dark:bg-slate-800/80 px-3.5 py-2 text-xs">
                                    <span className="font-bold text-slate-900 dark:text-slate-100 mr-1.5">
                                      {c.authorName}
                                    </span>
                                    <span className="text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                                      {c.content}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-3 px-2 text-[11px] text-slate-500 dark:text-slate-400">
                                    <span className="tabular-nums">{formatRelativePostTime(c.createdAt, nowMs)}</span>
                                    {(post.allowComments !== false || isOwnPost) && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setCommentInputs((prev) => ({
                                            ...prev,
                                            [post.id]: `@${c.authorUsername} `,
                                          }));
                                          commentInputRefs.current[post.id]?.focus();
                                        }}
                                        className="font-semibold hover:underline text-slate-600 dark:text-slate-300"
                                      >
                                        Reply
                                      </button>
                                    )}
                                    {canDeleteComment && (
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteComment(post, c)}
                                        className="font-semibold hover:underline text-rose-600 dark:text-rose-400"
                                      >
                                        Delete
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {(post.allowComments !== false || isOwnPost) ? (
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-2">
                            <img
                              src={profile?.avatarUrl || HERO_ASSET_PATHS.explorerAvatar}
                              alt={profile?.displayName || 'You'}
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                e.currentTarget.onerror = null;
                                e.currentTarget.src = HERO_ASSET_PATHS.explorerAvatar;
                              }}
                              className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                            />
                            <div className="flex-1 flex items-center gap-1 rounded-full border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 pl-3.5 pr-1.5 py-1 min-h-[40px]">
                              <input
                                ref={(el) => {
                                  commentInputRefs.current[post.id] = el;
                                }}
                                type="text"
                                value={commentInputs[post.id] || ''}
                                onChange={(e) =>
                                  setCommentInputs((prev) => ({ ...prev, [post.id]: e.target.value }))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleAddComment(post);
                                  }
                                }}
                                maxLength={VALIDATION_LIMITS.COMMENT_MAX}
                                placeholder={
                                  post.allowComments === false
                                    ? 'Author note (public comments off)...'
                                    : 'Write a comment...'
                                }
                                className="flex-1 bg-transparent text-xs text-slate-900 dark:text-slate-100 focus:outline-none min-w-0"
                              />
                              <div className="hidden sm:flex items-center gap-0.5 shrink-0">
                                {COMMENT_QUICK_EMOJIS.map((em) => (
                                  <button
                                    key={em}
                                    type="button"
                                    onClick={() =>
                                      setCommentInputs((prev) => ({
                                        ...prev,
                                        [post.id]: `${prev[post.id] || ''}${em}`,
                                      }))
                                    }
                                    className="p-1 rounded-full hover:bg-slate-200 dark:hover:bg-slate-800 text-xs"
                                  >
                                    {em}
                                  </button>
                                ))}
                              </div>
                              <button
                                type="button"
                                onClick={() => handleAddComment(post)}
                                disabled={!(commentInputs[post.id] || '').trim() || !isOnline}
                                aria-label="Send comment"
                                className="p-2 rounded-full bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-40 transition-opacity shrink-0"
                              >
                                <Send className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                          Comments turned off by the author.
                        </p>
                      )}
                    </div>
                  )}
                </motion.article>

                {(() => {
                  if (feedTab === 'drafts' || feedTab === 'scheduled' || feedTab === 'trash') return null;
                  if (!adSettings.enabledPlacements.feed || feedAds.length === 0) return null;
                  const interval = Math.max(2, adSettings.feedInsertInterval || 3);
                  const maxAds = Math.max(0, adSettings.maxAdsPerFeedPage ?? 4);
                  if (maxAds === 0) return null;
                  const isIntervalSlot = (idx + 1) % interval === 0;
                  const isFallbackTailSlot =
                    rankedPosts.length < interval && idx === rankedPosts.length - 1;
                  if (!isIntervalSlot && !isFallbackTailSlot) return null;
                  const adSlotIndex = isIntervalSlot ? Math.floor((idx + 1) / interval) - 1 : 0;
                  if (adSlotIndex < 0 || adSlotIndex >= maxAds) return null;
                  const ad = feedAds[adSlotIndex % feedAds.length];
                  if (!ad) return null;
                  return (
                    <SponsoredAdCard
                      key={`feed-ad-${ad.id}-${idx}`}
                      ad={ad}
                      variant="feed"
                      onImpression={onAdImpression}
                      onCtaClick={(clickedAd) => onAdCtaClick?.(clickedAd)}
                      onVisitAdvertiser={onVisitProfile}
                      onOpenAdsStudio={onOpenAdsStudio}
                    />
                  );
                })()}
              </React.Fragment>
            );
          })}
        </div>
      )}
    </div>
  );
};
