import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookmarkPlus,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Download,
  Edit3,
  HelpCircle,
  Info,
  Loader2,
  MapPin,
  Plane,
  Printer,
  RefreshCw,
  Share2,
  Sparkles,
  Train,
  Users,
  Utensils,
  Wallet,
} from 'lucide-react';
import { useTravel } from '../context/TravelContext';
import { DESTINATION_GUIDES } from '../data/travelData';
import { auth } from '../services/firebase';
import type {
  CurrencyCode,
  GeneratedTripPlan,
  TransportationPreference,
  TravelCategory,
  Trip,
} from '../types/travel';
import { formatWholeCurrency } from '../utils/budget';
import { downloadItineraryPdf } from '../utils/pdfExport';
import { validateTripForm } from '../utils/validation';

const TRAVEL_CATEGORIES: TravelCategory[] = [
  'Adventure',
  'Relaxation',
  'Family',
  'Friends',
  'Solo',
  'Cultural',
];

const INTEREST_OPTIONS = [
  'Beaches',
  'Mountains',
  'Historical Places',
  'Food',
  'Shopping',
  'Wildlife',
  'Photography',
];

const TRANSPORT_PREFERENCES: TransportationPreference[] = [
  'Mixed / Best Value',
  'Train / Rail',
  'Flight',
  'Bus / Coach',
  'Car / Road Trip',
];

const CURRENCY_OPTIONS: { code: CurrencyCode; symbol: string; label: string }[] = [
  { code: 'INR', symbol: '₹', label: 'INR (₹)' },
  { code: 'USD', symbol: '$', label: 'USD ($)' },
  { code: 'EUR', symbol: '€', label: 'EUR (€)' },
  { code: 'GBP', symbol: '£', label: 'GBP (£)' },
  { code: 'JPY', symbol: '¥', label: 'JPY (¥)' },
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchDestinationGuide(destination: string) {
  const lower = destination.trim().toLowerCase();
  if (!lower) return null;
  return (
    DESTINATION_GUIDES.find((g) => {
      const cityPattern = new RegExp(`\\b${escapeRegex(g.name.toLowerCase())}\\b`);
      return cityPattern.test(lower);
    }) || null
  );
}

export function TripPlannerPage() {
  const {
    userProfile,
    isCloudSynced,
    plannerPrefillDestination,
    setPlannerPrefillDestination,
    saveTrip,
    setLatestGeneratedTrip,
    openBookingWithTrip,
    navigate,
  } = useTravel();

  const originInputRef = useRef<HTMLInputElement>(null);
  const formPanelRef = useRef<HTMLFormElement>(null);

  const initialCurrency: CurrencyCode = userProfile.preferredCurrency || 'INR';

  const [origin, setOrigin] = useState(
    userProfile.homeCity && userProfile.homeCity !== 'San Francisco, USA'
      ? userProfile.homeCity
      : '',
  );
  const [destination, setDestination] = useState(plannerPrefillDestination || '');
  const [endingLocation, setEndingLocation] = useState('');
  const [startDate, setStartDate] = useState('2026-12-10');
  const [endDate, setEndDate] = useState('2026-12-12');
  const [travelers, setTravelers] = useState<number>(2);
  const [currency, setCurrency] = useState<CurrencyCode>(initialCurrency);
  const [budget, setBudget] = useState<number>(
    initialCurrency === 'INR' ? 15000 : initialCurrency === 'JPY' ? 150000 : 1500,
  );
  const [travelCategory, setTravelCategory] = useState<TravelCategory>('Adventure');
  const [interests, setInterests] = useState<string[]>([]);
  const [transportationPreference, setTransportationPreference] =
    useState<TransportationPreference>('Mixed / Best Value');
  const [travelNotes, setTravelNotes] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [clarification, setClarification] = useState<{
    question: string;
    options: string[];
  } | null>(null);
  const [generated, setGenerated] = useState<GeneratedTripPlan | null>(null);
  const [expandedDays, setExpandedDays] = useState<Record<number, boolean>>({ 1: true });
  const [savedTripId, setSavedTripId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [shareFeedback, setShareFeedback] = useState('');
  const [shareTextBox, setShareTextBox] = useState<string | null>(null);
  const [isEditingPreferences, setIsEditingPreferences] = useState(true);

  useEffect(() => {
    if (plannerPrefillDestination) {
      setDestination(plannerPrefillDestination);
      setPlannerPrefillDestination('');
    }
  }, [plannerPrefillDestination, setPlannerPrefillDestination]);

  const toggleInterest = (item: string) => {
    setInterests((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item],
    );
  };

  const activeCurrencySymbol =
    CURRENCY_OPTIONS.find((c) => c.code === currency)?.symbol || '₹';

  const runGeneration = async (overrideDestination?: string) => {
    if (loading) return;
    const activeDestination = (overrideDestination ?? destination).trim();
    if (overrideDestination) {
      setDestination(overrideDestination);
    }

    setError('');
    setClarification(null);
    setSavedTripId(null);
    setShareFeedback('');

    const check = validateTripForm({
      origin,
      destination: activeDestination,
      endingLocation: endingLocation.trim() || undefined,
      startDate,
      endDate,
      travelers: Number(travelers),
      budget: Number(budget),
      currency,
      travelCategory,
      transportationPreference,
      interests: interests.length > 0 ? interests : undefined,
    });

    if (!check.valid) {
      setError(check.error || 'Please check your trip details.');
      return;
    }

    setLoading(true);
    try {
      const idToken = auth.currentUser ? await auth.currentUser.getIdToken() : null;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (idToken) headers.Authorization = `Bearer ${idToken}`;

      const res = await fetch('/api/ai/plan-trip', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          origin: origin.trim(),
          destination: activeDestination,
          endingLocation: endingLocation.trim() || undefined,
          startDate,
          endDate,
          travelers: Number(travelers),
          budget: Number(budget),
          currency,
          travelCategory,
          interests,
          transportationPreference,
          travelNotes: travelNotes.trim() || undefined,
        }),
      });

      const payload = (await res.json()) as {
        needsClarification?: boolean;
        clarificationQuestion?: string;
        clarificationOptions?: string[];
        itinerary?: GeneratedTripPlan;
        error?: string;
      };

      if (payload.needsClarification) {
        setGenerated(null);
        setClarification({
          question:
            payload.clarificationQuestion ||
            `Multiple places match "${activeDestination}". Which destination did you mean?`,
          options: payload.clarificationOptions || [],
        });
        return;
      }

      if (!res.ok || !payload.itinerary || !Array.isArray(payload.itinerary.days)) {
        throw new Error(payload.error || 'Unable to generate itinerary from Gemini AI.');
      }

      setGenerated(payload.itinerary);
      const activePlanCurrency = payload.itinerary.currency || payload.itinerary.budgetBreakdown.currency || currency;
      setLatestGeneratedTrip({
        id: `draft_${Date.now()}`,
        title: payload.itinerary.title,
        origin: payload.itinerary.resolvedOrigin || origin.trim(),
        destination: payload.itinerary.resolvedDestination || activeDestination,
        endingLocation: payload.itinerary.resolvedEndingLocation || endingLocation.trim() || undefined,
        startDate,
        endDate,
        travelers: Number(travelers),
        budget: Number(budget),
        currency: activePlanCurrency,
        travelCategory,
        transportationPreference,
        plan: payload.itinerary,
        createdAtIso: new Date().toISOString(),
      });
      const initialExpanded: Record<number, boolean> = {};
      payload.itinerary.days.forEach((d, index) => {
        initialExpanded[d.dayNumber] = index === 0;
      });
      setExpandedDays(initialExpanded);
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        setIsEditingPreferences(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate AI itinerary.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runGeneration();
  };

  const handleEditPreferences = () => {
    setIsEditingPreferences(true);
    setTimeout(() => {
      formPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      originInputRef.current?.focus();
    }, 60);
  };

  const handleSaveTrip = async (offlineCache = false) => {
    if (!generated || saving) return;
    setSaving(true);
    const activeCurrency = generated.currency || generated.budgetBreakdown.currency || currency;
    try {
      const saved: Trip = await saveTrip({
        id: savedTripId || undefined,
        title: generated.title,
        origin: generated.resolvedOrigin || origin.trim(),
        destination: destination.trim(),
        endingLocation: generated.resolvedEndingLocation || endingLocation.trim() || undefined,
        resolvedDestination: generated.resolvedDestination,
        correctionNote: generated.correctionNote,
        startDate,
        endDate,
        travelers: Number(travelers),
        budget: Number(budget),
        currency: activeCurrency,
        status: 'upcoming',
        travelCategory,
        transportationPreference,
        interests,
        days: generated.days,
        tripSummary: generated.tripSummary,
        destinationOverview: generated.destinationOverview,
        accommodationSummary: generated.accommodationSummary,
        transportSummary: generated.transportSummary,
        transportationRecommendations: generated.transportationRecommendations,
        accommodationSuggestions: generated.accommodationSuggestions,
        travelTips: generated.travelTips,
        budgetBreakdown: generated.budgetBreakdown,
        isOfflineCached: offlineCache,
      });
      setSavedTripId(saved.id);
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadPdf = () => {
    if (!generated) return;
    downloadItineraryPdf({
      plan: generated,
      origin: generated.resolvedOrigin || origin.trim(),
      destination: generated.resolvedDestination || destination.trim(),
      endingLocation: generated.resolvedEndingLocation || endingLocation.trim() || undefined,
      startDate,
      endDate,
      travelers: Number(travelers),
      travelCategory,
      transportationPreference,
    });
  };

  const handlePrint = () => {
    if (!generated) return;
    const allOpen: Record<number, boolean> = {};
    generated.days.forEach((d) => {
      allOpen[d.dayNumber] = true;
    });
    setExpandedDays(allOpen);
    setTimeout(() => {
      window.print();
    }, 80);
  };

  const handleShare = async () => {
    if (!generated) return;
    const activeCurrency = generated.currency || generated.budgetBreakdown.currency || currency;
    const b = generated.budgetBreakdown;
    const totalEst = b.totalEstimatedCost ?? b.totalEstimatedCostInr ?? 0;
    const perPersonEst = b.perPersonEstimated ?? b.perPersonEstimatedInr ?? 0;
    const routeOrigin = generated.resolvedOrigin || origin;
    const routeDest = generated.resolvedDestination || destination;
    const routeEnd = generated.resolvedEndingLocation || endingLocation.trim();
    const routeSuffix = routeEnd && routeEnd !== routeOrigin ? ` → ${routeEnd}` : '';

    const shareText = [
      `${generated.title} — TRAVELGURU AI`,
      `Route: ${routeOrigin} to ${routeDest}${routeSuffix} (${startDate} to ${endDate}, ${travelers} travelers)`,
      `Category: ${travelCategory} · Transit: ${transportationPreference}`,
      `Estimated Cost: ${formatWholeCurrency(totalEst, activeCurrency)} (${formatWholeCurrency(perPersonEst, activeCurrency)}/person)`,
      '',
      generated.tripSummary,
    ].join('\n');

    let copied = false;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: generated.title, text: shareText });
        copied = true;
        setShareFeedback('Shared');
      } catch {
        // Fallback to clipboard below
      }
    }

    if (!copied && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        let canWriteClipboard = true;
        if (navigator.permissions?.query) {
          try {
            const perm = await navigator.permissions.query({
              name: 'clipboard-write' as PermissionName,
            });
            if (perm.state === 'denied') canWriteClipboard = false;
          } catch {
            // Ignore browsers that don't support querying clipboard-write
          }
        }
        if (canWriteClipboard) {
          await navigator.clipboard.writeText(shareText);
          copied = true;
          setShareFeedback('Copied summary');
        }
      } catch {
        // Fallback to execCommand below
      }
    }

    if (!copied && typeof document !== 'undefined') {
      try {
        const ta = document.createElement('textarea');
        ta.value = shareText;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
        if (copied) setShareFeedback('Copied summary');
      } catch {
        copied = false;
      }
    }

    if (!copied) {
      setShareTextBox((prev) => (prev ? null : shareText));
      setShareFeedback('Share summary ready');
    } else {
      setShareTextBox(null);
    }
    setTimeout(() => setShareFeedback(''), 2600);
  };

  const toggleDay = (dayNumber: number) => {
    setExpandedDays((prev) => ({ ...prev, [dayNumber]: !prev[dayNumber] }));
  };

  const allDaysExpanded =
    generated !== null &&
    generated.days.length > 0 &&
    generated.days.every((d) => Boolean(expandedDays[d.dayNumber]));

  const toggleAllDays = () => {
    if (!generated) return;
    const nextState = !allDaysExpanded;
    const mapped: Record<number, boolean> = {};
    generated.days.forEach((d) => {
      mapped[d.dayNumber] = nextState;
    });
    setExpandedDays(mapped);
  };

  const matchedGuide = matchDestinationGuide(
    generated?.resolvedDestination || destination,
  );
  const computedDayCount =
    startDate && endDate && endDate >= startDate
      ? Math.round(
          (new Date(endDate).getTime() - new Date(startDate).getTime()) / (1000 * 60 * 60 * 24),
        ) + 1
      : null;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Trip Planning Form */}
        <form
          ref={formPanelRef}
          onSubmit={handleSubmit}
          className={`lg:col-span-5 print:hidden bg-white border border-slate-200 rounded-xl p-6 space-y-5 ${
            generated && !isEditingPreferences ? 'hidden lg:block' : ''
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                Plan Your Personalized Trip
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Dynamic Gemini AI itinerary planning for any domestic, international, or multi-city route.
              </p>
            </div>
            {computedDayCount !== null && (
              <span className="text-xs font-mono font-semibold text-teal-700 tabular-nums shrink-0">
                {computedDayCount} {computedDayCount === 1 ? 'Day' : 'Days'}
              </span>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3.5">
              <div>
                <label htmlFor="planner-origin" className="block text-xs font-medium text-slate-700 mb-1">
                  Starting Location
                </label>
                <input
                  ref={originInputRef}
                  id="planner-origin"
                  type="text"
                  required
                  value={origin}
                  onChange={(e) => setOrigin(e.target.value)}
                  placeholder="e.g., Bengaluru, Mumbai, London"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div>
                <label htmlFor="planner-dest" className="block text-xs font-medium text-slate-700 mb-1">
                  Destination (City, Region, Country, or Multi-City)
                </label>
                <input
                  id="planner-dest"
                  type="text"
                  required
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder="e.g., Mysuru, Manali, Dubai, Kyoto, Paris & Rome"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div>
                <label htmlFor="planner-ending" className="block text-xs font-medium text-slate-700 mb-1">
                  Ending / Return Location <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <input
                  id="planner-ending"
                  type="text"
                  value={endingLocation}
                  onChange={(e) => setEndingLocation(e.target.value)}
                  placeholder="Same as starting location if left blank"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="planner-start" className="block text-xs font-medium text-slate-700 mb-1">
                  Departure Date
                </label>
                <input
                  id="planner-start"
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>
              <div>
                <label htmlFor="planner-end" className="block text-xs font-medium text-slate-700 mb-1">
                  Return Date
                </label>
                <input
                  id="planner-end"
                  type="date"
                  required
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="planner-travelers" className="block text-xs font-medium text-slate-700 mb-1">
                  Travelers
                </label>
                <input
                  id="planner-travelers"
                  type="number"
                  min={1}
                  max={50}
                  required
                  value={travelers}
                  onChange={(e) => setTravelers(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>
              <div>
                <label htmlFor="planner-currency" className="block text-xs font-medium text-slate-700 mb-1">
                  Currency
                </label>
                <select
                  id="planner-currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                  className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                >
                  {CURRENCY_OPTIONS.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="planner-budget" className="block text-xs font-medium text-slate-700 mb-1">
                  Total Budget
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-medium text-slate-500">
                    {activeCurrencySymbol}
                  </span>
                  <input
                    id="planner-budget"
                    type="number"
                    min={currency === 'INR' || currency === 'JPY' ? 100 : 10}
                    step={currency === 'INR' || currency === 'JPY' ? 100 : 10}
                    required
                    value={budget}
                    onChange={(e) => setBudget(Number(e.target.value))}
                    className="w-full pl-7 pr-2.5 py-2 text-sm border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="planner-category" className="block text-xs font-medium text-slate-700 mb-1">
                  Travel Category
                </label>
                <select
                  id="planner-category"
                  value={travelCategory}
                  onChange={(e) => setTravelCategory(e.target.value as TravelCategory)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                >
                  {TRAVEL_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="planner-transport" className="block text-xs font-medium text-slate-700 mb-1">
                  Transportation Preference
                </label>
                <select
                  id="planner-transport"
                  value={transportationPreference}
                  onChange={(e) =>
                    setTransportationPreference(e.target.value as TransportationPreference)
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                >
                  {TRANSPORT_PREFERENCES.map((mode) => (
                    <option key={mode} value={mode}>
                      {mode}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700 mb-2">
                Interests <span className="text-slate-400 font-normal">(Optional — tailor highlights)</span>
              </span>
              <div className="flex flex-wrap gap-1.5">
                {INTEREST_OPTIONS.map((item) => {
                  const active = interests.includes(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleInterest(item)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                        active
                          ? 'bg-navy-900 border-navy-900 text-white'
                          : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      {item}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor="planner-notes" className="block text-xs font-medium text-slate-700 mb-1">
                Travel Pace & Preferences <span className="text-slate-400 font-normal">(Optional)</span>
              </label>
              <input
                id="planner-notes"
                type="text"
                maxLength={240}
                value={travelNotes}
                onChange={(e) => setTravelNotes(e.target.value)}
                placeholder="e.g., Vegetarian dining, relaxed mornings, family-friendly"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 px-4 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold tracking-wide inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 shadow-sm"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                GENERATING TRIP...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                GENERATE MY TRIP
              </>
            )}
          </button>
        </form>

        {/* Results Pane */}
        <div className="lg:col-span-7 print:col-span-12 space-y-5">
          {loading && (
            <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-4">
              <div className="flex items-center gap-3 text-slate-900">
                <Loader2 className="w-5 h-5 animate-spin text-teal-600 shrink-0" />
                <div>
                  <div className="font-display font-bold">
                    Validating route & crafting your {destination || 'custom'} itinerary...
                  </div>
                  <div className="text-xs text-slate-500">
                    Calculating {currency} transport, stay, food, and activity estimates for {travelers}{' '}
                    {travelers === 1 ? 'traveler' : 'travelers'}.
                  </div>
                </div>
              </div>
              <div className="h-28 bg-slate-100 rounded-lg animate-pulse" />
              <div className="grid grid-cols-2 gap-3">
                <div className="h-20 bg-slate-100 rounded-lg animate-pulse" />
                <div className="h-20 bg-slate-100 rounded-lg animate-pulse" />
              </div>
              <div className="h-32 bg-slate-100 rounded-lg animate-pulse" />
            </div>
          )}

          {!loading && clarification && (
            <div
              role="region"
              aria-label="Destination clarification"
              className="bg-white border border-amber-200 rounded-xl p-6 space-y-4"
            >
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                  <HelpCircle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Please Clarify Your Destination
                  </h3>
                  <p className="text-sm text-slate-600 mt-1">{clarification.question}</p>
                </div>
              </div>

              {clarification.options.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-medium text-slate-500">
                    Select one of the recognized destinations below to generate your itinerary:
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {clarification.options.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => runGeneration(opt)}
                        className="px-3.5 py-2 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-xs font-semibold transition-colors"
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {!loading && !clarification && !generated && (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
              <div className="w-12 h-12 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center mx-auto mb-4">
                <Compass className="w-6 h-6" />
              </div>
              <h3 className="font-display text-lg font-bold text-slate-900 mb-2">
                Your AI Itinerary Will Appear Here
              </h3>
              <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
                Enter any starting city and destination worldwide—including Indian hill stations,
                international cities, hidden gems, or multi-city routes—choose your currency and
                budget, and click <strong>GENERATE MY TRIP</strong>.
              </p>
            </div>
          )}

          {!loading && generated && (() => {
            const activeCurrency =
              generated.currency || generated.budgetBreakdown.currency || currency;
            const headerOrigin = generated.resolvedOrigin || origin;
            const headerDest = generated.resolvedDestination || destination;
            const headerEnd = generated.resolvedEndingLocation || endingLocation.trim();
            const hasOpenJawEnd =
              Boolean(headerEnd) && headerEnd.toLowerCase() !== headerOrigin.toLowerCase();

            return (
              <div className="space-y-5">
                {generated.correctionNote && (
                  <div className="p-3.5 rounded-lg bg-sky-50 border border-sky-200 text-xs text-sky-900 flex items-start gap-2.5">
                    <Info className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
                    <span>{generated.correctionNote}</span>
                  </div>
                )}

                {/* Destination Visual Header & Actions */}
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="relative h-44 sm:h-52 bg-gradient-to-br from-navy-950 via-navy-800 to-teal-700">
                    {matchedGuide ? (
                      <>
                        <img
                          src={matchedGuide.image}
                          alt={`${matchedGuide.name}, ${matchedGuide.country}`}
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-navy-950/90 via-navy-900/50 to-navy-950/20" />
                      </>
                    ) : (
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 800 220"
                        className="absolute inset-0 w-full h-full opacity-35"
                        preserveAspectRatio="none"
                      >
                        <path
                          d="M0 165 Q 160 115 320 150 T 640 130 L 800 145 L 800 220 L 0 220 Z"
                          fill="#14b8a6"
                          fillOpacity="0.35"
                        />
                        <path
                          d="M0 185 Q 200 145 420 175 T 800 165 L 800 220 L 0 220 Z"
                          fill="#071324"
                          fillOpacity="0.65"
                        />
                      </svg>
                    )}

                    <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6 text-white">
                      <div className="text-xs text-teal-200 font-medium flex flex-wrap items-center gap-x-2 gap-y-1 mb-1.5">
                        <span>
                          {headerOrigin} → {headerDest}
                          {hasOpenJawEnd ? ` → ${headerEnd}` : ''}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {generated.days.length}{' '}
                          {generated.days.length === 1 ? 'Day' : 'Days'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {travelers} {travelers === 1 ? 'Traveler' : 'Travelers'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{travelCategory}</span>
                        <span aria-hidden="true">·</span>
                        <span>{transportationPreference}</span>
                      </div>
                      <h3 className="font-display text-xl sm:text-2xl font-bold text-white leading-tight">
                        {generated.title}
                      </h3>
                    </div>
                  </div>

                  {/* Interactive Action Toolbar */}
                  <div className="p-4 sm:px-6 border-b border-slate-100 flex flex-wrap items-center gap-2 print:hidden">
                    <button
                      type="button"
                      onClick={() => runGeneration()}
                      disabled={loading}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium transition-colors"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Regenerate Itinerary
                    </button>
                    <button
                      type="button"
                      onClick={handleEditPreferences}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium transition-colors"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit Preferences
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSaveTrip(false)}
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-xs font-medium transition-colors"
                    >
                      {savedTripId ? (
                        <Check className="w-3.5 h-3.5 text-teal-400" />
                      ) : (
                        <BookmarkPlus className="w-3.5 h-3.5" />
                      )}
                      {savedTripId
                        ? isCloudSynced
                          ? 'Saved to Firestore'
                          : 'Saved (Demo Mode)'
                        : 'Save Trip'}
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadPdf}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download PDF
                    </button>
                    <button
                      type="button"
                      onClick={handlePrint}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium transition-colors"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Print Itinerary
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!generated) return;
                        const activePlanCurrency =
                          generated.currency || generated.budgetBreakdown.currency || currency;
                        openBookingWithTrip({
                          kind: 'draft',
                          draft: {
                            id: savedTripId || `draft_${Date.now()}`,
                            title: generated.title,
                            origin: generated.resolvedOrigin || origin.trim(),
                            destination: generated.resolvedDestination || destination.trim(),
                            endingLocation:
                              generated.resolvedEndingLocation || endingLocation.trim() || undefined,
                            startDate,
                            endDate,
                            travelers: Number(travelers),
                            budget: Number(budget),
                            currency: activePlanCurrency,
                            travelCategory,
                            transportationPreference,
                            plan: generated,
                            createdAtIso: new Date().toISOString(),
                          },
                        });
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold transition-colors"
                    >
                      <Plane className="w-3.5 h-3.5" />
                      Find Booking Options
                    </button>
                    <button
                      type="button"
                      onClick={handleShare}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium transition-colors"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      {shareFeedback || 'Share Trip'}
                    </button>
                  </div>

                  {/* Persistence / Demo Mode Status */}
                  <div className="px-4 sm:px-6 py-2.5 bg-slate-50 border-b border-slate-100 text-xs flex flex-wrap items-center justify-between gap-2 print:hidden">
                    {savedTripId ? (
                      <span className="text-teal-800 font-medium">
                        {isCloudSynced
                          ? 'Trip saved to Cloud Firestore.'
                          : 'Trip saved locally in Demo Mode (sign in for Cloud Firestore sync).'}
                      </span>
                    ) : (
                      <span className="text-slate-600">
                        {isCloudSynced
                          ? 'Cloud Firestore connected — click Save Trip to persist.'
                          : 'Demo mode active — trips save locally in this browser session.'}
                      </span>
                    )}
                    {savedTripId && (
                      <button
                        type="button"
                        onClick={() => navigate('trips')}
                        className="text-teal-700 hover:text-teal-800 font-semibold underline"
                      >
                        View in My Trips
                      </button>
                    )}
                  </div>

                  {shareTextBox && (
                    <div className="px-4 sm:px-6 py-3 bg-teal-50/70 border-b border-teal-100 print:hidden">
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="text-xs font-semibold text-teal-900">
                          Shareable Trip Summary
                        </span>
                        <button
                          type="button"
                          onClick={() => setShareTextBox(null)}
                          className="text-xs text-teal-700 hover:text-teal-900 font-medium"
                        >
                          Dismiss
                        </button>
                      </div>
                      <pre className="text-xs text-slate-700 whitespace-pre-wrap font-sans bg-white border border-teal-200 rounded-lg p-3">
                        {shareTextBox}
                      </pre>
                    </div>
                  )}

                  {/* Trip Summary & Destination Overview */}
                  <div className="p-5 sm:p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="p-4 rounded-lg bg-slate-50">
                      <div className="text-xs font-semibold text-navy-900 mb-1">Trip Summary</div>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {generated.tripSummary}
                      </p>
                    </div>
                    <div className="p-4 rounded-lg bg-slate-50">
                      <div className="text-xs font-semibold text-navy-900 mb-1">
                        Destination Overview
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {generated.destinationOverview}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Smart Budget Calculation */}
                {(() => {
                  const b = generated.budgetBreakdown;
                  const totalEst = b.totalEstimatedCost ?? b.totalEstimatedCostInr ?? 0;
                  const perPersonEst = b.perPersonEstimated ?? b.perPersonEstimatedInr ?? 0;
                  const availBudget = b.availableBudget ?? b.availableBudgetInr ?? budget;
                  const remBudget = b.remainingBudget ?? b.remainingBudgetInr ?? 0;
                  const isOverBudget = remBudget < 0;
                  const categories = [
                    { label: 'Transportation', value: b.transportation, barClass: 'bg-navy-800' },
                    { label: 'Accommodation', value: b.accommodation, barClass: 'bg-teal-600' },
                    { label: 'Food', value: b.food, barClass: 'bg-sky-600' },
                    { label: 'Activities', value: b.activities, barClass: 'bg-amber-500' },
                    { label: 'Miscellaneous', value: b.miscellaneous, barClass: 'bg-slate-500' },
                  ];

                  return (
                    <section
                      aria-label="Smart Budget Calculation"
                      className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5 print-avoid-break"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Wallet className="w-4 h-4 text-teal-600" />
                          <h4 className="font-display text-base font-bold text-slate-900">
                            Smart Budget Calculation ({activeCurrency} Estimates)
                          </h4>
                        </div>
                        <span className="text-xs text-slate-500">
                          Target Budget:{' '}
                          <strong className="font-mono text-slate-800 tabular-nums">
                            {formatWholeCurrency(availBudget, activeCurrency)}
                          </strong>
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-100">
                          <div className="text-[11px] font-medium text-slate-500">
                            Total Estimated Cost
                          </div>
                          <div className="font-mono text-lg font-bold text-navy-900 tabular-nums mt-0.5">
                            {formatWholeCurrency(totalEst, activeCurrency)}
                          </div>
                        </div>
                        <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-100">
                          <div className="text-[11px] font-medium text-slate-500">
                            Cost Per Traveler
                          </div>
                          <div className="font-mono text-lg font-bold text-teal-700 tabular-nums mt-0.5">
                            {formatWholeCurrency(perPersonEst, activeCurrency)}
                          </div>
                        </div>
                        <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-100">
                          <div className="text-[11px] font-medium text-slate-500">
                            {isOverBudget ? 'Over Budget By' : 'Remaining Budget'}
                          </div>
                          <div
                            className={`font-mono text-lg font-bold tabular-nums mt-0.5 ${
                              isOverBudget ? 'text-rose-700' : 'text-emerald-700'
                            }`}
                          >
                            {formatWholeCurrency(Math.abs(remBudget), activeCurrency)}
                          </div>
                        </div>
                        <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-100">
                          <div className="text-[11px] font-medium text-slate-500">
                            Budget Utilization
                          </div>
                          <div
                            className={`font-mono text-lg font-bold tabular-nums mt-0.5 ${
                              b.utilizationPercent > 100 ? 'text-rose-700' : 'text-slate-900'
                            }`}
                          >
                            {b.utilizationPercent}%
                          </div>
                        </div>
                      </div>

                      {/* 5 Category Breakdown Bars */}
                      <div className="space-y-3">
                        {categories.map((cat) => {
                          const sharePct =
                            totalEst > 0 ? Math.round((cat.value / totalEst) * 100) : 0;
                          return (
                            <div key={cat.label}>
                              <div className="flex items-center justify-between text-xs mb-1">
                                <span className="font-medium text-slate-700">{cat.label}</span>
                                <span className="font-mono text-slate-800 tabular-nums">
                                  {formatWholeCurrency(cat.value, activeCurrency)} ({sharePct}%)
                                </span>
                              </div>
                              <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                                <div
                                  className={`h-full ${cat.barClass} rounded-full transition-all`}
                                  style={{ width: `${Math.min(100, sharePct)}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="text-[11px] text-slate-500 pt-2 border-t border-slate-100 flex items-start gap-2">
                        <AlertCircle className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                        <span>
                          AI-generated cost estimates in {activeCurrency} for planning guidance
                          only — not confirmed live prices, ticket availability, or guaranteed
                          opening hours. Category totals sum exactly to{' '}
                          {formatWholeCurrency(totalEst, activeCurrency)}.
                        </span>
                      </div>
                    </section>
                  );
                })()}

                {/* Day-wise Expandable Itinerary Timeline */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-slate-900">
                      <Calendar className="w-4 h-4 text-teal-600" />
                      <h4 className="font-display text-base font-bold">Day-Wise Itinerary</h4>
                    </div>
                    <button
                      type="button"
                      onClick={toggleAllDays}
                      className="text-xs font-semibold text-teal-700 hover:text-teal-800 print:hidden"
                    >
                      {allDaysExpanded ? 'Collapse All' : 'Expand All'}
                    </button>
                  </div>

                  {generated.days.map((day) => {
                    const isOpen = Boolean(expandedDays[day.dayNumber]);
                    const slots = [
                      { period: 'Morning', data: day.morning },
                      { period: 'Afternoon', data: day.afternoon },
                      { period: 'Evening', data: day.evening },
                    ];

                    return (
                      <article
                        key={day.dayNumber}
                        className="bg-white border border-slate-200 rounded-xl overflow-hidden print-avoid-break"
                      >
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={() => toggleDay(day.dayNumber)}
                          className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-50/70 transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-mono font-semibold text-teal-700">
                              DAY {day.dayNumber}
                            </div>
                            <h5 className="font-display text-base font-bold text-slate-900 truncate">
                              {day.title}
                            </h5>
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                              Est. {formatWholeCurrency(day.dayCostEstimate || 0, activeCurrency)}
                            </span>
                            {isOpen ? (
                              <ChevronUp className="w-4 h-4 text-slate-500 print:hidden" />
                            ) : (
                              <ChevronDown className="w-4 h-4 text-slate-500 print:hidden" />
                            )}
                          </div>
                        </button>

                        {isOpen && (
                          <div className="px-5 pb-5 pt-2 border-t border-slate-100 space-y-5">
                            {/* Vertical Interactive Timeline */}
                            <ol className="relative border-l border-slate-200 ml-2.5 space-y-5 pl-6 pt-1">
                              {slots.map((slot) => {
                                if (!slot.data) return null;
                                const slotCost =
                                  slot.data.estimatedCost ?? slot.data.estimatedCostInr ?? 0;
                                return (
                                  <li key={slot.period} className="relative">
                                    <span
                                      aria-hidden="true"
                                      className="absolute -left-[29px] top-1 w-2.5 h-2.5 rounded-full bg-teal-600 ring-4 ring-white"
                                    />
                                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                                      <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 mb-0.5">
                                          <span className="font-semibold text-navy-900">
                                            {slot.period}
                                          </span>
                                          <span aria-hidden="true">·</span>
                                          <span className="inline-flex items-center gap-1 font-mono">
                                            <Clock className="w-3 h-3 text-teal-600" />
                                            {slot.data.timeRange}
                                          </span>
                                          <span aria-hidden="true">·</span>
                                          <span className="inline-flex items-center gap-1">
                                            <MapPin className="w-3 h-3 text-slate-400" />
                                            {slot.data.location}
                                          </span>
                                        </div>
                                        <div className="text-sm font-semibold text-slate-900">
                                          {slot.data.title}
                                        </div>
                                        <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                                          {slot.data.description}
                                        </p>
                                      </div>
                                      <div className="font-mono text-xs font-semibold text-teal-700 tabular-nums shrink-0">
                                        {slotCost > 0
                                          ? `Est. ${formatWholeCurrency(slotCost, activeCurrency)}`
                                          : `Free / ${formatWholeCurrency(0, activeCurrency)}`}
                                      </div>
                                    </div>
                                  </li>
                                );
                              })}
                            </ol>

                            {/* Attractions & Restaurants */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-slate-100">
                              {day.attractions && day.attractions.length > 0 && (
                                <div className="p-3.5 rounded-lg bg-slate-50 space-y-2">
                                  <div className="text-xs font-semibold text-slate-900">
                                    Key Attractions
                                  </div>
                                  <ul className="space-y-1.5 text-xs text-slate-600">
                                    {day.attractions.map((attr, idx) => (
                                      <li key={idx}>
                                        <strong className="text-slate-800">{attr.name}</strong> (
                                        {attr.location}) — {attr.description}
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}

                              {day.suggestedRestaurants && day.suggestedRestaurants.length > 0 && (
                                <div className="p-3.5 rounded-lg bg-slate-50 space-y-2">
                                  <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                                    <Utensils className="w-3.5 h-3.5 text-teal-600" />
                                    Suggested Restaurants
                                  </div>
                                  <ul className="space-y-1.5 text-xs text-slate-600">
                                    {day.suggestedRestaurants.map((rest, idx) => {
                                      const perPerson =
                                        rest.estimatedCostPerPerson ??
                                        rest.estimatedCostPerPersonInr ??
                                        0;
                                      return (
                                        <li key={idx} className="flex items-start justify-between gap-2">
                                          <span>
                                            <strong className="text-slate-800">{rest.name}</strong> ·{' '}
                                            {rest.cuisine} ({rest.area})
                                          </span>
                                          <span className="font-mono text-teal-700 tabular-nums shrink-0">
                                            ~{formatWholeCurrency(perPerson, activeCurrency)}/p
                                          </span>
                                        </li>
                                      );
                                    })}
                                  </ul>
                                </div>
                              )}
                            </div>

                            {/* Local Transit Tip */}
                            {day.transportTip && (
                              <div className="flex items-start gap-2 text-xs text-slate-600 pt-1">
                                <Train className="w-3.5 h-3.5 text-teal-600 shrink-0 mt-0.5" />
                                <span>
                                  <strong className="text-slate-800">Local Transit:</strong>{' '}
                                  {day.transportTip}
                                </span>
                              </div>
                            )}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>

                {/* Transportation, Accommodation & Travel Tips */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 print-avoid-break">
                  <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                    <div className="flex items-center gap-2 text-slate-900">
                      <Train className="w-4 h-4 text-teal-600" />
                      <h4 className="font-display text-sm font-bold">
                        Transportation Recommendations
                      </h4>
                    </div>
                    <ul className="space-y-2 text-xs text-slate-600">
                      {generated.transportationRecommendations.map((rec, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="text-teal-600 font-bold">•</span>
                          <span>{rec}</span>
                        </li>
                      ))}
                    </ul>
                  </section>

                  <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                    <div className="flex items-center gap-2 text-slate-900">
                      <Users className="w-4 h-4 text-teal-600" />
                      <h4 className="font-display text-sm font-bold">Accommodation Suggestions</h4>
                    </div>
                    <div className="space-y-2.5">
                      {generated.accommodationSuggestions.map((acc, idx) => {
                        const perNight = acc.estimatedPerNight ?? acc.estimatedPerNightInr ?? 0;
                        return (
                          <div
                            key={idx}
                            className="p-3 rounded-lg bg-slate-50 border border-slate-100 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2 font-semibold text-slate-900">
                              <span>{acc.name}</span>
                              <span className="font-mono text-teal-700 tabular-nums">
                                ~{formatWholeCurrency(perNight, activeCurrency)}/night
                              </span>
                            </div>
                            <div className="text-slate-500 mt-0.5">
                              {acc.area} · {acc.tier}
                            </div>
                            {acc.notes && <p className="text-slate-600 mt-1">{acc.notes}</p>}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                </div>

                {generated.travelTips.length > 0 && (
                  <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5 print-avoid-break">
                    <h4 className="font-display text-sm font-bold text-slate-900">
                      Practical Travel Tips
                    </h4>
                    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-slate-600">
                      {generated.travelTips.map((tip, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="text-teal-600 font-bold">•</span>
                          <span>{tip}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </div>
            );
          })()}
        </div>
      </div>
    </div>
  );
}
