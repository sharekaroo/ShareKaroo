import React from 'react';
import {
  Activity,
  Bookmark,
  CloudUpload,
  HardDriveDownload,
  MapPin,
  Trash2,
} from 'lucide-react';
import { AnalyticsEventItem, PostItem } from '../types/sharekaroo';
import {
  OfflinePlaceEntry,
  QueuedOfflinePost,
  removeOfflinePlace,
  removeOfflinePost,
} from '../lib/offlineStore';
import { t } from '../i18n/translations';

interface AnalyticsOfflineViewProps {
  analyticsEvents: AnalyticsEventItem[];
  offlinePosts: PostItem[];
  offlinePlaces: OfflinePlaceEntry[];
  outboxQueue: QueuedOfflinePost[];
  isOnline: boolean;
  language: string;
  onRefreshOffline: () => void;
  onSyncOutbox: () => void;
}

export const AnalyticsOfflineView: React.FC<AnalyticsOfflineViewProps> = ({
  analyticsEvents,
  offlinePosts,
  offlinePlaces,
  outboxQueue,
  isOnline,
  language,
  onRefreshOffline,
  onSyncOutbox,
}) => {
  const avgLatency =
    analyticsEvents.length > 0
      ? Math.round(
          analyticsEvents.reduce((sum, e) => sum + (e.latencyMs || 0), 0) /
            analyticsEvents.length
        )
      : 42;

  const categoryCounts: Record<string, number> = {};
  for (const ev of analyticsEvents) {
    categoryCounts[ev.category] = (categoryCounts[ev.category] || 0) + 1;
  }
  const categoryEntries = Object.entries(categoryCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);
  const maxCount = Math.max(1, ...categoryEntries.map(([, c]) => c));

  return (
    <div className="space-y-6">
      {/* Performance & Algorithmic Analytics */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            Analytics &amp; Algorithmic Reach
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Real-time interaction tracking powering personalized feed ranking and latency monitoring.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5">
            <p className="text-xs text-slate-500 dark:text-slate-400">Tracked Events</p>
            <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
              {analyticsEvents.length}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5">
            <p className="text-xs text-slate-500 dark:text-slate-400">Avg Sync Latency</p>
            <p className="text-xl font-bold font-mono tabular-nums text-teal-600 dark:text-teal-400 mt-1">
              {avgLatency} ms
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5">
            <p className="text-xs text-slate-500 dark:text-slate-400">Offline Posts</p>
            <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
              {offlinePosts.length}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5">
            <p className="text-xs text-slate-500 dark:text-slate-400">Pending Outbox</p>
            <p className="text-xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-1">
              {outboxQueue.length}
            </p>
          </div>
        </div>

        {/* Pure SVG Horizontal Bar Chart of Algorithmic Affinity */}
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2 mb-3">
            <Activity className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
              Topic Affinity Distribution
            </h3>
          </div>
          {categoryEntries.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Interact with posts or discover nearby places to populate your personalized affinity profile.
            </p>
          ) : (
            <div className="space-y-2.5">
              {categoryEntries.map(([cat, count]) => {
                const pct = Math.round((count / maxCount) * 100);
                return (
                  <div key={cat} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-slate-700 dark:text-slate-300">{cat}</span>
                      <span className="font-mono tabular-nums text-slate-500">{count}</span>
                    </div>
                    <svg className="w-full h-2 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                      <rect
                        width={`${pct}%`}
                        height="8"
                        rx="4"
                        className="fill-teal-600 dark:fill-teal-400"
                      />
                    </svg>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Offline Vault & Outbox Queue */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t(language, 'offlineVault')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Downloaded stories and GPS points of interest available in remote areas without internet.
            </p>
          </div>
          {outboxQueue.length > 0 && (
            <button
              type="button"
              disabled={!isOnline}
              onClick={onSyncOutbox}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-50 min-h-[40px]"
            >
              <CloudUpload className="w-4 h-4" />
              <span>Sync {outboxQueue.length} Queued Posts</span>
            </button>
          )}
        </div>

        {/* Saved Posts */}
        <div className="space-y-2">
          <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <Bookmark className="w-3.5 h-3.5" />
            Saved Offline Posts ({offlinePosts.length})
          </h3>
          {offlinePosts.length === 0 ? (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
              <HardDriveDownload className="w-4 h-4 shrink-0" />
              <span>Use &ldquo;Save Offline&rdquo; on any post in the feed to store it locally on your device.</span>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
              {offlinePosts.map((post) => (
                <div key={post.id} className="p-3.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {post.authorName} · @{post.authorUsername} · {post.locationName}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 line-clamp-2">
                      {post.content}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Remove offline post"
                    onClick={async () => {
                      await removeOfflinePost(post.id);
                      onRefreshOffline();
                    }}
                    className="p-2 rounded-lg text-slate-400 hover:text-rose-600 shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Saved GPS Places */}
        <div className="space-y-2 pt-2">
          <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5" />
            Saved Nearby Places ({offlinePlaces.length})
          </h3>
          {offlinePlaces.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No places saved offline yet. Save points of interest from the Nearby GPS map.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {offlinePlaces.map((pl) => (
                <div
                  key={pl.id}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {pl.name}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {pl.address || pl.category}
                    </p>
                    <p className="text-[11px] font-mono tabular-nums text-slate-400 mt-0.5">
                      {pl.lat.toFixed(4)}, {pl.lng.toFixed(4)}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Remove saved place"
                    onClick={async () => {
                      await removeOfflinePlace(pl.id);
                      onRefreshOffline();
                    }}
                    className="p-1.5 rounded text-slate-400 hover:text-rose-600 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
