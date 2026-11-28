import { GoogleGenAI, ThinkingLevel, Type, type GenerateContentParameters } from '@google/genai';
import type {
  AccommodationSuggestion,
  ActivityItem,
  AttractionDetail,
  CurrencyCode,
  DayItinerary,
  GeneratedTripPlan,
  RestaurantSuggestion,
  TimeSlotActivity,
  TransportationPreference,
  TravelCategory,
  TripGenerationOutcome,
} from '../types/travel';
import { formatWholeCurrency, reconcileTripBudget } from '../utils/budget';

export interface TripGenerationRequest {
  origin: string;
  destination: string;
  endingLocation?: string;
  startDate: string;
  endDate: string;
  travelers: number;
  budget: number;
  currency: CurrencyCode;
  travelCategory: TravelCategory;
  interests: string[];
  transportationPreference: TransportationPreference;
  travelNotes?: string;
}

interface RawSlot {
  timeRange?: string;
  title?: string;
  description?: string;
  location?: string;
  estimatedCost?: number;
}

interface RawDay {
  dayNumber?: number;
  title?: string;
  morning?: RawSlot;
  afternoon?: RawSlot;
  evening?: RawSlot;
  attractions?: { name?: string; description?: string; location?: string }[];
  suggestedRestaurants?: {
    name?: string;
    cuisine?: string;
    area?: string;
    estimatedCostPerPerson?: number;
  }[];
  dayTransportTip?: string;
}

interface RawUnifiedTripJson {
  locationStatus?: 'valid' | 'corrected' | 'needs_clarification' | 'invalid';
  resolvedOrigin?: string;
  resolvedDestination?: string;
  resolvedEndingLocation?: string;
  correctionNote?: string;
  clarificationQuestion?: string;
  clarificationOptions?: string[];
  validationError?: string;
  title?: string;
  tripSummary?: string;
  destinationOverview?: string;
  transportationRecommendations?: string[];
  accommodationSuggestions?: {
    name?: string;
    area?: string;
    tier?: string;
    estimatedPerNight?: number;
    notes?: string;
  }[];
  estimatedExpenses?: {
    transportation?: number;
    accommodation?: number;
    food?: number;
    activities?: number;
    miscellaneous?: number;
  };
  travelTips?: string[];
  days?: RawDay[];
}

export function isQuotaOrRateLimitError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const status = (err as { status?: unknown }).status;
  if (status === 429) return true;
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.toLowerCase().includes('quota');
}

export function isPermissionOrKeyError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const status = (err as { status?: unknown }).status;
  if (status === 403 || status === 401) return true;
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  return (
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('API_KEY_INVALID') ||
    lower.includes('free tier is not available') ||
    lower.includes('api key not valid')
  );
}

export function isTransientModelUnavailableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const status = (err as { status?: unknown }).status;
  if (status === 503 || status === 502 || status === 504) return true;
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('temporarily unavailable')
  );
}

export function isModelNotFoundError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const status = (err as { status?: unknown }).status;
  if (status === 404) return true;
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  return (
    msg.includes('NOT_FOUND') ||
    lower.includes('model is not found') ||
    lower.includes('was not found')
  );
}

export function isRequestTimeoutError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const status = (err as { status?: unknown }).status;
  if (status === 408 || status === 504) return true;
  const name = err instanceof Error ? err.name : '';
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  return (
    name === 'TimeoutError' ||
    name === 'AbortError' ||
    lower.includes('timed out') ||
    lower.includes('timeout')
  );
}

export function isServerInternalError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const status = (err as { status?: unknown }).status;
  if (status === 500) return true;
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes('"code":500') || msg.includes('"status":"INTERNAL"');
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const timeoutErr = new Error(`${label} timed out after ${Math.round(timeoutMs / 1000)}s`);
          (timeoutErr as Error & { status?: number }).status = 504;
          reject(timeoutErr);
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function formatFriendlyGeminiError(err: unknown, fallbackMessage: string): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string; code?: number } };
    if (parsed?.error?.message) {
      return parsed.error.message;
    }
  } catch {
    // not raw JSON
  }
  return raw || fallbackMessage;
}

export interface SafeGeminiErrorDetails {
  httpStatus: number | null;
  errorStatus: string | null;
  errorMessage: string;
}

export function sanitizeGeminiErrorForLog(err: unknown): SafeGeminiErrorDetails {
  const rawStatus =
    err && typeof err === 'object' && typeof (err as { status?: unknown }).status === 'number'
      ? (err as { status: number }).status
      : null;

  const rawMsg = err instanceof Error ? err.message : String(err || 'Unknown error');
  let parsedCode: number | null = rawStatus;
  let parsedStatus: string | null = null;
  let parsedMessage = rawMsg;

  try {
    const parsed = JSON.parse(rawMsg) as {
      error?: { code?: number; status?: string; message?: string };
    };
    if (parsed?.error) {
      if (typeof parsed.error.code === 'number') parsedCode = parsed.error.code;
      if (typeof parsed.error.status === 'string') parsedStatus = parsed.error.status;
      if (typeof parsed.error.message === 'string') parsedMessage = parsed.error.message;
    }
  } catch {
    // plain text error
  }

  const redactedMessage = parsedMessage
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/([?&]key=)[^&\s]+/gi, '$1[REDACTED]')
    .slice(0, 320);

  return {
    httpStatus: parsedCode,
    errorStatus: parsedStatus,
    errorMessage: redactedMessage,
  };
}

const GEMINI_REQUEST_TIMEOUT_MS = 45000;

export async function generateContentWithModelFallback(
  ai: GoogleGenAI,
  params: Omit<GenerateContentParameters, 'model'>,
  context?: { feature?: string },
) {
  const models = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite', 'gemini-4-neon'] as const;
  const feature = context?.feature || 'gemini';
  let lastErr: unknown;
  for (let i = 0; i < models.length; i += 1) {
    const model = models[i];
    const startedAt = Date.now();
    try {
      const config =
        model === 'gemini-3.1-flash-lite'
          ? {
              ...params.config,
              thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
              maxOutputTokens: 8192,
            }
          : params.config;
      const result = await withTimeout(
        ai.models.generateContent({
          ...params,
          config,
          model,
        }),
        GEMINI_REQUEST_TIMEOUT_MS,
        `Gemini ${feature} (${model})`,
      );
      console.info(
        JSON.stringify({
          event: 'gemini_request',
          feature,
          model,
          status: 'success',
          durationMs: Date.now() - startedAt,
        }),
      );
      return result;
    } catch (err) {
      lastErr = err;
      const safeErr = sanitizeGeminiErrorForLog(err);
      const willFallback =
        (isQuotaOrRateLimitError(err) ||
          isTransientModelUnavailableError(err) ||
          isServerInternalError(err) ||
          isModelNotFoundError(err)) &&
        i < models.length - 1;
      console.error(
        JSON.stringify({
          event: 'gemini_request',
          feature,
          model,
          status: willFallback ? 'fallback_retry' : 'error',
          httpStatus: safeErr.httpStatus,
          errorStatus: safeErr.errorStatus,
          errorMessage: safeErr.errorMessage,
          durationMs: Date.now() - startedAt,
        }),
      );
      if (willFallback) {
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

export function safeParseJson<T>(rawText: string): T {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch (err) {
    console.error('safeParseJson failed. length=', cleaned.length);
    throw err;
  }
}

function toSafeNumber(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
    return Math.round(val);
  }
  return 0;
}

function normalizeSlot(
  slot: RawSlot | undefined,
  fallbackRange: string,
  fallbackDest: string,
  currency: CurrencyCode,
): TimeSlotActivity {
  const cost = toSafeNumber(slot?.estimatedCost);
  return {
    timeRange: (slot?.timeRange || fallbackRange).trim().slice(0, 48),
    title: (slot?.title || 'Local Exploration').trim().slice(0, 120),
    description: (slot?.description || `Explore key highlights in ${fallbackDest}.`)
      .trim()
      .slice(0, 320),
    location: (slot?.location || fallbackDest).trim().slice(0, 120),
    estimatedCost: cost,
    ...(currency === 'INR' ? { estimatedCostInr: cost } : {}),
  };
}

function normalizeGeneratedTrip(
  raw: RawUnifiedTripJson,
  input: TripGenerationRequest,
  numDays: number,
  resolved: {
    origin: string;
    destination: string;
    endingLocation?: string;
    correctionNote?: string;
  },
): GeneratedTripPlan {
  if (!Array.isArray(raw.days) || raw.days.length === 0) {
    throw new Error('AI returned an itinerary without daily schedules.');
  }

  const destLabel = resolved.destination;
  const currency = input.currency;

  const days: DayItinerary[] = raw.days.slice(0, numDays).map((day, idx) => {
    const dayNum =
      typeof day.dayNumber === 'number' && day.dayNumber > 0 ? Math.round(day.dayNumber) : idx + 1;
    const morning = normalizeSlot(day.morning, '08:30 AM – 12:00 PM', destLabel, currency);
    const afternoon = normalizeSlot(day.afternoon, '01:30 PM – 05:00 PM', destLabel, currency);
    const evening = normalizeSlot(day.evening, '06:30 PM – 09:30 PM', destLabel, currency);

    const attractions: AttractionDetail[] = Array.isArray(day.attractions)
      ? day.attractions
          .filter((a) => a && typeof a.name === 'string' && a.name.trim())
          .slice(0, 4)
          .map((a) => ({
            name: String(a.name).trim().slice(0, 100),
            description: String(a.description || '').trim().slice(0, 220),
            location: String(a.location || destLabel).trim().slice(0, 100),
          }))
      : [];

    const suggestedRestaurants: RestaurantSuggestion[] = Array.isArray(day.suggestedRestaurants)
      ? day.suggestedRestaurants
          .filter((r) => r && typeof r.name === 'string' && r.name.trim())
          .slice(0, 4)
          .map((r) => {
            const perPerson = toSafeNumber(r.estimatedCostPerPerson);
            return {
              name: String(r.name).trim().slice(0, 100),
              cuisine: String(r.cuisine || 'Local & Regional').trim().slice(0, 60),
              area: String(r.area || destLabel).trim().slice(0, 80),
              estimatedCostPerPerson: perPerson,
              ...(currency === 'INR' ? { estimatedCostPerPersonInr: perPerson } : {}),
            };
          })
      : [];

    const activities: ActivityItem[] = [
      {
        time: morning.timeRange,
        title: morning.title,
        description: morning.description,
        estimatedCost: morning.estimatedCost,
        category: 'sightseeing',
        location: morning.location,
      },
      {
        time: afternoon.timeRange,
        title: afternoon.title,
        description: afternoon.description,
        estimatedCost: afternoon.estimatedCost,
        category: 'leisure',
        location: afternoon.location,
      },
      {
        time: evening.timeRange,
        title: evening.title,
        description: evening.description,
        estimatedCost: evening.estimatedCost,
        category: 'food',
        location: evening.location,
      },
    ];

    const dayCostEstimate =
      morning.estimatedCost + afternoon.estimatedCost + evening.estimatedCost;

    const firstRestaurant = suggestedRestaurants[0];
    const foodSuggestion = firstRestaurant
      ? `${firstRestaurant.name} (${firstRestaurant.cuisine}, ~${formatWholeCurrency(firstRestaurant.estimatedCostPerPerson, currency)}/person in ${firstRestaurant.area})`
      : `Local ${destLabel} regional dining`;

    return {
      dayNumber: dayNum,
      title: (day.title || `Day ${dayNum} in ${destLabel}`).trim().slice(0, 120),
      morning,
      afternoon,
      evening,
      attractions,
      suggestedRestaurants,
      activities,
      foodSuggestion,
      transportTip: (
        day.dayTransportTip || `Use local public transit or pre-arranged rides suited for ${destLabel}.`
      )
        .trim()
        .slice(0, 220),
      dayCostEstimate,
    };
  });

  const transportationRecommendations = Array.isArray(raw.transportationRecommendations)
    ? raw.transportationRecommendations
        .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        .slice(0, 5)
        .map((t) => t.trim().slice(0, 220))
    : [
        `Plan ${input.transportationPreference} connectivity between ${resolved.origin} and ${destLabel}.`,
      ];

  const accommodationSuggestions: AccommodationSuggestion[] = Array.isArray(
    raw.accommodationSuggestions,
  )
    ? raw.accommodationSuggestions
        .filter((a) => a && typeof a.name === 'string' && a.name.trim())
        .slice(0, 4)
        .map((a) => {
          const perNight = toSafeNumber(a.estimatedPerNight);
          return {
            name: String(a.name).trim().slice(0, 100),
            area: String(a.area || destLabel).trim().slice(0, 80),
            tier: String(a.tier || input.travelCategory).trim().slice(0, 40),
            estimatedPerNight: perNight,
            ...(currency === 'INR' ? { estimatedPerNightInr: perNight } : {}),
            notes: String(a.notes || '').trim().slice(0, 180),
          };
        })
    : [];

  const travelTips = Array.isArray(raw.travelTips)
    ? raw.travelTips
        .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        .slice(0, 6)
        .map((t) => t.trim().slice(0, 200))
    : [];

  const budgetBreakdown = reconcileTripBudget(
    raw.estimatedExpenses || {},
    input.budget,
    input.travelers,
    currency,
  );

  const accommodationSummary =
    accommodationSuggestions.length > 0
      ? accommodationSuggestions
          .map(
            (a) =>
              `${a.name} (${a.area}, ~${formatWholeCurrency(a.estimatedPerNight, currency)}/night est.)`,
          )
          .slice(0, 2)
          .join(' · ')
      : `Stay centrally in ${destLabel} close to primary transit and attractions.`;

  const transportSummary = transportationRecommendations.slice(0, 2).join(' ');

  return {
    title: (raw.title || `${destLabel} ${numDays}-Day ${input.travelCategory} Itinerary`)
      .trim()
      .slice(0, 140),
    resolvedOrigin: resolved.origin,
    resolvedDestination: destLabel,
    ...(resolved.endingLocation ? { resolvedEndingLocation: resolved.endingLocation } : {}),
    ...(resolved.correctionNote ? { correctionNote: resolved.correctionNote } : {}),
    currency,
    tripSummary: (
      raw.tripSummary ||
      `${numDays}-day ${input.travelCategory.toLowerCase()} trip from ${resolved.origin} to ${destLabel} for ${input.travelers} travelers.`
    )
      .trim()
      .slice(0, 500),
    destinationOverview: (
      raw.destinationOverview ||
      `${destLabel} offers tailored experiences across your selected travel interests.`
    )
      .trim()
      .slice(0, 500),
    accommodationSummary: accommodationSummary.slice(0, 550),
    transportSummary: transportSummary.slice(0, 550),
    transportationRecommendations,
    accommodationSuggestions,
    travelTips,
    budgetBreakdown,
    days,
  };
}

export async function generatePersonalizedTripItinerary(
  ai: GoogleGenAI,
  input: TripGenerationRequest,
): Promise<TripGenerationOutcome> {
  const rawDays =
    Math.round(
      (new Date(input.endDate).getTime() - new Date(input.startDate).getTime()) /
        (1000 * 60 * 60 * 24),
    ) + 1;
  const numDays = Math.max(1, Math.min(14, rawDays));

  const interestSummary =
    input.interests.length > 0
      ? input.interests.join(', ')
      : 'Local landmarks, authentic cuisine, and scenic exploration';

  const routeLine = input.endingLocation
    ? `Route: Start in "${input.origin}", visit "${input.destination}", and end in "${input.endingLocation}" on Day ${numDays}.`
    : `Route: Start in "${input.origin}", visit "${input.destination}", and return toward "${input.origin}" on Day ${numDays}.`;

  const prompt = [
    `Validate the locations and build a personalized ${numDays}-day travel plan.`,
    routeLine,
    `Travel dates: ${input.startDate} to ${input.endDate} (${numDays} days).`,
    `Travelers: ${input.travelers}.`,
    `Target group budget: ${input.budget} ${input.currency} (provide ALL monetary figures as realistic integer estimates in ${input.currency} for the whole group unless explicitly per-person/per-night).`,
    `Travel category / style: ${input.travelCategory}.`,
    `Transportation preference: ${input.transportationPreference}.`,
    `Selected interests: ${interestSummary}.`,
    input.travelNotes ? `Additional traveler preferences: ${input.travelNotes}.` : '',
    ``,
    `STEP 1 — LOCATION VALIDATION RULES:`,
    `- Recognize Indian cities, hill stations, states, heritage towns, and offbeat places (e.g., Goa, Mysuru, Manali, Ooty, Coorg, Hampi, Spiti, Ziro), international cities and countries (e.g., Dubai, Kyoto, Switzerland, Vietnam, Iceland), less-known places, and multi-city routes (e.g., "Mysuru and Coorg", "Paris to Nice").`,
    `- Minor misspellings (e.g., "Manalee" -> "Manali", "Dubia" -> "Dubai", "Banglore" -> "Bengaluru", "Mysore" -> "Mysuru", "Ooti" -> "Ooty"): set locationStatus="corrected", normalize resolvedOrigin/resolvedDestination, set a brief correctionNote, AND generate the complete itinerary below.`,
    `- Genuinely ambiguous place names with no context (ONLY cases like "Georgia" [country vs US state], "Cambridge" [UK vs MA], "Springfield", "Portland", "Victoria", "San Jose"): set locationStatus="needs_clarification", set clarificationQuestion, provide 2-4 specific clarificationOptions, and leave days empty.`,
    `- Fictional, gibberish, or unidentifiable locations (e.g., "Xyzqwertyland", "Hogwarts"): set locationStatus="invalid", set a helpful validationError, and leave days empty.`,
    `- Well-known destinations like Goa, Mysuru, Manali, Dubai, Ooty, Bengaluru, Jaipur, Tokyo, Paris are unambiguous: set locationStatus="valid" and generate the complete itinerary.`,
    ``,
    `STEP 2 — ITINERARY RULES (whenever locationStatus is "valid" or "corrected"):`,
    `- Every attraction, neighborhood, restaurant, stay suggestion, and transit tip MUST genuinely belong to the resolved destination (never borrow attractions or cities from unrelated destinations).`,
    `- If multi-city or country-wide, sequence cities logically across the ${numDays} days.`,
    `- For "invalid" or "needs_clarification" ONLY, set title="", tripSummary="", destinationOverview="", transportationRecommendations=[], accommodationSuggestions=[], travelTips=[], days=[], and estimatedExpenses all 0s.`,
    `- Whenever locationStatus is "valid" or "corrected", you MUST populate EVERY itinerary field: title (max 10 words), tripSummary (2 concise sentences), destinationOverview (2 concise sentences including typical seasonal weather for ${input.startDate}), transportationRecommendations (2-3 items honoring ${input.transportationPreference}), accommodationSuggestions (2-3 items with estimatedPerNight in ${input.currency}), estimatedExpenses (5 integer group categories in ${input.currency}), travelTips (3-4 practical tips), and days (EXACTLY ${numDays} complete day objects — never return an empty days array).`,
    `- Keep all costs as realistic planning estimates in ${input.currency}; NEVER invent confirmed live hotel rates, real-time seat/ticket availability, or guaranteed opening hours.`,
  ]
    .filter(Boolean)
    .join('\n');

  const slotSchema = {
    type: Type.OBJECT,
    required: ['timeRange', 'title', 'description', 'location', 'estimatedCost'],
    properties: {
      timeRange: { type: Type.STRING, description: 'Typical time window e.g. 08:30 AM – 12:00 PM' },
      title: { type: Type.STRING },
      description: { type: Type.STRING, description: '1-2 concise practical sentences' },
      location: { type: Type.STRING, description: 'Specific neighborhood, landmark, or zone' },
      estimatedCost: {
        type: Type.INTEGER,
        description: `Estimated group cost in ${input.currency} (0 if free)`,
      },
    },
  };

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await generateContentWithModelFallback(
        ai,
        {
          contents: prompt,
          config: {
            systemInstruction: `You are TRAVELGURU AI, an expert global travel planner and geographic validator. Always return strictly valid JSON matching the schema. When locationStatus is "valid" or "corrected", serialize all ${numDays} days crisply with 1-2 sentence descriptions and realistic integer cost estimates in ${input.currency}.`,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              required: [
                'locationStatus',
                'resolvedOrigin',
                'resolvedDestination',
                'title',
                'tripSummary',
                'destinationOverview',
                'transportationRecommendations',
                'accommodationSuggestions',
                'estimatedExpenses',
                'travelTips',
                'days',
              ],
              properties: {
                locationStatus: {
                  type: Type.STRING,
                  description: 'One of: valid, corrected, needs_clarification, invalid',
                },
                resolvedOrigin: { type: Type.STRING },
                resolvedDestination: { type: Type.STRING },
                resolvedEndingLocation: { type: Type.STRING },
                correctionNote: { type: Type.STRING },
                clarificationQuestion: { type: Type.STRING },
                clarificationOptions: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                validationError: { type: Type.STRING },
                title: { type: Type.STRING },
                tripSummary: { type: Type.STRING },
                destinationOverview: { type: Type.STRING },
                transportationRecommendations: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                accommodationSuggestions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    required: ['name', 'area', 'tier', 'estimatedPerNight', 'notes'],
                    properties: {
                      name: { type: Type.STRING },
                      area: { type: Type.STRING },
                      tier: { type: Type.STRING },
                      estimatedPerNight: { type: Type.INTEGER },
                      notes: { type: Type.STRING },
                    },
                  },
                },
                estimatedExpenses: {
                  type: Type.OBJECT,
                  required: ['transportation', 'accommodation', 'food', 'activities', 'miscellaneous'],
                  properties: {
                    transportation: { type: Type.INTEGER },
                    accommodation: { type: Type.INTEGER },
                    food: { type: Type.INTEGER },
                    activities: { type: Type.INTEGER },
                    miscellaneous: { type: Type.INTEGER },
                  },
                },
                travelTips: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                days: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    required: [
                      'dayNumber',
                      'title',
                      'morning',
                      'afternoon',
                      'evening',
                      'attractions',
                      'suggestedRestaurants',
                      'dayTransportTip',
                    ],
                    properties: {
                      dayNumber: { type: Type.INTEGER },
                      title: { type: Type.STRING },
                      morning: slotSchema,
                      afternoon: slotSchema,
                      evening: slotSchema,
                      attractions: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          required: ['name', 'description', 'location'],
                          properties: {
                            name: { type: Type.STRING },
                            description: { type: Type.STRING },
                            location: { type: Type.STRING },
                          },
                        },
                      },
                      suggestedRestaurants: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          required: ['name', 'cuisine', 'area', 'estimatedCostPerPerson'],
                          properties: {
                            name: { type: Type.STRING },
                            cuisine: { type: Type.STRING },
                            area: { type: Type.STRING },
                            estimatedCostPerPerson: { type: Type.INTEGER },
                          },
                        },
                      },
                      dayTransportTip: { type: Type.STRING },
                    },
                  },
                },
              },
            },
          },
        },
        { feature: 'plan-trip' },
      );

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        throw new Error('Empty response received from Gemini AI.');
      }

      const parsed = safeParseJson<RawUnifiedTripJson>(rawText);
      const status = parsed.locationStatus || 'valid';

      if (status === 'invalid') {
        return {
          kind: 'invalid_destination',
          error:
            parsed.validationError?.trim() ||
            `We could not identify "${input.destination}" as a valid travel destination. Please check the spelling or add a city, region, or country.`,
        };
      }

      if (
        status === 'needs_clarification' &&
        Array.isArray(parsed.clarificationOptions) &&
        parsed.clarificationOptions.length > 0
      ) {
        return {
          kind: 'needs_clarification',
          clarificationQuestion:
            parsed.clarificationQuestion?.trim() ||
            `"${input.destination}" matches multiple places. Which destination did you mean?`,
          clarificationOptions: parsed.clarificationOptions
            .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
            .slice(0, 5),
        };
      }

      const resolvedOrigin = (parsed.resolvedOrigin || input.origin).trim();
      const resolvedDestination = (parsed.resolvedDestination || input.destination).trim();
      const rawEnding = (parsed.resolvedEndingLocation || input.endingLocation || '').trim();
      const resolvedEnding =
        rawEnding && rawEnding.toLowerCase() !== resolvedOrigin.toLowerCase()
          ? rawEnding
          : undefined;
      const correctionNote =
        parsed.correctionNote?.trim() ||
        (status === 'corrected' ||
        resolvedDestination.toLowerCase() !== input.destination.trim().toLowerCase()
          ? `Interpreted "${input.destination.trim()}" as "${resolvedDestination}".`
          : undefined);

      const plan = normalizeGeneratedTrip(parsed, input, numDays, {
        origin: resolvedOrigin,
        destination: resolvedDestination,
        endingLocation: resolvedEnding,
        correctionNote,
      });

      return { kind: 'itinerary', plan };
    } catch (err) {
      lastError = err;
      if (isQuotaOrRateLimitError(err) || isPermissionOrKeyError(err)) {
        break;
      }
      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Unable to generate structured trip itinerary.');
}
