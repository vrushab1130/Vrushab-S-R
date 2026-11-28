import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Filter,
  PieChart,
  Search,
  Trash2,
  TrendingUp,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  CurrencyCode,
  ExpenseItem,
  GroupMember,
  MemberBalance,
} from '../../types/travel';
import { formatCurrency } from '../../utils/budget';
import {
  SPLITTER_CATEGORIES,
  calculateCategoryBreakdown,
  computeExpenseSharesCents,
  normalizeSplitterCategory,
} from '../../utils/splitter';

interface SplitterAnalyticsProps {
  currency: CurrencyCode;
  members: GroupMember[];
  expenses: ExpenseItem[];
  balances: MemberBalance[];
  selectedMemberFilterId: string | null;
  onClearMemberFilter: () => void;
  onSelectMemberFilter: (memberId: string) => void;
  onDeleteExpense: (expenseId: string) => void;
  canDeleteExpense: (expense: ExpenseItem) => boolean;
}

export function SplitterAnalytics({
  currency,
  members,
  expenses,
  balances,
  selectedMemberFilterId,
  onClearMemberFilter,
  onSelectMemberFilter,
  onDeleteExpense,
  canDeleteExpense,
}: SplitterAnalyticsProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [hoveredCat, setHoveredCat] = useState<string | null>(null);

  const totalSpend = useMemo(
    () => expenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0),
    [expenses],
  );

  const categoryBreakdown = useMemo(
    () => calculateCategoryBreakdown(expenses),
    [expenses],
  );

  const activeCategories = useMemo(
    () => categoryBreakdown.filter((c) => c.amount > 0),
    [categoryBreakdown],
  );

  // SVG Donut arc calculations (circumference = 2 * PI * 42 ≈ 263.89)
  const donutSlices = useMemo(() => {
    const r = 42;
    const circumference = 2 * Math.PI * r;
    let offset = 0;
    return activeCategories.map((cat) => {
      const ratio = totalSpend > 0 ? cat.amount / totalSpend : 0;
      const dash = ratio * circumference;
      const slice = {
        ...cat,
        ratio,
        percent: totalSpend > 0 ? Math.round(ratio * 1000) / 10 : 0,
        dashArray: `${dash} ${Math.max(0, circumference - dash)}`,
        dashOffset: -offset,
      };
      offset += dash;
      return slice;
    });
  }, [activeCategories, totalSpend]);

  const maxMemberAmount = useMemo(() => {
    let maxVal = 1;
    for (const b of balances) {
      maxVal = Math.max(maxVal, b.paid, b.owed);
    }
    return maxVal;
  }, [balances]);

  const filteredExpenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...expenses]
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.id.localeCompare(a.id))
      .filter((exp) => {
        if (categoryFilter !== 'all' && normalizeSplitterCategory(exp.category) !== categoryFilter) {
          return false;
        }
        if (
          selectedMemberFilterId &&
          exp.paidById !== selectedMemberFilterId &&
          !exp.participantIds.includes(selectedMemberFilterId)
        ) {
          return false;
        }
        if (q) {
          const payerName = members.find((m) => m.id === exp.paidById)?.name || '';
          const haystack = `${exp.title} ${exp.description || ''} ${payerName}`.toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      });
  }, [expenses, categoryFilter, selectedMemberFilterId, searchQuery, members]);

  const filteredMemberName = selectedMemberFilterId
    ? members.find((m) => m.id === selectedMemberFilterId)?.name || 'Member'
    : null;

  return (
    <div className="space-y-6">
      {/* Row 1: Category Donut Chart + Category-wise Breakdown */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-700">
                <PieChart className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Category Spend Distribution
                </h3>
                <p className="text-[11px] text-slate-500">
                  Interactive group expenditure breakdown across 7 categories
                </p>
              </div>
            </div>
          </div>

          {totalSpend <= 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
              Record expenses to view category distribution.
            </div>
          ) : (
            <div className="flex flex-col items-center gap-5">
              <div className="relative w-40 h-40 shrink-0">
                <svg viewBox="0 0 110 110" className="w-full h-full -rotate-90" role="img" aria-label="Group expense category pie chart">
                  <circle
                    cx="55"
                    cy="55"
                    r="42"
                    fill="none"
                    stroke="#F1F5F9"
                    strokeWidth="16"
                  />
                  {donutSlices.map((slice) => (
                    <circle
                      key={slice.key}
                      cx="55"
                      cy="55"
                      r="42"
                      fill="none"
                      stroke={slice.color}
                      strokeWidth={hoveredCat === slice.key ? '19' : '16'}
                      strokeDasharray={slice.dashArray}
                      strokeDashoffset={slice.dashOffset}
                      className="transition-all duration-200 cursor-pointer"
                      onMouseEnter={() => setHoveredCat(slice.key)}
                      onMouseLeave={() => setHoveredCat(null)}
                    />
                  ))}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-2">
                  <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                    {hoveredCat
                      ? categoryBreakdown.find((c) => c.key === hoveredCat)?.label
                      : 'Total Spend'}
                  </span>
                  <span className="font-mono text-xs font-bold text-slate-900 tabular-nums mt-0.5">
                    {formatCurrency(
                      hoveredCat
                        ? categoryBreakdown.find((c) => c.key === hoveredCat)?.amount || 0
                        : totalSpend,
                      currency,
                    )}
                  </span>
                </div>
              </div>

              <div className="w-full space-y-2.5">
                {categoryBreakdown.map((cat) => {
                  const pct = totalSpend > 0 ? Math.round((cat.amount / totalSpend) * 100) : 0;
                  return (
                    <div
                      key={cat.key}
                      onMouseEnter={() => setHoveredCat(cat.key)}
                      onMouseLeave={() => setHoveredCat(null)}
                      className="space-y-1 cursor-default"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="flex items-center gap-2 font-medium text-slate-700 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: cat.color }}
                          />
                          <span className="truncate">{cat.label}</span>
                          {cat.count > 0 && (
                            <span className="text-[10px] text-slate-400 shrink-0">({cat.count})</span>
                          )}
                        </span>
                        <span className="font-mono font-semibold text-slate-800 tabular-nums whitespace-nowrap shrink-0">
                          {formatCurrency(cat.amount, currency)}{' '}
                          <span className="text-[10px] text-slate-400 font-normal">({pct}%)</span>
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: cat.color,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Individual Contribution Chart */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-navy-900/5 border border-slate-200 flex items-center justify-center text-navy-900">
                <TrendingUp className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Individual Contribution vs Fair Share
                </h3>
                <p className="text-[11px] text-slate-500">
                  Click any member bar to inspect their expense history
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-600">
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-xs bg-teal-600 inline-block" />
                Paid
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-xs bg-navy-900/75 inline-block" />
                Share
              </span>
            </div>
          </div>

          <div className="space-y-3.5">
            {balances.map((b) => {
              const paidPct = Math.min(100, Math.round((b.paid / maxMemberAmount) * 100));
              const owedPct = Math.min(100, Math.round((b.owed / maxMemberAmount) * 100));
              const isSelected = selectedMemberFilterId === b.memberId;
              return (
                <button
                  key={b.memberId}
                  type="button"
                  onClick={() =>
                    isSelected ? onClearMemberFilter() : onSelectMemberFilter(b.memberId)
                  }
                  className={`w-full text-left p-2.5 rounded-lg border transition-colors ${
                    isSelected
                      ? 'border-teal-500 bg-teal-50/40'
                      : 'border-slate-100 hover:border-slate-300 bg-slate-50/40'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-semibold text-slate-800">{b.name}</span>
                    <span
                      className={`font-mono font-bold tabular-nums ${
                        b.net > 0 ? 'text-teal-700' : b.net < 0 ? 'text-rose-600' : 'text-slate-600'
                      }`}
                    >
                      Net {b.net > 0 ? '+' : ''}
                      {formatCurrency(b.net, currency)}
                    </span>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="w-10 text-slate-500">Paid</span>
                      <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-teal-600 rounded-full transition-all duration-300"
                          style={{ width: `${paidPct}%` }}
                        />
                      </div>
                      <span className="w-20 text-right font-mono text-slate-700 tabular-nums">
                        {formatCurrency(b.paid, currency)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="w-10 text-slate-500">Share</span>
                      <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-navy-900/75 rounded-full transition-all duration-300"
                          style={{ width: `${owedPct}%` }}
                        />
                      </div>
                      <span className="w-20 text-right font-mono text-slate-700 tabular-nums">
                        {formatCurrency(b.owed, currency)}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Row 2: Member Balance Summary Table */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="font-display text-sm font-bold text-slate-900">
              Member Balance Summary Table
            </h3>
            <p className="text-[11px] text-slate-500">
              Balances conserve group spend exactly (total net balances equal zero)
            </p>
          </div>
          <span className="text-[11px] font-mono text-slate-500 tabular-nums">
            Sum Net: {formatCurrency(balances.reduce((s, b) => s + b.net, 0), currency)}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[10px]">
                <th className="py-2.5 pr-3 font-semibold">Member</th>
                <th className="py-2.5 px-3 font-semibold">Role</th>
                <th className="py-2.5 px-3 font-semibold text-right">Total Paid</th>
                <th className="py-2.5 px-3 font-semibold text-right">Total Share</th>
                <th className="py-2.5 px-3 font-semibold text-right">Settled</th>
                <th className="py-2.5 pl-3 font-semibold text-right">Net Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {balances.map((b) => {
                const settledNet = b.settledOut - b.settledIn;
                return (
                  <tr key={b.memberId} className="hover:bg-slate-50/70">
                    <td className="py-2.5 pr-3 font-semibold text-slate-900">{b.name}</td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide ${
                          b.role === 'owner'
                            ? 'bg-navy-900 text-white'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {b.role}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                      {formatCurrency(b.paid, currency)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {formatCurrency(b.owed, currency)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500">
                      {settledNet === 0
                        ? '—'
                        : `${settledNet > 0 ? '+' : ''}${formatCurrency(settledNet, currency)}`}
                    </td>
                    <td className="py-2.5 pl-3 text-right font-mono font-bold tabular-nums">
                      <span
                        className={
                          b.net > 0
                            ? 'text-teal-700'
                            : b.net < 0
                              ? 'text-rose-600'
                              : 'text-slate-500'
                        }
                      >
                        {b.net > 0 ? '+' : ''}
                        {formatCurrency(b.net, currency)}
                      </span>
                      <span className="block text-[10px] font-sans font-normal text-slate-400">
                        {b.net > 0 ? 'Receives' : b.net < 0 ? 'Owes' : 'Settled'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Row 3: Expense History Timeline */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="font-display text-sm font-bold text-slate-900">
              Expense History Timeline ({filteredExpenses.length})
            </h3>
            <p className="text-[11px] text-slate-500">
              Chronological audit trail with per-participant share allocation
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {filteredMemberName && (
              <button
                type="button"
                onClick={onClearMemberFilter}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-teal-50 border border-teal-200 text-xs font-medium text-teal-800 hover:bg-teal-100"
              >
                <UserCheck className="w-3.5 h-3.5" />
                {filteredMemberName}
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search expenses..."
                aria-label="Search group expenses"
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 w-44"
              />
            </div>
            <div className="relative flex items-center">
              <Filter className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter expenses by category"
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="all">All Categories</option>
                {SPLITTER_CATEGORIES.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {filteredExpenses.length === 0 ? (
          <p className="text-xs text-slate-500 py-8 text-center border border-dashed border-slate-200 rounded-lg">
            No expenses match the active filters.
          </p>
        ) : (
          <div className="relative pl-5 border-l-2 border-slate-200 space-y-4">
            {filteredExpenses.map((exp) => {
              const payerName = members.find((m) => m.id === exp.paidById)?.name || 'Unknown';
              const normCat = normalizeSplitterCategory(exp.category);
              const catMeta = SPLITTER_CATEGORIES.find((c) => c.key === normCat);
              const validParticipants = exp.participantIds.filter((id) =>
                members.some((m) => m.id === id),
              );
              const sharesCents = computeExpenseSharesCents(exp, validParticipants);
              const splitLabel =
                exp.splitMode === 'custom'
                  ? 'Custom Split'
                  : exp.splitMode === 'percentage'
                    ? 'Percentage Split'
                    : 'Equal Split';

              return (
                <div key={exp.id} className="relative bg-slate-50/60 border border-slate-200 rounded-xl p-4">
                  <span
                    className="w-3 h-3 rounded-full border-2 border-white absolute -left-[27px] top-5 shadow-xs"
                    style={{ backgroundColor: catMeta?.color || '#0D9488' }}
                  />
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">{exp.title}</span>
                        <span
                          className="px-2 py-0.5 rounded text-[10px] font-semibold text-white"
                          style={{ backgroundColor: catMeta?.color || '#0D9488' }}
                        >
                          {catMeta?.label || exp.category}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-medium text-slate-600">
                          {splitLabel}
                        </span>
                      </div>
                      {exp.description && (
                        <p className="text-xs text-slate-600">{exp.description}</p>
                      )}
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 pt-0.5">
                        <span>
                          Paid by <strong className="text-slate-800">{payerName}</strong>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          {exp.date}
                        </span>
                        <span>{validParticipants.length} participants</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5 pt-1.5">
                        {validParticipants.map((pid) => {
                          const mName = members.find((m) => m.id === pid)?.name || 'Member';
                          const shareVal = (sharesCents[pid] ?? 0) / 100;
                          return (
                            <span
                              key={pid}
                              className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-mono text-slate-700"
                            >
                              {mName}: {formatCurrency(shareVal, currency)}
                            </span>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono text-base font-bold text-slate-900 tabular-nums">
                        {formatCurrency(exp.amount, currency)}
                      </span>
                      {canDeleteExpense(exp) && (
                        <button
                          type="button"
                          aria-label={`Delete expense ${exp.title}`}
                          onClick={() => onDeleteExpense(exp.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
