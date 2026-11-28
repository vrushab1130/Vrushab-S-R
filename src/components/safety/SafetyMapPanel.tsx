import { useCallback, useEffect, useState } from 'react';
import {
  APILoadingStatus,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { ExternalLink, MapPin, Navigation, Phone } from 'lucide-react';
import type { EmergencyPlaceResult, EmergencyServiceCategory } from '../../types/travel';
import { formatDistanceLabel, mapGoogleMapsErrorToUserMessage } from '../../utils/maps';
import {
  EMERGENCY_PLACE_FIELDS_BASIC,
  EMERGENCY_PLACE_FIELDS_WITH_PHONE,
  type RawGoogleEmergencyPlaceLike,
  getEmergencyCategoryMeta,
  mapEmergencyPlaceResult,
  sanitizePhoneHref,
} from '../../utils/safety';

type MarkerElement = NonNullable<ReturnType<typeof useAdvancedMarkerRef>[1]>;

export interface SafetyMapLocationTarget {
  label: string;
  center: { lat: number; lng: number };
  source: 'gps' | 'manual' | 'trip';
}

export interface SafetyMapServicesHandle {
  resolveManualLocation: (queryText: string) => Promise<SafetyMapLocationTarget>;
  fetchNearbyEmergencyServices: (
    center: { lat: number; lng: number },
    locationLabel: string,
    category: EmergencyServiceCategory,
  ) => Promise<EmergencyPlaceResult[]>;
}

interface EmergencyMarkerProps {
  place: EmergencyPlaceResult;
  isSelected: boolean;
  onSelect: (place: EmergencyPlaceResult, marker: MarkerElement) => void;
}

function EmergencyMarker({ place, isSelected, onSelect }: EmergencyMarkerProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const meta = getEmergencyCategoryMeta(place.category);

  return (
    <AdvancedMarker
      ref={markerRef}
      position={{ lat: place.lat, lng: place.lng }}
      title={`${place.name} (${place.categoryLabel})`}
      zIndex={isSelected ? 1000 : 25}
      onClick={() => {
        if (marker) {
          onSelect(place, marker);
        }
      }}
    >
      <Pin
        background={isSelected ? '#0f172a' : meta.pinBg}
        borderColor={isSelected ? '#14b8a6' : meta.pinBorder}
        glyphColor="#ffffff"
        scale={isSelected ? 1.2 : 1.0}
      />
    </AdvancedMarker>
  );
}

interface SafetyMapPanelProps {
  center: { lat: number; lng: number };
  locationLabel: string;
  isGpsActive: boolean;
  places: EmergencyPlaceResult[];
  selectedPlace: EmergencyPlaceResult | null;
  onSelectPlace: (place: EmergencyPlaceResult | null) => void;
  onServicesReady: (handle: SafetyMapServicesHandle | null) => void;
  onSdkFailure: (reason: string) => void;
}

export function SafetyMapPanel({
  center,
  locationLabel,
  isGpsActive,
  places,
  selectedPlace,
  onSelectPlace,
  onServicesReady,
  onSdkFailure,
}: SafetyMapPanelProps) {
  const status = useApiLoadingStatus();
  const placesLib = useMapsLibrary('places');

  const [cameraCenter, setCameraCenter] = useState(center);
  const [zoom, setZoom] = useState(14);
  const [activeMarker, setActiveMarker] = useState<MarkerElement | null>(null);

  useEffect(() => {
    setCameraCenter(center);
    setZoom(14);
    setActiveMarker(null);
  }, [center]);

  useEffect(() => {
    if (selectedPlace) {
      setCameraCenter({ lat: selectedPlace.lat, lng: selectedPlace.lng });
      setZoom((prev) => (prev < 15 ? 15 : prev));
    }
  }, [selectedPlace]);

  useEffect(() => {
    if (status === APILoadingStatus.AUTH_FAILURE || status === APILoadingStatus.FAILED) {
      onSdkFailure(
        status === APILoadingStatus.AUTH_FAILURE
          ? 'Google Maps authentication failed. Verify API key permissions and billing status.'
          : 'Google Maps JavaScript SDK failed to load.',
      );
    }
  }, [status, onSdkFailure]);

  const fetchNearbyEmergencyServices = useCallback(
    async (
      targetCenter: { lat: number; lng: number },
      locLabel: string,
      category: EmergencyServiceCategory,
    ): Promise<EmergencyPlaceResult[]> => {
      if (!placesLib) {
        throw new Error('Google Places library is still initializing. Please retry in a moment.');
      }

      const meta = getEmergencyCategoryMeta(category);
      const PlaceClass = placesLib.Place as unknown as {
        searchNearby: (req: google.maps.places.SearchNearbyRequest) => Promise<{
          places?: RawGoogleEmergencyPlaceLike[];
        }>;
        searchByText: (req: google.maps.places.SearchByTextRequest) => Promise<{
          places?: RawGoogleEmergencyPlaceLike[];
        }>;
      };

      const runNearby = async (fields: string[]): Promise<RawGoogleEmergencyPlaceLike[]> => {
        const res = await PlaceClass.searchNearby({
          locationRestriction: {
            center: targetCenter,
            radius: 10000,
          },
          includedPrimaryTypes: meta.includedPrimaryTypes,
          maxResultCount: 12,
          rankPreference: placesLib.SearchNearbyRankPreference.DISTANCE,
          fields,
          language: 'en',
        });
        return res?.places || [];
      };

      const runTextSearch = async (fields: string[]): Promise<RawGoogleEmergencyPlaceLike[]> => {
        const res = await PlaceClass.searchByText({
          textQuery: `${meta.textSearchQuery} near ${locLabel}`,
          locationBias: { center: targetCenter, radius: 12000 },
          maxResultCount: 12,
          fields,
          language: 'en',
        });
        return res?.places || [];
      };

      let rawPlaces: RawGoogleEmergencyPlaceLike[] = [];
      let phoneFieldFallbackNeeded = false;

      try {
        rawPlaces = await runNearby(EMERGENCY_PLACE_FIELDS_WITH_PHONE);
      } catch {
        phoneFieldFallbackNeeded = true;
        try {
          rawPlaces = await runNearby(EMERGENCY_PLACE_FIELDS_BASIC);
        } catch {
          rawPlaces = [];
        }
      }

      if (rawPlaces.length === 0) {
        try {
          rawPlaces = await runTextSearch(
            phoneFieldFallbackNeeded
              ? EMERGENCY_PLACE_FIELDS_BASIC
              : EMERGENCY_PLACE_FIELDS_WITH_PHONE,
          );
        } catch {
          rawPlaces = await runTextSearch(EMERGENCY_PLACE_FIELDS_BASIC);
        }
      }

      const mapped = rawPlaces
        .map((p) => mapEmergencyPlaceResult(p, targetCenter, category))
        .filter((p): p is EmergencyPlaceResult => Boolean(p));

      mapped.sort((a, b) => (a.distanceMeters ?? 9999999) - (b.distanceMeters ?? 9999999));
      return mapped;
    },
    [placesLib],
  );

  const resolveManualLocation = useCallback(
    async (queryText: string): Promise<SafetyMapLocationTarget> => {
      const clean = queryText.trim();
      if (clean.length < 2) {
        throw new Error('Enter a valid city, address, or landmark.');
      }

      // 1. Server-side Geocoding proxy
      try {
        const geoRes = await fetch(`/api/maps/geocode?address=${encodeURIComponent(clean)}`);
        if (geoRes.ok) {
          const geoData = (await geoRes.json()) as {
            result?: { formattedAddress: string; lat: number; lng: number } | null;
          };
          if (geoData.result && Number.isFinite(geoData.result.lat)) {
            return {
              label: geoData.result.formattedAddress,
              center: { lat: geoData.result.lat, lng: geoData.result.lng },
              source: 'manual',
            };
          }
        }
      } catch {
        // Fallback to Places searchByText below
      }

      if (!placesLib) {
        throw new Error('Places search library is still loading. Please retry.');
      }

      const PlaceClass = placesLib.Place as unknown as {
        searchByText: (req: google.maps.places.SearchByTextRequest) => Promise<{
          places?: RawGoogleEmergencyPlaceLike[];
        }>;
      };

      const textRes = await PlaceClass.searchByText({
        textQuery: clean,
        maxResultCount: 3,
        fields: EMERGENCY_PLACE_FIELDS_BASIC,
        language: 'en',
      });

      const top = textRes?.places?.[0];
      const mapped = top ? mapEmergencyPlaceResult(top, null, 'hospital') : null;
      if (!mapped) {
        throw new Error(`No location found for "${clean}". Try adding a city or country name.`);
      }

      return {
        label:
          mapped.formattedAddress !== 'Address not listed by Google Places'
            ? `${mapped.name} — ${mapped.formattedAddress}`
            : mapped.name,
        center: { lat: mapped.lat, lng: mapped.lng },
        source: 'manual',
      };
    },
    [placesLib],
  );

  useEffect(() => {
    if (!placesLib) {
      onServicesReady(null);
      return;
    }
    onServicesReady({
      resolveManualLocation,
      fetchNearbyEmergencyServices,
    });
  }, [placesLib, resolveManualLocation, fetchNearbyEmergencyServices, onServicesReady]);

  const handleMarkerClick = useCallback(
    (place: EmergencyPlaceResult, marker: MarkerElement) => {
      onSelectPlace(place);
      setActiveMarker(marker);
    },
    [onSelectPlace],
  );

  if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
    return (
      <div className="h-[380px] lg:h-[440px] bg-slate-100 border border-slate-200 rounded-xl flex flex-col items-center justify-center p-6 text-center">
        <MapPin className="w-8 h-8 text-slate-400 mb-2" />
        <div className="font-display text-sm font-bold text-slate-800 mb-1">
          Interactive Google Map Unavailable
        </div>
        <p className="text-xs text-slate-600 max-w-md">
          {mapGoogleMapsErrorToUserMessage(status, 'Google Maps')}
        </p>
      </div>
    );
  }

  return (
    <div
      className="h-[380px] lg:h-[440px] w-full rounded-xl overflow-hidden border border-slate-200 bg-slate-100 relative"
      data-testid="safety-google-map-container"
    >
      <GoogleMap
        mapId="DEMO_MAP_ID"
        center={cameraCenter}
        zoom={zoom}
        onCameraChanged={(ev) => {
          setCameraCenter(ev.detail.center);
          setZoom(ev.detail.zoom);
        }}
        gestureHandling="greedy"
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        style={{ width: '100%', height: '100%' }}
      >
        {/* User Current Location or Selected Hub Marker */}
        <AdvancedMarker
          position={center}
          title={isGpsActive ? `Your GPS Location (${locationLabel})` : `Selected Location: ${locationLabel}`}
          zIndex={500}
        >
          <Pin
            background={isGpsActive ? '#2563eb' : '#0b192c'}
            borderColor="#ffffff"
            glyphColor="#ffffff"
            scale={1.15}
          />
        </AdvancedMarker>

        {/* Nearby Emergency Services Markers */}
        {places.map((place) => (
          <EmergencyMarker
            key={place.id}
            place={place}
            isSelected={selectedPlace?.id === place.id}
            onSelect={handleMarkerClick}
          />
        ))}

        {/* Selected Emergency Place InfoWindow */}
        {selectedPlace && activeMarker && (
          <InfoWindow
            anchor={activeMarker}
            pixelOffset={[0, -6]}
            onCloseClick={() => setActiveMarker(null)}
          >
            <div className="p-1 max-w-[260px] space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-rose-700">
                  {selectedPlace.categoryLabel}
                </span>
                {typeof selectedPlace.distanceMeters === 'number' && (
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                    {formatDistanceLabel(selectedPlace.distanceMeters)}
                  </span>
                )}
              </div>
              <div className="font-bold text-sm text-slate-900 leading-snug">
                {selectedPlace.name}
              </div>
              <p className="text-[11px] text-slate-600 leading-snug">
                {selectedPlace.formattedAddress}
              </p>
              {selectedPlace.phoneNumber && (
                <div className="text-[11px] font-mono text-slate-800">
                  {selectedPlace.phoneNumber}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <a
                  href={selectedPlace.directionsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-navy-900 text-white text-[11px] font-medium hover:bg-navy-800"
                >
                  <Navigation className="w-3 h-3" />
                  Directions
                </a>
                {selectedPlace.phoneNumber && sanitizePhoneHref(selectedPlace.phoneNumber) && (
                  <a
                    href={sanitizePhoneHref(selectedPlace.phoneNumber)!}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-600 text-white text-[11px] font-medium hover:bg-rose-700"
                  >
                    <Phone className="w-3 h-3" />
                    Call
                  </a>
                )}
                {selectedPlace.googleMapsUri && (
                  <a
                    href={selectedPlace.googleMapsUri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 hover:underline"
                  >
                    Maps
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          </InfoWindow>
        )}
      </GoogleMap>
    </div>
  );
}
