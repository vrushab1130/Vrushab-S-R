import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Crosshair,
  ExternalLink,
  HeartPulse,
  HelpCircle,
  Hospital,
  Info,
  Loader2,
  MapPin,
  Navigation,
  Phone,
  PhoneCall,
  Pill,
  RefreshCw,
  Search,
  Send,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Sparkles,
  X,
} from 'lucide-react';
import { EmergencyContactsPanel } from '../components/safety/EmergencyContactsPanel';
import {
  SafetyMapPanel,
  type SafetyMapLocationTarget,
  type SafetyMapServicesHandle,
} from '../components/safety/SafetyMapPanel';
import { useTravel } from '../context/TravelContext';
import { DESTINATION_GUIDES } from '../data/travelData';
import { auth } from '../services/firebase';
import type {
  CountryEmergencyDirectory,
  EmergencyPlaceResult,
  EmergencyServiceCategory,
  SafetyAssessmentResult,
  SafetyAssistantReply,
} from '../types/travel';
import { formatDistanceLabel, mapGoogleMapsErrorToUserMessage } from '../utils/maps';
import {
  EMERGENCY_SERVICE_CATEGORIES,
  INDIA_EMERGENCY_DIRECTORY,
  INTERNATIONAL_EMERGENCY_DIRECTORIES,
  PRESET_SAFETY_QUESTIONS,
  buildGoogleMapsDirectionsUrl,
  buildGoogleMapsPinUrl,
  buildMailtoShareHref,
  buildSmsShareHref,
  buildSosSharePayload,
  resolveEmergencyDirectory,
  sanitizePhoneHref,
} from '../utils/safety';

type GpsPermissionState = 'idle' | 'requesting' | 'granted' | 'denied' | 'unavailable';

interface SafetyChatTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  reply?: SafetyAssistantReply;
}

const CATEGORY_ICONS: Record<
  EmergencyServiceCategory,
  React.ComponentType<{ className?: string }>
> = {
  hospital: Hospital,
  police: ShieldAlert,
  pharmacy: Pill,
  emergency_medical: HeartPulse,
};

async function buildAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  try {
    const token = await auth?.currentUser?.getIdToken?.();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  } catch {
    // Guest / Demo Mode continues without Firebase ID token
  }
  return headers;
}

export function SafetyCenterPage() {
  const {
    userProfile,
    trustedContacts,
    addTrustedContact,
    updateTrustedContact,
    deleteTrustedContact,
    selectedDestinationSlug,
    trips,
    mapsQuotaExceeded,
  } = useTravel();

  const initialGuide = useMemo(
    () =>
      DESTINATION_GUIDES.find((d) => d.slug === selectedDestinationSlug) ||
      DESTINATION_GUIDES[0],
    [selectedDestinationSlug],
  );

  const mapsApiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim();

  // Location & GPS state
  const [activeLocation, setActiveLocation] = useState<SafetyMapLocationTarget>({
    label: `${initialGuide.name}, ${initialGuide.country}`,
    center: initialGuide.center,
    source: 'manual',
  });
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsAccuracyMeters, setGpsAccuracyMeters] = useState<number | null>(null);
  const [gpsCapturedAt, setGpsCapturedAt] = useState<string>('');
  const [gpsState, setGpsState] = useState<GpsPermissionState>('idle');
  const [gpsStatusMessage, setGpsStatusMessage] = useState<string>(
    'GPS coordinates have not been requested yet. Press "Use My GPS Location" or "Emergency SOS" to capture your current coordinates.',
  );

  // Manual Search Fallback
  const [manualQuery, setManualQuery] = useState<string>('');
  const [manualSearching, setManualSearching] = useState<boolean>(false);
  const [manualError, setManualError] = useState<string>('');

  // SOS Panel State
  const [sosOpen, setSosOpen] = useState<boolean>(false);
  const [sosCopied, setSosCopied] = useState<boolean>(false);
  const [sosShareFeedback, setSosShareFeedback] = useState<string>('');

  // Nearby Emergency Places (Google Places API)
  const [activeCategory, setActiveCategory] = useState<EmergencyServiceCategory>('hospital');
  const [places, setPlaces] = useState<EmergencyPlaceResult[]>([]);
  const [selectedPlace, setSelectedPlace] = useState<EmergencyPlaceResult | null>(null);
  const [placesLoading, setPlacesLoading] = useState<boolean>(false);
  const [placesError, setPlacesError] = useState<string>('');
  const [sdkFailureMessage, setSdkFailureMessage] = useState<string>('');
  const [mapServices, setMapServices] = useState<SafetyMapServicesHandle | null>(null);
  const placesSeqRef = useRef<number>(0);

  // Country Emergency Directory Override
  const [selectedCountryCode, setSelectedCountryCode] = useState<string>(() =>
    resolveEmergencyDirectory(`${initialGuide.name}, ${initialGuide.country}`).countryCode,
  );

  // AI Safety Brief State
  const [briefLoading, setBriefLoading] = useState<boolean>(false);
  const [briefError, setBriefError] = useState<string>('');
  const [safetyBrief, setSafetyBrief] = useState<SafetyAssessmentResult | null>(null);
  const briefLoadedForRef = useRef<string>('');

  // AI Safety Assistant Q&A State
  const [assistantQuestion, setAssistantQuestion] = useState<string>('');
  const [assistantLoading, setAssistantLoading] = useState<boolean>(false);
  const [assistantError, setAssistantError] = useState<string>('');
  const [chatTurns, setChatTurns] = useState<SafetyChatTurn[]>([]);

  const mapsUnavailable = !mapsApiKey || mapsQuotaExceeded || Boolean(sdkFailureMessage);

  // Keep emergency directory synced when destination changes
  useEffect(() => {
    const resolved = resolveEmergencyDirectory(activeLocation.label);
    setSelectedCountryCode(resolved.countryCode);
  }, [activeLocation.label]);

  const activeDirectory: CountryEmergencyDirectory = useMemo(
    () =>
      INTERNATIONAL_EMERGENCY_DIRECTORIES.find((d) => d.countryCode === selectedCountryCode) ||
      INDIA_EMERGENCY_DIRECTORY,
    [selectedCountryCode],
  );

  const sosMapsUrl = useMemo(() => {
    if (gpsCoords) {
      return buildGoogleMapsPinUrl(gpsCoords.lat, gpsCoords.lng);
    }
    return buildGoogleMapsPinUrl(activeLocation.center.lat, activeLocation.center.lng);
  }, [gpsCoords, activeLocation.center]);

  const sosSharePayload = useMemo(
    () =>
      buildSosSharePayload({
        travelerName: userProfile.displayName,
        coords: gpsCoords,
        locationLabel: activeLocation.label,
      }),
    [userProfile.displayName, gpsCoords, activeLocation.label],
  );

  // Fetch nearby verified emergency services whenever activeLocation or category changes
  const loadNearbyEmergencyPlaces = useCallback(
    async (target: SafetyMapLocationTarget, category: EmergencyServiceCategory) => {
      if (!mapServices || mapsUnavailable) {
        setPlaces([]);
        return;
      }
      const seq = ++placesSeqRef.current;
      setPlacesLoading(true);
      setPlacesError('');
      try {
        const results = await mapServices.fetchNearbyEmergencyServices(
          target.center,
          target.label,
          category,
        );
        if (seq !== placesSeqRef.current) return;
        setPlaces(results);
        setSelectedPlace(results[0] || null);
        if (results.length === 0) {
          setPlacesError(
            `Google Places did not return nearby results for this category near "${target.label}". Try switching categories or dialing local emergency numbers directly.`,
          );
        }
      } catch (err) {
        if (seq !== placesSeqRef.current) return;
        setPlaces([]);
        setSelectedPlace(null);
        setPlacesError(mapGoogleMapsErrorToUserMessage(err, 'Google Places'));
      } finally {
        if (seq === placesSeqRef.current) {
          setPlacesLoading(false);
        }
      }
    },
    [mapServices, mapsUnavailable],
  );

  useEffect(() => {
    if (!mapServices || mapsUnavailable) return;
    void loadNearbyEmergencyPlaces(activeLocation, activeCategory);
  }, [mapServices, mapsUnavailable, activeLocation, activeCategory, loadNearbyEmergencyPlaces]);

  // Request Browser GPS Coordinates (never runs silently on page load unless user clicks SOS / GPS)
  const requestBrowserLocation = useCallback((openSosAfter = false) => {
    if (openSosAfter) {
      setSosOpen(true);
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsState('unavailable');
      setGpsStatusMessage(
        'Browser geolocation is unavailable in this environment. Use Manual Location Search below to view nearby hospitals and police stations.',
      );
      return;
    }

    setGpsState('requesting');
    setGpsStatusMessage('Requesting browser location permission...');

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const lat = Math.round(position.coords.latitude * 100000) / 100000;
        const lng = Math.round(position.coords.longitude * 100000) / 100000;
        const accuracy =
          typeof position.coords.accuracy === 'number' && Number.isFinite(position.coords.accuracy)
            ? Math.round(position.coords.accuracy)
            : null;
        const timestamp = new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        });

        setGpsCoords({ lat, lng });
        setGpsAccuracyMeters(accuracy);
        setGpsCapturedAt(timestamp);
        setGpsState('granted');
        setGpsStatusMessage(
          `GPS active (${lat.toFixed(5)}, ${lng.toFixed(5)})${accuracy ? ` · ±${accuracy} m accuracy` : ''}.`,
        );

        let resolvedLabel = `Current GPS (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
        try {
          const revRes = await fetch(`/api/maps/geocode?lat=${lat}&lng=${lng}`);
          if (revRes.ok) {
            const revJson = (await revRes.json()) as {
              result?: { formattedAddress?: string } | null;
            };
            if (revJson.result?.formattedAddress) {
              resolvedLabel = revJson.result.formattedAddress;
            }
          }
        } catch {
          // Reverse geocoding optional; retain coordinate label
        }

        setActiveLocation({
          label: resolvedLabel,
          center: { lat, lng },
          source: 'gps',
        });
      },
      (geoErr) => {
        const denied = geoErr?.code === 1;
        setGpsState(denied ? 'denied' : 'unavailable');
        setGpsStatusMessage(
          denied
            ? 'Location permission was denied. You can still search your city or neighborhood manually below to find nearby hospitals, police stations, and emergency numbers.'
            : 'Unable to acquire a GPS fix right now. Enter your current city, area, or landmark manually below.',
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    );
  }, []);

  // Manual Destination / Area Fallback Search
  const handleManualLocationSearch = async (queryText: string) => {
    const clean = queryText.trim();
    if (clean.length < 2) {
      setManualError('Enter a city, neighborhood, or landmark (at least 2 characters).');
      return;
    }

    setManualError('');
    setManualSearching(true);
    try {
      if (mapServices) {
        const target = await mapServices.resolveManualLocation(clean);
        setActiveLocation(target);
        setManualQuery('');
        return;
      }

      // Server-side Geocoding fallback if Google Maps client library is still loading
      const res = await fetch(`/api/maps/geocode?address=${encodeURIComponent(clean)}`);
      const data = (await res.json()) as {
        result?: { formattedAddress: string; lat: number; lng: number } | null;
        error?: string;
      };
      if (res.ok && data.result && Number.isFinite(data.result.lat)) {
        setActiveLocation({
          label: data.result.formattedAddress,
          center: { lat: data.result.lat, lng: data.result.lng },
          source: 'manual',
        });
        setManualQuery('');
      } else {
        setManualError(
          data.error ||
            `Could not locate "${clean}" via Geocoding. Try adding a city and country (e.g., "Indiranagar, Bengaluru, India").`,
        );
      }
    } catch (err) {
      setManualError(
        err instanceof Error ? err.message : 'Unable to resolve that location right now.',
      );
    } finally {
      setManualSearching(false);
    }
  };

  // AI Safety Briefing Fetch
  const fetchSafetyBrief = useCallback(
    async (destinationLabel: string, force = false) => {
      const cleanDest = destinationLabel.trim();
      if (cleanDest.length < 2) return;
      if (!force && briefLoadedForRef.current === cleanDest) return;
      briefLoadedForRef.current = cleanDest;

      setBriefLoading(true);
      setBriefError('');
      try {
        const headers = await buildAuthHeaders();
        const res = await fetch('/api/ai/safety-brief', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            destination: cleanDest,
            locationLabel: activeLocation.label,
            travelersContext: userProfile.homeCity
              ? `Home city: ${userProfile.homeCity}`
              : undefined,
          }),
        });
        const data = (await res.json()) as {
          brief?: SafetyAssessmentResult;
          error?: string;
        };
        if (!res.ok || !data.brief) {
          throw new Error(data.error || 'Unable to generate AI safety briefing.');
        }
        setSafetyBrief(data.brief);
      } catch (err) {
        setBriefError(
          err instanceof Error ? err.message : 'Unable to load destination safety briefing.',
        );
      } finally {
        setBriefLoading(false);
      }
    },
    [activeLocation.label, userProfile.homeCity],
  );

  useEffect(() => {
    void fetchSafetyBrief(activeLocation.label, false);
  }, [activeLocation.label, fetchSafetyBrief]);

  // AI Safety Assistant Question Handler
  const handleAskSafetyAssistant = async (questionToAsk: string) => {
    const cleanQ = questionToAsk.trim();
    if (cleanQ.length < 3 || assistantLoading) {
      if (cleanQ.length < 3) {
        setAssistantError('Enter a safety question (at least 3 characters).');
      }
      return;
    }

    setAssistantError('');
    setAssistantQuestion('');
    const userTurn: SafetyChatTurn = {
      id: `usr_${Date.now()}`,
      role: 'user',
      content: cleanQ,
    };
    const nextHistory = [...chatTurns, userTurn];
    setChatTurns(nextHistory);
    setAssistantLoading(true);

    try {
      const headers = await buildAuthHeaders();
      const res = await fetch('/api/ai/safety-assist', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          destination: activeLocation.label,
          locationLabel: activeLocation.label,
          question: cleanQ,
          history: chatTurns.slice(-6).map((t) => ({
            role: t.role,
            content: t.content,
          })),
        }),
      });
      const data = (await res.json()) as {
        reply?: SafetyAssistantReply;
        error?: string;
      };
      if (!res.ok || !data.reply) {
        throw new Error(data.error || 'AI safety assistant could not respond right now.');
      }
      setChatTurns((prev) => [
        ...prev,
        {
          id: `ast_${Date.now()}`,
          role: 'assistant',
          content: data.reply!.answer,
          reply: data.reply,
        },
      ]);
    } catch (err) {
      setAssistantError(
        err instanceof Error ? err.message : 'Failed to get AI safety guidance.',
      );
    } finally {
      setAssistantLoading(false);
    }
  };

  // Explicit SOS Sharing Helpers (never automatic)
  const handleNativeDeviceShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: sosSharePayload.title,
          text: sosSharePayload.message,
          ...(sosSharePayload.mapsUrl ? { url: sosSharePayload.mapsUrl } : {}),
        });
        setSosShareFeedback('Opened your device share sheet. Confirm recipient in your app to send.');
        return;
      } catch {
        // User cancelled or share sheet not supported in desktop iframe
      }
    }
    try {
      await navigator.clipboard.writeText(sosSharePayload.message);
      setSosCopied(true);
      setSosShareFeedback(
        'Device share dialog is unavailable here; your SOS message and Google Maps link were copied to the clipboard.',
      );
      setTimeout(() => setSosCopied(false), 2500);
    } catch {
      setSosShareFeedback('Copy or use the SMS / Email buttons beside a contact below to share.');
    }
  };

  const handleCopySosLink = async () => {
    try {
      await navigator.clipboard.writeText(sosSharePayload.message);
      setSosCopied(true);
      setSosShareFeedback('Copied location message and Google Maps link to clipboard.');
      setTimeout(() => setSosCopied(false), 2500);
    } catch {
      setSosShareFeedback('Clipboard permission blocked. Copy the URL shown manually.');
    }
  };

  const quickDestinationOptions = useMemo(() => {
    const items: { label: string; query: string }[] = [];
    trips.slice(0, 3).forEach((t) => {
      if (t.destination) {
        items.push({ label: `Trip: ${t.destination}`, query: t.destination });
      }
    });
    DESTINATION_GUIDES.slice(0, 5).forEach((g) => {
      items.push({ label: g.name, query: `${g.name}, ${g.country}` });
    });
    const seen = new Set<string>();
    return items.filter((item) => {
      const key = item.query.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [trips]);

  const riskBadgeStyle = (risk?: SafetyAssessmentResult['riskLevel']) => {
    if (risk === 'Low Caution') return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    if (risk === 'Elevated Caution') return 'bg-rose-50 text-rose-800 border-rose-200';
    return 'bg-amber-50 text-amber-800 border-amber-200';
  };

  return (
    <div className="space-y-6">
      {/* Safety Disclaimer Banner */}
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3 text-xs text-amber-950">
        <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <div className="leading-relaxed">
          <strong className="font-semibold">Not an Emergency Dispatch Service:</strong> TRAVELGURU AI
          helps you inspect nearby verified hospitals, police stations, pharmacies, emergency helpline
          numbers, and your GPS coordinates. This application{' '}
          <strong className="font-semibold">never automatically dials emergency services</strong> or
          automatically texts your contacts—your explicit tap is always required to place a call or
          send a location share message.
        </div>
      </div>

      {/* Prominent Emergency SOS Hero Bar */}
      <section
        aria-label="Emergency SOS and Current Location Status"
        className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                <Siren className="w-3.5 h-3.5" />
                Emergency Readiness
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 text-xs font-medium">
                <MapPin className="w-3.5 h-3.5 text-teal-600" />
                {gpsState === 'granted' ? 'GPS Verified' : 'Manual Location Active'}
              </span>
            </div>

            <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
              {activeLocation.label}
            </h2>

            <p className="text-xs text-slate-600 leading-relaxed">{gpsStatusMessage}</p>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 pt-0.5">
              <span className="font-mono tabular-nums">
                Coordinates:{' '}
                {(gpsCoords || activeLocation.center).lat.toFixed(5)},{' '}
                {(gpsCoords || activeLocation.center).lng.toFixed(5)}
              </span>
              {gpsCapturedAt && (
                <span className="text-slate-500">Captured at {gpsCapturedAt}</span>
              )}
              {gpsAccuracyMeters !== null && (
                <span className="text-slate-500 tabular-nums">±{gpsAccuracyMeters} m</span>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => requestBrowserLocation(false)}
              disabled={gpsState === 'requesting'}
              className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-60"
            >
              {gpsState === 'requesting' ? (
                <Loader2 className="w-4 h-4 animate-spin text-teal-600" />
              ) : (
                <Crosshair className="w-4 h-4 text-teal-600" />
              )}
              Use My GPS Location
            </button>

            <button
              type="button"
              data-testid="sos-trigger-button"
              onClick={() => requestBrowserLocation(true)}
              className="inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold shadow-sm transition-colors whitespace-nowrap"
            >
              <ShieldAlert className="w-5 h-5" />
              EMERGENCY SOS
            </button>
          </div>
        </div>

        {/* Interactive Emergency SOS Response Drawer/Panel */}
        {sosOpen && (
          <div
            data-testid="sos-action-panel"
            className="rounded-xl bg-rose-50/70 border border-rose-200 p-5 space-y-5"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-rose-800 font-display text-base font-bold">
                  <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
                  Emergency SOS Action Center
                </div>
                <p className="text-xs text-rose-900/90 leading-relaxed">
                  No call or message is sent automatically. Choose an explicit action below to call
                  local emergency responders or share your Google Maps location link with a trusted
                  contact.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSosOpen(false)}
                aria-label="Close SOS Action Center"
                className="p-1.5 rounded-lg text-rose-700 hover:bg-rose-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {gpsState === 'denied' || gpsState === 'unavailable' ? (
              <div className="p-3.5 rounded-lg bg-white border border-rose-200 text-xs text-slate-700 flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <strong className="font-semibold text-slate-900">
                    Browser GPS unavailable or permission denied.
                  </strong>{' '}
                  The links below currently reference your selected area ({activeLocation.label}).
                  Update your area in Manual Location Search below or enable Location permission in
                  your browser address bar and retry.
                </div>
              </div>
            ) : null}

            {/* Tap-to-Call India + Destination Emergency Numbers */}
            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-slate-900">
                Tap to Call Emergency Services ({activeDirectory.countryName})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {[
                  {
                    role: 'Emergency Response',
                    number: activeDirectory.emergencyResponse,
                    sub:
                      activeDirectory.countryCode === 'IN'
                        ? 'Unified Pan-India ERSS'
                        : 'National Emergency Dispatch',
                    primary: true,
                  },
                  {
                    role: 'Ambulance',
                    number: activeDirectory.ambulance,
                    sub: 'Medical emergency line',
                    primary: false,
                  },
                  {
                    role: 'Police',
                    number: activeDirectory.police,
                    sub: 'Law enforcement dispatch',
                    primary: false,
                  },
                  {
                    role: 'Fire',
                    number: activeDirectory.fire,
                    sub: 'Fire & rescue dispatch',
                    primary: false,
                  },
                ].map((item) => {
                  const href = sanitizePhoneHref(item.number);
                  return (
                    <div
                      key={item.role}
                      className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
                        item.primary
                          ? 'bg-rose-600 border-rose-700 text-white'
                          : 'bg-white border-rose-200 text-slate-900'
                      }`}
                    >
                      <div className="min-w-0">
                        <div
                          className={`text-[11px] font-medium ${
                            item.primary ? 'text-rose-100' : 'text-slate-500'
                          }`}
                        >
                          {item.role}
                        </div>
                        <div className="font-mono text-base font-bold tabular-nums leading-tight mt-0.5">
                          {item.number}
                        </div>
                        <div
                          className={`text-[11px] truncate ${
                            item.primary ? 'text-rose-100' : 'text-slate-500'
                          }`}
                        >
                          {item.sub}
                        </div>
                      </div>
                      {href && (
                        <a
                          href={href}
                          className={`inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-bold shrink-0 whitespace-nowrap ${
                            item.primary
                              ? 'bg-white text-rose-700 hover:bg-rose-50'
                              : 'bg-rose-600 text-white hover:bg-rose-700'
                          }`}
                        >
                          <PhoneCall className="w-3.5 h-3.5" />
                          Call
                        </a>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Generated Google Maps Location Link & Explicit Device Sharing */}
            <div className="bg-white border border-rose-200 rounded-xl p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-900">
                  Your Shareable Google Maps Location Link
                </div>
                <a
                  href={sosMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline"
                >
                  Open Pin in Google Maps
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 font-mono text-xs text-slate-700 break-all">
                {sosMapsUrl}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleNativeDeviceShare()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  Share Location via Device
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopySosLink()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  {sosCopied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {sosCopied ? 'Copied SOS Message' : 'Copy SOS Link & Message'}
                </button>
              </div>

              {sosShareFeedback && (
                <p role="status" className="text-xs text-teal-800 bg-teal-50 border border-teal-200 rounded-lg px-3 py-2">
                  {sosShareFeedback}
                </p>
              )}

              {/* Quick Emergency Contacts strip inside SOS */}
              <div className="pt-2 border-t border-slate-100">
                <div className="text-xs font-semibold text-slate-800 mb-2">
                  Your Emergency Contacts ({trustedContacts.length})
                </div>
                {trustedContacts.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No emergency contacts saved yet. Add contacts in the Emergency Contacts section
                    below so you can call or message them in one tap.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {trustedContacts.map((c) => {
                      const tel = sanitizePhoneHref(c.phone);
                      const contactPayload = buildSosSharePayload({
                        travelerName: userProfile.displayName,
                        contactName: c.name,
                        coords: gpsCoords,
                        locationLabel: activeLocation.label,
                      });
                      const smsHref = buildSmsShareHref(c.phone, contactPayload.message);
                      const mailHref = buildMailtoShareHref(
                        c.email,
                        contactPayload.title,
                        contactPayload.message,
                      );
                      return (
                        <div
                          key={c.id}
                          className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 truncate">
                              {c.name}{' '}
                              <span className="font-normal text-slate-500">· {c.relationship}</span>
                            </div>
                            <div className="font-mono text-[11px] text-slate-600 tabular-nums">
                              {c.phone}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {tel && (
                              <a
                                href={tel}
                                className="px-2.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold whitespace-nowrap"
                              >
                                Call
                              </a>
                            )}
                            {smsHref && (
                              <a
                                href={smsHref}
                                className="px-2.5 py-1.5 rounded-md bg-navy-900 hover:bg-navy-800 text-white text-[11px] font-semibold whitespace-nowrap"
                              >
                                SMS Pin
                              </a>
                            )}
                            {mailHref && (
                              <a
                                href={mailHref}
                                className="px-2.5 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-semibold whitespace-nowrap"
                              >
                                Email
                              </a>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Location Manual Search & Nearby Verified Emergency Services (Google Maps + Places) */}
      <section
        aria-label="Nearby Emergency Services and Interactive Map"
        className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1">
            <h3 className="font-display text-lg font-bold text-slate-900">
              Nearby Hospitals, Police Stations & Pharmacies
            </h3>
            <p className="text-xs text-slate-600">
              Live emergency facility results from Google Places around{' '}
              <strong className="font-semibold text-slate-800">{activeLocation.label}</strong>.
              Search any neighborhood manually if GPS is denied or you are planning ahead.
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleManualLocationSearch(manualQuery);
            }}
            className="flex flex-col sm:flex-row gap-2 w-full lg:w-auto lg:min-w-[380px]"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={manualQuery}
                onChange={(e) => setManualQuery(e.target.value)}
                placeholder="Search city, area, or landmark..."
                aria-label="Manual location search for nearby emergency services"
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>
            <button
              type="submit"
              disabled={manualSearching}
              className="px-4 py-2 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-60"
            >
              {manualSearching ? 'Locating...' : 'Update Area'}
            </button>
          </form>
        </div>

        {manualError && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800"
          >
            {manualError}
          </div>
        )}

        {/* Quick Location Switchers (Saved Trips + Curated Guides) */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide mr-1">
            Quick Locations:
          </span>
          {quickDestinationOptions.map((item) => (
            <button
              key={item.query}
              type="button"
              onClick={() => void handleManualLocationSearch(item.query)}
              className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 transition-colors whitespace-nowrap"
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Emergency Category Tabs */}
        <div className="flex flex-wrap gap-2 pt-1">
          {EMERGENCY_SERVICE_CATEGORIES.map((cat) => {
            const Icon = CATEGORY_ICONS[cat.id];
            const active = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-navy-900 text-white border-navy-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {cat.label}
              </button>
            );
          })}
        </div>

        {/* 12-Col Grid: Interactive Map + Real Google Places Emergency Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7">
            {mapsUnavailable ? (
              <div className="h-[380px] lg:h-[440px] rounded-xl bg-slate-50 border border-slate-200 p-6 flex flex-col items-center justify-center text-center space-y-3">
                <Compass className="w-9 h-9 text-slate-400" />
                <div className="font-display text-sm font-bold text-slate-900">
                  Interactive Google Map Unavailable
                </div>
                <p className="text-xs text-slate-600 max-w-md leading-relaxed">
                  {sdkFailureMessage ||
                    (mapsQuotaExceeded
                      ? 'Google Maps API quota limit was reached for this session. Emergency contact sharing and local helpline numbers remain active.'
                      : 'Google Maps API key is not configured for client rendering. You can still generate shareable coordinate links and call local emergency services.')}
                </p>
                <a
                  href={sosMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-navy-900 text-white text-xs font-semibold hover:bg-navy-800"
                >
                  Open Area in Google Maps
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            ) : (
              <APIProvider
                apiKey={mapsApiKey!}
                libraries={['places', 'marker']}
                language="en"
                region="IN"
              >
                <SafetyMapPanel
                  center={activeLocation.center}
                  locationLabel={activeLocation.label}
                  isGpsActive={activeLocation.source === 'gps'}
                  places={places}
                  selectedPlace={selectedPlace}
                  onSelectPlace={setSelectedPlace}
                  onServicesReady={setMapServices}
                  onSdkFailure={setSdkFailureMessage}
                />
              </APIProvider>
            )}
          </div>

          <div className="lg:col-span-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800">
                {EMERGENCY_SERVICE_CATEGORIES.find((c) => c.id === activeCategory)?.label} (
                {places.length})
              </span>
              {placesLoading && (
                <span className="inline-flex items-center gap-1.5 text-xs text-teal-700 font-medium">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Searching nearby...
                </span>
              )}
            </div>

            {placesError && (
              <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
                {placesError}
              </div>
            )}

            {mapsUnavailable ? (
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-600 space-y-2">
                <p>
                  Live Google Places search is currently unavailable, and we never display invented
                  hospital names, addresses, or phone numbers.
                </p>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                    `${activeCategory.replace('_', ' ')} near ${activeLocation.label}`,
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-semibold text-teal-700 hover:underline"
                >
                  Search directly on Google Maps
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            ) : placesLoading && places.length === 0 ? (
              <div className="h-[340px] rounded-xl border border-slate-200 bg-slate-50 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-5 h-5 animate-spin text-teal-600" />
                Finding nearest verified emergency locations...
              </div>
            ) : places.length === 0 ? (
              <div className="p-5 rounded-xl border border-dashed border-slate-200 text-center text-xs text-slate-500">
                No Google Places records returned for this category in the immediate search radius.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[395px] overflow-y-auto pr-1">
                {places.map((place) => {
                  const isSelected = selectedPlace?.id === place.id;
                  const telHref = sanitizePhoneHref(place.phoneNumber);
                  const directionsUrl = buildGoogleMapsDirectionsUrl(
                    place.lat,
                    place.lng,
                    gpsCoords || activeLocation.center,
                  );

                  return (
                    <div
                      key={place.id}
                      className={`p-3.5 rounded-xl border transition-colors ${
                        isSelected
                          ? 'border-teal-600 bg-teal-50/40'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedPlace(place)}
                        className="w-full text-left space-y-1"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-sm font-bold text-slate-900 leading-snug">
                            {place.name}
                          </span>
                          {typeof place.distanceMeters === 'number' && (
                            <span className="font-mono text-xs font-semibold text-teal-700 shrink-0 tabular-nums">
                              {formatDistanceLabel(place.distanceMeters)}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 leading-snug">
                          {place.formattedAddress}
                        </p>
                      </button>

                      <div className="flex flex-wrap items-center gap-2 mt-2.5 text-[11px]">
                        {typeof place.isOpenNow === 'boolean' && (
                          <span
                            className={`px-2 py-0.5 rounded font-medium ${
                              place.isOpenNow
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {place.isOpenNow ? 'Open now' : 'Currently closed'}
                          </span>
                        )}
                        {place.phoneNumber && (
                          <span className="inline-flex items-center gap-1 font-mono text-slate-700 tabular-nums">
                            <Phone className="w-3 h-3 text-slate-400" />
                            {place.phoneNumber}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 mt-2.5">
                        <a
                          href={directionsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-[11px] font-semibold whitespace-nowrap"
                        >
                          <Navigation className="w-3 h-3" />
                          Directions
                        </a>
                        {telHref && (
                          <a
                            href={telHref}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold whitespace-nowrap"
                          >
                            <PhoneCall className="w-3 h-3" />
                            Call
                          </a>
                        )}
                        {place.googleMapsUri && (
                          <a
                            href={place.googleMapsUri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-medium whitespace-nowrap"
                          >
                            Google Maps
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Emergency Helplines + Emergency Contacts Management */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Emergency Contacts CRUD + Share/Call */}
        <div className="lg:col-span-7">
          <EmergencyContactsPanel
            contacts={trustedContacts}
            travelerName={userProfile.displayName}
            coords={gpsCoords}
            locationLabel={activeLocation.label}
            onAddContact={addTrustedContact}
            onUpdateContact={updateTrustedContact}
            onDeleteContact={deleteTrustedContact}
          />
        </div>

        {/* Regional & India Emergency Directory */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                Emergency Assistance Numbers
              </h3>
              <p className="text-xs text-slate-500">
                Official public helplines — requires your tap to dial.
              </p>
            </div>
            <select
              value={selectedCountryCode}
              onChange={(e) => setSelectedCountryCode(e.target.value)}
              aria-label="Select country emergency directory"
              className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white text-slate-800"
            >
              {INTERNATIONAL_EMERGENCY_DIRECTORIES.map((dir) => (
                <option key={dir.countryCode} value={dir.countryCode}>
                  {dir.countryName}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {[
              { label: 'Emergency Response', value: activeDirectory.emergencyResponse },
              { label: 'Ambulance', value: activeDirectory.ambulance },
              { label: 'Police', value: activeDirectory.police },
              { label: 'Fire', value: activeDirectory.fire },
            ].map((item) => {
              const tel = sanitizePhoneHref(item.value);
              return (
                <div
                  key={item.label}
                  className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between gap-2"
                >
                  <div>
                    <div className="text-[11px] text-slate-500">{item.label}</div>
                    <div className="font-mono text-base font-bold text-slate-900 tabular-nums mt-0.5">
                      {item.value}
                    </div>
                  </div>
                  {tel && (
                    <a
                      href={tel}
                      className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-[11px] font-semibold"
                    >
                      <PhoneCall className="w-3 h-3 text-rose-600" />
                      Dial
                    </a>
                  )}
                </div>
              );
            })}
          </div>

          {activeDirectory.touristHelpline && (
            <div className="p-3 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-950">
              <span className="font-semibold">Tourist Helpline:</span>{' '}
              <span className="font-mono">{activeDirectory.touristHelpline}</span>
            </div>
          )}

          <p className="text-xs text-slate-600 leading-relaxed">{activeDirectory.notes}</p>
        </div>
      </div>

      {/* AI Travel Safety Score & Destination Brief + AI Safety Assistant */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Destination Safety Score & Precautions */}
        <section
          aria-label="Travel Safety Score and Destination Tips"
          className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-teal-600" />
                <h3 className="font-display text-base font-bold text-slate-900">
                  Travel Safety Score & Briefing
                </h3>
              </div>
              <p className="text-xs text-slate-500">
                AI preparedness guide for {activeLocation.label}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void fetchSafetyBrief(activeLocation.label, true)}
              disabled={briefLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 whitespace-nowrap disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${briefLoading ? 'animate-spin' : ''}`} />
              Refresh Brief
            </button>
          </div>

          {briefLoading ? (
            <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-5 h-5 animate-spin text-teal-600" />
              Preparing destination safety assessment...
            </div>
          ) : briefError ? (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 space-y-2">
              <div className="font-semibold">Unable to load AI safety briefing</div>
              <p>{briefError}</p>
              <button
                type="button"
                onClick={() => void fetchSafetyBrief(activeLocation.label, true)}
                className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-semibold"
              >
                Retry Safety Brief
              </button>
            </div>
          ) : safetyBrief ? (
            <div className="space-y-4">
              {/* Safety Score Header */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-xs text-slate-500">Traveler Preparedness Score</div>
                  <div className="flex items-baseline gap-2 mt-0.5">
                    <span className="font-display text-3xl font-bold text-navy-900 tabular-nums">
                      {safetyBrief.safetyScore}
                    </span>
                    <span className="text-xs font-medium text-slate-500">/ 100</span>
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md border text-xs font-semibold self-start sm:self-center ${riskBadgeStyle(
                    safetyBrief.riskLevel,
                  )}`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {safetyBrief.riskLevel}
                </span>
              </div>

              <p className="text-xs text-slate-700 leading-relaxed">{safetyBrief.summary}</p>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                {safetyBrief.scoreRationale}
              </p>

              <div className="space-y-3 pt-1">
                {safetyBrief.precautions.length > 0 && (
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 mb-1.5">
                      Key Destination Safety Precautions
                    </h4>
                    <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                      {safetyBrief.precautions.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {safetyBrief.scamAndTransportTips.length > 0 && (
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 mb-1.5">
                      Transport & Scam Awareness
                    </h4>
                    <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                      {safetyBrief.scamAndTransportTips.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {safetyBrief.healthAndMedicalTips.length > 0 && (
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 mb-1.5">
                      Health, Water & Climate Tips
                    </h4>
                    <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                      {safetyBrief.healthAndMedicalTips.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {safetyBrief.lostDocumentSteps.length > 0 && (
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 mb-1.5">
                      If You Lose Passport, Wallet, or Phone
                    </h4>
                    <ol className="space-y-1.5 text-xs text-slate-700 list-decimal pl-4">
                      {safetyBrief.lostDocumentSteps.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>

              <p className="text-[11px] text-slate-500 pt-2 border-t border-slate-100 leading-relaxed">
                {safetyBrief.disclaimer}
              </p>
            </div>
          ) : null}
        </section>

        {/* AI Travel Safety Assistant Q&A */}
        <section
          aria-label="AI Travel Safety Assistant"
          className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-teal-600" />
              <h3 className="font-display text-base font-bold text-slate-900">
                AI Travel Safety Assistant
              </h3>
            </div>
            <p className="text-xs text-slate-500">
              Ask calm, practical safety questions for {activeLocation.label} — scams, night transit,
              medical help steps, or lost belongings.
            </p>
          </div>

          {/* Quick Prompt Chips */}
          <div className="flex flex-wrap gap-2">
            {PRESET_SAFETY_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={assistantLoading}
                onClick={() => void handleAskSafetyAssistant(q)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-teal-50 hover:border-teal-200 text-xs text-slate-700 hover:text-teal-900 transition-colors text-left disabled:opacity-60"
              >
                <HelpCircle className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                <span>{q}</span>
              </button>
            ))}
          </div>

          {assistantError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800"
            >
              {assistantError}
            </div>
          )}

          {/* Conversation History */}
          <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
            {chatTurns.length === 0 ? (
              <div className="p-5 rounded-xl border border-dashed border-slate-200 text-center text-xs text-slate-500">
                Select a common safety question above or ask your own below.
              </div>
            ) : (
              chatTurns.map((turn) =>
                turn.role === 'user' ? (
                  <div
                    key={turn.id}
                    className="ml-6 p-3 rounded-xl bg-navy-900 text-white text-xs leading-relaxed"
                  >
                    {turn.content}
                  </div>
                ) : (
                  <div
                    key={turn.id}
                    className="mr-2 p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs"
                  >
                    <p className="text-slate-800 leading-relaxed">{turn.content}</p>
                    {turn.reply && turn.reply.actionSteps.length > 0 && (
                      <div>
                        <div className="font-semibold text-slate-900 mb-1">Recommended Steps</div>
                        <ol className="list-decimal pl-4 space-y-1 text-slate-700">
                          {turn.reply.actionSteps.map((step, i) => (
                            <li key={i}>{step}</li>
                          ))}
                        </ol>
                      </div>
                    )}
                    {turn.reply?.urgentReminder && (
                      <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 font-medium">
                        {turn.reply.urgentReminder}
                      </div>
                    )}
                    {turn.reply && turn.reply.suggestedFollowUps.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {turn.reply.suggestedFollowUps.map((fq) => (
                          <button
                            key={fq}
                            type="button"
                            disabled={assistantLoading}
                            onClick={() => void handleAskSafetyAssistant(fq)}
                            className="px-2.5 py-1 rounded-md bg-white border border-slate-200 hover:border-teal-300 text-[11px] font-medium text-teal-800"
                          >
                            {fq}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ),
              )
            )}
            {assistantLoading && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-2 text-xs text-slate-600">
                <Loader2 className="w-4 h-4 animate-spin text-teal-600" />
                Drafting grounded safety guidance...
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleAskSafetyAssistant(assistantQuestion);
            }}
            className="flex gap-2 pt-2 border-t border-slate-100"
          >
            <input
              type="text"
              value={assistantQuestion}
              onChange={(e) => setAssistantQuestion(e.target.value)}
              placeholder="Ask a travel safety or emergency-prep question..."
              aria-label="Ask AI Travel Safety Assistant"
              className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
            <button
              type="submit"
              disabled={assistantLoading || assistantQuestion.trim().length < 3}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" />
              Ask
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
