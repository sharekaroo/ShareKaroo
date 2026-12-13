import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Check,
  Copy,
  ExternalLink,
  Megaphone,
  Play,
  ShieldCheck,
  Tag,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AdvertisementItem, PublicProfile } from '../types/sharekaroo';
import { HERO_ASSET_PATHS, MARKET_ASSET_PATHS } from '../data/globalLocations';
import { isSafeHttpUrl } from '../lib/imageUtils';

interface SponsoredAdCardProps {
  ad: AdvertisementItem;
  variant?: 'feed' | 'profile' | 'banner' | 'sidebar';
  onImpression?: (ad: AdvertisementItem) => void;
  onCtaClick: (ad: AdvertisementItem) => void;
  onVisitAdvertiser?: (advertiser: PublicProfile) => void;
  onOpenAdsStudio?: () => void;
}

const PROMO_TYPE_LABELS: Record<AdvertisementItem['promoType'], string> = {
  service: 'Service',
  product: 'Product',
  offer: 'New Offer',
  video_ad: 'Video Ad',
  brand: 'Brand Spotlight',
};

const ROLE_LABELS: Record<AdvertisementItem['advertiserRole'], string> = {
  user: 'Member Promo',
  advertiser: 'Advertiser',
  publisher: 'Publisher',
  shop_owner: 'Shop Partner',
};

export const SponsoredAdCard: React.FC<SponsoredAdCardProps> = ({
  ad,
  variant = 'feed',
  onImpression,
  onCtaClick,
  onVisitAdvertiser,
  onOpenAdsStudio,
}) => {
  const [copiedCode, setCopiedCode] = useState(false);
  const [playingVideo, setPlayingVideo] = useState(false);
  const [muted, setMuted] = useState(true);
  const [mediaFailed, setMediaFailed] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);

  const hasValidVideo = ad.mediaType === 'video' && isSafeHttpUrl(ad.videoUrl) && !videoFailed;
  const posterImage = ad.mediaUrl || MARKET_ASSET_PATHS.heroArtisan;

  useEffect(() => {
    setPlayingVideo(false);
    setMediaFailed(false);
    setVideoFailed(false);
    onImpression?.(ad);
  }, [ad.id]);

  const handleCopyCode = () => {
    if (!ad.offerCode || !navigator.clipboard) return;
    navigator.clipboard.writeText(ad.offerCode).catch(() => {});
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 2000);
  };

  const buildAdvertiserProfile = (): PublicProfile => ({
    uid: ad.ownerId,
    username: ad.ownerUsername,
    displayName: ad.ownerName,
    bio: ad.tagline || ad.description.slice(0, 140),
    avatarUrl: ad.ownerAvatar || HERO_ASSET_PATHS.explorerAvatar,
    country: ad.country,
    cityOrVillage: ad.country,
    settlementType: ad.settlementType,
    language: 'en',
    verifiedIdentity: ad.ownerVerified,
    privacyLevel: 'public',
    followersCount: 0,
    followingCount: 0,
    postsCount: 0,
  });

  if (variant === 'sidebar') {
    return (
      <article className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="relative h-32 bg-slate-900">
          {hasValidVideo && playingVideo ? (
            <video
              src={ad.videoUrl}
              poster={posterImage}
              controls
              playsInline
              muted={muted}
              autoPlay
              onError={() => {
                setPlayingVideo(false);
                setVideoFailed(true);
              }}
              className="w-full h-full object-cover"
            />
          ) : !mediaFailed ? (
            <img
              src={posterImage}
              alt={ad.title}
              referrerPolicy="no-referrer"
              onError={() => setMediaFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-slate-800 via-teal-900 to-slate-900 flex items-center justify-center p-3 text-center">
              <p className="text-xs font-bold text-white line-clamp-2">{ad.title}</p>
            </div>
          )}
          {hasValidVideo && !playingVideo && (
            <button
              type="button"
              onClick={() => setPlayingVideo(true)}
              aria-label="Play video advertisement"
              className="absolute inset-0 bg-slate-950/35 hover:bg-slate-950/45 flex items-center justify-center transition-colors"
            >
              <span className="w-10 h-10 rounded-full bg-white/95 text-slate-900 flex items-center justify-center shadow-lg">
                <Play className="w-4 h-4 fill-current ml-0.5" />
              </span>
            </button>
          )}
        </div>

        <div className="p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-teal-600 dark:text-teal-400">
              Sponsored · {PROMO_TYPE_LABELS[ad.promoType]}
            </span>
            {onOpenAdsStudio && (
              <button
                type="button"
                onClick={onOpenAdsStudio}
                className="hover:underline text-[11px]"
              >
                Promote
              </button>
            )}
          </div>

          <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100 line-clamp-2">
            {ad.title}
          </h3>
          <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
            {ad.tagline || ad.description}
          </p>

          {(ad.discountLabel || ad.offerCode) && (
            <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-amber-700 dark:text-amber-300">
              <span className="truncate">{ad.discountLabel || 'Special Offer'}</span>
              {ad.offerCode && (
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="inline-flex items-center gap-1 font-semibold hover:underline shrink-0"
                >
                  {copiedCode ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{ad.offerCode}</span>
                </button>
              )}
            </div>
          )}

          {ad.ctaActionType === 'external' && isSafeHttpUrl(ad.ctaUrl) ? (
            <a
              href={ad.ctaUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onCtaClick(ad)}
              className="w-full py-2 px-3 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold hover:opacity-90 transition-opacity flex items-center justify-center gap-1.5"
            >
              <span>{ad.ctaLabel}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          ) : (
            <button
              type="button"
              onClick={() => onCtaClick(ad)}
              className="w-full py-2 px-3 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold hover:opacity-90 transition-opacity flex items-center justify-center gap-1.5"
            >
              <span>{ad.ctaLabel}</span>
            </button>
          )}
        </div>
      </article>
    );
  }

  if (variant === 'banner') {
    return (
      <article className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden grid grid-cols-1 sm:grid-cols-12">
        <div className="sm:col-span-4 relative min-h-[140px] bg-slate-900">
          {hasValidVideo && playingVideo ? (
            <video
              src={ad.videoUrl}
              poster={posterImage}
              controls
              playsInline
              muted={muted}
              autoPlay
              onError={() => {
                setPlayingVideo(false);
                setVideoFailed(true);
              }}
              className="w-full h-full max-h-48 object-cover"
            />
          ) : !mediaFailed ? (
            <img
              src={posterImage}
              alt={ad.title}
              referrerPolicy="no-referrer"
              onError={() => setMediaFailed(true)}
              className="w-full h-full max-h-48 object-cover"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-slate-800 via-teal-900 to-slate-900 flex items-center justify-center p-4 text-center">
              <Megaphone className="w-6 h-6 text-teal-300" />
            </div>
          )}
          {hasValidVideo && !playingVideo && (
            <button
              type="button"
              onClick={() => setPlayingVideo(true)}
              aria-label="Play promotional video"
              className="absolute inset-0 bg-slate-950/35 hover:bg-slate-950/45 flex items-center justify-center transition-colors"
            >
              <span className="w-11 h-11 rounded-full bg-white/95 text-slate-900 flex items-center justify-center shadow-lg">
                <Play className="w-5 h-5 fill-current ml-0.5" />
              </span>
            </button>
          )}
        </div>

        <div className="sm:col-span-8 p-4 flex flex-col justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span>
                <span className="font-semibold text-teal-600 dark:text-teal-400">Sponsored</span>
                {' · '}
                {ROLE_LABELS[ad.advertiserRole]}
                {' · '}
                {PROMO_TYPE_LABELS[ad.promoType]}
                {ad.discountLabel ? ` · ${ad.discountLabel}` : ''}
              </span>
              <span>{ad.country}</span>
            </div>

            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {ad.title}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
              {ad.description}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => onVisitAdvertiser?.(buildAdvertiserProfile())}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:underline"
              >
                <img
                  src={ad.ownerAvatar || HERO_ASSET_PATHS.explorerAvatar}
                  alt={ad.ownerName}
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    e.currentTarget.onerror = null;
                    e.currentTarget.src = HERO_ASSET_PATHS.explorerAvatar;
                  }}
                  className="w-5 h-5 rounded-full object-cover"
                />
                <span>{ad.ownerName}</span>
                {ad.ownerVerified && <ShieldCheck className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />}
              </button>

              {ad.offerCode && (
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="inline-flex items-center gap-1 text-[11px] font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-300 hover:underline"
                >
                  <Tag className="w-3 h-3" />
                  <span>{copiedCode ? `Copied ${ad.offerCode}` : `Code: ${ad.offerCode}`}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {onOpenAdsStudio && (
                <button
                  type="button"
                  onClick={onOpenAdsStudio}
                  className="text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  Publish Ad
                </button>
              )}
              {ad.ctaActionType === 'external' && isSafeHttpUrl(ad.ctaUrl) ? (
                <a
                  href={ad.ctaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onCtaClick(ad)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 transition-colors"
                >
                  <span>{ad.ctaLabel}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => onCtaClick(ad)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 transition-colors"
                >
                  <span>{ad.ctaLabel}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </article>
    );
  }

  return (
    <motion.article
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-3.5"
    >
      {/* Advertiser Header */}
      <div className="flex items-start justify-between gap-3">
        <button
          type="button"
          onClick={() => onVisitAdvertiser?.(buildAdvertiserProfile())}
          className="flex items-center gap-3 min-w-0 text-left group flex-1"
        >
          <img
            src={ad.ownerAvatar || HERO_ASSET_PATHS.explorerAvatar}
            alt={ad.ownerName}
            referrerPolicy="no-referrer"
            onError={(e) => {
              e.currentTarget.onerror = null;
              e.currentTarget.src = HERO_ASSET_PATHS.explorerAvatar;
            }}
            className="w-10 h-10 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate group-hover:underline">
                {ad.ownerName}
              </span>
              {ad.ownerVerified && (
                <ShieldCheck className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              <span className="font-semibold text-teal-600 dark:text-teal-400">Sponsored</span>
              {' · '}
              {ROLE_LABELS[ad.advertiserRole]}
              {' · '}
              {PROMO_TYPE_LABELS[ad.promoType]}
              {' · '}
              {ad.category}
              {' · '}
              {ad.country}
            </p>
          </div>
        </button>

        {onOpenAdsStudio && (
          <button
            type="button"
            onClick={onOpenAdsStudio}
            className="text-[11px] font-medium text-slate-400 hover:text-teal-600 dark:hover:text-teal-400 shrink-0"
          >
            Promote Here
          </button>
        )}
      </div>

      {/* Campaign Copy */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
            {ad.title}
          </h3>
          {ad.discountLabel && (
            <span className="text-xs font-mono font-bold text-amber-700 dark:text-amber-300 tabular-nums">
              {ad.discountLabel}
            </span>
          )}
        </div>
        {ad.tagline && (
          <p className="text-xs font-semibold text-teal-700 dark:text-teal-300">
            {ad.tagline}
          </p>
        )}
        <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
          {ad.description}
        </p>
      </div>

      {/* Creative Media (Video Player or Image Banner) */}
      {(hasValidVideo || ad.mediaUrl) && (
        <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-950">
          {hasValidVideo && playingVideo ? (
            <div className="relative">
              <video
                src={ad.videoUrl}
                poster={posterImage}
                controls
                playsInline
                muted={muted}
                autoPlay
                onError={() => {
                  setPlayingVideo(false);
                  setVideoFailed(true);
                }}
                className="w-full max-h-80 object-cover"
              />
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                aria-label={muted ? 'Unmute video ad' : 'Mute video ad'}
                className="absolute top-3 right-3 p-2 rounded-lg bg-slate-950/75 text-white hover:bg-slate-900"
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>
          ) : !mediaFailed ? (
            <div className="relative">
              <img
                src={posterImage}
                alt={ad.title}
                referrerPolicy="no-referrer"
                onError={() => setMediaFailed(true)}
                className="w-full max-h-80 object-cover"
              />
              {hasValidVideo && (
                <button
                  type="button"
                  onClick={() => setPlayingVideo(true)}
                  className="absolute inset-0 bg-slate-950/35 hover:bg-slate-950/45 flex flex-col items-center justify-center gap-2 transition-colors"
                >
                  <span className="w-14 h-14 rounded-full bg-white/95 text-slate-900 flex items-center justify-center shadow-xl">
                    <Play className="w-6 h-6 fill-current ml-0.5" />
                  </span>
                  <span className="text-xs font-semibold text-white bg-slate-950/75 px-3 py-1 rounded-lg">
                    Play Promotional Video
                  </span>
                </button>
              )}
            </div>
          ) : (
            <div className="h-40 bg-gradient-to-br from-slate-900 via-teal-900 to-slate-900 flex flex-col items-center justify-center p-4 text-center">
              <Megaphone className="w-7 h-7 text-teal-300 mb-1.5" />
              <p className="text-xs font-semibold text-white">{ad.title}</p>
            </div>
          )}
        </div>
      )}

      {/* Action Footer */}
      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
          {ad.offerCode && (
            <button
              type="button"
              onClick={handleCopyCode}
              className="inline-flex items-center gap-1.5 font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-300 hover:underline"
            >
              {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Tag className="w-3.5 h-3.5" />}
              <span>{copiedCode ? `Copied ${ad.offerCode}` : `Promo Code: ${ad.offerCode}`}</span>
            </button>
          )}
          <span className="tabular-nums font-mono text-[11px]">
            {ad.impressionsCount.toLocaleString()} views · {ad.clicksCount.toLocaleString()} clicks
          </span>
        </div>

        {ad.ctaActionType === 'external' && isSafeHttpUrl(ad.ctaUrl) ? (
          <a
            href={ad.ctaUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => onCtaClick(ad)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold hover:opacity-90 transition-opacity min-h-[40px]"
          >
            <span>{ad.ctaLabel}</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        ) : (
          <button
            type="button"
            onClick={() => onCtaClick(ad)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold hover:opacity-90 transition-opacity min-h-[40px]"
          >
            <span>{ad.ctaLabel}</span>
          </button>
        )}
      </div>
    </motion.article>
  );
};
