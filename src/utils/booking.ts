import type {
  BookingCategory,
  BookingPrefillPayload,
  BookingSearchParams,
  CurrencyCode,
  ExternalBookingPortal,
  GeneratedTripDraft,
  TransportationPreference,
  Trip,
} from '../types/travel';
import { computeTripDurationDays } from './expensePredictor';
import { isLikelyValidPlaceString, type ValidationResult } from './validation';

export interface BookingCategoryMeta {
  id: BookingCategory;
  label: string;
  shortLabel: string;
  tagline: string;
  classes: string[];
}

export const BOOKING_CATEGORIES: BookingCategoryMeta[] = [
  {
    id: 'flights',
    label: 'Flights',
    shortLabel: 'Flights',
    tagline: 'Compare routes via Google Flights & airline portals',
    classes: ['Economy', 'Premium Economy', 'Business', 'First Class'],
  },
  {
    id: 'hotels',
    label: 'Hotels & Stays',
    shortLabel: 'Hotels',
    tagline: 'Hotels, resorts & boutique stays matched to your itinerary',
    classes: ['Budget / Hostel', '3-Star Comfort', '4-Star Boutique', '5-Star / Luxury'],
  },
  {
    id: 'trains',
    label: 'Trains',
    shortLabel: 'Trains',
    tagline: 'IRCTC Indian Railways & regional rail routes',
    classes: ['Sleeper (SL)', 'AC 3-Tier (3A)', 'AC 2-Tier (2A)', 'Chair Car (CC)', 'First AC / Exec'],
  },
  {
    id: 'buses',
    label: 'Buses',
    shortLabel: 'Buses',
    tagline: 'Intercity AC coaches & overnight sleeper buses',
    classes: ['AC Seater', 'AC Sleeper', 'Volvo / Multi-Axle', 'Non-AC Express'],
  },
  {
    id: 'activities',
    label: 'Tourist Activities',
    shortLabel: 'Activities',
    tagline: 'Heritage passes, guided tours & local experiences',
    classes: ['Sightseeing & Heritage', 'Adventure & Outdoor', 'Food & Culture', 'Family & Leisure', 'Day Tours'],
  },
  {
    id: 'local_transport',
    label: 'Local Transport',
    shortLabel: 'Local Transit',
    tagline: 'Airport transfers, cabs, metro passes & rentals',
    classes: ['Metro & Public Transit', 'App Cab / Taxi', 'Two-Wheeler Rental', 'Private Day Car'],
  },
];

export const ACTIVITY_CATEGORY_OPTIONS = [
  'Sightseeing & Heritage',
  'Adventure & Outdoor',
  'Food & Culture',
  'Family & Leisure',
  'Day Tours & Cruises',
];

export function sanitizeBookingUrl(rawUrl: string | undefined, fallbackUrl: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') return fallbackUrl;
  const trimmed = rawUrl.trim();
  if (/^https:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return fallbackUrl;
}

export function validateBookingSearchInput(params: BookingSearchParams): ValidationResult {
  const dest = params.destination.trim();
  if (!isLikelyValidPlaceString(dest)) {
    return { valid: false, error: 'Please enter a valid destination city or landmark (2–120 characters).' };
  }

  if (
    params.category === 'flights' ||
    params.category === 'trains' ||
    params.category === 'buses' ||
    params.category === 'local_transport'
  ) {
    if (!isLikelyValidPlaceString(params.origin)) {
      return { valid: false, error: 'Please enter a valid source / departure location.' };
    }
    if (!params.departureDate) {
      return { valid: false, error: 'Please select a departure date.' };
    }
    if (params.isRoundTrip && params.returnDate && params.returnDate < params.departureDate) {
      return { valid: false, error: 'Return date cannot be earlier than departure date.' };
    }
  }

  if (params.category === 'hotels') {
    if (!params.checkInDate || !params.checkOutDate) {
      return { valid: false, error: 'Please select both check-in and check-out dates.' };
    }
    if (params.checkOutDate <= params.checkInDate) {
      return { valid: false, error: 'Check-out date must be after check-in date.' };
    }
    const rooms = Number(params.rooms ?? 1);
    const guests = Number(params.guests ?? params.travelers);
    if (!Number.isFinite(rooms) || rooms < 1 || rooms > 20) {
      return { valid: false, error: 'Number of rooms must be between 1 and 20.' };
    }
    if (!Number.isFinite(guests) || guests < 1 || guests > 50) {
      return { valid: false, error: 'Number of guests must be between 1 and 50.' };
    }
  }

  if (params.category === 'activities') {
    if (!params.preferredDate) {
      return { valid: false, error: 'Please choose a preferred activity date.' };
    }
  }

  if (!Number.isFinite(params.travelers) || params.travelers < 1 || params.travelers > 50) {
    return { valid: false, error: 'Number of travelers must be between 1 and 50.' };
  }

  if (!Number.isFinite(params.budgetMax) || params.budgetMax < 0 || params.budgetMax > 10000000) {
    return { valid: false, error: 'Budget must be between 0 and 10,000,000.' };
  }

  return { valid: true };
}

export function buildExternalBookingLinks(params: BookingSearchParams): ExternalBookingPortal[] {
  const origin = params.origin.trim() || 'Origin';
  const dest = params.destination.trim() || 'Destination';
  const qOrigin = encodeURIComponent(origin);
  const qDest = encodeURIComponent(dest);
  const dep = params.departureDate || params.checkInDate || params.preferredDate || '';
  const ret = params.returnDate || params.checkOutDate || '';

  switch (params.category) {
    case 'flights': {
      const flightQuery = encodeURIComponent(
        `Flights from ${origin} to ${dest}${dep ? ` on ${dep}` : ''}${params.isRoundTrip && ret ? ` returning ${ret}` : ''}`,
      );
      return [
        {
          id: 'google_flights',
          providerName: 'Google Flights',
          label: `Search Flights: ${origin} → ${dest}`,
          description: 'Compare airline schedules, stops, and live fares across carriers.',
          url: `https://www.google.com/travel/flights?q=${flightQuery}`,
          isOfficial: true,
          badge: 'Official Aggregator',
        },
        {
          id: 'indigo_airlines',
          providerName: 'IndiGo (Official Airline)',
          label: 'Book Direct on IndiGo',
          description: 'Official airline portal for domestic & regional India routes.',
          url: 'https://www.goindigo.in/',
          isOfficial: true,
          badge: 'Airline Direct',
        },
        {
          id: 'air_india',
          providerName: 'Air India (Official Airline)',
          label: 'Check Air India Fares',
          description: 'Official full-service domestic & international airline booking.',
          url: 'https://www.airindia.com/',
          isOfficial: true,
          badge: 'Airline Direct',
        },
      ];
    }
    case 'hotels': {
      const hotelQuery = encodeURIComponent(
        `Hotels in ${dest}${params.checkInDate ? ` from ${params.checkInDate}` : ''}${params.checkOutDate ? ` to ${params.checkOutDate}` : ''}`,
      );
      return [
        {
          id: 'google_hotels',
          providerName: 'Google Hotels',
          label: `Search Stays in ${dest}`,
          description: 'Compare verified property locations, amenities, and partner rates.',
          url: `https://www.google.com/travel/hotels?q=${hotelQuery}`,
          isOfficial: true,
          badge: 'Official Aggregator',
        },
        {
          id: 'booking_com',
          providerName: 'Booking.com',
          label: `Explore ${dest} Properties`,
          description: 'Wide inventory of hotels, homestays, and flexible cancellation rooms.',
          url: `https://www.booking.com/searchresults.html?ss=${qDest}`,
          isOfficial: true,
          badge: 'Trusted Platform',
        },
        {
          id: 'ihcl_taj',
          providerName: 'Taj / IHCL Official',
          label: 'Official Hotel Group Portal',
          description: 'Direct hotel group booking for verified stays across major destinations.',
          url: 'https://www.tajhotels.com/',
          isOfficial: true,
          badge: 'Hotel Direct',
        },
      ];
    }
    case 'trains': {
      const railFallback = encodeURIComponent(`trains from ${origin} to ${dest}`);
      return [
        {
          id: 'irctc_official',
          providerName: 'IRCTC (Official Indian Railways)',
          label: `IRCTC Train Search: ${origin} → ${dest}`,
          description: 'Official Indian Railways e-ticketing portal for Express, Vande Bharat & Shatabdi trains.',
          url: 'https://www.irctc.co.in/nget/train-search',
          isOfficial: true,
          badge: 'Official Government Portal',
        },
        {
          id: 'railyatri',
          providerName: 'RailYatri',
          label: 'Check Train Schedules & Routes',
          description: 'Inspect train timings, coach classes, and route connections.',
          url: `https://www.google.com/search?q=${railFallback}`,
          isOfficial: true,
          badge: 'Schedule Lookup',
        },
        {
          id: 'seat61',
          providerName: 'The Man in Seat 61',
          label: 'International Rail Guide',
          description: 'Trusted reference for European, Japanese & global rail bookings.',
          url: 'https://www.seat61.com/',
          isOfficial: true,
          badge: 'Global Rail Reference',
        },
      ];
    }
    case 'buses': {
      return [
        {
          id: 'redbus',
          providerName: 'redBus',
          label: `Search Buses: ${origin} → ${dest}`,
          description: 'Intercity AC Volvo, sleeper, and state-transport bus bookings.',
          url: 'https://www.redbus.in/',
          isOfficial: true,
          badge: 'Trusted Bus Platform',
        },
        {
          id: 'ksrtc',
          providerName: 'KSRTC (Official State Transport)',
          label: 'Official State Coach Portal',
          description: 'Government-operated Airavat & intercity coach services from Karnataka.',
          url: 'https://ksrtc.in/',
          isOfficial: true,
          badge: 'Official State Portal',
        },
        {
          id: 'abhibus',
          providerName: 'AbhiBus',
          label: 'Compare Coach Operators',
          description: 'Check seat layouts and boarding points across private and RTC coaches.',
          url: 'https://www.abhibus.com/',
          isOfficial: true,
          badge: 'Trusted Bus Platform',
        },
      ];
    }
    case 'activities': {
      const actCat = params.activityCategory ? `${params.activityCategory} ` : '';
      const qAct = encodeURIComponent(`${actCat}things to do in ${dest}`);
      return [
        {
          id: 'getyourguide',
          providerName: 'GetYourGuide',
          label: `Tours & Tickets in ${dest}`,
          description: 'Guided experiences, skip-the-line attraction passes, and day excursions.',
          url: `https://www.getyourguide.com/s/?q=${qDest}`,
          isOfficial: true,
          badge: 'Trusted Activity Platform',
        },
        {
          id: 'viator',
          providerName: 'Viator',
          label: `Explore ${dest} Experiences`,
          description: 'Curated local tours, cultural walks, and outdoor excursions.',
          url: `https://www.viator.com/searchResults/all?text=${qDest}`,
          isOfficial: true,
          badge: 'Trusted Activity Platform',
        },
        {
          id: 'google_things_to_do',
          providerName: 'Google Maps & Official Tourism',
          label: `Official Attractions in ${dest}`,
          description: 'Verify official monument links, visitor info, and local attraction locations.',
          url: `https://www.google.com/maps/search/${qAct}`,
          isOfficial: true,
          badge: 'Official Info Search',
        },
      ];
    }
    case 'local_transport': {
      return [
        {
          id: 'google_maps_transit',
          providerName: 'Google Maps Transit & Routes',
          label: `Transit Route: ${origin} → ${dest}`,
          description: 'Check metro, local bus, and cab travel time guidance.',
          url: `https://www.google.com/maps/dir/?api=1&origin=${qOrigin}&destination=${qDest}&travelmode=transit`,
          isOfficial: true,
          badge: 'Official Navigation',
        },
        {
          id: 'uber_official',
          providerName: 'Uber',
          label: 'Uber City Rides & Airport Cabs',
          description: 'On-demand sedans, autos, and intercity rentals.',
          url: 'https://www.uber.com/',
          isOfficial: true,
          badge: 'Official App Portal',
        },
        {
          id: 'ola_official',
          providerName: 'Ola Cabs',
          label: 'Ola Outstation & Local Rentals',
          description: 'Local city cabs, autos, and hourly cab packages across India.',
          url: 'https://www.olacabs.com/',
          isOfficial: true,
          badge: 'Official App Portal',
        },
      ];
    }
  }
}

export function mapTransportPreferenceToBookingCategory(
  pref?: TransportationPreference,
): BookingCategory {
  switch (pref) {
    case 'Flight':
      return 'flights';
    case 'Train / Rail':
      return 'trains';
    case 'Bus / Coach':
      return 'buses';
    case 'Car / Road Trip':
      return 'local_transport';
    default:
      return 'flights';
  }
}

export function buildBookingPrefillFromTrip(
  source: { kind: 'trip'; trip: Trip } | { kind: 'draft'; draft: GeneratedTripDraft },
): BookingPrefillPayload {
  const isDraft = source.kind === 'draft';
  const id = isDraft ? source.draft.id : source.trip.id;
  const title = isDraft ? source.draft.title : source.trip.title;
  const origin = isDraft ? source.draft.plan.resolvedOrigin || source.draft.origin : source.trip.origin;
  const destination = isDraft
    ? source.draft.plan.resolvedDestination || source.draft.destination
    : source.trip.resolvedDestination || source.trip.destination;
  const startDate = isDraft ? source.draft.startDate : source.trip.startDate;
  const endDate = isDraft ? source.draft.endDate : source.trip.endDate;
  const travelers = Math.max(1, Math.min(50, Math.round(isDraft ? source.draft.travelers : source.trip.travelers)));
  const rooms = Math.max(1, Math.ceil(travelers / 2));
  const currency: CurrencyCode = isDraft
    ? source.draft.plan.currency || source.draft.currency
    : source.trip.currency;
  const budget = Math.max(0, Math.round(isDraft ? source.draft.budget : source.trip.budget));
  const transportationPreference = isDraft
    ? source.draft.transportationPreference
    : source.trip.transportationPreference;

  const days = isDraft ? source.draft.plan.days : source.trip.days;
  const accSuggestions = isDraft
    ? source.draft.plan.accommodationSuggestions
    : source.trip.accommodationSuggestions || [];
  const transRecs = isDraft
    ? source.draft.plan.transportationRecommendations
    : source.trip.transportationRecommendations || [];
  const accSummary = isDraft
    ? source.draft.plan.accommodationSummary
    : source.trip.accommodationSummary || '';
  const transSummary = isDraft
    ? source.draft.plan.transportSummary
    : source.trip.transportSummary || '';

  const recommendedActivities = Array.from(
    new Set(
      days.flatMap((d) => [
        ...(d.attractions || []).map((a) => a.name),
        ...d.activities.filter((a) => a.category !== 'transport').map((a) => a.title),
      ]),
    ),
  ).slice(0, 6);

  const accommodationRequirements =
    accSuggestions.length > 0
      ? accSuggestions.map((a) => `${a.name} (${a.area}, ${a.tier})`).join('; ')
      : accSummary || `${rooms} room(s) for ${travelers} traveler(s) in ${destination}`;

  const transportRequirements =
    transRecs.length > 0
      ? transRecs.slice(0, 2).join(' | ')
      : transSummary || `${transportationPreference || 'Best value'} transit from ${origin} to ${destination}`;

  const breakdown = isDraft ? source.draft.plan.budgetBreakdown : source.trip.budgetBreakdown;
  const durationDays = computeTripDurationDays(startDate, endDate, days.length || 3);

  const estimatedTransportCost = breakdown
    ? Math.round(breakdown.transportation)
    : Math.round(budget * 0.25);
  const estimatedAccommodationCost = breakdown
    ? Math.round(breakdown.accommodation)
    : Math.round(budget * 0.35);
  const estimatedActivitiesCost = breakdown
    ? Math.round(breakdown.activities)
    : Math.round(budget * 0.15);

  const itineraryContextSummary = [
    `Trip: ${title} (${origin} -> ${destination}, ${durationDays} days, ${startDate} to ${endDate})`,
    `Accommodation: ${accommodationRequirements}`,
    `Transport: ${transportRequirements}`,
    recommendedActivities.length > 0
      ? `Top activities: ${recommendedActivities.slice(0, 4).join(', ')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 900);

  return {
    tripId: id,
    title,
    origin,
    destination,
    startDate,
    endDate,
    travelers,
    rooms,
    budget,
    currency,
    transportationPreference,
    preferredCategory: mapTransportPreferenceToBookingCategory(transportationPreference),
    accommodationRequirements,
    transportRequirements,
    recommendedActivities,
    itineraryContextSummary,
    estimatedTransportCost,
    estimatedAccommodationCost,
    estimatedActivitiesCost,
  };
}

export function calculateBookingBudgetComparison(params: {
  transportEstimate: number;
  accommodationEstimate: number;
  activitiesEstimate: number;
  travelBudget: number;
}) {
  const transport = Math.max(0, Math.round(params.transportEstimate || 0));
  const accommodation = Math.max(0, Math.round(params.accommodationEstimate || 0));
  const activities = Math.max(0, Math.round(params.activitiesEstimate || 0));
  const totalBookingEstimate = transport + accommodation + activities;
  const budget = Math.max(0, Math.round(params.travelBudget || 0));
  const remainingForFoodAndMisc = budget - totalBookingEstimate;
  const utilizationPercent =
    budget > 0 ? Math.round((totalBookingEstimate / budget) * 1000) / 10 : totalBookingEstimate > 0 ? 100 : 0;

  return {
    transport,
    accommodation,
    activities,
    totalBookingEstimate,
    travelBudget: budget,
    remainingForFoodAndMisc,
    utilizationPercent,
    status:
      budget <= 0
        ? ('neutral' as const)
        : utilizationPercent > 100
          ? ('exceeding' as const)
          : utilizationPercent > 80
            ? ('approaching' as const)
            : ('within' as const),
  };
}
