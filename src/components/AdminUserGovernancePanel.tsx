import React, { useMemo, useState } from 'react';
import {
  BadgeCheck,
  CheckCircle2,
  Download,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Tag,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { addDoc, collection, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { HERO_ASSET_PATHS, PROFILE_TYPE_BLUEPRINTS } from '../data/globalLocations';
import {
  DEFAULT_ADMIN_GOVERNANCE,
  FEATURE_ACCESS_META,
  GOVERNANCE_TINT_CLASSES,
  resolveMemberClassification,
} from '../data/userGovernance';
import {
  AdminGovernanceConfig,
  FeatureAccessPermissions,
  GovernanceTint,
  IdentityProfile,
  PublicProfile,
  UserClassificationAssignment,
  UserClassificationDef,
} from '../types/sharekaroo';

interface AdminUserGovernancePanelProps {
  profile: PublicProfile | null;
  isPrimaryAdmin: boolean;
  isAdAdmin: boolean;
  governance: AdminGovernanceConfig;
  userClassifications: Record<string, UserClassificationAssignment>;
  directoryProfiles: PublicProfile[];
  identityProfiles?: IdentityProfile[];
  isOnline: boolean;
  onFeedback: (msg: { type: 'success' | 'error'; text: string }) => void;
  onVisitProfile: (target: PublicProfile) => void;
}

const TINT_OPTIONS: GovernanceTint[] = ['teal', 'amber', 'indigo', 'emerald', 'rose', 'violet', 'slate'];

export const AdminUserGovernancePanel: React.FC<AdminUserGovernancePanelProps> = ({
  profile,
  isPrimaryAdmin,
  isAdAdmin,
  governance,
  userClassifications,
  directoryProfiles,
  identityProfiles = [],
  isOnline,
  onFeedback,
  onVisitProfile,
}) => {
  const [selectedClassId, setSelectedClassId] = useState<string>(governance.classOrder[0] || 'loyal_user');
  const [savingGovernance, setSavingGovernance] = useState(false);

  // New Custom Classification Creator
  const [newClassLabel, setNewClassLabel] = useState('');
  const [newClassEmoji, setNewClassEmoji] = useState('⭐');
  const [newClassTint, setNewClassTint] = useState<GovernanceTint>('teal');
  const [newClassDesc, setNewClassDesc] = useState('');

  // Personality Keyword Library Editor
  const [newKeywordInput, setNewKeywordInput] = useState('');

  // Member Classification & Overrides Editor
  const [memberQuery, setMemberQuery] = useState('');
  const [classFilter, setClassFilter] = useState<string>('all');
  const [editingMemberUid, setEditingMemberUid] = useState<string>(directoryProfiles[0]?.uid || '');
  const [draftPrimaryClass, setDraftPrimaryClass] = useState<string>('loyal_user');
  const [draftExtraClasses, setDraftExtraClasses] = useState<string[]>([]);
  const [draftKeywords, setDraftKeywords] = useState<string[]>([]);
  const [draftCustomKeyword, setDraftCustomKeyword] = useState('');
  const [draftBadgeVisible, setDraftBadgeVisible] = useState(true);
  const [draftEndorsement, setDraftEndorsement] = useState('');
  const [draftOverrides, setDraftOverrides] = useState<Partial<FeatureAccessPermissions>>({});
  const [savingMember, setSavingMember] = useState(false);

  const selectedClassDef: UserClassificationDef =
    governance.classifications[selectedClassId] ||
    DEFAULT_ADMIN_GOVERNANCE.classifications.public_user;

  const editingMember = useMemo(
    () => directoryProfiles.find((m) => m.uid === editingMemberUid) || directoryProfiles[0] || null,
    [directoryProfiles, editingMemberUid]
  );

  const loadMemberIntoEditor = (member: PublicProfile) => {
    const existing = userClassifications[member.uid];
    const resolved = resolveMemberClassification(member, governance, existing);
    setEditingMemberUid(member.uid);
    setDraftPrimaryClass(existing?.primaryClassId || resolved.primaryClass.id);
    setDraftExtraClasses(existing?.assignedClasses || []);
    setDraftKeywords(existing?.personalityKeywords || []);
    setDraftBadgeVisible(existing ? existing.badgeVisible !== false : true);
    setDraftEndorsement(existing?.publicEndorsement || '');
    setDraftOverrides(existing?.featureOverrides || {});
  };

  const persistGovernance = async (next: AdminGovernanceConfig, message: string) => {
    if (!profile || !isAdAdmin || !isOnline) return;
    setSavingGovernance(true);
    try {
      await setDoc(
        doc(db, 'adminGovernance', 'global'),
        {
          classOrder: next.classOrder.slice(0, 40),
          classifications: next.classifications,
          availableKeywords: next.availableKeywords.slice(0, 120),
          platformFeatures: next.platformFeatures,
          updatedBy: profile.uid,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      onFeedback({ type: 'success', text: message });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'adminGovernance/global');
      onFeedback({ type: 'error', text: 'Failed to save global user governance configuration.' });
    } finally {
      setSavingGovernance(false);
    }
  };

  const handleToggleModuleFeature = (key: keyof AdminGovernanceConfig['platformFeatures']) => {
    const nextFeatures = {
      ...governance.platformFeatures,
      [key]: !governance.platformFeatures[key],
    };
    persistGovernance(
      { ...governance, platformFeatures: nextFeatures },
      `Platform module updated.`
    );
  };

  const handleToggleClassPermission = (permKey: keyof FeatureAccessPermissions) => {
    const updatedClass: UserClassificationDef = {
      ...selectedClassDef,
      permissions: {
        ...selectedClassDef.permissions,
        [permKey]: !selectedClassDef.permissions[permKey],
      },
    };
    persistGovernance(
      {
        ...governance,
        classifications: {
          ...governance.classifications,
          [selectedClassDef.id]: updatedClass,
        },
      },
      `Updated "${selectedClassDef.label}" permission matrix.`
    );
  };

  const handleAddCustomClass = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanLabel = newClassLabel.trim().slice(0, 48);
    if (!cleanLabel) return;
    const id = cleanLabel
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40);
    if (!id) return;

    const newDef: UserClassificationDef = {
      id,
      label: cleanLabel,
      emoji: (newClassEmoji.trim() || '⭐').slice(0, 8),
      colorTint: newClassTint,
      description: (newClassDesc.trim() || `Custom Admin tier: ${cleanLabel}`).slice(0, 180),
      isSystem: false,
      permissions: { ...selectedClassDef.permissions },
    };

    const nextOrder = governance.classOrder.includes(id)
      ? governance.classOrder
      : [...governance.classOrder, id];

    await persistGovernance(
      {
        ...governance,
        classOrder: nextOrder,
        classifications: {
          ...governance.classifications,
          [id]: newDef,
        },
      },
      `Created custom user list "${cleanLabel}".`
    );
    setSelectedClassId(id);
    setNewClassLabel('');
    setNewClassDesc('');
  };

  const handleAddKeyword = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newKeywordInput.trim().slice(0, 36);
    if (!clean) return;
    if (governance.availableKeywords.some((k) => k.toLowerCase() === clean.toLowerCase())) {
      setNewKeywordInput('');
      return;
    }
    await persistGovernance(
      {
        ...governance,
        availableKeywords: [clean, ...governance.availableKeywords].slice(0, 120),
      },
      `Added personality keyword "${clean}".`
    );
    setNewKeywordInput('');
  };

  const handleRemoveKeyword = async (kw: string) => {
    await persistGovernance(
      {
        ...governance,
        availableKeywords: governance.availableKeywords.filter((k) => k !== kw),
      },
      `Removed keyword "${kw}" from global library.`
    );
  };

  const handleSaveMemberAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !editingMember || !isAdAdmin || !isOnline) return;
    setSavingMember(true);
    try {
      const cleanExtra = draftExtraClasses.filter((id) => id !== draftPrimaryClass).slice(0, 9);
      const cleanKeywords = draftKeywords.slice(0, 20);
      const payload: Record<string, unknown> = {
        uid: editingMember.uid,
        username: editingMember.username,
        primaryClassId: draftPrimaryClass,
        assignedClasses: cleanExtra,
        personalityKeywords: cleanKeywords,
        badgeVisible: draftBadgeVisible,
        publicEndorsement: draftEndorsement.trim().slice(0, 160),
        featureOverrides: draftOverrides,
        assignedBy: profile.uid,
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'userClassifications', editingMember.uid), payload);

      const primaryDef = governance.classifications[draftPrimaryClass];
      if (editingMember.uid !== profile.uid) {
        addDoc(collection(db, 'notifications'), {
          recipientId: editingMember.uid,
          actorId: profile.uid,
          actorName: profile.displayName.slice(0, 64),
          type: 'tier_updated',
          title: `Account Classification Updated: ${primaryDef?.emoji || '⭐'} ${primaryDef?.label || draftPrimaryClass}`,
          body: (
            cleanKeywords.length > 0
              ? `Administration recognized your profile as ${primaryDef?.label || draftPrimaryClass} · Traits: ${cleanKeywords.slice(0, 5).join(', ')}.`
              : `Administration updated your membership tier & platform access to ${primaryDef?.label || draftPrimaryClass}.`
          ).slice(0, 300),
          targetSection: 'profile',
          targetId: editingMember.uid,
          read: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }

      onFeedback({
        type: 'success',
        text: `Saved classification, personality traits & feature access for @${editingMember.username}.`,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `userClassifications/${editingMember.uid}`);
      onFeedback({ type: 'error', text: 'Unable to save member classification assignment.' });
    } finally {
      setSavingMember(false);
    }
  };

  const handleVerifyFromPanel = async (member: PublicProfile) => {
    if (!isPrimaryAdmin || !isOnline) return;
    try {
      await updateDoc(doc(db, 'publicProfiles', member.uid), {
        verifiedIdentity: !member.verifiedIdentity,
        updatedAt: serverTimestamp(),
      });
      onFeedback({
        type: 'success',
        text: `${member.displayName} is now ${!member.verifiedIdentity ? 'Verified' : 'Unverified'}.`,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `publicProfiles/${member.uid}`);
    }
  };

  const filteredMembers = useMemo(() => {
    const q = memberQuery.trim().toLowerCase();
    return directoryProfiles.filter((m) => {
      const resolved = resolveMemberClassification(m, governance, userClassifications[m.uid]);
      if (classFilter !== 'all') {
        const hasClass =
          resolved.primaryClass.id === classFilter ||
          resolved.extraClasses.some((c) => c.id === classFilter);
        if (!hasClass) return false;
      }
      if (q) {
        const hay = `${m.displayName} ${m.username} ${m.country} ${resolved.primaryClass.label} ${resolved.keywords.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [directoryProfiles, governance, userClassifications, classFilter, memberQuery]);

  const exportGovernanceCsv = () => {
    const headers = ['UID', 'Username', 'DisplayName', 'Verified', 'PrimaryClass', 'ExtraClasses', 'PersonalityKeywords'];
    const rows = directoryProfiles.map((m) => {
      const r = resolveMemberClassification(m, governance, userClassifications[m.uid]);
      return [
        m.uid,
        m.username,
        m.displayName,
        m.verifiedIdentity ? 'Verified' : 'Standard',
        r.primaryClass.label,
        r.extraClasses.map((c) => c.label).join(' | '),
        r.keywords.join(' | '),
      ];
    });
    const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sharekaroo-user-classifications-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* 1. Platform Module Feature Switchboard */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              <span>Global Platform Feature &amp; Module Switchboard</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Turn entire platform capabilities ON or OFF instantly across web, mobile, and TV layouts.
            </p>
          </div>
          {savingGovernance && (
            <span className="text-xs font-semibold text-teal-600 dark:text-teal-400">Syncing...</span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {(
            [
              ['donationsModuleEnabled', 'Donations & Fundraising Hub'],
              ['marketplaceModuleEnabled', 'Marketplace & Branded Shops'],
              ['adsModuleEnabled', 'Ads & Promotional Video Studio'],
              ['communitiesModuleEnabled', 'Pages & Regional Groups'],
              ['multiProfileModuleEnabled', '1-ID · 7-Profile Switcher Vault'],
              ['walletGiftsModuleEnabled', 'Global Wallet & Gift Transfers'],
            ] as const
          ).map(([key, label]) => {
            const on = governance.platformFeatures[key];
            return (
              <div
                key={key}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 flex items-center justify-between gap-2"
              >
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  {label}
                </span>
                <button
                  type="button"
                  disabled={savingGovernance || !isOnline}
                  onClick={() => handleToggleModuleFeature(key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold min-h-[34px] shrink-0 ${
                    on
                      ? 'bg-teal-600 text-white'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {on ? 'ON' : 'OFF'}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. User Classification Lists & Feature Permissions Matrix */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              <span>User Classification Lists &amp; Feature Access Control ({governance.classOrder.length} Tiers)</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Select any tier (New User, Old User, Administration, Team App, Loyal, Honest, Caring, Respectful, Good, Great, Good Personality, Popular, Famous, Special, Normal, Public User, or custom) to customize its feature permissions.
            </p>
          </div>
          <button
            type="button"
            onClick={exportGovernanceCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold shrink-0 min-h-[38px]"
          >
            <Download className="w-3.5 h-3.5 text-teal-600" />
            <span>Export User Tiers CSV</span>
          </button>
        </div>

        {/* Tier Selector Chips */}
        <div className="flex flex-wrap gap-1.5">
          {governance.classOrder.map((cid) => {
            const cDef = governance.classifications[cid];
            if (!cDef) return null;
            const active = selectedClassId === cid;
            const tint = GOVERNANCE_TINT_CLASSES[cDef.colorTint];
            return (
              <button
                key={cid}
                type="button"
                onClick={() => setSelectedClassId(cid)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold min-h-[36px] transition-colors ${
                  active
                    ? `${tint.border} ${tint.bg} ${tint.text}`
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span>{cDef.emoji}</span>
                <span>{cDef.label}</span>
              </button>
            );
          })}
        </div>

        {/* Active Tier Permissions Matrix */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {selectedClassDef.emoji} {selectedClassDef.label} — Permissions &amp; Tools
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {selectedClassDef.description}
              </p>
            </div>
            <span className="text-[11px] font-mono text-slate-500">
              {selectedClassDef.isSystem ? 'Built-in Tier' : 'Custom Admin Tier'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {FEATURE_ACCESS_META.map((meta) => {
              const allowed = selectedClassDef.permissions[meta.key];
              return (
                <div
                  key={meta.key}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">
                      {meta.label}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {meta.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={savingGovernance || !isOnline}
                    onClick={() => handleToggleClassPermission(meta.key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 min-h-[36px] ${
                      allowed
                        ? 'bg-teal-600 text-white'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {allowed ? 'Allowed' : 'Blocked'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Create New Custom Classification List */}
        <form
          onSubmit={handleAddCustomClass}
          className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-4 space-y-3"
        >
          <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <Plus className="w-3.5 h-3.5 text-teal-600" />
            <span>Create Custom User Classification List</span>
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="text"
              required
              maxLength={48}
              value={newClassLabel}
              onChange={(e) => setNewClassLabel(e.target.value)}
              placeholder="List name (e.g., Humanitarian Angel, Mentor)"
              className="sm:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[38px]"
            />
            <input
              type="text"
              maxLength={8}
              value={newClassEmoji}
              onChange={(e) => setNewClassEmoji(e.target.value)}
              placeholder="Emoji"
              className="sm:col-span-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs text-center min-h-[38px]"
            />
            <select
              aria-label="Color tint for new user tier"
              value={newClassTint}
              onChange={(e) => setNewClassTint(e.target.value as GovernanceTint)}
              className="sm:col-span-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs min-h-[38px]"
            >
              {TINT_OPTIONS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <input
              type="text"
              maxLength={160}
              value={newClassDesc}
              onChange={(e) => setNewClassDesc(e.target.value)}
              placeholder="Purpose & criteria summary..."
              className="sm:col-span-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[38px]"
            />
            <button
              type="submit"
              disabled={savingGovernance || !newClassLabel.trim()}
              className="sm:col-span-2 px-3 py-2 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold min-h-[38px] disabled:opacity-40"
            >
              Add List
            </button>
          </div>
        </form>
      </section>

      {/* 3. Personality-Relevant Keywords Bank */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              <span>Personality &amp; Character Keywords Library ({governance.availableKeywords.length})</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Assign positive personality traits such as Honest, Caring, Respectful, Loyal, Kind-Hearted, Trustworthy, Helpful, Generous, Peacemaker, Mentor, etc.
            </p>
          </div>
        </div>

        <form onSubmit={handleAddKeyword} className="flex gap-2">
          <input
            type="text"
            maxLength={36}
            value={newKeywordInput}
            onChange={(e) => setNewKeywordInput(e.target.value)}
            placeholder="Add custom personality keyword (e.g., Compassionate, Honest Steward, Rising Star)..."
            className="flex-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
          />
          <button
            type="submit"
            disabled={savingGovernance || !newKeywordInput.trim()}
            className="inline-flex items-center gap-1 px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-40 min-h-[40px]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Keyword</span>
          </button>
        </form>

        <div className="flex flex-wrap gap-1.5">
          {governance.availableKeywords.map((kw) => (
            <button
              key={kw}
              type="button"
              title="Click to remove from library"
              onClick={() => handleRemoveKeyword(kw)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-rose-300 dark:hover:border-rose-800"
            >
              <Tag className="w-3 h-3 text-teal-600 dark:text-teal-400" />
              <span>{kw}</span>
              <X className="w-3 h-3 text-slate-400" />
            </button>
          ))}
        </div>
      </section>

      {/* 4. Member Inspector & Classification Assignment Studio */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Directory List */}
        <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <h3 className="text-xs font-bold text-slate-900 dark:text-white">
            Select Member to Classify ({filteredMembers.length})
          </h3>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={memberQuery}
              onChange={(e) => setMemberQuery(e.target.value)}
              placeholder="Search name, @username, trait..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 py-2 text-xs min-h-[38px]"
            />
          </div>
          <select
            aria-label="Filter members by assigned user classification"
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[38px]"
          >
            <option value="all">All User Lists / Classifications</option>
            {governance.classOrder.map((cid) => {
              const def = governance.classifications[cid];
              return def ? (
                <option key={cid} value={cid}>
                  {def.emoji} {def.label}
                </option>
              ) : null;
            })}
          </select>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[540px] overflow-y-auto">
            {filteredMembers.map((member) => {
              const resolved = resolveMemberClassification(member, governance, userClassifications[member.uid]);
              const selected = editingMember?.uid === member.uid;
              return (
                <button
                  key={member.uid}
                  type="button"
                  onClick={() => loadMemberIntoEditor(member)}
                  className={`w-full py-2.5 px-2 rounded-lg text-left flex items-center justify-between gap-2 transition-colors ${
                    selected
                      ? 'bg-teal-50 dark:bg-teal-950/40'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={member.avatarUrl || HERO_ASSET_PATHS.explorerAvatar}
                      alt={member.displayName}
                      referrerPolicy="no-referrer"
                      className="w-8 h-8 rounded-full object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {member.displayName}
                        {member.verifiedIdentity ? ' ✓' : ''}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        @{member.username} · {resolved.primaryClass.emoji} {resolved.primaryClass.label}
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400 shrink-0">
                    {resolved.keywords.length} traits
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Active Member Editor */}
        <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          {!editingMember ? (
            <p className="text-xs text-slate-500 py-10 text-center">
              Select a member on the left to manage their classification lists, personality keywords, and feature permissions.
            </p>
          ) : (
            <form onSubmit={handleSaveMemberAssignment} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={editingMember.avatarUrl || HERO_ASSET_PATHS.explorerAvatar}
                    alt={editingMember.displayName}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                  />
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onVisitProfile(editingMember)}
                      className="text-sm font-bold text-slate-900 dark:text-white hover:underline truncate block"
                    >
                      {editingMember.displayName}
                    </button>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      @{editingMember.username} · {editingMember.cityOrVillage}, {editingMember.country}
                    </p>
                  </div>
                </div>

                {isPrimaryAdmin && (
                  <button
                    type="button"
                    onClick={() => handleVerifyFromPanel(editingMember)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold min-h-[36px] ${
                      editingMember.verifiedIdentity
                        ? 'border border-teal-300 dark:border-teal-800 text-teal-700 dark:text-teal-300'
                        : 'bg-teal-600 text-white'
                    }`}
                  >
                    {editingMember.verifiedIdentity ? (
                      <>
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>Verified Identity</span>
                      </>
                    ) : (
                      <>
                        <BadgeCheck className="w-3.5 h-3.5" />
                        <span>Grant Verified ID</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {/* Main Account vs Sub-Profiles Clarity Summary */}
              {(() => {
                const memberRoles = identityProfiles.filter(
                  (ip) => ip.ownerId === editingMember.uid && ip.profileType !== 'private'
                );
                return (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-800 dark:text-slate-100">
                        Main Profile: @{editingMember.username} · Active Persona:{' '}
                        <strong className="text-teal-700 dark:text-teal-300">
                          {editingMember.activeProfileLabel || '👤 Personal'}
                        </strong>
                      </span>
                      <span className="text-[11px] font-mono text-slate-500">
                        {memberRoles.length} public role profile{memberRoles.length === 1 ? '' : 's'}
                      </span>
                    </div>
                    {memberRoles.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {memberRoles.map((role) => {
                          const bp = PROFILE_TYPE_BLUEPRINTS.find((b) => b.type === role.profileType);
                          return (
                            <button
                              key={role.id}
                              type="button"
                              onClick={() => onVisitProfile(editingMember)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-teal-500/60"
                            >
                              <span>{role.emojiBadge || bp?.emoji}</span>
                              <span>{bp?.shortLabel}: {role.displayTitle}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Primary Classification Selector */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                  Primary User Classification Tier
                </label>
                <select
                  value={draftPrimaryClass}
                  onChange={(e) => setDraftPrimaryClass(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
                >
                  {governance.classOrder.map((cid) => {
                    const def = governance.classifications[cid];
                    return def ? (
                      <option key={cid} value={cid}>
                        {def.emoji} {def.label} — {def.description}
                      </option>
                    ) : null;
                  })}
                </select>
              </div>

              {/* Multi-Select Additional Lists */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                  Additional User Lists / Memberships (Multi-Select)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {governance.classOrder.map((cid) => {
                    if (cid === draftPrimaryClass) return null;
                    const def = governance.classifications[cid];
                    if (!def) return null;
                    const checked = draftExtraClasses.includes(cid);
                    return (
                      <button
                        key={cid}
                        type="button"
                        onClick={() =>
                          setDraftExtraClasses((prev) =>
                            checked ? prev.filter((x) => x !== cid) : [...prev, cid].slice(0, 9)
                          )
                        }
                        className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold ${
                          checked
                            ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300'
                            : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {def.emoji} {def.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Personality Keywords Multi-Picker */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                  Personality &amp; Character Keywords ({draftKeywords.length}/20)
                </label>
                <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                  {governance.availableKeywords.map((kw) => {
                    const selected = draftKeywords.includes(kw);
                    return (
                      <button
                        key={kw}
                        type="button"
                        onClick={() =>
                          setDraftKeywords((prev) =>
                            selected ? prev.filter((x) => x !== kw) : [...prev, kw].slice(0, 20)
                          )
                        }
                        className={`px-2.5 py-1 rounded-md border text-[11px] font-medium ${
                          selected
                            ? 'border-teal-600 bg-teal-600 text-white'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {kw}
                      </button>
                    );
                  })}
                </div>
                <div className="flex gap-2 mt-2">
                  <input
                    type="text"
                    maxLength={36}
                    value={draftCustomKeyword}
                    onChange={(e) => setDraftCustomKeyword(e.target.value)}
                    placeholder="Add extra trait directly to this user..."
                    className="flex-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs min-h-[36px]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const clean = draftCustomKeyword.trim().slice(0, 36);
                      if (clean && !draftKeywords.includes(clean)) {
                        setDraftKeywords((prev) => [...prev, clean].slice(0, 20));
                      }
                      setDraftCustomKeyword('');
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold min-h-[36px]"
                  >
                    + Trait
                  </button>
                </div>
              </div>

              {/* Public Endorsement & Visibility */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <input
                  type="text"
                  maxLength={160}
                  value={draftEndorsement}
                  onChange={(e) => setDraftEndorsement(e.target.value)}
                  placeholder="Optional public recognition headline..."
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs min-h-[38px]"
                />
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draftBadgeVisible}
                    onChange={(e) => setDraftBadgeVisible(e.target.checked)}
                    className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                  />
                  <span>Display classification &amp; traits publicly on profile</span>
                </label>
              </div>

              {/* Per-User Feature Access Overrides */}
              <div>
                <p className="text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                  Per-User Feature &amp; Tool Overrides (Inherit Tier / Force Allow / Force Block)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {FEATURE_ACCESS_META.map((meta) => {
                    const current = draftOverrides[meta.key];
                    return (
                      <div
                        key={meta.key}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 flex items-center justify-between gap-2"
                      >
                        <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-200 truncate">
                          {meta.label}
                        </span>
                        <select
                          aria-label={`Override ${meta.label}`}
                          value={current === true ? 'allow' : current === false ? 'block' : 'inherit'}
                          onChange={(e) => {
                            const v = e.target.value;
                            setDraftOverrides((prev) => {
                              const next = { ...prev };
                              if (v === 'allow') next[meta.key] = true;
                              else if (v === 'block') next[meta.key] = false;
                              else delete next[meta.key];
                              return next;
                            });
                          }}
                          className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px]"
                        >
                          <option value="inherit">Inherit Tier</option>
                          <option value="allow">Allow</option>
                          <option value="block">Block</option>
                        </select>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="submit"
                  disabled={savingMember || !isOnline}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-50 min-h-[42px]"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{savingMember ? 'Saving...' : `Save User Access & Traits`}</span>
                </button>
              </div>
            </form>
          )}
        </section>
      </div>
    </div>
  );
};
