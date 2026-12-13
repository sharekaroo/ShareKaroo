import React, { useState } from 'react';
import { Check, ImagePlus, Palette, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import {
  DEFAULT_BG_BY_TYPE,
  PROFILE_ACCENT_TINTS,
  PROFILE_BG_PRESETS,
  ProfileBackgroundSource,
  resolveProfileBackground,
} from '../data/profileBackgrounds';
import { compressImageToDataUrl } from '../lib/imageUtils';
import {
  IdentityProfileType,
  ProfileAccentTint,
  ProfileBackgroundMode,
  VALIDATION_LIMITS,
} from '../types/sharekaroo';

interface ProfileBackgroundPickerProps {
  value: ProfileBackgroundSource;
  fallbackType?: IdentityProfileType;
  previewTitle: string;
  previewSubtitle?: string;
  previewEmoji?: string;
  onChange: (next: ProfileBackgroundSource) => void;
}

const MODE_TABS: Array<{ id: ProfileBackgroundMode; label: string; emoji: string }> = [
  { id: 'preset', label: 'Curated Scenes', emoji: '🎨' },
  { id: 'pattern', label: 'Geometric Patterns', emoji: '🔷' },
  { id: 'image', label: 'Photo & Upload', emoji: '🖼️' },
];

export const ProfileBackgroundPicker: React.FC<ProfileBackgroundPickerProps> = ({
  value,
  fallbackType = 'personal',
  previewTitle,
  previewSubtitle,
  previewEmoji = '✨',
  onChange,
}) => {
  const resolved = resolveProfileBackground(value, fallbackType);
  const [activeTab, setActiveTab] = useState<ProfileBackgroundMode>(resolved.mode);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const tabPresets = PROFILE_BG_PRESETS.filter((p) => p.mode === activeTab);

  const handleSelectPreset = (presetId: string) => {
    const preset = PROFILE_BG_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setUploadError(null);
    onChange({
      backgroundMode: preset.mode,
      backgroundPreset: preset.id,
      backgroundImageUrl: preset.mode === 'image' ? preset.imageUrl || '' : '',
      backgroundTint: preset.defaultTint,
    });
  };

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    setUploadError(null);
    try {
      const compressed = await compressImageToDataUrl(file, 920, 0.72);
      if (compressed.length > VALIDATION_LIMITS.BG_IMAGE_MAX) {
        setUploadError('Image exceeds maximum cloud storage size (64 KB). Please choose a smaller photo.');
        return;
      }
      setActiveTab('image');
      onChange({
        backgroundMode: 'image',
        backgroundPreset: value.backgroundPreset || DEFAULT_BG_BY_TYPE[fallbackType],
        backgroundImageUrl: compressed,
        backgroundTint: resolved.tint,
      });
    } catch {
      setUploadError('Could not read that image. Please select a valid JPG, PNG, or WebP file.');
    } finally {
      setUploading(false);
    }
  };

  const handleResetSignature = () => {
    const sigId = DEFAULT_BG_BY_TYPE[fallbackType] || 'ocean_horizon';
    const sigPreset = PROFILE_BG_PRESETS.find((p) => p.id === sigId) || PROFILE_BG_PRESETS[0];
    setActiveTab(sigPreset.mode);
    setUploadError(null);
    onChange({
      backgroundMode: sigPreset.mode,
      backgroundPreset: sigPreset.id,
      backgroundImageUrl: sigPreset.imageUrl || '',
      backgroundTint: sigPreset.defaultTint,
    });
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Palette className="w-4 h-4 text-teal-600 dark:text-teal-400" />
          <div>
            <p className="text-xs font-bold text-slate-900 dark:text-white">
              Unique Profile Background &amp; Accent Theme
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Active Theme: <span className="font-semibold text-slate-700 dark:text-slate-200">{resolved.label}</span>
              {' · '}
              <span>{resolved.tintTokens.label}</span>
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleResetSignature}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Reset to Signature</span>
        </button>
      </div>

      {/* Live Preview Banner */}
      <div className={`h-24 rounded-xl overflow-hidden relative border ${resolved.tintTokens.borderClass} ${resolved.gradientClass}`}>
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
            alt={`${previewTitle} background preview`}
            referrerPolicy="no-referrer"
            onError={(e) => {
              e.currentTarget.onerror = null;
              e.currentTarget.style.display = 'none';
            }}
            className="w-full h-full object-cover opacity-80"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/35 to-black/15" />
        <div className="absolute inset-x-3.5 bottom-3 flex items-end justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-bold text-white truncate flex items-center gap-1.5">
              <span>{previewEmoji}</span>
              <span className="truncate">{previewTitle}</span>
            </p>
            {previewSubtitle && (
              <p className="text-[11px] text-slate-200 truncate mt-0.5">
                {previewSubtitle}
              </p>
            )}
          </div>
          <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-white/90 shrink-0">
            <span className={`w-2 h-2 rounded-full ${resolved.tintTokens.dotClass}`} />
            <span>{resolved.tintTokens.label}</span>
          </span>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="grid grid-cols-3 gap-1.5 bg-slate-200/70 dark:bg-slate-900 p-1 rounded-lg">
        {MODE_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-2.5 py-1.5 rounded-md text-[11px] font-semibold transition-colors flex items-center justify-center gap-1.5 min-h-[34px] ${
              activeTab === tab.id
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <span>{tab.emoji}</span>
            <span className="truncate">{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Presets Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {tabPresets.map((preset) => {
          const isSelected =
            resolved.mode === preset.mode &&
            resolved.presetId === preset.id &&
            !(preset.mode === 'image' && value.backgroundImageUrl && value.backgroundImageUrl !== preset.imageUrl);
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleSelectPreset(preset.id)}
              className={`rounded-lg border overflow-hidden text-left transition-all bg-white dark:bg-slate-900 ${
                isSelected
                  ? 'border-teal-600 ring-2 ring-teal-500/30'
                  : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className={`h-11 relative ${preset.gradientClass}`}>
                {preset.patternStyle && (
                  <div
                    aria-hidden="true"
                    className="absolute inset-0"
                    style={preset.patternStyle}
                  />
                )}
                {preset.imageUrl && (
                  <img
                    src={preset.imageUrl}
                    alt={preset.label}
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.style.display = 'none';
                    }}
                    className="w-full h-full object-cover opacity-80"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
                <span className="absolute bottom-1 left-1.5 text-xs" aria-hidden="true">
                  {preset.emoji}
                </span>
                {isSelected && (
                  <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-teal-600 text-white flex items-center justify-center">
                    <Check className="w-2.5 h-2.5" />
                  </span>
                )}
              </div>
              <div className="p-2">
                <p className="text-[11px] font-bold text-slate-900 dark:text-slate-100 truncate">
                  {preset.label}
                </p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                  {preset.subtitle}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Custom Photo Upload Bar (always available under Photo & Upload tab, plus quick access) */}
      {activeTab === 'image' && (
        <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
              <span>Upload Your Own Custom Background Photo</span>
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Automatically optimized for fast global loading (&le; 64 KB).
            </p>
          </div>
          <div className="flex items-center gap-2">
            {value.backgroundMode === 'image' && value.backgroundImageUrl?.startsWith('data:image/') && (
              <button
                type="button"
                onClick={handleResetSignature}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 min-h-[36px]"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove Photo</span>
              </button>
            )}
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold cursor-pointer hover:opacity-90 min-h-[36px]">
              <ImagePlus className="w-3.5 h-3.5" />
              <span>{uploading ? 'Optimizing...' : 'Upload Photo'}</span>
              <input
                type="file"
                accept="image/*"
                disabled={uploading}
                onChange={handleUploadImage}
                className="sr-only"
              />
            </label>
          </div>
          {uploadError && (
            <p className="w-full text-[11px] text-rose-600 dark:text-rose-400 font-medium">
              {uploadError}
            </p>
          )}
        </div>
      )}

      {/* Accent Highlight Swatches */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
          Accent Highlight Color
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {(Object.keys(PROFILE_ACCENT_TINTS) as ProfileAccentTint[]).map((tintKey) => {
            const meta = PROFILE_ACCENT_TINTS[tintKey];
            const active = resolved.tint === tintKey;
            return (
              <button
                key={tintKey}
                type="button"
                title={meta.label}
                aria-label={`Select ${meta.label} accent`}
                onClick={() =>
                  onChange({
                    ...value,
                    backgroundMode: resolved.mode,
                    backgroundPreset: resolved.presetId,
                    backgroundTint: tintKey,
                  })
                }
                className={`w-7 h-7 rounded-lg flex items-center justify-center border transition-all ${
                  active
                    ? 'border-slate-900 dark:border-white bg-white dark:bg-slate-800 scale-105'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 opacity-80 hover:opacity-100'
                }`}
              >
                <span className={`w-4 h-4 rounded-full ${meta.dotClass}`} />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
