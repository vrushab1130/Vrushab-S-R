import { SAMPLE_TRAVELER_PROFILES } from '../data/travelData';
import type {
  CurrencyCode,
  PartnerChatThread,
  PartnerCompatibilityBreakdown,
  PartnerPreferredGroupSize,
  TravelPartnerGroup,
  TravelPartnerProfile,
  TravelStyle,
} from '../types/travel';
import { sanitizeFirestoreId } from './validation';

const USD_CONVERSION_RATES: Record<CurrencyCode, number> = {
  USD: 1,
  EUR: 0.92,
  GBP: 0.79,
  INR: 84.5,
  JPY: 152,
};

export const PARTNER_INTEREST_OPTIONS: string[] = [
  'Adventure',
  'Trekking',
  'Nature',
  'Beaches',
  'Historical places',
  'Photography',
  'Food exploration',
  'Shopping',
  'Wildlife',
  'Cultural experiences',
  'Road trips',
  'Budget travel',
  'Luxury travel',
];

export const PARTNER_TRAVEL_STYLES: { value: TravelStyle; label: string }[] = [
  { value: 'balanced', label: 'Balanced Explorer' },
  { value: 'adventure', label: 'Adventure & Outdoor' },
  { value: 'cultural', label: 'Cultural & Heritage' },
  { value: 'backpacker', label: 'Backpacker / Budget' },
  { value: 'luxury', label: 'Luxury & Comfort' },
];

export const PARTNER_GROUP_SIZE_OPTIONS: PartnerPreferredGroupSize[] = [
  'Solo Companion (2 total)',
  'Small Group (3-4)',
  'Medium Group (5-8)',
  'Flexible',
];

export const PARTNER_LANGUAGE_OPTIONS: string[] = [
  'English',
  'Hindi',
  'Kannada',
  'Tamil',
  'Telugu',
  'Spanish',
  'French',
  'Japanese',
  'German',
  'Arabic',
];

export const PARTNER_REPORT_REASONS: string[] = [
  'Spam or promotional solicitation',
  'Harassment or inappropriate messages',
  'Suspected fake or misleading profile',
  'Unsafe meetup request or scam behavior',
  'Other safety concern',
];

export function sanitizeProfilePhotoUrl(rawUrl?: string | null): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/src/assets/images/')) {
    return trimmed.slice(0, 260);
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString().slice(0, 400);
    }
  } catch {
    return '';
  }
  return '';
}

export function convertToUsd(amount: number, currency: CurrencyCode): number {
  const rate = USD_CONVERSION_RATES[currency] || 1;
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.round((amount / rate) * 100) / 100;
}

export function buildCanonicalConnectionId(uidA: string, uidB: string): string {
  const a = sanitizeFirestoreId(uidA).slice(0, 48);
  const b = sanitizeFirestoreId(uidB).slice(0, 48);
  const [first, second] = a <= b ? [a, b] : [b, a];
  return sanitizeFirestoreId(`conn_${first}_${second}`).slice(0, 120);
}

export function buildCanonicalThreadId(uidA: string, uidB: string): string {
  const a = sanitizeFirestoreId(uidA).slice(0, 48);
  const b = sanitizeFirestoreId(uidB).slice(0, 48);
  const [first, second] = a <= b ? [a, b] : [b, a];
  return sanitizeFirestoreId(`thr_${first}_${second}`).slice(0, 120);
}

export function validatePartnerProfileInput(input: {
  displayName: string;
  homeCity: string;
  preferredDestinations: string[];
  travelInterests: string[];
  budgetMin: number;
  budgetMax: number;
  preferredStartDate?: string;
  preferredEndDate?: string;
  age?: number;
  photoUrl?: string;
  languagesSpoken: string[];
  shortBio: string;
}): { valid: boolean; error?: string } {
  if (!input.displayName.trim() || input.displayName.trim().length < 2) {
    return { valid: false, error: 'Display name must be at least 2 characters.' };
  }
  if (!input.homeCity.trim() || input.homeCity.trim().length < 2) {
    return { valid: false, error: 'Home city is required.' };
  }
  if (input.preferredDestinations.length === 0) {
    return { valid: false, error: 'Add at least one preferred destination.' };
  }
  if (input.travelInterests.length === 0) {
    return { valid: false, error: 'Select at least one travel interest.' };
  }
  if (typeof input.age === 'number' && Number.isFinite(input.age)) {
    if (input.age < 18 || input.age > 110) {
      return { valid: false, error: 'Age must be between 18 and 110 if provided.' };
    }
  }
  if (input.photoUrl && input.photoUrl.trim() && !sanitizeProfilePhotoUrl(input.photoUrl)) {
    return {
      valid: false,
      error: 'Profile photo URL must use https:// (or leave blank).',
    };
  }
  if (!Number.isFinite(input.budgetMin) || !Number.isFinite(input.budgetMax) || input.budgetMin < 0 || input.budgetMax <= 0) {
    return { valid: false, error: 'Provide a valid preferred budget range.' };
  }
  if (input.budgetMin > input.budgetMax) {
    return { valid: false, error: 'Minimum budget cannot exceed maximum budget.' };
  }
  if (input.preferredStartDate && input.preferredEndDate && input.preferredEndDate < input.preferredStartDate) {
    return { valid: false, error: 'Preferred end date cannot be before start date.' };
  }
  if (input.languagesSpoken.length === 0) {
    return { valid: false, error: 'Select or enter at least one language spoken.' };
  }
  if (!input.shortBio.trim() || input.shortBio.trim().length < 10) {
    return { valid: false, error: 'Write a short introduction (at least 10 characters).' };
  }
  return { valid: true };
}

export function validateTravelGroupInput(input: {
  groupName: string;
  destination: string;
  startDate: string;
  endDate: string;
  maxGroupSize: number;
  description: string;
}): { valid: boolean; error?: string } {
  if (!input.groupName.trim() || input.groupName.trim().length < 3) {
    return { valid: false, error: 'Group name must be at least 3 characters.' };
  }
  if (!input.destination.trim() || input.destination.trim().length < 2) {
    return { valid: false, error: 'Destination is required for a travel group.' };
  }
  if (!input.startDate || !input.endDate) {
    return { valid: false, error: 'Both start and end travel dates are required.' };
  }
  if (input.endDate < input.startDate) {
    return { valid: false, error: 'Group end date cannot be earlier than start date.' };
  }
  if (!Number.isFinite(input.maxGroupSize) || input.maxGroupSize < 2 || input.maxGroupSize > 20) {
    return { valid: false, error: 'Maximum group size must be between 2 and 20 travelers.' };
  }
  if (!input.description.trim() || input.description.trim().length < 10) {
    return { valid: false, error: 'Add a short group description (at least 10 characters).' };
  }
  return { valid: true };
}

export function canJoinTravelGroup(
  group: Pick<TravelPartnerGroup, 'memberUids' | 'members' | 'maxGroupSize'>,
  userId: string,
): { allowed: boolean; reason?: string } {
  const currentCount = Math.max(group.memberUids.length, group.members.length);
  if (group.memberUids.includes(userId) || group.members.some((m) => m.uid === userId)) {
    return { allowed: false, reason: 'You are already a member of this group.' };
  }
  if (currentCount >= group.maxGroupSize) {
    return {
      allowed: false,
      reason: `This group has reached its maximum capacity (${group.maxGroupSize} travelers).`,
    };
  }
  return { allowed: true };
}

function normalizeToken(value: string): string {
  return value.trim().toLowerCase();
}

function datesOverlapDays(
  aStart?: string,
  aEnd?: string,
  bStart?: string,
  bEnd?: string,
): { status: PartnerCompatibilityBreakdown['dateCompatibility']; overlapDays: number; note: string } {
  if (!aStart || !aEnd || !bStart || !bEnd) {
    return {
      status: 'Insufficient Data',
      overlapDays: 0,
      note: 'One or both profiles have not specified exact travel dates yet.',
    };
  }
  const s1 = Date.parse(aStart);
  const e1 = Date.parse(aEnd);
  const s2 = Date.parse(bStart);
  const e2 = Date.parse(bEnd);
  if (!Number.isFinite(s1) || !Number.isFinite(e1) || !Number.isFinite(s2) || !Number.isFinite(e2)) {
    return {
      status: 'Insufficient Data',
      overlapDays: 0,
      note: 'Travel dates could not be compared automatically.',
    };
  }
  const overlapStart = Math.max(s1, s2);
  const overlapEnd = Math.min(e1, e2);
  if (overlapEnd >= overlapStart) {
    const days = Math.max(1, Math.round((overlapEnd - overlapStart) / 86400000) + 1);
    return {
      status: 'Overlapping',
      overlapDays: days,
      note: `${days} overlapping travel day${days === 1 ? '' : 's'} (${bStart} to ${bEnd}).`,
    };
  }
  const gapDays = Math.round((overlapStart - overlapEnd) / 86400000);
  if (gapDays <= 14) {
    return {
      status: 'Near Match',
      overlapDays: 0,
      note: `Dates are within ${gapDays} day${gapDays === 1 ? '' : 's'} of each other.`,
    };
  }
  return {
    status: 'Different Dates',
    overlapDays: 0,
    note: `Scheduled ${gapDays} days apart (${bStart} to ${bEnd}).`,
  };
}

export function computeDeterministicCompatibility(
  viewer: TravelPartnerProfile | null,
  candidate: TravelPartnerProfile,
): PartnerCompatibilityBreakdown {
  if (!viewer) {
    return {
      targetUserId: candidate.userId,
      compatibilityScore: 0,
      matchingDestinations: [],
      sharedInterests: [],
      budgetCompatibility: 'Insufficient Data',
      budgetCompatibilityNote: 'Create your Travel Partner Profile to compute budget compatibility.',
      dateCompatibility: 'Insufficient Data',
      dateCompatibilityNote: 'Create your Travel Partner Profile to check travel date overlap.',
      suggestedReasons: [
        'Complete your own Travel Partner Profile to unlock personalized AI compatibility scoring.',
      ],
      verificationNotice: candidate.isVerifiedProfile
        ? 'Signed-in discoverable profile. Create your profile to evaluate compatibility.'
        : 'Unverified sample community profile. Do not treat sample profiles as verified matches.',
      isAiGenerated: false,
    };
  }

  // Destination match (0-30 pts)
  const viewerDests = viewer.preferredDestinations.map(normalizeToken).filter(Boolean);
  const matchingDestinations = candidate.preferredDestinations.filter((candDest) => {
    const cNorm = normalizeToken(candDest);
    return viewerDests.some((vd) => vd.includes(cNorm) || cNorm.includes(vd));
  });
  const destScore = matchingDestinations.length > 0 ? 30 : 0;

  // Shared interests (0-25 pts)
  const viewerInterests = new Set(viewer.travelInterests.map(normalizeToken));
  const sharedInterests = candidate.travelInterests.filter((interest) =>
    viewerInterests.has(normalizeToken(interest)),
  );
  const interestDenom = Math.max(
    1,
    Math.min(viewer.travelInterests.length, candidate.travelInterests.length, 4),
  );
  const interestScore = Math.min(25, Math.round((sharedInterests.length / interestDenom) * 25));

  // Budget overlap in USD (0-18 pts)
  const vMinUsd = convertToUsd(viewer.budgetMin, viewer.currency);
  const vMaxUsd = convertToUsd(viewer.budgetMax, viewer.currency);
  const cMinUsd = convertToUsd(candidate.budgetMin, candidate.currency);
  const cMaxUsd = convertToUsd(candidate.budgetMax, candidate.currency);
  let budgetScore = 0;
  let budgetCompatibility: PartnerCompatibilityBreakdown['budgetCompatibility'] = 'Insufficient Data';
  let budgetCompatibilityNote = 'Budget range not fully specified.';

  if (vMaxUsd > 0 && cMaxUsd > 0) {
    const overlapMin = Math.max(vMinUsd, cMinUsd);
    const overlapMax = Math.min(vMaxUsd, cMaxUsd);
    if (overlapMax >= overlapMin) {
      budgetScore = 18;
      budgetCompatibility = 'High';
      budgetCompatibilityNote = 'Preferred budget ranges overlap directly.';
    } else {
      const gapRatio =
        (overlapMin - overlapMax) / Math.max(1, Math.min(vMaxUsd, cMaxUsd));
      if (gapRatio <= 0.35) {
        budgetScore = 10;
        budgetCompatibility = 'Moderate';
        budgetCompatibilityNote = 'Budgets are within ~35% of each other.';
      } else {
        budgetScore = 3;
        budgetCompatibility = 'Low';
        budgetCompatibilityNote = 'Budget expectations differ noticeably.';
      }
    }
  }

  // Date overlap (0-14 pts)
  const dateEval = datesOverlapDays(
    viewer.preferredStartDate,
    viewer.preferredEndDate,
    candidate.preferredStartDate,
    candidate.preferredEndDate,
  );
  const dateScore =
    dateEval.status === 'Overlapping'
      ? 14
      : dateEval.status === 'Near Match'
        ? 8
        : dateEval.status === 'Insufficient Data'
          ? 2
          : 0;

  // Travel style + group size + language (0-13 pts)
  const styleScore = viewer.preferredTravelStyle === candidate.preferredTravelStyle ? 6 : 2;
  const groupScore =
    viewer.preferredGroupSize === candidate.preferredGroupSize ||
    viewer.preferredGroupSize === 'Flexible' ||
    candidate.preferredGroupSize === 'Flexible'
      ? 3
      : 0;
  const viewerLangs = new Set(viewer.languagesSpoken.map(normalizeToken));
  const sharedLanguages = candidate.languagesSpoken.filter((l) =>
    viewerLangs.has(normalizeToken(l)),
  );
  const langScore = sharedLanguages.length > 0 ? 4 : 0;

  const rawTotal = destScore + interestScore + budgetScore + dateScore + styleScore + groupScore + langScore;
  const compatibilityScore = Math.max(0, Math.min(100, Math.round(rawTotal)));

  const suggestedReasons: string[] = [];
  if (matchingDestinations.length > 0) {
    suggestedReasons.push(`Shared destination focus: ${matchingDestinations.join(', ')}.`);
  }
  if (sharedInterests.length > 0) {
    suggestedReasons.push(`Common interests: ${sharedInterests.slice(0, 4).join(', ')}.`);
  }
  if (sharedLanguages.length > 0) {
    suggestedReasons.push(`Common language(s): ${sharedLanguages.join(', ')}.`);
  }
  if (dateEval.status === 'Overlapping') {
    suggestedReasons.push(dateEval.note);
  }
  if (suggestedReasons.length === 0) {
    suggestedReasons.push(
      'Limited preference overlap so far; review profile notes before sending a request.',
    );
  }

  return {
    targetUserId: candidate.userId,
    compatibilityScore,
    matchingDestinations,
    sharedInterests,
    budgetCompatibility,
    budgetCompatibilityNote,
    dateCompatibility: dateEval.status,
    dateCompatibilityNote: dateEval.note,
    suggestedReasons,
    verificationNotice: candidate.isVerifiedProfile
      ? 'Baseline preference comparison from explicitly shared profile fields.'
      : 'Unverified demo sample profile — compatibility is illustrative only and does not represent a verified traveler.',
    isAiGenerated: false,
  };
}

export interface PartnerDiscoveryFilters {
  destinationQuery: string;
  startDate: string;
  endDate: string;
  maxBudgetUsd: number | null;
  interests: string[];
  travelStyle: 'all' | TravelStyle;
  sortBy: 'compatibility' | 'recent' | 'budget_low';
}

export function filterAndSortPartnerProfiles(opts: {
  profiles: TravelPartnerProfile[];
  currentUserId: string;
  blockedUserIds: string[];
  viewerProfile: TravelPartnerProfile | null;
  aiBreakdownsByUserId: Record<string, PartnerCompatibilityBreakdown>;
  filters: PartnerDiscoveryFilters;
}): Array<{ profile: TravelPartnerProfile; match: PartnerCompatibilityBreakdown }> {
  const blockedSet = new Set(opts.blockedUserIds);
  const destQ = normalizeToken(opts.filters.destinationQuery);
  const interestFilters = opts.filters.interests.map(normalizeToken);

  const enriched = opts.profiles
    .filter((p) => p.isDiscoverable === true)
    .filter((p) => p.userId !== opts.currentUserId && !blockedSet.has(p.userId))
    .filter((p) => {
      if (opts.filters.travelStyle !== 'all' && p.preferredTravelStyle !== opts.filters.travelStyle) {
        return false;
      }
      if (destQ) {
        const matchesDest =
          p.preferredDestinations.some((d) => normalizeToken(d).includes(destQ)) ||
          normalizeToken(p.homeCity).includes(destQ) ||
          normalizeToken(p.displayName).includes(destQ);
        if (!matchesDest) return false;
      }
      if (interestFilters.length > 0) {
        const pInterests = p.travelInterests.map(normalizeToken);
        const hasAllOrAny = interestFilters.some((f) => pInterests.includes(f));
        if (!hasAllOrAny) return false;
      }
      if (opts.filters.maxBudgetUsd && opts.filters.maxBudgetUsd > 0) {
        const candMinUsd = convertToUsd(p.budgetMin, p.currency);
        if (candMinUsd > opts.filters.maxBudgetUsd) return false;
      }
      if (opts.filters.startDate || opts.filters.endDate) {
        if (!p.preferredStartDate || !p.preferredEndDate) return false;
        const fStart = opts.filters.startDate || opts.filters.endDate;
        const fEnd = opts.filters.endDate || opts.filters.startDate;
        if (p.preferredEndDate < fStart || p.preferredStartDate > fEnd) return false;
      }
      return true;
    })
    .map((profile) => {
      const match =
        opts.aiBreakdownsByUserId[profile.userId] ||
        computeDeterministicCompatibility(opts.viewerProfile, profile);
      return { profile, match };
    });

  enriched.sort((a, b) => {
    if (opts.filters.sortBy === 'recent') {
      return (b.profile.updatedAtIso || '').localeCompare(a.profile.updatedAtIso || '');
    }
    if (opts.filters.sortBy === 'budget_low') {
      return (
        convertToUsd(a.profile.budgetMin, a.profile.currency) -
        convertToUsd(b.profile.budgetMin, b.profile.currency)
      );
    }
    return b.match.compatibilityScore - a.match.compatibilityScore;
  });

  return enriched;
}

export function isThreadUnread(thread: PartnerChatThread, currentUid: string): boolean {
  if (!thread.lastMessageAtIso || !thread.lastMessageSenderUid) return false;
  if (thread.lastMessageSenderUid === currentUid) return false;
  const lastRead = thread.lastReadAtByUid?.[currentUid] || '';
  return thread.lastMessageAtIso > lastRead;
}

export function getCommunitySamplePartnerProfiles(): TravelPartnerProfile[] {
  return SAMPLE_TRAVELER_PROFILES.map((s) => {
    const [startRaw, endRaw] = s.travelDates.split(' to ').map((part) => part.trim());
    return {
      id: `sample_${s.id}`,
      userId: s.id,
      displayName: s.name,
      age: s.age,
      homeCity: s.homeCity,
      preferredDestinations: [s.destination],
      travelInterests: s.interests,
      preferredTravelStyle: s.style,
      budgetMin: Math.round(s.budgetUsd * 0.8),
      budgetMax: s.budgetUsd,
      currency: 'USD',
      preferredStartDate: startRaw || undefined,
      preferredEndDate: endRaw || undefined,
      preferredGroupSize: 'Small Group (3-4)',
      languagesSpoken: s.languages,
      shortBio: s.bio,
      isDiscoverable: true,
      isVerifiedProfile: false,
      updatedAtIso: '2026-03-01T00:00:00.000Z',
    };
  });
}
