import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  BellOff,
  Check,
  CheckCheck,
  Clock,
  Coins,
  Copy,
  Download,
  Flag,
  Gift,
  ImagePlus,
  Info,
  Languages,
  Lock,
  MapPin,
  MessageSquarePlus,
  Reply,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Smile,
  ThumbsUp,
  Trash2,
  User,
  X,
  Zap,
} from 'lucide-react';
import {
  addDoc,
  arrayUnion,
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { decryptMessage, encryptMessage } from '../lib/crypto';
import { compressImageToDataUrl, safeParseJson } from '../lib/imageUtils';
import { formatCompactTime, formatPresence, getTimestampMillis } from '../lib/presence';
import { useAppSafetySettings, useSafetyReports } from '../lib/safety';
import { ConversationThread, EncryptedMessageItem, PublicProfile } from '../types/sharekaroo';
import { formatMoney, HERO_ASSET_PATHS } from '../data/globalLocations';
import { t } from '../i18n/translations';

interface MessagesViewProps {
  profile: PublicProfile | null;
  directoryProfiles: PublicProfile[];
  friendIds: string[];
  initialTargetProfile: PublicProfile | null;
  onClearInitialTarget: () => void;
  onVisitProfile: (target: PublicProfile) => void;
  onOpenSendGiftMoney: (target: PublicProfile, mode: 'gift' | 'money') => void;
  preferredCurrency?: string;
  autoTranslateDefault?: boolean;
  isOnline: boolean;
  language: string;
  nowMs: number;
  onRequireAuth: () => void;
  blockedUidSet?: Set<string>;
  onToggleBlockUser?: (target: PublicProfile) => void;
}

interface EncryptedEnvelope {
  v: 2;
  text: string;
  replyTo?: {
    senderName: string;
    snippet: string;
  };
  gps?: {
    lat: number;
    lng: number;
    label: string;
  };
  imageDataUrl?: string;
  transfer?: {
    kind: 'money' | 'gift';
    amountUsd: number;
    giftName?: string;
    giftEmoji?: string;
    note?: string;
  };
}

interface DecryptedMessage extends EncryptedMessageItem {
  plaintext: string;
  replyTo?: EncryptedEnvelope['replyTo'];
  gps?: EncryptedEnvelope['gps'];
  imageDataUrl?: string;
  transfer?: EncryptedEnvelope['transfer'];
}

const QUICK_REACTIONS = ['❤️', '😂', '😮', '😢', '🙏', '👍'];
const MESSENGER_EMOJI_TRAY = ['👍', '❤️', '😂', '😮', '😢', '🙏', '🎉', '🔥', '👏', '😊', '🥰', '🤝', '👋', '📍'];
const QUICK_DM_REPLIES = [
  'Hey! 👋',
  'Are you free to chat?',
  'Sounds good! 👍',
  'Thank you 🙏',
  'On my way 📍',
];
const DM_PREVIEW_CACHE_KEY = 'sharekaroo_dm_last_previews';

interface ThreadPreviewEntry {
  text: string;
  isMine: boolean;
  hasUnread: boolean;
  updatedAtMs: number;
}

function parseDecryptedEnvelope(raw: string): Omit<DecryptedMessage, keyof EncryptedMessageItem> {
  try {
    const parsed = JSON.parse(raw) as Partial<EncryptedEnvelope>;
    if (parsed && parsed.v === 2 && typeof parsed.text === 'string') {
      return {
        plaintext: parsed.text,
        replyTo: parsed.replyTo,
        gps: parsed.gps,
        imageDataUrl: parsed.imageDataUrl,
        transfer: parsed.transfer,
      };
    }
  } catch {
    // Plain v1 ciphertext fallback
  }
  return { plaintext: raw };
}

export const MessagesView: React.FC<MessagesViewProps> = ({
  profile,
  directoryProfiles,
  friendIds,
  initialTargetProfile,
  onClearInitialTarget,
  onVisitProfile,
  onOpenSendGiftMoney,
  preferredCurrency = 'USD',
  autoTranslateDefault = false,
  isOnline,
  language,
  nowMs,
  onRequireAuth,
  blockedUidSet,
  onToggleBlockUser,
}) => {
  const { safetySettings } = useAppSafetySettings(profile?.uid);
  const { submitReport, hasReported } = useSafetyReports(profile?.uid);
  const [threads, setThreads] = useState<ConversationThread[]>([]);
  const [selectedThread, setSelectedThread] = useState<ConversationThread | null>(null);
  const [messages, setMessages] = useState<DecryptedMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const [contactSearch, setContactSearch] = useState('');
  const [inboxTab, setInboxTab] = useState<'chats' | 'people'>('chats');
  const [contactFilter, setContactFilter] = useState<'all' | 'friends' | 'online'>('all');
  const [replyTarget, setReplyTarget] = useState<{ senderName: string; snippet: string } | null>(null);
  const [attachedGps, setAttachedGps] = useState<{ lat: number; lng: number; label: string } | null>(null);
  const [attachedImage, setAttachedImage] = useState<string | null>(null);

  // Messenger Controls, Emoji Tray & Lightbox
  const [inChatSearchOpen, setInChatSearchOpen] = useState(false);
  const [inChatQuery, setInChatQuery] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [autoTranslateThread, setAutoTranslateThread] = useState<boolean>(autoTranslateDefault);
  const [activeReactionMsgId, setActiveReactionMsgId] = useState<string | null>(null);
  const [translatedMap, setTranslatedMap] = useState<Record<string, string>>({});
  const [translatingId, setTranslatingId] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [mobilePane, setMobilePane] = useState<'list' | 'chat'>('list');
  const [showQuickReplies, setShowQuickReplies] = useState(false);
  const [showEmojiBar, setShowEmojiBar] = useState(false);
  const [lightboxPhotoUrl, setLightboxPhotoUrl] = useState<string | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [previewCache, setPreviewCache] = useState<Record<string, ThreadPreviewEntry>>(() => {
    try {
      const raw = localStorage.getItem(DM_PREVIEW_CACHE_KEY);
      return raw ? (JSON.parse(raw) as Record<string, ThreadPreviewEntry>) : {};
    } catch {
      return {};
    }
  });

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const translatedAttemptedRef = useRef<Set<string>>(new Set());

  const saveThreadPreview = (threadId: string, entry: ThreadPreviewEntry) => {
    setPreviewCache((prev) => {
      const next = { ...prev, [threadId]: entry };
      try {
        localStorage.setItem(DM_PREVIEW_CACHE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

  const profileById = useMemo(() => {
    const map: Record<string, PublicProfile> = {};
    for (const p of directoryProfiles) {
      map[p.uid] = p;
    }
    if (profile) {
      map[profile.uid] = profile;
    }
    return map;
  }, [directoryProfiles, profile]);

  useEffect(() => {
    setAutoTranslateThread(autoTranslateDefault);
  }, [autoTranslateDefault]);

  // Listen to authenticated user's E2EE conversations
  useEffect(() => {
    if (!profile || !isOnline) {
      setThreads([]);
      return;
    }
    const q = query(
      collection(db, 'conversations'),
      where('participantIds', 'array-contains', profile.uid)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ConversationThread, 'id'>),
          }))
          .sort((a, b) => getTimestampMillis(b.updatedAt) - getTimestampMillis(a.updatedAt));
        setThreads(list);
        setSelectedThread((prev) => {
          if (prev) {
            return list.find((item) => item.id === prev.id) || prev;
          }
          return list.length > 0 ? list[0] : null;
        });
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'conversations');
      }
    );
    return () => unsub();
  }, [profile, isOnline]);

  // Open direct thread when jumped from a visited profile
  useEffect(() => {
    if (!initialTargetProfile || !profile || !isOnline) return;
    if (initialTargetProfile.uid === profile.uid) {
      onClearInitialTarget();
      return;
    }

    const sorted = [profile.uid, initialTargetProfile.uid].sort();
    const convId = `${sorted[0]}_${sorted[1]}`;
    const existing = threads.find((th) => th.id === convId);
    if (existing) {
      setSelectedThread(existing);
      setMobilePane('chat');
      onClearInitialTarget();
      return;
    }

    (async () => {
      try {
        const convRef = doc(db, 'conversations', convId);
        const snap = await getDoc(convRef).catch(() => null);
        if (snap?.exists()) {
          setSelectedThread({
            id: snap.id,
            ...(snap.data() as Omit<ConversationThread, 'id'>),
          });
          setMobilePane('chat');
          return;
        }
        const convPayload = {
          participantIds: sorted,
          participantNames: {
            [profile.uid]: profile.displayName.slice(0, 64),
            [initialTargetProfile.uid]: initialTargetProfile.displayName.slice(0, 64),
          },
          lastMessageCiphertext: '',
          mutedBy: [],
          disappearingHours: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await setDoc(convRef, convPayload);
        setSelectedThread({
          id: convId,
          participantIds: sorted,
          participantNames: convPayload.participantNames,
          mutedBy: [],
          disappearingHours: 0,
        });
        setMobilePane('chat');
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `conversations/${convId}`);
      } finally {
        onClearInitialTarget();
      }
    })();
  }, [initialTargetProfile, profile, isOnline, threads, onClearInitialTarget]);

  // Listen to and decrypt messages inside active conversation + mark read receipts
  useEffect(() => {
    if (!selectedThread || !isOnline || !profile) {
      setMessages([]);
      return;
    }
    const path = `conversations/${selectedThread.id}/messages`;
    const q = query(collection(db, path));
    const unsub = onSnapshot(
      q,
      async (snap) => {
        const rawList: EncryptedMessageItem[] = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<EncryptedMessageItem, 'id'>),
          }))
          .sort((a, b) => getTimestampMillis(a.createdAt) - getTimestampMillis(b.createdAt));

        const decoded = await Promise.all(
          rawList.map(async (m) => {
            if (m.deleted) {
              return {
                ...m,
                plaintext: 'Message unsent',
              };
            }
            const rawText = await decryptMessage(
              m.ciphertext,
              m.iv,
              selectedThread.id,
              selectedThread.participantIds
            );
            const parsed = parseDecryptedEnvelope(rawText);
            return {
              ...m,
              ...parsed,
            };
          })
        );
        setMessages(decoded);

        const latestMsg = decoded[decoded.length - 1];
        if (latestMsg) {
          const previewLabel = latestMsg.deleted
            ? 'Message unsent'
            : latestMsg.imageDataUrl && !latestMsg.plaintext
            ? '📷 Photo'
            : latestMsg.transfer
            ? `${latestMsg.transfer.kind === 'gift' ? '🎁' : '💸'} ${latestMsg.plaintext}`
            : latestMsg.plaintext;
          saveThreadPreview(selectedThread.id, {
            text: previewLabel.slice(0, 72),
            isMine: latestMsg.senderId === profile.uid,
            hasUnread: false,
            updatedAtMs: getTimestampMillis(latestMsg.createdAt) || Date.now(),
          });
        }

        // Auto-mark incoming unread messages with read receipt
        for (const m of rawList) {
          if (
            m.senderId !== profile.uid &&
            !(m.readBy || []).includes(profile.uid) &&
            (m.readBy || []).length < 2
          ) {
            updateDoc(doc(db, path, m.id), {
              readBy: arrayUnion(profile.uid),
            }).catch(() => {});
          }
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
    return () => unsub();
  }, [selectedThread, isOnline, profile]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  // Auto-translate incoming peer messages if enabled
  useEffect(() => {
    if (!autoTranslateThread || !isOnline || !profile) return;
    const toTranslate = messages.filter(
      (m) =>
        m.senderId !== profile.uid &&
        !m.deleted &&
        m.plaintext.trim().length > 0 &&
        !translatedMap[m.id] &&
        !translatedAttemptedRef.current.has(m.id)
    );
    if (toTranslate.length === 0) return;

    toTranslate.slice(-3).forEach(async (m) => {
      translatedAttemptedRef.current.add(m.id);
      try {
        const res = await fetch('/api/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: m.plaintext, targetLanguage: language }),
        });
        const data = await safeParseJson<{ translatedText?: string }>(res);
        if (res.ok && data.translatedText) {
          setTranslatedMap((prev) => ({ ...prev, [m.id]: data.translatedText! }));
        }
      } catch {
        // Ignore transient translation failures
      }
    });
  }, [autoTranslateThread, messages, isOnline, profile, language, translatedMap]);

  const startConversationWith = async (target: PublicProfile) => {
    if (!profile) {
      onRequireAuth();
      return;
    }
    if (!isOnline || target.uid === profile.uid) return;
    const sorted = [profile.uid, target.uid].sort();
    const convId = `${sorted[0]}_${sorted[1]}`;
    const existing = threads.find((th) => th.id === convId);
    if (existing) {
      setSelectedThread(existing);
      setMobilePane('chat');
      window.setTimeout(() => chatInputRef.current?.focus(), 60);
      return;
    }

    try {
      const convRef = doc(db, 'conversations', convId);
      const snap = await getDoc(convRef).catch(() => null);
      if (snap?.exists()) {
        setSelectedThread({
          id: snap.id,
          ...(snap.data() as Omit<ConversationThread, 'id'>),
        });
        setMobilePane('chat');
        window.setTimeout(() => chatInputRef.current?.focus(), 60);
        return;
      }
      const convPayload = {
        participantIds: sorted,
        participantNames: {
          [profile.uid]: profile.displayName.slice(0, 64),
          [target.uid]: target.displayName.slice(0, 64),
        },
        lastMessageCiphertext: '',
        mutedBy: [],
        disappearingHours: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(convRef, convPayload);
      setSelectedThread({
        id: convId,
        participantIds: sorted,
        participantNames: convPayload.participantNames,
        mutedBy: [],
        disappearingHours: 0,
      });
      setMobilePane('chat');
      window.setTimeout(() => chatInputRef.current?.focus(), 60);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `conversations/${convId}`);
    }
  };

  const handleAttachGps = () => {
    if (!navigator.geolocation) {
      setStatusNote('Geolocation is unavailable in this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setAttachedGps({
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
          label: profile?.cityOrVillage || 'Current GPS Location',
        });
        setStatusNote('Encrypted GPS pin attached to next message.');
      },
      () => {
        setStatusNote('Unable to access GPS. Check browser location permissions.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleAttachPhoto = async (file: File) => {
    try {
      const compressed = await compressImageToDataUrl(file, 320, 0.56);
      if (compressed.length > 22000) {
        setStatusNote('Photo is too large for encrypted DM storage. Choose a smaller image.');
        return;
      }
      setAttachedImage(compressed);
      setStatusNote('Encrypted photo attached.');
    } catch {
      setStatusNote('Unable to attach photo.');
    }
  };

  const sendDirectEnvelope = async (textVal: string) => {
    if (!profile || !selectedThread || !isOnline) return;
    const cleanText = textVal.trim();
    if (!cleanText && !attachedGps && !attachedImage) return;

    setSending(true);
    setStatusNote(null);
    try {
      const envelope: EncryptedEnvelope = {
        v: 2,
        text:
          cleanText ||
          (attachedImage
            ? 'Shared an encrypted photo'
            : `Shared GPS location (${attachedGps?.label})`),
        ...(replyTarget ? { replyTo: replyTarget } : {}),
        ...(attachedGps ? { gps: attachedGps } : {}),
        ...(attachedImage ? { imageDataUrl: attachedImage } : {}),
      };
      const encrypted = await encryptMessage(
        JSON.stringify(envelope),
        selectedThread.id,
        selectedThread.participantIds
      );
      if (encrypted.ciphertext.length > 32000) {
        setStatusNote('Attachment exceeded encrypted message size limit.');
        setSending(false);
        return;
      }
      const msgRef = doc(collection(db, `conversations/${selectedThread.id}/messages`));
      await setDoc(msgRef, {
        senderId: profile.uid,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        algorithm: encrypted.algorithm,
        readBy: [profile.uid],
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'conversations', selectedThread.id), {
        lastMessageCiphertext: encrypted.ciphertext.slice(0, 80),
        updatedAt: serverTimestamp(),
      });

      const recipientId = selectedThread.participantIds.find((id) => id !== profile.uid);
      const mutedByPeer = recipientId && (selectedThread.mutedBy || []).includes(recipientId);
      if (recipientId && !mutedByPeer) {
        addDoc(collection(db, 'notifications'), {
          recipientId,
          actorId: profile.uid,
          actorName: profile.displayName.slice(0, 64),
          type: 'message',
          title: 'New encrypted message',
          body: `${profile.displayName} (@${profile.username}) sent you an end-to-end encrypted message.`.slice(0, 300),
          targetSection: 'messages',
          targetId: selectedThread.id,
          read: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }

      saveThreadPreview(selectedThread.id, {
        text: envelope.text.slice(0, 72),
        isMine: true,
        hasUnread: false,
        updatedAtMs: Date.now(),
      });

      setDraft('');
      setReplyTarget(null);
      setAttachedGps(null);
      setAttachedImage(null);
      setShowQuickReplies(false);
      setShowEmojiBar(false);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `conversations/${selectedThread.id}/messages`);
    } finally {
      setSending(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendDirectEnvelope(draft);
  };

  const handleReactMessage = async (msg: DecryptedMessage, emoji: string) => {
    if (!profile || !selectedThread || !isOnline || msg.deleted) return;
    setActiveReactionMsgId(null);
    const nextReactions: Record<string, string> = {};
    for (const pid of selectedThread.participantIds) {
      if (msg.reactions?.[pid]) {
        nextReactions[pid] = msg.reactions[pid];
      }
    }
    if (nextReactions[profile.uid] === emoji) {
      delete nextReactions[profile.uid];
    } else {
      nextReactions[profile.uid] = emoji;
    }
    try {
      await updateDoc(doc(db, `conversations/${selectedThread.id}/messages`, msg.id), {
        reactions: nextReactions,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `conversations/${selectedThread.id}/messages/${msg.id}`);
    }
  };

  const handleUnsendMessage = async (msg: DecryptedMessage) => {
    if (!profile || !selectedThread || !isOnline || msg.senderId !== profile.uid || msg.deleted) return;
    try {
      await updateDoc(doc(db, `conversations/${selectedThread.id}/messages`, msg.id), {
        deleted: true,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `conversations/${selectedThread.id}/messages/${msg.id}`);
    }
  };

  const handleToggleMuteThread = async () => {
    if (!profile || !selectedThread || !isOnline) return;
    const currentMuted = selectedThread.mutedBy || [];
    const nextMuted = currentMuted.includes(profile.uid)
      ? currentMuted.filter((id) => id !== profile.uid)
      : [...currentMuted, profile.uid];
    try {
      await updateDoc(doc(db, 'conversations', selectedThread.id), {
        mutedBy: nextMuted,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `conversations/${selectedThread.id}`);
    }
  };

  const handleChangeDisappearing = async (hours: number) => {
    if (!selectedThread || !isOnline) return;
    try {
      await updateDoc(doc(db, 'conversations', selectedThread.id), {
        disappearingHours: hours,
        updatedAt: serverTimestamp(),
      });
      setSelectedThread((prev) =>
        prev && prev.id === selectedThread.id ? { ...prev, disappearingHours: hours } : prev
      );
      setStatusNote(
        hours === 0
          ? 'Disappearing messages turned off.'
          : `Messages older than ${hours === 24 ? '24 hours' : '7 days'} are hidden.`
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `conversations/${selectedThread.id}`);
    }
  };

  const handleExportTranscript = () => {
    if (!selectedThread || !profile) return;
    const bundle = {
      exportedAt: new Date().toISOString(),
      conversationId: selectedThread.id,
      participants: selectedThread.participantNames,
      messages: messages.map((m) => ({
        id: m.id,
        senderId: m.senderId,
        deleted: Boolean(m.deleted),
        text: m.plaintext,
        gps: m.gps || null,
        transfer: m.transfer || null,
        reactions: m.reactions || {},
        createdAtMs: getTimestampMillis(m.createdAt),
      })),
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sharekaroo-chat-${selectedThread.id.slice(0, 12)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleTranslateMessage = async (msg: DecryptedMessage) => {
    if (translatedMap[msg.id]) {
      setTranslatedMap((prev) => {
        const copy = { ...prev };
        delete copy[msg.id];
        return copy;
      });
      return;
    }
    setTranslatingId(msg.id);
    try {
      const res = await fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: msg.plaintext, targetLanguage: language }),
      });
      const data = await safeParseJson<{ translatedText?: string }>(res);
      if (res.ok && data.translatedText) {
        setTranslatedMap((prev) => ({ ...prev, [msg.id]: data.translatedText! }));
      }
    } catch {
      setStatusNote('Translation service unavailable.');
    } finally {
      setTranslatingId(null);
    }
  };

  if (!profile) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
        <Lock className="w-8 h-8 text-teal-600 dark:text-teal-400 mx-auto mb-3" />
        <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
          {t(language, 'encryptedMessages')}
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
          Sign in to unlock Web Crypto AES-GCM-256 end-to-end encrypted conversations, encrypted photo &amp; GPS sharing, reactions, read receipts, and instant money or gift transfers.
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="mt-4 px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700"
        >
          {t(language, 'signIn')}
        </button>
      </div>
    );
  }

  const searchLower = contactSearch.trim().toLowerCase();
  const filteredContacts = directoryProfiles
    .filter((u) => u.uid !== profile.uid)
    .filter((u) => {
      if (contactFilter === 'friends' && !friendIds.includes(u.uid)) return false;
      if (contactFilter === 'online') {
        const p = formatPresence(u.lastSeenAt, u.showOnlineStatus !== false, nowMs);
        if (!p.isOnline) return false;
      }
      if (searchLower) {
        const hay = `${u.displayName} ${u.username} ${u.cityOrVillage} ${u.country}`.toLowerCase();
        if (!hay.includes(searchLower)) return false;
      }
      return true;
    });

  const activePeerId = selectedThread
    ? selectedThread.participantIds.find((id) => id !== profile.uid) || profile.uid
    : null;
  const activePeerProfile = activePeerId ? profileById[activePeerId] : undefined;
  const activePeerName =
    activePeerProfile?.displayName ||
    (activePeerId && selectedThread?.participantNames?.[activePeerId]) ||
    'Direct Message';
  const activePeerPresence = formatPresence(
    activePeerProfile?.lastSeenAt,
    activePeerProfile?.showOnlineStatus !== false,
    nowMs
  );
  const isThreadMuted = Boolean(selectedThread && (selectedThread.mutedBy || []).includes(profile.uid));
  const disappearingHours = selectedThread?.disappearingHours || 0;

  const visibleMessages = messages.filter((m) => {
    if (disappearingHours > 0) {
      const ts = getTimestampMillis(m.createdAt);
      if (ts > 0 && nowMs - ts > disappearingHours * 3600_000) {
        return false;
      }
    }
    if (inChatQuery.trim()) {
      return m.plaintext.toLowerCase().includes(inChatQuery.trim().toLowerCase());
    }
    return true;
  });

  const quickContacts = directoryProfiles
    .filter((u) => u.uid !== profile.uid)
    .sort((a, b) => {
      const aFriend = friendIds.includes(a.uid) ? 1 : 0;
      const bFriend = friendIds.includes(b.uid) ? 1 : 0;
      if (aFriend !== bFriend) return bFriend - aFriend;
      const aOnline = formatPresence(a.lastSeenAt, a.showOnlineStatus !== false, nowMs).isOnline ? 1 : 0;
      const bOnline = formatPresence(b.lastSeenAt, b.showOnlineStatus !== false, nowMs).isOnline ? 1 : 0;
      return bOnline - aOnline;
    })
    .slice(0, 12);

  const lastOutgoingSeenId = useMemo(() => {
    if (!profile || !activePeerId) return null;
    for (let i = visibleMessages.length - 1; i >= 0; i--) {
      const msg = visibleMessages[i];
      if (msg.senderId === profile.uid && (msg.readBy || []).includes(activePeerId)) {
        return msg.id;
      }
    }
    return null;
  }, [visibleMessages, profile, activePeerId]);

  const showDirectoryList = inboxTab === 'people' || Boolean(searchLower && threads.length === 0);

  return (
    <div className="space-y-4">
      {/* Photo Preview Lightbox */}
      {lightboxPhotoUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightboxPhotoUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxPhotoUrl(null)}
            aria-label="Close photo preview"
            className="absolute top-4 right-4 p-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white min-h-[44px] min-w-[44px] flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxPhotoUrl}
            alt="Shared photo preview"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[88vh] rounded-xl object-contain shadow-2xl"
          />
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Messenger Chats Sidebar */}
        <div
          className={`${
            mobilePane === 'chat' && selectedThread ? 'hidden lg:flex' : 'flex'
          } lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex-col gap-3.5 lg:h-[650px]`}
        >
          {/* Messenger Header */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
                Chats
              </h2>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-600 dark:text-teal-400">
                <Lock className="w-3 h-3" />
                E2EE
              </span>
            </div>
            <button
              type="button"
              onClick={() => setInboxTab((prev) => (prev === 'people' ? 'chats' : 'people'))}
              title={inboxTab === 'people' ? 'Back to Chats' : 'Start New Chat'}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors min-h-[36px] ${
                inboxTab === 'people'
                  ? 'bg-teal-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <MessageSquarePlus className="w-3.5 h-3.5" />
              <span>{inboxTab === 'people' ? 'Chats' : 'New Chat'}</span>
            </button>
          </div>

          {/* Search Messenger */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={contactSearch}
              onChange={(e) => setContactSearch(e.target.value)}
              placeholder="Search Messenger..."
              className="w-full rounded-full border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 pl-9 pr-8 py-2 text-xs text-slate-900 dark:text-slate-100 min-h-[38px] focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
            {contactSearch && (
              <button
                type="button"
                onClick={() => setContactSearch('')}
                aria-label="Clear contact search"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Active Now Horizontal Avatar Strip */}
          {quickContacts.length > 0 && (
            <div className="flex items-start gap-2.5 overflow-x-auto no-scrollbar pb-1">
              {quickContacts.map((u) => {
                const pStatus = formatPresence(u.lastSeenAt, u.showOnlineStatus !== false, nowMs);
                return (
                  <button
                    key={`qc_${u.uid}`}
                    type="button"
                    onClick={() => startConversationWith(u)}
                    className="flex flex-col items-center gap-1 w-14 shrink-0 group"
                  >
                    <div className="relative">
                      <img
                        src={u.avatarUrl || HERO_ASSET_PATHS.explorerAvatar}
                        alt={u.displayName}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          e.currentTarget.onerror = null;
                          e.currentTarget.src = HERO_ASSET_PATHS.explorerAvatar;
                        }}
                        className="w-12 h-12 rounded-full object-cover border-2 border-slate-200 dark:border-slate-700 group-hover:border-teal-500 transition-colors"
                      />
                      {pStatus.isOnline && (
                        <span className="absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-white dark:border-slate-900" />
                      )}
                    </div>
                    <span className="text-[11px] font-medium text-slate-700 dark:text-slate-200 truncate w-full text-center">
                      {u.displayName.split(' ')[0]}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Switcher Tabs: Inbox vs People Directory */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setInboxTab('chats')}
              className={`py-1.5 rounded-md text-xs font-semibold transition-colors ${
                inboxTab === 'chats'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Inbox ({threads.length})
            </button>
            <button
              type="button"
              onClick={() => setInboxTab('people')}
              className={`py-1.5 rounded-md text-xs font-semibold transition-colors ${
                inboxTab === 'people'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              People ({directoryProfiles.filter((u) => u.uid !== profile.uid).length})
            </button>
          </div>

          {/* Scrollable Chats List OR People Directory */}
          <div className="flex-1 overflow-y-auto space-y-1 pr-0.5">
            {!showDirectoryList ? (
              threads.length === 0 ? (
                <div className="text-center py-8 space-y-3">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No active conversations yet.
                  </p>
                  <button
                    type="button"
                    onClick={() => setInboxTab('people')}
                    className="px-4 py-2 rounded-full bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700"
                  >
                    Browse People to Message
                  </button>
                </div>
              ) : (
                threads
                  .filter((th) => {
                    if (!searchLower) return true;
                    const peerId = th.participantIds.find((id) => id !== profile.uid) || profile.uid;
                    const pName = (th.participantNames?.[peerId] || '').toLowerCase();
                    return pName.includes(searchLower);
                  })
                  .map((th) => {
                    const peerId = th.participantIds.find((id) => id !== profile.uid) || profile.uid;
                    const peerProf = profileById[peerId];
                    const peerName = peerProf?.displayName || th.participantNames?.[peerId] || 'Global Member';
                    const presence = formatPresence(peerProf?.lastSeenAt, peerProf?.showOnlineStatus !== false, nowMs);
                    const active = selectedThread?.id === th.id;
                    const isFriend = friendIds.includes(peerId);
                    const muted = (th.mutedBy || []).includes(profile.uid);
                    const cachedPreview = previewCache[th.id];

                    return (
                      <button
                        key={th.id}
                        type="button"
                        onClick={() => {
                          setSelectedThread(th);
                          setSettingsOpen(false);
                          setMobilePane('chat');
                          window.setTimeout(() => chatInputRef.current?.focus(), 60);
                        }}
                        className={`w-full text-left px-3 py-2.5 rounded-xl transition-colors min-h-[60px] flex items-center gap-3 ${
                          active
                            ? 'bg-teal-50 dark:bg-teal-950/50'
                            : 'hover:bg-slate-100/75 dark:hover:bg-slate-800/75'
                        }`}
                      >
                        <div className="relative shrink-0">
                          <img
                            src={peerProf?.avatarUrl || HERO_ASSET_PATHS.explorerAvatar}
                            alt={peerName}
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                              e.currentTarget.onerror = null;
                              e.currentTarget.src = HERO_ASSET_PATHS.explorerAvatar;
                            }}
                            className="w-12 h-12 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                          />
                          {presence.isOnline && (
                            <span className="absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-white dark:border-slate-900" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate inline-flex items-center gap-1">
                              {peerName}
                              {muted && <BellOff className="w-3 h-3 text-slate-400 shrink-0" />}
                            </span>
                            <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                              {formatCompactTime(th.updatedAt)}
                            </span>
                          </div>
                          <p className="text-xs truncate mt-0.5 text-slate-500 dark:text-slate-400">
                            {cachedPreview ? (
                              <span>
                                {cachedPreview.isMine ? 'You: ' : ''}
                                {cachedPreview.text}
                              </span>
                            ) : (
                              <>
                                <span className={presence.isOnline ? 'text-teal-600 dark:text-teal-400 font-medium' : ''}>
                                  {presence.shortLabel}
                                </span>
                                {isFriend ? ' · Friend' : ''}
                              </>
                            )}
                          </p>
                        </div>
                      </button>
                    );
                  })
              )
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg">
                  {(
                    [
                      ['all', 'All People'],
                      ['friends', 'Friends'],
                      ['online', 'Active Now'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setContactFilter(id)}
                      className={`flex-1 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                        contactFilter === id
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {filteredContacts.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center">
                    No matching members found.
                  </p>
                ) : (
                  <div className="space-y-1">
                    {filteredContacts.map((u) => {
                      const pStatus = formatPresence(u.lastSeenAt, u.showOnlineStatus !== false, nowMs);
                      return (
                        <button
                          key={u.uid}
                          type="button"
                          onClick={() => startConversationWith(u)}
                          className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-xl hover:bg-slate-100/80 dark:hover:bg-slate-800 text-left min-h-[54px]"
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <div className="relative shrink-0">
                              <img
                                src={u.avatarUrl || HERO_ASSET_PATHS.explorerAvatar}
                                alt={u.displayName}
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                  e.currentTarget.onerror = null;
                                  e.currentTarget.src = HERO_ASSET_PATHS.explorerAvatar;
                                }}
                                className="w-10 h-10 rounded-full object-cover"
                              />
                              {pStatus.isOnline && (
                                <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white dark:border-slate-900" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {u.displayName}
                              </p>
                              <p className="text-[11px] truncate text-slate-400">
                                <span className={pStatus.isOnline ? 'text-teal-600 dark:text-teal-400 font-medium' : ''}>
                                  {pStatus.shortLabel}
                                </span>
                                {' · '}@{u.username}
                              </p>
                            </div>
                          </div>
                          <span className="px-2.5 py-1 rounded-full bg-teal-50 dark:bg-teal-950/50 text-[11px] font-semibold text-teal-700 dark:text-teal-300 shrink-0">
                            Message
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Messenger Chat Window */}
        <div
          className={`${
            mobilePane === 'list' && selectedThread ? 'hidden lg:flex' : 'flex'
          } lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex-col h-[calc(100vh-11rem)] min-h-[520px] lg:h-[650px] relative overflow-hidden`}
        >
          {selectedThread ? (
            <>
              {/* Messenger Top Header */}
              <div className="px-3 sm:px-5 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 bg-white dark:bg-slate-900">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobilePane('list')}
                    aria-label="Back to chats list"
                    className="lg:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 min-h-[38px] shrink-0"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Chats</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => activePeerProfile && onVisitProfile(activePeerProfile)}
                    className="flex items-center gap-2.5 min-w-0 text-left group"
                  >
                    <div className="relative shrink-0">
                      <img
                        src={activePeerProfile?.avatarUrl || HERO_ASSET_PATHS.explorerAvatar}
                        alt={activePeerName}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          e.currentTarget.onerror = null;
                          e.currentTarget.src = HERO_ASSET_PATHS.explorerAvatar;
                        }}
                        className="w-10 h-10 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                      />
                      {activePeerPresence.isOnline && (
                        <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white dark:border-slate-900" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate group-hover:underline">
                          {activePeerName}
                        </h3>
                        {activePeerProfile?.verifiedIdentity && (
                          <ShieldCheck className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        <span className={activePeerPresence.isOnline ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : ''}>
                          {activePeerPresence.label}
                        </span>
                        {disappearingHours > 0 && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>Timer {disappearingHours === 24 ? '24h' : '7d'}</span>
                          </>
                        )}
                      </p>
                    </div>
                  </button>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {activePeerProfile && (
                    <>
                      <button
                        type="button"
                        onClick={() => onOpenSendGiftMoney(activePeerProfile, 'gift')}
                        title="Send Gift"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-[11px] font-semibold text-amber-800 dark:text-amber-300 min-h-[36px]"
                      >
                        <Gift className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Gift</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenSendGiftMoney(activePeerProfile, 'money')}
                        title="Send Money"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border border-teal-300 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/30 text-[11px] font-semibold text-teal-800 dark:text-teal-300 min-h-[36px]"
                      >
                        <Coins className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Pay</span>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setInChatSearchOpen(!inChatSearchOpen)}
                    aria-label="Search messages in conversation"
                    className={`p-2 rounded-full min-h-[36px] min-w-[36px] flex items-center justify-center ${
                      inChatSearchOpen
                        ? 'bg-teal-100 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Search className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(!settingsOpen)}
                    aria-label="Conversation info and privacy settings"
                    title="Chat info & privacy"
                    className={`p-2 rounded-full min-h-[36px] min-w-[36px] flex items-center justify-center ${
                      settingsOpen
                        ? 'bg-teal-100 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Info className="w-4 h-4" />
                  </button>
                  {activePeerProfile && (
                    <button
                      type="button"
                      onClick={() => onVisitProfile(activePeerProfile)}
                      aria-label="View profile"
                      className="hidden sm:flex p-2 rounded-full text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[36px] min-w-[36px] items-center justify-center"
                    >
                      <User className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

            {/* In-Chat Search Bar */}
            {inChatSearchOpen && (
              <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center gap-2">
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <input
                  type="search"
                  value={inChatQuery}
                  onChange={(e) => setInChatQuery(e.target.value)}
                  placeholder="Filter decrypted messages in this thread..."
                  className="flex-1 bg-transparent text-xs text-slate-900 dark:text-slate-100 focus:outline-none"
                />
                {inChatQuery && (
                  <button
                    type="button"
                    onClick={() => setInChatQuery('')}
                    className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            {/* Thread Settings Popover Panel */}
            {settingsOpen && (
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      Mute Conversation Alerts
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Silence push notifications from this peer
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleToggleMuteThread}
                    className={`px-3 py-1.5 rounded-lg font-semibold ${
                      isThreadMuted
                        ? 'bg-amber-600 text-white'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {isThreadMuted ? 'Muted' : 'Active'}
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-teal-600" />
                      Disappearing Messages Timer
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Automatically hide older messages from thread view
                    </p>
                  </div>
                  <select
                    value={disappearingHours}
                    onChange={(e) => handleChangeDisappearing(Number(e.target.value))}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value={0}>Off</option>
                    <option value={24}>24 Hours</option>
                    <option value={168}>7 Days</option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      Auto-Translate Incoming Messages
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Translate peer messages into {language.toUpperCase()} automatically
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAutoTranslateThread(!autoTranslateThread)}
                    className={`px-3 py-1.5 rounded-lg font-semibold ${
                      autoTranslateThread
                        ? 'bg-teal-600 text-white'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {autoTranslateThread ? 'Enabled' : 'Manual'}
                  </button>
                </div>

                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-teal-700 dark:text-teal-300">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>
                      ECDH P-256 ·{' '}
                      {activePeerId
                        ? `Key #${[profile.uid, activePeerId].sort().join('').slice(0, 8).toUpperCase()}`
                        : 'Verified Session'}
                    </span>
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {activePeerProfile && onToggleBlockUser && (
                      <button
                        type="button"
                        onClick={() => onToggleBlockUser(activePeerProfile)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/30"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        <span>
                          {blockedUidSet?.has(activePeerProfile.uid) ? 'Unblock' : 'Block Peer'}
                        </span>
                      </button>
                    )}
                    {activePeerId && (
                      <button
                        type="button"
                        onClick={() =>
                          submitReport({
                            targetType: 'chat',
                            targetId: selectedThread.id,
                            targetLabel: `DM with ${activePeerName}`,
                            reason: 'Reported from encrypted chat settings',
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 font-semibold hover:bg-amber-50 dark:hover:bg-amber-950/30"
                      >
                        <Flag className="w-3.5 h-3.5" />
                        <span>
                          {hasReported('chat', selectedThread.id) ? 'Reported' : 'Report Chat'}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleExportTranscript}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-900"
                    >
                      <Download className="w-3.5 h-3.5 text-teal-600" />
                      <span>Export Transcript (.json)</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {safetySettings.dmStrangerShield &&
              activePeerProfile &&
              !friendIds.includes(activePeerProfile.uid) && (
                <div className="px-4 py-2 border-b border-amber-200 dark:border-amber-900 bg-amber-50/80 dark:bg-amber-950/25 flex items-center justify-between gap-2 text-[11px] text-amber-900 dark:text-amber-200">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                    <span>
                      <strong>Stranger Shield:</strong> @{activePeerProfile.username} is not in your accepted Friends list. Never share wallet PINs or 2FA codes.
                    </span>
                  </span>
                </div>
              )}

            {/* Decrypted Messenger Stream */}
            <div className="flex-1 p-4 space-y-1 overflow-y-auto bg-slate-50/40 dark:bg-slate-950/30">
              {visibleMessages.length === 0 ? (
                <div className="text-center py-10 space-y-4">
                  <img
                    src={activePeerProfile?.avatarUrl || HERO_ASSET_PATHS.explorerAvatar}
                    alt={activePeerName}
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = HERO_ASSET_PATHS.explorerAvatar;
                    }}
                    className="w-16 h-16 rounded-full object-cover mx-auto border-2 border-teal-500/40"
                  />
                  <div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white">{activePeerName}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
                      {inChatQuery
                        ? 'No messages match your search query.'
                        : 'End-to-end encrypted Messenger chat. Tap a 1-tap greeting or type below:'}
                    </p>
                  </div>
                  {!inChatQuery && (
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {QUICK_DM_REPLIES.map((qr) => (
                        <button
                          key={qr}
                          type="button"
                          disabled={sending || !isOnline}
                          onClick={() => sendDirectEnvelope(qr)}
                          className="px-3.5 py-1.5 rounded-full border border-teal-200 dark:border-teal-800 bg-white dark:bg-slate-900 text-xs font-semibold text-teal-800 dark:text-teal-200 hover:bg-teal-50 dark:hover:bg-teal-900/40 min-h-[36px]"
                        >
                          {qr}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                visibleMessages.map((m, idx) => {
                  const mine = m.senderId === profile.uid;
                  const prevMsg = visibleMessages[idx - 1];
                  const nextMsg = visibleMessages[idx + 1];
                  const currTs = getTimestampMillis(m.createdAt);
                  const prevTs = prevMsg ? getTimestampMillis(prevMsg.createdAt) : 0;
                  const nextTs = nextMsg ? getTimestampMillis(nextMsg.createdAt) : 0;

                  const showTimeDivider = idx === 0 || (currTs > 0 && prevTs > 0 && currTs - prevTs > 900_000);
                  const sameSenderPrev =
                    Boolean(prevMsg && prevMsg.senderId === m.senderId && !showTimeDivider && currTs - prevTs < 180_000);
                  const sameSenderNext =
                    Boolean(nextMsg && nextMsg.senderId === m.senderId && nextTs - currTs < 180_000);

                  const showPeerAvatar = !mine && !sameSenderNext;
                  const translated = translatedMap[m.id];
                  const senderName = mine ? profile.displayName : activePeerName;
                  const peerSeen = Boolean(
                    mine && activePeerId && (m.readBy || []).includes(activePeerId)
                  );
                  const reactionValues = Object.values(m.reactions || {});

                  const bubbleShapeClass = mine
                    ? sameSenderPrev && sameSenderNext
                      ? 'rounded-2xl rounded-r-md'
                      : sameSenderPrev
                      ? 'rounded-2xl rounded-tr-md'
                      : sameSenderNext
                      ? 'rounded-2xl rounded-br-md'
                      : 'rounded-2xl'
                    : sameSenderPrev && sameSenderNext
                    ? 'rounded-2xl rounded-l-md'
                    : sameSenderPrev
                    ? 'rounded-2xl rounded-tl-md'
                    : sameSenderNext
                    ? 'rounded-2xl rounded-bl-md'
                    : 'rounded-2xl';

                  return (
                    <React.Fragment key={m.id}>
                      {showTimeDivider && (
                        <div className="py-2 text-center">
                          <span className="text-[11px] font-medium text-slate-400 tabular-nums">
                            {currTs
                              ? new Date(currTs).toLocaleTimeString([], {
                                  hour: 'numeric',
                                  minute: '2-digit',
                                })
                              : 'Today'}
                          </span>
                        </div>
                      )}

                      <div
                        className={`group flex flex-col ${mine ? 'items-end' : 'items-start'} ${
                          sameSenderPrev ? 'mt-0.5' : 'mt-2.5'
                        }`}
                      >
                        <div className={`flex items-end gap-2 max-w-[88%] ${mine ? 'flex-row-reverse' : 'flex-row'}`}>
                          {!mine && (
                            <div className="w-7 shrink-0">
                              {showPeerAvatar && (
                                <img
                                  src={activePeerProfile?.avatarUrl || HERO_ASSET_PATHS.explorerAvatar}
                                  alt={activePeerName}
                                  referrerPolicy="no-referrer"
                                  onError={(e) => {
                                    e.currentTarget.onerror = null;
                                    e.currentTarget.src = HERO_ASSET_PATHS.explorerAvatar;
                                  }}
                                  className="w-7 h-7 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                                />
                              )}
                            </div>
                          )}

                          <div
                            className={`px-3.5 py-2 text-[13px] leading-relaxed space-y-1.5 relative ${bubbleShapeClass} ${
                              m.deleted
                                ? 'bg-slate-100 dark:bg-slate-800/60 text-slate-400 italic border border-slate-200 dark:border-slate-800'
                                : mine
                                ? 'bg-teal-600 text-white'
                                : 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200/80 dark:border-slate-700/70'
                            }`}
                          >
                            {m.replyTo && !m.deleted && (
                              <div
                                className={`rounded-lg px-2.5 py-1.5 text-[11px] border ${
                                  mine
                                    ? 'bg-teal-700/60 border-teal-500/40 text-teal-50'
                                    : 'bg-slate-50 dark:bg-slate-900/70 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                <p className="font-semibold">{m.replyTo.senderName}</p>
                                <p className="truncate">{m.replyTo.snippet}</p>
                              </div>
                            )}

                            {m.transfer && !m.deleted && (
                              <div
                                className={`rounded-lg px-3 py-2 border flex items-center gap-2.5 ${
                                  mine
                                    ? 'bg-teal-700/75 border-teal-400/40 text-white'
                                    : 'bg-slate-50 dark:bg-slate-900 border-amber-200 dark:border-amber-900 text-slate-900 dark:text-slate-100'
                                }`}
                              >
                                <span className="text-lg shrink-0">
                                  {m.transfer.kind === 'gift' ? m.transfer.giftEmoji || '🎁' : '💸'}
                                </span>
                                <div className="min-w-0">
                                  <p className="font-bold text-xs">
                                    {m.transfer.kind === 'gift'
                                      ? `${m.transfer.giftName || 'Gift'} · ${formatMoney(m.transfer.amountUsd, preferredCurrency)}`
                                      : `Wallet Transfer · ${formatMoney(m.transfer.amountUsd, preferredCurrency)}`}
                                  </p>
                                  {m.transfer.note && (
                                    <p className="text-[11px] opacity-90 truncate">{m.transfer.note}</p>
                                  )}
                                </div>
                              </div>
                            )}

                            {m.imageDataUrl && !m.deleted && (
                              <button
                                type="button"
                                onClick={() => setLightboxPhotoUrl(m.imageDataUrl!)}
                                className="block overflow-hidden rounded-lg cursor-zoom-in"
                              >
                                <img
                                  src={m.imageDataUrl}
                                  alt="Encrypted attachment"
                                  className="rounded-lg max-h-52 w-auto object-cover border border-black/10"
                                />
                              </button>
                            )}

                            <p className="whitespace-pre-wrap">{translated || m.plaintext}</p>

                            {m.gps && !m.deleted && (
                              <div
                                className={`rounded-md px-2.5 py-1.5 text-[11px] flex items-center gap-1.5 ${
                                  mine
                                    ? 'bg-teal-700/70 text-teal-50'
                                    : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                <MapPin className="w-3.5 h-3.5 shrink-0" />
                                <span className="font-mono tabular-nums">
                                  {m.gps.label} ({m.gps.lat.toFixed(4)}, {m.gps.lng.toFixed(4)})
                                </span>
                              </div>
                            )}
                          </div>

                          {/* Floating Quick Message Actions (Hover on Desktop / Always subtle trigger on Tap) */}
                          {!m.deleted && (
                            <div className="flex items-center gap-0.5 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  setActiveReactionMsgId(activeReactionMsgId === m.id ? null : m.id)
                                }
                                aria-label="React to message"
                                title="React"
                                className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800"
                              >
                                <Smile className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setReplyTarget({
                                    senderName,
                                    snippet: m.plaintext.slice(0, 80),
                                  });
                                  chatInputRef.current?.focus();
                                }}
                                aria-label="Reply to message"
                                title="Reply"
                                className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800"
                              >
                                <Reply className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (navigator.clipboard) {
                                    navigator.clipboard.writeText(m.plaintext).catch(() => {});
                                    setCopiedMsgId(m.id);
                                    window.setTimeout(() => setCopiedMsgId(null), 1500);
                                  }
                                }}
                                aria-label="Copy message text"
                                title="Copy"
                                className="hidden sm:inline-flex p-1.5 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800"
                              >
                                {copiedMsgId === m.id ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                              {!mine && isOnline && (
                                <button
                                  type="button"
                                  onClick={() => handleTranslateMessage(m)}
                                  disabled={translatingId === m.id}
                                  title={translated ? 'Show original' : 'Translate'}
                                  className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800"
                                >
                                  <Languages className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {mine && isOnline && (
                                <button
                                  type="button"
                                  onClick={() => handleUnsendMessage(m)}
                                  aria-label="Unsend message"
                                  title="Unsend"
                                  className="p-1.5 rounded-full text-slate-400 hover:text-rose-600 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Quick Reaction Picker */}
                        {activeReactionMsgId === m.id && !m.deleted && (
                          <div className={`mt-1 inline-flex items-center gap-1 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 shadow-lg ${!mine ? 'ml-9' : ''}`}>
                            {QUICK_REACTIONS.map((emoji) => (
                              <button
                                key={emoji}
                                type="button"
                                onClick={() => handleReactMessage(m, emoji)}
                                className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 text-sm hover:scale-125 transition-transform"
                              >
                                {emoji}
                              </button>
                            ))}
                          </div>
                        )}

                        {/* Existing Reactions + Messenger Read Receipt Avatar */}
                        {(reactionValues.length > 0 || (mine && (m.id === lastOutgoingSeenId || (!sameSenderNext && idx === visibleMessages.length - 1)))) && !m.deleted && (
                          <div className={`mt-0.5 flex items-center gap-1.5 ${!mine ? 'ml-9' : ''}`}>
                            {reactionValues.length > 0 && (
                              <div className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs shadow-xs">
                                {reactionValues.map((em, rIdx) => (
                                  <span key={`${m.id}_r_${rIdx}`}>{em}</span>
                                ))}
                              </div>
                            )}
                            {mine && m.id === lastOutgoingSeenId && (
                              <img
                                src={activePeerProfile?.avatarUrl || HERO_ASSET_PATHS.explorerAvatar}
                                alt={`Seen by ${activePeerName}`}
                                title={`Seen by ${activePeerName}`}
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                  e.currentTarget.onerror = null;
                                  e.currentTarget.src = HERO_ASSET_PATHS.explorerAvatar;
                                }}
                                className="w-4 h-4 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                              />
                            )}
                            {mine && m.id !== lastOutgoingSeenId && !sameSenderNext && idx === visibleMessages.length - 1 && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] text-slate-400">
                                {peerSeen ? (
                                  <CheckCheck className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" aria-label="Seen" />
                                ) : (
                                  <Check className="w-3.5 h-3.5" aria-label="Sent" />
                                )}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </React.Fragment>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Active Context / Attachment Bar */}
            {(replyTarget || attachedGps || attachedImage || statusNote) && (
              <div className="px-4 py-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-3 min-w-0">
                  {replyTarget && (
                    <span className="text-slate-600 dark:text-slate-300 truncate">
                      Replying to <strong>{replyTarget.senderName}</strong>: &ldquo;{replyTarget.snippet}&rdquo;
                    </span>
                  )}
                  {attachedGps && (
                    <span className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-300 font-mono">
                      <Check className="w-3.5 h-3.5" />
                      GPS {attachedGps.lat}, {attachedGps.lng}
                    </span>
                  )}
                  {attachedImage && (
                    <span className="inline-flex items-center gap-1.5 text-teal-700 dark:text-teal-300">
                      <img src={attachedImage} alt="Attachment preview" className="w-6 h-6 rounded object-cover" />
                      Photo attached
                    </span>
                  )}
                  {statusNote && !replyTarget && !attachedGps && !attachedImage && (
                    <span className="text-slate-500 dark:text-slate-400">{statusNote}</span>
                  )}
                </div>
                {(replyTarget || attachedGps || attachedImage) && (
                  <button
                    type="button"
                    onClick={() => {
                      setReplyTarget(null);
                      setAttachedGps(null);
                      setAttachedImage(null);
                    }}
                    aria-label="Clear message attachment"
                    className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}

            {/* Optional 1-Tap Emoji Picker Drawer */}
            {showEmojiBar && (
              <div className="px-3 py-2 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center gap-1 overflow-x-auto no-scrollbar">
                {MESSENGER_EMOJI_TRAY.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => {
                      setDraft((prev) => `${prev}${em}`);
                      chatInputRef.current?.focus();
                    }}
                    className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 text-base shrink-0"
                  >
                    {em}
                  </button>
                ))}
              </div>
            )}

            {/* Optional 1-Tap Quick Replies Row */}
            {showQuickReplies && (
              <div className="px-3 py-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                <span className="text-[11px] font-semibold text-slate-400 shrink-0 mr-1">
                  Quick Send:
                </span>
                {QUICK_DM_REPLIES.map((qr) => (
                  <button
                    key={qr}
                    type="button"
                    disabled={sending || !isOnline}
                    onClick={() => sendDirectEnvelope(qr)}
                    className="px-2.5 py-1 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-teal-500 whitespace-nowrap shrink-0 min-h-[32px]"
                  >
                    {qr}
                  </button>
                ))}
              </div>
            )}

            {/* Messenger Bottom Composer */}
            <form
              onSubmit={handleSend}
              className="p-2.5 sm:p-3 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center gap-1.5"
            >
              <button
                type="button"
                onClick={handleAttachGps}
                aria-label="Attach encrypted GPS location"
                title="Share GPS location"
                className="p-2 rounded-full text-teal-600 dark:text-teal-400 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[40px] min-w-[40px] flex items-center justify-center shrink-0"
              >
                <MapPin className="w-4 h-4" />
              </button>
              <label
                title="Attach photo"
                className="p-2 rounded-full text-teal-600 dark:text-teal-400 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[40px] min-w-[40px] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <ImagePlus className="w-4 h-4" />
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) handleAttachPhoto(f);
                  }}
                />
              </label>
              <button
                type="button"
                onClick={() => setShowQuickReplies((v) => !v)}
                aria-label="Toggle 1-tap quick replies"
                title="Quick replies"
                className={`p-2 rounded-full min-h-[40px] min-w-[40px] flex items-center justify-center shrink-0 ${
                  showQuickReplies
                    ? 'bg-amber-100 dark:bg-amber-950/40 text-amber-600'
                    : 'text-amber-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Zap className="w-4 h-4" />
              </button>

              <div className="flex-1 flex items-center rounded-full border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 pl-3.5 pr-1.5 min-h-[40px]">
                <input
                  ref={chatInputRef}
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Aa"
                  className="flex-1 bg-transparent py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none min-w-0"
                />
                <button
                  type="button"
                  onClick={() => setShowEmojiBar((v) => !v)}
                  aria-label="Toggle emojis"
                  className={`p-1.5 rounded-full transition-colors ${
                    showEmojiBar
                      ? 'text-teal-600 bg-teal-100/70 dark:bg-teal-950/50'
                      : 'text-slate-500 hover:text-teal-600'
                  }`}
                >
                  <Smile className="w-4 h-4" />
                </button>
              </div>

              {draft.trim() || attachedGps || attachedImage ? (
                <button
                  type="submit"
                  disabled={sending || !isOnline}
                  aria-label="Send message"
                  className="inline-flex items-center justify-center gap-1 px-4 py-2 rounded-full bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-50 min-h-[40px] whitespace-nowrap shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Send</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={sending || !isOnline}
                  onClick={() => sendDirectEnvelope('👍')}
                  aria-label="Send quick thumbs up"
                  title="Send 👍"
                  className="p-2.5 rounded-full bg-teal-50 dark:bg-teal-950/50 text-teal-600 dark:text-teal-400 hover:bg-teal-100 dark:hover:bg-teal-900/50 disabled:opacity-50 min-h-[40px] min-w-[40px] flex items-center justify-center shrink-0"
                >
                  <ThumbsUp className="w-4 h-4" />
                </button>
              )}
            </form>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <Lock className="w-8 h-8 text-teal-600 dark:text-teal-400 mb-3" />
            <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Select or start an encrypted chat
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm">
              Tap anyone from the Active strip or Chats list on the left to message instantly.
            </p>
          </div>
        )}
        </div>
      </div>
    </div>
  );
};
