import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  Building2,
  CalendarClock,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Crown,
  Edit3,
  ExternalLink,
  Flag,
  Globe,
  Hash,
  Heart,
  ImagePlus,
  Lock,
  Megaphone,
  MessageSquare,
  MoreVertical,
  Pin,
  PinOff,
  Plus,
  Search,
  Send,
  Settings2,
  Share2,
  Shield,
  ShieldCheck,
  Store,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  increment,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  AdvertisementItem,
  CommunityGroup,
  GroupMemberItem,
  PostItem,
  PublicProfile,
  ShopStore,
  SocialPage,
  VALIDATION_LIMITS,
} from '../types/sharekaroo';
import { GLOBAL_COUNTRIES, HERO_ASSET_PATHS, SHOP_BANNER_PRESETS } from '../data/globalLocations';
import { compressImageToDataUrl } from '../lib/imageUtils';
import { getTimestampMillis } from '../lib/presence';
import { sanitizeExternalUrl, useSafetyReports } from '../lib/safety';
import { SponsoredAdCard } from './SponsoredAdCard';

interface CommunitiesViewProps {
  profile: PublicProfile | null;
  groups: CommunityGroup[];
  pages: SocialPage[];
  posts?: PostItem[];
  shops?: ShopStore[];
  directoryProfiles?: PublicProfile[];
  joinedGroupIds: string[];
  followedPageIds: string[];
  isOnline: boolean;
  nowMs?: number;
  communityAds?: AdvertisementItem[];
  allowCommunityAds?: boolean;
  onAdImpression?: (ad: AdvertisementItem) => void;
  onAdCtaClick?: (ad: AdvertisementItem) => void;
  onVisitAdvertiser?: (advertiser: PublicProfile) => void;
  onVisitProfile?: (target: PublicProfile) => void;
  onOpenShop?: (shopId: string) => void;
  onOpenAdsStudio?: () => void;
  onRequireAuth: () => void;
  onGroupMembershipChange: (groupId: string, joined: boolean) => void;
  onPageFollowChange: (pageId: string, followed: boolean) => void;
  initialHub?: PinnedHubRef | null;
  onClearInitialHub?: () => void;
  initialOpenCreate?: 'groups' | 'pages' | null;
  onClearInitialCreate?: () => void;
}

interface PinnedHubRef {
  kind: 'group' | 'page';
  id: string;
}

const HUB_CATEGORIES = [
  'All',
  'Travel & Culture',
  'Local News & Civic',
  'Creators & Arts',
  'Business & Commerce',
  'Technology & Builders',
  'Food & Culinary',
  'Climate & Islands',
  'Community Support',
];

const POST_CATEGORIES = ['Community', 'Travel', 'Culture', 'Climate', 'Technology', 'Food', 'Local News'];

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

function formatSlowMode(seconds: number): string {
  if (!seconds || seconds <= 0) return 'Off';
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m`;
  return '1h';
}

export const CommunitiesView: React.FC<CommunitiesViewProps> = ({
  profile,
  groups,
  pages,
  posts = [],
  shops = [],
  directoryProfiles = [],
  joinedGroupIds,
  followedPageIds,
  isOnline,
  nowMs = Date.now(),
  communityAds = [],
  allowCommunityAds = true,
  onAdImpression,
  onAdCtaClick,
  onVisitAdvertiser,
  onVisitProfile,
  onOpenShop,
  onOpenAdsStudio,
  onRequireAuth,
  onGroupMembershipChange,
  onPageFollowChange,
  initialHub = null,
  onClearInitialHub,
  initialOpenCreate = null,
  onClearInitialCreate,
}) => {
  const [activeTab, setActiveTab] = useState<'groups' | 'pages' | 'my_hubs'>('groups');
  const [showCreate, setShowCreate] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [countryFilter, setCountryFilter] = useState('All');
  const [sortBy, setSortBy] = useState<'popular' | 'most_posts' | 'newest'>('popular');

  // Selected Hub Detail Workspace
  const [selectedHub, setSelectedHub] = useState<PinnedHubRef | null>(null);
  const [hubSubTab, setHubSubTab] = useState<'feed' | 'about' | 'members' | 'settings'>('feed');
  const [detailMenuOpen, setDetailMenuOpen] = useState(false);
  const [copiedHubId, setCopiedHubId] = useState<string | null>(null);
  const { submitReport, hasReported } = useSafetyReports(profile?.uid);

  // Pinned Hubs Slidebar Persistence
  const pinStorageKey = `sharekaroo_pinned_hubs_${profile?.uid || 'guest'}`;
  const [pinnedHubs, setPinnedHubs] = useState<PinnedHubRef[]>(() => {
    try {
      const raw = localStorage.getItem(pinStorageKey);
      return raw ? (JSON.parse(raw) as PinnedHubRef[]) : [];
    } catch {
      return [];
    }
  });
  const pinnedRailRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(pinStorageKey);
      setPinnedHubs(raw ? (JSON.parse(raw) as PinnedHubRef[]) : []);
    } catch {
      setPinnedHubs([]);
    }
  }, [pinStorageKey]);

  useEffect(() => {
    try {
      localStorage.setItem(pinStorageKey, JSON.stringify(pinnedHubs));
    } catch {
      // ignore storage quota
    }
  }, [pinStorageKey, pinnedHubs]);

  const isHubPinned = (kind: 'group' | 'page', id: string) =>
    pinnedHubs.some((p) => p.kind === kind && p.id === id);

  const togglePinHub = (kind: 'group' | 'page', id: string) => {
    setPinnedHubs((prev) => {
      const exists = prev.some((p) => p.kind === kind && p.id === id);
      if (exists) return prev.filter((p) => !(p.kind === kind && p.id === id));
      return [{ kind, id }, ...prev].slice(0, 12);
    });
  };

  // Create Group / Page Form State
  const [createKind, setCreateKind] = useState<'groups' | 'pages'>('groups');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [regionOrLocation, setRegionOrLocation] = useState(profile?.cityOrVillage || 'Global');
  const [country, setCountry] = useState(profile?.country || 'Global');
  const [category, setCategory] = useState('Travel & Culture');
  const [coverUrl, setCoverUrl] = useState<string>(HERO_ASSET_PATHS.islandGroup);
  const [tagsInput, setTagsInput] = useState('');
  const [groupVisibility, setGroupVisibility] = useState<'public' | 'private'>('public');
  const [pageHandle, setPageHandle] = useState('');
  const [pageTagline, setPageTagline] = useState('');
  const [uploadingCreateCover, setUploadingCreateCover] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [showCreateAdvanced, setShowCreateAdvanced] = useState(false);

  // Members / Followers inside Selected Hub
  const [groupMembers, setGroupMembers] = useState<GroupMemberItem[]>([]);
  const [pageFollowers, setPageFollowers] = useState<{ uid: string; createdAt?: unknown }[]>([]);

  // In-Hub Post Composer & Edit State
  const [hubPostText, setHubPostText] = useState('');
  const [hubPostCategory, setHubPostCategory] = useState('Community');
  const [hubPostMedia, setHubPostMedia] = useState('');
  const [hubPostSchedule, setHubPostSchedule] = useState(false);
  const [hubPostScheduleDt, setHubPostScheduleDt] = useState('');
  const [uploadingHubPostMedia, setUploadingHubPostMedia] = useState(false);
  const [publishingHubPost, setPublishingHubPost] = useState(false);
  const [hubPostFeedback, setHubPostFeedback] = useState<string | null>(null);
  const [lastPostedAtMap, setLastPostedAtMap] = useState<Record<string, number>>({});
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [editPostText, setEditPostText] = useState('');
  const [savingPostEdit, setSavingPostEdit] = useState(false);

  // Owner Settings Form State for Selected Hub
  const [settingsForm, setSettingsForm] = useState<{
    name: string;
    description: string;
    category: string;
    regionOrLocation: string;
    country: string;
    coverUrl: string;
    tagsInput: string;
    visibility: 'public' | 'private';
    rulesText: string;
    pinnedAnnouncement: string;
    welcomeMessage: string;
    allowMemberPosts: boolean;
    requirePostApproval: boolean;
    allowEvents: boolean;
    allowMarketPosts: boolean;
    slowModeSeconds: number;
    handle: string;
    tagline: string;
    websiteUrl: string;
    ctaLabel: string;
    ctaUrl: string;
    operatingHours: string;
    pinnedNotice: string;
    allowVisitorMessages: boolean;
    allowCommunityReplies: boolean;
    linkedShopId: string;
    pageStatus: 'active' | 'paused';
  } | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsFeedback, setSettingsFeedback] = useState<string | null>(null);
  const [confirmDeleteHub, setConfirmDeleteHub] = useState(false);

  const selectedGroup = useMemo(
    () => (selectedHub?.kind === 'group' ? groups.find((g) => g.id === selectedHub.id) || null : null),
    [selectedHub, groups]
  );
  const selectedPage = useMemo(
    () => (selectedHub?.kind === 'page' ? pages.find((p) => p.id === selectedHub.id) || null : null),
    [selectedHub, pages]
  );

  useEffect(() => {
    if (initialHub) {
      setSelectedHub(initialHub);
      setHubSubTab('feed');
      onClearInitialHub?.();
    }
  }, [initialHub, onClearInitialHub]);

  useEffect(() => {
    if (initialOpenCreate) {
      setSelectedHub(null);
      setActiveTab(initialOpenCreate);
      setCreateKind(initialOpenCreate);
      setShowCreate(true);
      onClearInitialCreate?.();
    }
  }, [initialOpenCreate, onClearInitialCreate]);

  // Hydrate Owner Settings Form when opening a hub
  useEffect(() => {
    setConfirmDeleteHub(false);
    setSettingsFeedback(null);
    setHubPostFeedback(null);
    setDetailMenuOpen(false);
    if (selectedGroup) {
      setSettingsForm({
        name: selectedGroup.name,
        description: selectedGroup.description,
        category: selectedGroup.category || 'Travel & Culture',
        regionOrLocation: selectedGroup.region,
        country: 'Global',
        coverUrl: selectedGroup.coverUrl || HERO_ASSET_PATHS.islandGroup,
        tagsInput: (selectedGroup.tags || []).join(', '),
        visibility: selectedGroup.visibility,
        rulesText: selectedGroup.rulesText || '',
        pinnedAnnouncement: selectedGroup.pinnedAnnouncement || '',
        welcomeMessage: selectedGroup.welcomeMessage || '',
        allowMemberPosts: selectedGroup.allowMemberPosts !== false,
        requirePostApproval: Boolean(selectedGroup.requirePostApproval),
        allowEvents: selectedGroup.allowEvents !== false,
        allowMarketPosts: selectedGroup.allowMarketPosts !== false,
        slowModeSeconds: selectedGroup.slowModeSeconds || 0,
        handle: '',
        tagline: '',
        websiteUrl: '',
        ctaLabel: '',
        ctaUrl: '',
        operatingHours: '',
        pinnedNotice: '',
        allowVisitorMessages: true,
        allowCommunityReplies: true,
        linkedShopId: '',
        pageStatus: 'active',
      });
    } else if (selectedPage) {
      setSettingsForm({
        name: selectedPage.name,
        description: selectedPage.description,
        category: selectedPage.category,
        regionOrLocation: selectedPage.locationName,
        country: selectedPage.country,
        coverUrl: selectedPage.coverUrl || HERO_ASSET_PATHS.urbanCreators,
        tagsInput: (selectedPage.tags || []).join(', '),
        visibility: 'public',
        rulesText: '',
        pinnedAnnouncement: '',
        welcomeMessage: '',
        allowMemberPosts: false,
        requirePostApproval: false,
        allowEvents: true,
        allowMarketPosts: true,
        slowModeSeconds: 0,
        handle: selectedPage.handle || '',
        tagline: selectedPage.tagline || '',
        websiteUrl: selectedPage.websiteUrl || '',
        ctaLabel: selectedPage.ctaLabel || '',
        ctaUrl: selectedPage.ctaUrl || '',
        operatingHours: selectedPage.operatingHours || '',
        pinnedNotice: selectedPage.pinnedNotice || '',
        allowVisitorMessages: selectedPage.allowVisitorMessages !== false,
        allowCommunityReplies: selectedPage.allowCommunityReplies !== false,
        linkedShopId: selectedPage.linkedShopId || '',
        pageStatus: selectedPage.status || 'active',
      });
    } else {
      setSettingsForm(null);
    }
  }, [selectedGroup, selectedPage]);

  // Listen to Group Members / Page Followers when viewing a Hub Detail
  useEffect(() => {
    if (!profile || !isOnline || !selectedHub) {
      setGroupMembers([]);
      setPageFollowers([]);
      return;
    }
    if (selectedHub.kind === 'group') {
      const unsub = onSnapshot(
        query(collection(db, `groups/${selectedHub.id}/members`), limit(80)),
        (snap) => {
          setGroupMembers(
            snap.docs.map((d) => ({
              ...(d.data() as Omit<GroupMemberItem, 'uid'>),
              uid: d.data().uid || d.id,
            }))
          );
        },
        () => {
          setGroupMembers([]);
        }
      );
      return () => unsub();
    }
    if (selectedHub.kind === 'page' && selectedPage?.ownerId === profile.uid) {
      const unsub = onSnapshot(
        query(collection(db, `pages/${selectedHub.id}/followers`), limit(80)),
        (snap) => {
          setPageFollowers(
            snap.docs.map((d) => ({
              uid: d.data().uid || d.id,
              createdAt: d.data().createdAt,
            }))
          );
        },
        () => {
          setPageFollowers([]);
        }
      );
      return () => unsub();
    }
    setPageFollowers([]);
    return undefined;
  }, [profile, isOnline, selectedHub, selectedPage?.ownerId]);

  const handleCoverUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'create' | 'settings'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (target === 'create') setUploadingCreateCover(true);
    try {
      const compressed = await compressImageToDataUrl(file, 720, 0.72);
      if (compressed.length <= 65536) {
        if (target === 'create') setCoverUrl(compressed);
        else setSettingsForm((prev) => (prev ? { ...prev, coverUrl: compressed } : prev));
      } else {
        setCreateError('Image too large after compression. Try a smaller photo.');
      }
    } catch {
      setCreateError('Unable to process that cover image.');
    } finally {
      if (target === 'create') setUploadingCreateCover(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) {
      onRequireAuth();
      return;
    }
    if (!isOnline) {
      setCreateError('Internet connection required to create a community hub.');
      return;
    }
    const cleanName = name.trim();
    const cleanRegion = regionOrLocation.trim() || profile.cityOrVillage || 'Global';
    const cleanDesc =
      description.trim() ||
      `${cleanName} ${createKind === 'groups' ? 'community group' : 'official page'} for ${cleanRegion} members.`;
    const cleanCat = category.trim() || 'Community';
    const parsedTags = parseTagsInput(tagsInput);

    if (cleanName.length < 2) {
      setCreateError('Name must be at least 2 characters.');
      return;
    }

    setSubmitting(true);
    setCreateError(null);

    try {
      if (createKind === 'groups') {
        const groupRef = doc(collection(db, 'groups'));
        await setDoc(groupRef, {
          ownerId: profile.uid,
          name: cleanName.slice(0, VALIDATION_LIMITS.GROUP_NAME_MAX),
          description: cleanDesc.slice(0, VALIDATION_LIMITS.DESCRIPTION_MAX),
          coverUrl: (coverUrl || HERO_ASSET_PATHS.islandGroup).slice(0, 65536),
          region: (regionOrLocation.trim() || 'Global').slice(0, 80),
          category: cleanCat.slice(0, 40),
          tags: parsedTags,
          allowMemberPosts: true,
          requirePostApproval: false,
          allowEvents: true,
          allowMarketPosts: true,
          slowModeSeconds: 0,
          visibility: groupVisibility,
          membersCount: 1,
          postsCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(db, `groups/${groupRef.id}/members`, profile.uid), {
          uid: profile.uid,
          username: profile.username,
          displayName: profile.displayName.slice(0, 64),
          role: 'owner',
          joinedAt: serverTimestamp(),
        });
        onGroupMembershipChange(groupRef.id, true);
        setSelectedHub({ kind: 'group', id: groupRef.id });
      } else {
        const pageRef = doc(collection(db, 'pages'));
        const cleanHandle = pageHandle
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_.-]/g, '')
          .slice(0, 36);
        await setDoc(pageRef, {
          ownerId: profile.uid,
          name: cleanName.slice(0, VALIDATION_LIMITS.PAGE_NAME_MAX),
          ...(cleanHandle ? { handle: cleanHandle } : {}),
          ...(pageTagline.trim() ? { tagline: pageTagline.trim().slice(0, 140) } : {}),
          category: cleanCat.slice(0, 40),
          description: cleanDesc.slice(0, VALIDATION_LIMITS.DESCRIPTION_MAX),
          coverUrl: (coverUrl || HERO_ASSET_PATHS.urbanCreators).slice(0, 65536),
          country: (country.trim() || 'Global').slice(0, 64),
          locationName: (regionOrLocation.trim() || 'Global').slice(0, 80),
          tags: parsedTags,
          allowVisitorMessages: true,
          allowCommunityReplies: true,
          status: 'active',
          followersCount: 0,
          postsCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setSelectedHub({ kind: 'page', id: pageRef.id });
      }
      setName('');
      setDescription('');
      setTagsInput('');
      setPageHandle('');
      setPageTagline('');
      setCreateError(null);
      setShowCreate(false);
    } catch (error) {
      setCreateError('Could not create community hub right now. Please try again.');
      handleFirestoreError(error, OperationType.CREATE, createKind);
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleJoinGroup = async (group: CommunityGroup) => {
    if (!profile) {
      onRequireAuth();
      return;
    }
    if (!isOnline) return;
    if (group.ownerId === profile.uid) {
      setSelectedHub({ kind: 'group', id: group.id });
      return;
    }
    const isMember = joinedGroupIds.includes(group.id);
    const memberRef = doc(db, `groups/${group.id}/members`, profile.uid);
    const groupRef = doc(db, 'groups', group.id);
    try {
      if (isMember) {
        onGroupMembershipChange(group.id, false);
        await deleteDoc(memberRef);
        const fresh = await getDoc(groupRef).catch(() => null);
        const currentMembers = Number(fresh?.data()?.membersCount ?? group.membersCount ?? 0);
        if (currentMembers > 0) {
          await updateDoc(groupRef, {
            membersCount: Math.max(0, currentMembers - 1),
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        onGroupMembershipChange(group.id, true);
        await setDoc(memberRef, {
          uid: profile.uid,
          username: profile.username,
          displayName: profile.displayName.slice(0, 64),
          role: 'member',
          joinedAt: serverTimestamp(),
        });
        await updateDoc(groupRef, {
          membersCount: increment(1),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      onGroupMembershipChange(group.id, isMember);
      handleFirestoreError(error, OperationType.WRITE, `groups/${group.id}/members`);
    }
  };

  const handleToggleFollowPage = async (page: SocialPage) => {
    if (!profile) {
      onRequireAuth();
      return;
    }
    if (!isOnline) return;
    const isFollowing = followedPageIds.includes(page.id);
    const followerRef = doc(db, `pages/${page.id}/followers`, profile.uid);
    const pageRef = doc(db, 'pages', page.id);
    try {
      if (isFollowing) {
        onPageFollowChange(page.id, false);
        await deleteDoc(followerRef);
        const fresh = await getDoc(pageRef).catch(() => null);
        const currentFollowers = Number(fresh?.data()?.followersCount ?? page.followersCount ?? 0);
        if (currentFollowers > 0) {
          await updateDoc(pageRef, {
            followersCount: Math.max(0, currentFollowers - 1),
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        onPageFollowChange(page.id, true);
        await setDoc(followerRef, {
          uid: profile.uid,
          createdAt: serverTimestamp(),
        });
        await updateDoc(pageRef, {
          followersCount: increment(1),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      onPageFollowChange(page.id, isFollowing);
      handleFirestoreError(error, OperationType.WRITE, `pages/${page.id}/followers`);
    }
  };

  const handleHubPublishPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) {
      onRequireAuth();
      return;
    }
    if (!isOnline || !selectedHub) return;
    const text = hubPostText.trim();
    if (!text) return;

    if (selectedGroup) {
      const isOwnerOrMod =
        selectedGroup.ownerId === profile.uid ||
        groupMembers.some((m) => m.uid === profile.uid && m.role === 'moderator');
      if (selectedGroup.allowMemberPosts === false && !isOwnerOrMod) {
        setHubPostFeedback('Only group admins & moderators can post announcements here.');
        return;
      }
      const slowSec = selectedGroup.slowModeSeconds || 0;
      const lastMs = lastPostedAtMap[selectedGroup.id] || 0;
      if (slowSec > 0 && !isOwnerOrMod && Date.now() - lastMs < slowSec * 1000) {
        const waitSec = Math.ceil((slowSec * 1000 - (Date.now() - lastMs)) / 1000);
        setHubPostFeedback(`Slow mode is active: please wait ${waitSec}s before posting again.`);
        return;
      }
    }

    let scheduledMs: number | undefined;
    if (hubPostSchedule) {
      const parsed = new Date(hubPostScheduleDt).getTime();
      if (!Number.isFinite(parsed) || parsed <= Date.now() + 30_000) {
        setHubPostFeedback('Pick a future date & time at least 1 minute ahead.');
        return;
      }
      scheduledMs = parsed;
    }

    setPublishingHubPost(true);
    setHubPostFeedback(null);

    try {
      const postRef = doc(collection(db, 'posts'));
      const isScheduled = Boolean(scheduledMs);
      const targetVis = selectedGroup
        ? selectedGroup.visibility === 'private'
          ? 'private'
          : 'public'
        : 'public';

      await setDoc(postRef, {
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
        content: text.slice(0, VALIDATION_LIMITS.POST_CONTENT_MAX),
        ...(hubPostMedia ? { mediaUrl: hubPostMedia } : {}),
        category: hubPostCategory,
        locationName: (
          selectedGroup?.region ||
          selectedPage?.locationName ||
          profile.cityOrVillage
        ).slice(0, 120),
        country: (selectedPage?.country || profile.country || 'Global').slice(0, 64),
        settlementType: profile.settlementType || 'city',
        visibility: isScheduled ? 'private' : targetVis,
        intendedVisibility: targetVis,
        postStatus: isScheduled ? 'scheduled' : 'published',
        ...(scheduledMs ? { scheduledForMs: scheduledMs } : {}),
        editCount: 0,
        editHistory: [],
        allowComments: selectedPage ? selectedPage.allowCommunityReplies !== false : true,
        isDeleted: false,
        ...(selectedGroup
          ? { groupId: selectedGroup.id, groupName: selectedGroup.name.slice(0, 80) }
          : {}),
        ...(selectedPage
          ? { pageId: selectedPage.id, pageName: selectedPage.name.slice(0, 80) }
          : {}),
        language: profile.language || 'en',
        likesCount: 0,
        commentsCount: 0,
        sharesCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (!isScheduled) {
        await updateDoc(doc(db, 'publicProfiles', profile.uid), {
          postsCount: increment(1),
          updatedAt: serverTimestamp(),
        }).catch(() => {});

        if (selectedGroup) {
          setLastPostedAtMap((prev) => ({ ...prev, [selectedGroup.id]: Date.now() }));
          updateDoc(doc(db, 'groups', selectedGroup.id), {
            postsCount: increment(1),
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
        if (selectedPage && selectedPage.ownerId === profile.uid) {
          updateDoc(doc(db, 'pages', selectedPage.id), {
            postsCount: increment(1),
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
      }

      setHubPostText('');
      setHubPostMedia('');
      setHubPostSchedule(false);
      setHubPostFeedback(
        isScheduled
          ? 'Scheduled for automatic publishing inside this hub.'
          : 'Posted live to the hub feed.'
      );
    } catch (error) {
      setHubPostFeedback('Could not publish post right now.');
      handleFirestoreError(error, OperationType.CREATE, 'posts');
    } finally {
      setPublishingHubPost(false);
    }
  };

  const handleSaveHubPostEdit = async (post: PostItem) => {
    if (!profile || post.authorId !== profile.uid || !isOnline) return;
    const trimmed = editPostText.trim();
    if (!trimmed) return;
    setSavingPostEdit(true);
    try {
      const nextCount = Math.min(10000, (post.editCount || 0) + 1);
      const stamp = new Date().toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
      const historyEntry = `[Edit #${nextCount} · ${stamp}] ${post.content.slice(0, 240)}`.slice(0, 320);
      await updateDoc(doc(db, 'posts', post.id), {
        content: trimmed.slice(0, VALIDATION_LIMITS.POST_CONTENT_MAX),
        editCount: nextCount,
        lastEditedAtMs: Date.now(),
        editHistory: [historyEntry, ...(post.editHistory || [])].slice(0, 10),
        updatedAt: serverTimestamp(),
      });
      setEditingPostId(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `posts/${post.id}`);
    } finally {
      setSavingPostEdit(false);
    }
  };

  const handleMoveHubPostToTrash = async (post: PostItem) => {
    if (!profile || post.authorId !== profile.uid || !isOnline) return;
    try {
      await updateDoc(doc(db, 'posts', post.id), {
        isDeleted: true,
        deletedAtMs: Date.now(),
        intendedVisibility: post.intendedVisibility || post.visibility,
        visibility: 'private',
        updatedAt: serverTimestamp(),
      });
      if (!post.isDeleted && (!post.postStatus || post.postStatus === 'published')) {
        await updateDoc(doc(db, 'publicProfiles', profile.uid), {
          postsCount: Math.max(0, (profile.postsCount || 1) - 1),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `posts/${post.id}`);
    }
  };

  const handlePromoteOrDemoteMember = async (
    member: GroupMemberItem,
    nextRole: 'moderator' | 'member'
  ) => {
    if (!profile || !selectedGroup || selectedGroup.ownerId !== profile.uid || !isOnline) return;
    if (member.uid === profile.uid) return;
    try {
      await updateDoc(doc(db, `groups/${selectedGroup.id}/members`, member.uid), {
        role: nextRole,
      });
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.UPDATE,
        `groups/${selectedGroup.id}/members/${member.uid}`
      );
    }
  };

  const handleRemoveGroupMember = async (member: GroupMemberItem) => {
    if (!profile || !selectedGroup || selectedGroup.ownerId !== profile.uid || !isOnline) return;
    if (member.uid === profile.uid) return;
    try {
      await deleteDoc(doc(db, `groups/${selectedGroup.id}/members`, member.uid));
      await updateDoc(doc(db, 'groups', selectedGroup.id), {
        membersCount: Math.max(1, (selectedGroup.membersCount || 1) - 1),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.DELETE,
        `groups/${selectedGroup.id}/members/${member.uid}`
      );
    }
  };

  const handleSaveHubSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !settingsForm || !isOnline) return;
    setSavingSettings(true);
    setSettingsFeedback(null);
    const parsedTags = parseTagsInput(settingsForm.tagsInput);
    try {
      if (selectedGroup && selectedGroup.ownerId === profile.uid) {
        await updateDoc(doc(db, 'groups', selectedGroup.id), {
          name: settingsForm.name.trim().slice(0, VALIDATION_LIMITS.GROUP_NAME_MAX) || selectedGroup.name,
          description:
            settingsForm.description.trim().slice(0, VALIDATION_LIMITS.DESCRIPTION_MAX) ||
            selectedGroup.description,
          coverUrl: (settingsForm.coverUrl || HERO_ASSET_PATHS.islandGroup).slice(0, 65536),
          region: settingsForm.regionOrLocation.trim().slice(0, 80) || selectedGroup.region,
          category: settingsForm.category.slice(0, 40),
          tags: parsedTags,
          visibility: settingsForm.visibility,
          rulesText: settingsForm.rulesText.trim().slice(0, 800),
          pinnedAnnouncement: settingsForm.pinnedAnnouncement.trim().slice(0, 400),
          welcomeMessage: settingsForm.welcomeMessage.trim().slice(0, 240),
          allowMemberPosts: settingsForm.allowMemberPosts,
          requirePostApproval: settingsForm.requirePostApproval,
          allowEvents: settingsForm.allowEvents,
          allowMarketPosts: settingsForm.allowMarketPosts,
          slowModeSeconds: Math.max(0, Math.min(3600, Math.round(settingsForm.slowModeSeconds))),
          updatedAt: serverTimestamp(),
        });
        setSettingsFeedback('Group settings saved.');
      } else if (selectedPage && selectedPage.ownerId === profile.uid) {
        const cleanHandle = settingsForm.handle
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_.-]/g, '')
          .slice(0, 36);
        await updateDoc(doc(db, 'pages', selectedPage.id), {
          name: settingsForm.name.trim().slice(0, VALIDATION_LIMITS.PAGE_NAME_MAX) || selectedPage.name,
          handle: cleanHandle,
          tagline: settingsForm.tagline.trim().slice(0, 140),
          category: settingsForm.category.trim().slice(0, 40) || selectedPage.category,
          description:
            settingsForm.description.trim().slice(0, VALIDATION_LIMITS.DESCRIPTION_MAX) ||
            selectedPage.description,
          coverUrl: (settingsForm.coverUrl || HERO_ASSET_PATHS.urbanCreators).slice(0, 65536),
          country: settingsForm.country.trim().slice(0, 64) || selectedPage.country,
          locationName: settingsForm.regionOrLocation.trim().slice(0, 80) || selectedPage.locationName,
          websiteUrl: sanitizeExternalUrl(settingsForm.websiteUrl).slice(0, 240),
          ctaLabel: settingsForm.ctaLabel.trim().slice(0, 40),
          ctaUrl: sanitizeExternalUrl(settingsForm.ctaUrl).slice(0, 240),
          operatingHours: settingsForm.operatingHours.trim().slice(0, 80),
          pinnedNotice: settingsForm.pinnedNotice.trim().slice(0, 400),
          tags: parsedTags,
          allowVisitorMessages: settingsForm.allowVisitorMessages,
          allowCommunityReplies: settingsForm.allowCommunityReplies,
          linkedShopId: settingsForm.linkedShopId.slice(0, 128),
          status: settingsForm.pageStatus,
          updatedAt: serverTimestamp(),
        });
        setSettingsFeedback('Page settings saved.');
      }
    } catch (error) {
      setSettingsFeedback('Unable to save settings right now.');
      handleFirestoreError(
        error,
        OperationType.UPDATE,
        selectedGroup ? `groups/${selectedGroup.id}` : `pages/${selectedPage?.id}`
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const handleDeleteHub = async () => {
    if (!profile || !isOnline) return;
    try {
      if (selectedGroup && selectedGroup.ownerId === profile.uid) {
        await deleteDoc(doc(db, 'groups', selectedGroup.id));
        onGroupMembershipChange(selectedGroup.id, false);
        setSelectedHub(null);
      } else if (selectedPage && selectedPage.ownerId === profile.uid) {
        await deleteDoc(doc(db, 'pages', selectedPage.id));
        onPageFollowChange(selectedPage.id, false);
        setSelectedHub(null);
      }
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.DELETE,
        selectedGroup ? `groups/${selectedGroup.id}` : `pages/${selectedPage?.id}`
      );
    }
  };

  const handleCopyHubSummary = async (title: string, desc: string, id: string) => {
    try {
      await navigator.clipboard.writeText(`${title}\n${desc}`);
      setCopiedHubId(id);
      window.setTimeout(() => setCopiedHubId((p) => (p === id ? null : p)), 1800);
    } catch {
      // ignore clipboard errors
    }
    setDetailMenuOpen(false);
  };

  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...groups]
      .filter((g) => {
        if (activeTab === 'my_hubs') {
          if (!profile) return false;
          if (g.ownerId !== profile.uid && !joinedGroupIds.includes(g.id)) return false;
        }
        if (categoryFilter !== 'All' && (g.category || 'Travel & Culture') !== categoryFilter) {
          return false;
        }
        if (countryFilter !== 'All' && !g.region.toLowerCase().includes(countryFilter.toLowerCase())) {
          return false;
        }
        if (q) {
          const hay = `${g.name} ${g.description} ${g.region} ${g.category || ''} ${(g.tags || []).join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'most_posts') return (b.postsCount || 0) - (a.postsCount || 0);
        if (sortBy === 'newest') return getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt);
        return b.membersCount - a.membersCount;
      });
  }, [groups, activeTab, profile, joinedGroupIds, categoryFilter, countryFilter, searchQuery, sortBy]);

  const filteredPages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...pages]
      .filter((p) => {
        if (activeTab === 'my_hubs') {
          if (!profile) return false;
          if (p.ownerId !== profile.uid && !followedPageIds.includes(p.id)) return false;
        }
        if (categoryFilter !== 'All' && p.category !== categoryFilter) {
          return false;
        }
        if (countryFilter !== 'All' && p.country !== countryFilter) {
          return false;
        }
        if (q) {
          const hay = `${p.name} ${p.handle || ''} ${p.tagline || ''} ${p.description} ${p.locationName} ${p.country} ${p.category} ${(p.tags || []).join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'most_posts') return (b.postsCount || 0) - (a.postsCount || 0);
        if (sortBy === 'newest') return getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt);
        return b.followersCount - a.followersCount;
      });
  }, [pages, activeTab, profile, followedPageIds, categoryFilter, countryFilter, searchQuery, sortBy]);

  const hubPosts = useMemo(() => {
    if (!selectedHub) return [];
    return posts
      .filter((p) => {
        if (p.isDeleted) return false;
        if (p.postStatus === 'draft' || p.postStatus === 'scheduled') return false;
        if (selectedHub.kind === 'group') return p.groupId === selectedHub.id;
        return p.pageId === selectedHub.id;
      })
      .sort((a, b) => {
        if (Boolean(a.isPinned) !== Boolean(b.isPinned)) return a.isPinned ? -1 : 1;
        return getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt);
      });
  }, [posts, selectedHub]);

  const ownedShops = useMemo(
    () => (profile ? shops.filter((s) => s.ownerId === profile.uid) : []),
    [shops, profile]
  );

  // HUB DETAIL WORKSPACE VIEW
  if (selectedHub && (selectedGroup || selectedPage)) {
    const isGroup = Boolean(selectedGroup);
    const hubId = selectedGroup ? selectedGroup.id : selectedPage!.id;
    const isOwner = Boolean(
      profile && (selectedGroup ? selectedGroup.ownerId === profile.uid : selectedPage!.ownerId === profile.uid)
    );
    const isJoined = selectedGroup ? joinedGroupIds.includes(selectedGroup.id) : false;
    const isFollowing = selectedPage ? followedPageIds.includes(selectedPage.id) : false;
    const pinned = isHubPinned(selectedHub.kind, hubId);
    const coverSrc = selectedGroup
      ? selectedGroup.coverUrl || HERO_ASSET_PATHS.islandGroup
      : selectedPage!.coverUrl || HERO_ASSET_PATHS.urbanCreators;
    const hubTitle = selectedGroup ? selectedGroup.name : selectedPage!.name;
    const hubDesc = selectedGroup ? selectedGroup.description : selectedPage!.description;
    const ownerProfile = directoryProfiles.find(
      (u) => u.uid === (selectedGroup ? selectedGroup.ownerId : selectedPage!.ownerId)
    );
    const linkedShop =
      selectedPage?.linkedShopId ? shops.find((s) => s.id === selectedPage.linkedShopId) : undefined;
    const bannerNotice = selectedGroup
      ? selectedGroup.pinnedAnnouncement
      : selectedPage?.pinnedNotice;

    return (
      <div className="space-y-5 relative">
        {/* Top Detail Navigation & Three-Dot Menu */}
        <div className="flex items-center justify-between gap-2 relative">
          <button
            type="button"
            onClick={() => {
              setSelectedHub(null);
              setHubSubTab('feed');
            }}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Pages &amp; Groups</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => togglePinHub(selectedHub.kind, hubId)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold min-h-[40px] ${
                pinned
                  ? 'border-teal-500 bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
              }`}
            >
              {pinned ? <Pin className="w-3.5 h-3.5" /> : <PinOff className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{pinned ? 'Pinned Hub' : 'Pin Hub'}</span>
            </button>

            <button
              type="button"
              onClick={() => setDetailMenuOpen((v) => !v)}
              aria-label="Hub options menu"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 min-h-[40px] min-w-[40px] flex items-center justify-center"
            >
              <MoreVertical className="w-4 h-4" />
            </button>
          </div>

          {detailMenuOpen && (
            <div className="absolute right-0 top-11 z-30 w-56 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl py-1 text-xs">
              <button
                type="button"
                onClick={() => handleCopyHubSummary(hubTitle, hubDesc, hubId)}
                className="w-full px-3.5 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
              >
                {copiedHubId === hubId ? (
                  <Check className="w-3.5 h-3.5 text-teal-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedHubId === hubId ? 'Copied Info' : 'Copy Hub Summary'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  togglePinHub(selectedHub.kind, hubId);
                  setDetailMenuOpen(false);
                }}
                className="w-full px-3.5 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
              >
                <Pin className="w-3.5 h-3.5 text-teal-600" />
                <span>{pinned ? 'Unpin from Quick Rail' : 'Pin to Quick Rail'}</span>
              </button>
              {isOwner ? (
                <button
                  type="button"
                  onClick={() => {
                    setHubSubTab('settings');
                    setDetailMenuOpen(false);
                  }}
                  className="w-full px-3.5 py-2 text-left text-teal-700 dark:text-teal-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-semibold"
                >
                  <Settings2 className="w-3.5 h-3.5" />
                  <span>Owner Settings &amp; Controls</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    submitReport({
                      targetType: isGroup ? 'group' : 'page',
                      targetId: hubId,
                      targetLabel: hubTitle,
                      reason: `Reported ${isGroup ? 'group' : 'page'} for safety review`,
                    });
                    setDetailMenuOpen(false);
                  }}
                  className="w-full px-3.5 py-2 text-left text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 flex items-center gap-2 font-semibold"
                >
                  <Flag className="w-3.5 h-3.5" />
                  <span>
                    {hasReported(isGroup ? 'group' : 'page', hubId)
                      ? 'Reported for Review'
                      : `Report ${isGroup ? 'Group' : 'Page'}`}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Cover Hero Card */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="relative h-44 sm:h-52 bg-slate-900">
            <img
              src={coverSrc}
              alt={hubTitle}
              referrerPolicy="no-referrer"
              onError={(e) => {
                e.currentTarget.onerror = null;
                e.currentTarget.src = isGroup ? HERO_ASSET_PATHS.islandGroup : HERO_ASSET_PATHS.urbanCreators;
              }}
              className="w-full h-full object-cover opacity-80"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/40 to-transparent p-5 flex flex-col justify-end">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-xl sm:text-2xl font-bold text-white truncate">{hubTitle}</h1>
                    {isGroup ? (
                      selectedGroup!.visibility === 'private' ? (
                        <Lock className="w-4 h-4 text-amber-300 shrink-0" />
                      ) : (
                        <Globe className="w-4 h-4 text-teal-300 shrink-0" />
                      )
                    ) : (
                      <Building2 className="w-4 h-4 text-teal-300 shrink-0" />
                    )}
                    {selectedPage?.status === 'paused' && (
                      <span className="text-[11px] font-semibold text-amber-300">· Paused</span>
                    )}
                  </div>
                  {selectedPage?.handle && (
                    <p className="text-xs font-mono text-teal-200">@{selectedPage.handle}</p>
                  )}
                  {selectedPage?.tagline && (
                    <p className="text-xs text-slate-200">{selectedPage.tagline}</p>
                  )}
                  <p className="text-xs text-slate-300 tabular-nums">
                    {isGroup
                      ? `${selectedGroup!.category || 'Community'} · ${selectedGroup!.region} · ${selectedGroup!.membersCount} members · ${hubPosts.length} updates`
                      : `${selectedPage!.category} · ${selectedPage!.locationName}, ${selectedPage!.country} · ${selectedPage!.followersCount} followers · ${hubPosts.length} updates`}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {linkedShop && onOpenShop && (
                    <button
                      type="button"
                      onClick={() => onOpenShop(linkedShop.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold hover:bg-amber-400 min-h-[40px]"
                    >
                      <Store className="w-3.5 h-3.5" />
                      <span>{linkedShop.name}</span>
                    </button>
                  )}

                  {selectedPage?.ctaLabel && selectedPage?.ctaUrl && (
                    <button
                      type="button"
                      onClick={() => handleCopyHubSummary(selectedPage.ctaLabel || 'Link', selectedPage.ctaUrl || '', `cta_${selectedPage.id}`)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/30 bg-slate-900/80 text-white text-xs font-semibold hover:bg-slate-800 min-h-[40px]"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-teal-300" />
                      <span>{selectedPage.ctaLabel}</span>
                    </button>
                  )}

                  {isGroup ? (
                    <button
                      type="button"
                      onClick={() => handleToggleJoinGroup(selectedGroup!)}
                      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold min-h-[40px] ${
                        isOwner
                          ? 'bg-amber-500 text-slate-950'
                          : isJoined
                          ? 'border border-white/30 bg-slate-900/80 text-white'
                          : 'bg-teal-600 text-white hover:bg-teal-500'
                      }`}
                    >
                      {isOwner ? <Crown className="w-3.5 h-3.5" /> : isJoined ? <Check className="w-3.5 h-3.5" /> : <Users className="w-3.5 h-3.5" />}
                      <span>{isOwner ? 'Group Owner' : isJoined ? 'Joined' : 'Join Group'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleToggleFollowPage(selectedPage!)}
                      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold min-h-[40px] ${
                        isFollowing
                          ? 'border border-white/30 bg-slate-900/80 text-white'
                          : 'bg-teal-600 text-white hover:bg-teal-500'
                      }`}
                    >
                      {isFollowing && <Check className="w-3.5 h-3.5" />}
                      <span>{isFollowing ? 'Following Page' : 'Follow Page'}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Hub Sub-Tabs */}
          <div className="px-4 py-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto bg-slate-50 dark:bg-slate-950">
            {(
              [
                ['feed', `Updates & Feed (${hubPosts.length})`],
                ['about', isGroup ? 'About & Rules' : 'About & Hours'],
                ['members', isGroup ? `Members & Roles (${selectedGroup!.membersCount})` : `Followers (${selectedPage!.followersCount})`],
                ...(isOwner ? ([['settings', 'Owner Settings & Tools']] as const) : []),
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setHubSubTab(k)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap min-h-[36px] transition-colors ${
                  hubSubTab === k
                    ? 'bg-white dark:bg-slate-800 text-teal-700 dark:text-teal-300 border border-slate-200 dark:border-slate-700'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </section>

        {/* Pinned Notice / Announcement */}
        {bannerNotice && (
          <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 px-4 py-3 flex items-start gap-2.5 text-xs">
            <Megaphone className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-amber-900 dark:text-amber-200">
                {isGroup ? 'Pinned Group Announcement' : 'Pinned Page Notice'}
              </p>
              <p className="text-amber-800 dark:text-amber-300 mt-0.5 leading-relaxed">{bannerNotice}</p>
            </div>
          </div>
        )}

        {/* SUB-TAB 1: HUB FEED & DIRECT COMPOSER */}
        {hubSubTab === 'feed' && (
          <div className="space-y-4">
            {(isGroup ? (selectedGroup!.allowMemberPosts !== false || isOwner) : isOwner) && (
              <form
                onSubmit={handleHubPublishPost}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    {isGroup ? `Share inside ${hubTitle}` : `Publish Page Update as ${hubTitle}`}
                  </p>
                  {selectedGroup && (selectedGroup.slowModeSeconds || 0) > 0 && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono text-amber-600 dark:text-amber-400">
                      <Clock className="w-3 h-3" />
                      Slow mode: {formatSlowMode(selectedGroup.slowModeSeconds || 0)}
                    </span>
                  )}
                </div>

                <textarea
                  rows={3}
                  value={hubPostText}
                  onChange={(e) => setHubPostText(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && hubPostText.trim() && !publishingHubPost && isOnline) {
                      e.preventDefault();
                      handleHubPublishPost(e as unknown as React.FormEvent);
                    }
                  }}
                  maxLength={VALIDATION_LIMITS.POST_CONTENT_MAX}
                  placeholder={`Write an update for ${hubTitle}... (Ctrl+Enter to post)`}
                  className="w-full resize-none rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />

                {hubPostMedia && (
                  <div className="relative rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800">
                    <img src={hubPostMedia} alt="Hub post preview" className="w-full max-h-56 object-cover" />
                    <button
                      type="button"
                      onClick={() => setHubPostMedia('')}
                      aria-label="Remove image"
                      className="absolute top-2 right-2 p-1 rounded bg-slate-950/75 text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {hubPostSchedule && (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <CalendarClock className="w-3.5 h-3.5 text-teal-600" />
                    <span className="font-semibold">Publish at:</span>
                    <input
                      type="datetime-local"
                      value={hubPostScheduleDt}
                      onChange={(e) => setHubPostScheduleDt(e.target.value)}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer">
                      <ImagePlus className="w-3.5 h-3.5 text-teal-600" />
                      <span>{uploadingHubPostMedia ? 'Optimizing...' : 'Photo'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          setUploadingHubPostMedia(true);
                          try {
                            const c = await compressImageToDataUrl(file, 720, 0.72);
                            if (c.length <= 65536) setHubPostMedia(c);
                          } finally {
                            setUploadingHubPostMedia(false);
                          }
                        }}
                      />
                    </label>

                    <select
                      value={hubPostCategory}
                      onChange={(e) => setHubPostCategory(e.target.value)}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs min-h-[36px]"
                    >
                      {POST_CATEGORIES.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => {
                        setHubPostSchedule((v) => !v);
                        if (!hubPostScheduleDt) {
                          const dt = new Date(Date.now() + 3_600_000);
                          const pad = (n: number) => String(n).padStart(2, '0');
                          setHubPostScheduleDt(
                            `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`
                          );
                        }
                      }}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium ${
                        hubPostSchedule
                          ? 'border-teal-500 bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <CalendarClock className="w-3.5 h-3.5" />
                      <span>Schedule</span>
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={publishingHubPost || !hubPostText.trim() || !isOnline}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-50 min-h-[38px]"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{publishingHubPost ? 'Posting...' : hubPostSchedule ? 'Schedule' : 'Post to Hub'}</span>
                  </button>
                </div>

                {hubPostFeedback && (
                  <p className="text-xs font-medium text-teal-700 dark:text-teal-300">{hubPostFeedback}</p>
                )}
              </form>
            )}

            {hubPosts.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
                <MessageSquare className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  No updates published in {hubTitle} yet
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Share an announcement, photo, or scheduled post above to start the conversation.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {hubPosts.map((post) => {
                  const isPostAuthor = profile?.uid === post.authorId;
                  return (
                    <article
                      key={post.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <img
                            src={post.authorAvatar || HERO_ASSET_PATHS.explorerAvatar}
                            alt={post.authorName}
                            referrerPolicy="no-referrer"
                            className="w-8 h-8 rounded-full object-cover shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 dark:text-white truncate">
                              {post.authorName}{' '}
                              <span className="font-normal text-slate-400">@{post.authorUsername}</span>
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {post.category}
                              {(post.editCount || 0) > 0 ? ` · Edited ${post.editCount}×` : ''}
                              {post.isPinned ? ' · Pinned' : ''}
                            </p>
                          </div>
                        </div>

                        {isPostAuthor && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                if (editingPostId === post.id) {
                                  setEditingPostId(null);
                                } else {
                                  setEditingPostId(post.id);
                                  setEditPostText(post.content);
                                }
                              }}
                              aria-label="Edit hub post"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-teal-600"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveHubPostToTrash(post)}
                              aria-label="Move post to trash"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      {editingPostId === post.id ? (
                        <div className="space-y-2">
                          <textarea
                            rows={3}
                            value={editPostText}
                            onChange={(e) => setEditPostText(e.target.value)}
                            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2.5 text-xs"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingPostId(null)}
                              className="px-3 py-1 rounded border border-slate-200 dark:border-slate-700 text-xs"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={savingPostEdit}
                              onClick={() => handleSaveHubPostEdit(post)}
                              className="px-3 py-1 rounded bg-teal-600 text-white text-xs font-semibold"
                            >
                              Save (Edit #{(post.editCount || 0) + 1})
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                          {post.content}
                        </p>
                      )}

                      {post.mediaUrl && (
                        <img
                          src={post.mediaUrl}
                          alt={post.locationName}
                          referrerPolicy="no-referrer"
                          className="w-full max-h-80 object-cover rounded-lg border border-slate-200 dark:border-slate-800"
                        />
                      )}

                      <div className="flex items-center gap-4 pt-1 text-[11px] font-mono text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <Heart className="w-3.5 h-3.5" />
                          {post.likesCount}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MessageSquare className="w-3.5 h-3.5" />
                          {post.commentsCount}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Share2 className="w-3.5 h-3.5" />
                          {post.sharesCount}
                        </span>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* SUB-TAB 2: ABOUT & RULES */}
        {hubSubTab === 'about' && (
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">About {hubTitle}</h3>
              <p className="mt-1.5 text-slate-600 dark:text-slate-300 leading-relaxed">{hubDesc}</p>
            </div>

            {selectedGroup?.rulesText && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                <h4 className="font-bold text-slate-900 dark:text-white">Group Guidelines &amp; Rules</h4>
                <p className="mt-1 text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                  {selectedGroup.rulesText}
                </p>
              </div>
            )}

            {selectedGroup?.welcomeMessage && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                <h4 className="font-bold text-slate-900 dark:text-white">New Member Welcome</h4>
                <p className="mt-1 text-slate-600 dark:text-slate-300">{selectedGroup.welcomeMessage}</p>
              </div>
            )}

            {selectedPage && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                {selectedPage.operatingHours && (
                  <div>
                    <p className="text-slate-400">Operating Hours</p>
                    <p className="font-semibold text-slate-900 dark:text-white mt-0.5">{selectedPage.operatingHours}</p>
                  </div>
                )}
                {selectedPage.websiteUrl && (
                  <div>
                    <p className="text-slate-400">Official Website</p>
                    <p className="font-mono text-teal-600 dark:text-teal-400 mt-0.5 truncate">{selectedPage.websiteUrl}</p>
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              {selectedGroup ? (
                <>
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-2.5">
                    <p className="text-[11px] text-slate-400">Member Posts</p>
                    <p className="font-bold mt-0.5">{selectedGroup.allowMemberPosts !== false ? 'Enabled' : 'Admins Only'}</p>
                  </div>
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-2.5">
                    <p className="text-[11px] text-slate-400">Slow Mode</p>
                    <p className="font-bold mt-0.5">{formatSlowMode(selectedGroup.slowModeSeconds || 0)}</p>
                  </div>
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-2.5">
                    <p className="text-[11px] text-slate-400">Market Posts</p>
                    <p className="font-bold mt-0.5">{selectedGroup.allowMarketPosts !== false ? 'Allowed' : 'Off'}</p>
                  </div>
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-2.5">
                    <p className="text-[11px] text-slate-400">Events</p>
                    <p className="font-bold mt-0.5">{selectedGroup.allowEvents !== false ? 'Enabled' : 'Off'}</p>
                  </div>
                </>
              ) : (
                <>
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-2.5">
                    <p className="text-[11px] text-slate-400">Page Status</p>
                    <p className="font-bold capitalize mt-0.5">{selectedPage!.status || 'active'}</p>
                  </div>
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-2.5">
                    <p className="text-[11px] text-slate-400">Community Replies</p>
                    <p className="font-bold mt-0.5">{selectedPage!.allowCommunityReplies !== false ? 'Open' : 'Off'}</p>
                  </div>
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-2.5">
                    <p className="text-[11px] text-slate-400">Visitor Messages</p>
                    <p className="font-bold mt-0.5">{selectedPage!.allowVisitorMessages !== false ? 'Open' : 'Off'}</p>
                  </div>
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-2.5">
                    <p className="text-[11px] text-slate-400">Region</p>
                    <p className="font-bold mt-0.5 truncate">{selectedPage!.country}</p>
                  </div>
                </>
              )}
            </div>

            {(selectedGroup?.tags || selectedPage?.tags || []).length > 0 && (
              <div className="flex flex-wrap gap-2 pt-2 text-teal-700 dark:text-teal-300 font-semibold">
                {(selectedGroup?.tags || selectedPage?.tags || []).map((tg) => (
                  <span key={tg}>#{tg}</span>
                ))}
              </div>
            )}

            {ownerProfile && onVisitProfile && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <span className="text-slate-500">Hub Founder &amp; Owner:</span>
                <button
                  type="button"
                  onClick={() => onVisitProfile(ownerProfile)}
                  className="font-semibold text-teal-600 dark:text-teal-400 hover:underline"
                >
                  {ownerProfile.displayName} (@{ownerProfile.username}) →
                </button>
              </div>
            )}
          </section>
        )}

        {/* SUB-TAB 3: MEMBERS & ROLES OR FOLLOWERS */}
        {hubSubTab === 'members' && (
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
            {isGroup ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Group Directory &amp; Role Management
                  </h3>
                  <span className="font-mono text-slate-500">{selectedGroup!.membersCount} total</span>
                </div>
                {!profile ? (
                  <p className="text-slate-500">Sign in to view and manage group members.</p>
                ) : groupMembers.length === 0 ? (
                  <p className="text-slate-500">No member records indexed yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {groupMembers.map((m) => {
                      const matchedProfile = directoryProfiles.find((u) => u.uid === m.uid);
                      const label = m.displayName || matchedProfile?.displayName || m.uid;
                      const uname = m.username || matchedProfile?.username;
                      return (
                        <div key={m.uid} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 dark:text-white truncate">
                              {label} {uname ? <span className="text-slate-400 font-normal">@{uname}</span> : null}
                            </p>
                            <p className="text-[11px] capitalize font-semibold text-teal-700 dark:text-teal-300">
                              {m.role}
                            </p>
                          </div>

                          {isOwner && m.uid !== profile.uid && (
                            <div className="flex items-center gap-1.5">
                              {m.role === 'member' ? (
                                <button
                                  type="button"
                                  onClick={() => handlePromoteOrDemoteMember(m, 'moderator')}
                                  className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 font-semibold hover:border-teal-500"
                                >
                                  Make Moderator
                                </button>
                              ) : m.role === 'moderator' ? (
                                <button
                                  type="button"
                                  onClick={() => handlePromoteOrDemoteMember(m, 'member')}
                                  className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 font-semibold"
                                >
                                  Set Member
                                </button>
                              ) : null}
                              <button
                                type="button"
                                onClick={() => handleRemoveGroupMember(m)}
                                className="px-2.5 py-1 rounded-md border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 font-semibold"
                              >
                                Remove
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            ) : (
              <>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Page Audience ({selectedPage!.followersCount} followers)
                </h3>
                {isOwner ? (
                  pageFollowers.length === 0 ? (
                    <p className="text-slate-500">Followers who follow this page will appear here.</p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {pageFollowers.map((f) => {
                        const matched = directoryProfiles.find((u) => u.uid === f.uid);
                        return (
                          <div key={f.uid} className="py-2 flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {matched ? `${matched.displayName} (@${matched.username})` : f.uid}
                            </span>
                            {matched && onVisitProfile && (
                              <button
                                type="button"
                                onClick={() => onVisitProfile(matched)}
                                className="text-teal-600 dark:text-teal-400 font-semibold hover:underline"
                              >
                                View Profile
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )
                ) : (
                  <p className="text-slate-500">
                    Follower lists are visible only to the Page owner for audience privacy.
                  </p>
                )}
              </>
            )}
          </section>
        )}

        {/* SUB-TAB 4: OWNER SETTINGS & TOOLS */}
        {hubSubTab === 'settings' && isOwner && settingsForm && (
          <form
            onSubmit={handleSaveHubSettings}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {isGroup ? 'Group Settings & Moderation Controls' : 'Page Settings, CTA & Shop Link'}
              </h3>
            </div>

            {/* Cover Photo Selector */}
            <div className="space-y-2">
              <p className="font-semibold text-slate-700 dark:text-slate-200">Cover Banner</p>
              <div className="flex flex-wrap items-center gap-2">
                {SHOP_BANNER_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setSettingsForm((s) => (s ? { ...s, coverUrl: preset.url } : s))}
                    className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold ${
                      settingsForm.coverUrl === preset.url
                        ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold cursor-pointer">
                  <ImagePlus className="w-3.5 h-3.5 text-teal-600" />
                  <span>Upload Custom Cover</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleCoverUpload(e, 'settings')}
                  />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Name</label>
                <input
                  type="text"
                  required
                  value={settingsForm.name}
                  onChange={(e) => setSettingsForm((s) => (s ? { ...s, name: e.target.value } : s))}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 min-h-[38px]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Category</label>
                <select
                  value={settingsForm.category}
                  onChange={(e) => setSettingsForm((s) => (s ? { ...s, category: e.target.value } : s))}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 min-h-[38px]"
                >
                  {HUB_CATEGORIES.filter((c) => c !== 'All').map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">{isGroup ? 'Region' : 'City / Hub'}</label>
                <input
                  type="text"
                  value={settingsForm.regionOrLocation}
                  onChange={(e) =>
                    setSettingsForm((s) => (s ? { ...s, regionOrLocation: e.target.value } : s))
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 min-h-[38px]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Topic Tags (comma-separated)</label>
                <input
                  type="text"
                  value={settingsForm.tagsInput}
                  onChange={(e) => setSettingsForm((s) => (s ? { ...s, tagsInput: e.target.value } : s))}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 min-h-[38px]"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold mb-1">Description</label>
              <textarea
                rows={3}
                value={settingsForm.description}
                onChange={(e) => setSettingsForm((s) => (s ? { ...s, description: e.target.value } : s))}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2"
              />
            </div>

            {isGroup ? (
              <>
                <div className="rounded-lg border border-teal-200 dark:border-teal-900 bg-teal-50/60 dark:bg-teal-950/25 p-3 space-y-2">
                  <p className="font-bold text-teal-900 dark:text-teal-200">
                    1-Tap Group Moderation Presets
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setSettingsForm((s) =>
                          s
                            ? {
                                ...s,
                                visibility: 'public',
                                allowMemberPosts: true,
                                requirePostApproval: false,
                                slowModeSeconds: 0,
                              }
                            : s
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold text-slate-700 dark:text-slate-200 hover:border-teal-500"
                    >
                      Open Community
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSettingsForm((s) =>
                          s
                            ? {
                                ...s,
                                allowMemberPosts: true,
                                requirePostApproval: true,
                                slowModeSeconds: 30,
                              }
                            : s
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold text-teal-700 dark:text-teal-300 hover:border-teal-500"
                    >
                      Balanced (30s Slow-Mode + Approval)
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSettingsForm((s) =>
                          s
                            ? {
                                ...s,
                                visibility: 'private',
                                allowMemberPosts: false,
                                requirePostApproval: true,
                                slowModeSeconds: 60,
                              }
                            : s
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold text-amber-700 dark:text-amber-300 hover:border-amber-500"
                    >
                      Private Broadcast Only
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Visibility</label>
                    <select
                      value={settingsForm.visibility}
                      onChange={(e) =>
                        setSettingsForm((s) =>
                          s ? { ...s, visibility: e.target.value as 'public' | 'private' } : s
                        )
                      }
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 min-h-[38px]"
                    >
                      <option value="public">Public Group (Open Discovery)</option>
                      <option value="private">Private Group (Members Only)</option>
                    </select>
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold">Slow-Mode Cooldown</label>
                      <span className="font-mono text-teal-600 dark:text-teal-400">
                        {formatSlowMode(settingsForm.slowModeSeconds)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={3600}
                      step={30}
                      value={settingsForm.slowModeSeconds}
                      onChange={(e) =>
                        setSettingsForm((s) =>
                          s ? { ...s, slowModeSeconds: Number(e.target.value) } : s
                        )
                      }
                      className="w-full accent-teal-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(
                    [
                      ['allowMemberPosts', 'Allow Member Posts'],
                      ['requirePostApproval', 'Moderation Approval Flag'],
                      ['allowEvents', 'Enable Group Events'],
                      ['allowMarketPosts', 'Allow Marketplace Posts'],
                    ] as const
                  ).map(([fieldKey, label]) => (
                    <label
                      key={fieldKey}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="font-semibold">{label}</span>
                      <input
                        type="checkbox"
                        checked={settingsForm[fieldKey]}
                        onChange={(e) =>
                          setSettingsForm((s) => (s ? { ...s, [fieldKey]: e.target.checked } : s))
                        }
                        className="rounded text-teal-600"
                      />
                    </label>
                  ))}
                </div>

                <div>
                  <label className="block font-semibold mb-1">Pinned Announcement</label>
                  <input
                    type="text"
                    value={settingsForm.pinnedAnnouncement}
                    onChange={(e) =>
                      setSettingsForm((s) =>
                        s ? { ...s, pinnedAnnouncement: e.target.value } : s
                      )
                    }
                    placeholder="Highlight important news at the top of the group"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 min-h-[38px]"
                  />
                </div>

                <div>
                  <label className="block font-semibold mb-1">Welcome Message</label>
                  <input
                    type="text"
                    value={settingsForm.welcomeMessage}
                    onChange={(e) =>
                      setSettingsForm((s) => (s ? { ...s, welcomeMessage: e.target.value } : s))
                    }
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 min-h-[38px]"
                  />
                </div>

                <div>
                  <label className="block font-semibold mb-1">Group Rules &amp; Guidelines</label>
                  <textarea
                    rows={3}
                    value={settingsForm.rulesText}
                    onChange={(e) =>
                      setSettingsForm((s) => (s ? { ...s, rulesText: e.target.value } : s))
                    }
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2"
                  />
                </div>
              </>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Page Handle</label>
                    <input
                      type="text"
                      value={settingsForm.handle}
                      onChange={(e) => setSettingsForm((s) => (s ? { ...s, handle: e.target.value } : s))}
                      placeholder="e.g., kyoto_arts"
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 min-h-[38px]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Page Status</label>
                    <select
                      value={settingsForm.pageStatus}
                      onChange={(e) =>
                        setSettingsForm((s) =>
                          s ? { ...s, pageStatus: e.target.value as 'active' | 'paused' } : s
                        )
                      }
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 min-h-[38px]"
                    >
                      <option value="active">Active &amp; Public</option>
                      <option value="paused">Paused</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Tagline</label>
                    <input
                      type="text"
                      value={settingsForm.tagline}
                      onChange={(e) => setSettingsForm((s) => (s ? { ...s, tagline: e.target.value } : s))}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 min-h-[38px]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Operating Hours</label>
                    <input
                      type="text"
                      value={settingsForm.operatingHours}
                      onChange={(e) =>
                        setSettingsForm((s) => (s ? { ...s, operatingHours: e.target.value } : s))
                      }
                      placeholder="Mon–Sat 9am–6pm"
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 min-h-[38px]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Website URL</label>
                    <input
                      type="text"
                      value={settingsForm.websiteUrl}
                      onChange={(e) =>
                        setSettingsForm((s) => (s ? { ...s, websiteUrl: e.target.value } : s))
                      }
                      placeholder="https://example.org"
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 min-h-[38px]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Linked ShareKaroo Shop</label>
                    <select
                      value={settingsForm.linkedShopId}
                      onChange={(e) =>
                        setSettingsForm((s) => (s ? { ...s, linkedShopId: e.target.value } : s))
                      }
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 min-h-[38px]"
                    >
                      <option value="">No Linked Shop</option>
                      {ownedShops.map((sh) => (
                        <option key={sh.id} value={sh.id}>
                          {sh.emoji} {sh.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">CTA Button Label</label>
                    <input
                      type="text"
                      value={settingsForm.ctaLabel}
                      onChange={(e) => setSettingsForm((s) => (s ? { ...s, ctaLabel: e.target.value } : s))}
                      placeholder="Book Consultation / Learn More"
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 min-h-[38px]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">CTA Link</label>
                    <input
                      type="text"
                      value={settingsForm.ctaUrl}
                      onChange={(e) => setSettingsForm((s) => (s ? { ...s, ctaUrl: e.target.value } : s))}
                      placeholder="https://..."
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 min-h-[38px]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold mb-1">Pinned Page Notice</label>
                  <input
                    type="text"
                    value={settingsForm.pinnedNotice}
                    onChange={(e) =>
                      setSettingsForm((s) => (s ? { ...s, pinnedNotice: e.target.value } : s))
                    }
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 min-h-[38px]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-2 cursor-pointer">
                    <span className="font-semibold">Allow Community Replies</span>
                    <input
                      type="checkbox"
                      checked={settingsForm.allowCommunityReplies}
                      onChange={(e) =>
                        setSettingsForm((s) =>
                          s ? { ...s, allowCommunityReplies: e.target.checked } : s
                        )
                      }
                      className="rounded text-teal-600"
                    />
                  </label>
                  <label className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-2 cursor-pointer">
                    <span className="font-semibold">Allow Visitor Messages</span>
                    <input
                      type="checkbox"
                      checked={settingsForm.allowVisitorMessages}
                      onChange={(e) =>
                        setSettingsForm((s) =>
                          s ? { ...s, allowVisitorMessages: e.target.checked } : s
                        )
                      }
                      className="rounded text-teal-600"
                    />
                  </label>
                </div>
              </>
            )}

            {settingsFeedback && (
              <p className="text-xs font-semibold text-teal-700 dark:text-teal-300">{settingsFeedback}</p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              {confirmDeleteHub ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDeleteHub}
                    className="px-3.5 py-2 rounded-lg bg-rose-600 text-white font-semibold"
                  >
                    Confirm Delete Forever
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteHub(false)}
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteHub(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 font-semibold"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete {isGroup ? 'Group' : 'Page'}</span>
                </button>
              )}

              <button
                type="submit"
                disabled={savingSettings}
                className="px-4 py-2 rounded-lg bg-teal-600 text-white font-semibold hover:bg-teal-700 disabled:opacity-50 min-h-[40px]"
              >
                {savingSettings ? 'Saving...' : 'Save Settings'}
              </button>
            </div>
          </form>
        )}
      </div>
    );
  }

  // MAIN DIRECTORY VIEW
  return (
    <div className="space-y-5 relative">
      {/* Main Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            🌐 Pages &amp; Community Groups Studio
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Open any Group or Page to post updates, manage roles, slow-mode, rules, linked shops, and settings.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setActiveTab('groups')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'groups'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Groups ({groups.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('pages')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'pages'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Pages ({pages.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('my_hubs')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'my_hubs'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              My Hubs
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              if (!profile) {
                onRequireAuth();
                return;
              }
              const targetKind = activeTab === 'pages' ? 'pages' : 'groups';
              setCreateKind(targetKind);
              setCoverUrl(targetKind === 'groups' ? HERO_ASSET_PATHS.islandGroup : HERO_ASSET_PATHS.urbanCreators);
              setShowCreate(!showCreate);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
          >
            <Plus className="w-4 h-4" />
            <span>Create {activeTab === 'pages' ? 'Page' : 'Group'}</span>
          </button>
        </div>
      </div>

      {/* Pinned Hubs Quick Slidebar */}
      {pinnedHubs.length > 0 && (
        <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2">
          <Pin className="w-3.5 h-3.5 text-teal-600 shrink-0" />
          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 shrink-0">Pinned:</span>
          <button
            type="button"
            aria-label="Scroll pinned hubs left"
            onClick={() => pinnedRailRef.current?.scrollBy({ left: -160, behavior: 'smooth' })}
            className="p-1 rounded border border-slate-200 dark:border-slate-700 text-slate-500"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <div ref={pinnedRailRef} className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {pinnedHubs.map((pin) => {
              const found =
                pin.kind === 'group'
                  ? groups.find((g) => g.id === pin.id)
                  : pages.find((p) => p.id === pin.id);
              if (!found) return null;
              return (
                <button
                  key={`${pin.kind}-${pin.id}`}
                  type="button"
                  onClick={() => setSelectedHub(pin)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold whitespace-nowrap shrink-0 hover:border-teal-500"
                >
                  <span>{pin.kind === 'group' ? '👥' : '🏛️'}</span>
                  <span>{found.name}</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            aria-label="Scroll pinned hubs right"
            onClick={() => pinnedRailRef.current?.scrollBy({ left: 160, behavior: 'smooth' })}
            className="p-1 rounded border border-slate-200 dark:border-slate-700 text-slate-500"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 1-Tap Quick-Jump Bar for Your Joined Groups & Owned Pages */}
      {profile && (
        (() => {
          const myQuickGroups = groups.filter(
            (g) => g.ownerId === profile.uid || joinedGroupIds.includes(g.id)
          );
          const myQuickPages = pages.filter(
            (p) => p.ownerId === profile.uid || followedPageIds.includes(p.id)
          );
          if (myQuickGroups.length === 0 && myQuickPages.length === 0) return null;
          return (
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 overflow-x-auto no-scrollbar">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                Your Hubs:
              </span>
              {myQuickGroups.map((g) => (
                <button
                  key={`qg-${g.id}`}
                  type="button"
                  onClick={() => {
                    setSelectedHub({ kind: 'group', id: g.id });
                    setHubSubTab('feed');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-teal-500 whitespace-nowrap shrink-0 min-h-[34px]"
                >
                  <span>👥</span>
                  <span>{g.name}</span>
                </button>
              ))}
              {myQuickPages.map((p) => (
                <button
                  key={`qp-${p.id}`}
                  type="button"
                  onClick={() => {
                    setSelectedHub({ kind: 'page', id: p.id });
                    setHubSubTab('feed');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-teal-500 whitespace-nowrap shrink-0 min-h-[34px]"
                >
                  <span>🏛️</span>
                  <span>{p.name}</span>
                </button>
              ))}
            </div>
          );
        })()
      )}

      {/* Quick Create Group / Page Form */}
      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Quick Create {createKind === 'groups' ? 'Community Group' : 'Official Page'}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Just type a name and tap Create — customize details anytime.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setCreateKind('groups');
                  setCoverUrl(HERO_ASSET_PATHS.islandGroup);
                }}
                className={`px-2.5 py-1 rounded text-xs font-semibold ${
                  createKind === 'groups' ? 'bg-white dark:bg-slate-800 text-teal-700 dark:text-teal-300' : 'text-slate-500'
                }`}
              >
                Group
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreateKind('pages');
                  setCoverUrl(HERO_ASSET_PATHS.urbanCreators);
                }}
                className={`px-2.5 py-1 rounded text-xs font-semibold ${
                  createKind === 'pages' ? 'bg-white dark:bg-slate-800 text-teal-700 dark:text-teal-300' : 'text-slate-500'
                }`}
              >
                Page
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              placeholder={
                createKind === 'groups'
                  ? 'Group name (e.g., Local Makers Club)'
                  : 'Page name (e.g., Kyoto Local Arts)'
              }
              className="sm:col-span-8 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
            />
            <select
              aria-label="Category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="sm:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
            >
              {HUB_CATEGORIES.filter((c) => c !== 'All').map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          {showCreateAdvanced && (
            <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  value={regionOrLocation}
                  onChange={(e) => setRegionOrLocation(e.target.value)}
                  maxLength={80}
                  placeholder="City, island, or region"
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                />

                {createKind === 'groups' ? (
                  <select
                    value={groupVisibility}
                    onChange={(e) => setGroupVisibility(e.target.value as 'public' | 'private')}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                  >
                    <option value="public">Public Group (Open Discovery)</option>
                    <option value="private">Private Group (Members Only)</option>
                  </select>
                ) : (
                  <select
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[40px]"
                  >
                    {GLOBAL_COUNTRIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                )}

                <div className="relative">
                  <Hash className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={tagsInput}
                    onChange={(e) => setTagsInput(e.target.value)}
                    placeholder="Tags (travel, food)"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 py-2 text-xs min-h-[40px]"
                  />
                </div>
              </div>

              {createKind === 'pages' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={pageHandle}
                    onChange={(e) => setPageHandle(e.target.value)}
                    maxLength={36}
                    placeholder="Page handle (e.g., kyoto_arts)"
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
                  />
                  <input
                    type="text"
                    value={pageTagline}
                    onChange={(e) => setPageTagline(e.target.value)}
                    maxLength={140}
                    placeholder="Short headline or tagline"
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Cover:</span>
                {SHOP_BANNER_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setCoverUrl(preset.url)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
                      coverUrl === preset.url
                        ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold cursor-pointer">
                  <ImagePlus className="w-3.5 h-3.5 text-teal-600" />
                  <span>{uploadingCreateCover ? 'Optimizing...' : 'Upload Photo'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleCoverUpload(e, 'create')}
                  />
                </label>
              </div>

              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={500}
                placeholder="Optional description or rules..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          )}

          {createError && (
            <p className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
              {createError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowCreateAdvanced((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-teal-500 min-h-[38px]"
            >
              <Settings2 className="w-3.5 h-3.5 text-teal-600" />
              <span>{showCreateAdvanced ? 'Fewer Details' : 'Add Description, Cover & Rules'}</span>
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 min-h-[38px]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || name.trim().length < 2}
                className="px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-50 min-h-[38px]"
              >
                {submitting ? 'Creating...' : `Create ${createKind === 'groups' ? 'Group' : 'Page'}`}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Search, Category, Country, Sort Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
        <div className="sm:col-span-5 relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search pages, groups, cities, #tags..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-8 pr-3 py-2 text-xs min-h-[40px]"
          />
        </div>
        <select
          aria-label="Filter hubs by category"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="sm:col-span-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs min-h-[40px]"
        >
          {HUB_CATEGORIES.map((c) => (
            <option key={c} value={c}>{c === 'All' ? 'All Categories' : c}</option>
          ))}
        </select>
        <select
          aria-label="Filter hubs by region"
          value={countryFilter}
          onChange={(e) => setCountryFilter(e.target.value)}
          className="sm:col-span-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs min-h-[40px]"
        >
          <option value="All">All Regions</option>
          {GLOBAL_COUNTRIES.filter((c) => c !== 'Global').map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <select
          aria-label="Sort hubs"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'popular' | 'most_posts' | 'newest')}
          className="sm:col-span-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs min-h-[40px]"
        >
          <option value="popular">Popular</option>
          <option value="most_posts">Most Active</option>
          <option value="newest">Newest</option>
        </select>
      </div>

      {allowCommunityAds && communityAds.length > 0 && (
        <SponsoredAdCard
          ad={communityAds[0]}
          variant="banner"
          onImpression={onAdImpression}
          onCtaClick={(clicked) => onAdCtaClick?.(clicked)}
          onVisitAdvertiser={onVisitAdvertiser}
          onOpenAdsStudio={onOpenAdsStudio}
        />
      )}

      {/* Groups Section (shown in 'groups' or 'my_hubs') */}
      {(activeTab === 'groups' || activeTab === 'my_hubs') && (
        <div className="space-y-3">
          {activeTab === 'my_hubs' && (
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              My Groups ({filteredGroups.length})
            </h3>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredGroups.length === 0 ? (
              <div className="md:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-2.5">
                <Users className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {activeTab === 'my_hubs' ? 'You have not joined or created any groups yet' : 'No matching groups found'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Start a community group for your city, island, or global interest.
                </p>
                {(searchQuery || categoryFilter !== 'All' || countryFilter !== 'All') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setCategoryFilter('All');
                      setCountryFilter('All');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-teal-600 dark:text-teal-400 hover:border-teal-500"
                  >
                    Clear search &amp; filters
                  </button>
                )}
              </div>
            ) : (
              filteredGroups.map((group) => {
                const joined = joinedGroupIds.includes(group.id);
                const isOwner = profile?.uid === group.ownerId;
                const pinned = isHubPinned('group', group.id);
                return (
                  <motion.div
                    key={group.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    whileHover={{ y: -2 }}
                    transition={{ duration: 0.16 }}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedHub({ kind: 'group', id: group.id });
                        setHubSubTab('feed');
                      }}
                      className="relative block w-full text-left group"
                    >
                      <img
                        src={group.coverUrl || HERO_ASSET_PATHS.islandGroup}
                        alt={group.name}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          e.currentTarget.onerror = null;
                          e.currentTarget.src = HERO_ASSET_PATHS.islandGroup;
                        }}
                        className="w-full h-36 object-cover group-hover:opacity-95 transition-opacity"
                      />
                    </button>
                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedHub({ kind: 'group', id: group.id });
                              setHubSubTab('feed');
                            }}
                            className="text-sm font-bold text-slate-900 dark:text-slate-100 hover:underline text-left truncate"
                          >
                            {group.name}
                          </button>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => togglePinHub('group', group.id)}
                              aria-label={pinned ? 'Unpin group' : 'Pin group'}
                              className={`p-1 rounded ${
                                pinned ? 'text-teal-600' : 'text-slate-400 hover:text-slate-700'
                              }`}
                            >
                              <Pin className="w-3.5 h-3.5" />
                            </button>
                            {group.visibility === 'private' ? (
                              <Lock className="w-3.5 h-3.5 text-amber-600" />
                            ) : (
                              <Globe className="w-3.5 h-3.5 text-teal-600" />
                            )}
                          </div>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                          {group.category || 'Community'} · {group.region} · {group.membersCount} members
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed line-clamp-2">
                          {group.description}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedHub({ kind: 'group', id: group.id });
                            setHubSubTab('feed');
                          }}
                          className="flex-1 py-2 px-3 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 min-h-[40px]"
                        >
                          Open Hub
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleJoinGroup(group)}
                          className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors min-h-[40px] flex items-center justify-center gap-1.5 ${
                            isOwner
                              ? 'border border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300'
                              : joined
                              ? 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                              : 'bg-slate-900 dark:bg-slate-800 text-white'
                          }`}
                        >
                          {isOwner ? (
                            <Shield className="w-3.5 h-3.5" />
                          ) : joined ? (
                            <Check className="w-3.5 h-3.5 text-teal-600" />
                          ) : (
                            <Users className="w-3.5 h-3.5" />
                          )}
                          <span>{isOwner ? 'Owner' : joined ? 'Joined' : 'Join'}</span>
                        </button>
                      </div>
                    </div>
                  </motion.div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Pages Section (shown in 'pages' or 'my_hubs') */}
      {(activeTab === 'pages' || activeTab === 'my_hubs') && (
        <div className="space-y-3">
          {activeTab === 'my_hubs' && (
            <h3 className="text-sm font-bold text-slate-900 dark:text-white pt-2">
              My Official Pages ({filteredPages.length})
            </h3>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredPages.length === 0 ? (
              <div className="md:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
                <Building2 className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {activeTab === 'my_hubs' ? 'You do not manage or follow any pages yet' : 'No matching pages found'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Launch an official page for your publication, island council, or creator studio.
                </p>
              </div>
            ) : (
              filteredPages.map((page) => {
                const following = followedPageIds.includes(page.id);
                const isOwner = profile?.uid === page.ownerId;
                const pinned = isHubPinned('page', page.id);
                return (
                  <motion.div
                    key={page.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    whileHover={{ y: -2 }}
                    transition={{ duration: 0.16 }}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedHub({ kind: 'page', id: page.id });
                        setHubSubTab('feed');
                      }}
                      className="block w-full text-left"
                    >
                      <img
                        src={page.coverUrl || HERO_ASSET_PATHS.urbanCreators}
                        alt={page.name}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          e.currentTarget.onerror = null;
                          e.currentTarget.src = HERO_ASSET_PATHS.urbanCreators;
                        }}
                        className="w-full h-36 object-cover"
                      />
                    </button>
                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedHub({ kind: 'page', id: page.id });
                              setHubSubTab('feed');
                            }}
                            className="text-sm font-bold text-slate-900 dark:text-slate-100 hover:underline text-left truncate"
                          >
                            {page.name}
                          </button>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => togglePinHub('page', page.id)}
                              aria-label={pinned ? 'Unpin page' : 'Pin page'}
                              className={`p-1 rounded ${
                                pinned ? 'text-teal-600' : 'text-slate-400 hover:text-slate-700'
                              }`}
                            >
                              <Pin className="w-3.5 h-3.5" />
                            </button>
                            {isOwner && <ShieldCheck className="w-3.5 h-3.5 text-amber-500" />}
                          </div>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                          {page.handle ? `@${page.handle} · ` : ''}
                          {page.category} · {page.locationName}, {page.country} · {page.followersCount} followers
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed line-clamp-2">
                          {page.tagline || page.description}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedHub({ kind: 'page', id: page.id });
                            setHubSubTab('feed');
                          }}
                          className="flex-1 py-2 px-3 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 min-h-[40px]"
                        >
                          Open Page
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleFollowPage(page)}
                          className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors min-h-[40px] flex items-center justify-center gap-1.5 ${
                            following
                              ? 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                              : 'bg-slate-900 dark:bg-slate-800 text-white'
                          }`}
                        >
                          {following && <Check className="w-3.5 h-3.5 text-teal-600 dark:text-white" />}
                          <span>{following ? 'Following' : 'Follow'}</span>
                        </button>
                      </div>
                    </div>
                  </motion.div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
