import type {
  BudgetAlertLevel,
  CurrencyCode,
  CustomExpenseItem,
  DayItinerary,
  ExpenseCategoryKey,
  ExpenseCategoryMap,
  GeneratedTripDraft,
  PredictorSummary,
  Trip,
} from '../types/travel';

export const EXPENSE_CATEGORIES: {
  key: ExpenseCategoryKey;
  label: string;
  shortLabel: string;
  color: string;
  description: string;
}[] = [
  {
    key: 'transportation',
    label: 'Transportation',
    shortLabel: 'Transport',
    color: '#0D9488',
    description: 'Intercity transit, fuel, rail/bus/flight, local cabs & rentals',
  },
  {
    key: 'accommodation',
    label: 'Accommodation',
    shortLabel: 'Stay',
    color: '#0B192C',
    description: 'Hotels, guesthouses, homestays or hostels based on rooms & nights',
  },
  {
    key: 'food',
    label: 'Food & Restaurants',
    shortLabel: 'Food',
    color: '#0891B2',
    description: 'Daily meals, local cafes, street food & hydration',
  },
  {
    key: 'attractions',
    label: 'Tourist Attractions',
    shortLabel: 'Attractions',
    color: '#2563EB',
    description: 'Monuments, museums, forts, parks & entry passes',
  },
  {
    key: 'entertainment',
    label: 'Activities & Entertainment',
    shortLabel: 'Activities',
    color: '#7C3AED',
    description: 'Water sports, guided tours, boat rides, cultural shows & experiences',
  },
  {
    key: 'shopping',
    label: 'Shopping',
    shortLabel: 'Shopping',
    color: '#D97706',
    description: 'Local crafts, souvenirs, markets & apparel',
  },
  {
    key: 'misc',
    label: 'Miscellaneous Expenses',
    shortLabel: 'Misc',
    color: '#64748B',
    description: 'Tips, SIM/data, lockers, emergency buffer & incidental fees',
  },
];

export function createEmptyCategoryMap(): ExpenseCategoryMap {
  return {
    transportation: 0,
    accommodation: 0,
    food: 0,
    attractions: 0,
    entertainment: 0,
    shopping: 0,
    misc: 0,
  };
}

export function roundMoney(value: number, currency: CurrencyCode): number {
  const safe = Number.isFinite(value) && value > 0 ? value : 0;
  return currency === 'INR' || currency === 'JPY'
    ? Math.round(safe)
    : Math.round(safe * 100) / 100;
}

export function computeTripDurationDays(startDate?: string, endDate?: string, fallbackDays = 3): number {
  if (!startDate || !endDate) {
    return Math.max(1, Math.min(60, Math.round(fallbackDays || 3)));
  }
  const start = new Date(startDate).getTime();
  const end = new Date(endDate).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) {
    return Math.max(1, Math.min(60, Math.round(fallbackDays || 3)));
  }
  const diff = Math.round((end - start) / (1000 * 60 * 60 * 24)) + 1;
  return Math.max(1, Math.min(60, diff));
}

export function getBudgetAlertLevel(utilizationPercent: number, availableBudget: number, totalExpense: number): BudgetAlertLevel {
  if (availableBudget <= 0) {
    return totalExpense > 0 ? 'exceeding' : 'within';
  }
  if (utilizationPercent > 100) return 'exceeding';
  if (utilizationPercent > 80) return 'approaching';
  return 'within';
}

export function calculatePredictorSummary(params: {
  baseCategories: ExpenseCategoryMap;
  customExpenses: CustomExpenseItem[];
  availableBudget: number;
  travelers: number;
  days: number;
  currency: CurrencyCode;
}): PredictorSummary {
  const { baseCategories, customExpenses, availableBudget, travelers, days, currency } = params;
  const safeTravelers = Math.max(1, Math.min(50, Math.round(Number.isFinite(travelers) ? travelers : 1)));
  const safeDays = Math.max(1, Math.min(60, Math.round(Number.isFinite(days) ? days : 1)));
  const safeBudget = roundMoney(availableBudget, currency);

  const customTotalsByCategory = createEmptyCategoryMap();
  for (const item of customExpenses) {
    if (!item || !(item.category in customTotalsByCategory)) continue;
    const amt = roundMoney(item.amount, currency);
    customTotalsByCategory[item.category] = roundMoney(
      customTotalsByCategory[item.category] + amt,
      currency,
    );
  }

  const categoryTotals = createEmptyCategoryMap();
  let totalRaw = 0;
  for (const cat of EXPENSE_CATEGORIES) {
    const baseVal = roundMoney(baseCategories[cat.key], currency);
    const combined = roundMoney(baseVal + customTotalsByCategory[cat.key], currency);
    categoryTotals[cat.key] = combined;
    totalRaw += combined;
  }

  const totalExpense = roundMoney(totalRaw, currency);
  const perPersonCost = roundMoney(totalExpense / safeTravelers, currency);
  const perDayCost = roundMoney(totalExpense / safeDays, currency);
  const remainingBudget =
    currency === 'INR' || currency === 'JPY'
      ? Math.round(safeBudget - totalExpense)
      : Math.round((safeBudget - totalExpense) * 100) / 100;

  const utilizationPercent =
    safeBudget > 0 ? Math.round((totalExpense / safeBudget) * 1000) / 10 : totalExpense > 0 ? 100 : 0;

  const alertLevel = getBudgetAlertLevel(utilizationPercent, safeBudget, totalExpense);

  return {
    categoryTotals,
    customTotalsByCategory,
    totalExpense,
    perPersonCost,
    perDayCost,
    availableBudget: safeBudget,
    remainingBudget,
    utilizationPercent,
    alertLevel,
  };
}

export function buildDeterministicCategoryBaseline(params: {
  days: number;
  travelers: number;
  rooms: number;
  currency: CurrencyCode;
  stayTier: 'budget' | 'moderate' | 'luxury';
  transportMode: 'bus_train' | 'cab_car' | 'flight';
}): ExpenseCategoryMap {
  const { days, travelers, rooms, currency, stayTier, transportMode } = params;
  const safeDays = Math.max(1, Math.min(60, Math.round(days || 1)));
  const safeTravelers = Math.max(1, Math.min(50, Math.round(travelers || 1)));
  const safeRooms = Math.max(1, Math.min(50, Math.round(rooms || Math.ceil(safeTravelers / 2))));
  const nights = Math.max(1, safeDays - 1);

  // Baseline daily/per-unit figures in USD converted cleanly; users can refine or replace via Gemini AI
  const fx: Record<CurrencyCode, number> = {
    USD: 1,
    EUR: 0.92,
    GBP: 0.79,
    INR: 84.5,
    JPY: 152,
  };
  const scale = fx[currency] ?? 1;

  const roomRateUsd = stayTier === 'budget' ? 28 : stayTier === 'luxury' ? 165 : 68;
  const transportPerPersonUsd =
    transportMode === 'bus_train' ? 24 + safeDays * 6 : transportMode === 'cab_car' ? 45 + safeDays * 16 : 145 + safeDays * 14;
  const foodPerPersonDayUsd = stayTier === 'budget' ? 11 : stayTier === 'luxury' ? 48 : 22;
  const attractionsPerPersonDayUsd = stayTier === 'budget' ? 6 : stayTier === 'luxury' ? 24 : 12;
  const entertainmentPerPersonDayUsd = stayTier === 'budget' ? 6 : stayTier === 'luxury' ? 32 : 14;
  const shoppingPerPersonUsd = stayTier === 'budget' ? 10 : stayTier === 'luxury' ? 55 : 22;

  const accommodation = roundMoney(safeRooms * nights * roomRateUsd * scale, currency);
  const transportation = roundMoney(safeTravelers * transportPerPersonUsd * scale, currency);
  const food = roundMoney(safeTravelers * safeDays * foodPerPersonDayUsd * scale, currency);
  const attractions = roundMoney(safeTravelers * safeDays * attractionsPerPersonDayUsd * scale, currency);
  const entertainment = roundMoney(safeTravelers * safeDays * entertainmentPerPersonDayUsd * scale, currency);
  const shopping = roundMoney(safeTravelers * shoppingPerPersonUsd * scale, currency);
  const subtotal = transportation + accommodation + food + attractions + entertainment + shopping;
  const misc = roundMoney(subtotal * 0.08, currency);

  return {
    transportation,
    accommodation,
    food,
    attractions,
    entertainment,
    shopping,
    misc,
  };
}

export interface ImportedTripPredictorData {
  importedTripId: string;
  importedTripTitle: string;
  origin: string;
  destination: string;
  startDate: string;
  endDate: string;
  days: number;
  travelers: number;
  rooms: number;
  currency: CurrencyCode;
  availableBudget: number;
  categories: ExpenseCategoryMap;
  itineraryHighlights: string[];
  existingEstimatedTotal: number;
}

function summarizeItineraryDays(days: DayItinerary[]): string[] {
  return days.slice(0, 14).map((d) => {
    const slots = [d.morning?.title, d.afternoon?.title, d.evening?.title].filter(Boolean);
    const items = slots.length > 0 ? slots.join(' / ') : d.activities.map((a) => a.title).slice(0, 3).join(' / ');
    return `Day ${d.dayNumber} (${d.title}): ${items || 'Local exploration'}`;
  });
}

function inferActivitiesFromDays(days: DayItinerary[]): {
  transportation: number;
  food: number;
  attractions: number;
  entertainment: number;
} {
  let transportation = 0;
  let food = 0;
  let attractions = 0;
  let entertainment = 0;

  for (const day of days) {
    if (day.activities && day.activities.length > 0) {
      for (const act of day.activities) {
        const c = Number.isFinite(act.estimatedCost) && act.estimatedCost > 0 ? act.estimatedCost : 0;
        if (act.category === 'transport') transportation += c;
        else if (act.category === 'food') food += c;
        else if (act.category === 'leisure') entertainment += c;
        else attractions += c;
      }
    } else {
      const slotCosts = [day.morning?.estimatedCost, day.afternoon?.estimatedCost, day.evening?.estimatedCost];
      slotCosts.forEach((cost, idx) => {
        const c = typeof cost === 'number' && Number.isFinite(cost) && cost > 0 ? cost : 0;
        if (idx === 2) entertainment += c;
        else attractions += c;
      });
    }
  }
  return { transportation, food, attractions, entertainment };
}

/**
 * Maps either a saved Trip or an unsaved GeneratedTripDraft into the 7-category Smart Predictor model
 * WITHOUT double-counting costs between `budgetBreakdown` and `days`.
 */
export function mapImportedTripToPredictorInput(
  source:
    | { kind: 'trip'; trip: Trip }
    | { kind: 'draft'; draft: GeneratedTripDraft },
): ImportedTripPredictorData {
  const isDraft = source.kind === 'draft';
  const id = isDraft ? source.draft.id : source.trip.id;
  const title = isDraft ? source.draft.title : source.trip.title;
  const origin = isDraft ? source.draft.origin : source.trip.origin;
  const destination = isDraft
    ? source.draft.plan.resolvedDestination || source.draft.destination
    : source.trip.resolvedDestination || source.trip.destination;
  const startDate = isDraft ? source.draft.startDate : source.trip.startDate;
  const endDate = isDraft ? source.draft.endDate : source.trip.endDate;
  const travelers = Math.max(1, Math.min(50, Math.round(isDraft ? source.draft.travelers : source.trip.travelers)));
  const currency: CurrencyCode = isDraft
    ? source.draft.plan.currency || source.draft.currency
    : source.trip.currency;
  const daysList = isDraft ? source.draft.plan.days : source.trip.days;
  const durationDays = computeTripDurationDays(startDate, endDate, daysList.length || 3);
  const rooms = Math.max(1, Math.ceil(travelers / 2));

  const breakdown = isDraft ? source.draft.plan.budgetBreakdown : source.trip.budgetBreakdown;
  const availableBudget = roundMoney(
    breakdown?.availableBudget ?? (isDraft ? source.draft.budget : source.trip.budget),
    currency,
  );

  const categories = createEmptyCategoryMap();

  if (breakdown) {
    // Source of truth is `budgetBreakdown`; split its `activities` & `miscellaneous` cleanly
    // into the 7 Smart Predictor categories so sum === totalEstimatedCost (zero double-counting).
    const transportation = roundMoney(breakdown.transportation, currency);
    const accommodation = roundMoney(breakdown.accommodation, currency);
    const food = roundMoney(breakdown.food, currency);

    const activitiesTotal = roundMoney(breakdown.activities, currency);
    const dayHints = inferActivitiesFromDays(daysList);
    const hintActivitySum = dayHints.attractions + dayHints.entertainment;
    const attractionShare =
      hintActivitySum > 0
        ? Math.min(0.75, Math.max(0.35, dayHints.attractions / hintActivitySum))
        : 0.55;
    const attractions = roundMoney(activitiesTotal * attractionShare, currency);
    const entertainment = roundMoney(activitiesTotal - attractions, currency);

    const miscTotal = roundMoney(breakdown.miscellaneous, currency);
    const shopping = roundMoney(miscTotal * 0.45, currency);
    const misc = roundMoney(miscTotal - shopping, currency);

    categories.transportation = transportation;
    categories.accommodation = accommodation;
    categories.food = food;
    categories.attractions = attractions;
    categories.entertainment = entertainment;
    categories.shopping = shopping;
    categories.misc = misc;
  } else {
    // Seed / legacy trip without structured `budgetBreakdown`: derive cleanly from day slots + overall budget
    const dayTotals = inferActivitiesFromDays(daysList);
    const rawDaySum = daysList.reduce(
      (sum, d) => sum + (Number.isFinite(d.dayCostEstimate) && d.dayCostEstimate > 0 ? d.dayCostEstimate : 0),
      0,
    );
    const targetBaseline = roundMoney(
      rawDaySum > 0 ? Math.max(rawDaySum, availableBudget * 0.78) : availableBudget * 0.85,
      currency,
    );
    categories.transportation = roundMoney(
      dayTotals.transportation > 0 ? dayTotals.transportation : targetBaseline * 0.24,
      currency,
    );
    categories.accommodation = roundMoney(targetBaseline * 0.34, currency);
    categories.food = roundMoney(
      dayTotals.food > 0 ? dayTotals.food : targetBaseline * 0.18,
      currency,
    );
    categories.attractions = roundMoney(
      dayTotals.attractions > 0 ? dayTotals.attractions : targetBaseline * 0.1,
      currency,
    );
    categories.entertainment = roundMoney(
      dayTotals.entertainment > 0 ? dayTotals.entertainment : targetBaseline * 0.06,
      currency,
    );
    categories.shopping = roundMoney(targetBaseline * 0.04, currency);
    categories.misc = roundMoney(targetBaseline * 0.04, currency);
  }

  const existingEstimatedTotal = roundMoney(
    EXPENSE_CATEGORIES.reduce((sum, c) => sum + categories[c.key], 0),
    currency,
  );

  return {
    importedTripId: id,
    importedTripTitle: title,
    origin,
    destination,
    startDate,
    endDate,
    days: durationDays,
    travelers,
    rooms,
    currency,
    availableBudget,
    categories,
    itineraryHighlights: summarizeItineraryDays(daysList),
    existingEstimatedTotal,
  };
}
