import React from 'react';
import {
  ProfileBackgroundSource,
  resolveProfileBackground,
} from '../data/profileBackgrounds';
import { IdentityProfileType } from '../types/sharekaroo';

interface ProfileBannerSurfaceProps {
  source?: ProfileBackgroundSource | null;
  fallbackType?: IdentityProfileType;
  alt: string;
  className?: string;
  scrimClassName?: string;
  children?: React.ReactNode;
}

export const ProfileBannerSurface: React.FC<ProfileBannerSurfaceProps> = ({
  source,
  fallbackType = 'personal',
  alt,
  className = 'h-28 sm:h-36',
  scrimClassName = 'bg-gradient-to-t from-black/75 via-black/30 to-black/10',
  children,
}) => {
  const resolved = resolveProfileBackground(source, fallbackType);

  return (
    <div className={`relative overflow-hidden ${resolved.gradientClass} ${className}`}>
      {resolved.patternStyle && (
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={resolved.patternStyle}
        />
      )}
      {resolved.imageUrl && (
        <img
          src={resolved.imageUrl}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.style.display = 'none';
          }}
          className="w-full h-full object-cover opacity-80"
        />
      )}
      <div aria-hidden="true" className={`absolute inset-0 pointer-events-none ${scrimClassName}`} />
      {children}
    </div>
  );
};
