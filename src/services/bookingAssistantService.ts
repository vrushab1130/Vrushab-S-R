import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  BookingAiResult,
  BookingCategory,
  BookingRecommendationCard,
  BookingSearchParams,
  ExternalBookingPortal,
} from '../types/travel';
import { generateContentWithModelFallback } from './tripPlannerService';
import { buildExternalBookingLinks, sanitizeBookingUrl } from '../utils/booking';

interface RawBookingRecommendation {
  providerName?: string;
  optionName?: string;
  estimatedCostNote?: string;
  details?: string;
  travelInfo?: string;
  pros?: string[];
  cons?: string[];
  bestBookingTime?: string;
  bookingUrl?: string;
  isOfficialProvider?: boolean;
}

interface RawBookingAiJson {
  summary?: string;
  comparisonSummary?: string;
  bestTimeToBook?: string;
  preparationTips?: string[];
  hotelRecommendationsForItinerary?: string[];
  nearbyActivities?: string[];
  recommendations?: RawBookingRecommendation[];
  estimatedCostBreakdown?: {
    transportEstimate?: number;
    accommodationEstimate?: number;
    activitiesEstimate?: number;
  };
}

const TRUSTED_PORTAL_HOSTS = [
  'google.com',
  'www.google.com',
  'goindigo.in',
  'www.goindigo.in',
  'airindia.com',
  'www.airindia.com',
  'booking.com',
  'www.booking.com',
  'tajhotels.com',
  'www.tajhotels.com',
  'irctc.co.in',
  'www.irctc.co.in',
  'seat61.com',
  'www.seat61.com',
  'redbus.in',
  'www.redbus.in',
  'ksrtc.in',
  'abhibus.com',
  'www.abhibus.com',
  'getyourguide.com',
  'www.getyourguide.com',
  'viator.com',
  'www.viator.com',
  'uber.com',
  'www.uber.com',
  'olacabs.com',
  'www.olacabs.com',
  'makemytrip.com',
  'www.makemytrip.com',
  'yatra.com',
  'www.yatra.com',
  'ixigo.com',
  'www.ixigo.com',
  'railyatri.in',
  'www.railyatri.in',
  'spicejet.com',
  'www.spicejet.com',
  'airvistara.com',
  'www.airvistara.com',
  'akasaair.com',
  'www.akasaair.com',
  'marriott.com',
  'www.marriott.com',
  'ihg.com',
  'www.ihg.com',
  'hilton.com',
  'www.hilton.com',
  'klook.com',
  'www.klook.com',
  'incredibleindia.gov.in',
  'www.incredibleindia.gov.in',
  'karnatakatourism.org',
  'www.karnatakatourism.org',
];

function resolveSafePortalUrl(
  candidateUrl: string | undefined,
  providerName: string,
  externalPortals: ExternalBookingPortal[],
): string {
  const fallbackUrl = externalPortals[0]?.url || 'https://www.google.com/travel/';
  const sanitized = sanitizeBookingUrl(candidateUrl, '');
  if (sanitized) {
    try {
      const parsed = new URL(sanitized);
      if (parsed.protocol === 'https:') {
        const host = parsed.hostname.toLowerCase();
        if (TRUSTED_PORTAL_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) {
          return sanitized;
        }
      }
    } catch {
      // fall through to portal match
    }
  }

  const lowerProvider = providerName.toLowerCase();
  const matchedPortal = externalPortals.find(
    (p) =>
      p.providerName.toLowerCase().includes(lowerProvider) ||
      lowerProvider.includes(p.providerName.toLowerCase().split(' ')[0]),
  );
  return matchedPortal?.url || fallbackUrl;
}

function safeParseBookingJson(rawText: string): RawBookingAiJson {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned) as RawBookingAiJson;
}

function toSafeInt(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
    return Math.round(val);
  }
  return 0;
}

function buildCategorySpecificPromptLines(params: BookingSearchParams): string[] {
  const lines: string[] = [
    `Booking category: ${params.category}`,
    `Destination: ${params.destination}`,
    `Currency: ${params.currency}`,
    `Travelers: ${params.travelers}`,
    `Target budget ceiling: ${params.budgetMax} ${params.currency}`,
  ];

  if (params.category === 'hotels') {
    lines.push(
      `Check-in date: ${params.checkInDate || params.departureDate || 'Flexible'}`,
      `Check-out date: ${params.checkOutDate || params.returnDate || 'Flexible'}`,
      `Rooms needed: ${params.rooms || Math.max(1, Math.ceil(params.travelers / 2))}`,
      `Guests: ${params.guests || params.travelers}`,
      `Stay tier preference: ${params.travelClass || 'Mid-range comfort'}`,
    );
  } else if (params.category === 'activities') {
    lines.push(
      `Activity category: ${params.activityCategory || params.travelClass || 'Sightseeing & Heritage'}`,
      `Preferred date: ${params.preferredDate || params.departureDate || 'Flexible'}`,
    );
  } else {
    lines.push(
      `Source / origin: ${params.origin}`,
      `Departure date: ${params.departureDate || 'Flexible'}`,
      params.isRoundTrip && params.returnDate
        ? `Return date: ${params.returnDate} (round trip)`
        : 'Trip type: One-way / flexible return',
      `Travel class / preference: ${params.travelClass || 'Standard'}`,
    );
  }

  if (params.linkedTripTitle || params.itineraryContextSummary) {
    lines.push(
      `Linked itinerary (${params.linkedTripTitle || 'Trip Plan'}):`,
      params.itineraryContextSummary || '',
    );
  }

  return lines.filter(Boolean);
}

export async function generateBookingRecommendations(
  ai: GoogleGenAI,
  params: BookingSearchParams,
): Promise<BookingAiResult> {
  const externalPortals = buildExternalBookingLinks(params);
  const portalReferenceList = externalPortals
    .map((p) => `- ${p.providerName}: ${p.url}`)
    .join('\n');

  const prompt = [
    `Provide structured, honest travel booking assistance for the following search:`,
    ...buildCategorySpecificPromptLines(params),
    ``,
    `Trusted official/aggregator search portals available for this category:`,
    portalReferenceList,
    ``,
    `REQUIREMENTS:`,
    `1. Recommend 3–4 realistic booking strategies or provider options suited to this route, dates, travelers, and ${params.currency} budget.`,
    `2. Compare the options clearly on budget, comfort, travel duration, and convenience in "comparisonSummary".`,
    `3. Suggest the best booking window/timing in "bestTimeToBook".`,
    `4. In "hotelRecommendationsForItinerary", recommend 2–3 stay neighborhoods or hotel styles in ${params.destination} matched to the itinerary and budget.`,
    `5. In "nearbyActivities", suggest 3–4 relevant activities or passes near ${params.destination}.`,
    `6. For each recommendation card: include providerName, optionName, estimatedCostNote (e.g. "Check live fare on official portal — typical planning range ..."), details, travelInfo, 2 concise pros, 2 concise cons, bestBookingTime, bookingUrl (use one of the official/trusted HTTPS URLs above), and isOfficialProvider (boolean).`,
    `7. Include "preparationTips" (3–4 practical pre-booking tips such as ID documents, cancellation policy, baggage/boarding windows, or IRCTC/Tatkal rules when relevant).`,
    `8. In "estimatedCostBreakdown", give realistic integer planning estimates in ${params.currency} for transportEstimate, accommodationEstimate, and activitiesEstimate for this group.`,
    ``,
    `STRICT HONESTY RULES:`,
    `- NEVER invent live ticket prices, confirmed room rates, live seat/room availability, PNR numbers, booking confirmations, or fabricated review ratings.`,
    `- Phrase any cost figure strictly as a planning estimate or range and advise checking the official booking link for live fares.`,
  ].join('\n');

  const response = await generateContentWithModelFallback(
    ai,
    {
      contents: prompt,
      config: {
        systemInstruction:
          'You are TRAVELGURU AI Booking Assistant. Always return strictly valid JSON matching the schema. Never fabricate live prices, real-time seat/room availability, ratings, or fake confirmation codes. Prioritize official carrier, rail (IRCTC), Google Flights, Google Hotels, and trusted tourism portals.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          required: [
            'summary',
            'comparisonSummary',
            'bestTimeToBook',
            'preparationTips',
            'hotelRecommendationsForItinerary',
            'nearbyActivities',
            'recommendations',
            'estimatedCostBreakdown',
          ],
          properties: {
            summary: { type: Type.STRING },
            comparisonSummary: { type: Type.STRING },
            bestTimeToBook: { type: Type.STRING },
            preparationTips: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            hotelRecommendationsForItinerary: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            nearbyActivities: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            recommendations: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                required: [
                  'providerName',
                  'optionName',
                  'estimatedCostNote',
                  'details',
                  'travelInfo',
                  'pros',
                  'cons',
                  'bestBookingTime',
                  'bookingUrl',
                  'isOfficialProvider',
                ],
                properties: {
                  providerName: { type: Type.STRING },
                  optionName: { type: Type.STRING },
                  estimatedCostNote: { type: Type.STRING },
                  details: { type: Type.STRING },
                  travelInfo: { type: Type.STRING },
                  pros: { type: Type.ARRAY, items: { type: Type.STRING } },
                  cons: { type: Type.ARRAY, items: { type: Type.STRING } },
                  bestBookingTime: { type: Type.STRING },
                  bookingUrl: { type: Type.STRING },
                  isOfficialProvider: { type: Type.BOOLEAN },
                },
              },
            },
            estimatedCostBreakdown: {
              type: Type.OBJECT,
              required: ['transportEstimate', 'accommodationEstimate', 'activitiesEstimate'],
              properties: {
                transportEstimate: { type: Type.INTEGER },
                accommodationEstimate: { type: Type.INTEGER },
                activitiesEstimate: { type: Type.INTEGER },
              },
            },
          },
        },
      },
    },
    { feature: 'booking-assist' },
  );

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('Empty response received from Gemini AI.');
  }

  const parsed = safeParseBookingJson(rawText);
  const category: BookingCategory = params.category;

  const recommendations: BookingRecommendationCard[] = Array.isArray(parsed.recommendations)
    ? parsed.recommendations.slice(0, 5).map((rec, idx) => {
        const providerName = String(rec.providerName || externalPortals[0]?.providerName || 'Official Portal')
          .trim()
          .slice(0, 120);
        const safeUrl = resolveSafePortalUrl(rec.bookingUrl, providerName, externalPortals);
        return {
          id: `rec_${category}_${Date.now()}_${idx}`,
          category,
          providerName,
          optionName: String(rec.optionName || `${providerName} Option`)
            .trim()
            .slice(0, 160),
          verifiedPrice: null,
          estimatedCostNote: String(
            rec.estimatedCostNote || 'Verify live fare on official provider website',
          )
            .trim()
            .slice(0, 160),
          details: String(rec.details || 'Recommended option tailored to your trip schedule.')
            .trim()
            .slice(0, 500),
          travelInfo: String(rec.travelInfo || `${params.origin ? `${params.origin} → ` : ''}${params.destination}`)
            .trim()
            .slice(0, 300),
          pros: Array.isArray(rec.pros)
            ? rec.pros
                .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
                .slice(0, 3)
                .map((p) => p.trim().slice(0, 140))
            : [],
          cons: Array.isArray(rec.cons)
            ? rec.cons
                .filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
                .slice(0, 3)
                .map((c) => c.trim().slice(0, 140))
            : [],
          bestBookingTime: rec.bestBookingTime
            ? String(rec.bestBookingTime).trim().slice(0, 140)
            : undefined,
          bookingUrl: safeUrl,
          isOfficialProvider: Boolean(rec.isOfficialProvider ?? true),
          sourceType: 'recommendation',
        };
      })
    : [];

  const transportEstimate = toSafeInt(parsed.estimatedCostBreakdown?.transportEstimate);
  const accommodationEstimate = toSafeInt(parsed.estimatedCostBreakdown?.accommodationEstimate);
  const activitiesEstimate = toSafeInt(parsed.estimatedCostBreakdown?.activitiesEstimate);

  return {
    summary: String(
      parsed.summary ||
        `AI booking recommendations and official external search guidance for ${params.destination}.`,
    )
      .trim()
      .slice(0, 600),
    comparisonSummary: String(
      parsed.comparisonSummary ||
        'Compare speed, comfort, cancellation flexibility, and total group cost across official booking portals before finalizing.',
    )
      .trim()
      .slice(0, 700),
    bestTimeToBook: String(
      parsed.bestTimeToBook ||
        'Book peak-season stays and rail/flight segments early; verify live availability directly on provider portals.',
    )
      .trim()
      .slice(0, 320),
    preparationTips: Array.isArray(parsed.preparationTips)
      ? parsed.preparationTips
          .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
          .slice(0, 6)
          .map((t) => t.trim().slice(0, 220))
      : [],
    hotelRecommendationsForItinerary: Array.isArray(parsed.hotelRecommendationsForItinerary)
      ? parsed.hotelRecommendationsForItinerary
          .filter((h): h is string => typeof h === 'string' && h.trim().length > 0)
          .slice(0, 4)
          .map((h) => h.trim().slice(0, 220))
      : [],
    nearbyActivities: Array.isArray(parsed.nearbyActivities)
      ? parsed.nearbyActivities
          .filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
          .slice(0, 5)
          .map((a) => a.trim().slice(0, 220))
      : [],
    recommendations,
    estimatedCostBreakdown: {
      transportEstimate,
      accommodationEstimate,
      activitiesEstimate,
      totalBookingEstimate: transportEstimate + accommodationEstimate + activitiesEstimate,
      currency: params.currency,
      isEstimateOnly: true,
    },
    isLiveVerified: false,
    disclaimer:
      'Recommendations & planning estimates only — live ticketing APIs are not connected. Verify real-time fares, seats, and room availability on the official provider websites.',
  };
}
