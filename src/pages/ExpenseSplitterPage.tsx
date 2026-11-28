import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  History,
  Link2,
  Lock,
  MapPin,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { SplitterAnalytics } from '../components/splitter/SplitterAnalytics';
import { useTravel } from '../context/TravelContext';
import type {
  CurrencyCode,
  ExpenseGroup,
  ExpenseItem,
  ExpenseSplitMode,
  GroupMemberRole,
  GroupSettlementRecord,
  SettlementTransfer,
  SplitterExpenseCategory,
} from '../types/travel';
import { formatCurrency } from '../utils/budget';
import {
  SPLITTER_CATEGORIES,
  calculateGroupBalances,
  calculateMinimalSettlements,
  canRemoveMember,
  computeExpenseSharesCents,
  generateInviteCode,
} from '../utils/splitter';
import {
  sanitizeFirestoreId,
  validateExpenseInput,
  validateGroupCreationInput,
} from '../utils/validation';

const AVATAR_PALETTE = ['#0B192C', '#0D9488', '#0891B2', '#D97706', '#2563EB', '#7C3AED'];

export function ExpenseSplitterPage() {
  const {
    expenseGroups,
    saveExpenseGroup,
    deleteExpenseGroup,
    groupInvitations,
    createOrRegenerateGroupInvite,
    revokeGroupInvite,
    joinGroupByInviteCode,
    trips,
    savedBudgets,
    userProfile,
    isCloudSynced,
    navigate,
  } = useTravel();

  const [selectedGroupId, setSelectedGroupId] = useState<string>(expenseGroups[0]?.id || '');

  const activeGroup = useMemo(
    () => expenseGroups.find((g) => g.id === selectedGroupId) || expenseGroups[0] || null,
    [expenseGroups, selectedGroupId],
  );

  // RBAC role view switcher for testing & enforcing Owner vs Member permissions
  const [activeViewRole, setActiveViewRole] = useState<GroupMemberRole>('owner');
  const isOwnerRole = activeViewRole === 'owner';

  // Join by Invite Code state
  const [joinCode, setJoinCode] = useState('');
  const [joinName, setJoinName] = useState(userProfile.displayName.split(' ')[0] || 'Traveler');
  const [joinStatus, setJoinStatus] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const inviteParam = params.get('invite');
      if (inviteParam) {
        setJoinCode(inviteParam.toUpperCase());
      }
    } catch {
      // Ignore URL parsing issues
    }
  }, []);

  // Create group form state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDestination, setNewGroupDestination] = useState('');
  const [newGroupStartDate, setNewGroupStartDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [newGroupEndDate, setNewGroupEndDate] = useState(
    new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
  );
  const [newGroupCurrency, setNewGroupCurrency] = useState<CurrencyCode>(
    userProfile.preferredCurrency || 'INR',
  );
  const [selectedTripId, setSelectedTripId] = useState<string>('');
  const [newGroupEstimatedBudget, setNewGroupEstimatedBudget] = useState<string>('');
  const [draftMemberInput, setDraftMemberInput] = useState('');
  const [draftMembers, setDraftMembers] = useState<string[]>(() => [
    userProfile.displayName.split(' ')[0] || 'You',
    'Travel Companion',
  ]);
  const [groupError, setGroupError] = useState('');

  // Member management state
  const [newMemberName, setNewMemberName] = useState('');
  const [memberError, setMemberError] = useState('');
  const [selectedMemberFilterId, setSelectedMemberFilterId] = useState<string | null>(null);

  // Invite copy feedback
  const [copiedInvite, setCopiedInvite] = useState(false);

  // Add expense form state
  const [expTitle, setExpTitle] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expCategory, setExpCategory] = useState<SplitterExpenseCategory>('food');
  const [expPaidBy, setExpPaidBy] = useState('');
  const [expDate, setExpDate] = useState(new Date().toISOString().slice(0, 10));
  const [expDescription, setExpDescription] = useState('');
  const [expParticipants, setExpParticipants] = useState<string[]>([]);
  const [expSplitMode, setExpSplitMode] = useState<ExpenseSplitMode>('equal');
  const [customShareInputs, setCustomShareInputs] = useState<Record<string, string>>({});
  const [percentShareInputs, setPercentShareInputs] = useState<Record<string, string>>({});
  const [expError, setExpError] = useState('');

  // Settlement confirmation inline modal state (never auto-marked paid)
  const [confirmingTransfer, setConfirmingTransfer] = useState<SettlementTransfer | null>(null);
  const [confirmPaidDate, setConfirmPaidDate] = useState(new Date().toISOString().slice(0, 10));
  const [confirmNote, setConfirmNote] = useState('');

  const effectivePaidBy =
    expPaidBy && activeGroup?.members.some((m) => m.id === expPaidBy)
      ? expPaidBy
      : activeGroup?.members[0]?.id || '';

  const effectiveParticipants = useMemo(() => {
    if (!activeGroup) return [];
    if (expParticipants.length > 0) {
      const valid = expParticipants.filter((id) => activeGroup.members.some((m) => m.id === id));
      if (valid.length > 0) return valid;
    }
    return activeGroup.members.map((m) => m.id);
  }, [activeGroup, expParticipants]);

  const activeSettlements = useMemo(
    () => activeGroup?.settlements || [],
    [activeGroup],
  );

  const balances = useMemo(
    () =>
      activeGroup
        ? calculateGroupBalances(activeGroup.members, activeGroup.expenses, activeSettlements)
        : [],
    [activeGroup, activeSettlements],
  );

  const pendingSettlements = useMemo(
    () =>
      activeGroup
        ? calculateMinimalSettlements(activeGroup.members, activeGroup.expenses, activeSettlements)
        : [],
    [activeGroup, activeSettlements],
  );

  const totalSpend = useMemo(
    () =>
      activeGroup
        ? Math.round(activeGroup.expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0) * 100) /
          100
        : 0,
    [activeGroup],
  );

  const totalPendingAmount = useMemo(
    () =>
      Math.round(pendingSettlements.reduce((s, t) => s + t.amount, 0) * 100) / 100,
    [pendingSettlements],
  );

  const activeInvite = useMemo(() => {
    if (!activeGroup) return null;
    return groupInvitations.find((inv) => inv.groupId === activeGroup.id) || null;
  }, [activeGroup, groupInvitations]);

  // Linked trip or saved predictor budget comparison
  const linkedTrip = useMemo(() => {
    if (!activeGroup?.linkedTripId) return null;
    return trips.find((t) => t.id === activeGroup.linkedTripId) || null;
  }, [activeGroup, trips]);

  const linkedPredictorBudget = useMemo(() => {
    if (!activeGroup) return null;
    if (activeGroup.linkedTripId) {
      const matchByTrip = savedBudgets.find(
        (b) => b.importedTripId === activeGroup.linkedTripId,
      );
      if (matchByTrip) return matchByTrip;
    }
    if (activeGroup.destination) {
      const destLower = activeGroup.destination.toLowerCase();
      return (
        savedBudgets.find((b) => destLower.includes(b.destination.toLowerCase())) || null
      );
    }
    return null;
  }, [activeGroup, savedBudgets]);

  const benchmarkBudget = useMemo(() => {
    if (!activeGroup) return 0;
    if (typeof activeGroup.estimatedBudget === 'number' && activeGroup.estimatedBudget > 0) {
      return activeGroup.estimatedBudget;
    }
    if (linkedPredictorBudget && linkedPredictorBudget.totalEstimatedCost > 0) {
      return linkedPredictorBudget.totalEstimatedCost;
    }
    if (linkedTrip?.budgetBreakdown?.totalEstimatedCost) {
      return linkedTrip.budgetBreakdown.totalEstimatedCost;
    }
    if (linkedTrip?.budget) {
      return linkedTrip.budget;
    }
    return 0;
  }, [activeGroup, linkedPredictorBudget, linkedTrip]);

  // Handlers
  const handleSelectTripForNewGroup = (tripId: string) => {
    setSelectedTripId(tripId);
    if (!tripId) return;
    const trip = trips.find((t) => t.id === tripId);
    if (!trip) return;

    if (!newGroupName.trim()) {
      setNewGroupName(`${trip.destination} Group`);
    }
    setNewGroupDestination(trip.resolvedDestination || trip.destination);
    setNewGroupStartDate(trip.startDate);
    setNewGroupEndDate(trip.endDate);
    setNewGroupCurrency(trip.currency);

    const matchingSaved = savedBudgets.find((b) => b.importedTripId === trip.id);
    const estBudget =
      matchingSaved?.totalEstimatedCost ||
      trip.budgetBreakdown?.totalEstimatedCost ||
      trip.budget;
    if (estBudget > 0) {
      setNewGroupEstimatedBudget(String(Math.round(estBudget)));
    }

    const ownerName = userProfile.displayName.split(' ')[0] || 'You';
    const nextMembers = [ownerName];
    for (let i = 2; i <= Math.min(8, Math.max(2, trip.travelers)); i++) {
      nextMembers.push(`Traveler ${i}`);
    }
    setDraftMembers(nextMembers);
  };

  const handleAddDraftMember = () => {
    const clean = draftMemberInput.trim();
    if (!clean || draftMembers.length >= 20) return;
    if (draftMembers.some((m) => m.toLowerCase() === clean.toLowerCase())) return;
    setDraftMembers((prev) => [...prev, clean]);
    setDraftMemberInput('');
  };

  const handleRemoveDraftMember = (idx: number) => {
    if (idx === 0 || draftMembers.length <= 2) return;
    setDraftMembers((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setGroupError('');
    const check = validateGroupCreationInput({
      name: newGroupName,
      destination: newGroupDestination,
      startDate: newGroupStartDate,
      endDate: newGroupEndDate,
      memberNames: draftMembers,
    });
    if (!check.valid) {
      setGroupError(check.error || 'Please check group details.');
      return;
    }

    const linked = selectedTripId ? trips.find((t) => t.id === selectedTripId) : undefined;
    const estVal = Number(newGroupEstimatedBudget);
    const id = sanitizeFirestoreId(`grp_${Date.now()}`);
    const inviteCode = generateInviteCode(newGroupName);

    const newGrp: ExpenseGroup = {
      id,
      ownerId: userProfile.uid,
      memberUids: [userProfile.uid],
      name: newGroupName.trim(),
      destination: newGroupDestination.trim(),
      startDate: newGroupStartDate,
      endDate: newGroupEndDate,
      currency: newGroupCurrency,
      ...(linked ? { linkedTripId: linked.id, linkedTripTitle: linked.title } : {}),
      ...(Number.isFinite(estVal) && estVal > 0 ? { estimatedBudget: estVal } : {}),
      inviteCode,
      members: draftMembers.map((mName, idx) => ({
        id: sanitizeFirestoreId(`mem_${Date.now()}_${idx}`),
        name: mName,
        role: idx === 0 ? 'owner' : 'member',
        avatarColor: AVATAR_PALETTE[idx % AVATAR_PALETTE.length],
      })),
      expenses: [],
      settlements: [],
    };

    await saveExpenseGroup(newGrp);
    setSelectedGroupId(newGrp.id);
    setSelectedMemberFilterId(null);
    setShowCreateForm(false);
    setNewGroupName('');
    setNewGroupDestination('');
    setSelectedTripId('');
    setNewGroupEstimatedBudget('');
  };

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoinStatus(null);
    const res = await joinGroupByInviteCode(joinCode, joinName);
    if (!res.ok) {
      setJoinStatus({ type: 'err', msg: res.error || 'Could not join group.' });
      return;
    }
    if (res.groupId) {
      setSelectedGroupId(res.groupId);
      setSelectedMemberFilterId(null);
    }
    setJoinCode('');
    setJoinStatus({ type: 'ok', msg: 'Joined travel group successfully!' });
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup || !isOwnerRole) return;
    setMemberError('');
    const name = newMemberName.trim();
    if (name.length < 1 || name.length > 60) {
      setMemberError('Enter a member name.');
      return;
    }
    if (activeGroup.members.length >= 20) {
      setMemberError('Groups support up to 20 members.');
      return;
    }
    if (activeGroup.members.some((m) => m.name.toLowerCase() === name.toLowerCase())) {
      setMemberError(`${name} is already in this group.`);
      return;
    }
    await saveExpenseGroup({
      ...activeGroup,
      members: [
        ...activeGroup.members,
        {
          id: sanitizeFirestoreId(`mem_${Date.now()}`),
          name,
          role: 'member',
          avatarColor: AVATAR_PALETTE[activeGroup.members.length % AVATAR_PALETTE.length],
        },
      ],
    });
    setNewMemberName('');
  };

  const handleRemoveMember = async (memberId: string) => {
    if (!activeGroup || !isOwnerRole) return;
    setMemberError('');
    const guard = canRemoveMember(
      memberId,
      activeGroup.members,
      activeGroup.expenses,
      activeSettlements,
    );
    if (!guard.allowed) {
      setMemberError(guard.reason || 'Cannot remove member.');
      return;
    }
    await saveExpenseGroup({
      ...activeGroup,
      members: activeGroup.members.filter((m) => m.id !== memberId),
    });
    if (selectedMemberFilterId === memberId) {
      setSelectedMemberFilterId(null);
    }
  };

  const toggleParticipant = (memberId: string) => {
    const base = effectiveParticipants;
    const next = base.includes(memberId)
      ? base.filter((id) => id !== memberId)
      : [...base, memberId];
    if (next.length === 0) return; // Require at least 1 participant
    setExpParticipants(next);
  };

  const handleSelectSplitMode = (mode: ExpenseSplitMode) => {
    setExpSplitMode(mode);
    setExpError('');
    const totalNum = Number(expAmount) || 0;
    const count = Math.max(1, effectiveParticipants.length);
    if (mode === 'custom' && totalNum > 0) {
      const equalShares = computeExpenseSharesCents(
        { amount: totalNum, participantIds: effectiveParticipants, splitMode: 'equal' },
        effectiveParticipants,
      );
      const next: Record<string, string> = {};
      for (const pid of effectiveParticipants) {
        next[pid] = ((equalShares[pid] ?? 0) / 100).toFixed(2);
      }
      setCustomShareInputs(next);
    }
    if (mode === 'percentage') {
      const basePct = Math.floor((100 / count) * 10) / 10;
      const remainder = Math.round((100 - basePct * count) * 10) / 10;
      const next: Record<string, string> = {};
      effectiveParticipants.forEach((pid, idx) => {
        next[pid] = (idx === 0 ? basePct + remainder : basePct).toFixed(1);
      });
      setPercentShareInputs(next);
    }
  };

  const customAllocatedSum = useMemo(() => {
    return effectiveParticipants.reduce(
      (sum, pid) => sum + (Number(customShareInputs[pid]) || 0),
      0,
    );
  }, [effectiveParticipants, customShareInputs]);

  const percentageAllocatedSum = useMemo(() => {
    return effectiveParticipants.reduce(
      (sum, pid) => sum + (Number(percentShareInputs[pid]) || 0),
      0,
    );
  }, [effectiveParticipants, percentShareInputs]);

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup) return;
    setExpError('');
    const amountNum = Number(expAmount);

    const customShares: Record<string, number> = {};
    const percentageShares: Record<string, number> = {};
    if (expSplitMode === 'custom') {
      effectiveParticipants.forEach((pid) => {
        customShares[pid] = Number(customShareInputs[pid] || 0);
      });
    } else if (expSplitMode === 'percentage') {
      effectiveParticipants.forEach((pid) => {
        percentageShares[pid] = Number(percentShareInputs[pid] || 0);
      });
    }

    const check = validateExpenseInput({
      title: expTitle,
      amount: amountNum,
      paidById: effectivePaidBy,
      participantIds: effectiveParticipants,
      splitMode: expSplitMode,
      customShares: expSplitMode === 'custom' ? customShares : undefined,
      percentageShares: expSplitMode === 'percentage' ? percentageShares : undefined,
    });
    if (!check.valid) {
      setExpError(check.error || 'Invalid expense details.');
      return;
    }

    const newExp: ExpenseItem = {
      id: sanitizeFirestoreId(`exp_${Date.now()}`),
      title: expTitle.trim(),
      amount: Math.round(amountNum * 100) / 100,
      currency: activeGroup.currency,
      paidById: effectivePaidBy,
      participantIds: effectiveParticipants,
      category: expCategory,
      date: expDate || new Date().toISOString().slice(0, 10),
      ...(expDescription.trim() ? { description: expDescription.trim().slice(0, 240) } : {}),
      splitMode: expSplitMode,
      ...(expSplitMode === 'custom' ? { customShares } : {}),
      ...(expSplitMode === 'percentage' ? { percentageShares } : {}),
    };

    await saveExpenseGroup({
      ...activeGroup,
      expenses: [newExp, ...activeGroup.expenses],
    });
    setExpTitle('');
    setExpAmount('');
    setExpDescription('');
    setExpSplitMode('equal');
    setCustomShareInputs({});
    setPercentShareInputs({});
  };

  const handleDeleteExpense = async (expenseId: string) => {
    if (!activeGroup || !isOwnerRole) return;
    await saveExpenseGroup({
      ...activeGroup,
      expenses: activeGroup.expenses.filter((e) => e.id !== expenseId),
    });
  };

  const handleConfirmSettlement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup || !confirmingTransfer) return;

    const record: GroupSettlementRecord = {
      id: sanitizeFirestoreId(`stl_${Date.now()}`),
      fromId: confirmingTransfer.fromId,
      fromName: confirmingTransfer.fromName,
      toId: confirmingTransfer.toId,
      toName: confirmingTransfer.toName,
      amount: confirmingTransfer.amount,
      status: 'completed',
      paidDate: confirmPaidDate || new Date().toISOString().slice(0, 10),
      ...(confirmNote.trim() ? { note: confirmNote.trim().slice(0, 160) } : {}),
      confirmedBy: userProfile.displayName,
    };

    await saveExpenseGroup({
      ...activeGroup,
      settlements: [record, ...(activeGroup.settlements || [])],
    });
    setConfirmingTransfer(null);
    setConfirmNote('');
  };

  const handleRevertSettlement = async (settlementId: string) => {
    if (!activeGroup || !isOwnerRole) return;
    await saveExpenseGroup({
      ...activeGroup,
      settlements: (activeGroup.settlements || []).filter((s) => s.id !== settlementId),
    });
  };

  const handleLinkBenchmarkBudget = async (tripOrBudgetValue: string) => {
    if (!activeGroup || !tripOrBudgetValue) return;
    const [kind, itemId] = tripOrBudgetValue.split(':');
    if (kind === 'trip') {
      const trip = trips.find((t) => t.id === itemId);
      if (!trip) return;
      const matchingSaved = savedBudgets.find((b) => b.importedTripId === trip.id);
      const est =
        matchingSaved?.totalEstimatedCost ||
        trip.budgetBreakdown?.totalEstimatedCost ||
        trip.budget;
      await saveExpenseGroup({
        ...activeGroup,
        linkedTripId: trip.id,
        linkedTripTitle: trip.title,
        estimatedBudget: est,
        destination: activeGroup.destination || trip.destination,
        startDate: activeGroup.startDate || trip.startDate,
        endDate: activeGroup.endDate || trip.endDate,
      });
    } else if (kind === 'budget') {
      const bgt = savedBudgets.find((b) => b.id === itemId);
      if (!bgt) return;
      await saveExpenseGroup({
        ...activeGroup,
        linkedTripId: bgt.importedTripId || activeGroup.linkedTripId,
        linkedTripTitle: bgt.title,
        estimatedBudget: bgt.totalEstimatedCost,
        destination: activeGroup.destination || bgt.destination,
      });
    }
  };

  const handleCopyInviteLink = () => {
    if (!activeGroup) return;
    const code = activeInvite?.code || activeGroup.inviteCode || 'GOAT-7741';
    const url = `${window.location.origin}?invite=${encodeURIComponent(code)}`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url).catch(() => {});
    }
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 2000);
  };

  const activeAvgShare =
    activeGroup && activeGroup.members.length > 0
      ? Math.round((totalSpend / activeGroup.members.length) * 100) / 100
      : 0;

  const remainingGroupBudget =
    benchmarkBudget > 0 ? Math.round((benchmarkBudget - totalSpend) * 100) / 100 : 0;
  const budgetUtilizationPct =
    benchmarkBudget > 0 ? Math.round((totalSpend / benchmarkBudget) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Demo Persistence Notice */}
      {!isCloudSynced && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl bg-navy-900 text-white border border-navy-800">
          <div className="flex items-center gap-2.5 text-xs">
            <ShieldCheck className="w-4 h-4 text-teal-400 shrink-0" />
            <span>
              <strong>Local Demo Workspace:</strong> All group ledgers, splits, and confirmed settlements persist locally in your browser. Sign in with a verified account to sync across devices.
            </span>
          </div>
          <button
            type="button"
            onClick={() => navigate('auth')}
            className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold shrink-0 transition-colors"
          >
            Sign In to Sync
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Groups, Join Code, Create Group, Members & Invite */}
        <div className="lg:col-span-4 space-y-5">
          {/* Travel Groups Selector */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Travel Groups
                </h2>
                <p className="text-[11px] text-slate-500">
                  Select a shared trip ledger or create a new group
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateForm((v) => !v)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                {showCreateForm ? 'Close' : 'New Group'}
              </button>
            </div>

            <div className="space-y-2">
              {expenseGroups.map((grp) => {
                const active = activeGroup?.id === grp.id;
                const grpSpend = grp.expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
                return (
                  <div
                    key={grp.id}
                    className={`flex items-center justify-between gap-2 p-3 rounded-xl border transition-all ${
                      active
                        ? 'bg-navy-900 border-navy-900 text-white shadow-sm'
                        : 'bg-white border-slate-200 hover:border-teal-300'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedGroupId(grp.id);
                        setSelectedMemberFilterId(null);
                        setExpPaidBy('');
                        setExpParticipants([]);
                        setConfirmingTransfer(null);
                        setMemberError('');
                      }}
                      className="flex-1 text-left min-w-0"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold truncate">{grp.name}</span>
                        <span
                          className={`font-mono text-xs font-semibold tabular-nums shrink-0 ${
                            active ? 'text-teal-300' : 'text-teal-700'
                          }`}
                        >
                          {formatCurrency(grpSpend, grp.currency)}
                        </span>
                      </div>
                      <div
                        className={`text-[11px] mt-0.5 truncate ${
                          active ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        {grp.destination || 'Trip Group'} · {grp.members.length} members ·{' '}
                        {grp.expenses.length} bills
                      </div>
                    </button>
                    {expenseGroups.length > 1 && isOwnerRole && (
                      <button
                        type="button"
                        aria-label={`Delete group ${grp.name}`}
                        onClick={() => deleteExpenseGroup(grp.id)}
                        className={`p-1.5 rounded-lg transition-colors ${
                          active
                            ? 'text-slate-300 hover:text-white hover:bg-rose-500/30'
                            : 'text-slate-400 hover:text-rose-600 hover:bg-rose-50'
                        }`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Create Group Form */}
            {showCreateForm && (
              <form
                onSubmit={handleCreateGroup}
                className="mt-4 pt-4 border-t border-slate-200 space-y-3"
              >
                <div className="text-xs font-bold text-slate-900">
                  Create Shared Travel Group
                </div>
                {groupError && (
                  <p role="alert" className="text-xs text-rose-600 bg-rose-50 p-2 rounded-lg">
                    {groupError}
                  </p>
                )}

                <div>
                  <label
                    htmlFor="grp-trip-link"
                    className="block text-[11px] font-medium text-slate-600 mb-1"
                  >
                    Link Existing Trip (Optional)
                  </label>
                  <select
                    id="grp-trip-link"
                    value={selectedTripId}
                    onChange={(e) => handleSelectTripForNewGroup(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">-- Create standalone group --</option>
                    {trips.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title} ({t.destination} · {t.currency})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="grp-name"
                    className="block text-[11px] font-medium text-slate-600 mb-1"
                  >
                    Group Name
                  </label>
                  <input
                    id="grp-name"
                    type="text"
                    value={newGroupName}
                    onChange={(e) => setNewGroupName(e.target.value)}
                    placeholder="e.g., Manali Winter Squad"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label
                      htmlFor="grp-dest"
                      className="block text-[11px] font-medium text-slate-600 mb-1"
                    >
                      Destination
                    </label>
                    <input
                      id="grp-dest"
                      type="text"
                      value={newGroupDestination}
                      onChange={(e) => setNewGroupDestination(e.target.value)}
                      placeholder="e.g., Goa, India"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="grp-curr"
                      className="block text-[11px] font-medium text-slate-600 mb-1"
                    >
                      Currency
                    </label>
                    <select
                      id="grp-curr"
                      value={newGroupCurrency}
                      onChange={(e) => setNewGroupCurrency(e.target.value as CurrencyCode)}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="INR">INR (₹)</option>
                      <option value="USD">USD ($)</option>
                      <option value="EUR">EUR (€)</option>
                      <option value="JPY">JPY (¥)</option>
                      <option value="GBP">GBP (£)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label
                      htmlFor="grp-start"
                      className="block text-[11px] font-medium text-slate-600 mb-1"
                    >
                      Start Date
                    </label>
                    <input
                      id="grp-start"
                      type="date"
                      value={newGroupStartDate}
                      onChange={(e) => setNewGroupStartDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="grp-end"
                      className="block text-[11px] font-medium text-slate-600 mb-1"
                    >
                      End Date
                    </label>
                    <input
                      id="grp-end"
                      type="date"
                      value={newGroupEndDate}
                      onChange={(e) => setNewGroupEndDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="grp-est-budget"
                    className="block text-[11px] font-medium text-slate-600 mb-1"
                  >
                    Benchmark Estimated Budget ({newGroupCurrency}, Optional)
                  </label>
                  <input
                    id="grp-est-budget"
                    type="number"
                    min="0"
                    step="1"
                    value={newGroupEstimatedBudget}
                    onChange={(e) => setNewGroupEstimatedBudget(e.target.value)}
                    placeholder="e.g., 25000"
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <span className="block text-[11px] font-medium text-slate-600 mb-1">
                    Group Members ({draftMembers.length})
                  </span>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {draftMembers.map((m, idx) => (
                      <span
                        key={`${m}_${idx}`}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 text-xs font-medium text-slate-800"
                      >
                        {m}
                        {idx === 0 && (
                          <span className="text-[9px] uppercase font-bold text-teal-700">
                            Owner
                          </span>
                        )}
                        {idx > 0 && draftMembers.length > 2 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveDraftMember(idx)}
                            aria-label={`Remove ${m}`}
                            className="text-slate-400 hover:text-rose-600 ml-0.5"
                          >
                            ×
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={draftMemberInput}
                      onChange={(e) => setDraftMemberInput(e.target.value)}
                      placeholder="Add member name..."
                      className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={handleAddDraftMember}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-white text-xs font-medium"
                    >
                      Add
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold transition-colors"
                >
                  Create Travel Group
                </button>
              </form>
            )}

            {/* Join Group by Invite Code */}
            <form
              onSubmit={handleJoinByCode}
              className="mt-4 pt-4 border-t border-slate-100 space-y-2"
            >
              <div className="text-[11px] font-semibold text-slate-700 flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5 text-teal-600" />
                Join via Invitation Code
              </div>
              {joinStatus && (
                <p
                  className={`text-[11px] px-2.5 py-1.5 rounded-lg ${
                    joinStatus.type === 'ok'
                      ? 'bg-teal-50 text-teal-800'
                      : 'bg-rose-50 text-rose-700'
                  }`}
                >
                  {joinStatus.msg}
                </p>
              )}
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                  placeholder="e.g. GOAT-7741"
                  aria-label="Invitation code"
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg uppercase font-mono"
                />
                <input
                  type="text"
                  value={joinName}
                  onChange={(e) => setJoinName(e.target.value)}
                  placeholder="Your name"
                  aria-label="Your name for invite"
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="w-full py-1.5 rounded-lg border border-slate-300 hover:border-navy-900 text-slate-700 hover:text-navy-900 text-xs font-semibold transition-colors"
              >
                Join Group
              </button>
            </form>
          </div>

          {/* Member Profile Cards + RBAC Role Access Card */}
          {activeGroup && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-slate-900">
                  Group Members ({activeGroup.members.length})
                </h3>
                <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg text-[10px]">
                  <button
                    type="button"
                    onClick={() => setActiveViewRole('owner')}
                    className={`px-2 py-1 rounded-md font-semibold transition-colors ${
                      activeViewRole === 'owner'
                        ? 'bg-navy-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Owner
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveViewRole('member')}
                    className={`px-2 py-1 rounded-md font-semibold transition-colors ${
                      activeViewRole === 'member'
                        ? 'bg-navy-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Member
                  </button>
                </div>
              </div>

              {!isOwnerRole && (
                <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Member permission mode: You can record expenses &amp; confirm settlements. Owner controls are locked.
                  </span>
                </div>
              )}

              {memberError && (
                <div
                  role="alert"
                  className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800"
                >
                  {memberError}
                </div>
              )}

              <div className="space-y-2.5">
                {activeGroup.members.map((member, idx) => {
                  const bal = balances.find((b) => b.memberId === member.id);
                  const net = bal?.net ?? 0;
                  const paid = bal?.paid ?? 0;
                  const owed = bal?.owed ?? 0;
                  const role = member.role || (idx === 0 ? 'owner' : 'member');
                  const avatarBg =
                    member.avatarColor || AVATAR_PALETTE[idx % AVATAR_PALETTE.length];
                  const isFiltered = selectedMemberFilterId === member.id;

                  return (
                    <div
                      key={member.id}
                      className={`p-3 rounded-xl border transition-colors ${
                        isFiltered
                          ? 'border-teal-500 bg-teal-50/40'
                          : 'border-slate-200 bg-slate-50/50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className="w-9 h-9 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
                            style={{ backgroundColor: avatarBg }}
                          >
                            {member.name.slice(0, 2).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm font-bold text-slate-900 truncate">
                                {member.name}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                                  role === 'owner'
                                    ? 'bg-navy-900 text-white'
                                    : 'bg-slate-200 text-slate-700'
                                }`}
                              >
                                {role}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                              Paid {formatCurrency(paid, activeGroup.currency)} · Share{' '}
                              {formatCurrency(owed, activeGroup.currency)}
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div
                            className={`font-mono text-xs font-bold tabular-nums ${
                              net > 0
                                ? 'text-teal-700'
                                : net < 0
                                  ? 'text-rose-600'
                                  : 'text-slate-500'
                            }`}
                          >
                            {net > 0 ? '+' : ''}
                            {formatCurrency(net, activeGroup.currency)}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {net > 0 ? 'Receives' : net < 0 ? 'Pending' : 'Settled'}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 mt-2.5 pt-2 border-t border-slate-200/70">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedMemberFilterId(isFiltered ? null : member.id)
                          }
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                            isFiltered
                              ? 'text-teal-700'
                              : 'text-slate-600 hover:text-navy-900'
                          }`}
                        >
                          <History className="w-3 h-3" />
                          {isFiltered ? 'Showing History' : 'View History'}
                        </button>

                        {role !== 'owner' && isOwnerRole && (
                          <button
                            type="button"
                            onClick={() => handleRemoveMember(member.id)}
                            aria-label={`Remove ${member.name}`}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-rose-600"
                          >
                            <UserMinus className="w-3 h-3" />
                            Remove
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <form onSubmit={handleAddMember} className="pt-2 border-t border-slate-100 space-y-2">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newMemberName}
                    onChange={(e) => setNewMemberName(e.target.value)}
                    disabled={!isOwnerRole}
                    placeholder={isOwnerRole ? 'Add member name' : 'Owner only'}
                    aria-label="New member name"
                    className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-100"
                  />
                  <button
                    type="submit"
                    disabled={!isOwnerRole}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-navy-900 hover:bg-navy-800 disabled:opacity-50 text-white text-xs font-medium whitespace-nowrap"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Add
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Shareable Group Invitation Card */}
          {activeGroup && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Invite Travelers
                </h3>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${
                    activeInvite?.status === 'revoked'
                      ? 'bg-rose-100 text-rose-700'
                      : 'bg-teal-50 text-teal-700'
                  }`}
                >
                  {activeInvite?.status === 'revoked' ? 'Revoked' : 'Active'}
                </span>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                    Group Invite Code
                  </div>
                  <div className="font-mono text-sm font-bold text-navy-900 tracking-wider">
                    {activeInvite?.code || activeGroup.inviteCode || 'GOAT-7741'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCopyInviteLink}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-xs font-medium"
                >
                  {copiedInvite ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-teal-300" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy Link
                    </>
                  )}
                </button>
              </div>
              {isOwnerRole && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => createOrRegenerateGroupInvite(activeGroup)}
                    className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-lg border border-slate-200 hover:border-slate-300 text-xs font-medium text-slate-700"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Regenerate Code
                  </button>
                  {activeInvite?.status !== 'revoked' && (
                    <button
                      type="button"
                      onClick={() => revokeGroupInvite(activeGroup.id)}
                      className="px-3 py-1.5 rounded-lg border border-rose-200 text-xs font-medium text-rose-600 hover:bg-rose-50"
                    >
                      Revoke
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: Group Dashboard, Budget Comparison, Settlements, Add Expense, Analytics */}
        {activeGroup && (
          <div className="lg:col-span-8 space-y-6">
            {/* Group Dashboard Header & KPI Strip */}
            <div className="bg-gradient-to-br from-navy-900 via-navy-900 to-teal-900 text-white rounded-2xl p-6 shadow-md">
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-5 border-b border-white/10">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded bg-teal-500/20 border border-teal-400/30 text-teal-200 text-[11px] font-semibold uppercase tracking-wider">
                      {activeGroup.currency} Ledger
                    </span>
                    {activeGroup.linkedTripTitle && (
                      <span className="px-2.5 py-0.5 rounded bg-white/10 text-slate-200 text-[11px] font-medium">
                        Linked Trip: {activeGroup.linkedTripTitle}
                      </span>
                    )}
                  </div>
                  <h2 className="font-display text-2xl font-bold tracking-tight">
                    {activeGroup.name}
                  </h2>
                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
                    {activeGroup.destination && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-teal-400" />
                        {activeGroup.destination}
                      </span>
                    )}
                    {(activeGroup.startDate || activeGroup.endDate) && (
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-teal-400" />
                        {activeGroup.startDate || 'TBD'} → {activeGroup.endDate || 'TBD'}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-5">
                <div className="bg-white/10 backdrop-blur-xs rounded-xl p-3.5 border border-white/10">
                  <div className="text-[11px] text-slate-300">Total Group Spend</div>
                  <div className="font-mono text-lg font-bold text-white tabular-nums mt-1">
                    {formatCurrency(totalSpend, activeGroup.currency)}
                  </div>
                </div>
                <div className="bg-white/10 backdrop-blur-xs rounded-xl p-3.5 border border-white/10">
                  <div className="text-[11px] text-slate-300">Members</div>
                  <div className="font-mono text-lg font-bold text-white tabular-nums mt-1 flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-teal-300" />
                    {activeGroup.members.length}
                  </div>
                </div>
                <div className="bg-white/10 backdrop-blur-xs rounded-xl p-3.5 border border-white/10">
                  <div className="text-[11px] text-slate-300">Avg. Share / Member</div>
                  <div className="font-mono text-lg font-bold text-teal-300 tabular-nums mt-1">
                    {formatCurrency(activeAvgShare, activeGroup.currency)}
                  </div>
                </div>
                <div className="bg-white/10 backdrop-blur-xs rounded-xl p-3.5 border border-white/10">
                  <div className="text-[11px] text-slate-300">Pending Settlements</div>
                  <div className="font-mono text-lg font-bold text-amber-300 tabular-nums mt-1">
                    {pendingSettlements.length === 0
                      ? 'Settled'
                      : `${pendingSettlements.length} · ${formatCurrency(totalPendingAmount, activeGroup.currency)}`}
                  </div>
                </div>
              </div>
            </div>

            {/* Smart Expense Predictor Budget Comparison Card */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-700">
                    <Wallet className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-display text-sm font-bold text-slate-900">
                      Estimated Budget vs Actual Group Spend
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Benchmark comparison with Smart Expense Predictor (estimates are never counted as payments)
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    aria-label="Link trip or saved predictor budget"
                    value=""
                    onChange={(e) => handleLinkBenchmarkBudget(e.target.value)}
                    className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">Link Trip / Budget...</option>
                    {trips.map((t) => (
                      <option key={`t_${t.id}`} value={`trip:${t.id}`}>
                        Trip: {t.title} ({formatCurrency(t.budgetBreakdown?.totalEstimatedCost || t.budget, t.currency)})
                      </option>
                    ))}
                    {savedBudgets.map((b) => (
                      <option key={`b_${b.id}`} value={`budget:${b.id}`}>
                        Budget: {b.title} ({formatCurrency(b.totalEstimatedCost, b.currency)})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => navigate('budget')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-teal-600" />
                    Smart Budget
                  </button>
                </div>
              </div>

              {benchmarkBudget > 0 ? (
                <div className="space-y-3 pt-2 border-t border-slate-100">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-[11px] text-slate-500">Estimated Budget</div>
                      <div className="font-mono text-base font-bold text-slate-900 tabular-nums">
                        {formatCurrency(benchmarkBudget, activeGroup.currency)}
                      </div>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-[11px] text-slate-500">Actual Group Spend</div>
                      <div className="font-mono text-base font-bold text-teal-700 tabular-nums">
                        {formatCurrency(totalSpend, activeGroup.currency)}
                      </div>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-[11px] text-slate-500">
                        {remainingGroupBudget >= 0 ? 'Remaining Group Budget' : 'Over Estimated Budget'}
                      </div>
                      <div
                        className={`font-mono text-base font-bold tabular-nums ${
                          remainingGroupBudget >= 0 ? 'text-teal-700' : 'text-rose-600'
                        }`}
                      >
                        {formatCurrency(Math.abs(remainingGroupBudget), activeGroup.currency)}
                      </div>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] text-slate-600">
                      <span>Budget Utilization</span>
                      <span className="font-mono font-semibold tabular-nums">
                        {budgetUtilizationPct}%
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        key={activeGroup.id}
                        className={`h-full rounded-full transition-all duration-300 ${
                          budgetUtilizationPct > 100
                            ? 'bg-rose-500'
                            : budgetUtilizationPct >= 80
                              ? 'bg-amber-500'
                              : 'bg-teal-600'
                        }`}
                        style={{ width: `${Math.min(100, budgetUtilizationPct)}%` }}
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500 pt-2 border-t border-slate-100">
                  Link a saved trip or Smart Expense Predictor estimate above to compare actual group spending against your target budget.
                </p>
              )}
            </div>

            {/* Smart Settlement Engine Panel */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100">
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Smart Settlement Engine
                  </h3>
                  <p className="text-xs text-slate-500">
                    Minimum-transaction settlement plan · Confirm manually only after payment is sent
                  </p>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold ${
                    pendingSettlements.length === 0
                      ? 'bg-teal-50 text-teal-800 border border-teal-200'
                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                  }`}
                >
                  {pendingSettlements.length === 0 ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      All balances settled
                    </>
                  ) : (
                    <>
                      <AlertCircle className="w-3.5 h-3.5" />
                      {pendingSettlements.length} pending transfer
                      {pendingSettlements.length > 1 ? 's' : ''}
                    </>
                  )}
                </span>
              </div>

              {/* Pending Settlements */}
              {pendingSettlements.length > 0 && (
                <div className="space-y-2.5">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Pending Settlements
                  </div>
                  {pendingSettlements.map((s) => {
                    const isConfirming =
                      confirmingTransfer?.fromId === s.fromId &&
                      confirmingTransfer?.toId === s.toId;
                    return (
                      <div
                        key={`${s.fromId}_${s.toId}`}
                        className="p-3.5 rounded-xl bg-teal-50/70 border border-teal-200/80 space-y-3"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-center gap-2 text-sm text-slate-800">
                            <span className="font-bold text-slate-900">{s.fromName}</span>
                            <span className="text-xs text-slate-500">pays</span>
                            <ArrowRight className="w-4 h-4 text-teal-600" />
                            <span className="font-bold text-slate-900">{s.toName}</span>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="font-mono text-base font-bold text-teal-900 tabular-nums">
                              {formatCurrency(s.amount, activeGroup.currency)}
                            </span>
                            {!isConfirming && (
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmingTransfer(s);
                                  setConfirmPaidDate(new Date().toISOString().slice(0, 10));
                                  setConfirmNote('');
                                }}
                                className="px-3 py-1.5 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-xs font-semibold transition-colors"
                              >
                                Mark as Paid
                              </button>
                            )}
                          </div>
                        </div>

                        {isConfirming && (
                          <form
                            onSubmit={handleConfirmSettlement}
                            className="p-3 rounded-lg bg-white border border-teal-300 space-y-2.5"
                          >
                            <div className="text-xs font-bold text-slate-900">
                              Confirm Settlement: {s.fromName} paid {s.toName}{' '}
                              {formatCurrency(s.amount, activeGroup.currency)}?
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <div>
                                <label
                                  htmlFor="stl-date"
                                  className="block text-[10px] font-semibold text-slate-600 mb-1"
                                >
                                  Settlement Date
                                </label>
                                <input
                                  id="stl-date"
                                  type="date"
                                  required
                                  value={confirmPaidDate}
                                  onChange={(e) => setConfirmPaidDate(e.target.value)}
                                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                                />
                              </div>
                              <div>
                                <label
                                  htmlFor="stl-note"
                                  className="block text-[10px] font-semibold text-slate-600 mb-1"
                                >
                                  Payment Reference (Optional)
                                </label>
                                <input
                                  id="stl-note"
                                  type="text"
                                  value={confirmNote}
                                  onChange={(e) => setConfirmNote(e.target.value)}
                                  placeholder="e.g., UPI / Bank transfer"
                                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                                />
                              </div>
                            </div>
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setConfirmingTransfer(null)}
                                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50"
                              >
                                Cancel
                              </button>
                              <button
                                type="submit"
                                className="px-3.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold"
                              >
                                Confirm Settlement
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Completed Settlements */}
              {activeSettlements.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Completed Settlements ({activeSettlements.length})
                  </div>
                  <div className="space-y-2">
                    {activeSettlements.map((stl) => (
                      <div
                        key={stl.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                      >
                        <div className="flex items-center gap-2 text-slate-700">
                          <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
                          <span>
                            <strong>{stl.fromName}</strong> paid <strong>{stl.toName}</strong>{' '}
                            <span className="font-mono font-bold text-slate-900">
                              {formatCurrency(stl.amount, activeGroup.currency)}
                            </span>
                            <span className="text-slate-400 ml-2">· {stl.paidDate}</span>
                            {stl.note && (
                              <span className="text-slate-500 ml-2">({stl.note})</span>
                            )}
                          </span>
                        </div>
                        {isOwnerRole && (
                          <button
                            type="button"
                            onClick={() => handleRevertSettlement(stl.id)}
                            className="text-[11px] font-medium text-slate-500 hover:text-rose-600 self-end sm:self-auto"
                          >
                            Undo
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Record Shared Expense Form (Equal / Custom / Percentage) */}
            <form
              onSubmit={handleAddExpense}
              className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Record Shared Expense
                  </h3>
                  <p className="text-xs text-slate-500">
                    Split equally, by exact custom amounts, or by percentage
                  </p>
                </div>
                <div className="inline-flex rounded-lg bg-slate-100 p-1 text-xs font-semibold">
                  {(['equal', 'custom', 'percentage'] as ExpenseSplitMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => handleSelectSplitMode(mode)}
                      className={`px-3 py-1.5 rounded-md capitalize transition-colors ${
                        expSplitMode === mode
                          ? 'bg-navy-900 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {mode === 'equal'
                        ? 'Equally'
                        : mode === 'custom'
                          ? 'Custom'
                          : 'Percentage'}
                    </button>
                  ))}
                </div>
              </div>

              {expError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800"
                >
                  {expError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label htmlFor="exp-title" className="block text-xs font-medium text-slate-700 mb-1">
                    Expense Title
                  </label>
                  <input
                    id="exp-title"
                    type="text"
                    value={expTitle}
                    onChange={(e) => setExpTitle(e.target.value)}
                    placeholder="e.g., Beach Shack Dinner"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>
                <div>
                  <label htmlFor="exp-amount" className="block text-xs font-medium text-slate-700 mb-1">
                    Total Amount ({activeGroup.currency})
                  </label>
                  <input
                    id="exp-amount"
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    placeholder="1200.00"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="exp-cat" className="block text-xs font-medium text-slate-700 mb-1">
                    Category
                  </label>
                  <select
                    id="exp-cat"
                    value={expCategory}
                    onChange={(e) => setExpCategory(e.target.value as SplitterExpenseCategory)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {SPLITTER_CATEGORIES.map((cat) => (
                      <option key={cat.key} value={cat.key}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="exp-paidby" className="block text-xs font-medium text-slate-700 mb-1">
                    Paid By
                  </label>
                  <select
                    id="exp-paidby"
                    value={effectivePaidBy}
                    onChange={(e) => setExpPaidBy(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {activeGroup.members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="exp-date" className="block text-xs font-medium text-slate-700 mb-1">
                    Date
                  </label>
                  <input
                    id="exp-date"
                    type="date"
                    value={expDate}
                    onChange={(e) => setExpDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="exp-desc" className="block text-xs font-medium text-slate-700 mb-1">
                  Description / Notes (Optional)
                </label>
                <input
                  id="exp-desc"
                  type="text"
                  value={expDescription}
                  onChange={(e) => setExpDescription(e.target.value)}
                  placeholder="Optional receipt notes or venue details"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-medium text-slate-700">
                    Participants Sharing This Expense ({effectiveParticipants.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setExpParticipants(activeGroup.members.map((m) => m.id))}
                    className="text-[11px] font-semibold text-teal-700 hover:underline"
                  >
                    Select All
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {activeGroup.members.map((m) => {
                    const checked = effectiveParticipants.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => toggleParticipant(m.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                          checked
                            ? 'bg-navy-900 border-navy-900 text-white'
                            : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        {m.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Dynamic Split Preview / Custom & Percentage Inputs */}
              {expSplitMode === 'equal' && Number(expAmount) > 0 && (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 flex items-center justify-between">
                  <span>Equal Split Preview ({effectiveParticipants.length} travelers)</span>
                  <span className="font-mono font-bold text-teal-700 tabular-nums">
                    {formatCurrency(
                      Number(expAmount) / Math.max(1, effectiveParticipants.length),
                      activeGroup.currency,
                    )}{' '}
                    / person
                  </span>
                </div>
              )}

              {expSplitMode === 'custom' && (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-800">Custom Exact Amounts</span>
                    <span
                      className={`font-mono font-bold tabular-nums ${
                        Math.abs(customAllocatedSum - (Number(expAmount) || 0)) <= 0.02
                          ? 'text-teal-700'
                          : 'text-rose-600'
                      }`}
                    >
                      Allocated {formatCurrency(customAllocatedSum, activeGroup.currency)} /{' '}
                      {formatCurrency(Number(expAmount) || 0, activeGroup.currency)}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {effectiveParticipants.map((pid) => {
                      const member = activeGroup.members.find((m) => m.id === pid);
                      return (
                        <div key={pid} className="flex items-center justify-between gap-2">
                          <label
                            htmlFor={`custom-share-${pid}`}
                            className="text-xs font-medium text-slate-700 truncate"
                          >
                            {member?.name}
                          </label>
                          <input
                            id={`custom-share-${pid}`}
                            type="number"
                            min="0"
                            step="0.01"
                            value={customShareInputs[pid] ?? ''}
                            onChange={(e) =>
                              setCustomShareInputs((prev) => ({
                                ...prev,
                                [pid]: e.target.value,
                              }))
                            }
                            placeholder="0.00"
                            className="w-28 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono text-right bg-white"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {expSplitMode === 'percentage' && (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-800">Percentage Split Shares</span>
                    <span
                      className={`font-mono font-bold tabular-nums ${
                        Math.abs(percentageAllocatedSum - 100) <= 0.1
                          ? 'text-teal-700'
                          : 'text-rose-600'
                      }`}
                    >
                      Total: {percentageAllocatedSum.toFixed(1)}% / 100.0%
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {effectiveParticipants.map((pid) => {
                      const member = activeGroup.members.find((m) => m.id === pid);
                      const pctVal = Number(percentShareInputs[pid] || 0);
                      const previewAmt = ((Number(expAmount) || 0) * pctVal) / 100;
                      return (
                        <div key={pid} className="flex items-center justify-between gap-2">
                          <label
                            htmlFor={`pct-share-${pid}`}
                            className="text-xs font-medium text-slate-700 truncate"
                          >
                            {member?.name}
                            {Number(expAmount) > 0 && (
                              <span className="block text-[10px] font-mono text-slate-400">
                                {formatCurrency(previewAmt, activeGroup.currency)}
                              </span>
                            )}
                          </label>
                          <div className="flex items-center gap-1">
                            <input
                              id={`pct-share-${pid}`}
                              type="number"
                              min="0"
                              max="100"
                              step="0.1"
                              value={percentShareInputs[pid] ?? ''}
                              onChange={(e) =>
                                setPercentShareInputs((prev) => ({
                                  ...prev,
                                  [pid]: e.target.value,
                                }))
                              }
                              placeholder="25"
                              className="w-20 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono text-right bg-white"
                            />
                            <span className="text-xs text-slate-500">%</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <button
                type="submit"
                className="px-5 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold transition-colors"
              >
                Record Shared Expense
              </button>
            </form>

            {/* Analytics & Expense History Timeline */}
            <SplitterAnalytics
              currency={activeGroup.currency}
              members={activeGroup.members}
              expenses={activeGroup.expenses}
              balances={balances}
              selectedMemberFilterId={selectedMemberFilterId}
              onClearMemberFilter={() => setSelectedMemberFilterId(null)}
              onSelectMemberFilter={(id) => setSelectedMemberFilterId(id)}
              onDeleteExpense={handleDeleteExpense}
              canDeleteExpense={() => isOwnerRole}
            />
          </div>
        )}
      </div>
    </div>
  );
}
