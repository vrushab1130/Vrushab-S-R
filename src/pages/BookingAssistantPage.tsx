import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  BookmarkCheck,
  Building2,
  Bus,
  Calculator,
  Calendar,
  Car,
  CheckCircle2,
  Clock,
  Compass,
  ExternalLink,
  History,
  Info,
  Loader2,
  MapPin,
  Plane,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Train,
  Trash2,
  Upload,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useTravel } from '../context/TravelContext';
import { auth } from '../services/firebase';
import type {
  BookingAiResult,
  BookingCategory,
  BookingPrefillPayload,
  BookingRecommendationCard,
  BookingSearchHistoryEntry,
  BookingSearchParams,
  CurrencyCode,
  ExternalBookingPortal,
} from '../types/travel';
import { formatWholeCurrency } from '../utils/budget';
import {
  ACTIVITY_CATEGORY_OPTIONS,
  BOOKING_CATEGORIES,
  buildBookingPrefillFromTrip,
  buildExternalBookingLinks,
  calculateBookingBudgetComparison,
  sanitizeBookingUrl,
  validateBookingSearchInput,
} from '../utils/booking';

const CURRENCY_OPTIONS: { code: CurrencyCode; label: string }[] = [
  { code: 'INR', label: 'INR (₹)' },
  { code: 'USD', label: 'USD ($)' },
  { code: 'EUR', label: 'EUR (€)' },
  { code: 'GBP', label: 'GBP (£)' },
  { code: 'JPY', label: 'JPY (¥)' },
];

const CATEGORY_ICONS: Record<BookingCategory, React.ComponentType<{ className?: string }>> = {
  flights: Plane,
  hotels: Building2,
  trains: Train,
  buses: Bus,
  activities: Compass,
  local_transport: Car,
};

function defaultDateOffset(daysFromNow: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  return d.toISOString().slice(0, 10);
}

export function BookingAssistantPage() {
  const {
    userProfile,
    isCloudSynced,
    trips,
    latestGeneratedTrip,
    savedBudgets,
    savedBookings,
    saveBookingOption,
    removeBookingOption,
    bookingSearches,
    recordBookingSearch,
    deleteBookingSearch,
    bookingPrefill,
    setBookingPrefill,
    navigate,
  } = useTravel();

  const initialCurrency: CurrencyCode = userProfile.preferredCurrency || 'INR';

  const [category, setCategory] = useState<BookingCategory>('flights');
  const [origin, setOrigin] = useState(
    userProfile.homeCity && userProfile.homeCity !== 'San Francisco, USA'
      ? userProfile.homeCity
      : 'Bengaluru',
  );
  const [destination, setDestination] = useState('Goa');
  const [departureDate, setDepartureDate] = useState(() => defaultDateOffset(14));
  const [returnDate, setReturnDate] = useState(() => defaultDateOffset(17));
  const [isRoundTrip, setIsRoundTrip] = useState(true);
  const [travelers, setTravelers] = useState(2);
  const [travelClass, setTravelClass] = useState(BOOKING_CATEGORIES[0].classes[0]);
  const [currency, setCurrency] = useState<CurrencyCode>(initialCurrency);
  const [budgetMax, setBudgetMax] = useState<number>(
    initialCurrency === 'INR' ? 18000 : initialCurrency === 'JPY' ? 180000 : 1200,
  );

  // Hotel-specific state
  const [checkInDate, setCheckInDate] = useState(() => defaultDateOffset(14));
  const [checkOutDate, setCheckOutDate] = useState(() => defaultDateOffset(17));
  const [rooms, setRooms] = useState(1);
  const [guests, setGuests] = useState(2);

  // Activity-specific state
  const [activityCategory, setActivityCategory] = useState(ACTIVITY_CATEGORY_OPTIONS[0]);
  const [preferredDate, setPreferredDate] = useState(() => defaultDateOffset(15));

  // Linked itinerary / Expense Predictor context
  const [activePrefill, setActivePrefill] = useState<BookingPrefillPayload | null>(null);
  const [selectedImportKey, setSelectedImportKey] = useState<string>('');
  const [transportEstimateOverride, setTransportEstimateOverride] = useState<number>(0);
  const [accommodationEstimateOverride, setAccommodationEstimateOverride] = useState<number>(0);
  const [activitiesEstimateOverride, setActivitiesEstimateOverride] = useState<number>(0);

  // AI & Search execution states
  const [validationError, setValidationError] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiResult, setAiResult] = useState<BookingAiResult | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [historyTab, setHistoryTab] = useState<'saved' | 'searches'>('saved');

  // Apply prefill passed from Trip Planner, My Trips, or Smart Budget
  const applyPrefillPayload = (payload: BookingPrefillPayload) => {
    setActivePrefill(payload);
    setCategory(payload.preferredCategory);
    const meta = BOOKING_CATEGORIES.find((c) => c.id === payload.preferredCategory);
    if (meta) {
      setTravelClass(meta.classes[0]);
    }
    if (payload.origin) setOrigin(payload.origin);
    if (payload.destination) setDestination(payload.destination);
    if (payload.startDate) {
      setDepartureDate(payload.startDate);
      setCheckInDate(payload.startDate);
      setPreferredDate(payload.startDate);
    }
    if (payload.endDate) {
      setReturnDate(payload.endDate);
      setCheckOutDate(payload.endDate);
      setIsRoundTrip(payload.endDate >= payload.startDate);
    }
    setTravelers(payload.travelers);
    setGuests(payload.travelers);
    setRooms(payload.rooms);
    setCurrency(payload.currency);
    if (payload.budget > 0) {
      setBudgetMax(payload.budget);
    }
    setTransportEstimateOverride(payload.estimatedTransportCost);
    setAccommodationEstimateOverride(payload.estimatedAccommodationCost);
    setActivitiesEstimateOverride(payload.estimatedActivitiesCost);
    setAiError('');
    setValidationError('');
  };

  useEffect(() => {
    if (bookingPrefill) {
      applyPrefillPayload(bookingPrefill);
      setBookingPrefill(null);
    }
  }, [bookingPrefill, setBookingPrefill]);

  // Keep travelClass valid when user switches booking categories
  const handleSelectCategory = (nextCat: BookingCategory) => {
    setCategory(nextCat);
    setValidationError('');
    const meta = BOOKING_CATEGORIES.find((c) => c.id === nextCat);
    if (meta && !meta.classes.includes(travelClass)) {
      setTravelClass(meta.classes[0]);
    }
    if (nextCat === 'activities' && !ACTIVITY_CATEGORY_OPTIONS.includes(activityCategory)) {
      setActivityCategory(ACTIVITY_CATEGORY_OPTIONS[0]);
    }
  };

  // Importable trip options for the inline Trip Planner import selector
  const importableSources = useMemo(() => {
    const list: { key: string; label: string }[] = [];
    if (latestGeneratedTrip) {
      list.push({
        key: `draft:${latestGeneratedTrip.id}`,
        label: `Latest AI Trip: ${latestGeneratedTrip.title} (${latestGeneratedTrip.destination})`,
      });
    }
    for (const t of trips) {
      list.push({
        key: `trip:${t.id}`,
        label: `${t.title} (${t.origin} → ${t.resolvedDestination || t.destination})`,
      });
    }
    return list;
  }, [latestGeneratedTrip, trips]);

  const handleImportTripContext = () => {
    const key = selectedImportKey || importableSources[0]?.key;
    if (!key) return;
    if (key.startsWith('draft:') && latestGeneratedTrip) {
      applyPrefillPayload(buildBookingPrefillFromTrip({ kind: 'draft', draft: latestGeneratedTrip }));
      return;
    }
    if (key.startsWith('trip:')) {
      const tripId = key.slice(5);
      const found = trips.find((t) => t.id === tripId);
      if (found) {
        applyPrefillPayload(buildBookingPrefillFromTrip({ kind: 'trip', trip: found }));
      }
    }
  };

  const currentSearchParams: BookingSearchParams = useMemo(
    () => ({
      category,
      origin: origin.trim(),
      destination: destination.trim(),
      departureDate,
      returnDate: isRoundTrip ? returnDate : undefined,
      isRoundTrip,
      travelers: Math.max(1, Math.round(Number(travelers) || 1)),
      travelClass,
      budgetMax: Math.max(0, Math.round(Number(budgetMax) || 0)),
      currency,
      checkInDate,
      checkOutDate,
      rooms: Math.max(1, Math.round(Number(rooms) || 1)),
      guests: Math.max(1, Math.round(Number(guests) || 1)),
      hotelBudget: category === 'hotels' ? Math.max(0, Math.round(Number(budgetMax) || 0)) : undefined,
      activityCategory,
      preferredDate,
      activityBudget:
        category === 'activities' ? Math.max(0, Math.round(Number(budgetMax) || 0)) : undefined,
      linkedTripId: activePrefill?.tripId,
      linkedTripTitle: activePrefill?.title,
      itineraryContextSummary: activePrefill?.itineraryContextSummary,
    }),
    [
      category,
      origin,
      destination,
      departureDate,
      returnDate,
      isRoundTrip,
      travelers,
      travelClass,
      budgetMax,
      currency,
      checkInDate,
      checkOutDate,
      rooms,
      guests,
      activityCategory,
      preferredDate,
      activePrefill,
    ],
  );

  const externalPortals = useMemo(
    () => buildExternalBookingLinks(currentSearchParams),
    [currentSearchParams],
  );

  // Connect Expense Predictor / Smart Budget estimates
  const matchedSavedBudget = useMemo(() => {
    const destLower = destination.trim().toLowerCase();
    if (!destLower) return null;
    return (
      savedBudgets.find(
        (b) =>
          b.destination.toLowerCase().includes(destLower) ||
          destLower.includes(b.destination.toLowerCase()),
      ) || null
    );
  }, [savedBudgets, destination]);

  const budgetComparison = useMemo(() => {
    const aiBreakdown = aiResult?.estimatedCostBreakdown;
    const transportEst =
      (aiBreakdown && aiBreakdown.transportEstimate > 0 ? aiBreakdown.transportEstimate : 0) ||
      transportEstimateOverride ||
      matchedSavedBudget?.categories.transportation ||
      0;
    const accommodationEst =
      (aiBreakdown && aiBreakdown.accommodationEstimate > 0 ? aiBreakdown.accommodationEstimate : 0) ||
      accommodationEstimateOverride ||
      matchedSavedBudget?.categories.accommodation ||
      0;
    const activitiesEst =
      (aiBreakdown && aiBreakdown.activitiesEstimate > 0 ? aiBreakdown.activitiesEstimate : 0) ||
      activitiesEstimateOverride ||
      (matchedSavedBudget
        ? matchedSavedBudget.categories.attractions + matchedSavedBudget.categories.entertainment
        : 0);

    const travelBudget = activePrefill?.budget || matchedSavedBudget?.availableBudget || budgetMax;
    return calculateBookingBudgetComparison({
      transportEstimate: transportEst,
      accommodationEstimate: accommodationEst,
      activitiesEstimate: activitiesEst,
      travelBudget,
    });
  }, [
    aiResult,
    transportEstimateOverride,
    accommodationEstimateOverride,
    activitiesEstimateOverride,
    matchedSavedBudget,
    activePrefill,
    budgetMax,
  ]);

  const handleSearch = async (e?: React.FormEvent, overrideParams?: BookingSearchParams) => {
    if (e) e.preventDefault();
    if (aiLoading) return;
    const paramsToUse = overrideParams || currentSearchParams;
    setValidationError('');
    setAiError('');

    const check = validateBookingSearchInput(paramsToUse);
    if (!check.valid) {
      setValidationError(check.error || 'Please check your booking search fields.');
      return;
    }

    setHasSearched(true);
    setAiLoading(true);

    // Record search in Firestore / Demo Mode
    recordBookingSearch({
      category: paramsToUse.category,
      origin: paramsToUse.origin || undefined,
      destination: paramsToUse.destination,
      departureDate: paramsToUse.category !== 'hotels' && paramsToUse.category !== 'activities' ? paramsToUse.departureDate : undefined,
      returnDate: paramsToUse.isRoundTrip ? paramsToUse.returnDate : undefined,
      checkInDate: paramsToUse.category === 'hotels' ? paramsToUse.checkInDate : undefined,
      checkOutDate: paramsToUse.category === 'hotels' ? paramsToUse.checkOutDate : undefined,
      preferredDate: paramsToUse.category === 'activities' ? paramsToUse.preferredDate : undefined,
      travelers: paramsToUse.travelers,
      rooms: paramsToUse.category === 'hotels' ? paramsToUse.rooms : undefined,
      travelClass: paramsToUse.travelClass,
      activityCategory: paramsToUse.category === 'activities' ? paramsToUse.activityCategory : undefined,
      budgetMax: paramsToUse.budgetMax,
      currency: paramsToUse.currency,
      linkedTripTitle: paramsToUse.linkedTripTitle,
    }).catch(() => {
      // Search history errors surfaced by handleFirestoreError if authenticated
    });

    try {
      const idToken = auth.currentUser ? await auth.currentUser.getIdToken() : null;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (idToken) headers.Authorization = `Bearer ${idToken}`;

      const res = await fetch('/api/ai/booking-assist', {
        method: 'POST',
        headers,
        body: JSON.stringify(paramsToUse),
      });

      const payload = (await res.json()) as {
        result?: BookingAiResult;
        error?: string;
      };

      if (!res.ok || !payload.result) {
        throw new Error(payload.error || 'Unable to fetch Gemini AI booking recommendations.');
      }

      setAiResult(payload.result);
    } catch (err) {
      setAiResult(null);
      setAiError(
        err instanceof Error
          ? err.message
          : 'Unable to reach Gemini AI booking assistant right now.',
      );
    } finally {
      setAiLoading(false);
    }
  };

  const isOptionSaved = (providerName: string, optionName: string, url: string) =>
    savedBookings.some(
      (b) =>
        b.bookingUrl === url &&
        b.providerName.toLowerCase() === providerName.toLowerCase() &&
        b.optionName.toLowerCase() === optionName.toLowerCase(),
    );

  const handleToggleSaveRecommendation = async (card: BookingRecommendationCard) => {
    const existing = savedBookings.find(
      (b) =>
        b.bookingUrl === card.bookingUrl &&
        b.providerName.toLowerCase() === card.providerName.toLowerCase() &&
        b.optionName.toLowerCase() === card.optionName.toLowerCase(),
    );
    if (existing) {
      await removeBookingOption(existing.id);
      return;
    }
    await saveBookingOption({
      category: card.category,
      providerName: card.providerName,
      optionName: card.optionName,
      destination: destination.trim() || 'Destination',
      origin: origin.trim() || undefined,
      details: card.details,
      travelInfo: card.travelInfo,
      estimatedCostNote: card.estimatedCostNote,
      bookingUrl: card.bookingUrl,
      sourceType: card.sourceType,
      currency,
    });
  };

  const handleSaveExternalPortal = async (portal: ExternalBookingPortal) => {
    const existing = savedBookings.find(
      (b) =>
        b.bookingUrl === portal.url &&
        b.providerName.toLowerCase() === portal.providerName.toLowerCase() &&
        b.optionName.toLowerCase() === portal.label.toLowerCase(),
    );
    if (existing) {
      await removeBookingOption(existing.id);
      return;
    }
    await saveBookingOption({
      category,
      providerName: portal.providerName,
      optionName: portal.label,
      destination: destination.trim() || 'Destination',
      origin: origin.trim() || undefined,
      details: portal.description,
      travelInfo: `${portal.badge} · External official search link`,
      estimatedCostNote: 'Verify live prices directly on official website',
      bookingUrl: portal.url,
      sourceType: 'external_search',
      currency,
    });
  };

  const handleRerunSearchHistory = (entry: BookingSearchHistoryEntry) => {
    setCategory(entry.category);
    if (entry.origin) setOrigin(entry.origin);
    setDestination(entry.destination);
    if (entry.departureDate) setDepartureDate(entry.departureDate);
    if (entry.returnDate) {
      setReturnDate(entry.returnDate);
      setIsRoundTrip(true);
    } else {
      setIsRoundTrip(false);
    }
    if (entry.checkInDate) setCheckInDate(entry.checkInDate);
    if (entry.checkOutDate) setCheckOutDate(entry.checkOutDate);
    if (entry.preferredDate) setPreferredDate(entry.preferredDate);
    setTravelers(entry.travelers);
    setGuests(entry.travelers);
    if (entry.rooms) setRooms(entry.rooms);
    if (entry.travelClass) setTravelClass(entry.travelClass);
    if (entry.activityCategory) setActivityCategory(entry.activityCategory);
    setBudgetMax(entry.budgetMax);
    setCurrency(entry.currency);

    const rebuilt: BookingSearchParams = {
      category: entry.category,
      origin: entry.origin || origin,
      destination: entry.destination,
      departureDate: entry.departureDate || departureDate,
      returnDate: entry.returnDate,
      isRoundTrip: Boolean(entry.returnDate),
      travelers: entry.travelers,
      travelClass: entry.travelClass || 'Standard',
      budgetMax: entry.budgetMax,
      currency: entry.currency,
      checkInDate: entry.checkInDate,
      checkOutDate: entry.checkOutDate,
      rooms: entry.rooms,
      guests: entry.travelers,
      activityCategory: entry.activityCategory,
      preferredDate: entry.preferredDate,
    };
    handleSearch(undefined, rebuilt);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const activeCategoryMeta =
    BOOKING_CATEGORIES.find((c) => c.id === category) || BOOKING_CATEGORIES[0];

  const isTransitMode =
    category === 'flights' ||
    category === 'trains' ||
    category === 'buses' ||
    category === 'local_transport';

  return (
    <div className="space-y-6">
      {/* Honest Recommendation & External Search Disclosure */}
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3 text-xs text-amber-950">
        <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="font-semibold">
            AI Booking Recommendations & Official External Search Portals
          </div>
          <p className="leading-relaxed text-amber-900">
            Live airline, IRCTC rail, hotel, and ticket reservation APIs are not connected. All
            options below are labeled as <strong>recommendations or external search links</strong>{' '}
            with planning cost estimates — never unverified live fares, availability, or booking
            confirmations. Always verify live prices on the official provider links before paying.
          </p>
        </div>
      </div>

      {/* Trip Planner Auto-Import & Linked Itinerary Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-teal-600 shrink-0" />
            <div>
              <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
                Smart Itinerary & Budget Auto-Import
              </h2>
              <p className="text-xs text-slate-500">
                Pull destination, dates, travelers, stays, transport mode & activities straight from
                your Trip Planner.
              </p>
            </div>
          </div>

          {importableSources.length > 0 && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 min-w-0 md:max-w-md w-full">
              <select
                aria-label="Select itinerary to import into Booking Assistance"
                value={selectedImportKey || importableSources[0]?.key || ''}
                onChange={(e) => setSelectedImportKey(e.target.value)}
                className="flex-1 min-w-0 px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
              >
                {importableSources.map((src) => (
                  <option key={src.key} value={src.key}>
                    {src.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleImportTripContext}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                Load Trip Details
              </button>
            </div>
          )}
        </div>

        {activePrefill && (
          <div className="p-3.5 rounded-lg bg-teal-50/70 border border-teal-200 text-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-teal-950">
                Linked Itinerary: {activePrefill.title} ({activePrefill.origin || 'Origin'} →{' '}
                {activePrefill.destination} · {activePrefill.startDate} to {activePrefill.endDate})
              </div>
              <button
                type="button"
                onClick={() => setActivePrefill(null)}
                className="text-teal-800 hover:text-teal-950 font-medium underline"
              >
                Clear Link
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-teal-900">
              <div>
                <strong>Accommodation Needs:</strong> {activePrefill.accommodationRequirements}
              </div>
              <div>
                <strong>Transport Needs:</strong> {activePrefill.transportRequirements}
              </div>
            </div>
            {activePrefill.recommendedActivities.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="font-semibold text-teal-950">Planned Activities:</span>
                {activePrefill.recommendedActivities.map((act) => (
                  <button
                    key={act}
                    type="button"
                    onClick={() => {
                      handleSelectCategory('activities');
                    }}
                    className="px-2 py-0.5 rounded-md bg-white border border-teal-200 text-teal-900 hover:bg-teal-100 transition-colors"
                  >
                    {act}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 6-Category Booking Dashboard Selector */}
      <section aria-label="Booking Categories">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {BOOKING_CATEGORIES.map((cat) => {
            const Icon = CATEGORY_ICONS[cat.id];
            const isSelected = category === cat.id;
            return (
              <motion.button
                key={cat.id}
                type="button"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.99 }}
                onClick={() => handleSelectCategory(cat.id)}
                aria-pressed={isSelected}
                className={`text-left p-4 rounded-xl border transition-all flex flex-col justify-between gap-2 ${
                  isSelected
                    ? 'bg-navy-900 border-navy-900 text-white shadow-md'
                    : 'bg-white border-slate-200 text-slate-900 hover:border-teal-400'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center ${
                      isSelected ? 'bg-teal-500/20 text-teal-300' : 'bg-teal-50 text-teal-700'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  {isSelected && (
                    <span className="text-[10px] font-bold uppercase tracking-wider text-teal-300">
                      Active
                    </span>
                  )}
                </div>
                <div>
                  <div className="font-display text-sm font-bold leading-snug">{cat.label}</div>
                  <p
                    className={`text-[11px] mt-0.5 line-clamp-2 ${
                      isSelected ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    {cat.tagline}
                  </p>
                </div>
              </motion.button>
            );
          })}
        </div>
      </section>

      {/* Smart Booking Search Form + Budget Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={(e) => handleSearch(e)}
          className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                Smart {activeCategoryMeta.label} Search
              </h2>
              <p className="text-xs text-slate-500">
                Tailored fields for {activeCategoryMeta.label.toLowerCase()} with Gemini AI
                comparison & official booking links.
              </p>
            </div>
            <span className="text-xs font-medium text-slate-500">
              {isCloudSynced ? 'Synced to Cloud Firestore' : 'Demo Local Session'}
            </span>
          </div>

          {validationError && (
            <div
              role="alert"
              className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{validationError}</span>
            </div>
          )}

          {/* Category-Specific Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {isTransitMode && (
              <div>
                <label
                  htmlFor="booking-origin"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Source Location
                </label>
                <input
                  id="booking-origin"
                  type="text"
                  required
                  value={origin}
                  onChange={(e) => setOrigin(e.target.value)}
                  placeholder="e.g., Bengaluru, Mumbai, Delhi"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>
            )}

            <div className={!isTransitMode ? 'sm:col-span-2' : ''}>
              <label
                htmlFor="booking-destination"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Destination
              </label>
              <input
                id="booking-destination"
                type="text"
                required
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder="e.g., Goa, Mysuru, Manali, Kyoto"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>

            {isTransitMode && (
              <>
                <div>
                  <label
                    htmlFor="booking-departure-date"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Departure Date
                  </label>
                  <input
                    id="booking-departure-date"
                    type="date"
                    required
                    value={departureDate}
                    onChange={(e) => setDepartureDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="booking-return-date"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Return Date
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isRoundTrip}
                        onChange={(e) => setIsRoundTrip(e.target.checked)}
                        className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                      />
                      Round Trip
                    </label>
                  </div>
                  <input
                    id="booking-return-date"
                    type="date"
                    disabled={!isRoundTrip}
                    value={returnDate}
                    onChange={(e) => setReturnDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-100 disabled:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="booking-travelers"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Number of Travelers
                  </label>
                  <input
                    id="booking-travelers"
                    type="number"
                    min={1}
                    max={50}
                    required
                    value={travelers}
                    onChange={(e) => {
                      const val = Math.max(1, Math.min(50, Math.round(Number(e.target.value) || 1)));
                      setTravelers(val);
                      setGuests(val);
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="booking-class"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Travel Class / Mode
                  </label>
                  <select
                    id="booking-class"
                    value={travelClass}
                    onChange={(e) => setTravelClass(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                  >
                    {activeCategoryMeta.classes.map((cls) => (
                      <option key={cls} value={cls}>
                        {cls}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            {category === 'hotels' && (
              <>
                <div>
                  <label
                    htmlFor="hotel-checkin"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Check-In Date
                  </label>
                  <input
                    id="hotel-checkin"
                    type="date"
                    required
                    value={checkInDate}
                    onChange={(e) => setCheckInDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="hotel-checkout"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Check-Out Date
                  </label>
                  <input
                    id="hotel-checkout"
                    type="date"
                    required
                    value={checkOutDate}
                    onChange={(e) => setCheckOutDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="hotel-rooms"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Rooms
                    </label>
                    <input
                      id="hotel-rooms"
                      type="number"
                      min={1}
                      max={20}
                      required
                      value={rooms}
                      onChange={(e) =>
                        setRooms(Math.max(1, Math.min(20, Math.round(Number(e.target.value) || 1))))
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="hotel-guests"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Guests
                    </label>
                    <input
                      id="hotel-guests"
                      type="number"
                      min={1}
                      max={50}
                      required
                      value={guests}
                      onChange={(e) => {
                        const val = Math.max(1, Math.min(50, Math.round(Number(e.target.value) || 1)));
                        setGuests(val);
                        setTravelers(val);
                      }}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="hotel-tier"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Stay Category
                  </label>
                  <select
                    id="hotel-tier"
                    value={travelClass}
                    onChange={(e) => setTravelClass(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                  >
                    {activeCategoryMeta.classes.map((cls) => (
                      <option key={cls} value={cls}>
                        {cls}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            {category === 'activities' && (
              <>
                <div>
                  <label
                    htmlFor="activity-category"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Activity Category
                  </label>
                  <select
                    id="activity-category"
                    value={activityCategory}
                    onChange={(e) => setActivityCategory(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                  >
                    {ACTIVITY_CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="activity-date"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Preferred Date
                  </label>
                  <input
                    id="activity-date"
                    type="date"
                    required
                    value={preferredDate}
                    onChange={(e) => setPreferredDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="activity-travelers"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Participants
                  </label>
                  <input
                    id="activity-travelers"
                    type="number"
                    min={1}
                    max={50}
                    required
                    value={travelers}
                    onChange={(e) =>
                      setTravelers(Math.max(1, Math.min(50, Math.round(Number(e.target.value) || 1))))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>
              </>
            )}

            {/* Shared Budget & Currency Row */}
            <div>
              <label
                htmlFor="booking-currency"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Currency
              </label>
              <select
                id="booking-currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
              >
                {CURRENCY_OPTIONS.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="booking-budget"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                {category === 'hotels'
                  ? `Hotel Budget (${currency})`
                  : category === 'activities'
                    ? `Activities Budget (${currency})`
                    : `Target Budget Range (Up to ${currency})`}
              </label>
              <input
                id="booking-budget"
                type="number"
                min={0}
                max={10000000}
                required
                value={budgetMax}
                onChange={(e) => setBudgetMax(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <p className="text-[11px] text-slate-500">
              Combines Gemini AI comparison with official Google Flights, Google Hotels, IRCTC &
              transit portals.
            </p>
            <button
              type="submit"
              disabled={aiLoading}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold transition-colors disabled:opacity-60 shadow-sm"
            >
              {aiLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Analyzing Options...
                </>
              ) : (
                <>
                  <Search className="w-4 h-4" />
                  Get AI Booking Recommendations
                </>
              )}
            </button>
          </div>
        </form>

        {/* Smart Expense Predictor & Budget Comparison Sidebar */}
        <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <Calculator className="w-4 h-4 text-teal-600 shrink-0" />
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Booking Cost vs Travel Budget
                </h3>
                <p className="text-[11px] text-slate-500">
                  Connected with Smart Expense Predictor
                </p>
              </div>
            </div>
            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold">
              Estimates Only
            </span>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
              <span className="text-slate-600">Transport Estimate</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {formatWholeCurrency(budgetComparison.transport, currency)}
              </span>
            </div>
            <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
              <span className="text-slate-600">Accommodation Estimate</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {formatWholeCurrency(budgetComparison.accommodation, currency)}
              </span>
            </div>
            <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
              <span className="text-slate-600">Activities Estimate</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {formatWholeCurrency(budgetComparison.activities, currency)}
              </span>
            </div>
            <div className="flex items-center justify-between pt-1 font-semibold">
              <span className="text-navy-900">Total Estimated Bookings</span>
              <span className="font-mono text-base font-bold text-navy-900 tabular-nums">
                {formatWholeCurrency(budgetComparison.totalBookingEstimate, currency)}
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-500">Travel Budget Target</span>
              <span className="font-mono text-slate-700 tabular-nums">
                {formatWholeCurrency(budgetComparison.travelBudget, currency)}
              </span>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all ${
                  budgetComparison.status === 'exceeding'
                    ? 'bg-rose-600'
                    : budgetComparison.status === 'approaching'
                      ? 'bg-amber-500'
                      : 'bg-emerald-600'
                }`}
                style={{
                  width: `${Math.min(100, Math.max(0, budgetComparison.utilizationPercent))}%`,
                }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px]">
              <span
                className={`font-semibold ${
                  budgetComparison.status === 'exceeding'
                    ? 'text-rose-700'
                    : budgetComparison.status === 'approaching'
                      ? 'text-amber-700'
                      : 'text-emerald-700'
                }`}
              >
                {budgetComparison.utilizationPercent}% of budget
              </span>
              <span className="text-slate-600 tabular-nums">
                {budgetComparison.remainingForFoodAndMisc >= 0
                  ? `${formatWholeCurrency(budgetComparison.remainingForFoodAndMisc, currency)} left for food/misc`
                  : `${formatWholeCurrency(Math.abs(budgetComparison.remainingForFoodAndMisc), currency)} over target`}
              </span>
            </div>
          </div>

          <p className="text-[11px] text-slate-500 leading-relaxed">
            Clearly distinguishes planning estimates from verified live prices. Adjust category caps
            or compare full 7-category spending in Smart Budget.
          </p>

          <button
            type="button"
            onClick={() => navigate('budget')}
            className="w-full py-2 px-3 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-800 transition-colors"
          >
            Open Smart Expense Predictor
          </button>
        </aside>
      </div>

      {/* Official External Booking Portals (Always Accessible) */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-teal-600 shrink-0" />
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                Official & Trusted {activeCategoryMeta.label} Booking Portals
              </h3>
              <p className="text-xs text-slate-500">
                External search links open in a new tab so you can inspect live fares, availability,
                and book directly with verified providers.
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 text-[11px] font-medium shrink-0">
            External Search Options
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {externalPortals.map((portal) => {
            const safeUrl = sanitizeBookingUrl(portal.url, 'https://www.google.com/travel/');
            const saved = isOptionSaved(portal.providerName, portal.label, safeUrl);
            return (
              <div
                key={portal.id}
                className="p-4 rounded-xl border border-slate-200 hover:border-teal-300 transition-colors flex flex-col justify-between gap-3 bg-slate-50/50"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-teal-800 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded">
                      {portal.badge}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleSaveExternalPortal(portal)}
                      aria-label={saved ? `Remove ${portal.providerName}` : `Save ${portal.providerName}`}
                      className={`p-1.5 rounded-md transition-colors ${
                        saved
                          ? 'text-teal-700 bg-teal-100'
                          : 'text-slate-400 hover:text-slate-700 hover:bg-slate-200/70'
                      }`}
                    >
                      {saved ? (
                        <BookmarkCheck className="w-4 h-4" />
                      ) : (
                        <Bookmark className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                  <div className="font-display text-sm font-bold text-slate-900">
                    {portal.providerName}
                  </div>
                  <div className="text-xs font-medium text-slate-700">{portal.label}</div>
                  <p className="text-xs text-slate-500 leading-relaxed">{portal.description}</p>
                </div>

                <a
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 w-full py-2 px-3 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-xs font-semibold transition-colors"
                >
                  Open {portal.providerName.split(' ')[0]}
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            );
          })}
        </div>
      </section>

      {/* Gemini AI Loading Skeleton */}
      {aiLoading && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-3">
            <Loader2 className="w-5 h-5 animate-spin text-teal-600 shrink-0" />
            <div>
              <div className="font-display text-sm font-bold text-slate-900">
                Generating Gemini AI booking comparisons & itinerary matches for {destination}...
              </div>
              <div className="text-xs text-slate-500">
                Evaluating {activeCategoryMeta.label.toLowerCase()} options, timing, stays &
                preparation tips within {formatWholeCurrency(budgetMax, currency)}.
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="h-28 bg-slate-100 rounded-lg animate-pulse" />
            <div className="h-28 bg-slate-100 rounded-lg animate-pulse" />
          </div>
        </section>
      )}

      {/* Gemini AI Error Notice (Official links & budget comparison remain available) */}
      {!aiLoading && aiError && (
        <div
          role="alert"
          className="bg-rose-50 border border-rose-200 rounded-xl p-5 flex items-start gap-3 text-xs text-rose-900"
        >
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-semibold">Gemini AI Recommendations Unavailable</div>
            <p className="leading-relaxed">{aiError}</p>
            <p className="text-rose-800">
              You can still use the Official External Booking Portals above, compare estimates in
              the Budget sidebar, and bookmark portals into Saved Bookings.
            </p>
          </div>
        </div>
      )}

      {/* Gemini AI Structured Recommendations & Comparison */}
      {!aiLoading && aiResult && (
        <div className="space-y-6">
          {/* AI Comparison, Best Time & Tips */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-teal-600 shrink-0" />
                <h3 className="font-display text-base font-bold text-slate-900">
                  Gemini AI Booking Strategy & Comparison
                </h3>
              </div>
              <span className="px-2.5 py-1 rounded-md bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-semibold">
                AI Recommendations · Not Live Verified Availability
              </span>
            </div>

            <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">{aiResult.summary}</p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="text-xs font-bold text-navy-900">
                  Option Comparison (Budget, Comfort, Duration & Convenience)
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {aiResult.comparisonSummary}
                </p>
              </div>

              <div className="p-4 rounded-lg bg-teal-50/60 border border-teal-200 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-teal-950">
                  <Clock className="w-3.5 h-3.5 text-teal-700" />
                  Best Booking Timing
                </div>
                <p className="text-xs text-teal-900 leading-relaxed">{aiResult.bestTimeToBook}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {aiResult.hotelRecommendationsForItinerary.length > 0 && (
                <div className="p-4 rounded-lg border border-slate-200 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                    <Building2 className="w-3.5 h-3.5 text-teal-600" />
                    Itinerary-Matched Stay Areas
                  </div>
                  <ul className="space-y-1.5 text-xs text-slate-600">
                    {aiResult.hotelRecommendationsForItinerary.map((item, i) => (
                      <li key={i} className="flex items-start gap-1.5">
                        <span className="text-teal-600 font-bold">•</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {aiResult.nearbyActivities.length > 0 && (
                <div className="p-4 rounded-lg border border-slate-200 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                    <MapPin className="w-3.5 h-3.5 text-teal-600" />
                    Activities Near {destination}
                  </div>
                  <ul className="space-y-1.5 text-xs text-slate-600">
                    {aiResult.nearbyActivities.map((item, i) => (
                      <li key={i} className="flex items-start gap-1.5">
                        <span className="text-teal-600 font-bold">•</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {aiResult.preparationTips.length > 0 && (
                <div className="p-4 rounded-lg border border-slate-200 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                    <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" />
                    Booking Preparation Tips
                  </div>
                  <ul className="space-y-1.5 text-xs text-slate-600">
                    {aiResult.preparationTips.map((tip, i) => (
                      <li key={i} className="flex items-start gap-1.5">
                        <span className="text-teal-600 font-bold">•</span>
                        <span>{tip}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </section>

          {/* AI Recommendation Cards */}
          {aiResult.recommendations.length > 0 && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-slate-900">
                  Recommended Booking Options ({aiResult.recommendations.length})
                </h3>
                <span className="text-xs text-slate-500">{aiResult.disclaimer}</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {aiResult.recommendations.map((card) => {
                  const Icon = CATEGORY_ICONS[card.category];
                  const saved = isOptionSaved(card.providerName, card.optionName, card.bookingUrl);
                  const safeUrl = sanitizeBookingUrl(
                    card.bookingUrl,
                    externalPortals[0]?.url || 'https://www.google.com/travel/',
                  );

                  return (
                    <article
                      key={card.id}
                      className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="w-8 h-8 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                              <Icon className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-teal-800 truncate">
                                {card.providerName}
                              </div>
                              <h4 className="font-display text-sm sm:text-base font-bold text-slate-900 leading-snug">
                                {card.optionName}
                              </h4>
                            </div>
                          </div>

                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold whitespace-nowrap shrink-0">
                            {card.sourceType === 'recommendation'
                              ? 'AI Recommendation'
                              : 'External Search'}
                          </span>
                        </div>

                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                          <div className="font-semibold text-slate-800">
                            {card.verifiedPrice !== null
                              ? formatWholeCurrency(card.verifiedPrice, currency)
                              : 'Unverified Live Fare — Check Official Site'}
                          </div>
                          <div className="text-[11px] text-slate-600 mt-0.5">
                            {card.estimatedCostNote}
                          </div>
                        </div>

                        <p className="text-xs text-slate-700 leading-relaxed">{card.details}</p>

                        <div className="text-xs text-slate-600">
                          <strong className="text-slate-800">Travel Info:</strong> {card.travelInfo}
                        </div>

                        {(card.pros.length > 0 || card.cons.length > 0) && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
                            {card.pros.length > 0 && (
                              <div className="p-2.5 rounded-lg bg-emerald-50/70 border border-emerald-200 space-y-1">
                                <div className="font-semibold text-emerald-900 flex items-center gap-1">
                                  <ThumbsUp className="w-3 h-3" /> Advantages
                                </div>
                                <ul className="space-y-0.5 text-emerald-950">
                                  {card.pros.map((p, idx) => (
                                    <li key={idx}>• {p}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                            {card.cons.length > 0 && (
                              <div className="p-2.5 rounded-lg bg-amber-50/70 border border-amber-200 space-y-1">
                                <div className="font-semibold text-amber-900 flex items-center gap-1">
                                  <ThumbsDown className="w-3 h-3" /> Trade-offs
                                </div>
                                <ul className="space-y-0.5 text-amber-950">
                                  {card.cons.map((c, idx) => (
                                    <li key={idx}>• {c}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </div>
                        )}

                        {card.bestBookingTime && (
                          <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                            <span>Best time: {card.bestBookingTime}</span>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => handleToggleSaveRecommendation(card)}
                          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                            saved
                              ? 'bg-teal-50 border-teal-200 text-teal-800'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {saved ? (
                            <>
                              <BookmarkCheck className="w-3.5 h-3.5" />
                              Saved
                            </>
                          ) : (
                            <>
                              <Bookmark className="w-3.5 h-3.5" />
                              Save Option
                            </>
                          )}
                        </button>

                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                        >
                          Open Booking Link
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}

      {!hasSearched && !aiResult && !aiLoading && (
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 text-xs text-slate-600 flex items-center gap-3">
          <Sparkles className="w-4 h-4 text-teal-600 shrink-0" />
          <span>
            Configure your {activeCategoryMeta.label.toLowerCase()} details above and click{' '}
            <strong>Get AI Booking Recommendations</strong> for side-by-side Gemini comparisons,
            itinerary stay recommendations, nearby activities, and preparation tips.
          </span>
        </div>
      )}

      {/* Saved Booking Options & Booking Search History (Firestore / Demo Persistence) */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
            <button
              type="button"
              onClick={() => setHistoryTab('saved')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                historyTab === 'saved'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BookmarkCheck className="w-3.5 h-3.5" />
              Saved Bookings ({savedBookings.length})
            </button>
            <button
              type="button"
              onClick={() => setHistoryTab('searches')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                historyTab === 'searches'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              Search History ({bookingSearches.length})
            </button>
          </div>

          <span className="text-[11px] text-slate-500">
            {isCloudSynced
              ? 'Persisted securely in Cloud Firestore for your account'
              : 'Persisted in local Demo Mode (sign in for Cloud Firestore sync)'}
          </span>
        </div>

        {historyTab === 'saved' && (
          <div>
            {savedBookings.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                No saved booking options yet. Click <strong>Save Option</strong> on any AI
                recommendation or official portal card to bookmark it here.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {savedBookings.map((item) => {
                  const Icon = CATEGORY_ICONS[item.category] || Plane;
                  const safeUrl = sanitizeBookingUrl(
                    item.bookingUrl,
                    'https://www.google.com/travel/',
                  );
                  return (
                    <div
                      key={item.id}
                      className="p-4 rounded-xl border border-slate-200 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                          <span className="inline-flex items-center gap-1 font-semibold text-teal-800">
                            <Icon className="w-3.5 h-3.5" />
                            {item.providerName}
                          </span>
                          <span>
                            {item.origin ? `${item.origin} → ` : ''}
                            {item.destination}
                          </span>
                        </div>
                        <div className="font-display text-sm font-bold text-slate-900">
                          {item.optionName}
                        </div>
                        <p className="text-xs text-slate-600 line-clamp-2">{item.details}</p>
                        {item.estimatedCostNote && (
                          <div className="text-[11px] text-slate-500">{item.estimatedCostNote}</div>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-navy-900 hover:text-teal-700"
                        >
                          Open Link
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => removeBookingOption(item.id)}
                          aria-label={`Remove saved booking ${item.optionName}`}
                          className="inline-flex items-center gap-1 text-xs text-rose-600 hover:text-rose-700 font-medium"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Remove
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {historyTab === 'searches' && (
          <div>
            {bookingSearches.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                No booking searches recorded yet. Run a search above to save your criteria here.
              </p>
            ) : (
              <div className="space-y-2.5">
                {bookingSearches.map((entry) => {
                  const Icon = CATEGORY_ICONS[entry.category] || Search;
                  return (
                    <div
                      key={entry.id}
                      className="p-3.5 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="inline-flex items-center gap-1 font-semibold text-navy-900 capitalize">
                            <Icon className="w-3.5 h-3.5 text-teal-600" />
                            {entry.category.replace('_', ' ')}
                          </span>
                          <span className="font-bold text-slate-900">
                            {entry.origin ? `${entry.origin} → ` : ''}
                            {entry.destination}
                          </span>
                          <span className="text-slate-500">
                            · {entry.travelers} {entry.travelers === 1 ? 'traveler' : 'travelers'}
                            {entry.rooms ? ` · ${entry.rooms} room(s)` : ''}
                          </span>
                          <span className="font-mono text-teal-700 font-semibold tabular-nums">
                            · Up to {formatWholeCurrency(entry.budgetMax, entry.currency)}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {entry.departureDate && `Depart: ${entry.departureDate} `}
                          {entry.returnDate && `· Return: ${entry.returnDate} `}
                          {entry.checkInDate &&
                            entry.checkOutDate &&
                            `Stay: ${entry.checkInDate} → ${entry.checkOutDate} `}
                          {entry.preferredDate && `Date: ${entry.preferredDate} `}
                          {entry.travelClass && `· ${entry.travelClass}`}
                          {entry.activityCategory && `· ${entry.activityCategory}`}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleRerunSearchHistory(entry)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Re-run
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteBookingSearch(entry.id)}
                          aria-label={`Delete search ${entry.destination}`}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
