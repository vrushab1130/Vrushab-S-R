import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { createServer as createViteServer } from 'vite';
import {
  formatFriendlyGeminiError,
  generateContentWithModelFallback,
  generatePersonalizedTripItinerary,
  isModelNotFoundError,
  isPermissionOrKeyError,
  isQuotaOrRateLimitError,
  isRequestTimeoutError,
  safeParseJson,
  sanitizeGeminiErrorForLog,
} from './src/services/tripPlannerService';
import { generateTouristAssistantReply } from './src/services/touristAssistantService';
import { generateBookingRecommendations } from './src/services/bookingAssistantService';
import {
  generateSafetyAssistantAnswer,
  generateSafetyBrief,
} from './src/services/safetyAssistantService';
import { evaluatePartnerCompatibilityWithAi } from './src/services/partnerMatchingService';
import type {
  AssistantLanguage,
  AssistantToolMode,
  BookingCategory,
  BookingSearchParams,
  CurrencyCode,
  PartnerPreferredGroupSize,
  TransportationPreference,
  TravelCategory,
  TravelPartnerProfile,
  TravelStyle,
} from './src/types/travel';
import type { ChatTripContextPayload } from './src/utils/assistant';
import { validateBookingSearchInput } from './src/utils/booking';
import { validateTripForm } from './src/utils/validation';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Initialize Firebase Admin solely for verifyIdToken (requires no IAM)
let firebaseAdminReady = false;
try {
  const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as { projectId?: string };
    if (raw.projectId && raw.projectId !== 'remixed-project-id') {
      if (getApps().length === 0) {
        initializeApp({ projectId: raw.projectId });
      } else {
        getApp();
      }
      firebaseAdminReady = true;
    }
  }
} catch (err) {
  console.warn('Firebase Admin token verifier skipped initialization:', err);
}

const VALID_TRAVEL_CATEGORIES: TravelCategory[] = [
  'Adventure',
  'Relaxation',
  'Family',
  'Friends',
  'Solo',
  'Cultural',
];

const VALID_TRANSPORT_PREFS: TransportationPreference[] = [
  'Train / Rail',
  'Flight',
  'Bus / Coach',
  'Car / Road Trip',
  'Mixed / Best Value',
];

const VALID_CURRENCIES: CurrencyCode[] = ['INR', 'USD', 'EUR', 'GBP', 'JPY'];

const VALID_ASSISTANT_LANGUAGES: AssistantLanguage[] = [
  'English',
  'Kannada',
  'Hindi',
  'Tamil',
  'Telugu',
];

const VALID_TOOL_MODES: AssistantToolMode[] = [
  'general',
  'packing',
  'budget',
  'cultural',
  'preparation',
  'food',
];

const VALID_BOOKING_CATEGORIES: BookingCategory[] = [
  'flights',
  'hotels',
  'trains',
  'buses',
  'activities',
  'local_transport',
];

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: 45000,
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function resolveCallerIdentity(req: Request): Promise<{ uid: string | null; verified: boolean }> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ') || !firebaseAdminReady) {
    return { uid: null, verified: false };
  }
  const token = authHeader.slice(7).trim();
  if (!token) return { uid: null, verified: false };
  try {
    const decoded = await getAuth().verifyIdToken(token);
    return { uid: decoded.uid, verified: Boolean(decoded.email_verified) };
  } catch {
    return { uid: null, verified: false };
  }
}

// Simple in-memory rate limit per IP (30 AI requests per 10 min) with bounded pruning
const rateBuckets: Map<string, { count: number; resetAt: number }> = new Map();
function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  if (rateBuckets.size > 2000) {
    for (const [key, entry] of rateBuckets.entries()) {
      if (now > entry.resetAt) {
        rateBuckets.delete(key);
      }
    }
    if (rateBuckets.size > 2000) {
      const oldestKey = rateBuckets.keys().next().value;
      if (oldestKey) rateBuckets.delete(oldestKey);
    }
  }
  const bucket = rateBuckets.get(ip);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(ip, { count: 1, resetAt: now + 10 * 60 * 1000 });
    return true;
  }
  if (bucket.count >= 30) {
    return false;
  }
  bucket.count += 1;
  return true;
}

function sendGeminiErrorResponse(
  res: Response,
  err: unknown,
  prefix: string,
  fallbackMessage: string,
): void {
  if (isPermissionOrKeyError(err)) {
    res.status(403).json({
      error: `${formatFriendlyGeminiError(err, 'Gemini API access denied.')} Please check or select a billing-enabled GEMINI_API_KEY in Settings > Secrets.`,
    });
    return;
  }
  if (isQuotaOrRateLimitError(err)) {
    res.status(429).json({
      error:
        'Gemini AI rate/quota limit reached on the current API key. Please retry shortly or select a billing-enabled key in Settings > Secrets.',
    });
    return;
  }
  if (isModelNotFoundError(err)) {
    res.status(404).json({
      error: `${prefix}: ${formatFriendlyGeminiError(err, 'Configured Gemini model was not found.')}`,
    });
    return;
  }
  if (isRequestTimeoutError(err)) {
    res.status(504).json({
      error: `${prefix}: Gemini AI request timed out. Please retry in a moment.`,
    });
    return;
  }
  const message = formatFriendlyGeminiError(err, fallbackMessage);
  res.status(502).json({ error: `${prefix}: ${message}` });
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

    const origin = req.headers.origin;
    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    const key = process.env.GEMINI_API_KEY;
    const mapsKey = process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY;
    res.json({
      status: 'ok',
      geminiConfigured: Boolean(key && key !== 'MY_GEMINI_API_KEY'),
      mapsConfigured: Boolean(mapsKey && mapsKey.length > 5),
    });
  });

  app.get('/api/maps/geocode', async (req: Request, res: Response) => {
    const address = typeof req.query.address === 'string' ? req.query.address.trim().slice(0, 160) : '';
    const hasLatLng = typeof req.query.lat === 'string' && typeof req.query.lng === 'string';
    const lat = hasLatLng ? Number(req.query.lat) : NaN;
    const lng = hasLatLng ? Number(req.query.lng) : NaN;
    const isReverseLookup =
      hasLatLng &&
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180;

    if (!isReverseLookup && (!address || address.length < 2)) {
      res.status(400).json({
        error: 'Please enter a valid destination/address or provide valid lat & lng coordinates.',
      });
      return;
    }

    const mapsKey = process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY;
    if (!mapsKey || mapsKey.length < 6) {
      res.status(503).json({
        code: 'MISSING_KEY',
        error: 'Google Maps API key is not configured on the server.',
      });
      return;
    }

    const displayLabel = isReverseLookup
      ? `${lat.toFixed(4)}, ${lng.toFixed(4)}`
      : address;

    try {
      const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
      if (isReverseLookup) {
        url.searchParams.set('latlng', `${lat},${lng}`);
      } else {
        url.searchParams.set('address', address);
      }
      url.searchParams.set('language', 'en');
      url.searchParams.set('key', mapsKey);

      const upstream = await fetch(url.toString(), {
        signal: AbortSignal.timeout(10000),
      });
      if (!upstream.ok) {
        res.status(502).json({
          code: 'UPSTREAM_ERROR',
          error: `Geocoding upstream returned status ${upstream.status}.`,
        });
        return;
      }

      const data = (await upstream.json()) as {
        status?: string;
        error_message?: string;
        results?: Array<{
          formatted_address?: string;
          place_id?: string;
          types?: string[];
          geometry?: {
            location?: { lat: number; lng: number };
            viewport?: {
              northeast: { lat: number; lng: number };
              southwest: { lat: number; lng: number };
            };
          };
          address_components?: Array<{
            long_name: string;
            short_name: string;
            types: string[];
          }>;
        }>;
      };

      if (data.status === 'ZERO_RESULTS' || !data.results?.length) {
        res.json({
          result: null,
          code: 'ZERO_RESULTS',
          error: `No geographic match found for "${displayLabel}". Try a city, landmark, or region name.`,
        });
        return;
      }

      if (data.status === 'OVER_DAILY_LIMIT' || data.status === 'OVER_QUERY_LIMIT') {
        res.status(429).json({
          code: 'QUOTA_EXCEEDED',
          error: 'Google Maps Geocoding quota limit reached.',
        });
        return;
      }

      if (data.status === 'REQUEST_DENIED' || data.status === 'INVALID_REQUEST') {
        res.status(403).json({
          code: data.status,
          error: data.error_message || 'Geocoding REST request denied for this key configuration.',
        });
        return;
      }

      if (data.status !== 'OK') {
        res.status(502).json({
          code: data.status || 'UNKNOWN_ERROR',
          error: data.error_message || 'Unable to geocode that destination right now.',
        });
        return;
      }

      const top = data.results[0];
      const loc = top.geometry?.location;
      if (!loc || !Number.isFinite(loc.lat) || !Number.isFinite(loc.lng)) {
        res.json({
          result: null,
          code: 'ZERO_RESULTS',
          error: `Unable to resolve map coordinates for "${displayLabel}".`,
        });
        return;
      }

      const countryComp = top.address_components?.find((c) => c.types?.includes('country'));
      res.json({
        result: {
          formattedAddress: top.formatted_address || displayLabel,
          lat: loc.lat,
          lng: loc.lng,
          placeId: top.place_id || '',
          viewport: top.geometry?.viewport || null,
          country: countryComp?.long_name || '',
          types: top.types || [],
        },
      });
    } catch (err) {
      console.error('Geocoding proxy error:', err);
      res.status(502).json({
        code: 'NETWORK_ERROR',
        error: 'Network error while resolving destination coordinates.',
      });
    }
  });

  app.post('/api/ai/plan-trip', async (req: Request, res: Response) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(ip)) {
      res.status(429).json({ error: 'Rate limit reached. Please wait a few minutes and try again.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is not configured in environment secrets. Please set GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const body = req.body as {
      origin?: unknown;
      destination?: unknown;
      endingLocation?: unknown;
      startDate?: unknown;
      endDate?: unknown;
      travelers?: unknown;
      budget?: unknown;
      budgetInr?: unknown;
      currency?: unknown;
      travelCategory?: unknown;
      interests?: unknown;
      transportationPreference?: unknown;
      travelNotes?: unknown;
    };

    const origin = typeof body.origin === 'string' ? body.origin.trim().slice(0, 120) : '';
    const destination = typeof body.destination === 'string' ? body.destination.trim().slice(0, 120) : '';
    const endingLocation =
      typeof body.endingLocation === 'string' && body.endingLocation.trim()
        ? body.endingLocation.trim().slice(0, 120)
        : undefined;
    const startDate = typeof body.startDate === 'string' ? body.startDate.trim().slice(0, 32) : '';
    const endDate = typeof body.endDate === 'string' ? body.endDate.trim().slice(0, 32) : '';
    const travelers = typeof body.travelers === 'number' ? Math.round(body.travelers) : NaN;
    const rawBudget = typeof body.budget === 'number' ? body.budget : body.budgetInr;
    const budget = typeof rawBudget === 'number' ? Math.round(rawBudget) : NaN;
    const currency: CurrencyCode =
      typeof body.currency === 'string' && VALID_CURRENCIES.includes(body.currency as CurrencyCode)
        ? (body.currency as CurrencyCode)
        : 'INR';
    const travelCategory: TravelCategory =
      typeof body.travelCategory === 'string' &&
      VALID_TRAVEL_CATEGORIES.includes(body.travelCategory as TravelCategory)
        ? (body.travelCategory as TravelCategory)
        : 'Adventure';
    const transportationPreference: TransportationPreference =
      typeof body.transportationPreference === 'string' &&
      VALID_TRANSPORT_PREFS.includes(body.transportationPreference as TransportationPreference)
        ? (body.transportationPreference as TransportationPreference)
        : 'Mixed / Best Value';
    const interests = Array.isArray(body.interests)
      ? body.interests
          .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
          .map((x) => x.trim().slice(0, 48))
          .slice(0, 12)
      : [];
    const travelNotes =
      typeof body.travelNotes === 'string' && body.travelNotes.trim()
        ? body.travelNotes.trim().slice(0, 240)
        : undefined;

    const validation = validateTripForm({
      origin,
      destination,
      endingLocation,
      startDate,
      endDate,
      travelers,
      budget,
      currency,
      travelCategory,
      transportationPreference,
      interests: interests.length > 0 ? interests : undefined,
    });
    if (!validation.valid) {
      res.status(400).json({ error: validation.error || 'Invalid trip parameters.' });
      return;
    }

    await resolveCallerIdentity(req);

    try {
      const outcome = await generatePersonalizedTripItinerary(ai, {
        origin,
        destination,
        endingLocation,
        startDate,
        endDate,
        travelers,
        budget,
        currency,
        travelCategory,
        interests,
        transportationPreference,
        travelNotes,
      });

      if (outcome.kind === 'needs_clarification') {
        console.info(JSON.stringify({ event: 'api_route', route: '/api/ai/plan-trip', status: 200, outcome: 'needs_clarification' }));
        res.json({
          needsClarification: true,
          clarificationQuestion: outcome.clarificationQuestion,
          clarificationOptions: outcome.clarificationOptions,
        });
        return;
      }

      if (outcome.kind === 'invalid_destination') {
        console.info(JSON.stringify({ event: 'api_route', route: '/api/ai/plan-trip', status: 422, outcome: 'invalid_destination' }));
        res.status(422).json({ error: outcome.error });
        return;
      }

      console.info(JSON.stringify({ event: 'api_route', route: '/api/ai/plan-trip', status: 200, outcome: 'itinerary' }));
      res.json({ itinerary: outcome.plan });
    } catch (err) {
      const safeErr = sanitizeGeminiErrorForLog(err);
      console.error(JSON.stringify({ event: 'api_route', route: '/api/ai/plan-trip', status: 'error', ...safeErr }));
      sendGeminiErrorResponse(
        res,
        err,
        'AI itinerary generation failed',
        'Failed to generate trip itinerary.',
      );
    }
  });

  app.post('/api/ai/chat', async (req: Request, res: Response) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(ip)) {
      res.status(429).json({ error: 'Rate limit reached. Please wait a few minutes and try again.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is not configured in environment secrets. Please set GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const body = req.body as {
      destination?: unknown;
      message?: unknown;
      language?: unknown;
      toolMode?: unknown;
      history?: unknown;
      userPreferencesSummary?: unknown;
      tripContext?: unknown;
    };

    const destination =
      typeof body.destination === 'string' && body.destination.trim()
        ? body.destination.trim().slice(0, 140)
        : 'Global';
    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 1400) : '';
    const language: AssistantLanguage =
      typeof body.language === 'string' &&
      VALID_ASSISTANT_LANGUAGES.includes(body.language as AssistantLanguage)
        ? (body.language as AssistantLanguage)
        : 'English';
    const toolMode: AssistantToolMode =
      typeof body.toolMode === 'string' &&
      VALID_TOOL_MODES.includes(body.toolMode as AssistantToolMode)
        ? (body.toolMode as AssistantToolMode)
        : 'general';

    const history = Array.isArray(body.history)
      ? body.history
          .filter(
            (m): m is { role: 'user' | 'assistant'; content: string } =>
              Boolean(m) &&
              typeof m === 'object' &&
              ((m as { role?: unknown }).role === 'user' ||
                (m as { role?: unknown }).role === 'assistant') &&
              typeof (m as { content?: unknown }).content === 'string',
          )
          .slice(-12)
      : [];

    const userPreferencesSummary =
      typeof body.userPreferencesSummary === 'string'
        ? body.userPreferencesSummary.trim().slice(0, 400)
        : undefined;

    let tripContext: ChatTripContextPayload | null = null;
    if (body.tripContext && typeof body.tripContext === 'object') {
      const tc = body.tripContext as Record<string, unknown>;
      if (typeof tc.destination === 'string' && tc.destination.trim()) {
        tripContext = {
          id: typeof tc.id === 'string' ? tc.id.slice(0, 128) : 'linked_trip',
          title: typeof tc.title === 'string' ? tc.title.slice(0, 160) : 'Saved Trip',
          origin: typeof tc.origin === 'string' ? tc.origin.slice(0, 120) : '',
          destination: tc.destination.trim().slice(0, 140),
          startDate: typeof tc.startDate === 'string' ? tc.startDate.slice(0, 32) : '',
          endDate: typeof tc.endDate === 'string' ? tc.endDate.slice(0, 32) : '',
          daysCount:
            typeof tc.daysCount === 'number' && Number.isFinite(tc.daysCount)
              ? Math.max(1, Math.min(30, Math.round(tc.daysCount)))
              : 3,
          travelers:
            typeof tc.travelers === 'number' && Number.isFinite(tc.travelers)
              ? Math.max(1, Math.min(50, Math.round(tc.travelers)))
              : 2,
          budget:
            typeof tc.budget === 'number' && Number.isFinite(tc.budget)
              ? Math.max(0, Math.round(tc.budget))
              : 0,
          currency: typeof tc.currency === 'string' ? tc.currency.slice(0, 8) : 'INR',
          interests: Array.isArray(tc.interests)
            ? tc.interests
                .filter((x): x is string => typeof x === 'string')
                .map((x) => x.slice(0, 48))
                .slice(0, 12)
            : [],
          itinerarySummary:
            typeof tc.itinerarySummary === 'string' ? tc.itinerarySummary.slice(0, 1200) : '',
        };
      }
    }

    if (!message) {
      res.status(400).json({ error: 'Please enter a travel question.' });
      return;
    }

    await resolveCallerIdentity(req);

    try {
      const result = await generateTouristAssistantReply(ai, {
        message,
        destination,
        language,
        toolMode,
        history,
        userPreferencesSummary,
        tripContext,
      });
      console.info(JSON.stringify({ event: 'api_route', route: '/api/ai/chat', status: 200, outcome: 'reply' }));
      res.json(result);
    } catch (err) {
      const safeErr = sanitizeGeminiErrorForLog(err);
      console.error(JSON.stringify({ event: 'api_route', route: '/api/ai/chat', status: 'error', ...safeErr }));
      sendGeminiErrorResponse(
        res,
        err,
        'AI assistant temporarily unavailable',
        'Unable to reach Gemini right now. Please retry.',
      );
    }
  });

  app.post('/api/ai/predict-expenses', async (req: Request, res: Response) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(ip)) {
      res.status(429).json({ error: 'Rate limit reached. Please wait a few minutes and try again.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is not configured in environment secrets. Please set GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const body = req.body as {
      origin?: unknown;
      destination?: unknown;
      days?: unknown;
      travelers?: unknown;
      rooms?: unknown;
      currency?: unknown;
      availableBudget?: unknown;
      stayTier?: unknown;
      transportMode?: unknown;
      itinerarySummary?: unknown;
    };

    const origin = typeof body.origin === 'string' ? body.origin.trim().slice(0, 120) : '';
    const destination = typeof body.destination === 'string' ? body.destination.trim().slice(0, 120) : '';
    const days = typeof body.days === 'number' && Number.isFinite(body.days) ? Math.max(1, Math.min(60, Math.round(body.days))) : 3;
    const travelers =
      typeof body.travelers === 'number' && Number.isFinite(body.travelers)
        ? Math.max(1, Math.min(50, Math.round(body.travelers)))
        : 2;
    const rooms =
      typeof body.rooms === 'number' && Number.isFinite(body.rooms)
        ? Math.max(1, Math.min(50, Math.round(body.rooms)))
        : Math.max(1, Math.ceil(travelers / 2));
    const currency: CurrencyCode =
      typeof body.currency === 'string' && VALID_CURRENCIES.includes(body.currency as CurrencyCode)
        ? (body.currency as CurrencyCode)
        : 'INR';
    const availableBudget =
      typeof body.availableBudget === 'number' && Number.isFinite(body.availableBudget)
        ? Math.max(0, Math.round(body.availableBudget))
        : 0;
    const stayTier = typeof body.stayTier === 'string' ? body.stayTier.slice(0, 32) : 'moderate';
    const transportMode = typeof body.transportMode === 'string' ? body.transportMode.slice(0, 40) : 'bus_train';
    const itinerarySummary =
      typeof body.itinerarySummary === 'string' ? body.itinerarySummary.trim().slice(0, 1200) : '';

    if (!destination || destination.length < 2) {
      res.status(400).json({ error: 'Please enter a valid destination before running AI cost estimation.' });
      return;
    }

    await resolveCallerIdentity(req);

    try {
      const nights = Math.max(1, days - 1);
      const prompt = [
        `Estimate realistic total group travel expenses in ${currency} for a trip to ${destination}${origin ? ` starting from ${origin}` : ''}.`,
        `Trip details: ${days} days (${nights} night(s)), ${travelers} traveler(s), ${rooms} room(s) needed, stay tier "${stayTier}", transport mode "${transportMode}".`,
        availableBudget > 0 ? `Traveler available budget target: ${availableBudget} ${currency}. Provide realistic market-aligned estimates (do NOT inflate arbitrarily, and respect budget constraints when feasible).` : '',
        itinerarySummary ? `Imported itinerary context (do NOT double-count overlapping items):\n${itinerarySummary}` : '',
        'Return integer amounts in the requested currency across these 7 distinct categories:',
        '- transportation (round-trip intercity + local transit)',
        `- accommodation (${rooms} room(s) x ${nights} night(s))`,
        `- food (${travelers} travelers x ${days} days of meals)`,
        '- attractions (entry tickets, heritage sites, museums)',
        '- entertainment (activities, tours, water sports, shows)',
        '- shopping (souvenirs, local crafts)',
        '- misc (tips, SIM/data, small buffer)',
        'Do NOT claim live booking prices or exchange rates. Keep notes concise plain text.',
      ]
        .filter(Boolean)
        .join('\n');

      const response = await generateContentWithModelFallback(
        ai,
        {
          contents: prompt,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                transportation: { type: Type.INTEGER },
                accommodation: { type: Type.INTEGER },
                food: { type: Type.INTEGER },
                attractions: { type: Type.INTEGER },
                entertainment: { type: Type.INTEGER },
                shopping: { type: Type.INTEGER },
                misc: { type: Type.INTEGER },
                estimationNote: { type: Type.STRING },
              },
              required: [
                'transportation',
                'accommodation',
                'food',
                'attractions',
                'entertainment',
                'shopping',
                'misc',
                'estimationNote',
              ],
            },
          },
        },
        { feature: 'predict-expenses' },
      );

      const parsed = safeParseJson<Record<string, unknown>>((response.text ?? '{}').trim());
      const num = (v: unknown) =>
        typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : 0;

      console.info(JSON.stringify({ event: 'api_route', route: '/api/ai/predict-expenses', status: 200, outcome: 'predicted' }));
      res.json({
        categories: {
          transportation: num(parsed.transportation),
          accommodation: num(parsed.accommodation),
          food: num(parsed.food),
          attractions: num(parsed.attractions),
          entertainment: num(parsed.entertainment),
          shopping: num(parsed.shopping),
          misc: num(parsed.misc),
        },
        estimationNote:
          typeof parsed.estimationNote === 'string' && parsed.estimationNote.trim()
            ? parsed.estimationNote.trim().slice(0, 300)
            : `AI-generated destination cost estimate for ${destination} in ${currency}. Verify live prices before booking.`,
        isEstimateOnly: true,
      });
    } catch (err) {
      const safeErr = sanitizeGeminiErrorForLog(err);
      console.error(JSON.stringify({ event: 'api_route', route: '/api/ai/predict-expenses', status: 'error', ...safeErr }));
      sendGeminiErrorResponse(
        res,
        err,
        'Expense prediction failed',
        'Unable to estimate destination costs right now.',
      );
    }
  });

  app.post('/api/ai/budget-insights', async (req: Request, res: Response) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(ip)) {
      res.status(429).json({ error: 'Rate limit reached.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is not configured in environment secrets.',
      });
      return;
    }

    const body = req.body as {
      destination?: unknown;
      days?: unknown;
      travelers?: unknown;
      total?: unknown;
      availableBudget?: unknown;
      currency?: unknown;
      categoryBreakdown?: unknown;
      utilizationPercent?: unknown;
    };

    const destination =
      typeof body.destination === 'string' && body.destination.trim()
        ? body.destination.trim().slice(0, 120)
        : 'selected trip';
    const days =
      typeof body.days === 'number' && Number.isFinite(body.days)
        ? Math.max(1, Math.min(60, Math.round(body.days)))
        : 3;
    const travelers =
      typeof body.travelers === 'number' && Number.isFinite(body.travelers)
        ? Math.max(1, Math.min(50, Math.round(body.travelers)))
        : 2;
    const total =
      typeof body.total === 'number' && Number.isFinite(body.total)
        ? Math.max(0, Math.min(100000000, Math.round(body.total)))
        : 2000;
    const availableBudget =
      typeof body.availableBudget === 'number' && Number.isFinite(body.availableBudget)
        ? Math.max(0, Math.min(100000000, Math.round(body.availableBudget)))
        : total;
    const currency: CurrencyCode =
      typeof body.currency === 'string' && VALID_CURRENCIES.includes(body.currency as CurrencyCode)
        ? (body.currency as CurrencyCode)
        : 'INR';
    const utilizationPercent =
      typeof body.utilizationPercent === 'number' && Number.isFinite(body.utilizationPercent)
        ? Math.max(0, Math.min(10000, Math.round(body.utilizationPercent)))
        : 100;
    const breakdownText =
      body.categoryBreakdown && typeof body.categoryBreakdown === 'object'
        ? JSON.stringify(body.categoryBreakdown).slice(0, 400)
        : '';

    await resolveCallerIdentity(req);

    try {
      const prompt = [
        `Provide 4 practical, destination-specific cost-reduction recommendations for a ${days}-day trip to ${destination} for ${travelers} travelers.`,
        `Estimated spend: ${total} ${currency} vs Available budget: ${availableBudget} ${currency} (${utilizationPercent}% utilization).`,
        breakdownText ? `Category breakdown: ${breakdownText}` : '',
        'Cover: (1) Affordable accommodation alternatives, (2) Budget-friendly dining options, (3) Lower-cost transport choices, (4) Free or low-cost attractions.',
        'Do NOT invent confirmed live prices; clearly phrase savings as planning estimates.',
      ]
        .filter(Boolean)
        .join('\n');

      const response = await generateContentWithModelFallback(
        ai,
        {
          contents: prompt,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                tips: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      category: { type: Type.STRING },
                      title: { type: Type.STRING },
                      detail: { type: Type.STRING },
                      potentialSavingsNote: { type: Type.STRING },
                    },
                    required: ['category', 'title', 'detail', 'potentialSavingsNote'],
                  },
                },
              },
              required: ['tips'],
            },
          },
        },
        { feature: 'budget-insights' },
      );
      const parsed = safeParseJson<{
        tips?: { category?: string; title?: string; detail?: string; potentialSavingsNote?: string }[];
      }>((response.text ?? '{"tips":[]}').trim());
      const cleanTips = Array.isArray(parsed.tips)
        ? parsed.tips.slice(0, 6).map((t) => ({
            category: String(t.category || 'Savings').slice(0, 40),
            title: String(t.title || 'Budget Tip').slice(0, 90),
            detail: String(t.detail || '').slice(0, 260),
            potentialSavingsNote: String(t.potentialSavingsNote || 'Estimated savings').slice(0, 90),
          }))
        : [];
      console.info(JSON.stringify({ event: 'api_route', route: '/api/ai/budget-insights', status: 200, outcome: 'tips', count: cleanTips.length }));
      res.json({
        tips: cleanTips,
      });
    } catch (err) {
      const safeErr = sanitizeGeminiErrorForLog(err);
      console.error(JSON.stringify({ event: 'api_route', route: '/api/ai/budget-insights', status: 'error', ...safeErr }));
      sendGeminiErrorResponse(
        res,
        err,
        'AI budget insights failed',
        'Unable to fetch AI budget insights right now.',
      );
    }
  });

  app.post('/api/ai/booking-assist', async (req: Request, res: Response) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(ip)) {
      res.status(429).json({ error: 'Rate limit reached. Please wait a few minutes and try again.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Gemini API key is not configured in environment secrets. Please set GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const category: BookingCategory =
      typeof body.category === 'string' &&
      VALID_BOOKING_CATEGORIES.includes(body.category as BookingCategory)
        ? (body.category as BookingCategory)
        : 'flights';

    const currency: CurrencyCode =
      typeof body.currency === 'string' && VALID_CURRENCIES.includes(body.currency as CurrencyCode)
        ? (body.currency as CurrencyCode)
        : 'INR';

    const safeNumber = (v: unknown, fallback: number, min: number, max: number): number => {
      if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
      return Math.max(min, Math.min(max, Math.round(v)));
    };

    const searchParams: BookingSearchParams = {
      category,
      origin: typeof body.origin === 'string' ? body.origin.trim().slice(0, 120) : '',
      destination: typeof body.destination === 'string' ? body.destination.trim().slice(0, 120) : '',
      departureDate: typeof body.departureDate === 'string' ? body.departureDate.trim().slice(0, 32) : '',
      returnDate: typeof body.returnDate === 'string' ? body.returnDate.trim().slice(0, 32) : undefined,
      isRoundTrip: Boolean(body.isRoundTrip),
      travelers: safeNumber(body.travelers, 2, 1, 50),
      travelClass:
        typeof body.travelClass === 'string' ? body.travelClass.trim().slice(0, 80) : 'Standard',
      budgetMin:
        typeof body.budgetMin === 'number' && Number.isFinite(body.budgetMin)
          ? Math.max(0, Math.round(body.budgetMin))
          : undefined,
      budgetMax: safeNumber(body.budgetMax, 15000, 0, 10000000),
      currency,
      checkInDate: typeof body.checkInDate === 'string' ? body.checkInDate.trim().slice(0, 32) : undefined,
      checkOutDate:
        typeof body.checkOutDate === 'string' ? body.checkOutDate.trim().slice(0, 32) : undefined,
      rooms:
        typeof body.rooms === 'number' ? safeNumber(body.rooms, 1, 1, 20) : undefined,
      guests:
        typeof body.guests === 'number' ? safeNumber(body.guests, 2, 1, 50) : undefined,
      hotelBudget:
        typeof body.hotelBudget === 'number'
          ? safeNumber(body.hotelBudget, 0, 0, 10000000)
          : undefined,
      activityCategory:
        typeof body.activityCategory === 'string'
          ? body.activityCategory.trim().slice(0, 80)
          : undefined,
      preferredDate:
        typeof body.preferredDate === 'string' ? body.preferredDate.trim().slice(0, 32) : undefined,
      activityBudget:
        typeof body.activityBudget === 'number'
          ? safeNumber(body.activityBudget, 0, 0, 10000000)
          : undefined,
      linkedTripId:
        typeof body.linkedTripId === 'string' ? body.linkedTripId.trim().slice(0, 128) : undefined,
      linkedTripTitle:
        typeof body.linkedTripTitle === 'string'
          ? body.linkedTripTitle.trim().slice(0, 160)
          : undefined,
      itineraryContextSummary:
        typeof body.itineraryContextSummary === 'string'
          ? body.itineraryContextSummary.trim().slice(0, 900)
          : undefined,
    };

    const validation = validateBookingSearchInput(searchParams);
    if (!validation.valid) {
      res.status(400).json({ error: validation.error || 'Invalid booking search parameters.' });
      return;
    }

    await resolveCallerIdentity(req);

    try {
      const result = await generateBookingRecommendations(ai, searchParams);
      console.info(
        JSON.stringify({
          event: 'api_route',
          route: '/api/ai/booking-assist',
          status: 200,
          category,
          recommendationCount: result.recommendations.length,
        }),
      );
      res.json({ result });
    } catch (err) {
      const safeErr = sanitizeGeminiErrorForLog(err);
      console.error(
        JSON.stringify({
          event: 'api_route',
          route: '/api/ai/booking-assist',
          status: 'error',
          category,
          ...safeErr,
        }),
      );
      sendGeminiErrorResponse(
        res,
        err,
        'AI booking assistant failed',
        'Failed to generate booking recommendations.',
      );
    }
  });

  app.post('/api/ai/safety-brief', async (req: Request, res: Response) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(ip)) {
      res.status(429).json({ error: 'Rate limit reached. Please wait a few minutes and try again.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Gemini API key is not configured in environment secrets. Please set GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const destination =
      typeof body.destination === 'string' ? body.destination.trim().slice(0, 140) : '';
    const locationLabel =
      typeof body.locationLabel === 'string' && body.locationLabel.trim()
        ? body.locationLabel.trim().slice(0, 180)
        : undefined;
    const travelersContext =
      typeof body.travelersContext === 'string' && body.travelersContext.trim()
        ? body.travelersContext.trim().slice(0, 180)
        : undefined;

    if (destination.length < 2) {
      res.status(400).json({ error: 'Please provide a valid destination or area name for the safety brief.' });
      return;
    }

    await resolveCallerIdentity(req);

    try {
      const brief = await generateSafetyBrief(ai, {
        destination,
        locationLabel,
        travelersContext,
      });
      console.info(
        JSON.stringify({
          event: 'api_route',
          route: '/api/ai/safety-brief',
          status: 200,
          safetyScore: brief.safetyScore,
        }),
      );
      res.json({ brief });
    } catch (err) {
      const safeErr = sanitizeGeminiErrorForLog(err);
      console.error(
        JSON.stringify({
          event: 'api_route',
          route: '/api/ai/safety-brief',
          status: 'error',
          ...safeErr,
        }),
      );
      sendGeminiErrorResponse(
        res,
        err,
        'AI safety brief failed',
        'Unable to generate safety briefing.',
      );
    }
  });

  app.post('/api/ai/safety-assist', async (req: Request, res: Response) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(ip)) {
      res.status(429).json({ error: 'Rate limit reached. Please wait a few minutes and try again.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Gemini API key is not configured in environment secrets. Please set GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const destination =
      typeof body.destination === 'string' && body.destination.trim()
        ? body.destination.trim().slice(0, 140)
        : 'Current Travel Location';
    const question =
      typeof body.question === 'string' ? body.question.trim().slice(0, 600) : '';
    const locationLabel =
      typeof body.locationLabel === 'string' && body.locationLabel.trim()
        ? body.locationLabel.trim().slice(0, 180)
        : undefined;
    const history = Array.isArray(body.history)
      ? body.history
          .filter(
            (item): item is { role: 'user' | 'assistant'; content: string } =>
              Boolean(item) &&
              typeof item === 'object' &&
              ((item as { role?: unknown }).role === 'user' ||
                (item as { role?: unknown }).role === 'assistant') &&
              typeof (item as { content?: unknown }).content === 'string',
          )
          .slice(-6)
      : [];

    if (question.length < 3) {
      res.status(400).json({ error: 'Please enter a specific safety question (at least 3 characters).' });
      return;
    }

    await resolveCallerIdentity(req);

    try {
      const reply = await generateSafetyAssistantAnswer(ai, {
        destination,
        question,
        locationLabel,
        history,
      });
      console.info(
        JSON.stringify({
          event: 'api_route',
          route: '/api/ai/safety-assist',
          status: 200,
          stepsCount: reply.actionSteps.length,
        }),
      );
      res.json({ reply });
    } catch (err) {
      const safeErr = sanitizeGeminiErrorForLog(err);
      console.error(
        JSON.stringify({
          event: 'api_route',
          route: '/api/ai/safety-assist',
          status: 'error',
          ...safeErr,
        }),
      );
      sendGeminiErrorResponse(
        res,
        err,
        'AI safety assistant failed',
        'Unable to reach AI safety assistant right now.',
      );
    }
  });

  const VALID_TRAVEL_STYLES: TravelStyle[] = [
    'balanced',
    'luxury',
    'backpacker',
    'adventure',
    'cultural',
  ];
  const VALID_GROUP_SIZES: PartnerPreferredGroupSize[] = [
    'Solo Companion (2 total)',
    'Small Group (3-4)',
    'Medium Group (5-8)',
    'Flexible',
  ];

  const sanitizeIncomingPartnerProfile = (raw: unknown): TravelPartnerProfile | null => {
    if (!raw || typeof raw !== 'object') return null;
    const r = raw as Record<string, unknown>;
    const displayName =
      typeof r.displayName === 'string' ? r.displayName.trim().slice(0, 120) : '';
    const homeCity = typeof r.homeCity === 'string' ? r.homeCity.trim().slice(0, 120) : '';
    const preferredDestinations = Array.isArray(r.preferredDestinations)
      ? r.preferredDestinations
          .filter((d): d is string => typeof d === 'string' && d.trim().length > 0)
          .map((d) => d.trim().slice(0, 80))
          .slice(0, 12)
      : [];
    const travelInterests = Array.isArray(r.travelInterests)
      ? r.travelInterests
          .filter((i): i is string => typeof i === 'string' && i.trim().length > 0)
          .map((i) => i.trim().slice(0, 60))
          .slice(0, 15)
      : [];
    if (!displayName || !homeCity || preferredDestinations.length === 0 || travelInterests.length === 0) {
      return null;
    }

    const currency: CurrencyCode =
      typeof r.currency === 'string' && VALID_CURRENCIES.includes(r.currency as CurrencyCode)
        ? (r.currency as CurrencyCode)
        : 'USD';
    const preferredTravelStyle: TravelStyle =
      typeof r.preferredTravelStyle === 'string' &&
      VALID_TRAVEL_STYLES.includes(r.preferredTravelStyle as TravelStyle)
        ? (r.preferredTravelStyle as TravelStyle)
        : 'balanced';
    const preferredGroupSize: PartnerPreferredGroupSize =
      typeof r.preferredGroupSize === 'string' &&
      VALID_GROUP_SIZES.includes(r.preferredGroupSize as PartnerPreferredGroupSize)
        ? (r.preferredGroupSize as PartnerPreferredGroupSize)
        : 'Flexible';
    const budgetMin =
      typeof r.budgetMin === 'number' && Number.isFinite(r.budgetMin)
        ? Math.max(0, Math.round(r.budgetMin))
        : 0;
    const budgetMax =
      typeof r.budgetMax === 'number' && Number.isFinite(r.budgetMax)
        ? Math.max(budgetMin, Math.round(r.budgetMax))
        : Math.max(budgetMin, 1000);
    const languagesSpoken = Array.isArray(r.languagesSpoken)
      ? r.languagesSpoken
          .filter((l): l is string => typeof l === 'string' && l.trim().length > 0)
          .map((l) => l.trim().slice(0, 48))
          .slice(0, 12)
      : ['English'];

    return {
      id: typeof r.id === 'string' ? r.id.slice(0, 128) : 'partner_profile',
      userId: typeof r.userId === 'string' ? r.userId.slice(0, 128) : 'partner_user',
      displayName,
      homeCity,
      preferredDestinations,
      travelInterests,
      preferredTravelStyle,
      budgetMin,
      budgetMax,
      currency,
      preferredStartDate:
        typeof r.preferredStartDate === 'string' ? r.preferredStartDate.trim().slice(0, 32) : undefined,
      preferredEndDate:
        typeof r.preferredEndDate === 'string' ? r.preferredEndDate.trim().slice(0, 32) : undefined,
      preferredGroupSize,
      languagesSpoken: languagesSpoken.length > 0 ? languagesSpoken : ['English'],
      shortBio: typeof r.shortBio === 'string' ? r.shortBio.trim().slice(0, 600) : '',
      isDiscoverable: Boolean(r.isDiscoverable),
      isVerifiedProfile: Boolean(r.isVerifiedProfile),
      updatedAtIso:
        typeof r.updatedAtIso === 'string' ? r.updatedAtIso.slice(0, 40) : new Date().toISOString(),
    };
  };

  app.post('/api/ai/partner-match', async (req: Request, res: Response) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(ip)) {
      res.status(429).json({ error: 'Rate limit reached. Please wait a few minutes and try again.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Gemini API key is not configured in environment secrets. Please set GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const body = req.body as { viewerProfile?: unknown; targetProfile?: unknown };
    const viewerProfile = sanitizeIncomingPartnerProfile(body.viewerProfile);
    const targetProfile = sanitizeIncomingPartnerProfile(body.targetProfile);

    if (!viewerProfile || !targetProfile) {
      res.status(400).json({
        error:
          'Both viewerProfile and targetProfile with displayName, homeCity, preferredDestinations, and travelInterests are required.',
      });
      return;
    }

    await resolveCallerIdentity(req);

    try {
      const breakdown = await evaluatePartnerCompatibilityWithAi(ai, {
        viewerProfile,
        targetProfile,
      });
      console.info(
        JSON.stringify({
          event: 'api_route',
          route: '/api/ai/partner-match',
          status: 200,
          score: breakdown.compatibilityScore,
        }),
      );
      res.json({ breakdown });
    } catch (err) {
      const safeErr = sanitizeGeminiErrorForLog(err);
      console.error(
        JSON.stringify({
          event: 'api_route',
          route: '/api/ai/partner-match',
          status: 'error',
          ...safeErr,
        }),
      );
      sendGeminiErrorResponse(
        res,
        err,
        'AI compatibility matching failed',
        'Unable to evaluate travel partner compatibility right now.',
      );
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TRAVELGURU AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
