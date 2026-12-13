import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  ImagePlus,
  Megaphone,
  Pause,
  Play,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Type,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  increment,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { compressImageToDataUrl, isSafeHttpUrl } from '../lib/imageUtils';
import { formatCompactTime } from '../lib/presence';
import {
  AdvertisementItem,
  PublicProfile,
  StatusStoryItem,
  VALIDATION_LIMITS,
} from '../types/sharekaroo';
import { HERO_ASSET_PATHS, SHOP_BANNER_PRESETS } from '../data/globalLocations';

interface StatusStoriesStripProps {
  profile: PublicProfile | null;
  stories: StatusStoryItem[];
  sponsoredStatusAds: AdvertisementItem[];
  allowStatusAds: boolean;
  allowVideoAds: boolean;
  isOnline: boolean;
  nowMs: number;
  onRequireAuth: () => void;
  onAdImpression?: (ad: AdvertisementItem) => void;
  onAdCtaClick: (ad: AdvertisementItem) => void;
  onOpenAdsStudio?: () => void;
}

type UnifiedStorySlide =
  | {
      kind: 'story';
      id: string;
      title: string;
      authorName: string;
      authorUsername: string;
      authorAvatar: string;
      authorVerified: boolean;
      mediaType: 'image' | 'video' | 'text';
      mediaUrl?: string;
      videoUrl?: string;
      caption?: string;
      bgGradient?: string;
      isSponsored: boolean;
      offerCode?: string;
      ctaLabel?: string;
      ctaUrl?: string;
      rawStory: StatusStoryItem;
    }
  | {
      kind: 'ad';
      id: string;
      title: string;
      authorName: string;
      authorUsername: string;
      authorAvatar: string;
      authorVerified: boolean;
      mediaType: 'image' | 'video';
      mediaUrl?: string;
      videoUrl?: string;
      caption?: string;
      isSponsored: true;
      offerCode?: string;
      ctaLabel: string;
      rawAd: AdvertisementItem;
    };

const GRADIENT_PRESETS = [
  { id: 'teal-slate', label: 'Ocean Slate', className: 'from-slate-900 via-teal-900 to-slate-900' },
  { id: 'amber-dusk', label: 'Golden Offer', className: 'from-slate-900 via-amber-800 to-slate-950' },
  { id: 'emerald-night', label: 'Emerald Night', className: 'from-emerald-950 via-teal-800 to-slate-900' },
  { id: 'indigo-horizon', label: 'Global Horizon', className: 'from-indigo-950 via-slate-900 to-teal-900' },
];

const QUICK_STATUS_IDEAS = [
  { label: '☕ Free to chat', text: 'Free to chat right now — send me a message!', gradientIndex: 0 },
  { label: '📍 Exploring nearby', text: 'Out exploring today — drop local recommendations!', gradientIndex: 2 },
  { label: '🛍️ New shop update', text: 'Just updated my shop & listings — take a look!', gradientIndex: 1 },
  { label: '🎉 Good news', text: 'Celebrating a great milestone today!', gradientIndex: 3 },
];

export const StatusStoriesStrip: React.FC<StatusStoriesStripProps> = ({
  profile,
  stories,
  sponsoredStatusAds,
  allowStatusAds,
  allowVideoAds,
  isOnline,
  nowMs,
  onRequireAuth,
  onAdImpression,
  onAdCtaClick,
  onOpenAdsStudio,
}) => {
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [viewerPaused, setViewerPaused] = useState(false);
  const [slideProgress, setSlideProgress] = useState(0);
  const [confirmDeleteStoryId, setConfirmDeleteStoryId] = useState<string | null>(null);
  const [muted, setMuted] = useState(true);
  const [copiedCode, setCopiedCode] = useState(false);
  const [storyVideoError, setStoryVideoError] = useState(false);

  // Create Status Modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [mediaType, setMediaType] = useState<'image' | 'video' | 'text'>('image');
  const [caption, setCaption] = useState('');
  const [mediaUrl, setMediaUrl] = useState<string>(SHOP_BANNER_PRESETS[0].url);
  const [videoUrl, setVideoUrl] = useState('');
  const [bgGradient, setBgGradient] = useState(GRADIENT_PRESETS[0].className);
  const [isSponsored, setIsSponsored] = useState(false);
  const [offerCode, setOfferCode] = useState('');
  const [ctaLabel, setCtaLabel] = useState('');
  const [ctaUrl, setCtaUrl] = useState('');
  const [uploadingImg, setUploadingImg] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const viewedStoriesRef = useRef<Set<string>>(new Set());

  const slides = useMemo<UnifiedStorySlide[]>(() => {
    const activeUserStories: UnifiedStorySlide[] = stories
      .filter((s) => {
        if (s.expiresAtMs <= nowMs) return false;
        if (s.isSponsored && !allowStatusAds) return false;
        if (s.mediaType === 'video' && !allowVideoAds) return false;
        return true;
      })
      .map((s) => ({
        kind: 'story',
        id: s.id,
        title: s.authorName,
        authorName: s.authorName,
        authorUsername: s.authorUsername,
        authorAvatar: s.authorAvatar || HERO_ASSET_PATHS.explorerAvatar,
        authorVerified: s.authorVerified,
        mediaType: s.mediaType,
        mediaUrl: s.mediaUrl,
        videoUrl: s.videoUrl,
        caption: s.caption,
        bgGradient: s.bgGradient,
        isSponsored: s.isSponsored,
        offerCode: s.offerCode,
        ctaLabel: s.ctaLabel,
        ctaUrl: s.ctaUrl,
        rawStory: s,
      }));

    const adSlides: UnifiedStorySlide[] = allowStatusAds
      ? sponsoredStatusAds
          .filter((ad) => allowVideoAds || ad.mediaType !== 'video')
          .map((ad) => ({
            kind: 'ad',
            id: `ad_${ad.id}`,
            title: ad.title,
            authorName: ad.ownerName,
            authorUsername: ad.ownerUsername,
            authorAvatar: ad.ownerAvatar || HERO_ASSET_PATHS.explorerAvatar,
            authorVerified: ad.ownerVerified,
            mediaType: ad.mediaType,
            mediaUrl: ad.mediaUrl || SHOP_BANNER_PRESETS[1].url,
            videoUrl: ad.videoUrl,
            caption: ad.tagline ? `${ad.title} — ${ad.tagline}` : ad.title,
            isSponsored: true,
            offerCode: ad.offerCode,
            ctaLabel: ad.ctaLabel,
            rawAd: ad,
          }))
      : [];

    // Interleave sponsored campaign statuses subtly alongside community stories
    const merged: UnifiedStorySlide[] = [];
    let adIdx = 0;
    if (activeUserStories.length === 0) {
      return adSlides;
    }
    activeUserStories.forEach((story, idx) => {
      merged.push(story);
      if ((idx + 1) % 3 === 0 && adIdx < adSlides.length) {
        merged.push(adSlides[adIdx]);
        adIdx += 1;
      }
    });
    while (adIdx < adSlides.length) {
      merged.push(adSlides[adIdx]);
      adIdx += 1;
    }
    return merged;
  }, [stories, sponsoredStatusAds, allowStatusAds, allowVideoAds, nowMs]);

  const activeSlide =
    viewerIndex !== null && viewerIndex >= 0 && viewerIndex < slides.length
      ? slides[viewerIndex]
      : null;

  const openViewerAt = useCallback(
    (idx: number) => {
      setStoryVideoError(false);
      setConfirmDeleteStoryId(null);
      setViewerPaused(false);
      setSlideProgress(0);
      setViewerIndex(idx);
      const slide = slides[idx];
      if (!slide) return;
      if (slide.kind === 'ad') {
        onAdImpression?.(slide.rawAd);
      } else if (profile && isOnline && !viewedStoriesRef.current.has(slide.id)) {
        viewedStoriesRef.current.add(slide.id);
        updateDoc(doc(db, 'statusStories', slide.rawStory.id), {
          viewsCount: increment(1),
        }).catch(() => {});
      }
    },
    [slides, onAdImpression, profile, isOnline]
  );

  const openQuickCreator = (mode: 'image' | 'video' | 'text') => {
    if (!profile) {
      onRequireAuth();
      return;
    }
    setMediaType(mode);
    setErrorMsg(null);
    setCreateOpen(true);
  };

  // Auto-advance timer for photo & text statuses + keyboard navigation
  useEffect(() => {
    if (viewerIndex === null || !activeSlide || viewerPaused || activeSlide.mediaType === 'video') {
      return;
    }
    const interval = window.setInterval(() => {
      setSlideProgress((prev) => {
        if (prev >= 100) {
          if (viewerIndex < slides.length - 1) {
            openViewerAt(viewerIndex + 1);
          } else {
            setViewerIndex(null);
          }
          return 0;
        }
        return prev + 2;
      });
    }, 120);
    return () => window.clearInterval(interval);
  }, [viewerIndex, activeSlide, viewerPaused, slides.length, openViewerAt]);

  useEffect(() => {
    if (viewerIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setViewerIndex(null);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (viewerIndex < slides.length - 1) openViewerAt(viewerIndex + 1);
        else setViewerIndex(null);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (viewerIndex > 0) openViewerAt(viewerIndex - 1);
      } else if (e.key === ' ') {
        e.preventDefault();
        setViewerPaused((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [viewerIndex, slides.length, openViewerAt]);

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingImg(true);
    setErrorMsg(null);
    try {
      const compressed = await compressImageToDataUrl(file, 720, 0.72);
      if (compressed.length > 65536) {
        setErrorMsg('Compressed image is still too large. Please select a smaller image.');
        return;
      }
      setMediaUrl(compressed);
    } catch {
      setErrorMsg('Unable to read image. Choose a PNG or JPG file.');
    } finally {
      setUploadingImg(false);
    }
  };

  const handlePublishStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) {
      onRequireAuth();
      return;
    }
    if (!isOnline) {
      setErrorMsg('Internet connection required to publish a status.');
      return;
    }

    const cleanCaption = caption.trim();
    if (mediaType === 'text' && cleanCaption.length < 2) {
      setErrorMsg('Please enter status text to share.');
      return;
    }
    if (mediaType === 'video' && !isSafeHttpUrl(videoUrl)) {
      setErrorMsg('Please enter a valid https:// video link (MP4/WebM) for video status.');
      return;
    }
    if (ctaUrl.trim() && !isSafeHttpUrl(ctaUrl)) {
      setErrorMsg('Optional CTA link must start with https:// or http://.');
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      const storyRef = doc(collection(db, 'statusStories'));
      await setDoc(storyRef, {
        authorId: profile.uid,
        authorUsername: profile.username,
        authorName: profile.displayName.slice(0, 64),
        authorAvatar: profile.avatarUrl || '',
        authorVerified: profile.verifiedIdentity,
        mediaType,
        ...(cleanCaption ? { caption: cleanCaption.slice(0, VALIDATION_LIMITS.STORY_CAPTION_MAX) } : {}),
        ...(mediaType !== 'text' && mediaUrl ? { mediaUrl } : {}),
        ...(mediaType === 'video' && videoUrl.trim() ? { videoUrl: videoUrl.trim().slice(0, 512) } : {}),
        ...(mediaType === 'text' ? { bgGradient } : {}),
        isSponsored: Boolean(isSponsored && allowStatusAds),
        ...(isSponsored && offerCode.trim()
          ? { offerCode: offerCode.trim().toUpperCase().slice(0, VALIDATION_LIMITS.OFFER_CODE_MAX) }
          : {}),
        ...(isSponsored && ctaLabel.trim()
          ? { ctaLabel: ctaLabel.trim().slice(0, VALIDATION_LIMITS.CTA_LABEL_MAX) }
          : {}),
        ...(isSponsored && ctaUrl.trim() ? { ctaUrl: ctaUrl.trim().slice(0, 512) } : {}),
        visibility: 'public',
        viewsCount: 0,
        expiresAtMs: Date.now() + 24 * 60 * 60 * 1000,
        createdAt: serverTimestamp(),
      });
      setCaption('');
      setVideoUrl('');
      setOfferCode('');
      setCtaLabel('');
      setCtaUrl('');
      setIsSponsored(false);
      setCreateOpen(false);
    } catch (err) {
      setErrorMsg('Could not publish status right now.');
      handleFirestoreError(err, OperationType.CREATE, 'statusStories');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteOwnStory = async (storyId: string) => {
    if (!profile || !isOnline) return;
    try {
      await deleteDoc(doc(db, 'statusStories', storyId));
      setViewerIndex(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `statusStories/${storyId}`);
    }
  };

  return (
    <>
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-bold text-slate-900 dark:text-slate-100">
              Status &amp; 24h Stories
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {allowStatusAds
                ? 'Share a quick photo or text note in 1 tap · Tap any story to watch'
                : '24-hour member status stories · Tap any card to view'}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => openQuickCreator('text')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px] font-semibold text-slate-800 dark:text-slate-200 hover:border-teal-500 whitespace-nowrap min-h-[34px]"
            >
              <Type className="w-3 h-3 text-teal-600 dark:text-teal-400" />
              <span>Quick Note</span>
            </button>
            <button
              type="button"
              onClick={() => openQuickCreator('image')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-teal-600 text-white text-[11px] font-semibold hover:bg-teal-700 whitespace-nowrap min-h-[34px]"
            >
              <ImagePlus className="w-3 h-3" />
              <span>Photo Status</span>
            </button>
            {onOpenAdsStudio && (
              <button
                type="button"
                onClick={onOpenAdsStudio}
                className="hidden sm:inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold text-teal-600 dark:text-teal-400 hover:underline whitespace-nowrap shrink-0"
              >
                <Megaphone className="w-3.5 h-3.5" />
                <span>Promo</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex items-start gap-3 overflow-x-auto pb-1 no-scrollbar">
          {/* Add Status Trigger */}
          <button
            type="button"
            onClick={() => openQuickCreator('image')}
            className="flex flex-col items-center gap-1.5 w-20 shrink-0 group"
          >
            <div className="w-16 h-16 rounded-2xl border-2 border-dashed border-teal-500/70 bg-teal-50/60 dark:bg-teal-950/30 flex items-center justify-center group-hover:bg-teal-100/70 dark:group-hover:bg-teal-900/40 transition-colors">
              <Plus className="w-5 h-5 text-teal-600 dark:text-teal-400" />
            </div>
            <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 truncate w-full text-center">
              Add Status
            </span>
          </button>

          {slides.map((slide, idx) => {
            const isMine = slide.kind === 'story' && profile?.uid === slide.rawStory.authorId;
            return (
              <button
                key={slide.id}
                type="button"
                onClick={() => openViewerAt(idx)}
                className="flex flex-col items-center gap-1.5 w-20 shrink-0 group"
              >
                <div
                  className={`relative w-16 h-16 rounded-2xl p-0.5 ${
                    slide.isSponsored
                      ? 'bg-gradient-to-tr from-amber-500 via-teal-500 to-slate-900'
                      : isMine
                      ? 'bg-gradient-to-tr from-indigo-500 via-teal-500 to-emerald-400'
                      : 'bg-gradient-to-tr from-teal-500 to-emerald-400'
                  }`}
                >
                  <div className="w-full h-full rounded-[14px] overflow-hidden bg-slate-900 relative flex items-center justify-center">
                    {slide.mediaType === 'text' ? (
                      <div
                        className={`w-full h-full bg-gradient-to-br ${
                          slide.bgGradient || GRADIENT_PRESETS[0].className
                        } flex items-center justify-center p-1.5 text-center`}
                      >
                        <span className="text-[9px] font-semibold text-white line-clamp-3 leading-tight">
                          {slide.caption}
                        </span>
                      </div>
                    ) : (
                      <img
                        src={slide.mediaUrl || slide.authorAvatar}
                        alt={slide.title}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          e.currentTarget.onerror = null;
                          e.currentTarget.src = HERO_ASSET_PATHS.explorerAvatar;
                        }}
                        className="w-full h-full object-cover"
                      />
                    )}
                    {slide.mediaType === 'video' && (
                      <span className="absolute bottom-1 right-1 w-5 h-5 rounded-full bg-slate-950/80 text-white flex items-center justify-center">
                        <Play className="w-2.5 h-2.5 fill-current ml-0.5" />
                      </span>
                    )}
                  </div>
                </div>

                <span className="text-[11px] font-medium text-slate-700 dark:text-slate-200 truncate w-full text-center group-hover:underline">
                  {slide.isSponsored
                    ? `Ad · ${slide.authorName}`
                    : isMine
                    ? 'Your Status'
                    : slide.authorName}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Fullscreen Story / Video Ad Lightbox Viewer */}
      <AnimatePresence>
        {activeSlide && viewerIndex !== null && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <div className="relative w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 overflow-hidden shadow-2xl">
              {/* Top Progress Bars & Header */}
              <div className="p-3.5 space-y-2.5 bg-gradient-to-b from-slate-950/90 to-slate-900/60">
                <div className="flex items-center gap-1">
                  {slides.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => openViewerAt(idx)}
                      aria-label={`Jump to status ${idx + 1}`}
                      className="h-1.5 flex-1 rounded-full bg-slate-700 overflow-hidden"
                    >
                      <div
                        className="h-full bg-teal-400 transition-[width] duration-100"
                        style={{
                          width:
                            idx < viewerIndex
                              ? '100%'
                              : idx === viewerIndex
                              ? activeSlide.mediaType === 'video'
                                ? '100%'
                                : `${slideProgress}%`
                              : '0%',
                        }}
                      />
                    </button>
                  ))}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={activeSlide.authorAvatar}
                      alt={activeSlide.authorName}
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        e.currentTarget.onerror = null;
                        e.currentTarget.src = HERO_ASSET_PATHS.explorerAvatar;
                      }}
                      className="w-8 h-8 rounded-full object-cover border border-slate-700 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1">
                        <p className="text-xs font-bold text-white truncate">
                          {activeSlide.authorName}
                        </p>
                        {activeSlide.authorVerified && (
                          <ShieldCheck className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                        )}
                      </div>
                      <p className="text-[11px] text-slate-300 truncate">
                        {activeSlide.isSponsored ? 'Sponsored Status' : `@${activeSlide.authorUsername}`}
                        {activeSlide.kind === 'story' && activeSlide.rawStory.createdAt != null && (
                          <> · {formatCompactTime(activeSlide.rawStory.createdAt)} · {activeSlide.rawStory.viewsCount} views</>
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {activeSlide.mediaType !== 'video' && (
                      <button
                        type="button"
                        onClick={() => setViewerPaused((p) => !p)}
                        aria-label={viewerPaused ? 'Resume status timer' : 'Pause status timer'}
                        className="p-1.5 rounded-lg text-slate-300 hover:text-white"
                      >
                        {viewerPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                      </button>
                    )}
                    {activeSlide.kind === 'story' &&
                      profile?.uid === activeSlide.rawStory.authorId && (
                        confirmDeleteStoryId === activeSlide.rawStory.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteOwnStory(activeSlide.rawStory.id)}
                              className="px-2 py-1 rounded bg-rose-600 text-white text-[11px] font-semibold"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteStoryId(null)}
                              className="px-1.5 py-1 rounded bg-slate-800 text-slate-200 text-[11px]"
                            >
                              Keep
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setViewerPaused(true);
                              setConfirmDeleteStoryId(activeSlide.rawStory.id);
                            }}
                            aria-label="Delete your status"
                            className="p-1.5 rounded-lg text-slate-300 hover:text-rose-400"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )
                      )}
                    <button
                      type="button"
                      onClick={() => setViewerIndex(null)}
                      aria-label="Close status viewer"
                      className="p-1.5 rounded-lg text-slate-300 hover:text-white"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Media Stage */}
              <div className="relative h-80 sm:h-96 bg-slate-950 flex items-center justify-center select-none">
                {activeSlide.mediaType === 'video' && isSafeHttpUrl(activeSlide.videoUrl) && !storyVideoError ? (
                  <>
                    <video
                      key={activeSlide.id}
                      src={activeSlide.videoUrl}
                      poster={activeSlide.mediaUrl}
                      controls
                      autoPlay
                      playsInline
                      muted={muted}
                      onError={() => setStoryVideoError(true)}
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setMuted((m) => !m)}
                      aria-label={muted ? 'Unmute status video' : 'Mute status video'}
                      className="absolute top-3 right-3 p-2 rounded-lg bg-slate-950/75 text-white"
                    >
                      {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                    </button>
                  </>
                ) : activeSlide.mediaType === 'video' && storyVideoError ? (
                  <div className="w-full h-full bg-slate-900 flex flex-col items-center justify-center p-6 text-center gap-2">
                    <Video className="w-8 h-8 text-teal-400" />
                    <p className="text-xs font-semibold text-white">
                      Video stream unavailable in this browser
                    </p>
                    <p className="text-[11px] text-slate-400 max-w-xs">
                      {activeSlide.caption || activeSlide.title}
                    </p>
                  </div>
                ) : activeSlide.mediaType === 'text' ? (
                  <div
                    className={`w-full h-full bg-gradient-to-br ${
                      activeSlide.bgGradient || GRADIENT_PRESETS[0].className
                    } flex items-center justify-center p-8 text-center`}
                  >
                    <p className="text-lg font-bold text-white leading-relaxed">
                      {activeSlide.caption}
                    </p>
                  </div>
                ) : (
                  <img
                    src={activeSlide.mediaUrl || HERO_ASSET_PATHS.heroBanner}
                    alt={activeSlide.title}
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = HERO_ASSET_PATHS.heroBanner;
                    }}
                    className="w-full h-full object-cover"
                  />
                )}

                {/* Wide edge tap zones for 1-handed mobile / touch browsing */}
                {activeSlide.mediaType !== 'video' && viewerIndex > 0 && (
                  <button
                    type="button"
                    onClick={() => openViewerAt(viewerIndex - 1)}
                    aria-label="Tap left for previous status"
                    className="absolute inset-y-0 left-0 w-1/4 cursor-pointer"
                  />
                )}
                {activeSlide.mediaType !== 'video' && (
                  <button
                    type="button"
                    onClick={() =>
                      viewerIndex < slides.length - 1 ? openViewerAt(viewerIndex + 1) : setViewerIndex(null)
                    }
                    aria-label="Tap right for next status"
                    className="absolute inset-y-0 right-0 w-1/4 cursor-pointer"
                  />
                )}

                {viewerIndex > 0 && (
                  <button
                    type="button"
                    onClick={() => openViewerAt(viewerIndex - 1)}
                    aria-label="Previous status"
                    className="absolute left-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-slate-950/70 text-white hover:bg-slate-900 z-10"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                )}
                {viewerIndex < slides.length - 1 && (
                  <button
                    type="button"
                    onClick={() => openViewerAt(viewerIndex + 1)}
                    aria-label="Next status"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-slate-950/70 text-white hover:bg-slate-900 z-10"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                )}
              </div>

              {/* Caption & Offer CTA Footer */}
              <div className="p-4 space-y-3 bg-slate-900 border-t border-slate-800">
                {activeSlide.caption && activeSlide.mediaType !== 'text' && (
                  <p className="text-xs text-slate-200 leading-relaxed">
                    {activeSlide.caption}
                  </p>
                )}

                {(activeSlide.offerCode || activeSlide.ctaLabel) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    {activeSlide.offerCode ? (
                      <button
                        type="button"
                        onClick={() => {
                          if (activeSlide.offerCode && navigator.clipboard) {
                            navigator.clipboard.writeText(activeSlide.offerCode).catch(() => {});
                            setCopiedCode(true);
                            window.setTimeout(() => setCopiedCode(false), 1800);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-amber-300 hover:underline"
                      >
                        {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedCode ? `Copied ${activeSlide.offerCode}` : `Code: ${activeSlide.offerCode}`}</span>
                      </button>
                    ) : (
                      <span />
                    )}

                    {activeSlide.kind === 'ad' ? (
                      activeSlide.rawAd.ctaActionType === 'external' && isSafeHttpUrl(activeSlide.rawAd.ctaUrl) ? (
                        <a
                          href={activeSlide.rawAd.ctaUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => {
                            setViewerIndex(null);
                            onAdCtaClick(activeSlide.rawAd);
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-500"
                        >
                          <span>{activeSlide.ctaLabel}</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setViewerIndex(null);
                            onAdCtaClick(activeSlide.rawAd);
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-500"
                        >
                          <span>{activeSlide.ctaLabel}</span>
                        </button>
                      )
                    ) : activeSlide.ctaUrl && isSafeHttpUrl(activeSlide.ctaUrl) ? (
                      <a
                        href={activeSlide.ctaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-500"
                      >
                        <span>{activeSlide.ctaLabel || 'Open Offer'}</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    ) : null}
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Publish New 24-Hour Status / Promotional Status Modal */}
      <AnimatePresence>
        {createOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Share 24-Hour Status or Promo Story
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Appears in the top status strip across Feed for 24 hours.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  aria-label="Close status creator"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handlePublishStatus} className="space-y-3.5">
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['image', 'Photo Status', ImagePlus],
                      ['video', 'Video Status', Video],
                      ['text', 'Text Card', Megaphone],
                    ] as const
                  ).map(([id, label, Icon]) => {
                    const disabled = id === 'video' && !allowVideoAds;
                    return (
                      <button
                        key={id}
                        type="button"
                        disabled={disabled}
                        onClick={() => setMediaType(id)}
                        className={`py-2 px-2 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40 ${
                          mediaType === id
                            ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300'
                            : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>

                {mediaType === 'text' ? (
                  <div className="space-y-2">
                    <div className="grid grid-cols-4 gap-2">
                      {GRADIENT_PRESETS.map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => setBgGradient(g.className)}
                          className={`h-8 rounded-lg bg-gradient-to-r ${g.className} border-2 ${
                            bgGradient === g.className ? 'border-teal-400' : 'border-transparent'
                          }`}
                          title={g.label}
                        />
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {mediaType === 'video' && (
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Promotional Video URL (https:// MP4 / WebM)
                        </label>
                        <input
                          type="url"
                          value={videoUrl}
                          onChange={(e) => setVideoUrl(e.target.value)}
                          placeholder="https://example.com/promo-video.mp4"
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                        />
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                        <ImagePlus className="w-3.5 h-3.5 text-teal-600" />
                        <span>{uploadingImg ? 'Compressing...' : 'Upload Poster / Photo'}</span>
                        <input type="file" accept="image/*" onChange={handleUploadImage} className="hidden" />
                      </label>
                      {SHOP_BANNER_PRESETS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => setMediaUrl(preset.url)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] border ${
                            mediaUrl === preset.url
                              ? 'border-teal-600 text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40'
                              : 'border-slate-200 dark:border-slate-800 text-slate-500'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>

                    {mediaUrl && (
                      <img
                        src={mediaUrl}
                        alt="Status preview"
                        className="w-full h-36 object-cover rounded-lg border border-slate-200 dark:border-slate-800"
                      />
                    )}
                  </div>
                )}

                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 mr-0.5">
                      <Sparkles className="w-3 h-3 text-teal-500" />
                      1-Tap Ideas:
                    </span>
                    {QUICK_STATUS_IDEAS.map((idea) => (
                      <button
                        key={idea.label}
                        type="button"
                        onClick={() => {
                          setCaption(idea.text);
                          setBgGradient(GRADIENT_PRESETS[idea.gradientIndex].className);
                        }}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-teal-500"
                      >
                        {idea.label}
                      </button>
                    ))}
                  </div>
                  <textarea
                    rows={2}
                    maxLength={VALIDATION_LIMITS.STORY_CAPTION_MAX}
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !saving) {
                        e.preventDefault();
                        handlePublishStatus(e as unknown as React.FormEvent);
                      }
                    }}
                    placeholder="Write your status update (or tap an idea above)..."
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>

                {allowStatusAds && (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 space-y-2.5">
                    <label className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100 cursor-pointer">
                      <span>Mark as Promotional Offer Status (Admin-enabled)</span>
                      <input
                        type="checkbox"
                        checked={isSponsored}
                        onChange={(e) => setIsSponsored(e.target.checked)}
                        className="rounded border-slate-300 text-teal-600"
                      />
                    </label>
                    {isSponsored && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          type="text"
                          value={offerCode}
                          onChange={(e) => setOfferCode(e.target.value)}
                          maxLength={VALIDATION_LIMITS.OFFER_CODE_MAX}
                          placeholder="Promo Code (e.g. SAVE20)"
                          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                        />
                        <input
                          type="text"
                          value={ctaLabel}
                          onChange={(e) => setCtaLabel(e.target.value)}
                          maxLength={VALIDATION_LIMITS.CTA_LABEL_MAX}
                          placeholder="Button (e.g. Claim Deal)"
                          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                        />
                        <input
                          type="url"
                          value={ctaUrl}
                          onChange={(e) => setCtaUrl(e.target.value)}
                          placeholder="https://offer-link..."
                          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                        />
                      </div>
                    )}
                  </div>
                )}

                {errorMsg && (
                  <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{errorMsg}</p>
                )}

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setCreateOpen(false)}
                    className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-50"
                  >
                    {saving ? 'Publishing...' : 'Publish Status'}
                  </button>
                </div>
              </form>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
