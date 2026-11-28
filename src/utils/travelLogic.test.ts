import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateBudgetPrediction,
  convertFromUsd,
  formatCurrency,
  formatInrInteger,
  formatWholeCurrency,
  reconcileTripBudget,
} from './budget';
import { calculateGroupBalances, calculateMinimalSettlements } from './splitter';
import {
  isLikelyValidPlaceString,
  validateExpenseInput,
  validateTripForm,
  validateTrustedContact,
} from './validation';
import {
  isModelNotFoundError,
  isRequestTimeoutError,
  isServerInternalError,
  safeParseJson,
  sanitizeGeminiErrorForLog,
} from '../services/tripPlannerService';

test('calculateBudgetPrediction computes consistent breakdown and per-person totals', () => {
  const result = calculateBudgetPrediction({
    destinationTier: 'moderate',
    days: 5,
    travelers: 2,
    stayTier: 'boutique',
    transportMode: 'rail',
    dailyActivityLevel: 'standard',
    currency: 'USD',
  });

  const sum =
    result.transportation +
    result.accommodation +
    result.food +
    result.sightseeing +
    result.miscellaneous;

  assert.ok(Math.abs(result.total - sum) < 0.05);
  assert.equal(result.perPerson, Math.round((result.total / 2) * 100) / 100);
  assert.equal(result.perDay, Math.round((result.total / 5) * 100) / 100);
});

test('convertFromUsd and formatCurrency / formatWholeCurrency handle multiple currencies cleanly', () => {
  const jpy = convertFromUsd(100, 'JPY');
  assert.equal(jpy, 15200);
  assert.equal(formatCurrency(jpy, 'JPY'), '¥15,200');
  assert.equal(formatCurrency(1250.5, 'USD'), '$1,250.50');
  assert.equal(formatCurrency(-162, 'USD'), '-$162.00');
  assert.equal(formatInrInteger(8000), '₹8,000');
  assert.equal(formatInrInteger(-1200), '-₹1,200');
  assert.equal(formatWholeCurrency(1200, 'USD'), '$1,200');
  assert.equal(formatWholeCurrency(45000, 'INR'), '₹45,000');
});

test('reconcileTripBudget guarantees category sum equals overall total across INR and USD', () => {
  const reconciled = reconcileTripBudget(
    {
      transportation: 2400,
      accommodation: 2200,
      food: 1600,
      activities: 900,
      miscellaneous: 500,
    },
    8000,
    4,
    'INR',
  );

  const categorySum =
    reconciled.transportation +
    reconciled.accommodation +
    reconciled.food +
    reconciled.activities +
    reconciled.miscellaneous;

  assert.equal(categorySum, 7600);
  assert.equal(reconciled.totalEstimatedCost, categorySum);
  assert.equal(reconciled.perPersonEstimated, 1900);
  assert.equal(reconciled.remainingBudget, 400);
  assert.equal(reconciled.utilizationPercent, 95);
  assert.equal(reconciled.currency, 'INR');
  assert.equal(reconciled.isEstimateOnly, true);

  const usdTrip = reconcileTripBudget(
    {
      transportation: 600,
      accommodation: 800,
      food: 400,
      activities: 250,
      miscellaneous: 150,
    },
    2000,
    2,
    'USD',
  );
  assert.equal(usdTrip.totalEstimatedCost, 2200);
  assert.equal(usdTrip.perPersonEstimated, 1100);
  assert.equal(usdTrip.remainingBudget, -200);
  assert.equal(usdTrip.utilizationPercent, 110);
  assert.equal(usdTrip.currency, 'USD');
});

test('calculateGroupBalances conserves total cents even on repeating decimals', () => {
  const members = [
    { id: 'm1', name: 'Alex' },
    { id: 'm2', name: 'Jordan' },
    { id: 'm3', name: 'Priya' },
  ];
  const expenses = [
    {
      id: 'e1',
      title: 'Shinkansen Tickets',
      amount: 100,
      paidById: 'm1',
      participantIds: ['m1', 'm2', 'm3'],
      category: 'transport' as const,
      date: '2026-04-10',
    },
  ];

  const balances = calculateGroupBalances(members, expenses);
  const netSumCents = balances.reduce((acc, b) => acc + Math.round(b.net * 100), 0);
  assert.equal(netSumCents, 0);

  const settlements = calculateMinimalSettlements(members, expenses);
  assert.equal(settlements.length, 2);
  const settledTotal = settlements.reduce((acc, s) => acc + Math.round(s.amount * 100), 0);
  assert.equal(settledTotal, 6666);
});

test('calculateMinimalSettlements resolves multi-payer cross debts cleanly', () => {
  const members = [
    { id: 'a', name: 'Elena' },
    { id: 'b', name: 'Marcus' },
    { id: 'c', name: 'Sora' },
  ];
  const expenses = [
    {
      id: 'e1',
      title: 'Ryokan',
      amount: 300,
      paidById: 'a',
      participantIds: ['a', 'b', 'c'],
      category: 'accommodation' as const,
      date: '2026-04-11',
    },
    {
      id: 'e2',
      title: 'Kaiseki Dinner',
      amount: 150,
      paidById: 'b',
      participantIds: ['a', 'b', 'c'],
      category: 'food' as const,
      date: '2026-04-11',
    },
  ];

  const settlements = calculateMinimalSettlements(members, expenses);
  assert.equal(settlements.length, 1);
  assert.deepEqual(settlements[0], {
    fromId: 'c',
    fromName: 'Sora',
    toId: 'a',
    toName: 'Elena',
    amount: 150,
  });
});

test('validation helpers reject invalid trip dates, nonsensical places, empty interests, zero expenses, and malformed contacts', () => {
  assert.equal(isLikelyValidPlaceString('12345'), false);
  assert.equal(isLikelyValidPlaceString('xxxx'), false);
  assert.equal(isLikelyValidPlaceString('Manali'), true);
  assert.equal(isLikelyValidPlaceString('Mysuru & Coorg'), true);

  assert.equal(
    validateTripForm({
      origin: 'Bengaluru',
      destination: 'Mysuru',
      startDate: '2026-05-10',
      endDate: '2026-05-05',
      travelers: 4,
      budget: 8000,
      currency: 'INR',
    }).valid,
    false,
  );
  assert.equal(
    validateTripForm({
      origin: 'Bengaluru',
      destination: '12345',
      startDate: '2026-05-10',
      endDate: '2026-05-12',
      travelers: 4,
      budget: 8000,
      currency: 'INR',
    }).valid,
    false,
  );
  assert.equal(
    validateTripForm({
      origin: 'Bengaluru',
      destination: 'Dubai',
      endingLocation: 'Mumbai',
      startDate: '2026-05-10',
      endDate: '2026-05-14',
      travelers: 2,
      budget: 1500,
      currency: 'USD',
      travelCategory: 'Friends',
      transportationPreference: 'Flight',
      interests: ['Food', 'Shopping'],
    }).valid,
    true,
  );
  assert.equal(
    validateExpenseInput({
      title: 'Dinner',
      amount: 0,
      paidById: 'm1',
      participantIds: ['m1'],
    }).valid,
    false,
  );
  assert.equal(
    validateTrustedContact({
      name: 'Maya Patel',
      relationship: 'Sister',
      phone: 'invalid-phone-xyz',
    }).valid,
    false,
  );
});

import {
  buildDeterministicCategoryBaseline,
  calculatePredictorSummary,
  EXPENSE_CATEGORIES,
  getBudgetAlertLevel,
  mapImportedTripToPredictorInput,
} from './expensePredictor';
import { validateCustomExpenseItem, validateSavedBudgetInput } from './validation';
import type { Trip } from '../types/travel';

test('Smart Expense Predictor guarantees 7-category sum matches totalExpense and checks Goa 4-traveler 3-day INR 8000 scenario', () => {
  const baseCategories = {
    transportation: 2200,
    accommodation: 2400,
    food: 1600,
    attractions: 400,
    entertainment: 300,
    shopping: 200,
    misc: 100,
  };
  // Total base = 7200; add a 400 INR custom scooter rental inside transportation -> total = 7600 (95% -> approaching orange)
  const customExpenses = [
    { id: 'c1', title: 'Scooter Rental', category: 'transportation' as const, amount: 400 },
  ];

  const summaryApproaching = calculatePredictorSummary({
    baseCategories,
    customExpenses,
    availableBudget: 8000,
    travelers: 4,
    days: 3,
    currency: 'INR',
  });

  const sumOfCategories = EXPENSE_CATEGORIES.reduce(
    (sum, cat) => sum + summaryApproaching.categoryTotals[cat.key],
    0,
  );
  assert.equal(sumOfCategories, 7600);
  assert.equal(summaryApproaching.totalExpense, sumOfCategories);
  assert.equal(summaryApproaching.perPersonCost, 1900);
  assert.equal(summaryApproaching.remainingBudget, 400);
  assert.equal(summaryApproaching.utilizationPercent, 95);
  assert.equal(summaryApproaching.alertLevel, 'approaching');

  // Within budget (<= 80%) -> green
  const summaryWithin = calculatePredictorSummary({
    baseCategories: { ...baseCategories, transportation: 600, accommodation: 1800 },
    customExpenses: [],
    availableBudget: 8000,
    travelers: 4,
    days: 3,
    currency: 'INR',
  });
  assert.equal(summaryWithin.totalExpense, 5000);
  assert.equal(summaryWithin.utilizationPercent, 62.5);
  assert.equal(summaryWithin.alertLevel, 'within');

  // Exceeding budget (> 100%) -> red
  const summaryExceeding = calculatePredictorSummary({
    baseCategories,
    customExpenses: [
      { id: 'c2', title: 'Water Sports Bundle', category: 'entertainment', amount: 1600 },
    ],
    availableBudget: 8000,
    travelers: 4,
    days: 3,
    currency: 'INR',
  });
  assert.equal(summaryExceeding.totalExpense, 8800);
  assert.equal(summaryExceeding.remainingBudget, -800);
  assert.equal(summaryExceeding.perPersonCost, 2200);
  assert.equal(summaryExceeding.utilizationPercent, 110);
  assert.equal(summaryExceeding.alertLevel, 'exceeding');
  assert.equal(getBudgetAlertLevel(80, 8000, 6400), 'within');
  assert.equal(getBudgetAlertLevel(80.1, 8000, 6408), 'approaching');
});

test('mapImportedTripToPredictorInput extracts all fields cleanly without double-counting days and budgetBreakdown', () => {
  const trip: Trip = {
    id: 'trip_goa_test',
    userId: 'u1',
    title: 'Goa Coastal Escape',
    origin: 'Pune',
    destination: 'Goa',
    startDate: '2026-12-10',
    endDate: '2026-12-12',
    travelers: 4,
    budget: 8000,
    currency: 'INR',
    status: 'upcoming',
    interests: ['Beaches', 'Food'],
    days: [
      {
        dayNumber: 1,
        title: 'North Goa Coast',
        activities: [
          {
            time: '09:00',
            title: 'Aguada Fort',
            description: 'Historic fort overlooking the sea.',
            estimatedCost: 400,
            category: 'sightseeing',
          },
          {
            time: '18:00',
            title: 'Sunset Beach Shack',
            description: 'Evening chill by the shore.',
            estimatedCost: 500,
            category: 'leisure',
          },
        ],
        foodSuggestion: 'Goan Thali',
        transportTip: 'Rent scooters',
        dayCostEstimate: 2500,
      },
    ],
    budgetBreakdown: {
      currency: 'INR',
      transportation: 2000,
      accommodation: 2400,
      food: 1600,
      activities: 900,
      miscellaneous: 500,
      totalEstimatedCost: 7400,
      perPersonEstimated: 1850,
      remainingBudget: 600,
      availableBudget: 8000,
      utilizationPercent: 92.5,
      travelers: 4,
      isEstimateOnly: true,
    },
    isOfflineCached: false,
  };

  const imported = mapImportedTripToPredictorInput({ kind: 'trip', trip });
  assert.equal(imported.origin, 'Pune');
  assert.equal(imported.destination, 'Goa');
  assert.equal(imported.days, 3);
  assert.equal(imported.travelers, 4);
  assert.equal(imported.rooms, 2);
  assert.equal(imported.currency, 'INR');
  assert.equal(imported.availableBudget, 8000);
  // Total across 7 mapped categories must equal 7400 (must NOT add dayCostEstimate 2500 on top!)
  const importedSum = EXPENSE_CATEGORIES.reduce((s, c) => s + imported.categories[c.key], 0);
  assert.equal(importedSum, 7400);
  assert.equal(imported.existingEstimatedTotal, 7400);
  assert.equal(imported.itineraryHighlights.length, 1);
});

test('buildDeterministicCategoryBaseline & saved budget validation behave cleanly', () => {
  const baseline = buildDeterministicCategoryBaseline({
    days: 3,
    travelers: 4,
    rooms: 2,
    currency: 'INR',
    stayTier: 'budget',
    transportMode: 'bus_train',
  });
  for (const cat of EXPENSE_CATEGORIES) {
    assert.ok(baseline[cat.key] >= 0);
  }
  assert.equal(validateCustomExpenseItem({ title: '', amount: 500 }).valid, false);
  assert.equal(validateCustomExpenseItem({ title: 'Ferry Ticket', amount: 300 }).valid, true);
  assert.equal(
    validateSavedBudgetInput({
      title: 'Goa 3-Day Friends Budget',
      origin: 'Pune',
      destination: 'Goa',
      days: 3,
      travelers: 4,
      rooms: 2,
      availableBudget: 8000,
    }).valid,
    true,
  );
  assert.equal(
    validateSavedBudgetInput({
      title: 'A',
      origin: 'Pune',
      destination: 'Goa',
      days: 3,
      travelers: 4,
      rooms: 2,
      availableBudget: 8000,
    }).valid,
    false,
  );
});

import {
  calculateCategoryBreakdown,
  canRemoveMember,
  generateInviteCode,
} from './splitter';
import { SEED_EXPENSE_GROUPS } from '../data/travelData';
import { validateGroupCreationInput } from './validation';

test('GOA TRIP sample group matches exact totals (INR 4,200), individual shares (INR 1,050), zero-sum balances, and minimal settlements', () => {
  const goaGroup = SEED_EXPENSE_GROUPS.find((g) => g.id === 'grp_goa_trip');
  assert.ok(goaGroup, 'GOA TRIP sample group should exist');

  const totalSpend = goaGroup.expenses.reduce((s, e) => s + e.amount, 0);
  assert.equal(totalSpend, 4200);

  const balances = calculateGroupBalances(goaGroup.members, goaGroup.expenses, []);
  const vrushab = balances.find((b) => b.name === 'Vrushab');
  const shreya = balances.find((b) => b.name === 'Shreya');
  const shreyas = balances.find((b) => b.name === 'Shreyas');
  const member4 = balances.find((b) => b.name === 'Member 4');

  assert.equal(vrushab?.paid, 2000);
  assert.equal(vrushab?.owed, 1050);
  assert.equal(vrushab?.net, 950);

  assert.equal(shreya?.paid, 1000);
  assert.equal(shreya?.owed, 1050);
  assert.equal(shreya?.net, -50);

  assert.equal(shreyas?.paid, 800);
  assert.equal(shreyas?.owed, 1050);
  assert.equal(shreyas?.net, -250);

  assert.equal(member4?.paid, 400);
  assert.equal(member4?.owed, 1050);
  assert.equal(member4?.net, -650);

  const netSum = balances.reduce((s, b) => s + Math.round(b.net * 100), 0);
  assert.equal(netSum, 0);

  const settlements = calculateMinimalSettlements(goaGroup.members, goaGroup.expenses, []);
  assert.equal(settlements.length, 3);
  assert.deepEqual(settlements, [
    { fromId: 'mem_member4', fromName: 'Member 4', toId: 'mem_vrushab', toName: 'Vrushab', amount: 650 },
    { fromId: 'mem_shreyas', fromName: 'Shreyas', toId: 'mem_vrushab', toName: 'Vrushab', amount: 250 },
    { fromId: 'mem_shreya', fromName: 'Shreya', toId: 'mem_vrushab', toName: 'Vrushab', amount: 50 },
  ]);

  // Mark Member 4 -> Vrushab INR 650 as explicitly paid
  const afterOnePaid = calculateMinimalSettlements(goaGroup.members, goaGroup.expenses, [
    {
      id: 'set_1',
      fromId: 'mem_member4',
      fromName: 'Member 4',
      toId: 'mem_vrushab',
      toName: 'Vrushab',
      amount: 650,
      status: 'completed',
      paidDate: '2026-12-12',
    },
  ]);
  assert.equal(afterOnePaid.length, 2);
  const updatedBalances = calculateGroupBalances(goaGroup.members, goaGroup.expenses, [
    {
      id: 'set_1',
      fromId: 'mem_member4',
      fromName: 'Member 4',
      toId: 'mem_vrushab',
      toName: 'Vrushab',
      amount: 650,
      status: 'completed',
      paidDate: '2026-12-12',
    },
  ]);
  assert.equal(updatedBalances.find((b) => b.name === 'Member 4')?.net, 0);
  assert.equal(updatedBalances.find((b) => b.name === 'Vrushab')?.net, 300);
});

test('Custom & Percentage expense splitting modes validate totals and allocate balances accurately', () => {
  const members = [
    { id: 'm1', name: 'Vrushab', role: 'owner' as const },
    { id: 'm2', name: 'Shreya', role: 'member' as const },
    { id: 'm3', name: 'Shreyas', role: 'member' as const },
  ];

  // Reject invalid custom sum and invalid percentage sum
  assert.equal(
    validateExpenseInput({
      title: 'Villa Extra',
      amount: 1000,
      paidById: 'm1',
      participantIds: ['m1', 'm2', 'm3'],
      splitMode: 'custom',
      customShares: { m1: 400, m2: 400, m3: 100 },
    }).valid,
    false,
  );
  assert.equal(
    validateExpenseInput({
      title: 'Cab Split',
      amount: 1000,
      paidById: 'm1',
      participantIds: ['m1', 'm2', 'm3'],
      splitMode: 'percentage',
      percentageShares: { m1: 50, m2: 25, m3: 10 },
    }).valid,
    false,
  );

  // Valid custom + percentage expenses
  const customValid = validateExpenseInput({
    title: 'Shopping Souvenirs',
    amount: 1000,
    paidById: 'm1',
    participantIds: ['m1', 'm2', 'm3'],
    splitMode: 'custom',
    customShares: { m1: 200, m2: 500, m3: 300 },
  });
  const pctValid = validateExpenseInput({
    title: 'Water Sports',
    amount: 1000,
    paidById: 'm2',
    participantIds: ['m1', 'm2', 'm3'],
    splitMode: 'percentage',
    percentageShares: { m1: 50, m2: 30, m3: 20 },
  });
  assert.equal(customValid.valid, true);
  assert.equal(pctValid.valid, true);

  const balances = calculateGroupBalances(members, [
    {
      id: 'e_c',
      title: 'Shopping Souvenirs',
      amount: 1000,
      paidById: 'm1',
      participantIds: ['m1', 'm2', 'm3'],
      category: 'shopping',
      date: '2026-12-11',
      splitMode: 'custom',
      customShares: { m1: 200, m2: 500, m3: 300 },
    },
    {
      id: 'e_p',
      title: 'Water Sports',
      amount: 1000,
      paidById: 'm2',
      participantIds: ['m1', 'm2', 'm3'],
      category: 'entertainment',
      date: '2026-12-11',
      splitMode: 'percentage',
      percentageShares: { m1: 50, m2: 30, m3: 20 },
    },
  ]);

  // m1 paid 1000, owed 200 + 500 = 700 => net +300
  // m2 paid 1000, owed 500 + 300 = 800 => net +200
  // m3 paid 0, owed 300 + 200 = 500 => net -500
  assert.equal(balances.find((b) => b.memberId === 'm1')?.net, 300);
  assert.equal(balances.find((b) => b.memberId === 'm2')?.net, 200);
  assert.equal(balances.find((b) => b.memberId === 'm3')?.net, -500);

  const catBreakdown = calculateCategoryBreakdown([
    {
      id: 'e_c',
      title: 'Shopping Souvenirs',
      amount: 1000,
      paidById: 'm1',
      participantIds: ['m1', 'm2', 'm3'],
      category: 'shopping',
      date: '2026-12-11',
    },
  ]);
  assert.equal(catBreakdown.find((c) => c.key === 'shopping')?.amount, 1000);
  assert.equal(canRemoveMember('m1', members, []).allowed, false); // owner cannot be removed
  assert.equal(canRemoveMember('m3', members, []).allowed, true);
  assert.ok(generateInviteCode('GOA TRIP').startsWith('GOAT-'));
  assert.equal(
    validateGroupCreationInput({
      name: 'Goa Friends',
      destination: 'Goa',
      startDate: '2026-12-10',
      endDate: '2026-12-12',
      memberNames: ['Vrushab', 'Shreya'],
    }).valid,
    true,
  );
});

import {
  applyRecommendationToTrip,
  buildSmartToolPrompt,
  buildTripContextForChat,
  deriveConversationTitle,
  getLanguageOption,
  resolveDestinationCardVisual,
} from './assistant';

test('Tourist Assistant utilities handle trip context, smart tool prompts, Kannada metadata, and immutable itinerary edits', () => {
  const kannada = getLanguageOption('Kannada');
  assert.equal(kannada.nativeLabel, 'ಕನ್ನಡ');
  assert.ok(kannada.scriptHint.includes('ಕನ್ನಡ'));

  const packingPrompt = buildSmartToolPrompt('packing', 'Goa, India', '₹5,000');
  assert.ok(packingPrompt.includes('packing checklist'));
  assert.ok(packingPrompt.includes('Goa, India'));

  const budgetPrompt = buildSmartToolPrompt('budget', 'Goa, India', '₹5,000');
  assert.ok(budgetPrompt.includes('₹5,000'));

  const sampleTrip: Trip = {
    id: 'trip_goa_1',
    userId: 'u1',
    title: 'Goa Heritage & Beach Trip',
    origin: 'Bengaluru',
    destination: 'Goa',
    startDate: '2026-12-10',
    endDate: '2026-12-12',
    travelers: 4,
    budget: 8000,
    currency: 'INR',
    status: 'upcoming',
    interests: ['Beaches', 'Food'],
    days: [
      {
        dayNumber: 1,
        title: 'North Goa Coast',
        activities: [
          {
            time: '09:00 AM',
            title: 'Fort Aguada',
            description: 'Historic seaside fort.',
            estimatedCost: 200,
            category: 'sightseeing',
          },
        ],
        foodSuggestion: 'Goan Fish Thali',
        transportTip: 'Rent scooters near Candolim',
        dayCostEstimate: 1200,
      },
    ],
    isOfflineCached: false,
  };

  const ctx = buildTripContextForChat(sampleTrip);
  assert.ok(ctx);
  assert.equal(ctx.destination, 'Goa');
  assert.equal(ctx.budget, 8000);
  assert.ok(ctx.itinerarySummary.includes('Fort Aguada'));

  const updated = applyRecommendationToTrip(
    sampleTrip,
    {
      title: 'Vinayak Family Restaurant',
      description: 'Authentic Goan coastal thali near Assagao.',
      location: 'Assagao, North Goa',
      category: 'food',
      suggestedTimeSlot: 'afternoon',
      suggestedTimeRange: '01:00 PM – 02:30 PM',
      estimatedCost: 450,
    },
    1,
  );
  // Original trip must remain untouched (immutability)
  assert.equal(sampleTrip.days[0].activities.length, 1);
  assert.equal(sampleTrip.days[0].dayCostEstimate, 1200);
  // Updated trip includes added activity and recalculated day estimate
  assert.equal(updated.days[0].activities.length, 2);
  assert.equal(updated.days[0].dayCostEstimate, 1650);
  assert.equal(updated.days[0].suggestedRestaurants?.[0].name, 'Vinayak Family Restaurant');

  // Visual lookup resolves Kyoto to local verified image and returns null for uncurated cities
  const kyotoImg = resolveDestinationCardVisual('Fushimi Inari', 'Kyoto, Japan');
  assert.ok(kyotoImg && kyotoImg.src.includes('/src/assets/images/'));
  const goaImg = resolveDestinationCardVisual('Fort Aguada', 'Goa, India');
  assert.equal(goaImg, null);

  assert.equal(deriveConversationTitle("What are the best sunset viewpoints?", 'Goa, India'), 'Goa: What are the best sunset viewpoints?');
});

import {
  buildItineraryDraftFromDiscoveredPlace,
  buildPlaceAiQuestionPrompt,
  formatDistanceLabel,
  formatDurationFromMillis,
  haversineDistanceMeters,
  inferCategoryKeyFromPlaceTypes,
  mapGoogleMapsErrorToUserMessage,
  mapGooglePlaceToDiscoveredPlace,
  PLACE_AI_QUESTIONS,
  PLACE_CATEGORIES,
} from './maps';

test('Google Maps Tourist Guide helpers compute distance, map Places fields strictly without fabrication, and build AI/itinerary payloads', () => {
  assert.equal(PLACE_AI_QUESTIONS.length, 5);
  assert.ok(PLACE_CATEGORIES.some((c) => c.key === 'hospital'));
  assert.ok(PLACE_CATEGORIES.some((c) => c.key === 'police'));

  // Haversine Bengaluru MG Road -> Mysuru Palace (~125-145 km straight line)
  const distMeters = haversineDistanceMeters(
    { lat: 12.9716, lng: 77.5946 },
    { lat: 12.3051, lng: 76.6551 },
  );
  assert.ok(distMeters > 110000 && distMeters < 150000);
  assert.equal(formatDistanceLabel(650), '650 m');
  assert.equal(formatDistanceLabel(4250), '4.3 km');
  assert.equal(formatDurationFromMillis(5400000), '1 hr 30 min');
  assert.equal(formatDurationFromMillis(900000), '15 min');

  assert.equal(inferCategoryKeyFromPlaceTypes('restaurant', ['food'], 'all'), 'restaurant');
  assert.equal(inferCategoryKeyFromPlaceTypes('police', ['point_of_interest'], 'all'), 'police');
  assert.equal(inferCategoryKeyFromPlaceTypes('hospital', [], 'all'), 'hospital');

  // Strict Place mapping: omitted rating/photo/hours must NOT be fabricated
  const mappedSparse = mapGooglePlaceToDiscoveredPlace(
    {
      id: 'pl_mysore_1',
      displayName: 'Mysore Palace',
      formattedAddress: 'Sayyaji Rao Rd, Agrahara, Mysuru, Karnataka 570001, India',
      location: { lat: () => 12.3051, lng: () => 76.6551 },
      primaryType: 'historical_landmark',
      primaryTypeDisplayName: 'Historical Landmark',
    },
    { lat: 12.2958, lng: 76.6394 },
    'all',
  );
  assert.ok(mappedSparse);
  assert.equal(mappedSparse.name, 'Mysore Palace');
  assert.equal(mappedSparse.categoryKey, 'attraction');
  assert.equal(mappedSparse.rating, undefined);
  assert.equal(mappedSparse.photoUrl, undefined);
  assert.equal(mappedSparse.isOpenNow, undefined);
  assert.ok(typeof mappedSparse.distanceMeters === 'number' && mappedSparse.distanceMeters > 0);

  // Full Place mapping with photo & rating
  const mappedFull = mapGooglePlaceToDiscoveredPlace({
    id: 'pl_dubai_1',
    displayName: { text: 'Burj Khalifa' },
    formattedAddress: '1 Sheikh Mohammed bin Rashid Blvd, Dubai, UAE',
    location: { lat: 25.1972, lng: 55.2744 },
    rating: 4.74,
    userRatingCount: 150234,
    primaryType: 'tourist_attraction',
    regularOpeningHours: { openNow: true, weekdayDescriptions: ['Monday: Open 24 hours'] },
    photos: [{ getURI: () => 'https://example.com/photo.jpg' }],
    googleMapsURI: 'https://maps.google.com/?cid=123',
  });
  assert.ok(mappedFull);
  assert.equal(mappedFull.rating, 4.7);
  assert.equal(mappedFull.photoUrl, 'https://example.com/photo.jpg');
  assert.equal(mappedFull.isOpenNow, true);

  const aiPrompt = buildPlaceAiQuestionPrompt(
    mappedFull,
    'Dubai, UAE',
    'Tell me the history of this place.',
  );
  assert.ok(aiPrompt.includes('Burj Khalifa'));
  assert.ok(aiPrompt.includes('4.7/5'));

  const draft = buildItineraryDraftFromDiscoveredPlace(mappedSparse, 'Mysuru, India');
  assert.equal(draft.title, 'Mysore Palace');
  assert.equal(draft.category, 'sightseeing');
  assert.ok(draft.location.includes('Mysuru'));

  assert.ok(mapGoogleMapsErrorToUserMessage(new Error('ZERO_RESULTS')).includes('No matching locations'));
  assert.ok(mapGoogleMapsErrorToUserMessage(new Error('REQUEST_DENIED')).includes('authorization'));
});

import {
  BOOKING_CATEGORIES,
  buildBookingPrefillFromTrip,
  buildExternalBookingLinks,
  calculateBookingBudgetComparison,
  mapTransportPreferenceToBookingCategory,
  sanitizeBookingUrl,
} from './booking';
import { validateBookingSearchInput } from './booking';

test('Booking Assistance helpers validate category inputs, sanitize URLs, and build official portals across all 6 modes', () => {
  assert.equal(BOOKING_CATEGORIES.length, 6);
  assert.equal(sanitizeBookingUrl('javascript:alert(1)', 'https://www.google.com/travel/'), 'https://www.google.com/travel/');
  assert.equal(sanitizeBookingUrl('http://insecure.example.com', 'https://www.google.com/travel/'), 'https://www.google.com/travel/');
  assert.equal(sanitizeBookingUrl('https://www.irctc.co.in/nget/train-search', 'https://www.google.com/travel/'), 'https://www.irctc.co.in/nget/train-search');

  // Flight validation: reject returnDate before departureDate
  assert.equal(
    validateBookingSearchInput({
      category: 'flights',
      origin: 'Bengaluru',
      destination: 'Goa',
      departureDate: '2026-12-15',
      returnDate: '2026-12-12',
      isRoundTrip: true,
      travelers: 2,
      travelClass: 'Economy',
      budgetMax: 15000,
      currency: 'INR',
    }).valid,
    false,
  );

  // Hotel validation: reject checkOut <= checkIn
  assert.equal(
    validateBookingSearchInput({
      category: 'hotels',
      origin: '',
      destination: 'Mysuru',
      departureDate: '',
      checkInDate: '2026-12-15',
      checkOutDate: '2026-12-15',
      rooms: 1,
      guests: 2,
      travelers: 2,
      travelClass: '3-Star Comfort',
      budgetMax: 8000,
      currency: 'INR',
    }).valid,
    false,
  );

  // Valid activities search
  assert.equal(
    validateBookingSearchInput({
      category: 'activities',
      origin: '',
      destination: 'Manali',
      departureDate: '',
      preferredDate: '2026-12-16',
      activityCategory: 'Adventure & Outdoor',
      travelers: 3,
      travelClass: 'Adventure & Outdoor',
      budgetMax: 5000,
      currency: 'INR',
    }).valid,
    true,
  );

  // External booking links cover Google Flights, Google Hotels, IRCTC, buses, activities, local transport
  const flightLinks = buildExternalBookingLinks({
    category: 'flights',
    origin: 'Bengaluru',
    destination: 'Goa',
    departureDate: '2026-12-10',
    travelers: 2,
    travelClass: 'Economy',
    budgetMax: 15000,
    currency: 'INR',
  });
  assert.ok(flightLinks.some((l) => l.url.startsWith('https://www.google.com/travel/flights')));

  const hotelLinks = buildExternalBookingLinks({
    category: 'hotels',
    origin: '',
    destination: 'Goa',
    departureDate: '',
    checkInDate: '2026-12-10',
    checkOutDate: '2026-12-13',
    rooms: 1,
    guests: 2,
    travelers: 2,
    travelClass: '3-Star Comfort',
    budgetMax: 12000,
    currency: 'INR',
  });
  assert.ok(hotelLinks.some((l) => l.url.startsWith('https://www.google.com/travel/hotels')));

  const trainLinks = buildExternalBookingLinks({
    category: 'trains',
    origin: 'Bengaluru',
    destination: 'Mysuru',
    departureDate: '2026-12-10',
    travelers: 2,
    travelClass: 'Chair Car (CC)',
    budgetMax: 3000,
    currency: 'INR',
  });
  assert.ok(trainLinks.some((l) => l.url.includes('irctc.co.in')));

  const busLinks = buildExternalBookingLinks({
    category: 'buses',
    origin: 'Bengaluru',
    destination: 'Goa',
    departureDate: '2026-12-10',
    travelers: 2,
    travelClass: 'AC Sleeper',
    budgetMax: 4000,
    currency: 'INR',
  });
  assert.ok(busLinks.some((l) => l.url.includes('redbus.in') || l.url.includes('ksrtc.in')));

  const activityLinks = buildExternalBookingLinks({
    category: 'activities',
    origin: '',
    destination: 'Manali',
    departureDate: '',
    preferredDate: '2026-12-11',
    activityCategory: 'Adventure & Outdoor',
    travelers: 2,
    travelClass: 'Adventure & Outdoor',
    budgetMax: 4000,
    currency: 'INR',
  });
  assert.ok(activityLinks.some((l) => l.url.includes('getyourguide.com')));

  const localLinks = buildExternalBookingLinks({
    category: 'local_transport',
    origin: 'Goa Airport',
    destination: 'Calangute',
    departureDate: '2026-12-10',
    travelers: 2,
    travelClass: 'App Cab / Taxi',
    budgetMax: 2000,
    currency: 'INR',
  });
  assert.ok(localLinks.some((l) => l.url.includes('google.com/maps/dir')));
});

test('Booking Assistance integrates cleanly with Trip Planner prefill and Expense Predictor budget comparison', () => {
  assert.equal(mapTransportPreferenceToBookingCategory('Train / Rail'), 'trains');
  assert.equal(mapTransportPreferenceToBookingCategory('Bus / Coach'), 'buses');
  assert.equal(mapTransportPreferenceToBookingCategory('Flight'), 'flights');

  const sampleTrip: Trip = {
    id: 'trip_mysuru_1',
    userId: 'u1',
    title: 'Mysuru Royal Weekend',
    origin: 'Bengaluru',
    destination: 'Mysuru',
    startDate: '2026-12-18',
    endDate: '2026-12-20',
    travelers: 3,
    budget: 12000,
    currency: 'INR',
    status: 'upcoming',
    transportationPreference: 'Train / Rail',
    interests: ['Historical Places', 'Food'],
    accommodationSuggestions: [
      { name: 'Heritage Inn', area: 'Sayyaji Rao Rd', tier: 'Mid-range', estimatedPerNight: 2200, notes: 'Central' },
    ],
    transportationRecommendations: ['Take Shatabdi Express or Vande Bharat from KSR Bengaluru to Mysuru Junction.'],
    days: [
      {
        dayNumber: 1,
        title: 'Palace & Market',
        attractions: [{ name: 'Mysore Palace', description: 'Royal palace', location: 'Mysuru' }],
        activities: [
          { time: '10:00 AM', title: 'Mysore Palace Tour', description: 'Walk the palace', estimatedCost: 300, category: 'sightseeing' },
        ],
        foodSuggestion: 'Mylari Dosa',
        transportTip: 'Auto-rickshaw',
        dayCostEstimate: 1500,
      },
    ],
    budgetBreakdown: {
      currency: 'INR',
      transportation: 2400,
      accommodation: 4400,
      food: 2200,
      activities: 1200,
      miscellaneous: 600,
      totalEstimatedCost: 10800,
      perPersonEstimated: 3600,
      remainingBudget: 1200,
      availableBudget: 12000,
      utilizationPercent: 90,
      travelers: 3,
      isEstimateOnly: true,
    },
    isOfflineCached: false,
  };

  const prefill = buildBookingPrefillFromTrip({ kind: 'trip', trip: sampleTrip });
  assert.equal(prefill.preferredCategory, 'trains');
  assert.equal(prefill.origin, 'Bengaluru');
  assert.equal(prefill.destination, 'Mysuru');
  assert.equal(prefill.rooms, 2);
  assert.equal(prefill.estimatedTransportCost, 2400);
  assert.equal(prefill.estimatedAccommodationCost, 4400);
  assert.equal(prefill.estimatedActivitiesCost, 1200);
  assert.ok(prefill.recommendedActivities.includes('Mysore Palace'));
  assert.ok(prefill.accommodationRequirements.includes('Heritage Inn'));

  const comparisonWithin = calculateBookingBudgetComparison({
    transportEstimate: 2400,
    accommodationEstimate: 4400,
    activitiesEstimate: 1200,
    travelBudget: 12000,
  });
  assert.equal(comparisonWithin.totalBookingEstimate, 8000);
  assert.equal(comparisonWithin.remainingForFoodAndMisc, 4000);
  assert.equal(comparisonWithin.status, 'within');

  const comparisonExceeding = calculateBookingBudgetComparison({
    transportEstimate: 6000,
    accommodationEstimate: 6000,
    activitiesEstimate: 1500,
    travelBudget: 12000,
  });
  assert.equal(comparisonExceeding.status, 'exceeding');
  assert.equal(comparisonExceeding.remainingForFoodAndMisc, -1500);
});

import {
  buildGoogleMapsDirectionsUrl,
  buildGoogleMapsPinUrl,
  buildMailtoShareHref,
  buildSmsShareHref,
  buildSosSharePayload,
  EMERGENCY_SERVICE_CATEGORIES,
  INDIA_EMERGENCY_DIRECTORY,
  mapEmergencyPlaceResult,
  PRESET_SAFETY_QUESTIONS,
  resolveEmergencyDirectory,
  sanitizePhoneHref,
} from './safety';

test('Travel Safety helpers resolve India and international emergency directories and sanitize explicit tel/SMS/email links', () => {
  assert.equal(EMERGENCY_SERVICE_CATEGORIES.length, 4);
  assert.equal(PRESET_SAFETY_QUESTIONS.length, 5);

  const india = resolveEmergencyDirectory('Bengaluru, Karnataka, India');
  assert.equal(india.countryCode, 'IN');
  assert.equal(india.emergencyResponse, '112');
  assert.ok(india.ambulance.includes('108'));
  assert.ok(india.police.includes('100'));
  assert.ok(india.fire.includes('101'));

  const goa = resolveEmergencyDirectory('Goa');
  assert.equal(goa.countryCode, INDIA_EMERGENCY_DIRECTORY.countryCode);

  const kyoto = resolveEmergencyDirectory('Kyoto, Japan');
  assert.equal(kyoto.countryCode, 'JP');
  assert.equal(kyoto.police, '110');

  assert.equal(sanitizePhoneHref('108 (where available)'), 'tel:108');
  assert.equal(sanitizePhoneHref('+91 98765 43210'), 'tel:+919876543210');
  assert.equal(sanitizePhoneHref('not a phone'), null);

  const pinUrl = buildGoogleMapsPinUrl(12.9716123, 77.5946123);
  assert.equal(pinUrl, 'https://www.google.com/maps?q=12.971612,77.594612');

  const dirUrl = buildGoogleMapsDirectionsUrl(12.98, 77.6, { lat: 12.97, lng: 77.59 });
  assert.ok(dirUrl.startsWith('https://www.google.com/maps/dir/?'));
  assert.ok(dirUrl.includes('origin=12.97%2C77.59'));
  assert.ok(dirUrl.includes('destination=12.98%2C77.6'));

  const gpsShare = buildSosSharePayload({
    travelerName: 'Vrushab',
    contactName: 'Maya',
    coords: { lat: 12.9716, lng: 77.5946 },
    locationLabel: 'MG Road, Bengaluru',
  });
  assert.ok(gpsShare.message.includes('Hi Maya, this is Vrushab'));
  assert.ok(gpsShare.message.includes('12.97160, 77.59460'));
  assert.ok(gpsShare.mapsUrl?.includes('https://www.google.com/maps?q=12.9716,77.5946'));

  const fallbackShare = buildSosSharePayload({
    travelerName: 'Vrushab',
    coords: null,
    locationLabel: 'Goa, India',
  });
  assert.ok(fallbackShare.message.includes('GPS coordinates were unavailable'));
  assert.ok(fallbackShare.mapsUrl?.includes('google.com/maps/search/'));

  const sms = buildSmsShareHref('+91 98765-43210', gpsShare.message);
  assert.ok(sms?.startsWith('sms:+919876543210?body='));
  const mail = buildMailtoShareHref('maya@example.com', gpsShare.title, gpsShare.message);
  assert.ok(mail?.startsWith('mailto:maya%40example.com?subject='));
  assert.equal(buildMailtoShareHref('invalid-email', 'Subj', 'Body'), null);
});

test('mapEmergencyPlaceResult maps verified Google Places data without fabricating missing phone numbers or open status', () => {
  const sparseHospital = mapEmergencyPlaceResult(
    {
      id: 'hosp_1',
      displayName: { text: 'St. Martha Hospital' },
      formattedAddress: 'Nrupathunga Rd, Bengaluru, India',
      location: { lat: () => 12.9725, lng: () => 77.5882 },
    },
    { lat: 12.9716, lng: 77.5946 },
    'hospital',
  );

  assert.ok(sparseHospital);
  assert.equal(sparseHospital.name, 'St. Martha Hospital');
  assert.equal(sparseHospital.category, 'hospital');
  assert.equal(sparseHospital.phoneNumber, undefined);
  assert.equal(sparseHospital.isOpenNow, undefined);
  assert.equal(sparseHospital.source, 'google_places');
  assert.ok(typeof sparseHospital.distanceMeters === 'number' && sparseHospital.distanceMeters > 0);
  assert.ok(sparseHospital.directionsUrl.includes('destination=12.9725%2C77.5882'));

  const policeWithPhone = mapEmergencyPlaceResult(
    {
      id: 'pol_1',
      displayName: 'Cubbon Park Police Station',
      formattedAddress: 'Kasturba Rd, Bengaluru',
      location: { lat: 12.9763, lng: 77.5929 },
      internationalPhoneNumber: '+91 80 2294 2525',
      regularOpeningHours: { openNow: true },
      googleMapsURI: 'https://maps.google.com/?cid=555',
    },
    { lat: 12.9716, lng: 77.5946 },
    'police',
  );

  assert.ok(policeWithPhone);
  assert.equal(policeWithPhone.phoneNumber, '+91 80 2294 2525');
  assert.equal(policeWithPhone.isOpenNow, true);
  assert.equal(policeWithPhone.googleMapsUri, 'https://maps.google.com/?cid=555');

  // Invalid record missing location or name returns null
  assert.equal(mapEmergencyPlaceResult({ displayName: 'Missing Coords' }, null, 'pharmacy'), null);
});

import {
  buildCanonicalConnectionId,
  buildCanonicalThreadId,
  canJoinTravelGroup,
  computeDeterministicCompatibility,
  filterAndSortPartnerProfiles,
  isThreadUnread,
  PARTNER_INTEREST_OPTIONS,
  sanitizeProfilePhotoUrl,
  validatePartnerProfileInput,
  validateTravelGroupInput,
} from './partnerMatching';
import type { TravelPartnerProfile } from '../types/travel';

test('Travel Partner Matching helpers enforce profile/group validation, canonical IDs, capacity limits, privacy filtering, and compatibility scoring', () => {
  assert.equal(PARTNER_INTEREST_OPTIONS.length, 13);
  assert.ok(PARTNER_INTEREST_OPTIONS.includes('Trekking'));
  assert.ok(PARTNER_INTEREST_OPTIONS.includes('Luxury travel'));

  assert.equal(sanitizeProfilePhotoUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeProfilePhotoUrl('http://insecure.example.com/a.jpg'), '');
  assert.equal(
    sanitizeProfilePhotoUrl('https://images.example.com/avatar.jpg'),
    'https://images.example.com/avatar.jpg',
  );

  assert.equal(
    validatePartnerProfileInput({
      displayName: 'Vrushab',
      homeCity: 'Bengaluru',
      preferredDestinations: ['Goa'],
      travelInterests: ['Adventure', 'Beaches'],
      budgetMin: 5000,
      budgetMax: 15000,
      preferredStartDate: '2026-12-10',
      preferredEndDate: '2026-12-15',
      languagesSpoken: ['English', 'Kannada'],
      shortBio: 'Looking to explore Goa cafes, forts, and coastal trails.',
    }).valid,
    true,
  );
  assert.equal(
    validatePartnerProfileInput({
      displayName: 'V',
      homeCity: 'Bengaluru',
      preferredDestinations: [],
      travelInterests: [],
      budgetMin: 20000,
      budgetMax: 10000,
      languagesSpoken: [],
      shortBio: 'short',
    }).valid,
    false,
  );

  // Order-independent canonical IDs prevent duplicate two-way requests
  assert.equal(
    buildCanonicalConnectionId('user_b', 'user_a'),
    buildCanonicalConnectionId('user_a', 'user_b'),
  );
  assert.equal(
    buildCanonicalThreadId('user_b', 'user_a'),
    buildCanonicalThreadId('user_a', 'user_b'),
  );

  // Travel Group validation & capacity enforcement
  assert.equal(
    validateTravelGroupInput({
      groupName: 'Goa Winter Crew',
      destination: 'Goa',
      startDate: '2026-12-10',
      endDate: '2026-12-14',
      maxGroupSize: 4,
      description: 'Heritage walks, beaches, and coastal food trail.',
    }).valid,
    true,
  );
  assert.equal(
    validateTravelGroupInput({
      groupName: 'Solo',
      destination: 'Goa',
      startDate: '2026-12-15',
      endDate: '2026-12-10',
      maxGroupSize: 1,
      description: 'Invalid size and dates',
    }).valid,
    false,
  );

  const fullGroup = {
    maxGroupSize: 2,
    memberUids: ['u1', 'u2'],
    members: [
      { uid: 'u1', displayName: 'A', role: 'creator' as const, joinedAtIso: '2026-01-01' },
      { uid: 'u2', displayName: 'B', role: 'member' as const, joinedAtIso: '2026-01-02' },
    ],
  };
  assert.equal(canJoinTravelGroup(fullGroup, 'u3').allowed, false);
  assert.equal(canJoinTravelGroup(fullGroup, 'u1').allowed, false);
  assert.equal(
    canJoinTravelGroup({ ...fullGroup, maxGroupSize: 3 }, 'u3').allowed,
    true,
  );

  const viewer: TravelPartnerProfile = {
    id: 'u1',
    userId: 'u1',
    displayName: 'Alex',
    homeCity: 'Bengaluru',
    preferredDestinations: ['Goa, India', 'Kyoto, Japan'],
    travelInterests: ['Adventure', 'Food exploration', 'Photography'],
    preferredTravelStyle: 'balanced',
    budgetMin: 800,
    budgetMax: 1500,
    currency: 'USD',
    preferredStartDate: '2026-12-10',
    preferredEndDate: '2026-12-15',
    preferredGroupSize: 'Small Group (3-4)',
    languagesSpoken: ['English'],
    shortBio: 'Slow traveler who loves coastal cafes and photography.',
    isDiscoverable: true,
    isVerifiedProfile: true,
    updatedAtIso: '2026-03-01T00:00:00.000Z',
  };

  const strongMatch: TravelPartnerProfile = {
    ...viewer,
    id: 'u2',
    userId: 'u2',
    displayName: 'Maya',
    preferredDestinations: ['Goa, India'],
    travelInterests: ['Adventure', 'Photography'],
    isVerifiedProfile: false,
  };

  const hiddenProfile: TravelPartnerProfile = {
    ...strongMatch,
    id: 'u3',
    userId: 'u3',
    displayName: 'Hidden User',
    isDiscoverable: false,
  };

  const blockedProfile: TravelPartnerProfile = {
    ...strongMatch,
    id: 'u4',
    userId: 'u4',
    displayName: 'Blocked User',
    isDiscoverable: true,
  };

  const compat = computeDeterministicCompatibility(viewer, strongMatch);
  assert.ok(compat.compatibilityScore >= 75);
  assert.equal(compat.budgetCompatibility, 'High');
  assert.equal(compat.dateCompatibility, 'Overlapping');
  assert.ok(compat.verificationNotice.toLowerCase().includes('unverified'));

  const noProfileCompat = computeDeterministicCompatibility(null, strongMatch);
  assert.equal(noProfileCompat.compatibilityScore, 0);
  assert.equal(noProfileCompat.budgetCompatibility, 'Insufficient Data');

  const filtered = filterAndSortPartnerProfiles({
    profiles: [viewer, strongMatch, hiddenProfile, blockedProfile],
    currentUserId: 'u1',
    blockedUserIds: ['u4'],
    viewerProfile: viewer,
    aiBreakdownsByUserId: {},
    filters: {
      destinationQuery: 'Goa',
      startDate: '2026-12-11',
      endDate: '2026-12-14',
      maxBudgetUsd: 1200,
      interests: ['Photography'],
      travelStyle: 'all',
      sortBy: 'compatibility',
    },
  });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].profile.userId, 'u2');

  assert.equal(
    isThreadUnread(
      {
        id: 'thr_u1_u2',
        connectionId: 'conn_u1_u2',
        participantUids: ['u1', 'u2'],
        participantNames: { u1: 'Alex', u2: 'Maya' },
        lastMessageText: 'See you at 9am!',
        lastMessageAtIso: '2026-03-02T10:00:00.000Z',
        lastMessageSenderUid: 'u2',
        lastReadAtByUid: { u1: '2026-03-01T10:00:00.000Z' },
      },
      'u1',
    ),
    true,
  );
  assert.equal(
    isThreadUnread(
      {
        id: 'thr_u1_u2',
        connectionId: 'conn_u1_u2',
        participantUids: ['u1', 'u2'],
        participantNames: { u1: 'Alex', u2: 'Maya' },
        lastMessageText: 'Sounds good!',
        lastMessageAtIso: '2026-03-02T10:00:00.000Z',
        lastMessageSenderUid: 'u1',
        lastReadAtByUid: { u1: '2026-03-01T10:00:00.000Z' },
      },
      'u1',
    ),
    false,
  );
});

test('tripPlannerService safeParseJson strips markdown fences cleanly', () => {
  const plain = safeParseJson<{ ok: boolean }>('{"ok":true}');
  assert.equal(plain.ok, true);

  const fenced = safeParseJson<{ items: number[] }>('```json\n{"items":[1,2,3]}\n```');
  assert.deepEqual(fenced.items, [1, 2, 3]);
});

test('tripPlannerService classifies 404, timeout, and 500 errors and redacts secrets in logs', () => {
  assert.equal(isModelNotFoundError({ status: 404 }), true);
  assert.equal(isModelNotFoundError(new Error('NOT_FOUND: model was not found')), true);
  assert.equal(isModelNotFoundError(new Error('quota exceeded')), false);

  assert.equal(isRequestTimeoutError({ status: 504 }), true);
  const timeoutErr = new Error('Gemini request timed out');
  timeoutErr.name = 'TimeoutError';
  assert.equal(isRequestTimeoutError(timeoutErr), true);

  assert.equal(isServerInternalError({ status: 500 }), true);
  assert.equal(isServerInternalError(new Error('{"error":{"code":500,"status":"INTERNAL"}}')), true);

  const fakeErr = new Error(
    'Upstream failed with key AIzaSyAbCdEfGhIjKlMnOpQrStUvWxYz123456 and Authorization Bearer secretToken.123.xyz on ?key=mySecretKeyValue',
  );
  const sanitized = sanitizeGeminiErrorForLog(fakeErr);
  assert.ok(!sanitized.errorMessage.includes('AIzaSyAbCdEfGhIjKlMnOpQrStUvWxYz123456'));
  assert.ok(!sanitized.errorMessage.includes('secretToken.123.xyz'));
  assert.ok(!sanitized.errorMessage.includes('mySecretKeyValue'));
  assert.ok(sanitized.errorMessage.includes('[REDACTED_KEY]'));
  assert.ok(sanitized.errorMessage.includes('Bearer [REDACTED]'));
});
