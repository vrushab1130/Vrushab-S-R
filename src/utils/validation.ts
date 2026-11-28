export const BLUEPRINT_LIMITS = {
  idMax: 128,
  idPattern: /^[a-zA-Z0-9_-]+$/,
  titleMax: 160,
  cityMax: 120,
  dateMax: 32,
  maxTravelers: 50,
  maxBudget: 10000000,
  maxInterests: 15,
  maxMembers: 20,
  maxExpenses: 100,
  contactNameMax: 120,
  phoneMax: 40,
  emailMax: 160,
  messageMax: 360,
};

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

export function isLikelyValidPlaceString(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.length < 2 || trimmed.length > BLUEPRINT_LIMITS.cityMax) {
    return false;
  }
  // Must contain alphabetic characters and not be purely numbers/symbols
  if (!/[a-zA-Z\u00C0-\u024F\u0900-\u097F]/.test(trimmed)) {
    return false;
  }
  if (/^\d+$/.test(trimmed)) {
    return false;
  }
  // Reject repeated identical character strings like "aaaa" or "xxxx"
  const compact = trimmed.replace(/[^a-zA-Z]/g, '').toLowerCase();
  if (compact.length >= 3 && new Set(compact).size === 1) {
    return false;
  }
  return true;
}

export function validateTripForm(input: {
  origin: string;
  destination: string;
  endingLocation?: string;
  startDate: string;
  endDate: string;
  travelers: number;
  budget: number;
  currency?: string;
  travelCategory?: string;
  transportationPreference?: string;
  interests?: string[];
}): ValidationResult {
  const origin = input.origin.trim();
  const destination = input.destination.trim();
  const endingLocation = (input.endingLocation || '').trim();

  if (!isLikelyValidPlaceString(origin)) {
    return { valid: false, error: 'Please enter a valid starting location (2–120 characters).' };
  }
  if (!isLikelyValidPlaceString(destination)) {
    return {
      valid: false,
      error: 'Please enter a valid destination city, region, or country (2–120 characters).',
    };
  }
  if (endingLocation && !isLikelyValidPlaceString(endingLocation)) {
    return {
      valid: false,
      error: 'Please enter a valid ending location or leave it blank to return to your starting city.',
    };
  }
  if (!input.startDate || !input.endDate) {
    return { valid: false, error: 'Please select both departure and return dates.' };
  }
  if (input.endDate < input.startDate) {
    return { valid: false, error: 'Return date cannot be earlier than the departure date.' };
  }
  const daySpan =
    Math.round(
      (new Date(input.endDate).getTime() - new Date(input.startDate).getTime()) /
        (1000 * 60 * 60 * 24),
    ) + 1;
  if (!Number.isFinite(daySpan) || daySpan < 1) {
    return { valid: false, error: 'Please select valid travel dates.' };
  }
  if (daySpan > 14) {
    return { valid: false, error: 'AI itinerary generation supports trips up to 14 days.' };
  }
  if (!Number.isFinite(input.travelers) || input.travelers < 1 || input.travelers > BLUEPRINT_LIMITS.maxTravelers) {
    return { valid: false, error: 'Number of travelers must be between 1 and 50.' };
  }
  const minBudget = input.currency === 'INR' || input.currency === 'JPY' ? 100 : 10;
  if (!Number.isFinite(input.budget) || input.budget < minBudget || input.budget > BLUEPRINT_LIMITS.maxBudget) {
    return {
      valid: false,
      error: `Please enter a realistic total budget of at least ${minBudget} ${input.currency || 'INR'}.`,
    };
  }
  if (input.travelCategory !== undefined && !input.travelCategory.trim()) {
    return { valid: false, error: 'Please select a travel category.' };
  }
  if (input.transportationPreference !== undefined && !input.transportationPreference.trim()) {
    return { valid: false, error: 'Please select a transportation preference.' };
  }
  if (input.interests !== undefined && input.interests.length === 0) {
    return { valid: false, error: 'Please select at least one travel interest.' };
  }
  return { valid: true };
}

export function validateExpenseInput(input: {
  title: string;
  amount: number;
  paidById: string;
  participantIds: string[];
  splitMode?: 'equal' | 'custom' | 'percentage';
  customShares?: Record<string, number>;
  percentageShares?: Record<string, number>;
}): ValidationResult {
  const title = input.title.trim();
  if (title.length < 1 || title.length > 100) {
    return { valid: false, error: 'Expense title must be 1–100 characters.' };
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0 || input.amount > 10000000) {
    return { valid: false, error: 'Expense amount must be greater than zero.' };
  }
  if (!input.paidById) {
    return { valid: false, error: 'Select who paid for this expense.' };
  }
  if (!input.participantIds || input.participantIds.length === 0) {
    return { valid: false, error: 'Select at least one participant to split the expense.' };
  }
  if (input.splitMode === 'custom') {
    const shares = input.customShares || {};
    let sum = 0;
    for (const id of input.participantIds) {
      const val = Number(shares[id] ?? 0);
      if (!Number.isFinite(val) || val < 0) {
        return { valid: false, error: 'Custom shares must be valid non-negative numbers.' };
      }
      sum += val;
    }
    if (Math.abs(sum - input.amount) > 0.02) {
      return {
        valid: false,
        error: `Custom shares (${sum.toFixed(2)}) must add up to total amount (${input.amount.toFixed(2)}).`,
      };
    }
  }
  if (input.splitMode === 'percentage') {
    const pcts = input.percentageShares || {};
    let pctSum = 0;
    for (const id of input.participantIds) {
      const val = Number(pcts[id] ?? 0);
      if (!Number.isFinite(val) || val < 0 || val > 100) {
        return { valid: false, error: 'Each participant percentage must be between 0% and 100%.' };
      }
      pctSum += val;
    }
    if (Math.abs(pctSum - 100) > 0.1) {
      return {
        valid: false,
        error: `Percentage shares (${pctSum.toFixed(1)}%) must add up to 100%.`,
      };
    }
  }
  return { valid: true };
}

export function validateGroupCreationInput(input: {
  name: string;
  destination: string;
  startDate?: string;
  endDate?: string;
  memberNames: string[];
}): ValidationResult {
  const name = input.name.trim();
  if (name.length < 2 || name.length > 140) {
    return { valid: false, error: 'Enter a group name (2–140 characters).' };
  }
  if (!isLikelyValidPlaceString(input.destination)) {
    return { valid: false, error: 'Enter a valid group destination (2–120 characters).' };
  }
  if (input.startDate && input.endDate && input.endDate < input.startDate) {
    return { valid: false, error: 'Group end date cannot be earlier than start date.' };
  }
  const cleanMembers = input.memberNames.map((n) => n.trim()).filter(Boolean);
  if (cleanMembers.length < 2 || cleanMembers.length > 20) {
    return { valid: false, error: 'Include between 2 and 20 members in the group.' };
  }
  return { valid: true };
}

export function validateTrustedContact(input: {
  name: string;
  relationship: string;
  phone: string;
  email?: string;
}): ValidationResult {
  if (input.name.trim().length < 2 || input.name.trim().length > BLUEPRINT_LIMITS.contactNameMax) {
    return { valid: false, error: 'Contact name must be 2–120 characters.' };
  }
  if (input.relationship.trim().length < 2 || input.relationship.trim().length > 60) {
    return { valid: false, error: 'Relationship must be 2–60 characters.' };
  }
  const phone = input.phone.trim();
  if (phone.length < 5 || phone.length > BLUEPRINT_LIMITS.phoneMax || !/^[+\d\s()-]+$/.test(phone)) {
    return { valid: false, error: 'Enter a valid phone number (e.g., +1 415 555 0192).' };
  }
  if (input.email && input.email.trim().length > 0) {
    const email = input.email.trim();
    if (email.length > BLUEPRINT_LIMITS.emailMax || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { valid: false, error: 'Enter a valid email address.' };
    }
  }
  return { valid: true };
}

export function validateCustomExpenseItem(input: {
  title: string;
  amount: number;
}): ValidationResult {
  const title = input.title.trim();
  if (title.length < 1 || title.length > 80) {
    return { valid: false, error: 'Custom expense title must be 1–80 characters.' };
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0 || input.amount > BLUEPRINT_LIMITS.maxBudget) {
    return { valid: false, error: 'Custom expense amount must be greater than zero.' };
  }
  return { valid: true };
}

export function validateSavedBudgetInput(input: {
  title: string;
  origin: string;
  destination: string;
  days: number;
  travelers: number;
  rooms: number;
  availableBudget: number;
}): ValidationResult {
  const title = input.title.trim();
  if (title.length < 2 || title.length > BLUEPRINT_LIMITS.titleMax) {
    return { valid: false, error: 'Budget title must be 2–160 characters.' };
  }
  if (!isLikelyValidPlaceString(input.destination)) {
    return { valid: false, error: 'Enter a valid destination name (2–120 characters).' };
  }
  if (input.origin.trim() && !isLikelyValidPlaceString(input.origin)) {
    return { valid: false, error: 'Enter a valid starting location or leave it blank.' };
  }
  if (!Number.isFinite(input.days) || input.days < 1 || input.days > 60) {
    return { valid: false, error: 'Duration must be between 1 and 60 days.' };
  }
  if (!Number.isFinite(input.travelers) || input.travelers < 1 || input.travelers > BLUEPRINT_LIMITS.maxTravelers) {
    return { valid: false, error: 'Travelers must be between 1 and 50.' };
  }
  if (!Number.isFinite(input.rooms) || input.rooms < 1 || input.rooms > BLUEPRINT_LIMITS.maxTravelers) {
    return { valid: false, error: 'Rooms must be between 1 and 50.' };
  }
  if (!Number.isFinite(input.availableBudget) || input.availableBudget < 0 || input.availableBudget > BLUEPRINT_LIMITS.maxBudget) {
    return { valid: false, error: 'Available budget must be between 0 and 10,000,000.' };
  }
  return { valid: true };
}

export function sanitizeFirestoreId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, BLUEPRINT_LIMITS.idMax);
  return cleaned || `id_${Date.now()}`;
}
