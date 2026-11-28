import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import {
  AlertCircle,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  Compass,
  Loader2,
  MapPin,
  Navigation,
  Search,
  Sparkles,
  Star,
} from 'lucide-react';
import { AddToItineraryModal } from '../components/assistant/AddToItineraryModal';
import { DirectionsPanel } from '../components/guide/DirectionsPanel';
import {
  GuideMapCanvas,
  type AutocompletePredictionItem,
  type GuideMapServicesHandle,
  type MapDestinationTarget,
} from '../components/guide/GuideMapCanvas';
import { PlaceDetailsDrawer } from '../components/guide/PlaceDetailsDrawer';
import { useTravel } from '../context/TravelContext';
import { DESTINATION_GUIDES } from '../data/travelData';
import { auth } from '../services/firebase';
import type {
  ComputedRouteInfo,
  DiscoveredPlace,
  ItineraryRecommendationDraft,
  PlaceCategoryFilter,
  RouteTravelMode,
} from '../types/travel';
import { applyRecommendationToTrip } from '../utils/assistant';
import {
  PLACE_CATEGORIES,
  QUICK_EXPLORE_DESTINATIONS,
  buildItineraryDraftFromDiscoveredPlace,
  buildPlaceAiQuestionPrompt,
  formatDistanceLabel,
  getCategoryConfig,
  mapGoogleMapsErrorToUserMessage,
} from '../utils/maps';

function toSlug(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 72) || 'saved-place'
  );
}

export function TouristGuidePage() {
  const {
    selectedDestinationSlug,
    savedDestinations,
    toggleSavedDestination,
    trips,
    saveTrip,
    navigate,
    setPlannerPrefillDestination,
    setGuideAiPrefill,
    mapsQuotaExceeded,
  } = useTravel();

  const initialCuratedGuide = useMemo(
    () =>
      DESTINATION_GUIDES.find((d) => d.slug === selectedDestinationSlug) ||
      DESTINATION_GUIDES[0],
    [selectedDestinationSlug],
  );

  const mapsApiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim();

  // Destination & Search State
  const [searchInput, setSearchInput] = useState<string>(
    `${initialCuratedGuide.name}, ${initialCuratedGuide.country}`,
  );
  const [activeDestination, setActiveDestination] = useState<MapDestinationTarget>({
    query: `${initialCuratedGuide.name}, ${initialCuratedGuide.country}`,
    label: `${initialCuratedGuide.name}, ${initialCuratedGuide.country}`,
    country: initialCuratedGuide.country,
    center: initialCuratedGuide.center,
  });
  const [categoryFilter, setCategoryFilter] = useState<PlaceCategoryFilter>('all');
  const [places, setPlaces] = useState<DiscoveredPlace[]>([]);
  const [selectedPlace, setSelectedPlace] = useState<DiscoveredPlace | null>(null);

  // Autocomplete Suggestions
  const [suggestions, setSuggestions] = useState<AutocompletePredictionItem[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  // Loading & Error States
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [sdkFailureMessage, setSdkFailureMessage] = useState('');
  const [mapServices, setMapServices] = useState<GuideMapServicesHandle | null>(null);
  const initialSearchDoneRef = useRef<string>('');
  const pendingSearchRef = useRef<{ query: string; category: PlaceCategoryFilter } | null>(null);
  const searchSeqRef = useRef<number>(0);
  const [failedPhotos, setFailedPhotos] = useState<Record<string, boolean>>({});

  // Directions State
  const [originText, setOriginText] = useState<string>(
    `${initialCuratedGuide.name}, ${initialCuratedGuide.country}`,
  );
  const [destinationText, setDestinationText] = useState<string>('');
  const [travelMode, setTravelMode] = useState<RouteTravelMode>('DRIVING');
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState('');
  const [routeInfo, setRouteInfo] = useState<ComputedRouteInfo | null>(null);

  // AI Place Insights State
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiResponse, setAiResponse] = useState<{
    placeId: string;
    question: string;
    reply: string;
    liveInfoNotice?: string;
  } | null>(null);

  // Itinerary Modal & Status
  const [itineraryDraft, setItineraryDraft] = useState<ItineraryRecommendationDraft | null>(null);
  const [statusBanner, setStatusBanner] = useState('');

  const demoFallbackMode = !mapsApiKey || mapsQuotaExceeded || Boolean(sdkFailureMessage);

  // Demonstration fallback entries ONLY when Maps key/SDK is unavailable
  const demoFallbackPlaces: DiscoveredPlace[] = useMemo(() => {
    if (!demoFallbackMode) return [];
    const matchedGuide =
      DESTINATION_GUIDES.find(
        (g) =>
          activeDestination.label.toLowerCase().includes(g.name.toLowerCase()) ||
          g.slug === selectedDestinationSlug,
      ) || initialCuratedGuide;
    return matchedGuide.attractions.map((a) => ({
      id: `demo_${a.id}`,
      name: a.name,
      formattedAddress: `${matchedGuide.name}, ${matchedGuide.country}`,
      lat: a.lat,
      lng: a.lng,
      categoryKey: a.category === 'Dining' ? 'restaurant' : 'attraction',
      categoryLabel: `${a.category} (Demo Sample)`,
      source: 'curated_demo',
    }));
  }, [demoFallbackMode, activeDestination.label, selectedDestinationSlug, initialCuratedGuide]);

  const displayedPlaces = demoFallbackMode ? demoFallbackPlaces : places;

  // Execute live Google Maps destination + nearby discovery
  const runDestinationSearch = useCallback(
    async (queryToRun: string, categoryToUse: PlaceCategoryFilter = categoryFilter) => {
      const clean = queryToRun.trim();
      if (!clean) {
        setSearchError('Please enter a destination, city, or attraction to explore.');
        return;
      }

      setSearchInput(clean);
      setShowSuggestions(false);
      setSuggestions([]);
      setSearchError('');
      setRouteInfo(null);
      setRouteError('');
      setAiResponse(null);
      setAiError('');

      if (!mapServices) {
        if (demoFallbackMode) {
          setActiveDestination({
            query: clean,
            label: clean,
            country: '',
            center: initialCuratedGuide.center,
          });
          setSearchError(
            'Interactive Google Maps is currently in Demonstration Mode because API access is unavailable.',
          );
        } else {
          pendingSearchRef.current = { query: clean, category: categoryToUse };
          setSearching(true);
        }
        return;
      }

      pendingSearchRef.current = null;
      const seq = ++searchSeqRef.current;
      setSearching(true);
      try {
        const res = await mapServices.searchDestinationAndPlaces(clean, categoryToUse);
        if (seq !== searchSeqRef.current) return;
        setActiveDestination(res.destination);
        setOriginText(res.destination.label);
        setPlaces(res.places);
        const first = res.places[0] || null;
        setSelectedPlace(first);
        setDestinationText(
          first
            ? first.formattedAddress !== 'Address not listed'
              ? `${first.name}, ${first.formattedAddress}`
              : first.name
            : '',
        );
        if (res.places.length === 0) {
          setSearchError(
            `Found ${res.destination.label}, but no nearby places matched "${getCategoryConfig(categoryToUse).label}". Try selecting "All Highlights" or a different category.`,
          );
        }
      } catch (err) {
        if (seq !== searchSeqRef.current) return;
        setPlaces([]);
        setSelectedPlace(null);
        setSearchError(mapGoogleMapsErrorToUserMessage(err, 'Google Places / Geocoding'));
      } finally {
        if (seq === searchSeqRef.current) {
          setSearching(false);
        }
      }
    },
    [categoryFilter, mapServices, demoFallbackMode, initialCuratedGuide.center],
  );

  // Trigger pending or initial live Places load once Maps SDK libraries are ready
  useEffect(() => {
    if (!mapServices || demoFallbackMode) return;
    if (pendingSearchRef.current) {
      const queued = pendingSearchRef.current;
      pendingSearchRef.current = null;
      initialSearchDoneRef.current = queued.query;
      void runDestinationSearch(queued.query, queued.category);
      return;
    }
    const targetQuery = `${initialCuratedGuide.name}, ${initialCuratedGuide.country}`;
    if (initialSearchDoneRef.current === targetQuery) return;
    initialSearchDoneRef.current = targetQuery;
    void runDestinationSearch(targetQuery, 'all');
  }, [mapServices, demoFallbackMode, initialCuratedGuide, runDestinationSearch]);

  // Debounced Autocomplete Suggestions
  useEffect(() => {
    if (!mapServices || !showSuggestions || searchInput.trim().length < 2) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      const items = await mapServices.fetchAutocomplete(searchInput, activeDestination.center);
      if (!cancelled) {
        setSuggestions(items);
      }
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchInput, showSuggestions, mapServices, activeDestination.center]);

  // Category filter change re-queries nearby places around active destination
  const handleCategoryChange = async (nextCategory: PlaceCategoryFilter) => {
    setCategoryFilter(nextCategory);
    setSearchError('');
    setRouteInfo(null);
    setRouteError('');
    if (!mapServices || demoFallbackMode) return;

    const seq = ++searchSeqRef.current;
    setSearching(true);
    try {
      const list = await mapServices.fetchCategoryPlaces(
        activeDestination.center,
        activeDestination.label,
        nextCategory,
      );
      if (seq !== searchSeqRef.current) return;
      setPlaces(list);
      setSelectedPlace(list[0] || null);
      if (list[0]) {
        setDestinationText(
          list[0].formattedAddress !== 'Address not listed'
            ? `${list[0].name}, ${list[0].formattedAddress}`
            : list[0].name,
        );
      }
      if (list.length === 0) {
        setSearchError(
          `No ${getCategoryConfig(nextCategory).label.toLowerCase()} found near ${activeDestination.label}. Try "All Highlights" or search another area.`,
        );
      }
    } catch (err) {
      if (seq !== searchSeqRef.current) return;
      setSearchError(mapGoogleMapsErrorToUserMessage(err, 'Places Search'));
    } finally {
      if (seq === searchSeqRef.current) {
        setSearching(false);
      }
    }
  };

  const handleSelectPlace = (place: DiscoveredPlace | null) => {
    setSelectedPlace(place);
    if (place) {
      setDestinationText(
        place.formattedAddress !== 'Address not listed'
          ? `${place.name}, ${place.formattedAddress}`
          : place.name,
      );
      if (aiResponse && aiResponse.placeId !== place.id) {
        setAiResponse(null);
        setAiError('');
      }
    }
  };

  const handleComputeDirections = async (
    overridePlace?: DiscoveredPlace,
    overrideMode?: RouteTravelMode,
  ) => {
    if (!mapServices || demoFallbackMode) {
      setRouteError('Live routing requires active Google Maps Platform credentials.');
      return;
    }

    const modeToUse = overrideMode || travelMode;
    const originVal =
      originText.trim() === activeDestination.label
        ? activeDestination.center
        : originText.trim() || activeDestination.center;
    const originLabel = originText.trim() || activeDestination.label;

    const targetPlace = overridePlace || selectedPlace;
    const destLabel = overridePlace
      ? overridePlace.name
      : destinationText.trim() || targetPlace?.name || '';
    const destVal =
      overridePlace ||
      (targetPlace &&
        destinationText.trim().toLowerCase().includes(targetPlace.name.toLowerCase()))
        ? { lat: targetPlace!.lat, lng: targetPlace!.lng }
        : destLabel;

    if (!destLabel) {
      setRouteError('Select a place or enter a destination to calculate directions.');
      return;
    }

    setRouteLoading(true);
    setRouteError('');
    try {
      const result = await mapServices.computeRoute({
        origin: originVal,
        originLabel,
        destination: destVal,
        destinationLabel: destLabel,
        travelMode: modeToUse,
      });
      setRouteInfo(result);
    } catch (err) {
      setRouteInfo(null);
      setRouteError(mapGoogleMapsErrorToUserMessage(err, 'Google Routes API'));
    } finally {
      setRouteLoading(false);
    }
  };

  const handleGetDirectionsToPlace = (place: DiscoveredPlace) => {
    handleSelectPlace(place);
    setDestinationText(
      place.formattedAddress !== 'Address not listed'
        ? `${place.name}, ${place.formattedAddress}`
        : place.name,
    );
    void handleComputeDirections(place, travelMode);
  };

  const handleClearRoute = () => {
    mapServices?.clearRoute();
    setRouteInfo(null);
    setRouteError('');
  };

  const handleSaveDestinationOrPlace = async (
    slug: string,
    name: string,
    country: string,
    notes?: string,
  ) => {
    await toggleSavedDestination(slug, name, country, notes);
  };

  const handleSaveSelectedPlace = async (place: DiscoveredPlace) => {
    const slug = toSlug(`${place.name}-${place.id.slice(-6)}`);
    await handleSaveDestinationOrPlace(
      slug,
      place.name,
      activeDestination.country || activeDestination.label.split(',').slice(-1)[0]?.trim() || 'Saved Place',
      `${place.categoryLabel} · ${place.formattedAddress}`,
    );
  };

  const handleAskPlaceAi = async (place: DiscoveredPlace, question: string) => {
    setAiLoading(true);
    setAiError('');
    try {
      const token = auth.currentUser ? await auth.currentUser.getIdToken().catch(() => null) : null;
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          destination: activeDestination.label,
          message: buildPlaceAiQuestionPrompt(place, activeDestination.label, question),
          language: 'English',
          toolMode: 'general',
          history: [],
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        reply?: string;
        liveInfoNotice?: string;
        error?: string;
      };
      if (!res.ok || !data.reply) {
        throw new Error(data.error || 'Unable to generate AI guide insights right now.');
      }
      setAiResponse({
        placeId: place.id,
        question,
        reply: data.reply,
        liveInfoNotice: data.liveInfoNotice,
      });
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to reach Gemini AI right now.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleConfirmAddToItinerary = async (
    tripId: string,
    dayNumber: number,
    slot: 'morning' | 'afternoon' | 'evening',
  ) => {
    if (!itineraryDraft) return;
    const targetTrip = trips.find((t) => t.id === tripId);
    if (!targetTrip) return;

    const updatedTrip = applyRecommendationToTrip(targetTrip, itineraryDraft, dayNumber, slot);
    await saveTrip(updatedTrip);
    setStatusBanner(`Added "${itineraryDraft.title}" to ${targetTrip.title} (Day ${dayNumber}).`);
    setTimeout(() => setStatusBanner(''), 4500);
  };

  const destinationSlug = toSlug(activeDestination.label);
  const isDestinationSaved = savedDestinations.some((s) => s.destinationSlug === destinationSlug);
  const isSelectedPlaceSaved = selectedPlace
    ? savedDestinations.some(
        (s) => s.destinationSlug === toSlug(`${selectedPlace.name}-${selectedPlace.id.slice(-6)}`),
      )
    : false;

  const matchedCuratedSnapshot = useMemo(
    () =>
      DESTINATION_GUIDES.find((g) =>
        activeDestination.label.toLowerCase().includes(g.name.toLowerCase()),
      ) || null,
    [activeDestination.label],
  );

  return (
    <div className="space-y-6">
      {/* Top Search & Quick Destinations Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runDestinationSearch(searchInput, categoryFilter);
            }}
            className="flex-1 flex items-center gap-2 relative"
          >
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  setShowSuggestions(true);
                }}
                placeholder="Search any city, beach, monument, restaurant, or destination..."
                aria-label="Search destination on Google Maps"
                data-testid="guide-destination-search-input"
                className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500"
              />

              {/* Live Places Autocomplete Suggestions */}
              {showSuggestions && suggestions.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1.5 z-40 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
                  {suggestions.map((item) => (
                    <button
                      key={item.placeId}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        void runDestinationSearch(item.fullText, categoryFilter);
                      }}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 border-b last:border-b-0 border-slate-100 flex items-start gap-2.5"
                    >
                      <MapPin className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {item.mainText}
                        </div>
                        {item.secondaryText && (
                          <div className="text-[11px] text-slate-500 truncate">
                            {item.secondaryText}
                          </div>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={searching}
              data-testid="guide-destination-search-button"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-xs sm:text-sm font-semibold transition-colors shrink-0 disabled:opacity-60"
            >
              {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              Explore
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                handleSaveDestinationOrPlace(
                  destinationSlug,
                  activeDestination.label.split(',')[0].trim() || activeDestination.label,
                  activeDestination.country || 'Explore',
                  `Explored on Interactive Google Maps Tourist Guide (${activeDestination.label})`,
                )
              }
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border text-xs font-medium transition-colors ${
                isDestinationSaved
                  ? 'bg-teal-50 border-teal-300 text-teal-800'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {isDestinationSaved ? (
                <BookmarkCheck className="w-3.5 h-3.5 text-teal-700" />
              ) : (
                <Bookmark className="w-3.5 h-3.5" />
              )}
              {isDestinationSaved ? 'Destination Saved' : 'Save Destination'}
            </button>
            <button
              type="button"
              onClick={() => {
                setPlannerPrefillDestination(activeDestination.label);
                navigate('planner');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium transition-colors"
            >
              <Compass className="w-3.5 h-3.5" />
              Plan Trip Here
            </button>
          </div>
        </div>

        {/* Quick Destination Chips + Category Filter Pills */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-3 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-slate-500 mr-1">Popular Hubs:</span>
            {QUICK_EXPLORE_DESTINATIONS.map((hub) => {
              const isActive = activeDestination.label
                .toLowerCase()
                .includes(hub.label.toLowerCase());
              return (
                <button
                  key={hub.label}
                  type="button"
                  onClick={() => void runDestinationSearch(hub.query, categoryFilter)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    isActive
                      ? 'bg-navy-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {hub.label}
                </button>
              );
            })}
          </div>

          <div className="text-xs text-slate-500 flex items-center gap-1.5 shrink-0">
            <MapPin className="w-3.5 h-3.5 text-teal-600" />
            <span className="font-medium text-slate-800 truncate max-w-[260px]">
              {activeDestination.label}
            </span>
            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
              ({activeDestination.center.lat.toFixed(3)}, {activeDestination.center.lng.toFixed(3)})
            </span>
          </div>
        </div>

        {/* Category Filter Strip */}
        <div
          className="flex flex-wrap items-center gap-2 pt-2"
          role="tablist"
          aria-label="Filter nearby places by category"
        >
          {PLACE_CATEGORIES.map((cat) => {
            const active = categoryFilter === cat.key;
            return (
              <button
                key={cat.key}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`guide-category-${cat.key}`}
                onClick={() => void handleCategoryChange(cat.key)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                  active
                    ? 'bg-teal-600 border-teal-600 text-white shadow-xs'
                    : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: active ? '#ffffff' : cat.pinBg }}
                />
                {cat.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Status / Error Banners */}
      {statusBanner && (
        <div
          role="status"
          className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{statusBanner}</span>
        </div>
      )}

      {searchError && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>{searchError}</span>
        </div>
      )}

      {/* Main Split Explorer: Large Map + Nearby Search Results Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Large Map Area */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-3">
          {!demoFallbackMode && mapsApiKey ? (
            <APIProvider
              apiKey={mapsApiKey}
              libraries={['places', 'routes', 'marker']}
              language="en"
              region="US"
            >
              <GuideMapCanvas
                center={activeDestination.center}
                destinationLabel={activeDestination.label}
                places={places}
                selectedPlace={selectedPlace}
                onSelectPlace={handleSelectPlace}
                onAskDirectionsToPlace={handleGetDirectionsToPlace}
                onServicesReady={setMapServices}
                onSdkFailure={(msg) => setSdkFailureMessage(msg)}
              />
            </APIProvider>
          ) : (
            <div
              className="h-[460px] lg:h-[560px] bg-navy-900 text-white rounded-xl p-6 flex flex-col justify-between border border-navy-800"
              data-testid="guide-demonstration-fallback"
            >
              <div className="space-y-2">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[11px] font-semibold">
                  <AlertCircle className="w-3.5 h-3.5" />
                  Demonstration Interface (Not a Live Google Map)
                </div>
                <h3 className="font-display text-xl font-bold">
                  Google Maps Platform Configuration Required
                </h3>
                <p className="text-xs text-slate-300 max-w-xl leading-relaxed">
                  {sdkFailureMessage ||
                    (mapsQuotaExceeded
                      ? 'Google Maps Platform quota has been reached for the current key.'
                      : 'Set VITE_GOOGLE_MAPS_API_KEY in your environment and enable Maps JavaScript API, Places API (New), Routes API, and Geocoding API in Google Cloud Console.')}
                </p>
              </div>

              <div className="space-y-2 my-3 overflow-y-auto max-h-60 pr-1">
                <div className="text-[11px] font-semibold text-teal-300">
                  Sample Demonstration Coordinates ({activeDestination.label})
                </div>
                {demoFallbackPlaces.map((sample) => (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => handleSelectPlace(sample)}
                    className={`w-full flex items-center justify-between p-3 rounded-lg border text-left text-xs transition-colors ${
                      selectedPlace?.id === sample.id
                        ? 'bg-teal-600/30 border-teal-400 text-white'
                        : 'bg-white/5 border-white/10 text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    <span className="font-semibold">{sample.name}</span>
                    <span className="font-mono tabular-nums text-teal-300">
                      {sample.lat.toFixed(4)}, {sample.lng.toFixed(4)}
                    </span>
                  </button>
                ))}
              </div>

              <div className="text-[11px] text-slate-400 border-t border-white/10 pt-3">
                Configuration: Add <code className="text-teal-300">VITE_GOOGLE_MAPS_API_KEY</code>{' '}
                to <code className="text-teal-300">.env</code> and restart the server to enable live map tiles, Places discovery, and Routes API directions.
              </div>
            </div>
          )}

          {/* Marker Color Legend */}
          <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
            <div className="flex flex-wrap items-center gap-3">
              {PLACE_CATEGORIES.filter((c) => c.key !== 'all').map((cat) => (
                <span key={cat.key} className="inline-flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: cat.pinBg }}
                  />
                  {cat.shortLabel}
                </span>
              ))}
            </div>
            {routeInfo && (
              <span className="font-mono font-semibold text-teal-700 tabular-nums">
                Active Route: {routeInfo.distanceText} · {routeInfo.durationText}
              </span>
            )}
          </div>
        </div>

        {/* Right Nearby Places / Search Results Panel */}
        <div className="lg:col-span-5 xl:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col h-[460px] lg:h-[610px]">
          <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0 bg-slate-50/60">
            <div className="min-w-0">
              <h3 className="font-display text-sm font-bold text-slate-900 truncate">
                {getCategoryConfig(categoryFilter).label} ({displayedPlaces.length})
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                Sorted by distance from {activeDestination.label.split(',')[0]}
              </p>
            </div>
            {searching && <Loader2 className="w-4 h-4 text-teal-600 animate-spin shrink-0" />}
          </div>

          <div
            className="flex-1 overflow-y-auto divide-y divide-slate-100"
            data-testid="guide-places-results"
          >
            {displayedPlaces.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 space-y-2">
                {searching ? (
                  <p>Discovering places around {activeDestination.label}...</p>
                ) : (
                  <p>
                    No places loaded yet for this filter. Search any city or switch categories above.
                  </p>
                )}
              </div>
            ) : (
              displayedPlaces.map((place) => {
                const active = selectedPlace?.id === place.id;
                const catCfg = getCategoryConfig(place.categoryKey);
                const distLabel = formatDistanceLabel(place.distanceMeters);
                return (
                  <div
                    key={place.id}
                    className={`p-3.5 transition-colors cursor-pointer ${
                      active ? 'bg-teal-50/70' : 'hover:bg-slate-50'
                    }`}
                    onClick={() => handleSelectPlace(place)}
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-16 h-16 rounded-lg bg-slate-100 overflow-hidden shrink-0 flex items-center justify-center border border-slate-200">
                        {place.photoUrl && !failedPhotos[place.id] ? (
                          <img
                            src={place.photoUrl}
                            alt={place.name}
                            onError={() =>
                              setFailedPhotos((prev) => ({ ...prev, [place.id]: true }))
                            }
                            className="w-full h-full object-cover"
                            loading="lazy"
                          />
                        ) : (
                          <MapPin className="w-5 h-5 text-slate-400" />
                        )}
                      </div>

                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded border text-[10px] font-semibold truncate ${catCfg.badgeClass}`}
                          >
                            {place.categoryLabel}
                          </span>
                          {distLabel && (
                            <span className="font-mono text-[11px] font-medium text-slate-500 tabular-nums shrink-0">
                              {distLabel}
                            </span>
                          )}
                        </div>

                        <div className="font-display text-sm font-bold text-slate-900 truncate">
                          {place.name}
                        </div>

                        <p className="text-[11px] text-slate-600 line-clamp-2 leading-snug">
                          {place.formattedAddress}
                        </p>

                        <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px]">
                          {typeof place.rating === 'number' ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                              <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                              {place.rating.toFixed(1)}
                              {typeof place.userRatingCount === 'number' && (
                                <span className="font-normal text-slate-500">
                                  ({place.userRatingCount.toLocaleString()})
                                </span>
                              )}
                            </span>
                          ) : (
                            <span className="text-slate-400">No rating</span>
                          )}

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleGetDirectionsToPlace(place);
                            }}
                            className="inline-flex items-center gap-1 text-teal-700 hover:text-teal-800 font-semibold"
                          >
                            <Navigation className="w-3 h-3" />
                            Route
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Bottom Workbench: Selected Place Details + AI Guide (left) & Directions + Quick Snapshot (right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 xl:col-span-8">
          <PlaceDetailsDrawer
            place={selectedPlace}
            destinationLabel={activeDestination.label}
            isSaved={isSelectedPlaceSaved}
            aiLoading={aiLoading}
            aiError={aiError}
            aiResponse={
              aiResponse && selectedPlace && aiResponse.placeId === selectedPlace.id
                ? {
                    question: aiResponse.question,
                    reply: aiResponse.reply,
                    liveInfoNotice: aiResponse.liveInfoNotice,
                  }
                : null
            }
            onSavePlace={handleSaveSelectedPlace}
            onAddToItinerary={(place) =>
              setItineraryDraft(
                buildItineraryDraftFromDiscoveredPlace(place, activeDestination.label),
              )
            }
            onPlanTripHere={(destLabel) => {
              setPlannerPrefillDestination(destLabel);
              navigate('planner');
            }}
            onGetDirections={handleGetDirectionsToPlace}
            onAskAiQuestion={handleAskPlaceAi}
            onOpenFullAssistant={(place, question) => {
              setGuideAiPrefill({
                destination: activeDestination.label,
                question: `About ${place.name} (${place.formattedAddress}): ${question}`,
              });
              navigate('chat');
            }}
          />
        </div>

        <div className="lg:col-span-5 xl:col-span-4 space-y-6">
          <DirectionsPanel
            originText={originText}
            destinationText={destinationText}
            destinationCenterLabel={activeDestination.label}
            travelMode={travelMode}
            loading={routeLoading}
            error={routeError}
            routeInfo={routeInfo}
            mapsReady={Boolean(mapServices) && !demoFallbackMode}
            onOriginChange={setOriginText}
            onDestinationChange={setDestinationText}
            onTravelModeChange={(mode) => {
              setTravelMode(mode);
              if (routeInfo && destinationText.trim()) {
                void handleComputeDirections(selectedPlace || undefined, mode);
              }
            }}
            onUseCityCenterOrigin={() => setOriginText(activeDestination.label)}
            onComputeDirections={() => void handleComputeDirections()}
            onClearRoute={handleClearRoute}
          />

          {/* Destination Snapshot / Safety Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-teal-600" />
              <h3 className="font-display text-sm font-bold text-slate-900">
                Local Travel & Emergency Quick Check
              </h3>
            </div>
            {matchedCuratedSnapshot ? (
              <div className="space-y-2 text-xs text-slate-600">
                <p className="leading-relaxed">{matchedCuratedSnapshot.summary}</p>
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                  <div>
                    <span className="text-[11px] text-slate-400 block">Police</span>
                    <span className="font-mono font-bold text-slate-900">
                      {matchedCuratedSnapshot.emergencyNumbers.police}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400 block">Ambulance</span>
                    <span className="font-mono font-bold text-slate-900">
                      {matchedCuratedSnapshot.emergencyNumbers.ambulance}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-600 leading-relaxed">
                Use the <strong className="text-slate-800">Hospitals & Medical</strong> or{' '}
                <strong className="text-slate-800">Police Stations</strong> filter pills above to locate verified nearby emergency facilities on the map around{' '}
                <span className="font-medium text-slate-800">{activeDestination.label}</span>.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Add Discovered Place to Saved Trip Itinerary Modal */}
      <AddToItineraryModal
        open={Boolean(itineraryDraft)}
        draft={itineraryDraft}
        trips={trips}
        onClose={() => setItineraryDraft(null)}
        onConfirm={handleConfirmAddToItinerary}
        onNavigatePlanner={() => {
          setPlannerPrefillDestination(activeDestination.label);
          navigate('planner');
        }}
      />
    </div>
  );
}
