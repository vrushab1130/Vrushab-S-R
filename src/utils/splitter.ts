import type {
  ExpenseItem,
  ExpenseSplitMode,
  GroupMember,
  GroupSettlementRecord,
  MemberBalance,
  SettlementTransfer,
  SplitterExpenseCategory,
} from '../types/travel';

export const SPLITTER_CATEGORIES: {
  key: Exclude<SplitterExpenseCategory, 'transport' | 'sightseeing'>;
  label: string;
  color: string;
}[] = [
  { key: 'transportation', label: 'Transportation', color: '#0D9488' },
  { key: 'accommodation', label: 'Accommodation', color: '#0B192C' },
  { key: 'food', label: 'Food', color: '#0891B2' },
  { key: 'shopping', label: 'Shopping', color: '#D97706' },
  { key: 'activities', label: 'Activities', color: '#2563EB' },
  { key: 'entertainment', label: 'Entertainment', color: '#7C3AED' },
  { key: 'misc', label: 'Miscellaneous', color: '#64748B' },
];

export function normalizeSplitterCategory(
  raw: SplitterExpenseCategory,
): Exclude<SplitterExpenseCategory, 'transport' | 'sightseeing'> {
  if (raw === 'transport') return 'transportation';
  if (raw === 'sightseeing') return 'activities';
  return raw;
}

function toCents(amount: number): number {
  return Math.round((Number.isFinite(amount) ? amount : 0) * 100);
}

function fromCents(cents: number): number {
  return Math.round(cents) / 100;
}

/**
 * Computes exact cent-conserving per-participant share allocation for Equal, Custom, or Percentage split modes.
 */
export function computeExpenseSharesCents(
  expense: Pick<ExpenseItem, 'amount' | 'participantIds' | 'splitMode' | 'customShares' | 'percentageShares'>,
  validParticipantIds: string[],
): Record<string, number> {
  const result: Record<string, number> = {};
  if (validParticipantIds.length === 0) return result;

  const totalCents = toCents(expense.amount);
  if (totalCents <= 0) return result;

  const mode: ExpenseSplitMode = expense.splitMode || 'equal';

  if (mode === 'custom' && expense.customShares) {
    let sumCents = 0;
    for (const id of validParticipantIds) {
      const c = Math.max(0, toCents(expense.customShares[id] ?? 0));
      result[id] = c;
      sumCents += c;
    }
    // If valid within 1 cent rounding drift, reconcile cleanly to totalCents
    if (Math.abs(sumCents - totalCents) <= validParticipantIds.length) {
      const diff = totalCents - sumCents;
      if (diff !== 0) {
        result[validParticipantIds[0]] = Math.max(0, result[validParticipantIds[0]] + diff);
      }
      return result;
    }
    if (sumCents > 0) {
      return result;
    }
  }

  if (mode === 'percentage' && expense.percentageShares) {
    let allocated = 0;
    let maxIdx = 0;
    let maxPct = -1;
    validParticipantIds.forEach((id, idx) => {
      const pct = Math.max(0, Number(expense.percentageShares?.[id] ?? 0));
      if (pct > maxPct) {
        maxPct = pct;
        maxIdx = idx;
      }
      const shareCents = Math.round((totalCents * pct) / 100);
      result[id] = shareCents;
      allocated += shareCents;
    });
    const remainder = totalCents - allocated;
    if (remainder !== 0) {
      const targetId = validParticipantIds[maxIdx] || validParticipantIds[0];
      result[targetId] = Math.max(0, result[targetId] + remainder);
    }
    return result;
  }

  // Default: Equal split with deterministic penny distribution
  const baseShare = Math.floor(totalCents / validParticipantIds.length);
  const remainder = totalCents - baseShare * validParticipantIds.length;
  validParticipantIds.forEach((participantId, idx) => {
    const extraCent = idx < remainder ? 1 : 0;
    result[participantId] = baseShare + extraCent;
  });
  return result;
}

export function calculateGroupBalances(
  members: GroupMember[],
  expenses: ExpenseItem[],
  confirmedSettlements: GroupSettlementRecord[] = [],
): MemberBalance[] {
  const memberMap: Record<
    string,
    {
      name: string;
      role: 'owner' | 'member';
      paidCents: number;
      owedCents: number;
      settledOutCents: number;
      settledInCents: number;
    }
  > = {};

  members.forEach((m, idx) => {
    memberMap[m.id] = {
      name: m.name,
      role: m.role || (idx === 0 ? 'owner' : 'member'),
      paidCents: 0,
      owedCents: 0,
      settledOutCents: 0,
      settledInCents: 0,
    };
  });

  for (const expense of expenses) {
    const amountCents = toCents(expense.amount);
    if (amountCents <= 0) continue;

    const validParticipants = expense.participantIds.filter((id) => Boolean(memberMap[id]));
    if (validParticipants.length === 0) continue;

    if (memberMap[expense.paidById]) {
      memberMap[expense.paidById].paidCents += amountCents;
    }

    const sharesCents = computeExpenseSharesCents(expense, validParticipants);
    for (const participantId of validParticipants) {
      memberMap[participantId].owedCents += sharesCents[participantId] ?? 0;
    }
  }

  for (const s of confirmedSettlements) {
    if (s.status !== 'completed') continue;
    const amtCents = toCents(s.amount);
    if (amtCents <= 0) continue;
    if (memberMap[s.fromId]) {
      memberMap[s.fromId].settledOutCents += amtCents;
    }
    if (memberMap[s.toId]) {
      memberMap[s.toId].settledInCents += amtCents;
    }
  }

  return members.map((m) => {
    const record = memberMap[m.id];
    const rawNetCents = record.paidCents - record.owedCents;
    const netCents = rawNetCents + record.settledOutCents - record.settledInCents;
    return {
      memberId: m.id,
      name: m.name,
      role: record.role,
      paid: fromCents(record.paidCents),
      owed: fromCents(record.owedCents),
      settledOut: fromCents(record.settledOutCents),
      settledIn: fromCents(record.settledInCents),
      rawNet: fromCents(rawNetCents),
      net: fromCents(netCents),
    };
  });
}

export function calculateMinimalSettlements(
  members: GroupMember[],
  expenses: ExpenseItem[],
  confirmedSettlements: GroupSettlementRecord[] = [],
): SettlementTransfer[] {
  const balances = calculateGroupBalances(members, expenses, confirmedSettlements);

  const debtors = balances
    .filter((b) => toCents(b.net) < 0)
    .map((b) => ({ id: b.memberId, name: b.name, cents: Math.abs(toCents(b.net)) }))
    .sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name));

  const creditors = balances
    .filter((b) => toCents(b.net) > 0)
    .map((b) => ({ id: b.memberId, name: b.name, cents: toCents(b.net) }))
    .sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name));

  const transfers: SettlementTransfer[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const settleCents = Math.min(debtor.cents, creditor.cents);

    if (settleCents > 0) {
      transfers.push({
        fromId: debtor.id,
        fromName: debtor.name,
        toId: creditor.id,
        toName: creditor.name,
        amount: fromCents(settleCents),
      });
    }

    debtor.cents -= settleCents;
    creditor.cents -= settleCents;

    if (debtor.cents === 0) i++;
    if (creditor.cents === 0) j++;
  }

  return transfers;
}

export function calculateCategoryBreakdown(expenses: ExpenseItem[]): {
  key: Exclude<SplitterExpenseCategory, 'transport' | 'sightseeing'>;
  label: string;
  color: string;
  amount: number;
  count: number;
}[] {
  const totals: Record<string, { amountCents: number; count: number }> = {};
  for (const cat of SPLITTER_CATEGORIES) {
    totals[cat.key] = { amountCents: 0, count: 0 };
  }

  for (const exp of expenses) {
    const norm = normalizeSplitterCategory(exp.category);
    const cents = toCents(exp.amount);
    if (cents <= 0) continue;
    totals[norm].amountCents += cents;
    totals[norm].count += 1;
  }

  return SPLITTER_CATEGORIES.map((cat) => ({
    key: cat.key,
    label: cat.label,
    color: cat.color,
    amount: fromCents(totals[cat.key].amountCents),
    count: totals[cat.key].count,
  }));
}

export function generateInviteCode(groupName: string): string {
  const prefix =
    groupName
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 4) || 'TRIP';
  const suffix = Math.random().toString(36).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4).padEnd(4, '7');
  return `${prefix}-${suffix}`;
}

export function canRemoveMember(
  memberId: string,
  members: GroupMember[],
  expenses: ExpenseItem[],
  confirmedSettlements: GroupSettlementRecord[] = [],
): { allowed: boolean; reason?: string } {
  const target = members.find((m) => m.id === memberId);
  if (!target) return { allowed: false, reason: 'Member not found.' };
  if (target.role === 'owner' || members[0]?.id === memberId) {
    return { allowed: false, reason: 'The group owner cannot be removed.' };
  }
  if (members.length <= 2) {
    return { allowed: false, reason: 'A group requires at least 2 members to split expenses.' };
  }
  const hasPaidOrShared = expenses.some(
    (e) => e.paidById === memberId || e.participantIds.includes(memberId),
  );
  if (hasPaidOrShared) {
    const bal = calculateGroupBalances(members, expenses, confirmedSettlements).find(
      (b) => b.memberId === memberId,
    );
    if (bal && Math.abs(toCents(bal.net)) > 0) {
      return {
        allowed: false,
        reason: `${target.name} still has an unsettled balance. Settle their balance before removing.`,
      };
    }
    return {
      allowed: false,
      reason: `${target.name} is referenced in existing group expenses. Remove or edit those expenses first.`,
    };
  }
  return { allowed: true };
}
