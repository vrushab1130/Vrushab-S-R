import type {
  DiscoveredPlace,
  ItineraryRecommendationDraft,
  PlaceAiQuestionKey,
  PlaceCategoryFilter,
} from '../types/travel';

export interface PlaceCategoryConfig {
  key: PlaceCategoryFilter;
  label: string;
  shortLabel: string;
  includedPrimaryTypes: string[];
  pinBg: string;
  pinBorder: string;
  badgeClass: string;
}

export const PLACE_CATEGORIES: PlaceCategoryConfig[] = [
  {
    key: 'all',
    label: 'All Highlights',
    shortLabel: 'All',
    includedPrimaryTypes: [
      'tourist_attraction',
      'museum',
      'park',
      'historical_landmark',
      'restaurant',
      'hotel',
      'shopping_mall',
    ],
    pinBg: '#0b192c',
    pinBorder: '#1e293b',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-200',
  },
  {
    key: 'attraction',
    label: 'Attractions',
    shortLabel: 'Attractions',
    includedPrimaryTypes: ['tourist_attraction', 'museum', 'park', 'historical_landmark'],
    pinBg: '#0d9488',
    pinBorder: '#115e59',
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
  },
  {
    key: 'restaurant',
    label: 'Restaurants',
    shortLabel: 'Restaurants',
    includedPrimaryTypes: ['restaurant', 'cafe', 'bakery'],
    pinBg: '#ea580c',
    pinBorder: '#9a3412',
    badgeClass: 'bg-orange-50 text-orange-800 border-orange-200',
  },
  {
    key: 'hotel',
    label: 'Hotels & Stays',
    shortLabel: 'Hotels',
    includedPrimaryTypes: ['hotel', 'lodging', 'resort_hotel'],
    pinBg: '#2563eb',
    pinBorder: '#1e40af',
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
  },
  {
    key: 'hospital',
    label: 'Hospitals & Medical',
    shortLabel: 'Hospitals',
    includedPrimaryTypes: ['hospital', 'medical_clinic', 'pharmacy'],
    pinBg: '#dc2626',
    pinBorder: '#991b1b',
    badgeClass: 'bg-red-50 text-red-800 border-red-200',
  },
  {
    key: 'police',
    label: 'Police Stations',
    shortLabel: 'Police',
    includedPrimaryTypes: ['police'],
    pinBg: '#334155',
    pinBorder: '#0f172a',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
  },
  {
    key: 'shopping',
    label: 'Shopping',
    shortLabel: 'Shopping',
    includedPrimaryTypes: ['shopping_mall', 'market', 'department_store'],
    pinBg: '#7c3aed',
    pinBorder: '#5b21b6',
    badgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
  },
];

export const QUICK_EXPLORE_DESTINATIONS: { label: string; query: string }[] = [
  { label: 'Goa', query: 'Goa, India' },
  { label: 'Bengaluru', query: 'Bengaluru, India' },
  { label: 'Mysuru', query: 'Mysuru, India' },
  { label: 'Manali', query: 'Manali, India' },
  { label: 'Dubai', query: 'Dubai, UAE' },
  { label: 'Kyoto', query: 'Kyoto, Japan' },
  { label: 'Reykjavik', query: 'Reykjavik, Iceland' },
];

export const PLACE_AI_QUESTIONS: { key: PlaceAiQuestionKey; label: string; question: string }[] = [
  {
    key: 'history',
    label: 'History of this place',
    question: 'Tell me the history of this place.',
  },
  {
    key: 'why_visit',
    label: 'Why should I visit?',
    question: 'Why should I visit?',
  },
  {
    key: 'activities',
    label: 'What can I do here?',
    question: 'What can I do here?',
  },
  {
    key: 'nearby',
    label: 'Nearby attractions',
    question: 'What other attractions are nearby?',
  },
  {
    key: 'tips',
    label: 'Before visiting tips',
    question: 'What should I know before visiting?',
  },
];

export const PLACE_SEARCH_FIELDS: string[] = [
  'id',
  'displayName',
  'formattedAddress',
  'location',
  'viewport',
  'rating',
  'userRatingCount',
  'regularOpeningHours',
  'photos',
  'primaryType',
  'primaryTypeDisplayName',
  'types',
  'googleMapsURI',
];

export function getCategoryConfig(
  key: PlaceCategoryFilter | Exclude<PlaceCategoryFilter, 'all'>,
): PlaceCategoryConfig {
  return PLACE_CATEGORIES.find((c) => c.key === key) || PLACE_CATEGORIES[0];
}

export function haversineDistanceMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return Math.round(2 * R * Math.asin(Math.min(1, Math.sqrt(h))));
}

export function formatDistanceLabel(meters?: number): string {
  if (typeof meters !== 'number' || !Number.isFinite(meters) || meters < 0) return '';
  if (meters < 1000) return `${Math.round(meters)} m`;
  const km = meters / 1000;
  return km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`;
}

export function formatDurationFromMillis(durationMillis?: number | null): string {
  if (typeof durationMillis !== 'number' || !Number.isFinite(durationMillis) || durationMillis <= 0) {
    return '';
  }
  const totalMinutes = Math.max(1, Math.round(durationMillis / 60000));
  if (totalMinutes < 60) {
    return `${totalMinutes} min`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins > 0 ? `${hours} hr ${mins} min` : `${hours} hr`;
}

export function inferCategoryKeyFromPlaceTypes(
  primaryType?: string | null,
  types?: string[] | null,
  fallback: PlaceCategoryFilter = 'attraction',
): Exclude<PlaceCategoryFilter, 'all'> {
  if (fallback !== 'all') return fallback;
  const candidates = [
    (primaryType || '').toLowerCase(),
    ...(Array.isArray(types) ? types.map((t) => String(t).toLowerCase()) : []),
  ].filter(Boolean);

  if (candidates.some((t) => t === 'police')) return 'police';
  if (candidates.some((t) => t.includes('hospital') || t.includes('medical') || t.includes('pharmacy'))) {
    return 'hospital';
  }
  if (
    candidates.some(
      (t) => t.includes('hotel') || t.includes('lodging') || t.includes('resort') || t.includes('hostel'),
    )
  ) {
    return 'hotel';
  }
  if (
    candidates.some(
      (t) =>
        t.includes('restaurant') ||
        t.includes('cafe') ||
        t.includes('bakery') ||
        t.includes('food') ||
        t.includes('meal'),
    )
  ) {
    return 'restaurant';
  }
  if (
    candidates.some(
      (t) =>
        t.includes('shopping') ||
        t.includes('mall') ||
        t.includes('market') ||
        t.includes('store') ||
        t.includes('bazaar'),
    )
  ) {
    return 'shopping';
  }
  return 'attraction';
}

export interface RawGooglePlaceLike {
  id?: string;
  displayName?: string | { text?: string } | null;
  formattedAddress?: string | null;
  location?: { lat: (() => number) | number; lng: (() => number) | number } | null;
  rating?: number | null;
  userRatingCount?: number | null;
  primaryType?: string | null;
  primaryTypeDisplayName?: string | { text?: string } | null;
  types?: string[] | null;
  googleMapsURI?: string | null;
  regularOpeningHours?: {
    openNow?: boolean | null;
    weekdayDescriptions?: string[] | null;
  } | null;
  photos?: Array<{
    getURI?: (options?: { maxWidth?: number; maxHeight?: number }) => string;
  }> | null;
}

function readLatLngValue(
  loc: RawGooglePlaceLike['location'],
): { lat: number; lng: number } | null {
  if (!loc) return null;
  const lat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
  const lng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng };
}

function readTextValue(v: unknown): string {
  if (typeof v === 'string') return v.trim();
  if (v && typeof v === 'object' && typeof (v as { text?: unknown }).text === 'string') {
    return String((v as { text: string }).text).trim();
  }
  return '';
}

export function mapGooglePlaceToDiscoveredPlace(
  raw: RawGooglePlaceLike,
  originCenter?: { lat: number; lng: number } | null,
  fallbackCategory: PlaceCategoryFilter = 'all',
): DiscoveredPlace | null {
  const name = readTextValue(raw.displayName);
  const coords = readLatLngValue(raw.location);
  if (!name || !coords) return null;

  const categoryKey = inferCategoryKeyFromPlaceTypes(
    raw.primaryType,
    raw.types,
    fallbackCategory,
  );
  const config = getCategoryConfig(categoryKey);
  const typeDisplay = readTextValue(raw.primaryTypeDisplayName);
  const formattedAddress =
    typeof raw.formattedAddress === 'string' && raw.formattedAddress.trim()
      ? raw.formattedAddress.trim()
      : 'Address not listed';

  let photoUrl: string | undefined;
  if (Array.isArray(raw.photos) && raw.photos.length > 0 && typeof raw.photos[0]?.getURI === 'function') {
    try {
      const uri = raw.photos[0].getURI({ maxWidth: 640 });
      if (typeof uri === 'string' && uri.trim()) {
        photoUrl = uri.trim();
      }
    } catch {
      photoUrl = undefined;
    }
  }

  const distanceMeters = originCenter ? haversineDistanceMeters(originCenter, coords) : undefined;

  const weekdayDescriptions = Array.isArray(raw.regularOpeningHours?.weekdayDescriptions)
    ? raw.regularOpeningHours!.weekdayDescriptions
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .slice(0, 7)
    : undefined;

  return {
    id:
      typeof raw.id === 'string' && raw.id.trim()
        ? raw.id.trim()
        : `place_${coords.lat.toFixed(5)}_${coords.lng.toFixed(5)}`,
    name,
    formattedAddress,
    lat: coords.lat,
    lng: coords.lng,
    categoryKey,
    categoryLabel: typeDisplay || config.shortLabel,
    ...(typeof raw.rating === 'number' && Number.isFinite(raw.rating)
      ? { rating: Math.round(raw.rating * 10) / 10 }
      : {}),
    ...(typeof raw.userRatingCount === 'number' && Number.isFinite(raw.userRatingCount)
      ? { userRatingCount: Math.round(raw.userRatingCount) }
      : {}),
    ...(photoUrl ? { photoUrl } : {}),
    ...(typeof raw.regularOpeningHours?.openNow === 'boolean'
      ? { isOpenNow: raw.regularOpeningHours.openNow }
      : {}),
    ...(weekdayDescriptions && weekdayDescriptions.length > 0 ? { weekdayDescriptions } : {}),
    ...(typeof raw.googleMapsURI === 'string' && raw.googleMapsURI.trim()
      ? { googleMapsUri: raw.googleMapsURI.trim() }
      : {}),
    ...(typeof distanceMeters === 'number' ? { distanceMeters } : {}),
    source: 'google_places',
  };
}

export function mapGoogleMapsErrorToUserMessage(err: unknown, contextLabel = 'Google Maps'): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  const upper = raw.toUpperCase();

  if (
    upper.includes('QUOTA') ||
    upper.includes('OVER_QUERY_LIMIT') ||
    upper.includes('RESOURCE_EXHAUSTED') ||
    upper.includes('429')
  ) {
    return `${contextLabel} quota limit reached. Demonstration mode or retry in a moment is available.`;
  }
  if (
    upper.includes('REQUEST_DENIED') ||
    upper.includes('PERMISSION_DENIED') ||
    upper.includes('API_KEY') ||
    upper.includes('AUTH') ||
    upper.includes('BILLING') ||
    upper.includes('403')
  ) {
    return `${contextLabel} authorization or API activation check failed. Verify Places API (New), Routes API, Geocoding API, and billing settings for your API key.`;
  }
  if (upper.includes('ZERO_RESULTS') || upper.includes('NOT_FOUND')) {
    return `No matching locations found for that search. Try a city name, well-known landmark, or neighborhood.`;
  }
  if (upper.includes('NETWORK') || upper.includes('FETCH') || upper.includes('TIMEOUT')) {
    return `Network connection issue while reaching ${contextLabel}. Please retry.`;
  }
  return raw.trim() || `Unable to complete ${contextLabel} request right now.`;
}

export function buildPlaceAiQuestionPrompt(
  place: DiscoveredPlace,
  destinationLabel: string,
  questionText: string,
): string {
  const ratingText =
    typeof place.rating === 'number'
      ? `${place.rating}/5 (${place.userRatingCount ?? 0} Google reviews)`
      : 'Rating not listed';
  return [
    `Selected Place from Map: "${place.name}"`,
    `Category: ${place.categoryLabel}`,
    `Location / Address: ${place.formattedAddress}`,
    `Destination Area: ${destinationLabel}`,
    `Verified Map Context: ${ratingText}`,
    `Traveler Question: ${questionText}`,
    `Please answer specifically about "${place.name}" in ${destinationLabel}. Do not fabricate guaranteed live ticket prices or exact today's hours.`,
  ].join('\n');
}

export function buildItineraryDraftFromDiscoveredPlace(
  place: DiscoveredPlace,
  destinationLabel: string,
): ItineraryRecommendationDraft {
  const categoryMap: Record<
    DiscoveredPlace['categoryKey'],
    ItineraryRecommendationDraft['category']
  > = {
    attraction: 'sightseeing',
    restaurant: 'food',
    hotel: 'leisure',
    shopping: 'leisure',
    hospital: 'leisure',
    police: 'leisure',
  };
  const slotMap: Record<
    DiscoveredPlace['categoryKey'],
    ItineraryRecommendationDraft['suggestedTimeSlot']
  > = {
    attraction: 'morning',
    restaurant: 'afternoon',
    hotel: 'evening',
    shopping: 'evening',
    hospital: 'afternoon',
    police: 'afternoon',
  };
  const rangeMap: Record<DiscoveredPlace['categoryKey'], string> = {
    attraction: '09:30 AM – 11:30 AM',
    restaurant: '01:00 PM – 02:15 PM',
    hotel: '03:00 PM – 04:00 PM',
    shopping: '05:00 PM – 07:00 PM',
    hospital: 'Anytime as needed',
    police: 'Anytime as needed',
  };

  return {
    title: place.name.slice(0, 120),
    description: `${place.categoryLabel} in ${destinationLabel}. Address: ${place.formattedAddress}`.slice(
      0,
      260,
    ),
    location: place.formattedAddress !== 'Address not listed' ? place.formattedAddress : destinationLabel,
    category: categoryMap[place.categoryKey],
    suggestedTimeSlot: slotMap[place.categoryKey],
    suggestedTimeRange: rangeMap[place.categoryKey],
    estimatedCost: 0,
    dayNumber: 1,
  };
}
