import { DESTINATION_GUIDES } from '../data/travelData';
import type {
  AssistantLanguage,
  AssistantToolMode,
  GeneratedTripDraft,
  ItineraryRecommendationDraft,
  Trip,
  UserProfile,
} from '../types/travel';
import { formatWholeCurrency } from './budget';

export interface LanguageOption {
  code: AssistantLanguage;
  nativeLabel: string;
  englishLabel: string;
  scriptHint: string;
}

export const ASSISTANT_LANGUAGES: LanguageOption[] = [
  {
    code: 'English',
    nativeLabel: 'English',
    englishLabel: 'English',
    scriptHint: 'Write naturally in clear English.',
  },
  {
    code: 'Kannada',
    nativeLabel: 'ಕನ್ನಡ',
    englishLabel: 'Kannada',
    scriptHint: 'Write your reply, destination card descriptions, and follow-up questions in Kannada script (ಕನ್ನಡ ಲಿಪಿ) with natural travel phrasing.',
  },
  {
    code: 'Hindi',
    nativeLabel: 'हिन्दी',
    englishLabel: 'Hindi',
    scriptHint: 'Write your reply, destination card descriptions, and follow-up questions in Devanagari Hindi (हिन्दी) with natural travel phrasing.',
  },
  {
    code: 'Tamil',
    nativeLabel: 'தமிழ்',
    englishLabel: 'Tamil',
    scriptHint: 'Write your reply, destination card descriptions, and follow-up questions in Tamil script (தமிழ்) with natural travel phrasing.',
  },
  {
    code: 'Telugu',
    nativeLabel: 'తెలుగు',
    englishLabel: 'Telugu',
    scriptHint: 'Write your reply, destination card descriptions, and follow-up questions in Telugu script (తెలుగు) with natural travel phrasing.',
  },
];

export interface SmartToolConfig {
  mode: AssistantToolMode;
  label: string;
  shortDesc: string;
}

export const SMART_TOOL_MODES: SmartToolConfig[] = [
  { mode: 'packing', label: 'Packing Assistant', shortDesc: 'Custom gear & clothing checklist' },
  { mode: 'budget', label: 'Budget Assistant', shortDesc: 'Cost-saving options for your budget' },
  { mode: 'cultural', label: 'Cultural Guide', shortDesc: 'Local etiquette, customs & dress norms' },
  { mode: 'preparation', label: 'Travel Preparation', shortDesc: 'Docs, connectivity, health & transit prep' },
  { mode: 'food', label: 'Food Guide', shortDesc: 'Regional dishes & dietary dining spots' },
];

export const TRIP_QUICK_ACTIONS: { label: string; prompt: (dest: string) => string }[] = [
  {
    label: 'Ask about my itinerary',
    prompt: (dest) => `Review my current itinerary for ${dest} and highlight any pacing gaps or must-not-miss tips.`,
  },
  {
    label: 'Recommend nearby attractions',
    prompt: (dest) => `Recommend 3 top attractions or hidden gems near the stops in my ${dest} itinerary.`,
  },
  {
    label: 'Suggest budget-friendly restaurants',
    prompt: (dest) => `Suggest budget-friendly local restaurants and street food options in ${dest} matching my itinerary areas.`,
  },
  {
    label: 'Optimize my travel schedule',
    prompt: (dest) => `How can I optimize daily travel order and transit time for my ${dest} schedule?`,
  },
  {
    label: 'Find alternative activities',
    prompt: (dest) => `Suggest 3 backup or alternative indoor/low-crowd activities in ${dest} in case plans change.`,
  },
];

export const DEFAULT_STARTER_PROMPTS = [
  "I'm planning a trip to Goa. Suggest the best places to visit.",
  'Which local foods should I try here?',
  'Share 3 cultural etiquette norms and local transit tips.',
  'Suggest a balanced budget plan for food, sightseeing, and local rides.',
];

export function getLanguageOption(lang: AssistantLanguage): LanguageOption {
  return ASSISTANT_LANGUAGES.find((l) => l.code === lang) || ASSISTANT_LANGUAGES[0];
}

export function buildSmartToolPrompt(
  mode: AssistantToolMode,
  destination: string,
  budgetHint?: string,
): string {
  const destLabel = destination.trim() || 'my upcoming destination';
  switch (mode) {
    case 'packing':
      return `Create a practical, category-wise packing checklist for ${destLabel} tailored to the trip duration, activities, and typical seasonal conditions.`;
    case 'budget':
      return `Acting as a Budget Assistant for ${destLabel}${budgetHint ? ` (budget context: ${budgetHint})` : ''}, suggest practical ways to keep accommodation, dining, transit, and activities affordable without missing top experiences.`;
    case 'cultural':
      return `Provide a local Cultural Guide for ${destLabel}: key customs, temple or heritage etiquette, tipping norms, respectful photography habits, and useful polite local phrases.`;
    case 'preparation':
      return `Provide a Travel Preparation checklist for ${destLabel}: ID/document reminders, local SIM or transit pass tips, cash vs digital payments, health precautions, and arrival logistics.`;
    case 'food':
      return `Create a local Food Guide for ${destLabel}: signature dishes to try, street food safety tips, vegetarian/dietary considerations, and recommended dining neighborhoods.`;
    default:
      return `Give me your top practical travel tips for visiting ${destLabel}.`;
  }
}

export interface ChatTripContextPayload {
  id: string;
  title: string;
  origin: string;
  destination: string;
  startDate: string;
  endDate: string;
  daysCount: number;
  travelers: number;
  budget: number;
  currency: string;
  interests: string[];
  itinerarySummary: string;
}

export function buildTripContextForChat(
  trip: Trip | GeneratedTripDraft | null | undefined,
): ChatTripContextPayload | null {
  if (!trip) return null;

  const isDraft = 'plan' in trip;
  const days = isDraft ? trip.plan.days : trip.days;
  const destination = isDraft
    ? trip.plan.resolvedDestination || trip.destination
    : trip.resolvedDestination || trip.destination;

  const daySummaries = days
    .slice(0, 7)
    .map((d) => {
      const stopTitles = d.activities.map((a) => a.title).slice(0, 3).join(', ');
      return `Day ${d.dayNumber} (${d.title}): ${stopTitles}${d.foodSuggestion ? ` | Food: ${d.foodSuggestion}` : ''}`;
    })
    .join(' ; ');

  return {
    id: trip.id,
    title: trip.title,
    origin: trip.origin,
    destination,
    startDate: trip.startDate,
    endDate: trip.endDate,
    daysCount: days.length || 1,
    travelers: trip.travelers,
    budget: trip.budget,
    currency: trip.currency,
    interests: isDraft ? [trip.travelCategory] : trip.interests || [],
    itinerarySummary: daySummaries.slice(0, 1200),
  };
}

export function buildUserPreferencesSummary(profile: UserProfile): string {
  const parts = [
    `Traveler style: ${profile.travelStyle}`,
    `Preferred currency: ${profile.preferredCurrency}`,
  ];
  if (profile.homeCity) parts.push(`Home city: ${profile.homeCity}`);
  if (profile.dietaryNotes) parts.push(`Dietary notes: ${profile.dietaryNotes}`);
  return parts.join(' · ');
}

export function resolveDestinationCardVisual(
  placeName: string,
  location: string,
): { src: string; alt: string } | null {
  const haystack = `${placeName} ${location}`.toLowerCase();
  for (const guide of DESTINATION_GUIDES) {
    const tokens = [
      guide.name.toLowerCase(),
      guide.country.toLowerCase(),
      ...guide.slug.split('-').filter((t) => t.length > 3),
    ];
    if (tokens.some((t) => haystack.includes(t))) {
      return {
        src: guide.image,
        alt: `${placeName} — ${guide.name}, ${guide.country}`,
      };
    }
  }
  return null;
}

export function deriveConversationTitle(
  userMessage: string,
  destinationContext: string,
): string {
  const cleanDest = destinationContext
    .replace(/,?\s*Global$/i, '')
    .trim();
  const cleanMsg = userMessage.trim().replace(/\s+/g, ' ');
  if (!cleanMsg) return cleanDest ? `${cleanDest} Trip Chat` : 'New Travel Chat';
  const snippet = cleanMsg.length > 42 ? `${cleanMsg.slice(0, 39).trim()}...` : cleanMsg;
  if (cleanDest && cleanDest.toLowerCase() !== 'global' && !cleanMsg.toLowerCase().includes(cleanDest.split(',')[0].toLowerCase())) {
    return `${cleanDest.split(',')[0]}: ${snippet}`.slice(0, 72);
  }
  return snippet.slice(0, 72);
}

export function applyRecommendationToTrip(
  trip: Trip,
  suggestion: ItineraryRecommendationDraft,
  targetDayNumber: number,
  slotOverride?: 'morning' | 'afternoon' | 'evening',
): Trip {
  const slot = slotOverride || suggestion.suggestedTimeSlot || 'afternoon';
  const defaultTimes: Record<'morning' | 'afternoon' | 'evening', string> = {
    morning: '09:30 AM – 11:30 AM',
    afternoon: '02:00 PM – 04:30 PM',
    evening: '06:30 PM – 08:30 PM',
  };
  const cost = Math.max(0, Math.round(Number(suggestion.estimatedCost) || 0));

  const newActivity = {
    time: suggestion.suggestedTimeRange || defaultTimes[slot],
    title: suggestion.title.trim().slice(0, 120),
    description: suggestion.description.trim().slice(0, 320),
    estimatedCost: cost,
    category: suggestion.category || 'sightseeing',
    location: suggestion.location.trim().slice(0, 120),
  };

  const existingDayIndex = trip.days.findIndex((d) => d.dayNumber === targetDayNumber);
  const nextDays = trip.days.map((d) => ({
    ...d,
    activities: [...d.activities],
    ...(d.attractions ? { attractions: [...d.attractions] } : {}),
    ...(d.suggestedRestaurants ? { suggestedRestaurants: [...d.suggestedRestaurants] } : {}),
  }));

  if (existingDayIndex >= 0) {
    const targetDay = nextDays[existingDayIndex];
    targetDay.activities.push(newActivity);
    targetDay.dayCostEstimate = Math.max(0, Math.round((targetDay.dayCostEstimate || 0) + cost));
    if (suggestion.category === 'food') {
      targetDay.foodSuggestion = `${newActivity.title} (${newActivity.location})`;
      targetDay.suggestedRestaurants = [
        ...(targetDay.suggestedRestaurants || []),
        {
          name: newActivity.title,
          cuisine: 'Recommended by AI Guide',
          area: newActivity.location || trip.destination,
          estimatedCostPerPerson: cost,
        },
      ];
    } else if (suggestion.category === 'sightseeing') {
      targetDay.attractions = [
        ...(targetDay.attractions || []),
        {
          name: newActivity.title,
          description: newActivity.description,
          location: newActivity.location || trip.destination,
        },
      ];
    }
  } else {
    nextDays.push({
      dayNumber: targetDayNumber,
      title: `Day ${targetDayNumber}: ${newActivity.title}`,
      activities: [newActivity],
      foodSuggestion:
        suggestion.category === 'food'
          ? `${newActivity.title} (${newActivity.location})`
          : `Local dining near ${newActivity.location || trip.destination}`,
      transportTip: `Explore ${newActivity.location || trip.destination} using local transit.`,
      dayCostEstimate: cost,
    });
    nextDays.sort((a, b) => a.dayNumber - b.dayNumber);
  }

  return {
    ...trip,
    days: nextDays,
  };
}

export function formatTripBudgetLabel(trip: Trip): string {
  return `${formatWholeCurrency(trip.budget, trip.currency)} · ${trip.travelers} traveler${trip.travelers === 1 ? '' : 's'} · ${trip.days.length}d`;
}
