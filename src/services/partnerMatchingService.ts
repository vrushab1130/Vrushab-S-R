import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { PartnerCompatibilityBreakdown, TravelPartnerProfile } from '../types/travel';
import { computeDeterministicCompatibility } from '../utils/partnerMatching';
import { generateContentWithModelFallback, safeParseJson } from './tripPlannerService';

export interface PartnerMatchRequest {
  viewerProfile: TravelPartnerProfile;
  targetProfile: TravelPartnerProfile;
}

function cleanPlainText(raw: unknown, maxLen: number, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/```[\s\S]*?```/g, '')
    .trim();
  return cleaned ? cleaned.slice(0, maxLen) : fallback;
}

function cleanTextArray(raw: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => cleanPlainText(item, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

function summarizeProfileForPrompt(label: string, profile: TravelPartnerProfile): string {
  return [
    `${label}:`,
    `- Display Name: ${profile.displayName}`,
    `- Home City: ${profile.homeCity}`,
    `- Preferred Destinations: ${profile.preferredDestinations.join(', ') || 'Not specified'}`,
    `- Travel Interests: ${profile.travelInterests.join(', ') || 'Not specified'}`,
    `- Preferred Travel Style: ${profile.preferredTravelStyle}`,
    `- Budget Range: ${profile.budgetMin} to ${profile.budgetMax} ${profile.currency}`,
    `- Preferred Dates: ${profile.preferredStartDate && profile.preferredEndDate ? `${profile.preferredStartDate} to ${profile.preferredEndDate}` : 'Not specified'}`,
    `- Preferred Group Size: ${profile.preferredGroupSize}`,
    `- Languages Spoken: ${profile.languagesSpoken.join(', ') || 'Not specified'}`,
    `- Verified Signed-In Account: ${profile.isVerifiedProfile ? 'Yes' : 'No (unverified demo community profile)'}`,
    `- Introduction: ${profile.shortBio}`,
  ].join('\n');
}

export async function evaluatePartnerCompatibilityWithAi(
  ai: GoogleGenAI,
  input: PartnerMatchRequest,
): Promise<PartnerCompatibilityBreakdown> {
  const baseline = computeDeterministicCompatibility(input.viewerProfile, input.targetProfile);

  const prompt = [
    'Evaluate travel partner compatibility between Traveler A (the current user) and Traveler B (potential partner).',
    '',
    summarizeProfileForPrompt('Traveler A (Viewer)', input.viewerProfile),
    '',
    summarizeProfileForPrompt('Traveler B (Candidate)', input.targetProfile),
    '',
    `Deterministic Baseline Reference: score=${baseline.compatibilityScore}/100, matchingDestinations=[${baseline.matchingDestinations.join(', ')}], sharedInterests=[${baseline.sharedInterests.join(', ')}], budgetCompatibility="${baseline.budgetCompatibility}", dateCompatibility="${baseline.dateCompatibility}".`,
    '',
    'Strict Accuracy Rules:',
    '1. Evaluate destination compatibility, travel date overlap, budget compatibility, travel interests, travel style, preferred group size, and language overlap.',
    '2. NEVER invent destinations, interests, budgets, dates, or personal facts that are not explicitly listed above.',
    '3. If travel dates or budgets are missing or insufficient, say so honestly.',
    '4. If Traveler B is marked as an unverified demo community profile, clearly reflect that in verificationNotice and never claim they are a verified traveler.',
    '5. Keep all text concise plain text (no markdown **bold** or code blocks).',
    '6. Provide 2-4 grounded suggestedReasons explaining the score.',
  ].join('\n');

  const response = await generateContentWithModelFallback(
    ai,
    {
      contents: prompt,
      config: {
        systemInstruction:
          'You are TRAVELGURU AI Compatibility Analyst. Produce fair, honest, structured travel companion compatibility assessments grounded strictly in provided profile attributes. Never fabricate user attributes or verification claims.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            compatibilityScore: { type: Type.INTEGER },
            matchingDestinations: { type: Type.ARRAY, items: { type: Type.STRING } },
            sharedInterests: { type: Type.ARRAY, items: { type: Type.STRING } },
            budgetCompatibility: { type: Type.STRING },
            budgetCompatibilityNote: { type: Type.STRING },
            dateCompatibility: { type: Type.STRING },
            dateCompatibilityNote: { type: Type.STRING },
            suggestedReasons: { type: Type.ARRAY, items: { type: Type.STRING } },
            verificationNotice: { type: Type.STRING },
          },
          required: [
            'compatibilityScore',
            'matchingDestinations',
            'sharedInterests',
            'budgetCompatibility',
            'budgetCompatibilityNote',
            'dateCompatibility',
            'dateCompatibilityNote',
            'suggestedReasons',
            'verificationNotice',
          ],
        },
      },
    },
    { feature: 'partner-match' },
  );

  const parsed = safeParseJson<Record<string, unknown>>((response.text ?? '{}').trim());
  const rawScore =
    typeof parsed.compatibilityScore === 'number' && Number.isFinite(parsed.compatibilityScore)
      ? Math.round(parsed.compatibilityScore)
      : baseline.compatibilityScore;
  const compatibilityScore = Math.max(0, Math.min(100, rawScore));

  const rawBudgetCompat = cleanPlainText(parsed.budgetCompatibility, 40);
  const budgetCompatibility: PartnerCompatibilityBreakdown['budgetCompatibility'] =
    rawBudgetCompat === 'High' ||
    rawBudgetCompat === 'Moderate' ||
    rawBudgetCompat === 'Low' ||
    rawBudgetCompat === 'Insufficient Data'
      ? rawBudgetCompat
      : baseline.budgetCompatibility;

  const rawDateCompat = cleanPlainText(parsed.dateCompatibility, 40);
  const dateCompatibility: PartnerCompatibilityBreakdown['dateCompatibility'] =
    rawDateCompat === 'Overlapping' ||
    rawDateCompat === 'Near Match' ||
    rawDateCompat === 'Different Dates' ||
    rawDateCompat === 'Insufficient Data'
      ? rawDateCompat
      : baseline.dateCompatibility;

  const verificationNotice = input.targetProfile.isVerifiedProfile
    ? cleanPlainText(
        parsed.verificationNotice,
        240,
        'Compatibility analyzed from self-reported traveler profile fields.',
      )
    : 'Unverified demo community profile — AI compatibility is illustrative only and does not represent a verified traveler.';

  const suggestedReasons = cleanTextArray(parsed.suggestedReasons, 5, 220);

  return {
    targetUserId: input.targetProfile.userId,
    compatibilityScore,
    matchingDestinations: cleanTextArray(parsed.matchingDestinations, 8, 80),
    sharedInterests: cleanTextArray(parsed.sharedInterests, 10, 60),
    budgetCompatibility,
    budgetCompatibilityNote: cleanPlainText(
      parsed.budgetCompatibilityNote,
      220,
      baseline.budgetCompatibilityNote,
    ),
    dateCompatibility,
    dateCompatibilityNote: cleanPlainText(
      parsed.dateCompatibilityNote,
      220,
      baseline.dateCompatibilityNote,
    ),
    suggestedReasons: suggestedReasons.length > 0 ? suggestedReasons : baseline.suggestedReasons,
    verificationNotice,
    isAiGenerated: true,
  };
}
