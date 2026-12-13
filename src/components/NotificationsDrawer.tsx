import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Bell,
  BellOff,
  CheckCheck,
  Coins,
  Gift,
  Heart,
  Lock,
  Megaphone,
  Settings,
  ShieldAlert,
  ShoppingBag,
  Trash2,
  UserPlus,
  Volume2,
  X,
} from 'lucide-react';
import { deleteDoc, doc, updateDoc, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatCompactTime } from '../lib/presence';
import { playNotificationChime } from '../lib/imageUtils';
import {
  AppSection,
  NotificationItem,
  NotificationPrefs,
  NotificationType,
} from '../types/sharekaroo';

interface NotificationsDrawerProps {
  open: boolean;
  onClose: () => void;
  notifications: NotificationItem[];
  isOnline: boolean;
  notificationPrefs: NotificationPrefs;
  onUpdatePrefs: (prefs: NotificationPrefs) => Promise<void> | void;
  onNavigate: (section: AppSection, targetId?: string) => void;
}

type DrawerTab = 'all' | 'unread' | 'messages' | 'social' | 'wallet' | 'market' | 'settings';

function inferTargetSection(type: NotificationType): AppSection {
  switch (type) {
    case 'message':
      return 'messages';
    case 'gift_received':
    case 'money_received':
      return 'wallet';
    case 'market_order':
    case 'market_sold':
    case 'market_shipped':
      return 'marketplace';
    case 'security':
      return 'security';
    case 'group':
      return 'communities';
    case 'ad_submitted':
    case 'ad_approved':
    case 'ad_rejected':
      return 'ads';
    default:
      return 'feed';
  }
}

function getNotificationIcon(type: NotificationType) {
  switch (type) {
    case 'message':
      return <Lock className="w-4 h-4 text-teal-600 dark:text-teal-400" />;
    case 'gift_received':
      return <Gift className="w-4 h-4 text-amber-600 dark:text-amber-400" />;
    case 'money_received':
      return <Coins className="w-4 h-4 text-teal-600 dark:text-teal-400" />;
    case 'market_order':
    case 'market_sold':
    case 'market_shipped':
      return <ShoppingBag className="w-4 h-4 text-slate-700 dark:text-slate-200" />;
    case 'ad_submitted':
    case 'ad_approved':
    case 'ad_rejected':
      return <Megaphone className="w-4 h-4 text-teal-600 dark:text-teal-400" />;
    case 'security':
      return <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400" />;
    case 'follow':
    case 'subscribe':
    case 'friend_request':
    case 'friend_accept':
      return <UserPlus className="w-4 h-4 text-teal-600 dark:text-teal-400" />;
    default:
      return <Heart className="w-4 h-4 text-rose-500" />;
  }
}

export const NotificationsDrawer: React.FC<NotificationsDrawerProps> = ({
  open,
  onClose,
  notifications,
  isOnline,
  notificationPrefs,
  onUpdatePrefs,
  onNavigate,
}) => {
  const [activeTab, setActiveTab] = useState<DrawerTab>('all');
  const [pushStatus, setPushStatus] = useState<string>(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );
  const [batchBusy, setBatchBusy] = useState(false);

  const unreadList = useMemo(() => notifications.filter((n) => !n.read), [notifications]);
  const readList = useMemo(() => notifications.filter((n) => n.read), [notifications]);

  const filteredNotifications = useMemo(() => {
    return notifications.filter((n) => {
      if (activeTab === 'unread') return !n.read;
      if (activeTab === 'messages') return n.type === 'message';
      if (activeTab === 'wallet') return n.type === 'gift_received' || n.type === 'money_received';
      if (activeTab === 'market') {
        return n.type === 'market_order' || n.type === 'market_sold' || n.type === 'market_shipped';
      }
      if (activeTab === 'social') {
        return (
          n.type === 'like' ||
          n.type === 'comment' ||
          n.type === 'follow' ||
          n.type === 'subscribe' ||
          n.type === 'friend_request' ||
          n.type === 'friend_accept' ||
          n.type === 'group'
        );
      }
      return true;
    });
  }, [notifications, activeTab]);

  const enablePushAlerts = async () => {
    if (typeof Notification === 'undefined') {
      setPushStatus('unsupported');
      return;
    }
    const perm = await Notification.requestPermission();
    setPushStatus(perm);
    if (perm === 'granted') {
      new Notification('ShareKaroo Push Alerts Enabled', {
        body: 'You will receive real-time alerts for messages, gifts, marketplace orders, and security events.',
      });
    }
  };

  const markRead = async (id: string) => {
    if (!isOnline) return;
    try {
      await updateDoc(doc(db, 'notifications', id), { read: true });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `notifications/${id}`);
    }
  };

  const handleOpenNotification = async (n: NotificationItem) => {
    if (!n.read && isOnline) {
      markRead(n.id).catch(() => {});
    }
    const target = n.targetSection || inferTargetSection(n.type);
    onNavigate(target, n.targetId);
    onClose();
  };

  const handleMarkAllRead = async () => {
    if (!isOnline || unreadList.length === 0) return;
    setBatchBusy(true);
    try {
      const batch = writeBatch(db);
      for (const n of unreadList) {
        batch.update(doc(db, 'notifications', n.id), { read: true });
      }
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'notifications');
    } finally {
      setBatchBusy(false);
    }
  };

  const handleClearRead = async () => {
    if (!isOnline || readList.length === 0) return;
    setBatchBusy(true);
    try {
      const batch = writeBatch(db);
      for (const n of readList) {
        batch.delete(doc(db, 'notifications', n.id));
      }
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'notifications');
    } finally {
      setBatchBusy(false);
    }
  };

  const removeNotification = async (id: string) => {
    if (!isOnline) return;
    try {
      await deleteDoc(doc(db, 'notifications', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `notifications/${id}`);
    }
  };

  const togglePref = (key: keyof NotificationPrefs) => {
    onUpdatePrefs({
      ...notificationPrefs,
      [key]: !notificationPrefs[key],
    });
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-xs"
        >
          <motion.div
            initial={{ x: 360 }}
            animate={{ x: 0 }}
            exit={{ x: 360 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="w-full max-w-md bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 h-full flex flex-col"
          >
            {/* Drawer Header */}
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {notificationPrefs.dnd ? (
                  <BellOff className="w-4 h-4 text-amber-500 shrink-0" />
                ) : (
                  <Bell className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                )}
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                    {notificationPrefs.dnd ? '🔕' : '🔔'} Notifications Center
                  </h2>
              <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {unreadList.length} unread{notificationPrefs.dnd ? ' · Do Not Disturb Active' : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab(activeTab === 'settings' ? 'all' : 'settings')}
              aria-label="Notification preferences"
              className={`p-2 rounded-lg transition-colors ${
                activeTab === 'settings'
                  ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-600 dark:text-teal-400'
                  : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Settings className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center gap-1 overflow-x-auto">
          {(
            [
              ['all', `All (${notifications.length})`],
              ['unread', `Unread (${unreadList.length})`],
              ['messages', 'Messages'],
              ['wallet', 'Gifts & Cash'],
              ['market', 'Market'],
              ['social', 'Social'],
              ['settings', 'Preferences'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`px-2.5 py-1.5 rounded-md text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                activeTab === id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Batch Action Bar */}
        {activeTab !== 'settings' && notifications.length > 0 && (
          <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
            <button
              type="button"
              disabled={batchBusy || unreadList.length === 0 || !isOnline}
              onClick={handleMarkAllRead}
              className="inline-flex items-center gap-1.5 font-semibold text-teal-600 dark:text-teal-400 hover:underline disabled:opacity-40"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Mark all read</span>
            </button>
            <button
              type="button"
              disabled={batchBusy || readList.length === 0 || !isOnline}
              onClick={handleClearRead}
              className="inline-flex items-center gap-1 text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 disabled:opacity-40"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear read ({readList.length})</span>
            </button>
          </div>
        )}

        {/* Drawer Body */}
        {activeTab === 'settings' ? (
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {/* Browser Push Banner */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Browser Push Alerts
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 capitalize">
                  Status: {pushStatus}
                </p>
              </div>
              {pushStatus !== 'granted' && pushStatus !== 'unsupported' && (
                <button
                  type="button"
                  onClick={enablePushAlerts}
                  className="px-3 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 shrink-0"
                >
                  Enable Push
                </button>
              )}
            </div>

            {/* Granular Channels */}
            <div className="space-y-1 divide-y divide-slate-100 dark:divide-slate-800">
              {(
                [
                  ['dnd', 'Do Not Disturb', 'Silence live chime & floating toast alerts'],
                  ['soundChime', 'Audio Chime', 'Play subtle dual-tone chime on new live alerts'],
                  ['messages', 'Encrypted Direct Messages', 'Notify when peers message you'],
                  ['giftsAndMoney', 'Gifts & Money Transfers', 'Instant alerts for cash & creator gifts'],
                  ['marketplace', 'Marketplace Orders & Sales', 'Order confirmations & shipping updates'],
                  ['likes', 'Social & Communities', 'Likes, comments, follows, and friend requests'],
                  ['security', 'Identity & MFA Security', 'KYC verification & account security alerts'],
                ] as const
              ).map(([key, title, desc]) => {
                const enabled = notificationPrefs[key];
                return (
                  <div key={key} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {title}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{desc}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => togglePref(key)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 min-h-[34px] ${
                        enabled
                          ? key === 'dnd'
                            ? 'bg-amber-600 text-white'
                            : 'bg-teal-600 text-white'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {enabled ? 'On' : 'Off'}
                    </button>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => playNotificationChime()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Volume2 className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              <span>Test Notification Chime</span>
            </button>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {filteredNotifications.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No notifications in this view. Live activity from messages, gifts, orders, and your network appears here instantly.
              </div>
            ) : (
              filteredNotifications.map((n) => (
                <div
                  key={n.id}
                  className={`p-4 flex items-start justify-between gap-3 transition-colors ${
                    n.read ? 'opacity-75' : 'bg-teal-50/45 dark:bg-teal-950/20'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleOpenNotification(n)}
                    className="flex items-start gap-3 min-w-0 flex-1 text-left group"
                  >
                    <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0 mt-0.5">
                      {getNotificationIcon(n.type)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 group-hover:underline truncate">
                          {n.title}
                        </p>
                        <span className="text-[10px] font-mono tabular-nums text-slate-400 shrink-0">
                          {formatCompactTime(n.createdAt) || 'Now'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                        {n.body}
                      </p>
                    </div>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    {!n.read && (
                      <button
                        type="button"
                        onClick={() => markRead(n.id)}
                        aria-label="Mark as read"
                        className="p-1.5 rounded text-teal-600 hover:bg-teal-100 dark:hover:bg-teal-900"
                      >
                        <CheckCheck className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => removeNotification(n.id)}
                      aria-label="Delete notification"
                      className="p-1.5 rounded text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
