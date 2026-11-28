export type CurrencyCode = 'USD' | 'EUR' | 'INR' | 'JPY' | 'GBP';

export type TravelStyle = 'balanced' | 'luxury' | 'backpacker' | 'adventure' | 'cultural';

export type AppRoute =
  | 'landing'
  | 'auth'
  | 'dashboard'
  | 'planner'
  | 'budget'
  | 'splitter'
  | 'matching'
  | 'booking'
  | 'chat'
  | 'guide'
  | 'safety'
  | 'offline'
  | 'trips'
  | 'profile'
  | 'admin';

export type TravelCategory =
  | 'Adventure'
  | 'Relaxation'
  | 'Family'
  | 'Friends'
  | 'Solo'
  | 'Cultural';

export type TransportationPreference =
  | 'Train / Rail'
  | 'Flight'
  | 'Bus / Coach'
  | 'Car / Road Trip'
  | 'Mixed / Best Value';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  homeCity?: string;
  preferredCurrency: CurrencyCode;
  travelStyle: TravelStyle;
  dietaryNotes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ActivityItem {
  time: string;
  title: string;
  description: string;
  estimatedCost: number;
  category: 'sightseeing' | 'food' | 'transport' | 'leisure';
  location?: string;
}

export interface TimeSlotActivity {
  timeRange: string;
  title: string;
  description: string;
  location: string;
  estimatedCost: number;
  estimatedCostInr?: number;
}

export interface AttractionDetail {
  name: string;
  description: string;
  location: string;
}

export interface RestaurantSuggestion {
  name: string;
  cuisine: string;
  area: string;
  estimatedCostPerPerson: number;
  estimatedCostPerPersonInr?: number;
}

export interface AccommodationSuggestion {
  name: string;
  area: string;
  tier: string;
  estimatedPerNight: number;
  estimatedPerNightInr?: number;
  notes: string;
}

export interface PlannerExpenseCategories {
  transportation: number;
  accommodation: number;
  food: number;
  activities: number;
  miscellaneous: number;
}

export interface PlannerBudgetBreakdown extends PlannerExpenseCategories {
  currency: CurrencyCode;
  totalEstimatedCost: number;
  perPersonEstimated: number;
  remainingBudget: number;
  availableBudget: number;
  utilizationPercent: number;
  travelers: number;
  isEstimateOnly: true;
  totalEstimatedCostInr?: number;
  perPersonEstimatedInr?: number;
  remainingBudgetInr?: number;
  availableBudgetInr?: number;
}

export interface DayItinerary {
  dayNumber: number;
  title: string;
  activities: ActivityItem[];
  foodSuggestion: string;
  transportTip: string;
  dayCostEstimate: number;
  morning?: TimeSlotActivity;
  afternoon?: TimeSlotActivity;
  evening?: TimeSlotActivity;
  attractions?: AttractionDetail[];
  suggestedRestaurants?: RestaurantSuggestion[];
}

export interface GeneratedTripPlan {
  title: string;
  resolvedOrigin: string;
  resolvedDestination: string;
  resolvedEndingLocation?: string;
  correctionNote?: string;
  currency: CurrencyCode;
  tripSummary: string;
  destinationOverview: string;
  accommodationSummary: string;
  transportSummary: string;
  transportationRecommendations: string[];
  accommodationSuggestions: AccommodationSuggestion[];
  travelTips: string[];
  budgetBreakdown: PlannerBudgetBreakdown;
  days: DayItinerary[];
}

export type TripGenerationOutcome =
  | {
      kind: 'itinerary';
      plan: GeneratedTripPlan;
    }
  | {
      kind: 'needs_clarification';
      clarificationQuestion: string;
      clarificationOptions: string[];
    }
  | {
      kind: 'invalid_destination';
      error: string;
    };

export interface Trip {
  id: string;
  userId: string;
  title: string;
  origin: string;
  destination: string;
  endingLocation?: string;
  resolvedDestination?: string;
  correctionNote?: string;
  startDate: string;
  endDate: string;
  travelers: number;
  budget: number;
  currency: CurrencyCode;
  status: 'upcoming' | 'draft' | 'completed';
  travelCategory?: TravelCategory;
  transportationPreference?: TransportationPreference;
  interests: string[];
  days: DayItinerary[];
  tripSummary?: string;
  destinationOverview?: string;
  accommodationSummary?: string;
  transportSummary?: string;
  transportationRecommendations?: string[];
  accommodationSuggestions?: AccommodationSuggestion[];
  travelTips?: string[];
  budgetBreakdown?: PlannerBudgetBreakdown;
  isOfflineCached: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type GroupMemberRole = 'owner' | 'member';

export interface GroupMember {
  id: string;
  name: string;
  email?: string;
  role?: GroupMemberRole;
  avatarColor?: string;
}

export type SplitterExpenseCategory =
  | 'transportation'
  | 'accommodation'
  | 'food'
  | 'shopping'
  | 'activities'
  | 'entertainment'
  | 'misc'
  // Legacy aliases preserved for backwards compatibility
  | 'transport'
  | 'sightseeing';

export type ExpenseSplitMode = 'equal' | 'custom' | 'percentage';

export interface ExpenseItem {
  id: string;
  title: string;
  amount: number;
  currency?: CurrencyCode;
  paidById: string;
  participantIds: string[];
  category: SplitterExpenseCategory;
  date: string;
  description?: string;
  splitMode?: ExpenseSplitMode;
  customShares?: Record<string, number>;
  percentageShares?: Record<string, number>;
}

export interface GroupSettlementRecord {
  id: string;
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  amount: number;
  status: 'completed';
  paidDate: string;
  note?: string;
  confirmedBy?: string;
}

export interface GroupInvitation {
  id: string;
  groupId: string;
  groupName: string;
  destination: string;
  currency: CurrencyCode;
  code: string;
  status: 'active' | 'revoked';
  createdAtIso: string;
}

export interface ExpenseGroup {
  id: string;
  ownerId: string;
  memberUids?: string[];
  name: string;
  destination?: string;
  startDate?: string;
  endDate?: string;
  currency: CurrencyCode;
  linkedTripId?: string;
  linkedTripTitle?: string;
  estimatedBudget?: number;
  inviteCode?: string;
  members: GroupMember[];
  expenses: ExpenseItem[];
  settlements?: GroupSettlementRecord[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SettlementTransfer {
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  amount: number;
}

export interface MemberBalance {
  memberId: string;
  name: string;
  role: GroupMemberRole;
  paid: number;
  owed: number;
  settledOut: number;
  settledIn: number;
  rawNet: number;
  net: number;
}

export interface BudgetInput {
  destinationTier: 'budget' | 'moderate' | 'premium';
  days: number;
  travelers: number;
  stayTier: 'hostel' | 'boutique' | 'luxury';
  transportMode: 'public' | 'rail' | 'flight_private';
  dailyActivityLevel: 'relaxed' | 'standard' | 'packed';
  currency: CurrencyCode;
}

export interface BudgetBreakdown {
  transportation: number;
  accommodation: number;
  food: number;
  sightseeing: number;
  miscellaneous: number;
  total: number;
  perPerson: number;
  perDay: number;
  currency: CurrencyCode;
}

export type ExpenseCategoryKey =
  | 'transportation'
  | 'accommodation'
  | 'food'
  | 'attractions'
  | 'entertainment'
  | 'shopping'
  | 'misc';

export type ExpenseCategoryMap = Record<ExpenseCategoryKey, number>;

export interface CustomExpenseItem {
  id: string;
  title: string;
  category: ExpenseCategoryKey;
  amount: number;
}

export type BudgetAlertLevel = 'within' | 'approaching' | 'exceeding';

export interface PredictorSummary {
  categoryTotals: ExpenseCategoryMap;
  customTotalsByCategory: ExpenseCategoryMap;
  totalExpense: number;
  perPersonCost: number;
  perDayCost: number;
  availableBudget: number;
  remainingBudget: number;
  utilizationPercent: number;
  alertLevel: BudgetAlertLevel;
}

export interface AiCostReductionTip {
  category: string;
  title: string;
  detail: string;
  potentialSavingsNote: string;
}

export interface GeneratedTripDraft {
  id: string;
  title: string;
  origin: string;
  destination: string;
  endingLocation?: string;
  startDate: string;
  endDate: string;
  travelers: number;
  budget: number;
  currency: CurrencyCode;
  travelCategory: TravelCategory;
  transportationPreference: TransportationPreference;
  plan: GeneratedTripPlan;
  createdAtIso: string;
}

export interface SavedExpenseBudget {
  id: string;
  userId: string;
  title: string;
  origin: string;
  destination: string;
  startDate?: string;
  endDate?: string;
  days: number;
  travelers: number;
  rooms: number;
  currency: CurrencyCode;
  availableBudget: number;
  categories: ExpenseCategoryMap;
  customExpenses: CustomExpenseItem[];
  importedTripId?: string;
  importedTripTitle?: string;
  totalEstimatedCost: number;
  perPersonCost: number;
  utilizationPercent: number;
  estimationSource: 'manual' | 'ai' | 'imported' | 'hybrid';
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AttractionPoint {
  id: string;
  name: string;
  category: 'Landmark' | 'Culture' | 'Nature' | 'Dining' | 'Viewpoint';
  description: string;
  bestTime: string;
  estimatedCostUsd: number;
  lat: number;
  lng: number;
  localTip: string;
}

export interface DestinationGuide {
  slug: string;
  name: string;
  country: string;
  region: string;
  tagline: string;
  summary: string;
  image: string;
  currencyLocal: string;
  languageLocal: string;
  bestSeason: string;
  dailyBudgetUsd: number;
  center: { lat: number; lng: number };
  emergencyNumbers: {
    police: string;
    ambulance: string;
    fire: string;
    general: string;
  };
  essentialPhrases: { phrase: string; meaning: string }[];
  attractions: AttractionPoint[];
}

export interface TravelerProfile {
  id: string;
  name: string;
  age: number;
  homeCity: string;
  destination: string;
  travelDates: string;
  budgetUsd: number;
  style: TravelStyle;
  interests: string[];
  bio: string;
  languages: string[];
}

export interface PartnerRequest {
  id: string;
  userId: string;
  partnerProfileId: string;
  partnerName: string;
  destination: string;
  message?: string;
  status: 'pending' | 'withdrawn';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SavedDestination {
  id: string;
  userId: string;
  destinationSlug: string;
  name: string;
  country: string;
  notes?: string;
  createdAt?: unknown;
}

export interface TrustedContact {
  id: string;
  userId: string;
  name: string;
  relationship: string;
  phone: string;
  email?: string;
  createdAt?: unknown;
}

export interface BookingOption {
  id: string;
  mode: 'flight' | 'hotel' | 'train' | 'bus';
  provider: string;
  title: string;
  origin: string;
  destination: string;
  schedule: string;
  durationOrNights: string;
  priceUsd: number;
  classLabel: string;
  highlights: string[];
}

export interface Announcement {
  id: string;
  title: string;
  destination: string;
  severity: 'info' | 'advisory' | 'alert';
  body: string;
  authorUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AssistantLanguage = 'English' | 'Kannada' | 'Hindi' | 'Tamil' | 'Telugu';

export type AssistantToolMode =
  | 'general'
  | 'packing'
  | 'budget'
  | 'cultural'
  | 'preparation'
  | 'food';

export interface DestinationCardItem {
  placeName: string;
  description: string;
  category: string;
  location: string;
  whyVisit: string;
  estimatedCostNote?: string;
}

export interface ItineraryRecommendationDraft {
  title: string;
  description: string;
  location: string;
  category: 'sightseeing' | 'food' | 'transport' | 'leisure';
  suggestedTimeSlot: 'morning' | 'afternoon' | 'evening';
  suggestedTimeRange: string;
  estimatedCost: number;
  dayNumber?: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  language?: AssistantLanguage;
  toolMode?: AssistantToolMode;
  detectedDestination?: string;
  destinationCards?: DestinationCardItem[];
  suggestedFollowUps?: string[];
  itinerarySuggestion?: ItineraryRecommendationDraft;
  liveInfoNotice?: string;
  regenerated?: boolean;
}

export interface ChatConversation {
  id: string;
  userId: string;
  title: string;
  destinationContext: string;
  linkedTripId?: string;
  language: AssistantLanguage;
  messages: ChatMessage[];
  createdAtIso: string;
  updatedAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type PlaceCategoryFilter =
  | 'all'
  | 'attraction'
  | 'restaurant'
  | 'hotel'
  | 'hospital'
  | 'police'
  | 'shopping';

export type RouteTravelMode = 'DRIVING' | 'WALKING' | 'BICYCLING';

export interface DiscoveredPlace {
  id: string;
  name: string;
  formattedAddress: string;
  lat: number;
  lng: number;
  categoryKey: Exclude<PlaceCategoryFilter, 'all'>;
  categoryLabel: string;
  rating?: number;
  userRatingCount?: number;
  photoUrl?: string;
  isOpenNow?: boolean;
  weekdayDescriptions?: string[];
  googleMapsUri?: string;
  distanceMeters?: number;
  source: 'google_places' | 'curated_demo';
}

export interface RouteStepSummary {
  instruction: string;
  distanceText?: string;
}

export interface ComputedRouteInfo {
  originLabel: string;
  destinationLabel: string;
  travelMode: RouteTravelMode;
  distanceText: string;
  durationText: string;
  distanceMeters?: number;
  durationMillis?: number;
  steps: RouteStepSummary[];
}

export type PlaceAiQuestionKey = 'history' | 'why_visit' | 'activities' | 'nearby' | 'tips';

export type BookingCategory =
  | 'flights'
  | 'hotels'
  | 'trains'
  | 'buses'
  | 'activities'
  | 'local_transport';

export interface BookingSearchParams {
  category: BookingCategory;
  origin: string;
  destination: string;
  departureDate: string;
  returnDate?: string;
  isRoundTrip?: boolean;
  travelers: number;
  travelClass: string;
  budgetMin?: number;
  budgetMax: number;
  currency: CurrencyCode;
  // Hotel fields
  checkInDate?: string;
  checkOutDate?: string;
  rooms?: number;
  guests?: number;
  hotelBudget?: number;
  // Activity fields
  activityCategory?: string;
  preferredDate?: string;
  activityBudget?: number;
  // Linked itinerary context
  linkedTripId?: string;
  linkedTripTitle?: string;
  itineraryContextSummary?: string;
}

export interface ExternalBookingPortal {
  id: string;
  providerName: string;
  label: string;
  description: string;
  url: string;
  isOfficial: boolean;
  badge: string;
}

export interface BookingRecommendationCard {
  id: string;
  category: BookingCategory;
  providerName: string;
  optionName: string;
  verifiedPrice: number | null;
  estimatedCostNote: string;
  details: string;
  travelInfo: string;
  pros: string[];
  cons: string[];
  bestBookingTime?: string;
  bookingUrl: string;
  isOfficialProvider: boolean;
  sourceType: 'recommendation' | 'external_search';
}

export interface BookingEstimatedCosts {
  transportEstimate: number;
  accommodationEstimate: number;
  activitiesEstimate: number;
  totalBookingEstimate: number;
  currency: CurrencyCode;
  isEstimateOnly: true;
}

export interface BookingAiResult {
  summary: string;
  comparisonSummary: string;
  bestTimeToBook: string;
  preparationTips: string[];
  hotelRecommendationsForItinerary: string[];
  nearbyActivities: string[];
  recommendations: BookingRecommendationCard[];
  estimatedCostBreakdown?: BookingEstimatedCosts;
  isLiveVerified: false;
  disclaimer: string;
}

export interface SavedBookingOption {
  id: string;
  userId: string;
  category: BookingCategory;
  providerName: string;
  optionName: string;
  destination: string;
  origin?: string;
  details: string;
  travelInfo: string;
  estimatedCostNote?: string;
  bookingUrl: string;
  sourceType: 'recommendation' | 'external_search';
  currency: CurrencyCode;
  savedAtIso: string;
  createdAt?: unknown;
}

export interface BookingSearchHistoryEntry {
  id: string;
  userId: string;
  category: BookingCategory;
  origin?: string;
  destination: string;
  departureDate?: string;
  returnDate?: string;
  checkInDate?: string;
  checkOutDate?: string;
  preferredDate?: string;
  travelers: number;
  rooms?: number;
  travelClass?: string;
  activityCategory?: string;
  budgetMax: number;
  currency: CurrencyCode;
  linkedTripTitle?: string;
  searchedAtIso: string;
  createdAt?: unknown;
}

export interface BookingPrefillPayload {
  tripId?: string;
  title: string;
  origin: string;
  destination: string;
  startDate: string;
  endDate: string;
  travelers: number;
  rooms: number;
  budget: number;
  currency: CurrencyCode;
  transportationPreference?: TransportationPreference;
  preferredCategory: BookingCategory;
  accommodationRequirements: string;
  transportRequirements: string;
  recommendedActivities: string[];
  itineraryContextSummary: string;
  estimatedTransportCost: number;
  estimatedAccommodationCost: number;
  estimatedActivitiesCost: number;
}

export type EmergencyServiceCategory =
  | 'hospital'
  | 'police'
  | 'pharmacy'
  | 'emergency_medical';

export interface EmergencyPlaceResult {
  id: string;
  name: string;
  category: EmergencyServiceCategory;
  categoryLabel: string;
  formattedAddress: string;
  lat: number;
  lng: number;
  distanceMeters?: number;
  phoneNumber?: string;
  isOpenNow?: boolean;
  googleMapsUri?: string;
  directionsUrl: string;
  source: 'google_places';
}

export interface CountryEmergencyDirectory {
  countryCode: string;
  countryName: string;
  emergencyResponse: string;
  ambulance: string;
  police: string;
  fire: string;
  touristHelpline?: string;
  notes: string;
}

export interface SafetyAssessmentResult {
  destination: string;
  safetyScore: number;
  riskLevel: 'Low Caution' | 'Moderate Caution' | 'Elevated Caution';
  scoreRationale: string;
  summary: string;
  precautions: string[];
  scamAndTransportTips: string[];
  healthAndMedicalTips: string[];
  lostDocumentSteps: string[];
  emergencyAdvice: string;
  disclaimer: string;
  isAiGenerated: boolean;
}

export interface SafetyAssistantReply {
  question: string;
  answer: string;
  actionSteps: string[];
  urgentReminder: string;
  suggestedFollowUps: string[];
  disclaimer: string;
}

export type PartnerPreferredGroupSize =
  | 'Solo Companion (2 total)'
  | 'Small Group (3-4)'
  | 'Medium Group (5-8)'
  | 'Flexible';

export interface TravelPartnerProfile {
  id: string;
  userId: string;
  displayName: string;
  photoUrl?: string;
  age?: number;
  homeCity: string;
  preferredDestinations: string[];
  travelInterests: string[];
  preferredTravelStyle: TravelStyle;
  budgetMin: number;
  budgetMax: number;
  currency: CurrencyCode;
  preferredStartDate?: string;
  preferredEndDate?: string;
  preferredGroupSize: PartnerPreferredGroupSize;
  languagesSpoken: string[];
  shortBio: string;
  isDiscoverable: boolean;
  isVerifiedProfile: boolean;
  updatedAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PartnerCompatibilityBreakdown {
  targetUserId: string;
  compatibilityScore: number;
  matchingDestinations: string[];
  sharedInterests: string[];
  budgetCompatibility: 'High' | 'Moderate' | 'Low' | 'Insufficient Data';
  budgetCompatibilityNote: string;
  dateCompatibility: 'Overlapping' | 'Near Match' | 'Different Dates' | 'Insufficient Data';
  dateCompatibilityNote: string;
  suggestedReasons: string[];
  verificationNotice: string;
  isAiGenerated: boolean;
}

export type PartnerConnectionStatus = 'pending' | 'accepted' | 'rejected' | 'cancelled';

export interface PartnerConnection {
  id: string;
  participantUids: string[];
  senderUid: string;
  senderName: string;
  senderHomeCity?: string;
  senderPhotoUrl?: string;
  recipientUid: string;
  recipientName: string;
  recipientHomeCity?: string;
  recipientPhotoUrl?: string;
  destination: string;
  introMessage?: string;
  status: PartnerConnectionStatus;
  createdAtIso: string;
  updatedAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TravelPartnerGroupMember {
  uid: string;
  displayName: string;
  homeCity?: string;
  role: 'creator' | 'member';
  joinedAtIso: string;
}

export interface TravelPartnerGroup {
  id: string;
  creatorUid: string;
  creatorName: string;
  groupName: string;
  destination: string;
  startDate: string;
  endDate: string;
  maxGroupSize: number;
  description: string;
  memberUids: string[];
  invitedUids: string[];
  members: TravelPartnerGroupMember[];
  createdAtIso: string;
  updatedAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PartnerChatThread {
  id: string;
  connectionId: string;
  participantUids: string[];
  participantNames: Record<string, string>;
  lastMessageText: string;
  lastMessageAtIso: string;
  lastMessageSenderUid: string;
  lastReadAtByUid: Record<string, string>;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PartnerChatMessage {
  id: string;
  threadId: string;
  connectionId: string;
  participantUids: string[];
  senderUid: string;
  senderName: string;
  text: string;
  sentAtIso: string;
  createdAt?: unknown;
}

export interface PartnerSafetyAction {
  id: string;
  actorUid: string;
  targetUid: string;
  targetName: string;
  actionType: 'block' | 'report';
  reason: string;
  details?: string;
  createdAtIso: string;
  createdAt?: unknown;
}


