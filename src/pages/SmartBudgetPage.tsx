import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Edit3,
  History,
  Info,
  Loader2,
  Plane,
  Plus,
  Printer,
  RotateCcw,
  Save,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useTravel } from '../context/TravelContext';
import { auth } from '../services/firebase';
import type {
  AiCostReductionTip,
  CurrencyCode,
  CustomExpenseItem,
  ExpenseCategoryKey,
  ExpenseCategoryMap,
  SavedExpenseBudget,
} from '../types/travel';
import { formatWholeCurrency } from '../utils/budget';
import {
  buildDeterministicCategoryBaseline,
  calculatePredictorSummary,
  createEmptyCategoryMap,
  EXPENSE_CATEGORIES,
  mapImportedTripToPredictorInput,
  roundMoney,
} from '../utils/expensePredictor';
import { downloadExpenseReportPdf } from '../utils/pdfExport';
import { validateCustomExpenseItem, validateSavedBudgetInput } from '../utils/validation';

const CURRENCY_OPTIONS: { code: CurrencyCode; label: string }[] = [
  { code: 'INR', label: 'INR (₹)' },
  { code: 'USD', label: 'USD ($)' },
  { code: 'EUR', label: 'EUR (€)' },
  { code: 'GBP', label: 'GBP (£)' },
  { code: 'JPY', label: 'JPY (¥)' },
];

export function SmartBudgetPage() {
  const {
    userProfile,
    trips,
    latestGeneratedTrip,
    savedBudgets,
    saveExpenseBudget,
    deleteExpenseBudget,
    isCloudSynced,
    setBookingPrefill,
    navigate,
  } = useTravel();

  const initialCurrency: CurrencyCode = userProfile.preferredCurrency || 'INR';
  const defaultAvailable = initialCurrency === 'INR' ? 8000 : initialCurrency === 'JPY' ? 120000 : 1200;

  const [editingBudgetId, setEditingBudgetId] = useState<string | null>(null);
  const [title, setTitle] = useState('Goa 3-Day Smart Budget');
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('Goa');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [days, setDays] = useState<number>(3);
  const [travelers, setTravelers] = useState<number>(4);
  const [rooms, setRooms] = useState<number>(2);
  const [currency, setCurrency] = useState<CurrencyCode>(initialCurrency);
  const [availableBudget, setAvailableBudget] = useState<number>(defaultAvailable);
  const [stayTier, setStayTier] = useState<'budget' | 'moderate' | 'luxury'>('budget');
  const [transportMode, setTransportMode] = useState<'bus_train' | 'cab_car' | 'flight'>('bus_train');

  const [baseCategories, setBaseCategories] = useState<ExpenseCategoryMap>(() =>
    buildDeterministicCategoryBaseline({
      days: 3,
      travelers: 4,
      rooms: 2,
      currency: initialCurrency,
      stayTier: 'budget',
      transportMode: 'bus_train',
    }),
  );
  const [customExpenses, setCustomExpenses] = useState<CustomExpenseItem[]>([]);
  const [baselineSnapshot, setBaselineSnapshot] = useState<{
    label: string;
    total: number;
  } | null>(null);

  const [estimationSource, setEstimationSource] = useState<'manual' | 'ai' | 'imported' | 'hybrid'>('manual');
  const [estimationNote, setEstimationNote] = useState(
    'Baseline computed deterministically from duration, travelers, and rooms. Edit any category or request Gemini AI destination pricing.',
  );

  // Import My Trip state
  const importableSources = useMemo(() => {
    const options: {
      key: string;
      label: string;
      kind: 'draft' | 'trip';
    }[] = [];
    if (latestGeneratedTrip) {
      options.push({
        key: `draft:${latestGeneratedTrip.id}`,
        label: `Latest AI Trip: ${latestGeneratedTrip.title} (${latestGeneratedTrip.destination}, ${latestGeneratedTrip.travelers} travelers)`,
        kind: 'draft',
      });
    }
    for (const trip of trips) {
      options.push({
        key: `trip:${trip.id}`,
        label: `${trip.title} (${trip.origin} to ${trip.destination} · ${trip.travelers} travelers)`,
        kind: 'trip',
      });
    }
    return options;
  }, [latestGeneratedTrip, trips]);

  const [selectedImportKey, setSelectedImportKey] = useState<string>(
    importableSources[0]?.key || '',
  );
  const [importedTripMeta, setImportedTripMeta] = useState<{
    id: string;
    title: string;
    highlights: string[];
  } | null>(null);
  const [showHighlights, setShowHighlights] = useState(false);

  // Custom expense form
  const [customTitle, setCustomTitle] = useState('');
  const [customCategory, setCustomCategory] = useState<ExpenseCategoryKey>('entertainment');
  const [customAmount, setCustomAmount] = useState<string>('');
  const [customError, setCustomError] = useState('');

  // Charts & AI states
  const [hoveredCat, setHoveredCat] = useState<ExpenseCategoryKey | null>(null);
  const [aiPredictLoading, setAiPredictLoading] = useState(false);
  const [aiPredictError, setAiPredictError] = useState('');

  const [tipsLoading, setTipsLoading] = useState(false);
  const [tipsError, setTipsError] = useState('');
  const [aiTips, setAiTips] = useState<AiCostReductionTip[]>([]);

  // Save & feedback states
  const [saveLoading, setSaveLoading] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [saveError, setSaveError] = useState('');

  const summary = useMemo(
    () =>
      calculatePredictorSummary({
        baseCategories,
        customExpenses,
        availableBudget,
        travelers,
        days,
        currency,
      }),
    [baseCategories, customExpenses, availableBudget, travelers, days, currency],
  );

  const segments = useMemo(() => {
    const total = summary.totalExpense || 1;
    let cumulative = 0;
    return EXPENSE_CATEGORIES.map((cat) => {
      const value = summary.categoryTotals[cat.key];
      const pct = summary.totalExpense > 0 ? (value / total) * 100 : 0;
      const start = cumulative;
      cumulative += pct;
      return { ...cat, value, pct, start };
    });
  }, [summary]);

  const maxCategoryValue = useMemo(() => {
    const vals = EXPENSE_CATEGORIES.map((c) => summary.categoryTotals[c.key]);
    return Math.max(1, ...vals);
  }, [summary]);

  const handleCategoryChange = (key: ExpenseCategoryKey, raw: string) => {
    const parsed = raw === '' ? 0 : Number(raw);
    const safeVal = Number.isFinite(parsed) && parsed >= 0 ? roundMoney(parsed, currency) : 0;
    setBaseCategories((prev) => ({ ...prev, [key]: safeVal }));
    if (estimationSource === 'ai' || estimationSource === 'imported') {
      setEstimationSource('hybrid');
    }
    setSaveMessage('');
  };

  const handleTravelersChange = (nextTravelersRaw: number) => {
    const nextT = Math.max(1, Math.min(50, Math.round(nextTravelersRaw || 1)));
    setTravelers(nextT);
    setRooms(Math.max(1, Math.ceil(nextT / 2)));
  };

  const handleApplyDeterministicBaseline = () => {
    const next = buildDeterministicCategoryBaseline({
      days,
      travelers,
      rooms,
      currency,
      stayTier,
      transportMode,
    });
    setBaseCategories(next);
    const total = EXPENSE_CATEGORIES.reduce((s, c) => s + next[c.key], 0);
    setBaselineSnapshot({ label: 'Formula Baseline', total });
    setEstimationSource('manual');
    setEstimationNote(
      `Recalculated deterministic baseline for ${days} day(s), ${travelers} traveler(s), and ${rooms} room(s).`,
    );
    setSaveMessage('');
  };

  const handleImportMyTrip = () => {
    const keyToUse = selectedImportKey || importableSources[0]?.key;
    if (!keyToUse) return;

    let mapped = null;
    if (keyToUse.startsWith('draft:') && latestGeneratedTrip) {
      mapped = mapImportedTripToPredictorInput({ kind: 'draft', draft: latestGeneratedTrip });
    } else if (keyToUse.startsWith('trip:')) {
      const targetId = keyToUse.slice(5);
      const foundTrip = trips.find((t) => t.id === targetId);
      if (foundTrip) {
        mapped = mapImportedTripToPredictorInput({ kind: 'trip', trip: foundTrip });
      }
    }

    if (!mapped) return;

    setEditingBudgetId(null);
    setTitle(`${mapped.destination} Expense Budget`);
    setOrigin(mapped.origin);
    setDestination(mapped.destination);
    setStartDate(mapped.startDate);
    setEndDate(mapped.endDate);
    setDays(mapped.days);
    setTravelers(mapped.travelers);
    setRooms(mapped.rooms);
    setCurrency(mapped.currency);
    setAvailableBudget(mapped.availableBudget);
    setBaseCategories(mapped.categories);
    setCustomExpenses([]);
    setImportedTripMeta({
      id: mapped.importedTripId,
      title: mapped.importedTripTitle,
      highlights: mapped.itineraryHighlights,
    });
    setShowHighlights(true);
    setBaselineSnapshot({
      label: 'Imported Itinerary Estimate',
      total: mapped.existingEstimatedTotal,
    });
    setEstimationSource('imported');
    setEstimationNote(
      `Imported "${mapped.importedTripTitle}" (${mapped.days} days, ${mapped.travelers} travelers). Mapped existing itinerary costs cleanly across 7 categories without double-counting.`,
    );
    setAiPredictError('');
    setSaveMessage('');
    setSaveError('');
  };

  const handlePredictWithAi = async () => {
    if (aiPredictLoading) return;
    if (!destination.trim() || destination.trim().length < 2) {
      setAiPredictError('Enter a valid destination first.');
      return;
    }

    setAiPredictLoading(true);
    setAiPredictError('');
    try {
      const idToken = auth.currentUser ? await auth.currentUser.getIdToken() : null;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (idToken) headers.Authorization = `Bearer ${idToken}`;

      const res = await fetch('/api/ai/predict-expenses', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          origin: origin.trim(),
          destination: destination.trim(),
          days,
          travelers,
          rooms,
          currency,
          availableBudget,
          stayTier,
          transportMode,
          itinerarySummary: importedTripMeta ? importedTripMeta.highlights.join('\n') : '',
        }),
      });

      const data = (await res.json()) as {
        categories?: ExpenseCategoryMap;
        estimationNote?: string;
        error?: string;
      };
      if (!res.ok || !data.categories) {
        throw new Error(data.error || 'Could not predict destination expenses.');
      }

      const nextCats: ExpenseCategoryMap = {
        transportation: roundMoney(data.categories.transportation, currency),
        accommodation: roundMoney(data.categories.accommodation, currency),
        food: roundMoney(data.categories.food, currency),
        attractions: roundMoney(data.categories.attractions, currency),
        entertainment: roundMoney(data.categories.entertainment, currency),
        shopping: roundMoney(data.categories.shopping, currency),
        misc: roundMoney(data.categories.misc, currency),
      };
      setBaseCategories(nextCats);
      const aiTotal = EXPENSE_CATEGORIES.reduce((s, c) => s + nextCats[c.key], 0);
      setBaselineSnapshot({ label: 'Gemini AI Estimate', total: aiTotal });
      setEstimationSource(importedTripMeta ? 'hybrid' : 'ai');
      setEstimationNote(
        data.estimationNote ||
          `AI-generated destination cost estimates for ${destination} in ${currency} (not live booking rates).`,
      );
      setSaveMessage('');
    } catch (err) {
      setAiPredictError(err instanceof Error ? err.message : 'Unable to run AI expense prediction.');
    } finally {
      setAiPredictLoading(false);
    }
  };

  const handleAddCustomExpense = (e: React.FormEvent) => {
    e.preventDefault();
    setCustomError('');
    const amt = Number(customAmount);
    const check = validateCustomExpenseItem({ title: customTitle, amount: amt });
    if (!check.valid) {
      setCustomError(check.error || 'Invalid custom expense.');
      return;
    }

    const item: CustomExpenseItem = {
      id: `ce_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: customTitle.trim(),
      category: customCategory,
      amount: roundMoney(amt, currency),
    };
    setCustomExpenses((prev) => [...prev, item]);
    setCustomTitle('');
    setCustomAmount('');
    setSaveMessage('');
  };

  const handleDeleteCustomExpense = (id: string) => {
    setCustomExpenses((prev) => prev.filter((item) => item.id !== id));
    setSaveMessage('');
  };

  const fetchAiTips = async () => {
    if (tipsLoading) return;
    setTipsLoading(true);
    setTipsError('');
    try {
      const idToken = auth.currentUser ? await auth.currentUser.getIdToken() : null;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (idToken) headers.Authorization = `Bearer ${idToken}`;

      const res = await fetch('/api/ai/budget-insights', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          destination: destination.trim() || 'your trip',
          days,
          travelers,
          total: summary.totalExpense,
          availableBudget: summary.availableBudget,
          currency,
          categoryBreakdown: summary.categoryTotals,
          utilizationPercent: summary.utilizationPercent,
        }),
      });
      const data = (await res.json()) as { tips?: AiCostReductionTip[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not load AI savings tips.');
      setAiTips(Array.isArray(data.tips) ? data.tips : []);
    } catch (err) {
      setTipsError(err instanceof Error ? err.message : 'Unable to fetch AI budget insights.');
    } finally {
      setTipsLoading(false);
    }
  };

  const handleSaveBudget = async () => {
    setSaveError('');
    setSaveMessage('');
    const check = validateSavedBudgetInput({
      title,
      origin,
      destination,
      days,
      travelers,
      rooms,
      availableBudget,
    });
    if (!check.valid) {
      setSaveError(check.error || 'Please check budget fields before saving.');
      return;
    }

    setSaveLoading(true);
    try {
      const saved = await saveExpenseBudget({
        id: editingBudgetId || undefined,
        title: title.trim(),
        origin: origin.trim(),
        destination: destination.trim(),
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        days,
        travelers,
        rooms,
        currency,
        availableBudget: summary.availableBudget,
        categories: baseCategories,
        customExpenses,
        importedTripId: importedTripMeta?.id,
        importedTripTitle: importedTripMeta?.title,
        totalEstimatedCost: summary.totalExpense,
        perPersonCost: summary.perPersonCost,
        utilizationPercent: summary.utilizationPercent,
        estimationSource,
        notes: estimationNote.slice(0, 380),
      });
      setEditingBudgetId(saved.id);
      setSaveMessage(
        isCloudSynced
          ? 'Saved to Cloud Firestore and Budget History.'
          : 'Saved locally to Budget History (persists across page refresh).',
      );
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to save budget.');
    } finally {
      setSaveLoading(false);
    }
  };

  const handleLoadSavedBudget = (b: SavedExpenseBudget) => {
    setEditingBudgetId(b.id);
    setTitle(b.title);
    setOrigin(b.origin);
    setDestination(b.destination);
    setStartDate(b.startDate || '');
    setEndDate(b.endDate || '');
    setDays(b.days);
    setTravelers(b.travelers);
    setRooms(b.rooms);
    setCurrency(b.currency);
    setAvailableBudget(b.availableBudget);
    setBaseCategories({ ...createEmptyCategoryMap(), ...b.categories });
    setCustomExpenses(Array.isArray(b.customExpenses) ? b.customExpenses : []);
    setImportedTripMeta(
      b.importedTripId && b.importedTripTitle
        ? { id: b.importedTripId, title: b.importedTripTitle, highlights: [] }
        : null,
    );
    setEstimationSource(b.estimationSource);
    setEstimationNote(b.notes || `Loaded saved budget "${b.title}".`);
    setBaselineSnapshot({ label: 'Loaded Saved Snapshot', total: b.totalEstimatedCost });
    setSaveMessage(`Loaded "${b.title}" for editing.`);
    setSaveError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCreateNewBudget = () => {
    setEditingBudgetId(null);
    setSaveMessage('');
    setSaveError('');
  };

  const handleDownloadPdf = () => {
    downloadExpenseReportPdf({
      title: title.trim() || `${destination} Expense Report`,
      origin: origin.trim(),
      destination: destination.trim() || 'Trip',
      days,
      travelers,
      rooms,
      currency,
      summary,
      customExpenses,
      aiTips,
    });
  };

  const radius = 62;
  const circumference = 2 * Math.PI * radius;

  const alertStyles =
    summary.alertLevel === 'exceeding'
      ? {
          wrap: 'bg-rose-50 border-rose-200 text-rose-900',
          badge: 'bg-rose-600 text-white',
          bar: 'bg-rose-600',
          icon: ShieldAlert,
          heading: 'Exceeding Budget Limit',
          detail: `Estimated trip expense exceeds your ${formatWholeCurrency(summary.availableBudget, currency)} budget by ${formatWholeCurrency(Math.abs(summary.remainingBudget), currency)}. Consider trimming stay/transport costs or review AI cost-reduction suggestions below.`,
        }
      : summary.alertLevel === 'approaching'
        ? {
            wrap: 'bg-amber-50 border-amber-200 text-amber-950',
            badge: 'bg-amber-600 text-white',
            bar: 'bg-amber-500',
            icon: AlertTriangle,
            heading: 'Approaching Budget Limit',
            detail: `You are utilizing ${summary.utilizationPercent}% of your available budget (${formatWholeCurrency(summary.remainingBudget, currency)} buffer left). Watch custom add-ons carefully.`,
          }
        : {
            wrap: 'bg-emerald-50 border-emerald-200 text-emerald-950',
            badge: 'bg-emerald-600 text-white',
            bar: 'bg-emerald-600',
            icon: CheckCircle2,
            heading: 'Within Healthy Budget',
            detail: `Estimated cost is ${summary.utilizationPercent}% of your target budget with ${formatWholeCurrency(summary.remainingBudget, currency)} remaining cushion.`,
          };

  const AlertIcon = alertStyles.icon;

  return (
    <div className="space-y-6">
      {/* Top Bar: Trip Import + Quick Save/Export */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 print:hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-navy-900 text-white text-xs font-semibold">
              <Sparkles className="w-3.5 h-3.5 text-teal-400" />
              Smart Expense Predictor
            </span>
            {importedTripMeta && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-teal-50 border border-teal-200 text-teal-800 text-xs font-medium truncate max-w-xs">
                Imported: {importedTripMeta.title}
              </span>
            )}
            {editingBudgetId && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 text-xs font-medium">
                Editing Saved Budget
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {editingBudgetId && (
              <button
                type="button"
                onClick={handleCreateNewBudget}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Save As New
              </button>
            )}
            <button
              type="button"
              disabled={saveLoading}
              onClick={handleSaveBudget}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-xs font-semibold transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              {saveLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              {editingBudgetId ? 'Update Budget' : 'Save Budget'}
            </button>
            <button
              type="button"
              onClick={() => {
                const preferredCategory =
                  transportMode === 'flight'
                    ? 'flights'
                    : transportMode === 'cab_car'
                      ? 'local_transport'
                      : 'trains';
                setBookingPrefill({
                  tripId: importedTripMeta?.id,
                  title: title.trim() || `${destination} Budget Plan`,
                  origin: origin.trim() || userProfile.homeCity || '',
                  destination: destination.trim() || 'Goa',
                  startDate: startDate || '2026-12-10',
                  endDate: endDate || '2026-12-13',
                  travelers,
                  rooms,
                  budget: summary.availableBudget,
                  currency,
                  preferredCategory,
                  accommodationRequirements: `${rooms} room(s) (${stayTier} tier) for ${travelers} traveler(s) in ${destination || 'destination'}`,
                  transportRequirements: `${transportMode === 'flight' ? 'Flight' : transportMode === 'cab_car' ? 'Cab / Self-Drive' : 'Train / Bus'} estimate: ${formatWholeCurrency(summary.categoryTotals.transportation, currency)}`,
                  recommendedActivities: [],
                  itineraryContextSummary: `Imported from Smart Expense Predictor (${title}): ${days} days, ${travelers} travelers, ${rooms} room(s).`,
                  estimatedTransportCost: summary.categoryTotals.transportation,
                  estimatedAccommodationCost: summary.categoryTotals.accommodation,
                  estimatedActivitiesCost:
                    summary.categoryTotals.attractions + summary.categoryTotals.entertainment,
                });
                navigate('booking');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <Plane className="w-3.5 h-3.5" />
              Find Booking Options
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Download PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center gap-2.5 min-w-0">
          {importableSources.length > 0 ? (
            <>
              <label htmlFor="import-trip-select" className="text-xs font-medium text-slate-600 shrink-0">
                Trip Import:
              </label>
              <select
                id="import-trip-select"
                value={selectedImportKey || importableSources[0]?.key || ''}
                onChange={(e) => setSelectedImportKey(e.target.value)}
                className="flex-1 min-w-0 w-full px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white text-slate-800"
              >
                {importableSources.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleImportMyTrip}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="w-4 h-4" />
                Import My Trip
              </button>
            </>
          ) : (
            <p className="text-xs text-slate-500">
              No AI trips saved yet — create one in the AI Trip Planner to import automatically, or configure your budget manually below.
            </p>
          )}
        </div>
      </div>

      {/* Save Feedback */}
      {saveMessage && (
        <div
          role="status"
          className="p-3 rounded-lg bg-teal-50 border border-teal-200 text-xs font-medium text-teal-900 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
          {saveMessage}
        </div>
      )}
      {saveError && (
        <div
          role="alert"
          className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-900"
        >
          {saveError}
        </div>
      )}

      {/* Imported Itinerary Highlights Drawer */}
      {importedTripMeta && importedTripMeta.highlights.length > 0 && (
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="text-xs text-slate-700">
              <span className="font-semibold text-slate-900">Imported Itinerary Context:</span>{' '}
              {origin ? `${origin} → ` : ''}
              {destination}
              {startDate && endDate ? ` · ${startDate} to ${endDate}` : ''} · {days} days · {travelers} travelers
            </div>
            <button
              type="button"
              onClick={() => setShowHighlights((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-800 whitespace-nowrap"
            >
              {showHighlights ? (
                <>
                  Hide Days <ChevronUp className="w-3.5 h-3.5" />
                </>
              ) : (
                <>
                  View Days ({importedTripMeta.highlights.length}) <ChevronDown className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>
          {showHighlights && (
            <ul className="mt-3 pt-3 border-t border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-2 text-xs text-slate-600">
              {importedTripMeta.highlights.map((line, i) => (
                <li key={i} className="bg-white border border-slate-200 rounded-lg px-3 py-2">
                  {line}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Smart Budget Alert & Utilization Progress Bar */}
      <div className={`border rounded-xl p-4 sm:p-5 ${alertStyles.wrap}`} role="region" aria-label="Budget utilization alert">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
          <div className="flex items-start gap-3">
            <AlertIcon className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-sm sm:text-base font-bold">{alertStyles.heading}</h2>
                <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold tabular-nums ${alertStyles.badge}`}>
                  {summary.utilizationPercent}% Used
                </span>
              </div>
              <p className="text-xs mt-1 leading-relaxed opacity-90">{alertStyles.detail}</p>
            </div>
          </div>
          {summary.alertLevel === 'exceeding' && (
            <button
              type="button"
              onClick={fetchAiTips}
              disabled={tipsLoading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {tipsLoading ? 'Loading Tips...' : 'Get Cost-Cutting Tips'}
            </button>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="h-2.5 bg-white/80 border border-black/10 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-200 ${alertStyles.bar}`}
              style={{ width: `${Math.min(100, Math.max(0, summary.utilizationPercent))}%` }}
            />
          </div>
          <div className="flex justify-between text-[11px] font-medium opacity-75">
            <span>0%</span>
            <span>80% Caution Threshold</span>
            <span>100% Limit ({formatWholeCurrency(summary.availableBudget, currency)})</span>
          </div>
        </div>
      </div>

      {/* 5 Financial KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-navy-900 text-white rounded-xl p-5">
          <div className="text-xs text-slate-300 mb-1">Total Estimated Cost</div>
          <div className="font-display text-2xl font-bold tabular-nums" data-testid="kpi-total-cost">
            {formatWholeCurrency(summary.totalExpense, currency)}
          </div>
          <div className="text-[11px] text-teal-300 mt-1">Sum of all 7 categories</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500 mb-1">Available Budget</div>
          <div className="font-display text-2xl font-bold text-slate-900 tabular-nums" data-testid="kpi-available-budget">
            {formatWholeCurrency(summary.availableBudget, currency)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Target cap in {currency}</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500 mb-1">
            {summary.remainingBudget < 0 ? 'Over Budget By' : 'Remaining Budget'}
          </div>
          <div
            data-testid="kpi-remaining-budget"
            className={`font-display text-2xl font-bold tabular-nums ${
              summary.remainingBudget < 0
                ? 'text-rose-700'
                : summary.alertLevel === 'approaching'
                  ? 'text-amber-700'
                  : 'text-emerald-700'
            }`}
          >
            {formatWholeCurrency(Math.abs(summary.remainingBudget), currency)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {summary.remainingBudget < 0 ? 'Needs reduction' : 'Available cushion'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500 mb-1">Cost Per Person</div>
          <div className="font-display text-2xl font-bold text-slate-900 tabular-nums" data-testid="kpi-per-person">
            {formatWholeCurrency(summary.perPersonCost, currency)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Split across {travelers} travelers</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500 mb-1">Budget Utilization</div>
          <div className="font-display text-2xl font-bold text-slate-900 tabular-nums" data-testid="kpi-utilization">
            {summary.utilizationPercent}%
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {formatWholeCurrency(summary.perDayCost, currency)} / day
          </div>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Trip Config, 7-Category Editable Breakdown, Custom Expenses */}
        <div className="lg:col-span-6 space-y-6">
          {/* Trip Parameters & AI Predictor Card */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">Trip Budget Parameters</h2>
                <p className="text-xs text-slate-500">
                  Update travelers, duration, rooms, or target budget — all totals recalculate live.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label htmlFor="predictor-title" className="block text-xs font-medium text-slate-700 mb-1">
                  Budget Name
                </label>
                <input
                  id="predictor-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div>
                <label htmlFor="predictor-origin" className="block text-xs font-medium text-slate-700 mb-1">
                  Starting Location
                </label>
                <input
                  id="predictor-origin"
                  type="text"
                  placeholder="e.g., Pune, Bengaluru"
                  value={origin}
                  onChange={(e) => setOrigin(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div>
                <label htmlFor="predictor-destination" className="block text-xs font-medium text-slate-700 mb-1">
                  Destination
                </label>
                <input
                  id="predictor-destination"
                  type="text"
                  placeholder="e.g., Goa, Manali, Dubai"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div>
                <label htmlFor="predictor-available" className="block text-xs font-medium text-slate-700 mb-1">
                  Available Budget ({currency})
                </label>
                <input
                  id="predictor-available"
                  type="number"
                  min={0}
                  max={10000000}
                  value={availableBudget}
                  onChange={(e) => setAvailableBudget(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div>
                <label htmlFor="predictor-currency" className="block text-xs font-medium text-slate-700 mb-1">
                  Currency
                </label>
                <select
                  id="predictor-currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {CURRENCY_OPTIONS.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="predictor-days" className="block text-xs font-medium text-slate-700 mb-1">
                  Duration (Days)
                </label>
                <input
                  id="predictor-days"
                  type="number"
                  min={1}
                  max={60}
                  value={days}
                  onChange={(e) => setDays(Math.max(1, Math.min(60, Math.round(Number(e.target.value) || 1))))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="predictor-travelers" className="block text-xs font-medium text-slate-700 mb-1">
                    Travelers
                  </label>
                  <input
                    id="predictor-travelers"
                    type="number"
                    min={1}
                    max={50}
                    value={travelers}
                    onChange={(e) => handleTravelersChange(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="predictor-rooms" className="block text-xs font-medium text-slate-700 mb-1">
                    Rooms
                  </label>
                  <input
                    id="predictor-rooms"
                    type="number"
                    min={1}
                    max={50}
                    value={rooms}
                    onChange={(e) => setRooms(Math.max(1, Math.min(50, Math.round(Number(e.target.value) || 1))))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="predictor-stay-tier" className="block text-xs font-medium text-slate-700 mb-1">
                  Stay Preference
                </label>
                <select
                  id="predictor-stay-tier"
                  value={stayTier}
                  onChange={(e) => setStayTier(e.target.value as 'budget' | 'moderate' | 'luxury')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="budget">Budget Stay / Hostel</option>
                  <option value="moderate">Mid-Range Hotel / Homestay</option>
                  <option value="luxury">Resort / Premium Hotel</option>
                </select>
              </div>

              <div>
                <label htmlFor="predictor-transport-mode" className="block text-xs font-medium text-slate-700 mb-1">
                  Primary Transport
                </label>
                <select
                  id="predictor-transport-mode"
                  value={transportMode}
                  onChange={(e) => setTransportMode(e.target.value as 'bus_train' | 'cab_car' | 'flight')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="bus_train">Bus / Train + Scooter</option>
                  <option value="cab_car">Car / Self-Drive / Cab</option>
                  <option value="flight">Flight + Airport Transfers</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5 pt-1 print:hidden">
              <button
                type="button"
                onClick={handleApplyDeterministicBaseline}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Calculate Baseline Formula
              </button>

              <button
                type="button"
                disabled={aiPredictLoading}
                onClick={handlePredictWithAi}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold transition-colors disabled:opacity-60"
              >
                {aiPredictLoading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Estimating {destination}...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    Predict Costs with Gemini AI
                  </>
                )}
              </button>
            </div>

            {aiPredictError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                {aiPredictError}
              </div>
            )}

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 flex items-start gap-2">
              <Info className="w-3.5 h-3.5 text-teal-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-slate-800">Planning Estimate Notice:</span> {estimationNote}
              </div>
            </div>
          </section>

          {/* Editable 7-Category Expense Breakdown */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  Interactive 7-Category Breakdown
                </h3>
                <p className="text-xs text-slate-500">
                  Edit any category estimate directly. Custom expenses automatically roll into their assigned category total.
                </p>
              </div>
              <span className="font-mono text-sm font-bold text-navy-900 tabular-nums shrink-0">
                {formatWholeCurrency(summary.totalExpense, currency)}
              </span>
            </div>

            <div className="space-y-3">
              {EXPENSE_CATEGORIES.map((cat) => {
                const baseVal = baseCategories[cat.key];
                const customAdd = summary.customTotalsByCategory[cat.key];
                const combined = summary.categoryTotals[cat.key];
                const pct = summary.totalExpense > 0 ? ((combined / summary.totalExpense) * 100).toFixed(1) : '0.0';

                return (
                  <div
                    key={cat.key}
                    className="p-3.5 rounded-lg border border-slate-200 hover:border-slate-300 transition-colors"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-xs shrink-0"
                            style={{ backgroundColor: cat.color }}
                          />
                          <label
                            htmlFor={`cat-input-${cat.key}`}
                            className="text-sm font-semibold text-slate-900"
                          >
                            {cat.label}
                          </label>
                          <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                            ({pct}%)
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5 pl-4">{cat.description}</p>
                        {customAdd > 0 && (
                          <p className="text-[11px] font-medium text-teal-700 mt-1 pl-4 tabular-nums">
                            Includes +{formatWholeCurrency(customAdd, currency)} from custom items · Category Total:{' '}
                            {formatWholeCurrency(combined, currency)}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0 pl-4 sm:pl-0">
                        <span className="text-xs font-mono text-slate-400">{currency}</span>
                        <input
                          id={`cat-input-${cat.key}`}
                          aria-label={`${cat.label} base amount`}
                          type="number"
                          min={0}
                          max={10000000}
                          value={baseVal}
                          onChange={(e) => handleCategoryChange(cat.key, e.target.value)}
                          className="w-28 px-2.5 py-1.5 text-sm font-mono font-semibold text-right border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-500"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Custom Expense Items */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h3 className="font-display text-lg font-bold text-slate-900">Custom Expense Items</h3>
              <p className="text-xs text-slate-500">
                Add specific bookings or extras (e.g., scooter rental, cruise ticket, SIM card) and assign them to any category.
              </p>
            </div>

            <form onSubmit={handleAddCustomExpense} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 print:hidden">
              <div className="sm:col-span-5">
                <label htmlFor="custom-exp-title" className="sr-only">
                  Custom expense description
                </label>
                <input
                  id="custom-exp-title"
                  type="text"
                  placeholder="e.g., Scooter Rental (3 days)"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div className="sm:col-span-3">
                <label htmlFor="custom-exp-cat" className="sr-only">
                  Custom expense category
                </label>
                <select
                  id="custom-exp-cat"
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value as ExpenseCategoryKey)}
                  className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.shortLabel}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="custom-exp-amount" className="sr-only">
                  Custom expense amount
                </label>
                <input
                  id="custom-exp-amount"
                  type="number"
                  min={1}
                  placeholder="Amount"
                  value={customAmount}
                  onChange={(e) => setCustomAmount(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm font-mono border border-slate-300 rounded-lg tabular-nums"
                />
              </div>

              <div className="sm:col-span-2">
                <button
                  type="submit"
                  className="w-full h-full inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              </div>
            </form>

            {customError && (
              <p className="text-xs text-rose-700 font-medium">{customError}</p>
            )}

            {customExpenses.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">
                No custom line items added yet.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {customExpenses.map((item) => {
                  const cat = EXPENSE_CATEGORIES.find((c) => c.key === item.category);
                  return (
                    <li
                      key={item.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-sm"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900 truncate">{item.title}</div>
                        <div className="text-[11px] text-slate-500">{cat?.label || item.category}</div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {formatWholeCurrency(item.amount, currency)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDeleteCustomExpense(item.id)}
                          aria-label={`Delete custom expense ${item.title}`}
                          className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors print:hidden"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        {/* Right Column: Charts, Comparison, AI Cost Reduction Tips, Saved History */}
        <div className="lg:col-span-6 space-y-6">
          {/* Donut Chart + Category Distribution */}
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="font-display text-base font-bold text-slate-900 mb-5">
              Expense Distribution Donut Chart
            </h3>
            <div className="flex flex-col md:flex-row items-center gap-6">
              <div className="relative w-44 h-44 shrink-0">
                <svg
                  viewBox="0 0 160 160"
                  className="w-full h-full -rotate-90"
                  role="img"
                  aria-label="7-category expense distribution donut chart"
                >
                  <circle
                    cx="80"
                    cy="80"
                    r={radius}
                    fill="transparent"
                    stroke="#F1F5F9"
                    strokeWidth={20}
                  />
                  {segments.map((seg) => {
                    if (seg.pct <= 0) return null;
                    const dashLen = (seg.pct / 100) * circumference;
                    const dashOffset = -(seg.start / 100) * circumference;
                    const isHovered = hoveredCat === seg.key;
                    return (
                      <circle
                        key={seg.key}
                        cx="80"
                        cy="80"
                        r={radius}
                        fill="transparent"
                        stroke={seg.color}
                        strokeWidth={isHovered ? 24 : 20}
                        strokeDasharray={`${dashLen} ${circumference}`}
                        strokeDashoffset={dashOffset}
                        onMouseEnter={() => setHoveredCat(seg.key)}
                        onMouseLeave={() => setHoveredCat(null)}
                        className="transition-all duration-150 cursor-pointer"
                      />
                    );
                  })}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-4">
                  <span className="text-[11px] text-slate-500">
                    {hoveredCat
                      ? segments.find((s) => s.key === hoveredCat)?.shortLabel
                      : 'Total Estimate'}
                  </span>
                  <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                    {hoveredCat
                      ? formatWholeCurrency(
                          segments.find((s) => s.key === hoveredCat)?.value || 0,
                          currency,
                        )
                      : formatWholeCurrency(summary.totalExpense, currency)}
                  </span>
                </div>
              </div>

              <div className="flex-1 w-full space-y-2.5">
                {segments.map((seg) => (
                  <div
                    key={seg.key}
                    onMouseEnter={() => setHoveredCat(seg.key)}
                    onMouseLeave={() => setHoveredCat(null)}
                    className={`px-2 py-1 rounded-lg transition-colors ${
                      hoveredCat === seg.key ? 'bg-slate-50' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs mb-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: seg.color }}
                        />
                        <span className="font-medium text-slate-800 truncate">{seg.label}</span>
                      </div>
                      <span className="font-mono tabular-nums text-slate-700 shrink-0 ml-2">
                        {formatWholeCurrency(seg.value, currency)} ({seg.pct.toFixed(1)}%)
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Interactive Bar Chart */}
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-teal-600" />
                <h3 className="font-display text-base font-bold text-slate-900">
                  Category Comparison Bar Chart
                </h3>
              </div>
              <span className="text-[11px] text-slate-500">{currency} totals</span>
            </div>

            <div className="space-y-3" role="img" aria-label="Category comparison bar chart">
              {EXPENSE_CATEGORIES.map((cat) => {
                const val = summary.categoryTotals[cat.key];
                const barWidth = Math.max(2, Math.round((val / maxCategoryValue) * 100));
                return (
                  <div key={cat.key} className="grid grid-cols-12 items-center gap-3 text-xs">
                    <div className="col-span-4 font-medium text-slate-700 truncate">{cat.shortLabel}</div>
                    <div className="col-span-5 h-5 bg-slate-100 rounded-md overflow-hidden">
                      <div
                        className="h-full rounded-md transition-all duration-200"
                        style={{
                          width: `${val === 0 ? 0 : barWidth}%`,
                          backgroundColor: cat.color,
                        }}
                      />
                    </div>
                    <div className="col-span-3 text-right font-mono font-semibold text-slate-800 tabular-nums">
                      {formatWholeCurrency(val, currency)}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Expense Comparison Panel */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="font-display text-base font-bold text-slate-900">
              Budget Comparison & Variance
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-slate-500 mb-1">Current Plan vs Target Cap</div>
                <div className="font-mono text-base font-bold text-slate-900 tabular-nums">
                  {formatWholeCurrency(summary.totalExpense, currency)} vs{' '}
                  {formatWholeCurrency(summary.availableBudget, currency)}
                </div>
                <div
                  className={`mt-1 font-medium ${
                    summary.remainingBudget < 0 ? 'text-rose-700' : 'text-emerald-700'
                  }`}
                >
                  {summary.remainingBudget < 0
                    ? `Exceeds target by ${formatWholeCurrency(Math.abs(summary.remainingBudget), currency)}`
                    : `Saves ${formatWholeCurrency(summary.remainingBudget, currency)} under target`}
                </div>
              </div>

              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-slate-500 mb-1">
                  {baselineSnapshot ? `Vs ${baselineSnapshot.label}` : 'Per-Person Daily Burn'}
                </div>
                {baselineSnapshot ? (
                  <>
                    <div className="font-mono text-base font-bold text-slate-900 tabular-nums">
                      {formatWholeCurrency(summary.totalExpense, currency)} vs{' '}
                      {formatWholeCurrency(baselineSnapshot.total, currency)}
                    </div>
                    <div className="mt-1 font-medium text-slate-700 tabular-nums">
                      {summary.totalExpense - baselineSnapshot.total >= 0 ? '+' : ''}
                      {formatWholeCurrency(summary.totalExpense - baselineSnapshot.total, currency)} from baseline
                    </div>
                  </>
                ) : (
                  <>
                    <div className="font-mono text-base font-bold text-slate-900 tabular-nums">
                      {formatWholeCurrency(Math.round(summary.perPersonCost / Math.max(1, days)), currency)} / person / day
                    </div>
                    <div className="mt-1 text-slate-600">
                      Accommodation split across {rooms} room(s) ({Math.max(1, days - 1)} night(s))
                    </div>
                  </>
                )}
              </div>
            </div>
          </section>

          {/* AI Cost-Reduction Suggestions */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  AI Cost-Reduction Suggestions
                </h3>
                <p className="text-xs text-slate-500">
                  Tailored savings for {destination || 'your trip'} across stays, food, transit & free sights.
                </p>
              </div>
              <button
                type="button"
                disabled={tipsLoading}
                onClick={fetchAiTips}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 print:hidden"
              >
                {tipsLoading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Analyzing...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    Get Cost-Saving Tips
                  </>
                )}
              </button>
            </div>

            {tipsError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                {tipsError}
              </div>
            )}

            {aiTips.length > 0 ? (
              <div className="grid grid-cols-1 gap-3">
                {aiTips.map((tip, i) => (
                  <div key={i} className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-navy-900 text-white text-[10px] font-semibold uppercase tracking-wide">
                        {tip.category}
                      </span>
                      <span className="text-[11px] font-semibold text-teal-700">
                        {tip.potentialSavingsNote}
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-slate-900">{tip.title}</div>
                    <p className="text-xs text-slate-600 leading-relaxed">{tip.detail}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Click "Get Cost-Saving Tips" to receive Gemini AI strategies to bring expenses within budget.
              </p>
            )}
          </section>

          {/* Saved Budgets & History */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-teal-600" />
                <h3 className="font-display text-base font-bold text-slate-900">
                  Saved Budget History
                </h3>
              </div>
              <span className="text-xs text-slate-500">{savedBudgets.length} saved</span>
            </div>

            {savedBudgets.length === 0 ? (
              <p className="text-xs text-slate-500">
                No saved budgets yet. Click "Save Budget" above to keep a snapshot you can reload or edit anytime.
              </p>
            ) : (
              <div className="space-y-3">
                {savedBudgets.map((b) => {
                  const statusColor =
                    b.utilizationPercent > 100
                      ? 'bg-rose-50 text-rose-800 border-rose-200'
                      : b.utilizationPercent > 80
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-emerald-50 text-emerald-800 border-emerald-200';
                  return (
                    <div
                      key={b.id}
                      className={`p-4 rounded-lg border transition-colors ${
                        editingBudgetId === b.id ? 'border-teal-500 bg-teal-50/30' : 'border-slate-200'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-display text-sm font-bold text-slate-900 truncate">
                              {b.title}
                            </span>
                            <span className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold tabular-nums ${statusColor}`}>
                              {b.utilizationPercent}% used
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 mt-1">
                            {b.origin ? `${b.origin} to ` : ''}
                            {b.destination} · {b.days}d · {b.travelers} travelers · Total{' '}
                            <span className="font-mono font-semibold text-slate-800 tabular-nums">
                              {formatWholeCurrency(b.totalEstimatedCost, b.currency)}
                            </span>{' '}
                            / {formatWholeCurrency(b.availableBudget, b.currency)}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 print:hidden">
                          <button
                            type="button"
                            onClick={() => handleLoadSavedBudget(b)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Load / Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              deleteExpenseBudget(b.id);
                              if (editingBudgetId === b.id) setEditingBudgetId(null);
                            }}
                            aria-label={`Delete saved budget ${b.title}`}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
