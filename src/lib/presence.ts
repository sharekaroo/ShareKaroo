export function getTimestampMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (ts instanceof Date) return ts.getTime();
  if (
    typeof ts === 'object' &&
    ts !== null &&
    'toMillis' in ts &&
    typeof (ts as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (
    typeof ts === 'object' &&
    ts !== null &&
    'seconds' in ts &&
    typeof (ts as { seconds: number }).seconds === 'number'
  ) {
    return (ts as { seconds: number }).seconds * 1000;
  }
  return 0;
}

export interface PresenceStatus {
  isOnline: boolean;
  label: string;
  shortLabel: string;
}

const ACTIVE_WINDOW_MS = 3 * 60 * 1000; // 3 minutes

export function formatPresence(
  lastSeenAt: unknown,
  showOnlineStatus = true,
  nowMs = Date.now()
): PresenceStatus {
  if (showOnlineStatus === false) {
    return {
      isOnline: false,
      label: 'Presence hidden',
      shortLabel: 'Private',
    };
  }

  const seenMs = getTimestampMillis(lastSeenAt);
  if (!seenMs) {
    return {
      isOnline: false,
      label: 'Last seen recently',
      shortLabel: 'Offline',
    };
  }

  const diffMs = Math.max(0, nowMs - seenMs);
  if (diffMs <= ACTIVE_WINDOW_MS) {
    return {
      isOnline: true,
      label: 'Active now',
      shortLabel: 'Active now',
    };
  }

  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) {
    return {
      isOnline: false,
      label: `Last seen ${mins}m ago`,
      shortLabel: `${mins}m ago`,
    };
  }

  const hours = Math.floor(mins / 60);
  if (hours < 24) {
    return {
      isOnline: false,
      label: `Last seen ${hours}h ago`,
      shortLabel: `${hours}h ago`,
    };
  }

  const days = Math.floor(hours / 24);
  if (days < 30) {
    return {
      isOnline: false,
      label: `Last seen ${days}d ago`,
      shortLabel: `${days}d ago`,
    };
  }

  return {
    isOnline: false,
    label: `Last seen ${new Date(seenMs).toLocaleDateString()}`,
    shortLabel: new Date(seenMs).toLocaleDateString(),
  };
}

export function formatCompactTime(ts: unknown): string {
  const ms = getTimestampMillis(ts);
  if (!ms) return '';
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatFullDateTime(ts: unknown): string {
  const ms = getTimestampMillis(ts);
  if (!ms) return 'Just now';
  return new Date(ms).toLocaleString([], {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function getDateKey(ts: unknown): string {
  const ms = getTimestampMillis(ts);
  if (!ms) return '';
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

