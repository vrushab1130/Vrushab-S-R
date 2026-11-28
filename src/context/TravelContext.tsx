import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  ADMIN_EMAIL,
  OperationType,
  auth,
  db,
  handleFirestoreError,
  logoutUser,
  testConnection,
} from '../services/firebase';
import {
  SEED_ANNOUNCEMENTS,
  SEED_EXPENSE_GROUPS,
  SEED_TRIPS,
  SEED_TRUSTED_CONTACTS,
} from '../data/travelData';
import type {
  Announcement,
  AppRoute,
  BookingPrefillPayload,
  BookingSearchHistoryEntry,
  ChatConversation,
  ChatMessage,
  CurrencyCode,
  ExpenseGroup,
  GeneratedTripDraft,
  GroupInvitation,
  PartnerChatMessage,
  PartnerChatThread,
  PartnerConnection,
  PartnerPreferredGroupSize,
  PartnerRequest,
  PartnerSafetyAction,
  SavedBookingOption,
  SavedDestination,
  SavedExpenseBudget,
  TravelPartnerGroup,
  TravelPartnerProfile,
  TravelStyle,
  Trip,
  TrustedContact,
  UserProfile,
} from '../types/travel';
import { buildBookingPrefillFromTrip, sanitizeBookingUrl } from '../utils/booking';
import {
  buildCanonicalConnectionId,
  buildCanonicalThreadId,
  canJoinTravelGroup,
  getCommunitySamplePartnerProfiles,
  sanitizeProfilePhotoUrl,
  validatePartnerProfileInput,
  validateTravelGroupInput,
} from '../utils/partnerMatching';
import { generateInviteCode } from '../utils/splitter';
import { sanitizeFirestoreId } from '../utils/validation';

const STORAGE_KEYS = {
  demoMode: 'tg_demo_mode',
  profile: 'tg_demo_profile',
  trips: 'tg_demo_trips',
  groups: 'tg_demo_groups',
  groupInvitations: 'tg_demo_group_invites',
  goaSeedDismissed: 'tg_goa_seed_dismissed',
  saved: 'tg_demo_saved',
  contacts: 'tg_demo_contacts',
  partnerReqs: 'tg_demo_partner_reqs',
  announcements: 'tg_demo_announcements',
  savedBudgets: 'tg_demo_budgets',
  latestTripDraft: 'tg_latest_trip_draft',
  chatConversations: 'tg_demo_chat_conversations',
  savedBookings: 'tg_demo_saved_bookings',
  bookingSearches: 'tg_demo_booking_searches',
  myPartnerProfile: 'tg_demo_my_partner_profile',
  partnerConnections: 'tg_demo_partner_connections',
  travelPartnerGroups: 'tg_demo_travel_partner_groups',
  partnerThreads: 'tg_demo_partner_threads',
  partnerMessages: 'tg_demo_partner_messages',
  partnerSafetyActions: 'tg_demo_partner_safety_actions',
};

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeStorage(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

const DEFAULT_DEMO_PROFILE: UserProfile = {
  uid: 'demo_user',
  displayName: 'Alex Rivera',
  email: 'alex.explorer@geopbyte.demo',
  homeCity: 'San Francisco, USA',
  preferredCurrency: 'USD',
  travelStyle: 'balanced',
  dietaryNotes: 'Vegetarian friendly options',
};

const SEED_GROUP_INVITATIONS: GroupInvitation[] = SEED_EXPENSE_GROUPS.filter(
  (g) => Boolean(g.inviteCode),
).map((g) => ({
  id: sanitizeFirestoreId(`inv_${g.id}`),
  groupId: g.id,
  groupName: g.name,
  destination: g.destination || 'Shared Destination',
  currency: g.currency,
  code: g.inviteCode || generateInviteCode(g.name),
  status: 'active',
  createdAtIso: '2026-03-01T00:00:00.000Z',
}));

interface TravelContextValue {
  activeRoute: AppRoute;
  navigate: (route: AppRoute) => void;
  selectedDestinationSlug: string;
  setSelectedDestinationSlug: (slug: string) => void;
  user: User | null;
  authReady: boolean;
  isCloudSynced: boolean;
  isAdmin: boolean;
  demoMode: boolean;
  enableDemoMode: () => void;
  signOutSession: () => Promise<void>;
  userProfile: UserProfile;
  updateUserProfile: (patch: Partial<Pick<UserProfile, 'displayName' | 'homeCity' | 'preferredCurrency' | 'travelStyle' | 'dietaryNotes'>>) => Promise<void>;
  trips: Trip[];
  saveTrip: (trip: Omit<Trip, 'id' | 'userId'> & { id?: string }) => Promise<Trip>;
  toggleTripOfflineCache: (tripId: string) => Promise<void>;
  deleteTrip: (tripId: string) => Promise<void>;
  latestGeneratedTrip: GeneratedTripDraft | null;
  setLatestGeneratedTrip: (draft: GeneratedTripDraft | null) => void;
  savedBudgets: SavedExpenseBudget[];
  saveExpenseBudget: (budget: Omit<SavedExpenseBudget, 'id' | 'userId'> & { id?: string }) => Promise<SavedExpenseBudget>;
  deleteExpenseBudget: (budgetId: string) => Promise<void>;
  expenseGroups: ExpenseGroup[];
  saveExpenseGroup: (group: ExpenseGroup) => Promise<void>;
  deleteExpenseGroup: (groupId: string) => Promise<void>;
  groupInvitations: GroupInvitation[];
  createOrRegenerateGroupInvite: (group: ExpenseGroup) => Promise<GroupInvitation>;
  revokeGroupInvite: (groupId: string) => Promise<void>;
  joinGroupByInviteCode: (
    code: string,
    memberName: string,
  ) => Promise<{ ok: boolean; error?: string; groupId?: string }>;
  savedDestinations: SavedDestination[];
  toggleSavedDestination: (slug: string, name: string, country: string, notes?: string) => Promise<void>;
  trustedContacts: TrustedContact[];
  addTrustedContact: (contact: Omit<TrustedContact, 'id' | 'userId'>) => Promise<void>;
  updateTrustedContact: (
    contactId: string,
    contact: Omit<TrustedContact, 'id' | 'userId'>,
  ) => Promise<void>;
  deleteTrustedContact: (contactId: string) => Promise<void>;
  partnerRequests: PartnerRequest[];
  togglePartnerRequest: (profileId: string, partnerName: string, destination: string, message?: string) => Promise<void>;
  announcements: Announcement[];
  publishAnnouncement: (ann: Omit<Announcement, 'id' | 'authorUid'>) => Promise<void>;
  deleteAnnouncement: (id: string) => Promise<void>;
  apiHealth: { geminiConfigured: boolean; mapsConfigured: boolean };
  mapsQuotaExceeded: boolean;
  plannerPrefillDestination: string;
  setPlannerPrefillDestination: (dest: string) => void;
  guideAiPrefill: { destination: string; question: string } | null;
  setGuideAiPrefill: (prefill: { destination: string; question: string } | null) => void;
  chatConversations: ChatConversation[];
  saveChatConversation: (
    conv: Omit<ChatConversation, 'userId'> & { id: string },
  ) => Promise<ChatConversation>;
  renameChatConversation: (conversationId: string, newTitle: string) => Promise<void>;
  deleteChatConversation: (conversationId: string) => Promise<void>;
  savedBookings: SavedBookingOption[];
  saveBookingOption: (
    opt: Omit<SavedBookingOption, 'id' | 'userId' | 'savedAtIso' | 'createdAt'> & { id?: string },
  ) => Promise<SavedBookingOption>;
  removeBookingOption: (bookingId: string) => Promise<void>;
  bookingSearches: BookingSearchHistoryEntry[];
  recordBookingSearch: (
    entry: Omit<BookingSearchHistoryEntry, 'id' | 'userId' | 'searchedAtIso' | 'createdAt'>,
  ) => Promise<BookingSearchHistoryEntry>;
  deleteBookingSearch: (searchId: string) => Promise<void>;
  bookingPrefill: BookingPrefillPayload | null;
  setBookingPrefill: (prefill: BookingPrefillPayload | null) => void;
  openBookingWithTrip: (
    source: { kind: 'trip'; trip: Trip } | { kind: 'draft'; draft: GeneratedTripDraft },
  ) => void;
  myPartnerProfile: TravelPartnerProfile | null;
  discoverablePartners: TravelPartnerProfile[];
  saveMyPartnerProfile: (input: {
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
  }) => Promise<{ ok: boolean; error?: string; profile?: TravelPartnerProfile }>;
  deleteMyPartnerProfile: () => Promise<void>;
  partnerConnections: PartnerConnection[];
  sendPartnerConnectionRequest: (
    target: TravelPartnerProfile,
    destination: string,
    introMessage?: string,
  ) => Promise<{ ok: boolean; error?: string; connection?: PartnerConnection }>;
  respondPartnerConnectionRequest: (
    connectionId: string,
    decision: 'accepted' | 'rejected',
  ) => Promise<void>;
  cancelPartnerConnectionRequest: (connectionId: string) => Promise<void>;
  removePartnerConnection: (connectionId: string) => Promise<void>;
  travelPartnerGroups: TravelPartnerGroup[];
  createTravelPartnerGroup: (input: {
    groupName: string;
    destination: string;
    startDate: string;
    endDate: string;
    maxGroupSize: number;
    description: string;
    invitedUids?: string[];
  }) => Promise<{ ok: boolean; error?: string; group?: TravelPartnerGroup }>;
  invitePartnerToGroup: (
    groupId: string,
    targetUid: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  joinTravelPartnerGroup: (groupId: string) => Promise<{ ok: boolean; error?: string }>;
  leaveTravelPartnerGroup: (groupId: string) => Promise<{ ok: boolean; error?: string }>;
  deleteTravelPartnerGroup: (groupId: string) => Promise<void>;
  partnerThreads: PartnerChatThread[];
  activePartnerThreadId: string | null;
  setActivePartnerThreadId: (threadId: string | null) => void;
  activePartnerMessages: PartnerChatMessage[];
  sendPartnerMessage: (
    connectionId: string,
    text: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  markPartnerThreadRead: (threadId: string) => Promise<void>;
  partnerSafetyActions: PartnerSafetyAction[];
  blockedPartnerUids: string[];
  blockOrReportPartner: (input: {
    targetUid: string;
    targetName: string;
    actionType: 'block' | 'report';
    reason: string;
    details?: string;
  }) => Promise<void>;
  unblockPartner: (targetUid: string) => Promise<void>;
}

const TravelContext = createContext<TravelContextValue | null>(null);

export function TravelProvider({ children }: { children: React.ReactNode }) {
  const [activeRoute, setActiveRoute] = useState<AppRoute>('landing');
  const [selectedDestinationSlug, setSelectedDestinationSlug] = useState<string>('kyoto-japan');
  const [plannerPrefillDestination, setPlannerPrefillDestination] = useState<string>('');
  const [guideAiPrefill, setGuideAiPrefill] = useState<{
    destination: string;
    question: string;
  } | null>(null);
  const [bookingPrefill, setBookingPrefill] = useState<BookingPrefillPayload | null>(null);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [demoMode, setDemoMode] = useState<boolean>(() => readStorage(STORAGE_KEYS.demoMode, true));

  const [userProfile, setUserProfile] = useState<UserProfile>(() =>
    readStorage(STORAGE_KEYS.profile, DEFAULT_DEMO_PROFILE),
  );
  const [trips, setTrips] = useState<Trip[]>(() => readStorage(STORAGE_KEYS.trips, SEED_TRIPS));
  const [expenseGroups, setExpenseGroups] = useState<ExpenseGroup[]>(() => {
    const stored = readStorage<ExpenseGroup[]>(STORAGE_KEYS.groups, SEED_EXPENSE_GROUPS);
    let dismissed = false;
    try {
      dismissed = localStorage.getItem(STORAGE_KEYS.goaSeedDismissed) === '1';
    } catch {
      dismissed = false;
    }
    if (!dismissed && !stored.some((g) => g.id === 'grp_goa_trip')) {
      const goaSeed = SEED_EXPENSE_GROUPS.find((g) => g.id === 'grp_goa_trip');
      return goaSeed ? [goaSeed, ...stored] : stored;
    }
    return stored;
  });
  const [groupInvitations, setGroupInvitations] = useState<GroupInvitation[]>(() =>
    readStorage(STORAGE_KEYS.groupInvitations, SEED_GROUP_INVITATIONS),
  );
  const [savedDestinations, setSavedDestinations] = useState<SavedDestination[]>(() =>
    readStorage(STORAGE_KEYS.saved, [
      {
        id: 'saved_kyoto',
        userId: 'demo_user',
        destinationSlug: 'kyoto-japan',
        name: 'Kyoto',
        country: 'Japan',
        notes: 'Early morning Fushimi Inari hike + Nishiki lunch',
      },
    ]),
  );
  const [trustedContacts, setTrustedContacts] = useState<TrustedContact[]>(() =>
    readStorage(STORAGE_KEYS.contacts, SEED_TRUSTED_CONTACTS),
  );
  const [partnerRequests, setPartnerRequests] = useState<PartnerRequest[]>(() =>
    readStorage(STORAGE_KEYS.partnerReqs, []),
  );
  const [announcements, setAnnouncements] = useState<Announcement[]>(() =>
    readStorage(STORAGE_KEYS.announcements, SEED_ANNOUNCEMENTS),
  );
  const [savedBudgets, setSavedBudgets] = useState<SavedExpenseBudget[]>(() =>
    readStorage(STORAGE_KEYS.savedBudgets, []),
  );
  const [latestGeneratedTrip, setLatestGeneratedTripState] = useState<GeneratedTripDraft | null>(() =>
    readStorage(STORAGE_KEYS.latestTripDraft, null),
  );
  const [chatConversations, setChatConversations] = useState<ChatConversation[]>(() =>
    readStorage(STORAGE_KEYS.chatConversations, []),
  );
  const [savedBookings, setSavedBookings] = useState<SavedBookingOption[]>(() =>
    readStorage(STORAGE_KEYS.savedBookings, []),
  );
  const [bookingSearches, setBookingSearches] = useState<BookingSearchHistoryEntry[]>(() =>
    readStorage(STORAGE_KEYS.bookingSearches, []),
  );
  const [myPartnerProfile, setMyPartnerProfile] = useState<TravelPartnerProfile | null>(() =>
    readStorage(STORAGE_KEYS.myPartnerProfile, {
      id: 'demo_user',
      userId: 'demo_user',
      displayName: DEFAULT_DEMO_PROFILE.displayName,
      homeCity: DEFAULT_DEMO_PROFILE.homeCity || 'Bengaluru, India',
      preferredDestinations: ['Goa, India', 'Kyoto, Japan'],
      travelInterests: ['Adventure', 'Food exploration', 'Photography', 'Cultural experiences'],
      preferredTravelStyle: 'balanced',
      budgetMin: 600,
      budgetMax: 1600,
      currency: 'USD',
      preferredStartDate: '2026-05-10',
      preferredEndDate: '2026-05-18',
      preferredGroupSize: 'Small Group (3-4)',
      languagesSpoken: ['English'],
      shortBio:
        'Explorer looking to coordinate relaxed heritage walks, street food tastings, and day hikes with compatible travelers.',
      isDiscoverable: true,
      isVerifiedProfile: false,
      updatedAtIso: '2026-03-01T00:00:00.000Z',
    }),
  );
  const [discoverablePartners, setDiscoverablePartners] = useState<TravelPartnerProfile[]>([]);
  const [partnerConnections, setPartnerConnections] = useState<PartnerConnection[]>(() =>
    readStorage(STORAGE_KEYS.partnerConnections, [
      {
        id: buildCanonicalConnectionId('demo_user', 'trav_kenji'),
        participantUids: ['demo_user', 'trav_kenji'],
        senderUid: 'trav_kenji',
        senderName: 'Kenji Sato',
        senderHomeCity: 'Osaka, Japan',
        recipientUid: 'demo_user',
        recipientName: DEFAULT_DEMO_PROFILE.displayName,
        recipientHomeCity: DEFAULT_DEMO_PROFILE.homeCity || 'San Francisco, USA',
        destination: 'Kyoto, Japan',
        introMessage:
          'Hi! Our Kyoto spring dates overlap — would love to split a morning Fushimi Inari photo walk.',
        status: 'pending',
        createdAtIso: '2026-03-01T09:00:00.000Z',
        updatedAtIso: '2026-03-01T09:00:00.000Z',
      },
      {
        id: buildCanonicalConnectionId('demo_user', 'trav_maya'),
        participantUids: ['demo_user', 'trav_maya'],
        senderUid: 'demo_user',
        senderName: DEFAULT_DEMO_PROFILE.displayName,
        senderHomeCity: DEFAULT_DEMO_PROFILE.homeCity || 'San Francisco, USA',
        recipientUid: 'trav_maya',
        recipientName: 'Maya Deshmukh',
        recipientHomeCity: 'Pune, India',
        destination: 'Goa, India',
        introMessage: 'Excited to coordinate coastal beaches and spice plantation visits in Goa!',
        status: 'accepted',
        createdAtIso: '2026-03-01T10:00:00.000Z',
        updatedAtIso: '2026-03-01T11:30:00.000Z',
      },
    ]),
  );
  const [travelPartnerGroups, setTravelPartnerGroups] = useState<TravelPartnerGroup[]>(() =>
    readStorage(STORAGE_KEYS.travelPartnerGroups, [
      {
        id: 'tgrp_goa_demo',
        creatorUid: 'demo_user',
        creatorName: DEFAULT_DEMO_PROFILE.displayName,
        groupName: 'Goa Coastal & Heritage Crew',
        destination: 'Goa, India',
        startDate: '2026-05-10',
        endDate: '2026-05-14',
        maxGroupSize: 4,
        description:
          'Relaxed North & South Goa itinerary covering Fontainhas heritage walks, coastal cafes, and sunset forts.',
        memberUids: ['demo_user', 'trav_maya'],
        invitedUids: ['trav_kenji'],
        members: [
          {
            uid: 'demo_user',
            displayName: DEFAULT_DEMO_PROFILE.displayName,
            homeCity: DEFAULT_DEMO_PROFILE.homeCity,
            role: 'creator',
            joinedAtIso: '2026-03-01T10:00:00.000Z',
          },
          {
            uid: 'trav_maya',
            displayName: 'Maya Deshmukh',
            homeCity: 'Pune, India',
            role: 'member',
            joinedAtIso: '2026-03-01T12:00:00.000Z',
          },
        ],
        createdAtIso: '2026-03-01T10:00:00.000Z',
        updatedAtIso: '2026-03-01T12:00:00.000Z',
      },
    ]),
  );
  const [partnerThreads, setPartnerThreads] = useState<PartnerChatThread[]>(() =>
    readStorage(STORAGE_KEYS.partnerThreads, [
      {
        id: buildCanonicalThreadId('demo_user', 'trav_maya'),
        connectionId: buildCanonicalConnectionId('demo_user', 'trav_maya'),
        participantUids: ['demo_user', 'trav_maya'],
        participantNames: {
          demo_user: DEFAULT_DEMO_PROFILE.displayName,
          trav_maya: 'Maya Deshmukh',
        },
        lastMessageText: 'Looking forward to comparing Goa cafe stops!',
        lastMessageAtIso: '2026-03-01T12:15:00.000Z',
        lastMessageSenderUid: 'trav_maya',
        lastReadAtByUid: {
          demo_user: '2026-03-01T11:00:00.000Z',
          trav_maya: '2026-03-01T12:15:00.000Z',
        },
      },
    ]),
  );
  const [demoPartnerMessages, setDemoPartnerMessages] = useState<PartnerChatMessage[]>(() =>
    readStorage(STORAGE_KEYS.partnerMessages, [
      {
        id: 'pmsg_demo_1',
        threadId: buildCanonicalThreadId('demo_user', 'trav_maya'),
        connectionId: buildCanonicalConnectionId('demo_user', 'trav_maya'),
        participantUids: ['demo_user', 'trav_maya'],
        senderUid: 'trav_maya',
        senderName: 'Maya Deshmukh',
        text: 'Looking forward to comparing Goa cafe stops!',
        sentAtIso: '2026-03-01T12:15:00.000Z',
      },
    ]),
  );
  const [activePartnerThreadId, setActivePartnerThreadId] = useState<string | null>(null);
  const [activePartnerMessages, setActivePartnerMessages] = useState<PartnerChatMessage[]>([]);
  const [partnerSafetyActions, setPartnerSafetyActions] = useState<PartnerSafetyAction[]>(() =>
    readStorage(STORAGE_KEYS.partnerSafetyActions, []),
  );

  const setLatestGeneratedTrip = useCallback((draft: GeneratedTripDraft | null) => {
    setLatestGeneratedTripState(draft);
    writeStorage(STORAGE_KEYS.latestTripDraft, draft);
  }, []);

  const [apiHealth, setApiHealth] = useState({ geminiConfigured: true, mapsConfigured: true });
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  const isCloudSynced = Boolean(user && user.emailVerified);
  const isAdmin = Boolean(user && user.emailVerified && user.email === ADMIN_EMAIL);

  const navigate = useCallback((route: AppRoute) => {
    setActiveRoute(route);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  useEffect(() => {
    testConnection().catch(() => {});
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && typeof data.geminiConfigured === 'boolean') {
          setApiHealth({
            geminiConfigured: Boolean(data.geminiConfigured),
            mapsConfigured: Boolean(data.mapsConfigured),
          });
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (firebaseUser) {
        setDemoMode(false);
        writeStorage(STORAGE_KEYS.demoMode, false);
        // Clear demo partner state before live Firestore snapshots populate
        setMyPartnerProfile(null);
        setDiscoverablePartners([]);
        setPartnerConnections([]);
        setTravelPartnerGroups([]);
        setPartnerThreads([]);
        setActivePartnerThreadId(null);
        setActivePartnerMessages([]);
        setPartnerSafetyActions([]);
        // Ensure profile doc exists if verified
        if (firebaseUser.emailVerified) {
          const profileRef = doc(db, 'users', firebaseUser.uid);
          const fallbackProfile: UserProfile = {
            uid: firebaseUser.uid,
            displayName: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Traveler',
            email: firebaseUser.email || 'traveler@example.com',
            homeCity: 'San Francisco, USA',
            preferredCurrency: 'USD',
            travelStyle: 'balanced',
            dietaryNotes: '',
          };
          setUserProfile(fallbackProfile);
          try {
            await setDoc(
              profileRef,
              {
                ...fallbackProfile,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              },
              { merge: true },
            );
          } catch {
            // Existing profile update will load via snapshot
          }
        }
      }
    });
    return () => unsub();
  }, []);

  // Real-time Firestore listeners when authenticated & verified
  useEffect(() => {
    if (!authReady || !user) return;

    const unsubs: (() => void)[] = [];

    unsubs.push(
      onSnapshot(
        doc(db, 'users', user.uid),
        (snap) => {
          if (snap.exists()) {
            setUserProfile(snap.data() as UserProfile);
          }
        },
        (err) => handleFirestoreError(err, OperationType.GET, `users/${user.uid}`),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'trips'), where('userId', '==', user.uid)),
        (snap) => {
          setTrips(snap.docs.map((d) => d.data() as Trip));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'trips'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'expenseGroups'), where('ownerId', '==', user.uid)),
        (snap) => {
          setExpenseGroups(snap.docs.map((d) => d.data() as ExpenseGroup));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'expenseGroups'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'savedDestinations'), where('userId', '==', user.uid)),
        (snap) => {
          setSavedDestinations(snap.docs.map((d) => d.data() as SavedDestination));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'savedDestinations'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'trustedContacts'), where('userId', '==', user.uid)),
        (snap) => {
          setTrustedContacts(snap.docs.map((d) => d.data() as TrustedContact));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'trustedContacts'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'partnerRequests'), where('userId', '==', user.uid)),
        (snap) => {
          setPartnerRequests(snap.docs.map((d) => d.data() as PartnerRequest));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'partnerRequests'),
      ),
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'announcements'),
        (snap) => {
          if (!snap.empty) {
            setAnnouncements(snap.docs.map((d) => d.data() as Announcement));
          }
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'announcements'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'savedBudgets'), where('userId', '==', user.uid)),
        (snap) => {
          setSavedBudgets(snap.docs.map((d) => d.data() as SavedExpenseBudget));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'savedBudgets'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'groupInvitations'), where('ownerId', '==', user.uid)),
        (snap) => {
          setGroupInvitations(snap.docs.map((d) => d.data() as GroupInvitation));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'groupInvitations'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'chatConversations'), where('userId', '==', user.uid)),
        (snap) => {
          const loaded = snap.docs
            .map((d) => d.data() as ChatConversation)
            .sort((a, b) => (b.updatedAtIso || '').localeCompare(a.updatedAtIso || ''));
          setChatConversations(loaded);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'chatConversations'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'savedBookings'), where('userId', '==', user.uid)),
        (snap) => {
          const loaded = snap.docs
            .map((d) => d.data() as SavedBookingOption)
            .sort((a, b) => (b.savedAtIso || '').localeCompare(a.savedAtIso || ''));
          setSavedBookings(loaded);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'savedBookings'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'bookingSearches'), where('userId', '==', user.uid)),
        (snap) => {
          const loaded = snap.docs
            .map((d) => d.data() as BookingSearchHistoryEntry)
            .sort((a, b) => (b.searchedAtIso || '').localeCompare(a.searchedAtIso || ''));
          setBookingSearches(loaded);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'bookingSearches'),
      ),
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'travelPartnerProfiles', user.uid),
        (snap) => {
          setMyPartnerProfile(snap.exists() ? (snap.data() as TravelPartnerProfile) : null);
        },
        (err) => handleFirestoreError(err, OperationType.GET, `travelPartnerProfiles/${user.uid}`),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'travelPartnerProfiles'), where('isDiscoverable', '==', true)),
        (snap) => {
          setDiscoverablePartners(snap.docs.map((d) => d.data() as TravelPartnerProfile));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'travelPartnerProfiles'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'partnerConnections'), where('participantUids', 'array-contains', user.uid)),
        (snap) => {
          const loaded = snap.docs
            .map((d) => d.data() as PartnerConnection)
            .sort((a, b) => (b.updatedAtIso || '').localeCompare(a.updatedAtIso || ''));
          setPartnerConnections(loaded);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'partnerConnections'),
      ),
    );

    let memberGroupsMap = new Map<string, TravelPartnerGroup>();
    let invitedGroupsMap = new Map<string, TravelPartnerGroup>();
    const syncMergedTravelGroups = () => {
      const merged = new Map<string, TravelPartnerGroup>();
      memberGroupsMap.forEach((g, id) => merged.set(id, g));
      invitedGroupsMap.forEach((g, id) => merged.set(id, g));
      setTravelPartnerGroups(
        Array.from(merged.values()).sort((a, b) =>
          (b.updatedAtIso || '').localeCompare(a.updatedAtIso || ''),
        ),
      );
    };

    unsubs.push(
      onSnapshot(
        query(collection(db, 'travelGroups'), where('memberUids', 'array-contains', user.uid)),
        (snap) => {
          memberGroupsMap = new Map(snap.docs.map((d) => [d.id, d.data() as TravelPartnerGroup]));
          syncMergedTravelGroups();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'travelGroups'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'travelGroups'), where('invitedUids', 'array-contains', user.uid)),
        (snap) => {
          invitedGroupsMap = new Map(snap.docs.map((d) => [d.id, d.data() as TravelPartnerGroup]));
          syncMergedTravelGroups();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'travelGroups'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'partnerThreads'), where('participantUids', 'array-contains', user.uid)),
        (snap) => {
          const loaded = snap.docs
            .map((d) => d.data() as PartnerChatThread)
            .sort((a, b) => (b.lastMessageAtIso || '').localeCompare(a.lastMessageAtIso || ''));
          setPartnerThreads(loaded);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'partnerThreads'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'partnerSafetyActions'), where('actorUid', '==', user.uid)),
        (snap) => {
          const loaded = snap.docs
            .map((d) => d.data() as PartnerSafetyAction)
            .sort((a, b) => (b.createdAtIso || '').localeCompare(a.createdAtIso || ''));
          setPartnerSafetyActions(loaded);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'partnerSafetyActions'),
      ),
    );

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, user]);

  // Real-time messages listener for the active partner chat thread
  useEffect(() => {
    if (!activePartnerThreadId) {
      setActivePartnerMessages([]);
      return;
    }
    if (!user) {
      const filtered = demoPartnerMessages
        .filter((m) => m.threadId === activePartnerThreadId)
        .sort((a, b) => a.sentAtIso.localeCompare(b.sentAtIso));
      setActivePartnerMessages(filtered);
      return;
    }
    if (!authReady) return;

    const unsub = onSnapshot(
      query(
        collection(db, 'partnerMessages'),
        where('threadId', '==', activePartnerThreadId),
        where('participantUids', 'array-contains', user.uid),
      ),
      (snap) => {
        const loaded = snap.docs
          .map((d) => d.data() as PartnerChatMessage)
          .sort((a, b) => (a.sentAtIso || '').localeCompare(b.sentAtIso || ''));
        setActivePartnerMessages(loaded);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'partnerMessages'),
    );
    return () => unsub();
  }, [activePartnerThreadId, authReady, user, demoPartnerMessages]);

  // Persist local demo state when not signed into Firebase
  useEffect(() => {
    if (!user) writeStorage(STORAGE_KEYS.profile, userProfile);
  }, [user, userProfile]);
  useEffect(() => {
    if (!user) writeStorage(STORAGE_KEYS.trips, trips);
  }, [user, trips]);
  useEffect(() => {
    if (!user) writeStorage(STORAGE_KEYS.groups, expenseGroups);
  }, [user, expenseGroups]);
  useEffect(() => {
    if (!user) writeStorage(STORAGE_KEYS.groupInvitations, groupInvitations);
  }, [user, groupInvitations]);
  useEffect(() => {
    if (!user) writeStorage(STORAGE_KEYS.saved, savedDestinations);
  }, [user, savedDestinations]);
  useEffect(() => {
    if (!user) writeStorage(STORAGE_KEYS.contacts, trustedContacts);
  }, [user, trustedContacts]);
  useEffect(() => {
    if (!user) writeStorage(STORAGE_KEYS.partnerReqs, partnerRequests);
  }, [user, partnerRequests]);
  useEffect(() => {
    if (!user) writeStorage(STORAGE_KEYS.announcements, announcements);
  }, [user, announcements]);
  useEffect(() => {
    if (!user) writeStorage(STORAGE_KEYS.savedBudgets, savedBudgets);
  }, [user, savedBudgets]);
  useEffect(() => {
    if (!user) writeStorage(STORAGE_KEYS.chatConversations, chatConversations);
  }, [user, chatConversations]);
  useEffect(() => {
    if (!user) writeStorage(STORAGE_KEYS.savedBookings, savedBookings);
  }, [user, savedBookings]);
  useEffect(() => {
    if (!user) writeStorage(STORAGE_KEYS.bookingSearches, bookingSearches);
  }, [user, bookingSearches]);
  useEffect(() => {
    if (!user) writeStorage(STORAGE_KEYS.myPartnerProfile, myPartnerProfile);
  }, [user, myPartnerProfile]);
  useEffect(() => {
    if (!user) writeStorage(STORAGE_KEYS.partnerConnections, partnerConnections);
  }, [user, partnerConnections]);
  useEffect(() => {
    if (!user) writeStorage(STORAGE_KEYS.travelPartnerGroups, travelPartnerGroups);
  }, [user, travelPartnerGroups]);
  useEffect(() => {
    if (!user) writeStorage(STORAGE_KEYS.partnerThreads, partnerThreads);
  }, [user, partnerThreads]);
  useEffect(() => {
    if (!user) writeStorage(STORAGE_KEYS.partnerMessages, demoPartnerMessages);
  }, [user, demoPartnerMessages]);
  useEffect(() => {
    if (!user) writeStorage(STORAGE_KEYS.partnerSafetyActions, partnerSafetyActions);
  }, [user, partnerSafetyActions]);

  const enableDemoMode = useCallback(() => {
    setDemoMode(true);
    writeStorage(STORAGE_KEYS.demoMode, true);
    navigate('dashboard');
  }, [navigate]);

  const signOutSession = useCallback(async () => {
    if (user) {
      await logoutUser();
    }
    setDemoMode(false);
    writeStorage(STORAGE_KEYS.demoMode, false);
    navigate('landing');
  }, [user, navigate]);

  const updateUserProfile = useCallback(
    async (
      patch: Partial<Pick<UserProfile, 'displayName' | 'homeCity' | 'preferredCurrency' | 'travelStyle' | 'dietaryNotes'>>,
    ) => {
      const next: UserProfile = {
        ...userProfile,
        ...patch,
        displayName: (patch.displayName ?? userProfile.displayName).trim().slice(0, 120) || 'Traveler',
        homeCity: (patch.homeCity ?? userProfile.homeCity ?? '').trim().slice(0, 120),
        dietaryNotes: (patch.dietaryNotes ?? userProfile.dietaryNotes ?? '').trim().slice(0, 240),
        preferredCurrency: (patch.preferredCurrency ?? userProfile.preferredCurrency) as CurrencyCode,
        travelStyle: (patch.travelStyle ?? userProfile.travelStyle) as TravelStyle,
      };
      setUserProfile(next);

      if (isCloudSynced && user) {
        const ref = doc(db, 'users', user.uid);
        try {
          await updateDoc(ref, {
            displayName: next.displayName,
            homeCity: next.homeCity,
            preferredCurrency: next.preferredCurrency,
            travelStyle: next.travelStyle,
            dietaryNotes: next.dietaryNotes,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
        }
      }
    },
    [userProfile, isCloudSynced, user],
  );

  const saveTrip = useCallback(
    async (input: Omit<Trip, 'id' | 'userId'> & { id?: string }): Promise<Trip> => {
      const id = sanitizeFirestoreId(input.id || `trip_${Date.now()}`);
      const uid = user?.uid || 'demo_user';
      const existingTrip = trips.find((t) => t.id === id);

      const cleanTrip: Trip = {
        id,
        userId: uid,
        title: input.title.trim().slice(0, 160),
        origin: input.origin.trim().slice(0, 120),
        destination: input.destination.trim().slice(0, 120),
        ...(input.endingLocation?.trim()
          ? { endingLocation: input.endingLocation.trim().slice(0, 120) }
          : {}),
        ...(input.resolvedDestination?.trim()
          ? { resolvedDestination: input.resolvedDestination.trim().slice(0, 160) }
          : {}),
        ...(input.correctionNote?.trim()
          ? { correctionNote: input.correctionNote.trim().slice(0, 240) }
          : {}),
        startDate: input.startDate.slice(0, 32),
        endDate: input.endDate.slice(0, 32),
        travelers: Math.max(1, Math.min(50, Math.round(input.travelers))),
        budget: Math.max(0, Math.min(10000000, Number(input.budget))),
        currency: input.currency,
        status: input.status,
        interests: input.interests.slice(0, 15),
        days: input.days.slice(0, 30),
        accommodationSummary: (input.accommodationSummary || '').slice(0, 600),
        transportSummary: (input.transportSummary || '').slice(0, 600),
        isOfflineCached: Boolean(input.isOfflineCached),
        ...(input.travelCategory ? { travelCategory: input.travelCategory } : {}),
        ...(input.transportationPreference
          ? { transportationPreference: input.transportationPreference }
          : {}),
        ...(input.tripSummary ? { tripSummary: input.tripSummary.slice(0, 600) } : {}),
        ...(input.destinationOverview
          ? { destinationOverview: input.destinationOverview.slice(0, 600) }
          : {}),
        ...(input.transportationRecommendations
          ? { transportationRecommendations: input.transportationRecommendations.slice(0, 10) }
          : {}),
        ...(input.accommodationSuggestions
          ? { accommodationSuggestions: input.accommodationSuggestions.slice(0, 10) }
          : {}),
        ...(input.travelTips ? { travelTips: input.travelTips.slice(0, 10) } : {}),
        ...(input.budgetBreakdown ? { budgetBreakdown: input.budgetBreakdown } : {}),
      };

      setTrips((prev) => {
        const filtered = prev.filter((t) => t.id !== id);
        return [cleanTrip, ...filtered];
      });

      if (isCloudSynced && user) {
        const tripRef = doc(db, 'trips', id);
        try {
          if (existingTrip) {
            const updatePayload: Record<string, unknown> = {
              title: cleanTrip.title,
              startDate: cleanTrip.startDate,
              endDate: cleanTrip.endDate,
              travelers: cleanTrip.travelers,
              budget: cleanTrip.budget,
              currency: cleanTrip.currency,
              status: cleanTrip.status,
              interests: cleanTrip.interests,
              days: cleanTrip.days,
              accommodationSummary: cleanTrip.accommodationSummary,
              transportSummary: cleanTrip.transportSummary,
              isOfflineCached: cleanTrip.isOfflineCached,
              updatedAt: serverTimestamp(),
            };
            if (cleanTrip.endingLocation) updatePayload.endingLocation = cleanTrip.endingLocation;
            if (cleanTrip.resolvedDestination) {
              updatePayload.resolvedDestination = cleanTrip.resolvedDestination;
            }
            if (cleanTrip.correctionNote) updatePayload.correctionNote = cleanTrip.correctionNote;
            if (cleanTrip.travelCategory) updatePayload.travelCategory = cleanTrip.travelCategory;
            if (cleanTrip.transportationPreference) {
              updatePayload.transportationPreference = cleanTrip.transportationPreference;
            }
            if (cleanTrip.tripSummary) updatePayload.tripSummary = cleanTrip.tripSummary;
            if (cleanTrip.destinationOverview) {
              updatePayload.destinationOverview = cleanTrip.destinationOverview;
            }
            if (cleanTrip.transportationRecommendations) {
              updatePayload.transportationRecommendations = cleanTrip.transportationRecommendations;
            }
            if (cleanTrip.accommodationSuggestions) {
              updatePayload.accommodationSuggestions = cleanTrip.accommodationSuggestions;
            }
            if (cleanTrip.travelTips) updatePayload.travelTips = cleanTrip.travelTips;
            if (cleanTrip.budgetBreakdown) updatePayload.budgetBreakdown = cleanTrip.budgetBreakdown;

            await updateDoc(tripRef, updatePayload);
          } else {
            await setDoc(tripRef, {
              ...cleanTrip,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, existingTrip ? OperationType.UPDATE : OperationType.CREATE, `trips/${id}`);
        }
      }

      return cleanTrip;
    },
    [trips, user, isCloudSynced],
  );

  const toggleTripOfflineCache = useCallback(
    async (tripId: string) => {
      const target = trips.find((t) => t.id === tripId);
      if (!target) return;
      const nextFlag = !target.isOfflineCached;
      setTrips((prev) => prev.map((t) => (t.id === tripId ? { ...t, isOfflineCached: nextFlag } : t)));
      if (isCloudSynced && user) {
        try {
          await updateDoc(doc(db, 'trips', tripId), {
            isOfflineCached: nextFlag,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `trips/${tripId}`);
        }
      }
    },
    [trips, isCloudSynced, user],
  );

  const deleteTrip = useCallback(
    async (tripId: string) => {
      setTrips((prev) => prev.filter((t) => t.id !== tripId));
      if (isCloudSynced && user) {
        try {
          await deleteDoc(doc(db, 'trips', tripId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `trips/${tripId}`);
        }
      }
    },
    [isCloudSynced, user],
  );

  const saveExpenseGroup = useCallback(
    async (group: ExpenseGroup) => {
      const id = sanitizeFirestoreId(group.id || `grp_${Date.now()}`);
      const ownerId = user?.uid || group.ownerId || 'demo_user';
      const exists = expenseGroups.some((g) => g.id === id);
      const memberUids = Array.from(
        new Set([ownerId, ...(group.memberUids || []).filter(Boolean)]),
      ).slice(0, 20);

      const cleanGroup: ExpenseGroup = {
        id,
        ownerId,
        memberUids,
        name: group.name.trim().slice(0, 140),
        currency: group.currency,
        members: group.members.slice(0, 20).map((m, idx) => ({
          ...m,
          id: sanitizeFirestoreId(m.id),
          name: m.name.trim().slice(0, 80) || `Member ${idx + 1}`,
          role: m.role || (idx === 0 ? 'owner' : 'member'),
        })),
        expenses: group.expenses.slice(0, 100),
        settlements: (group.settlements || []).slice(0, 100),
        ...(group.destination?.trim() ? { destination: group.destination.trim().slice(0, 120) } : {}),
        ...(group.startDate?.trim() ? { startDate: group.startDate.trim().slice(0, 32) } : {}),
        ...(group.endDate?.trim() ? { endDate: group.endDate.trim().slice(0, 32) } : {}),
        ...(group.linkedTripId?.trim()
          ? { linkedTripId: sanitizeFirestoreId(group.linkedTripId.trim()) }
          : {}),
        ...(group.linkedTripTitle?.trim()
          ? { linkedTripTitle: group.linkedTripTitle.trim().slice(0, 160) }
          : {}),
        ...(typeof group.estimatedBudget === 'number' && Number.isFinite(group.estimatedBudget)
          ? { estimatedBudget: Math.max(0, Math.round(group.estimatedBudget * 100) / 100) }
          : {}),
        ...(group.inviteCode?.trim()
          ? { inviteCode: group.inviteCode.trim().slice(0, 32) }
          : {}),
      };

      setExpenseGroups((prev) => {
        const others = prev.filter((g) => g.id !== id);
        return [cleanGroup, ...others];
      });

      if (cleanGroup.inviteCode) {
        const invId = sanitizeFirestoreId(`inv_${id}`);
        setGroupInvitations((prev) => {
          const existingInv = prev.find((inv) => inv.groupId === id);
          const nextInv: GroupInvitation = {
            id: existingInv?.id || invId,
            groupId: id,
            groupName: cleanGroup.name,
            destination: cleanGroup.destination || 'Shared Destination',
            currency: cleanGroup.currency,
            code: cleanGroup.inviteCode || generateInviteCode(cleanGroup.name),
            status: existingInv?.status || 'active',
            createdAtIso: existingInv?.createdAtIso || new Date().toISOString(),
          };
          return [nextInv, ...prev.filter((inv) => inv.groupId !== id)];
        });
      }

      if (isCloudSynced && user) {
        const ref = doc(db, 'expenseGroups', id);
        try {
          if (exists) {
            const updatePayload: Record<string, unknown> = {
              name: cleanGroup.name,
              currency: cleanGroup.currency,
              memberUids: cleanGroup.memberUids,
              members: cleanGroup.members,
              expenses: cleanGroup.expenses,
              settlements: cleanGroup.settlements || [],
              updatedAt: serverTimestamp(),
            };
            if (cleanGroup.destination) updatePayload.destination = cleanGroup.destination;
            if (cleanGroup.startDate) updatePayload.startDate = cleanGroup.startDate;
            if (cleanGroup.endDate) updatePayload.endDate = cleanGroup.endDate;
            if (cleanGroup.linkedTripId) updatePayload.linkedTripId = cleanGroup.linkedTripId;
            if (cleanGroup.linkedTripTitle) updatePayload.linkedTripTitle = cleanGroup.linkedTripTitle;
            if (typeof cleanGroup.estimatedBudget === 'number') {
              updatePayload.estimatedBudget = cleanGroup.estimatedBudget;
            }
            if (cleanGroup.inviteCode) updatePayload.inviteCode = cleanGroup.inviteCode;

            await updateDoc(ref, updatePayload);
          } else {
            await setDoc(ref, {
              ...cleanGroup,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }

          // Sync normalized member, expense, and settlement collections in Firestore
          await Promise.all([
            ...cleanGroup.members.map(async (m) => {
              const docId = sanitizeFirestoreId(`${id}_${m.id}`);
              const mRef = doc(db, 'groupMembers', docId);
              const snap = await getDoc(mRef);
              if (snap.exists()) {
                await updateDoc(mRef, {
                  name: m.name,
                  role: m.role || 'member',
                  updatedAt: serverTimestamp(),
                });
              } else {
                await setDoc(mRef, {
                  id: docId,
                  groupId: id,
                  ownerId,
                  name: m.name,
                  role: m.role || 'member',
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
              }
            }),
            ...cleanGroup.expenses.map(async (exp) => {
              const docId = sanitizeFirestoreId(`${id}_${exp.id}`);
              const eRef = doc(db, 'groupExpenses', docId);
              const snap = await getDoc(eRef);
              const baseFields = {
                title: exp.title.slice(0, 120),
                category: exp.category.slice(0, 32),
                amount: exp.amount,
                currency: exp.currency || cleanGroup.currency,
                paidById: exp.paidById,
                date: exp.date,
                splitMode: exp.splitMode || 'equal',
                participantIds: exp.participantIds.slice(0, 20),
              };
              if (snap.exists()) {
                await updateDoc(eRef, {
                  ...baseFields,
                  updatedAt: serverTimestamp(),
                });
              } else {
                await setDoc(eRef, {
                  id: docId,
                  groupId: id,
                  ownerId,
                  ...baseFields,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
              }
            }),
            ...(cleanGroup.settlements || []).map(async (stl) => {
              const docId = sanitizeFirestoreId(`${id}_${stl.id}`);
              const sRef = doc(db, 'groupSettlements', docId);
              const snap = await getDoc(sRef);
              if (snap.exists()) {
                await updateDoc(sRef, {
                  status: stl.status,
                  paidDate: stl.paidDate,
                });
              } else {
                await setDoc(sRef, {
                  id: docId,
                  groupId: id,
                  ownerId,
                  fromId: stl.fromId,
                  fromName: stl.fromName.slice(0, 80),
                  toId: stl.toId,
                  toName: stl.toName.slice(0, 80),
                  amount: stl.amount,
                  currency: cleanGroup.currency,
                  status: stl.status,
                  paidDate: stl.paidDate,
                  createdAt: serverTimestamp(),
                });
              }
            }),
          ]);
        } catch (err) {
          handleFirestoreError(err, exists ? OperationType.UPDATE : OperationType.CREATE, `expenseGroups/${id}`);
        }
      }
    },
    [expenseGroups, user, isCloudSynced],
  );

  const deleteExpenseGroup = useCallback(
    async (groupId: string) => {
      if (groupId === 'grp_goa_trip') {
        try {
          localStorage.setItem(STORAGE_KEYS.goaSeedDismissed, '1');
        } catch {
          // ignore
        }
      }
      setExpenseGroups((prev) => prev.filter((g) => g.id !== groupId));
      setGroupInvitations((prev) => prev.filter((inv) => inv.groupId !== groupId));
      if (isCloudSynced && user) {
        try {
          await deleteDoc(doc(db, 'expenseGroups', groupId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `expenseGroups/${groupId}`);
        }
      }
    },
    [isCloudSynced, user],
  );

  const createOrRegenerateGroupInvite = useCallback(
    async (group: ExpenseGroup): Promise<GroupInvitation> => {
      const code = generateInviteCode(group.name);
      const invId = sanitizeFirestoreId(`inv_${group.id}`);
      const invite: GroupInvitation = {
        id: invId,
        groupId: group.id,
        groupName: group.name,
        destination: group.destination || 'Shared Destination',
        currency: group.currency,
        code,
        status: 'active',
        createdAtIso: new Date().toISOString(),
      };
      setGroupInvitations((prev) => [invite, ...prev.filter((i) => i.groupId !== group.id)]);
      await saveExpenseGroup({
        ...group,
        inviteCode: code,
      });

      if (isCloudSynced && user) {
        try {
          const iRef = doc(db, 'groupInvitations', invId);
          const snap = await getDoc(iRef);
          if (snap.exists()) {
            await updateDoc(iRef, {
              code,
              status: 'active',
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(iRef, {
              id: invId,
              groupId: group.id,
              ownerId: user.uid,
              groupName: invite.groupName.slice(0, 140),
              destination: invite.destination.slice(0, 120),
              currency: invite.currency,
              code,
              status: 'active',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `groupInvitations/${invId}`);
        }
      }
      return invite;
    },
    [saveExpenseGroup, isCloudSynced, user],
  );

  const revokeGroupInvite = useCallback(
    async (groupId: string) => {
      const invId = sanitizeFirestoreId(`inv_${groupId}`);
      setGroupInvitations((prev) =>
        prev.map((inv) => (inv.groupId === groupId ? { ...inv, status: 'revoked' } : inv)),
      );
      if (isCloudSynced && user) {
        try {
          const iRef = doc(db, 'groupInvitations', invId);
          const snap = await getDoc(iRef);
          if (snap.exists()) {
            await updateDoc(iRef, {
              status: 'revoked',
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `groupInvitations/${invId}`);
        }
      }
    },
    [isCloudSynced, user],
  );

  const joinGroupByInviteCode = useCallback(
    async (
      rawCode: string,
      rawMemberName: string,
    ): Promise<{ ok: boolean; error?: string; groupId?: string }> => {
      const cleanCode = rawCode.trim().toUpperCase();
      const memberName = rawMemberName.trim().slice(0, 60);
      if (!cleanCode) {
        return { ok: false, error: 'Enter an invitation code.' };
      }
      if (!memberName) {
        return { ok: false, error: 'Enter your display name to join the group.' };
      }

      const activeInvite = groupInvitations.find(
        (inv) => inv.status === 'active' && inv.code.toUpperCase() === cleanCode,
      );
      const targetGroup =
        expenseGroups.find((g) => activeInvite && g.id === activeInvite.groupId) ||
        expenseGroups.find(
          (g) => g.inviteCode && g.inviteCode.toUpperCase() === cleanCode &&
            !groupInvitations.some((inv) => inv.groupId === g.id && inv.status === 'revoked'),
        );

      if (!targetGroup) {
        return { ok: false, error: 'Invitation code is invalid or has been revoked.' };
      }
      if (targetGroup.members.length >= 20) {
        return { ok: false, error: 'This group has reached the 20-member maximum.' };
      }

      const duplicate = targetGroup.members.some(
        (m) => m.name.trim().toLowerCase() === memberName.toLowerCase(),
      );
      if (duplicate) {
        return { ok: true, groupId: targetGroup.id };
      }

      const palette = ['#0D9488', '#0891B2', '#D97706', '#2563EB', '#7C3AED'];
      const newMember = {
        id: sanitizeFirestoreId(`mem_${Date.now()}`),
        name: memberName,
        role: 'member' as const,
        avatarColor: palette[targetGroup.members.length % palette.length],
      };

      await saveExpenseGroup({
        ...targetGroup,
        members: [...targetGroup.members, newMember],
      });

      return { ok: true, groupId: targetGroup.id };
    },
    [groupInvitations, expenseGroups, saveExpenseGroup],
  );

  const toggleSavedDestination = useCallback(
    async (slug: string, name: string, country: string, notes?: string) => {
      const existingSaved = savedDestinations.find((s) => s.destinationSlug === slug);
      if (existingSaved) {
        setSavedDestinations((prev) => prev.filter((s) => s.id !== existingSaved.id));
        if (isCloudSynced && user) {
          try {
            await deleteDoc(doc(db, 'savedDestinations', existingSaved.id));
          } catch (err) {
            handleFirestoreError(err, OperationType.DELETE, `savedDestinations/${existingSaved.id}`);
          }
        }
        return;
      }

      const id = sanitizeFirestoreId(`saved_${slug}_${Date.now()}`);
      const newItem: SavedDestination = {
        id,
        userId: user?.uid || 'demo_user',
        destinationSlug: slug.slice(0, 80),
        name: name.slice(0, 120),
        country: country.slice(0, 100),
        notes: (notes || 'Saved from TRAVELGURU AI destination guide').slice(0, 400),
      };
      setSavedDestinations((prev) => [newItem, ...prev]);

      if (isCloudSynced && user) {
        try {
          await setDoc(doc(db, 'savedDestinations', id), {
            ...newItem,
            createdAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `savedDestinations/${id}`);
        }
      }
    },
    [savedDestinations, isCloudSynced, user],
  );

  const addTrustedContact = useCallback(
    async (contact: Omit<TrustedContact, 'id' | 'userId'>) => {
      const id = sanitizeFirestoreId(`tc_${Date.now()}`);
      const newContact: TrustedContact = {
        id,
        userId: user?.uid || 'demo_user',
        name: contact.name.trim().slice(0, 120),
        relationship: contact.relationship.trim().slice(0, 60),
        phone: contact.phone.trim().slice(0, 40),
        email: contact.email ? contact.email.trim().slice(0, 160) : '',
      };

      setTrustedContacts((prev) => [newContact, ...prev]);
      if (isCloudSynced && user) {
        try {
          await setDoc(doc(db, 'trustedContacts', id), {
            ...newContact,
            createdAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `trustedContacts/${id}`);
        }
      }
    },
    [isCloudSynced, user],
  );

  const updateTrustedContact = useCallback(
    async (contactId: string, contact: Omit<TrustedContact, 'id' | 'userId'>) => {
      const cleanName = contact.name.trim().slice(0, 120);
      const cleanRel = contact.relationship.trim().slice(0, 60);
      const cleanPhone = contact.phone.trim().slice(0, 40);
      const cleanEmail = contact.email ? contact.email.trim().slice(0, 160) : '';

      setTrustedContacts((prev) =>
        prev.map((c) =>
          c.id === contactId
            ? {
                ...c,
                name: cleanName,
                relationship: cleanRel,
                phone: cleanPhone,
                email: cleanEmail,
              }
            : c,
        ),
      );

      if (isCloudSynced && user) {
        try {
          await updateDoc(doc(db, 'trustedContacts', contactId), {
            name: cleanName,
            relationship: cleanRel,
            phone: cleanPhone,
            email: cleanEmail,
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `trustedContacts/${contactId}`);
        }
      }
    },
    [isCloudSynced, user],
  );

  const deleteTrustedContact = useCallback(
    async (contactId: string) => {
      setTrustedContacts((prev) => prev.filter((c) => c.id !== contactId));
      if (isCloudSynced && user) {
        try {
          await deleteDoc(doc(db, 'trustedContacts', contactId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `trustedContacts/${contactId}`);
        }
      }
    },
    [isCloudSynced, user],
  );

  const togglePartnerRequest = useCallback(
    async (profileId: string, partnerName: string, destination: string, message?: string) => {
      const existingReq = partnerRequests.find((r) => r.partnerProfileId === profileId);
      if (existingReq) {
        const nextStatus = existingReq.status === 'pending' ? 'withdrawn' : 'pending';
        setPartnerRequests((prev) =>
          prev.map((r) => (r.id === existingReq.id ? { ...r, status: nextStatus } : r)),
        );
        if (isCloudSynced && user) {
          try {
            await updateDoc(doc(db, 'partnerRequests', existingReq.id), {
              status: nextStatus,
              updatedAt: serverTimestamp(),
            });
          } catch (err) {
            handleFirestoreError(err, OperationType.UPDATE, `partnerRequests/${existingReq.id}`);
          }
        }
        return;
      }

      const id = sanitizeFirestoreId(`pr_${profileId}_${Date.now()}`);
      const newReq: PartnerRequest = {
        id,
        userId: user?.uid || 'demo_user',
        partnerProfileId: profileId.slice(0, 80),
        partnerName: partnerName.slice(0, 120),
        destination: destination.slice(0, 120),
        message: (message || 'Hi! Our travel dates overlap and I would love to coordinate a day trip.').slice(0, 360),
        status: 'pending',
      };
      setPartnerRequests((prev) => [newReq, ...prev]);
      if (isCloudSynced && user) {
        try {
          await setDoc(doc(db, 'partnerRequests', id), {
            ...newReq,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `partnerRequests/${id}`);
        }
      }
    },
    [partnerRequests, isCloudSynced, user],
  );

  const publishAnnouncement = useCallback(
    async (ann: Omit<Announcement, 'id' | 'authorUid'>) => {
      const id = sanitizeFirestoreId(`ann_${Date.now()}`);
      const newAnn: Announcement = {
        id,
        title: ann.title.trim().slice(0, 160),
        destination: ann.destination.trim().slice(0, 120),
        severity: ann.severity,
        body: ann.body.trim().slice(0, 1000),
        authorUid: user?.uid || 'demo_admin',
      };
      setAnnouncements((prev) => [newAnn, ...prev]);

      if (isAdmin && user) {
        try {
          await setDoc(doc(db, 'announcements', id), {
            ...newAnn,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `announcements/${id}`);
        }
      }
    },
    [isAdmin, user],
  );

  const deleteAnnouncement = useCallback(
    async (id: string) => {
      setAnnouncements((prev) => prev.filter((a) => a.id !== id));
      if (isAdmin && user) {
        try {
          await deleteDoc(doc(db, 'announcements', id));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `announcements/${id}`);
        }
      }
    },
    [isAdmin, user],
  );

  const saveExpenseBudget = useCallback(
    async (input: Omit<SavedExpenseBudget, 'id' | 'userId'> & { id?: string }): Promise<SavedExpenseBudget> => {
      const id = sanitizeFirestoreId(input.id || `bgt_${Date.now()}`);
      const uid = user?.uid || 'demo_user';
      const exists = savedBudgets.some((b) => b.id === id);

      const cleanBudget: SavedExpenseBudget = {
        id,
        userId: uid,
        title: input.title.trim().slice(0, 160),
        origin: input.origin.trim().slice(0, 120),
        destination: input.destination.trim().slice(0, 120),
        ...(input.startDate?.trim() ? { startDate: input.startDate.trim().slice(0, 32) } : {}),
        ...(input.endDate?.trim() ? { endDate: input.endDate.trim().slice(0, 32) } : {}),
        days: Math.max(1, Math.min(60, Math.round(input.days))),
        travelers: Math.max(1, Math.min(50, Math.round(input.travelers))),
        rooms: Math.max(1, Math.min(50, Math.round(input.rooms))),
        currency: input.currency,
        availableBudget: Math.max(0, Math.min(10000000, Number(input.availableBudget) || 0)),
        categories: {
          transportation: Math.max(0, Number(input.categories.transportation) || 0),
          accommodation: Math.max(0, Number(input.categories.accommodation) || 0),
          food: Math.max(0, Number(input.categories.food) || 0),
          attractions: Math.max(0, Number(input.categories.attractions) || 0),
          entertainment: Math.max(0, Number(input.categories.entertainment) || 0),
          shopping: Math.max(0, Number(input.categories.shopping) || 0),
          misc: Math.max(0, Number(input.categories.misc) || 0),
        },
        customExpenses: input.customExpenses.slice(0, 100).map((c) => ({
          id: sanitizeFirestoreId(c.id),
          title: c.title.trim().slice(0, 80),
          category: c.category,
          amount: Math.max(0, Number(c.amount) || 0),
        })),
        ...(input.importedTripId?.trim()
          ? { importedTripId: sanitizeFirestoreId(input.importedTripId.trim()) }
          : {}),
        ...(input.importedTripTitle?.trim()
          ? { importedTripTitle: input.importedTripTitle.trim().slice(0, 160) }
          : {}),
        totalEstimatedCost: Math.max(0, Number(input.totalEstimatedCost) || 0),
        perPersonCost: Math.max(0, Number(input.perPersonCost) || 0),
        utilizationPercent: Math.max(0, Number(input.utilizationPercent) || 0),
        estimationSource: input.estimationSource,
        ...(input.notes?.trim() ? { notes: input.notes.trim().slice(0, 400) } : {}),
        updatedAt: new Date().toISOString(),
      };

      setSavedBudgets((prev) => {
        const next = [cleanBudget, ...prev.filter((b) => b.id !== id)];
        if (!user) writeStorage(STORAGE_KEYS.savedBudgets, next);
        return next;
      });

      if (isCloudSynced && user) {
        const ref = doc(db, 'savedBudgets', id);
        try {
          if (exists) {
            const updatePayload: Record<string, unknown> = {
              title: cleanBudget.title,
              origin: cleanBudget.origin,
              destination: cleanBudget.destination,
              days: cleanBudget.days,
              travelers: cleanBudget.travelers,
              rooms: cleanBudget.rooms,
              currency: cleanBudget.currency,
              availableBudget: cleanBudget.availableBudget,
              categories: cleanBudget.categories,
              customExpenses: cleanBudget.customExpenses,
              totalEstimatedCost: cleanBudget.totalEstimatedCost,
              perPersonCost: cleanBudget.perPersonCost,
              utilizationPercent: cleanBudget.utilizationPercent,
              estimationSource: cleanBudget.estimationSource,
              updatedAt: serverTimestamp(),
            };
            if (cleanBudget.startDate) updatePayload.startDate = cleanBudget.startDate;
            if (cleanBudget.endDate) updatePayload.endDate = cleanBudget.endDate;
            if (cleanBudget.importedTripId) updatePayload.importedTripId = cleanBudget.importedTripId;
            if (cleanBudget.importedTripTitle) updatePayload.importedTripTitle = cleanBudget.importedTripTitle;
            if (cleanBudget.notes) updatePayload.notes = cleanBudget.notes;
            await updateDoc(ref, updatePayload);
          } else {
            const { updatedAt: _u, ...rest } = cleanBudget;
            await setDoc(ref, {
              ...rest,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, exists ? OperationType.UPDATE : OperationType.CREATE, `savedBudgets/${id}`);
        }
      }

      return cleanBudget;
    },
    [savedBudgets, user, isCloudSynced],
  );

  const deleteExpenseBudget = useCallback(
    async (budgetId: string) => {
      setSavedBudgets((prev) => {
        const next = prev.filter((b) => b.id !== budgetId);
        if (!user) writeStorage(STORAGE_KEYS.savedBudgets, next);
        return next;
      });
      if (isCloudSynced && user) {
        try {
          await deleteDoc(doc(db, 'savedBudgets', budgetId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `savedBudgets/${budgetId}`);
        }
      }
    },
    [isCloudSynced, user],
  );

  const saveChatConversation = useCallback(
    async (
      input: Omit<ChatConversation, 'userId'> & { id: string },
    ): Promise<ChatConversation> => {
      const id = sanitizeFirestoreId(input.id || `chat_${Date.now()}`);
      const uid = user?.uid || 'demo_user';
      const exists = chatConversations.some((c) => c.id === id);
      const nowIso = new Date().toISOString();

      const sanitizeMsg = (m: ChatMessage): ChatMessage => ({
        id: m.id,
        role: m.role,
        content: m.content.slice(0, 3500),
        timestamp: m.timestamp,
        ...(m.language ? { language: m.language } : {}),
        ...(m.toolMode ? { toolMode: m.toolMode } : {}),
        ...(m.detectedDestination ? { detectedDestination: m.detectedDestination.slice(0, 140) } : {}),
        ...(m.destinationCards && m.destinationCards.length > 0
          ? { destinationCards: m.destinationCards.slice(0, 3) }
          : {}),
        ...(m.suggestedFollowUps && m.suggestedFollowUps.length > 0
          ? { suggestedFollowUps: m.suggestedFollowUps.slice(0, 3) }
          : {}),
        ...(m.itinerarySuggestion ? { itinerarySuggestion: m.itinerarySuggestion } : {}),
        ...(m.liveInfoNotice ? { liveInfoNotice: m.liveInfoNotice.slice(0, 280) } : {}),
        ...(m.regenerated ? { regenerated: true } : {}),
      });

      const cleanConv: ChatConversation = {
        id,
        userId: uid,
        title: input.title.trim().slice(0, 120) || 'Travel Assistant Chat',
        destinationContext: input.destinationContext.trim().slice(0, 160) || 'Global',
        ...(input.linkedTripId?.trim()
          ? { linkedTripId: sanitizeFirestoreId(input.linkedTripId.trim()) }
          : {}),
        language: input.language,
        messages: input.messages.slice(-80).map(sanitizeMsg),
        createdAtIso: (input.createdAtIso || nowIso).slice(0, 40),
        updatedAtIso: nowIso.slice(0, 40),
      };

      setChatConversations((prev) => {
        const next = [cleanConv, ...prev.filter((c) => c.id !== id)];
        if (!user) writeStorage(STORAGE_KEYS.chatConversations, next);
        return next;
      });

      if (isCloudSynced && user) {
        const ref = doc(db, 'chatConversations', id);
        try {
          if (exists) {
            const updatePayload: Record<string, unknown> = {
              title: cleanConv.title,
              destinationContext: cleanConv.destinationContext,
              language: cleanConv.language,
              messages: cleanConv.messages,
              updatedAtIso: cleanConv.updatedAtIso,
              updatedAt: serverTimestamp(),
            };
            if (cleanConv.linkedTripId) {
              updatePayload.linkedTripId = cleanConv.linkedTripId;
            }
            await updateDoc(ref, updatePayload);
          } else {
            await setDoc(ref, {
              ...cleanConv,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(
            err,
            exists ? OperationType.UPDATE : OperationType.CREATE,
            `chatConversations/${id}`,
          );
        }
      }

      return cleanConv;
    },
    [chatConversations, user, isCloudSynced],
  );

  const renameChatConversation = useCallback(
    async (conversationId: string, newTitle: string) => {
      const trimmed = newTitle.trim().slice(0, 120);
      if (!trimmed) return;
      const nowIso = new Date().toISOString().slice(0, 40);
      setChatConversations((prev) => {
        const next = prev.map((c) =>
          c.id === conversationId ? { ...c, title: trimmed, updatedAtIso: nowIso } : c,
        );
        if (!user) writeStorage(STORAGE_KEYS.chatConversations, next);
        return next;
      });
      if (isCloudSynced && user) {
        try {
          await updateDoc(doc(db, 'chatConversations', conversationId), {
            title: trimmed,
            updatedAtIso: nowIso,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `chatConversations/${conversationId}`);
        }
      }
    },
    [isCloudSynced, user],
  );

  const deleteChatConversation = useCallback(
    async (conversationId: string) => {
      setChatConversations((prev) => {
        const next = prev.filter((c) => c.id !== conversationId);
        if (!user) writeStorage(STORAGE_KEYS.chatConversations, next);
        return next;
      });
      if (isCloudSynced && user) {
        try {
          await deleteDoc(doc(db, 'chatConversations', conversationId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `chatConversations/${conversationId}`);
        }
      }
    },
    [isCloudSynced, user],
  );

  const saveBookingOption = useCallback(
    async (
      input: Omit<SavedBookingOption, 'id' | 'userId' | 'savedAtIso' | 'createdAt'> & { id?: string },
    ): Promise<SavedBookingOption> => {
      const id = sanitizeFirestoreId(input.id || `bk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
      const uid = user?.uid || 'demo_user';
      const nowIso = new Date().toISOString().slice(0, 40);
      const safeUrl = sanitizeBookingUrl(input.bookingUrl, 'https://www.google.com/travel/').slice(0, 500);
      const cleanOrigin = input.origin?.trim().slice(0, 120);
      const cleanCostNote = input.estimatedCostNote?.trim().slice(0, 160);

      const cleanOption: SavedBookingOption = {
        id,
        userId: uid,
        category: input.category,
        providerName: input.providerName.trim().slice(0, 120) || 'Booking Portal',
        optionName: input.optionName.trim().slice(0, 160) || 'Recommended Option',
        destination: input.destination.trim().slice(0, 120) || 'Destination',
        ...(cleanOrigin ? { origin: cleanOrigin } : {}),
        details: input.details.trim().slice(0, 500),
        travelInfo: input.travelInfo.trim().slice(0, 300),
        ...(cleanCostNote ? { estimatedCostNote: cleanCostNote } : {}),
        bookingUrl: safeUrl,
        sourceType: input.sourceType,
        currency: input.currency,
        savedAtIso: nowIso,
      };

      setSavedBookings((prev) => {
        const next = [cleanOption, ...prev.filter((b) => b.id !== id)].slice(0, 50);
        if (!user) writeStorage(STORAGE_KEYS.savedBookings, next);
        return next;
      });

      if (isCloudSynced && user) {
        try {
          await setDoc(doc(db, 'savedBookings', id), {
            ...cleanOption,
            createdAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `savedBookings/${id}`);
        }
      }

      return cleanOption;
    },
    [isCloudSynced, user],
  );

  const removeBookingOption = useCallback(
    async (bookingId: string) => {
      setSavedBookings((prev) => {
        const next = prev.filter((b) => b.id !== bookingId);
        if (!user) writeStorage(STORAGE_KEYS.savedBookings, next);
        return next;
      });
      if (isCloudSynced && user) {
        try {
          await deleteDoc(doc(db, 'savedBookings', bookingId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `savedBookings/${bookingId}`);
        }
      }
    },
    [isCloudSynced, user],
  );

  const recordBookingSearch = useCallback(
    async (
      entry: Omit<BookingSearchHistoryEntry, 'id' | 'userId' | 'searchedAtIso' | 'createdAt'>,
    ): Promise<BookingSearchHistoryEntry> => {
      const id = sanitizeFirestoreId(`bks_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
      const uid = user?.uid || 'demo_user';
      const nowIso = new Date().toISOString().slice(0, 40);

      const cleanEntry: BookingSearchHistoryEntry = {
        id,
        userId: uid,
        category: entry.category,
        ...(entry.origin?.trim() ? { origin: entry.origin.trim().slice(0, 120) } : {}),
        destination: entry.destination.trim().slice(0, 120) || 'Destination',
        ...(entry.departureDate?.trim() ? { departureDate: entry.departureDate.trim().slice(0, 32) } : {}),
        ...(entry.returnDate?.trim() ? { returnDate: entry.returnDate.trim().slice(0, 32) } : {}),
        ...(entry.checkInDate?.trim() ? { checkInDate: entry.checkInDate.trim().slice(0, 32) } : {}),
        ...(entry.checkOutDate?.trim() ? { checkOutDate: entry.checkOutDate.trim().slice(0, 32) } : {}),
        ...(entry.preferredDate?.trim() ? { preferredDate: entry.preferredDate.trim().slice(0, 32) } : {}),
        travelers: Math.max(1, Math.min(50, Math.round(entry.travelers || 1))),
        ...(typeof entry.rooms === 'number' && Number.isFinite(entry.rooms)
          ? { rooms: Math.max(1, Math.min(20, Math.round(entry.rooms))) }
          : {}),
        ...(entry.travelClass?.trim() ? { travelClass: entry.travelClass.trim().slice(0, 80) } : {}),
        ...(entry.activityCategory?.trim()
          ? { activityCategory: entry.activityCategory.trim().slice(0, 80) }
          : {}),
        budgetMax: Math.max(0, Math.min(10000000, Math.round(entry.budgetMax || 0))),
        currency: entry.currency,
        ...(entry.linkedTripTitle?.trim()
          ? { linkedTripTitle: entry.linkedTripTitle.trim().slice(0, 160) }
          : {}),
        searchedAtIso: nowIso,
      };

      setBookingSearches((prev) => {
        const next = [cleanEntry, ...prev].slice(0, 30);
        if (!user) writeStorage(STORAGE_KEYS.bookingSearches, next);
        return next;
      });

      if (isCloudSynced && user) {
        try {
          await setDoc(doc(db, 'bookingSearches', id), {
            ...cleanEntry,
            createdAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `bookingSearches/${id}`);
        }
      }

      return cleanEntry;
    },
    [isCloudSynced, user],
  );

  const deleteBookingSearch = useCallback(
    async (searchId: string) => {
      setBookingSearches((prev) => {
        const next = prev.filter((s) => s.id !== searchId);
        if (!user) writeStorage(STORAGE_KEYS.bookingSearches, next);
        return next;
      });
      if (isCloudSynced && user) {
        try {
          await deleteDoc(doc(db, 'bookingSearches', searchId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `bookingSearches/${searchId}`);
        }
      }
    },
    [isCloudSynced, user],
  );

  const openBookingWithTrip = useCallback(
    (source: { kind: 'trip'; trip: Trip } | { kind: 'draft'; draft: GeneratedTripDraft }) => {
      const prefill = buildBookingPrefillFromTrip(source);
      setBookingPrefill(prefill);
      navigate('booking');
    },
    [navigate],
  );

  const blockedPartnerUids = useMemo(
    () =>
      Array.from(
        new Set(
          partnerSafetyActions
            .filter((a) => a.actionType === 'block')
            .map((a) => a.targetUid),
        ),
      ),
    [partnerSafetyActions],
  );

  const effectiveDiscoverablePartners = useMemo(() => {
    if (user) {
      return discoverablePartners;
    }
    return getCommunitySamplePartnerProfiles();
  }, [user, discoverablePartners]);

  const saveMyPartnerProfile = useCallback(
    async (input: {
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
    }): Promise<{ ok: boolean; error?: string; profile?: TravelPartnerProfile }> => {
      const validation = validatePartnerProfileInput(input);
      if (!validation.valid) {
        return { ok: false, error: validation.error };
      }

      const uid = sanitizeFirestoreId(user?.uid || 'demo_user');
      const nowIso = new Date().toISOString().slice(0, 40);
      const safePhoto = sanitizeProfilePhotoUrl(input.photoUrl);
      const cleanProfile: TravelPartnerProfile = {
        id: uid,
        userId: uid,
        displayName: input.displayName.trim().slice(0, 120),
        ...(safePhoto ? { photoUrl: safePhoto } : {}),
        ...(typeof input.age === 'number' && Number.isFinite(input.age)
          ? { age: Math.max(18, Math.min(110, Math.round(input.age))) }
          : {}),
        homeCity: input.homeCity.trim().slice(0, 120),
        preferredDestinations: input.preferredDestinations
          .map((d) => d.trim().slice(0, 80))
          .filter(Boolean)
          .slice(0, 12),
        travelInterests: input.travelInterests
          .map((i) => i.trim().slice(0, 60))
          .filter(Boolean)
          .slice(0, 15),
        preferredTravelStyle: input.preferredTravelStyle,
        budgetMin: Math.max(0, Math.min(10000000, Math.round(input.budgetMin))),
        budgetMax: Math.max(1, Math.min(10000000, Math.round(input.budgetMax))),
        currency: input.currency,
        ...(input.preferredStartDate?.trim()
          ? { preferredStartDate: input.preferredStartDate.trim().slice(0, 32) }
          : {}),
        ...(input.preferredEndDate?.trim()
          ? { preferredEndDate: input.preferredEndDate.trim().slice(0, 32) }
          : {}),
        preferredGroupSize: input.preferredGroupSize,
        languagesSpoken: input.languagesSpoken
          .map((l) => l.trim().slice(0, 48))
          .filter(Boolean)
          .slice(0, 12),
        shortBio: input.shortBio.trim().slice(0, 600),
        isDiscoverable: Boolean(input.isDiscoverable),
        isVerifiedProfile: Boolean(user && user.emailVerified),
        updatedAtIso: nowIso,
      };

      const existed = Boolean(myPartnerProfile);
      setMyPartnerProfile(cleanProfile);

      if (isCloudSynced && user) {
        try {
          if (existed) {
            await setDoc(
              doc(db, 'travelPartnerProfiles', uid),
              {
                ...cleanProfile,
                updatedAt: serverTimestamp(),
              },
              { merge: true },
            );
          } else {
            await setDoc(doc(db, 'travelPartnerProfiles', uid), {
              ...cleanProfile,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(
            err,
            existed ? OperationType.UPDATE : OperationType.CREATE,
            `travelPartnerProfiles/${uid}`,
          );
        }
      }

      return { ok: true, profile: cleanProfile };
    },
    [user, isCloudSynced, myPartnerProfile],
  );

  const deleteMyPartnerProfile = useCallback(async () => {
    const uid = sanitizeFirestoreId(user?.uid || 'demo_user');
    setMyPartnerProfile(null);
    if (!user) {
      try {
        localStorage.removeItem(STORAGE_KEYS.myPartnerProfile);
      } catch {
        // Ignore cleanly
      }
    }
    if (isCloudSynced && user) {
      try {
        await deleteDoc(doc(db, 'travelPartnerProfiles', uid));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `travelPartnerProfiles/${uid}`);
      }
    }
  }, [user, isCloudSynced]);

  const sendPartnerConnectionRequest = useCallback(
    async (
      target: TravelPartnerProfile,
      destination: string,
      introMessage?: string,
    ): Promise<{ ok: boolean; error?: string; connection?: PartnerConnection }> => {
      const currentUid = sanitizeFirestoreId(user?.uid || 'demo_user');
      if (target.userId === currentUid) {
        return { ok: false, error: 'You cannot send a travel request to your own profile.' };
      }
      if (blockedPartnerUids.includes(target.userId)) {
        return { ok: false, error: 'Unblock this traveler before sending a connection request.' };
      }

      const connectionId = buildCanonicalConnectionId(currentUid, target.userId);
      const existingConn = partnerConnections.find((c) => c.id === connectionId);
      if (existingConn && existingConn.status === 'pending') {
        return {
          ok: false,
          error:
            existingConn.senderUid === currentUid
              ? 'A pending travel request already exists for this traveler.'
              : 'This traveler already sent you a pending request. Accept or reject it in Requests & Chat.',
        };
      }
      if (existingConn && existingConn.status === 'accepted') {
        return { ok: false, error: 'You are already connected with this traveler.' };
      }

      const nowIso = new Date().toISOString().slice(0, 40);
      const myName =
        myPartnerProfile?.displayName || userProfile.displayName || 'Traveler';
      const myCity = myPartnerProfile?.homeCity || userProfile.homeCity || '';
      const myPhoto = sanitizeProfilePhotoUrl(myPartnerProfile?.photoUrl);
      const targetPhoto = sanitizeProfilePhotoUrl(target.photoUrl);
      const sortedUids =
        currentUid <= target.userId ? [currentUid, target.userId] : [target.userId, currentUid];

      const cleanConn: PartnerConnection = {
        id: connectionId,
        participantUids: sortedUids,
        senderUid: currentUid,
        senderName: myName.slice(0, 120),
        ...(myCity ? { senderHomeCity: myCity.slice(0, 120) } : {}),
        ...(myPhoto ? { senderPhotoUrl: myPhoto } : {}),
        recipientUid: target.userId,
        recipientName: target.displayName.slice(0, 120),
        ...(target.homeCity ? { recipientHomeCity: target.homeCity.slice(0, 120) } : {}),
        ...(targetPhoto ? { recipientPhotoUrl: targetPhoto } : {}),
        destination:
          (destination || target.preferredDestinations[0] || 'Shared Trip').trim().slice(0, 120),
        introMessage: (
          introMessage?.trim() ||
          'Hi! Our travel plans align and I would love to coordinate a trip.'
        ).slice(0, 400),
        status: 'pending',
        createdAtIso: existingConn?.createdAtIso || nowIso,
        updatedAtIso: nowIso,
      };

      setPartnerConnections((prev) => [cleanConn, ...prev.filter((c) => c.id !== connectionId)]);

      if (isCloudSynced && user) {
        try {
          if (existingConn) {
            await updateDoc(doc(db, 'partnerConnections', connectionId), {
              status: 'pending',
              introMessage: cleanConn.introMessage,
              updatedAtIso: nowIso,
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(doc(db, 'partnerConnections', connectionId), {
              ...cleanConn,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(
            err,
            existingConn ? OperationType.UPDATE : OperationType.CREATE,
            `partnerConnections/${connectionId}`,
          );
        }
      }

      return { ok: true, connection: cleanConn };
    },
    [
      user,
      isCloudSynced,
      blockedPartnerUids,
      partnerConnections,
      myPartnerProfile,
      userProfile.displayName,
      userProfile.homeCity,
    ],
  );

  const respondPartnerConnectionRequest = useCallback(
    async (connectionId: string, decision: 'accepted' | 'rejected') => {
      const target = partnerConnections.find((c) => c.id === connectionId);
      if (!target) return;
      const nowIso = new Date().toISOString().slice(0, 40);

      setPartnerConnections((prev) =>
        prev.map((c) =>
          c.id === connectionId ? { ...c, status: decision, updatedAtIso: nowIso } : c,
        ),
      );

      if (isCloudSynced && user) {
        try {
          await updateDoc(doc(db, 'partnerConnections', connectionId), {
            status: decision,
            updatedAtIso: nowIso,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `partnerConnections/${connectionId}`);
        }
      }

      if (decision === 'accepted') {
        const threadId = buildCanonicalThreadId(target.senderUid, target.recipientUid);
        const existingThread = partnerThreads.find((t) => t.id === threadId);
        if (!existingThread) {
          const newThread: PartnerChatThread = {
            id: threadId,
            connectionId,
            participantUids: target.participantUids,
            participantNames: {
              [target.senderUid]: target.senderName,
              [target.recipientUid]: target.recipientName,
            },
            lastMessageText: '',
            lastMessageAtIso: '',
            lastMessageSenderUid: '',
            lastReadAtByUid: {
              [target.senderUid]: nowIso,
              [target.recipientUid]: nowIso,
            },
          };
          setPartnerThreads((prev) => [newThread, ...prev.filter((t) => t.id !== threadId)]);
          if (isCloudSynced && user) {
            try {
              await setDoc(doc(db, 'partnerThreads', threadId), {
                ...newThread,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            } catch (err) {
              handleFirestoreError(err, OperationType.CREATE, `partnerThreads/${threadId}`);
            }
          }
        }
      }
    },
    [partnerConnections, partnerThreads, isCloudSynced, user],
  );

  const cancelPartnerConnectionRequest = useCallback(
    async (connectionId: string) => {
      const nowIso = new Date().toISOString().slice(0, 40);
      setPartnerConnections((prev) =>
        prev.map((c) =>
          c.id === connectionId ? { ...c, status: 'cancelled', updatedAtIso: nowIso } : c,
        ),
      );
      if (isCloudSynced && user) {
        try {
          await updateDoc(doc(db, 'partnerConnections', connectionId), {
            status: 'cancelled',
            updatedAtIso: nowIso,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `partnerConnections/${connectionId}`);
        }
      }
    },
    [isCloudSynced, user],
  );

  const removePartnerConnection = useCallback(
    async (connectionId: string) => {
      const target = partnerConnections.find((c) => c.id === connectionId);
      setPartnerConnections((prev) => prev.filter((c) => c.id !== connectionId));
      if (target) {
        const threadId = buildCanonicalThreadId(target.senderUid, target.recipientUid);
        setPartnerThreads((prev) => prev.filter((t) => t.id !== threadId));
        if (activePartnerThreadId === threadId) {
          setActivePartnerThreadId(null);
        }
      }
      if (isCloudSynced && user) {
        try {
          await deleteDoc(doc(db, 'partnerConnections', connectionId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `partnerConnections/${connectionId}`);
        }
      }
    },
    [partnerConnections, activePartnerThreadId, isCloudSynced, user],
  );

  const createTravelPartnerGroup = useCallback(
    async (input: {
      groupName: string;
      destination: string;
      startDate: string;
      endDate: string;
      maxGroupSize: number;
      description: string;
      invitedUids?: string[];
    }): Promise<{ ok: boolean; error?: string; group?: TravelPartnerGroup }> => {
      const validation = validateTravelGroupInput(input);
      if (!validation.valid) {
        return { ok: false, error: validation.error };
      }

      const currentUid = sanitizeFirestoreId(user?.uid || 'demo_user');
      const creatorName =
        myPartnerProfile?.displayName || userProfile.displayName || 'Traveler';
      const creatorCity = myPartnerProfile?.homeCity || userProfile.homeCity || '';
      const id = sanitizeFirestoreId(`tgrp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
      const nowIso = new Date().toISOString().slice(0, 40);
      const maxGroupSize = Math.max(2, Math.min(20, Math.round(input.maxGroupSize)));
      const cleanInvites = Array.from(
        new Set(
          (input.invitedUids || [])
            .map((uid) => sanitizeFirestoreId(uid))
            .filter((uid) => uid && uid !== currentUid),
        ),
      ).slice(0, 40);

      const newGroup: TravelPartnerGroup = {
        id,
        creatorUid: currentUid,
        creatorName: creatorName.slice(0, 120),
        groupName: input.groupName.trim().slice(0, 140),
        destination: input.destination.trim().slice(0, 120),
        startDate: input.startDate.trim().slice(0, 32),
        endDate: input.endDate.trim().slice(0, 32),
        maxGroupSize,
        description: input.description.trim().slice(0, 600),
        memberUids: [currentUid],
        invitedUids: cleanInvites,
        members: [
          {
            uid: currentUid,
            displayName: creatorName.slice(0, 120),
            ...(creatorCity ? { homeCity: creatorCity.slice(0, 120) } : {}),
            role: 'creator',
            joinedAtIso: nowIso,
          },
        ],
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
      };

      setTravelPartnerGroups((prev) => [newGroup, ...prev]);

      if (isCloudSynced && user) {
        try {
          await setDoc(doc(db, 'travelGroups', id), {
            ...newGroup,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `travelGroups/${id}`);
        }
      }

      return { ok: true, group: newGroup };
    },
    [user, isCloudSynced, myPartnerProfile, userProfile.displayName, userProfile.homeCity],
  );

  const invitePartnerToGroup = useCallback(
    async (groupId: string, targetUid: string): Promise<{ ok: boolean; error?: string }> => {
      const group = travelPartnerGroups.find((g) => g.id === groupId);
      if (!group) return { ok: false, error: 'Travel group not found.' };
      if (group.memberUids.includes(targetUid)) {
        return { ok: false, error: 'This traveler is already a member of the group.' };
      }
      if (group.invitedUids.includes(targetUid)) {
        return { ok: false, error: 'This traveler has already been invited.' };
      }
      if (group.memberUids.length >= group.maxGroupSize) {
        return { ok: false, error: 'This group has already reached its maximum capacity.' };
      }

      const nextInvited = [...group.invitedUids, sanitizeFirestoreId(targetUid)].slice(0, 40);
      const nowIso = new Date().toISOString().slice(0, 40);

      setTravelPartnerGroups((prev) =>
        prev.map((g) =>
          g.id === groupId ? { ...g, invitedUids: nextInvited, updatedAtIso: nowIso } : g,
        ),
      );

      if (isCloudSynced && user) {
        try {
          await updateDoc(doc(db, 'travelGroups', groupId), {
            invitedUids: nextInvited,
            updatedAtIso: nowIso,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `travelGroups/${groupId}`);
        }
      }
      return { ok: true };
    },
    [travelPartnerGroups, isCloudSynced, user],
  );

  const joinTravelPartnerGroup = useCallback(
    async (groupId: string): Promise<{ ok: boolean; error?: string }> => {
      const currentUid = sanitizeFirestoreId(user?.uid || 'demo_user');
      const group = travelPartnerGroups.find((g) => g.id === groupId);
      if (!group) return { ok: false, error: 'Travel group not found.' };

      const eligibility = canJoinTravelGroup(group, currentUid);
      if (!eligibility.allowed) {
        return { ok: false, error: eligibility.reason };
      }

      const nowIso = new Date().toISOString().slice(0, 40);
      const myName = myPartnerProfile?.displayName || userProfile.displayName || 'Traveler';
      const myCity = myPartnerProfile?.homeCity || userProfile.homeCity || '';
      const nextMemberUids = [...group.memberUids, currentUid];
      const nextInvitedUids = group.invitedUids.filter((id) => id !== currentUid);
      const nextMembers = [
        ...group.members,
        {
          uid: currentUid,
          displayName: myName.slice(0, 120),
          ...(myCity ? { homeCity: myCity.slice(0, 120) } : {}),
          role: 'member' as const,
          joinedAtIso: nowIso,
        },
      ];

      setTravelPartnerGroups((prev) =>
        prev.map((g) =>
          g.id === groupId
            ? {
                ...g,
                memberUids: nextMemberUids,
                invitedUids: nextInvitedUids,
                members: nextMembers,
                updatedAtIso: nowIso,
              }
            : g,
        ),
      );

      if (isCloudSynced && user) {
        try {
          await updateDoc(doc(db, 'travelGroups', groupId), {
            memberUids: nextMemberUids,
            invitedUids: nextInvitedUids,
            members: nextMembers,
            updatedAtIso: nowIso,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `travelGroups/${groupId}`);
        }
      }
      return { ok: true };
    },
    [travelPartnerGroups, user, isCloudSynced, myPartnerProfile, userProfile.displayName, userProfile.homeCity],
  );

  const leaveTravelPartnerGroup = useCallback(
    async (groupId: string): Promise<{ ok: boolean; error?: string }> => {
      const currentUid = sanitizeFirestoreId(user?.uid || 'demo_user');
      const group = travelPartnerGroups.find((g) => g.id === groupId);
      if (!group) return { ok: false, error: 'Travel group not found.' };
      if (group.creatorUid === currentUid) {
        return {
          ok: false,
          error: 'Group creators cannot leave their own group. You can delete the group instead.',
        };
      }

      const nowIso = new Date().toISOString().slice(0, 40);
      const nextMemberUids = group.memberUids.filter((id) => id !== currentUid);
      const nextMembers = group.members.filter((m) => m.uid !== currentUid);

      setTravelPartnerGroups((prev) =>
        prev.map((g) =>
          g.id === groupId
            ? { ...g, memberUids: nextMemberUids, members: nextMembers, updatedAtIso: nowIso }
            : g,
        ),
      );

      if (isCloudSynced && user) {
        try {
          await updateDoc(doc(db, 'travelGroups', groupId), {
            memberUids: nextMemberUids,
            members: nextMembers,
            updatedAtIso: nowIso,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `travelGroups/${groupId}`);
        }
      }
      return { ok: true };
    },
    [travelPartnerGroups, user, isCloudSynced],
  );

  const deleteTravelPartnerGroup = useCallback(
    async (groupId: string) => {
      setTravelPartnerGroups((prev) => prev.filter((g) => g.id !== groupId));
      if (isCloudSynced && user) {
        try {
          await deleteDoc(doc(db, 'travelGroups', groupId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `travelGroups/${groupId}`);
        }
      }
    },
    [isCloudSynced, user],
  );

  const markPartnerThreadRead = useCallback(
    async (threadId: string) => {
      const currentUid = sanitizeFirestoreId(user?.uid || 'demo_user');
      const thread = partnerThreads.find((t) => t.id === threadId);
      if (!thread) return;
      const nowIso = new Date().toISOString().slice(0, 40);
      const nextReadMap = { ...(thread.lastReadAtByUid || {}), [currentUid]: nowIso };

      setPartnerThreads((prev) =>
        prev.map((t) => (t.id === threadId ? { ...t, lastReadAtByUid: nextReadMap } : t)),
      );

      if (isCloudSynced && user) {
        try {
          await updateDoc(doc(db, 'partnerThreads', threadId), {
            lastReadAtByUid: nextReadMap,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `partnerThreads/${threadId}`);
        }
      }
    },
    [partnerThreads, user, isCloudSynced],
  );

  const sendPartnerMessage = useCallback(
    async (connectionId: string, text: string): Promise<{ ok: boolean; error?: string }> => {
      const trimmed = text.trim().slice(0, 1200);
      if (!trimmed) return { ok: false, error: 'Message cannot be empty.' };

      const connection = partnerConnections.find((c) => c.id === connectionId);
      if (!connection || connection.status !== 'accepted') {
        return {
          ok: false,
          error: 'Messaging is restricted to accepted travel partner connections.',
        };
      }

      const currentUid = sanitizeFirestoreId(user?.uid || 'demo_user');
      const peerUid =
        connection.senderUid === currentUid ? connection.recipientUid : connection.senderUid;
      if (blockedPartnerUids.includes(peerUid)) {
        return {
          ok: false,
          error: 'You have blocked this traveler. Unblock them to send messages.',
        };
      }

      const threadId = buildCanonicalThreadId(connection.senderUid, connection.recipientUid);
      const messageId = sanitizeFirestoreId(
        `pmsg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      );
      const nowIso = new Date().toISOString().slice(0, 40);
      const senderName =
        (myPartnerProfile?.displayName || userProfile.displayName || 'Traveler').slice(0, 120);

      const newMessage: PartnerChatMessage = {
        id: messageId,
        threadId,
        connectionId,
        participantUids: connection.participantUids,
        senderUid: currentUid,
        senderName,
        text: trimmed,
        sentAtIso: nowIso,
      };

      const existingThread = partnerThreads.find((t) => t.id === threadId);
      const nextThread: PartnerChatThread = {
        id: threadId,
        connectionId,
        participantUids: connection.participantUids,
        participantNames: {
          [connection.senderUid]: connection.senderName,
          [connection.recipientUid]: connection.recipientName,
        },
        lastMessageText: trimmed.slice(0, 300),
        lastMessageAtIso: nowIso,
        lastMessageSenderUid: currentUid,
        lastReadAtByUid: {
          ...(existingThread?.lastReadAtByUid || {}),
          [currentUid]: nowIso,
        },
      };

      if (!user) {
        setDemoPartnerMessages((prev) => [...prev, newMessage]);
      }
      setPartnerThreads((prev) => [nextThread, ...prev.filter((t) => t.id !== threadId)]);

      if (isCloudSynced && user) {
        try {
          if (existingThread) {
            await updateDoc(doc(db, 'partnerThreads', threadId), {
              lastMessageText: nextThread.lastMessageText,
              lastMessageAtIso: nextThread.lastMessageAtIso,
              lastMessageSenderUid: nextThread.lastMessageSenderUid,
              lastReadAtByUid: nextThread.lastReadAtByUid,
              participantNames: nextThread.participantNames,
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(doc(db, 'partnerThreads', threadId), {
              ...nextThread,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          await setDoc(doc(db, 'partnerMessages', messageId), {
            ...newMessage,
            createdAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `partnerMessages/${messageId}`);
        }
      }

      return { ok: true };
    },
    [
      partnerConnections,
      partnerThreads,
      user,
      isCloudSynced,
      blockedPartnerUids,
      myPartnerProfile,
      userProfile.displayName,
    ],
  );

  const blockOrReportPartner = useCallback(
    async (input: {
      targetUid: string;
      targetName: string;
      actionType: 'block' | 'report';
      reason: string;
      details?: string;
    }) => {
      const actorUid = sanitizeFirestoreId(user?.uid || 'demo_user');
      const targetUid = sanitizeFirestoreId(input.targetUid);
      if (!targetUid || targetUid === actorUid) return;

      const id = sanitizeFirestoreId(
        `psa_${input.actionType}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      );
      const nowIso = new Date().toISOString().slice(0, 40);
      const cleanDetails = input.details?.trim().slice(0, 600);

      const actionRecord: PartnerSafetyAction = {
        id,
        actorUid,
        targetUid,
        targetName: input.targetName.trim().slice(0, 120) || 'Traveler',
        actionType: input.actionType,
        reason: input.reason.trim().slice(0, 160) || 'Safety concern',
        ...(cleanDetails ? { details: cleanDetails } : {}),
        createdAtIso: nowIso,
      };

      setPartnerSafetyActions((prev) => [actionRecord, ...prev]);

      if (isCloudSynced && user) {
        try {
          await setDoc(doc(db, 'partnerSafetyActions', id), {
            ...actionRecord,
            createdAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `partnerSafetyActions/${id}`);
        }
      }
    },
    [user, isCloudSynced],
  );

  const unblockPartner = useCallback(
    async (targetUid: string) => {
      const toRemove = partnerSafetyActions.filter(
        (a) => a.actionType === 'block' && a.targetUid === targetUid,
      );
      setPartnerSafetyActions((prev) =>
        prev.filter((a) => !(a.actionType === 'block' && a.targetUid === targetUid)),
      );
      if (isCloudSynced && user) {
        for (const action of toRemove) {
          try {
            await deleteDoc(doc(db, 'partnerSafetyActions', action.id));
          } catch (err) {
            handleFirestoreError(err, OperationType.DELETE, `partnerSafetyActions/${action.id}`);
          }
        }
      }
    },
    [partnerSafetyActions, isCloudSynced, user],
  );

  const value = useMemo<TravelContextValue>(
    () => ({
      activeRoute,
      navigate,
      selectedDestinationSlug,
      setSelectedDestinationSlug,
      user,
      authReady,
      isCloudSynced,
      isAdmin,
      demoMode,
      enableDemoMode,
      signOutSession,
      userProfile,
      updateUserProfile,
      trips,
      saveTrip,
      toggleTripOfflineCache,
      deleteTrip,
      latestGeneratedTrip,
      setLatestGeneratedTrip,
      savedBudgets,
      saveExpenseBudget,
      deleteExpenseBudget,
      expenseGroups,
      saveExpenseGroup,
      deleteExpenseGroup,
      groupInvitations,
      createOrRegenerateGroupInvite,
      revokeGroupInvite,
      joinGroupByInviteCode,
      savedDestinations,
      toggleSavedDestination,
      trustedContacts,
      addTrustedContact,
      updateTrustedContact,
      deleteTrustedContact,
      partnerRequests,
      togglePartnerRequest,
      announcements,
      publishAnnouncement,
      deleteAnnouncement,
      apiHealth,
      mapsQuotaExceeded,
      plannerPrefillDestination,
      setPlannerPrefillDestination,
      guideAiPrefill,
      setGuideAiPrefill,
      chatConversations,
      saveChatConversation,
      renameChatConversation,
      deleteChatConversation,
      savedBookings,
      saveBookingOption,
      removeBookingOption,
      bookingSearches,
      recordBookingSearch,
      deleteBookingSearch,
      bookingPrefill,
      setBookingPrefill,
      openBookingWithTrip,
      myPartnerProfile,
      discoverablePartners: effectiveDiscoverablePartners,
      saveMyPartnerProfile,
      deleteMyPartnerProfile,
      partnerConnections,
      sendPartnerConnectionRequest,
      respondPartnerConnectionRequest,
      cancelPartnerConnectionRequest,
      removePartnerConnection,
      travelPartnerGroups,
      createTravelPartnerGroup,
      invitePartnerToGroup,
      joinTravelPartnerGroup,
      leaveTravelPartnerGroup,
      deleteTravelPartnerGroup,
      partnerThreads,
      activePartnerThreadId,
      setActivePartnerThreadId,
      activePartnerMessages,
      sendPartnerMessage,
      markPartnerThreadRead,
      partnerSafetyActions,
      blockedPartnerUids,
      blockOrReportPartner,
      unblockPartner,
    }),
    [
      activeRoute,
      navigate,
      selectedDestinationSlug,
      user,
      authReady,
      isCloudSynced,
      isAdmin,
      demoMode,
      enableDemoMode,
      signOutSession,
      userProfile,
      updateUserProfile,
      trips,
      saveTrip,
      toggleTripOfflineCache,
      deleteTrip,
      latestGeneratedTrip,
      setLatestGeneratedTrip,
      savedBudgets,
      saveExpenseBudget,
      deleteExpenseBudget,
      expenseGroups,
      saveExpenseGroup,
      deleteExpenseGroup,
      groupInvitations,
      createOrRegenerateGroupInvite,
      revokeGroupInvite,
      joinGroupByInviteCode,
      savedDestinations,
      toggleSavedDestination,
      trustedContacts,
      addTrustedContact,
      updateTrustedContact,
      deleteTrustedContact,
      partnerRequests,
      togglePartnerRequest,
      announcements,
      publishAnnouncement,
      deleteAnnouncement,
      apiHealth,
      mapsQuotaExceeded,
      plannerPrefillDestination,
      guideAiPrefill,
      chatConversations,
      saveChatConversation,
      renameChatConversation,
      deleteChatConversation,
      savedBookings,
      saveBookingOption,
      removeBookingOption,
      bookingSearches,
      recordBookingSearch,
      deleteBookingSearch,
      bookingPrefill,
      openBookingWithTrip,
      myPartnerProfile,
      effectiveDiscoverablePartners,
      saveMyPartnerProfile,
      deleteMyPartnerProfile,
      partnerConnections,
      sendPartnerConnectionRequest,
      respondPartnerConnectionRequest,
      cancelPartnerConnectionRequest,
      removePartnerConnection,
      travelPartnerGroups,
      createTravelPartnerGroup,
      invitePartnerToGroup,
      joinTravelPartnerGroup,
      leaveTravelPartnerGroup,
      deleteTravelPartnerGroup,
      partnerThreads,
      activePartnerThreadId,
      activePartnerMessages,
      sendPartnerMessage,
      markPartnerThreadRead,
      partnerSafetyActions,
      blockedPartnerUids,
      blockOrReportPartner,
      unblockPartner,
    ],
  );

  return <TravelContext.Provider value={value}>{children}</TravelContext.Provider>;
}

export function useTravel() {
  const ctx = useContext(TravelContext);
  if (!ctx) throw new Error('useTravel must be used inside TravelProvider');
  return ctx;
}
