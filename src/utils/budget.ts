import type {
  BudgetBreakdown,
  BudgetInput,
  CurrencyCode,
  PlannerBudgetBreakdown,
  PlannerExpenseCategories,
} from '../types/travel';

const CURRENCY_RATES_FROM_USD: Record<CurrencyCode, number> = {
  USD: 1,
  EUR: 0.92,
  GBP: 0.79,
  INR: 84.5,
  JPY: 152,
};

const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  INR: '₹',
  JPY: '¥',
};

export function convertFromUsd(amountUsd: number, currency: CurrencyCode): number {
  const rate = CURRENCY_RATES_FROM_USD[currency] ?? 1;
  const converted = amountUsd * rate;
  return currency === 'JPY' || currency === 'INR'
    ? Math.round(converted)
    : Math.round(converted * 100) / 100;
}

export function formatCurrency(amount: number, currency: CurrencyCode): string {
  const symbol = CURRENCY_SYMBOLS[currency] ?? '$';
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const sign = safeAmount < 0 ? '-' : '';
  const absAmount = Math.abs(safeAmount);
  const digits = currency === 'JPY' ? 0 : 2;
  return `${sign}${symbol}${absAmount.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
}

export function formatWholeCurrency(amount: number, currency: CurrencyCode): string {
  const symbol = CURRENCY_SYMBOLS[currency] ?? '$';
  const safeAmount = Number.isFinite(amount) ? Math.round(amount) : 0;
  const sign = safeAmount < 0 ? '-' : '';
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  return `${sign}${symbol}${Math.abs(safeAmount).toLocaleString(locale)}`;
}

export function formatInrInteger(amount: number): string {
  return formatWholeCurrency(amount, 'INR');
}

export function reconcileTripBudget(
  rawCategories: Partial<PlannerExpenseCategories>,
  availableBudget: number,
  travelers: number,
  currency: CurrencyCode = 'INR',
): PlannerBudgetBreakdown {
  const clampAmount = (val: unknown) =>
    typeof val === 'number' && Number.isFinite(val) && val > 0 ? Math.round(val) : 0;

  const transportation = clampAmount(rawCategories.transportation);
  const accommodation = clampAmount(rawCategories.accommodation);
  const food = clampAmount(rawCategories.food);
  const activities = clampAmount(rawCategories.activities);
  const miscellaneous = clampAmount(rawCategories.miscellaneous);

  const totalEstimatedCost =
    transportation + accommodation + food + activities + miscellaneous;
  const safeTravelers = Math.max(1, Math.round(Number.isFinite(travelers) ? travelers : 1));
  const safeBudget = Math.max(0, Math.round(Number.isFinite(availableBudget) ? availableBudget : 0));

  const perPersonEstimated = Math.round(totalEstimatedCost / safeTravelers);
  const remainingBudget = safeBudget - totalEstimatedCost;
  const utilizationPercent =
    safeBudget > 0 ? Math.round((totalEstimatedCost / safeBudget) * 1000) / 10 : 0;

  return {
    currency,
    transportation,
    accommodation,
    food,
    activities,
    miscellaneous,
    totalEstimatedCost,
    perPersonEstimated,
    remainingBudget,
    availableBudget: safeBudget,
    utilizationPercent,
    travelers: safeTravelers,
    isEstimateOnly: true,
    ...(currency === 'INR'
      ? {
          totalEstimatedCostInr: totalEstimatedCost,
          perPersonEstimatedInr: perPersonEstimated,
          remainingBudgetInr: remainingBudget,
          availableBudgetInr: safeBudget,
        }
      : {}),
  };
}

export function calculateBudgetPrediction(input: BudgetInput): BudgetBreakdown {
  const days = Math.max(1, Math.min(60, Math.round(input.days)));
  const travelers = Math.max(1, Math.min(30, Math.round(input.travelers)));

  const destMultiplier =
    input.destinationTier === 'budget' ? 0.65 : input.destinationTier === 'premium' ? 1.45 : 1.0;

  const nightlyRoomUsd =
    input.stayTier === 'hostel' ? 42 : input.stayTier === 'luxury' ? 320 : 145;
  const roomsNeeded = input.stayTier === 'hostel' ? travelers : Math.ceil(travelers / 2);
  const accommodationUsd = roomsNeeded * nightlyRoomUsd * days * destMultiplier;

  const baseTransportPerPersonUsd =
    input.transportMode === 'public' ? 140 : input.transportMode === 'rail' ? 360 : 880;
  const localTransitDailyUsd =
    input.transportMode === 'public' ? 12 : input.transportMode === 'rail' ? 24 : 55;
  const transportationUsd =
    travelers * (baseTransportPerPersonUsd + localTransitDailyUsd * days) * destMultiplier;

  const dailyFoodPerPersonUsd =
    input.destinationTier === 'budget' ? 28 : input.destinationTier === 'premium' ? 92 : 54;
  const foodUsd = travelers * dailyFoodPerPersonUsd * days;

  const dailySightseeingPerPersonUsd =
    input.dailyActivityLevel === 'relaxed' ? 18 : input.dailyActivityLevel === 'packed' ? 68 : 38;
  const sightseeingUsd = travelers * dailySightseeingPerPersonUsd * days * destMultiplier;

  const subtotalUsd = accommodationUsd + transportationUsd + foodUsd + sightseeingUsd;
  const miscellaneousUsd = subtotalUsd * 0.12;

  const transportation = convertFromUsd(transportationUsd, input.currency);
  const accommodation = convertFromUsd(accommodationUsd, input.currency);
  const food = convertFromUsd(foodUsd, input.currency);
  const sightseeing = convertFromUsd(sightseeingUsd, input.currency);
  const miscellaneous = convertFromUsd(miscellaneousUsd, input.currency);

  const totalRaw = transportation + accommodation + food + sightseeing + miscellaneous;
  const total = input.currency === 'JPY' ? Math.round(totalRaw) : Math.round(totalRaw * 100) / 100;
  const perPerson =
    input.currency === 'JPY'
      ? Math.round(total / travelers)
      : Math.round((total / travelers) * 100) / 100;
  const perDay =
    input.currency === 'JPY'
      ? Math.round(total / days)
      : Math.round((total / days) * 100) / 100;

  return {
    transportation,
    accommodation,
    food,
    sightseeing,
    miscellaneous,
    total,
    perPerson,
    perDay,
    currency: input.currency,
  };
}
