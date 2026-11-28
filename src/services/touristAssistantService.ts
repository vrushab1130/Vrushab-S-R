import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  AssistantLanguage,
  AssistantToolMode,
  DestinationCardItem,
  ItineraryRecommendationDraft,
} from '../types/travel';
import { getLanguageOption, type ChatTripContextPayload } from '../utils/assistant';
import {
  generateContentWithModelFallback,
  isPermissionOrKeyError,
  isQuotaOrRateLimitError,
} from './tripPlannerService';

export interface TouristChatHistoryItem {
  role: 'user' | 'assistant';
  content: string;
}

export interface TouristAssistantRequest {
  message: string;
  destination: string;
  language: AssistantLanguage;
  toolMode: AssistantToolMode;
  history: TouristChatHistoryItem[];
  userPreferencesSummary?: string;
  tripContext?: ChatTripContextPayload | null;
}

export interface TouristAssistantResponse {
  reply: string;
  detectedDestination: string;
  destinationCards: DestinationCardItem[];
  suggestedFollowUps: string[];
  itinerarySuggestion?: ItineraryRecommendationDraft;
  liveInfoNotice?: string;
}

interface RawAssistantJson {
  reply?: unknown;
  detectedDestination?: unknown;
  destinationCards?: unknown;
  suggestedFollowUps?: unknown;
  itinerarySuggestion?: {
    hasSuggestion?: unknown;
    title?: unknown;
    description?: unknown;
    location?: unknown;
    category?: unknown;
    suggestedTimeSlot?: unknown;
    suggestedTimeRange?: unknown;
    estimatedCost?: unknown;
    dayNumber?: unknown;
  };
  liveInfoNotice?: unknown;
}

const VALID_ITINERARY_CATEGORIES = new Set(['sightseeing', 'food', 'transport', 'leisure']);
const VALID_TIME_SLOTS = new Set(['morning', 'afternoon', 'evening']);

function sanitizePlainText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/```[\s\S]*?```/g, '')
    .trim()
    .slice(0, maxLen);
}

function getToolDirective(toolMode: AssistantToolMode): string {
  switch (toolMode) {
    case 'packing':
      return 'TOOL MODE — PACKING ASSISTANT: Organize a practical packing checklist grouped by Essentials/Documents, Clothing (matched to seasonal climate), Footwear & Gear, Health/Toiletries, and Electronics/Adapters. Highlight destination-specific items.';
    case 'budget':
      return 'TOOL MODE — BUDGET ASSISTANT: Focus on practical money-saving strategies tailored to the user’s stated budget or trip currency across stays, local transit passes, street/casual food, and free/low-cost attractions. Clearly mark costs as planning estimates.';
    case 'cultural':
      return 'TOOL MODE — CULTURAL GUIDE: Share respectful local etiquette, temple/heritage dress norms, tipping customs, bargaining expectations, photography rules, and 3-5 useful local phrases with meanings.';
    case 'preparation':
      return 'TOOL MODE — TRAVEL PREPARATION: Cover arrival logistics, ID/passport/permit checks, SIM/eSIM & connectivity, digital vs cash payment norms, emergency/safety prep, and health reminders.';
    case 'food':
      return 'TOOL MODE — FOOD GUIDE: Recommend authentic local dishes, regional specialties, vegetarian/dietary-friendly picks, street food hygiene tips, and notable local dining areas.';
    default:
      return 'MODE — PERSONAL TOURIST GUIDE: Answer naturally and thoroughly as an experienced, warm, practical travel guide.';
  }
}

export async function generateTouristAssistantReply(
  ai: GoogleGenAI,
  input: TouristAssistantRequest,
): Promise<TouristAssistantResponse> {
  const langOption = getLanguageOption(input.language);
  const activeDest = input.destination.trim() || 'Global';
  const recentHistory = input.history
    .slice(-12)
    .map((h) => `${h.role === 'user' ? 'Traveler' : 'Guide'}: ${h.content.slice(0, 600)}`)
    .join('\n');

  const tripBlock = input.tripContext
    ? [
        `Linked Active Trip:`,
        `- Title: ${input.tripContext.title}`,
        `- Route: ${input.tripContext.origin} -> ${input.tripContext.destination}`,
        `- Dates: ${input.tripContext.startDate} to ${input.tripContext.endDate} (${input.tripContext.daysCount} days)`,
        `- Travelers: ${input.tripContext.travelers}`,
        `- Budget: ${input.tripContext.budget} ${input.tripContext.currency}`,
        input.tripContext.interests.length > 0
          ? `- Interests: ${input.tripContext.interests.join(', ')}`
          : '',
        input.tripContext.itinerarySummary
          ? `- Current Itinerary Summary: ${input.tripContext.itinerarySummary}`
          : '',
      ]
        .filter(Boolean)
        .join('\n')
    : 'No saved trip currently linked.';

  const prompt = [
    `RESPONSE LANGUAGE: ${langOption.code} (${langOption.nativeLabel}). ${langOption.scriptHint}`,
    getToolDirective(input.toolMode),
    `Current Active Destination Context: ${activeDest}.`,
    input.userPreferencesSummary ? `Traveler Preferences: ${input.userPreferencesSummary}.` : '',
    tripBlock,
    recentHistory ? `Conversation History (maintain full destination & topic context across turns):\n${recentHistory}` : '',
    `Current Traveler Message: ${input.message}`,
    ``,
    `INSTRUCTIONS:`,
    `1. CONTEXT RETENTION: If the traveler names a specific destination in their current message (e.g., "Goa", "Kyoto", "Manali"), set "detectedDestination" to that destination cleanly (e.g., "Goa, India"). If the traveler asks a follow-up without repeating a city (e.g., "What are the best sunset viewpoints there?" or "My budget is ₹5,000"), keep "detectedDestination" set to "${activeDest === 'Global' ? 'the destination from recent history' : activeDest}" and answer specifically for that destination!`,
    `2. LANGUAGE COMPLIANCE: Output "reply", "destinationCards" text, "suggestedFollowUps", and "liveInfoNotice" (if any) in ${langOption.code}. Keep JSON keys in English.`,
    `3. NO FABRICATED LIVE DATA: NEVER invent real-time current weather forecasts, live traffic status, guaranteed opening hours, or confirmed live ticket/hotel rates. Whenever discussing weather, opening hours, transit timings, or prices, present them as general seasonal/planning guidance and set "liveInfoNotice" explaining that live conditions, hours, and rates should be checked locally before departure.`,
    `4. DESTINATION CARDS: When recommending specific places, attractions, beaches, forts, landmarks, markets, or local food spots, include 1 to 3 crisp "destinationCards" with placeName, description, category, location, whyVisit, and optional estimatedCostNote. For pure checklists (e.g. packing) where specific landmarks aren't the focus, return an empty array [].`,
    `5. ITINERARY SUGGESTION: If recommending an attraction, restaurant, or experience that a traveler could add to a trip schedule, populate "itinerarySuggestion" with hasSuggestion=true, title, description, location, category (sightseeing|food|transport|leisure), suggestedTimeSlot (morning|afternoon|evening), suggestedTimeRange, estimatedCost (integer in trip currency or 0), and dayNumber (1..N). Otherwise set hasSuggestion=false.`,
    `6. SUGGESTED FOLLOW-UPS: Provide 2 to 3 short, natural follow-up questions in ${langOption.code} tailored to the current topic and destination.`,
  ]
    .filter(Boolean)
    .join('\n\n');

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await generateContentWithModelFallback(
        ai,
        {
          contents: prompt,
          config: {
            systemInstruction: `You are TRAVELGURU AI Tourist Assistant — a knowledgeable, friendly, context-aware personal travel guide. Always return valid JSON matching the schema. Do not include raw markdown asterisks (**) or code blocks inside string fields. Strictly follow the requested output language (${langOption.code}).`,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              required: [
                'reply',
                'detectedDestination',
                'destinationCards',
                'suggestedFollowUps',
                'itinerarySuggestion',
                'liveInfoNotice',
              ],
              properties: {
                reply: {
                  type: Type.STRING,
                  description: `Clear, structured, helpful travel guide response in ${langOption.code} without markdown asterisks.`,
                },
                detectedDestination: {
                  type: Type.STRING,
                  description:
                    'Resolved active destination after this turn (e.g. "Goa, India" or preserved destination context).',
                },
                destinationCards: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    required: ['placeName', 'description', 'category', 'location', 'whyVisit'],
                    properties: {
                      placeName: { type: Type.STRING },
                      description: { type: Type.STRING },
                      category: { type: Type.STRING },
                      location: { type: Type.STRING },
                      whyVisit: { type: Type.STRING },
                      estimatedCostNote: { type: Type.STRING },
                    },
                  },
                },
                suggestedFollowUps: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                itinerarySuggestion: {
                  type: Type.OBJECT,
                  required: [
                    'hasSuggestion',
                    'title',
                    'description',
                    'location',
                    'category',
                    'suggestedTimeSlot',
                    'suggestedTimeRange',
                    'estimatedCost',
                    'dayNumber',
                  ],
                  properties: {
                    hasSuggestion: { type: Type.BOOLEAN },
                    title: { type: Type.STRING },
                    description: { type: Type.STRING },
                    location: { type: Type.STRING },
                    category: { type: Type.STRING },
                    suggestedTimeSlot: { type: Type.STRING },
                    suggestedTimeRange: { type: Type.STRING },
                    estimatedCost: { type: Type.INTEGER },
                    dayNumber: { type: Type.INTEGER },
                  },
                },
                liveInfoNotice: {
                  type: Type.STRING,
                  description:
                    'Brief disclaimer when seasonal weather, opening hours, or estimated prices are mentioned; empty string otherwise.',
                },
              },
            },
          },
        },
        { feature: 'tourist-chat' },
      );

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        throw new Error('Gemini AI returned an empty assistant response.');
      }

      const cleanedJson = rawText
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      const parsed = JSON.parse(cleanedJson) as RawAssistantJson;

      const reply = sanitizePlainText(parsed.reply, 3500);
      if (!reply) {
        throw new Error('Gemini AI did not include a readable reply.');
      }

      const detectedDestination =
        sanitizePlainText(parsed.detectedDestination, 140) || activeDest;

      const destinationCards: DestinationCardItem[] = Array.isArray(parsed.destinationCards)
        ? parsed.destinationCards
            .filter(
              (c): c is Record<string, unknown> =>
                Boolean(c) &&
                typeof c === 'object' &&
                typeof (c as { placeName?: unknown }).placeName === 'string' &&
                Boolean(String((c as { placeName?: unknown }).placeName).trim()),
            )
            .slice(0, 3)
            .map((c) => {
              const costNote = sanitizePlainText(c.estimatedCostNote, 80);
              return {
                placeName: sanitizePlainText(c.placeName, 100),
                description: sanitizePlainText(c.description, 280),
                category: sanitizePlainText(c.category, 40) || 'Attraction',
                location: sanitizePlainText(c.location, 100) || detectedDestination,
                whyVisit: sanitizePlainText(c.whyVisit, 220),
                ...(costNote ? { estimatedCostNote: costNote } : {}),
              };
            })
        : [];

      const suggestedFollowUps = Array.isArray(parsed.suggestedFollowUps)
        ? parsed.suggestedFollowUps
            .map((q) => sanitizePlainText(q, 140))
            .filter(Boolean)
            .slice(0, 3)
        : [];

      let itinerarySuggestion: ItineraryRecommendationDraft | undefined;
      if (
        parsed.itinerarySuggestion &&
        typeof parsed.itinerarySuggestion === 'object' &&
        parsed.itinerarySuggestion.hasSuggestion === true
      ) {
        const rawTitle = sanitizePlainText(parsed.itinerarySuggestion.title, 120);
        if (rawTitle) {
          const rawCat = String(parsed.itinerarySuggestion.category || '').toLowerCase();
          const rawSlot = String(parsed.itinerarySuggestion.suggestedTimeSlot || '').toLowerCase();
          const rawCost = Number(parsed.itinerarySuggestion.estimatedCost);
          const rawDay = Number(parsed.itinerarySuggestion.dayNumber);
          itinerarySuggestion = {
            title: rawTitle,
            description:
              sanitizePlainText(parsed.itinerarySuggestion.description, 260) ||
              `Recommended highlight in ${detectedDestination}.`,
            location:
              sanitizePlainText(parsed.itinerarySuggestion.location, 100) || detectedDestination,
            category: VALID_ITINERARY_CATEGORIES.has(rawCat)
              ? (rawCat as ItineraryRecommendationDraft['category'])
              : 'sightseeing',
            suggestedTimeSlot: VALID_TIME_SLOTS.has(rawSlot)
              ? (rawSlot as ItineraryRecommendationDraft['suggestedTimeSlot'])
              : 'afternoon',
            suggestedTimeRange:
              sanitizePlainText(parsed.itinerarySuggestion.suggestedTimeRange, 40) ||
              '02:00 PM – 04:00 PM',
            estimatedCost: Number.isFinite(rawCost) && rawCost >= 0 ? Math.round(rawCost) : 0,
            dayNumber: Number.isFinite(rawDay) && rawDay >= 1 ? Math.round(rawDay) : 1,
          };
        }
      }

      const liveInfoNotice = sanitizePlainText(parsed.liveInfoNotice, 280);

      return {
        reply,
        detectedDestination,
        destinationCards,
        suggestedFollowUps,
        ...(itinerarySuggestion ? { itinerarySuggestion } : {}),
        ...(liveInfoNotice ? { liveInfoNotice } : {}),
      };
    } catch (err) {
      lastError = err;
      if (isQuotaOrRateLimitError(err) || isPermissionOrKeyError(err)) {
        break;
      }
      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 350));
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Unable to get a response from the AI Tourist Assistant.');
}
