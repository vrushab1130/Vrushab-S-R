import { useCallback, useEffect, useRef, useState } from 'react';
import {
  APILoadingStatus,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { ExternalLink, MapPin, Navigation, Star } from 'lucide-react';
import type {
  ComputedRouteInfo,
  DiscoveredPlace,
  PlaceCategoryFilter,
  RouteTravelMode,
} from '../../types/travel';
import {
  PLACE_SEARCH_FIELDS,
  formatDistanceLabel,
  formatDurationFromMillis,
  getCategoryConfig,
  mapGoogleMapsErrorToUserMessage,
  mapGooglePlaceToDiscoveredPlace,
  type RawGooglePlaceLike,
} from '../../utils/maps';

type MarkerElement = NonNullable<ReturnType<typeof useAdvancedMarkerRef>[1]>;

export interface MapDestinationTarget {
  query: string;
  label: string;
  country: string;
  center: { lat: number; lng: number };
  viewport?: {
    northeast: { lat: number; lng: number };
    southwest: { lat: number; lng: number };
  } | null;
}

export interface AutocompletePredictionItem {
  placeId: string;
  mainText: string;
  secondaryText: string;
  fullText: string;
}

export interface GuideMapServicesHandle {
  searchDestinationAndPlaces: (
    queryText: string,
    category: PlaceCategoryFilter,
  ) => Promise<{
    destination: MapDestinationTarget;
    places: DiscoveredPlace[];
    usedTextSearchFallback?: boolean;
  }>;
  fetchCategoryPlaces: (
    center: { lat: number; lng: number },
    destinationLabel: string,
    category: PlaceCategoryFilter,
  ) => Promise<DiscoveredPlace[]>;
  fetchAutocomplete: (
    input: string,
    center?: { lat: number; lng: number },
  ) => Promise<AutocompletePredictionItem[]>;
  computeRoute: (params: {
    origin: string | { lat: number; lng: number };
    originLabel: string;
    destination: string | { lat: number; lng: number };
    destinationLabel: string;
    travelMode: RouteTravelMode;
  }) => Promise<ComputedRouteInfo>;
  clearRoute: () => void;
}

interface PlaceMarkerProps {
  place: DiscoveredPlace;
  isSelected: boolean;
  onSelect: (place: DiscoveredPlace, marker: MarkerElement) => void;
}

function PlaceMarker({ place, isSelected, onSelect }: PlaceMarkerProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const cfg = getCategoryConfig(place.categoryKey);

  return (
    <AdvancedMarker
      ref={markerRef}
      position={{ lat: place.lat, lng: place.lng }}
      title={`${place.name} (${place.categoryLabel})`}
      zIndex={isSelected ? 1000 : 20}
      onClick={() => {
        if (marker) {
          onSelect(place, marker);
        }
      }}
    >
      <Pin
        background={isSelected ? '#0f172a' : cfg.pinBg}
        borderColor={isSelected ? '#14b8a6' : cfg.pinBorder}
        glyphColor="#ffffff"
        scale={isSelected ? 1.2 : 1.0}
      />
    </AdvancedMarker>
  );
}

interface GuideMapCanvasProps {
  center: { lat: number; lng: number };
  destinationLabel: string;
  places: DiscoveredPlace[];
  selectedPlace: DiscoveredPlace | null;
  onSelectPlace: (place: DiscoveredPlace | null) => void;
  onAskDirectionsToPlace: (place: DiscoveredPlace) => void;
  onServicesReady: (handle: GuideMapServicesHandle | null) => void;
  onSdkFailure: (reason: string) => void;
}

export function GuideMapCanvas({
  center,
  destinationLabel,
  places,
  selectedPlace,
  onSelectPlace,
  onAskDirectionsToPlace,
  onServicesReady,
  onSdkFailure,
}: GuideMapCanvasProps) {
  const status = useApiLoadingStatus();
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const routesLib = useMapsLibrary('routes');

  const [cameraCenter, setCameraCenter] = useState(center);
  const [zoom, setZoom] = useState(12);
  const [activeMarker, setActiveMarker] = useState<MarkerElement | null>(null);
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);

  const clearPolylines = useCallback(() => {
    for (const pl of polylinesRef.current) {
      pl.setMap(null);
    }
    polylinesRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      clearPolylines();
    };
  }, [clearPolylines]);

  useEffect(() => {
    setCameraCenter(center);
    setZoom(12);
    setActiveMarker(null);
  }, [center]);

  useEffect(() => {
    if (selectedPlace) {
      setCameraCenter({ lat: selectedPlace.lat, lng: selectedPlace.lng });
      setZoom((prev) => (prev < 13 ? 13 : prev));
    }
  }, [selectedPlace]);

  useEffect(() => {
    if (status === APILoadingStatus.AUTH_FAILURE || status === APILoadingStatus.FAILED) {
      onSdkFailure(
        status === APILoadingStatus.AUTH_FAILURE
          ? 'Google Maps authentication failed. Please verify your API key restrictions, billing status, and enabled APIs.'
          : 'Google Maps JavaScript SDK failed to load.',
      );
    }
  }, [status, onSdkFailure]);

  const fetchCategoryPlaces = useCallback(
    async (
      targetCenter: { lat: number; lng: number },
      destLabel: string,
      category: PlaceCategoryFilter,
    ): Promise<DiscoveredPlace[]> => {
      if (!placesLib) {
        throw new Error('Places library is still initializing. Please try again in a moment.');
      }

      const cfg = getCategoryConfig(category);
      const PlaceClass = placesLib.Place as unknown as {
        searchNearby: (req: google.maps.places.SearchNearbyRequest) => Promise<{
          places?: RawGooglePlaceLike[];
        }>;
        searchByText: (req: google.maps.places.SearchByTextRequest) => Promise<{
          places?: RawGooglePlaceLike[];
        }>;
      };

      let rawPlaces: RawGooglePlaceLike[] = [];

      if (category === 'all' || category === 'attraction') {
        try {
          const query =
            category === 'all'
              ? `famous tourist attractions and landmarks to visit in ${destLabel}`
              : `popular tourist attractions museums monuments parks in ${destLabel}`;
          const textRes = await PlaceClass.searchByText({
            textQuery: query,
            locationBias: { center: targetCenter, radius: 30000 },
            maxResultCount: 15,
            fields: PLACE_SEARCH_FIELDS,
            language: 'en',
          });
          rawPlaces = textRes?.places || [];
        } catch {
          rawPlaces = [];
        }
      }

      if (rawPlaces.length === 0) {
        try {
          const radius = category === 'hospital' || category === 'police' ? 12000 : 18000;
          const nearbyReq: google.maps.places.SearchNearbyRequest = {
            locationRestriction: {
              center: targetCenter,
              radius,
            },
            includedPrimaryTypes: cfg.includedPrimaryTypes,
            maxResultCount: 15,
            rankPreference:
              category === 'attraction' || category === 'all'
                ? placesLib.SearchNearbyRankPreference.POPULARITY
                : placesLib.SearchNearbyRankPreference.DISTANCE,
            fields: PLACE_SEARCH_FIELDS,
            language: 'en',
          };
          const res = await PlaceClass.searchNearby(nearbyReq);
          rawPlaces = res?.places || [];
        } catch (nearbyErr) {
          const fallbackQuery =
            category === 'all'
              ? `famous tourist attractions in ${destLabel}`
              : `${cfg.label} in ${destLabel}`;
          const textRes = await PlaceClass.searchByText({
            textQuery: fallbackQuery,
            locationBias: { center: targetCenter, radius: 22000 },
            maxResultCount: 15,
            fields: PLACE_SEARCH_FIELDS,
            language: 'en',
          });
          rawPlaces = textRes?.places || [];
          if (rawPlaces.length === 0) {
            throw nearbyErr;
          }
        }
      }

      // If strict nearby search returned empty for sparse destinations, broaden with searchByText
      if (rawPlaces.length === 0) {
        const broadQuery =
          category === 'all'
            ? `tourist attractions in ${destLabel}`
            : `${cfg.label} near ${destLabel}`;
        const textRes = await PlaceClass.searchByText({
          textQuery: broadQuery,
          locationBias: { center: targetCenter, radius: 25000 },
          maxResultCount: 12,
          fields: PLACE_SEARCH_FIELDS,
          language: 'en',
        });
        rawPlaces = textRes?.places || [];
      }

      const mappedAll = rawPlaces
        .map((p) => mapGooglePlaceToDiscoveredPlace(p, targetCenter, category))
        .filter((p): p is DiscoveredPlace => Boolean(p));

      // Filter out unrated 0m-80m centroid pins if meaningful places exist
      const cleaned = mappedAll.filter(
        (p) => !((p.distanceMeters ?? 999) < 80 && !p.userRatingCount && !p.photoUrl),
      );
      const finalPlaces = cleaned.length > 0 ? cleaned : mappedAll;

      if (category === 'all' || category === 'attraction') {
        // Keep Google relevance / popularity weighted with review count so famous sights appear first
        finalPlaces.sort((a, b) => {
          const scoreA = (a.rating || 3.5) * Math.log10((a.userRatingCount || 1) + 10);
          const scoreB = (b.rating || 3.5) * Math.log10((b.userRatingCount || 1) + 10);
          return scoreB - scoreA;
        });
      } else {
        // Facility filters strictly sorted by nearest distance from destination center
        finalPlaces.sort((a, b) => (a.distanceMeters ?? 9999999) - (b.distanceMeters ?? 9999999));
      }
      return finalPlaces;
    },
    [placesLib],
  );

  const searchDestinationAndPlaces = useCallback(
    async (queryText: string, category: PlaceCategoryFilter) => {
      const cleanQuery = queryText.trim();
      if (!cleanQuery) {
        throw new Error('Enter a destination or landmark to explore.');
      }

      let resolvedTarget: MapDestinationTarget | null = null;

      // 1. Resolve coordinates via server-side Geocoding API proxy (/api/maps/geocode)
      try {
        const geoRes = await fetch(
          `/api/maps/geocode?address=${encodeURIComponent(cleanQuery)}`,
        );
        if (geoRes.ok) {
          const geoData = (await geoRes.json()) as {
            result?: {
              formattedAddress: string;
              lat: number;
              lng: number;
              country?: string;
              viewport?: {
                northeast: { lat: number; lng: number };
                southwest: { lat: number; lng: number };
              } | null;
            };
          };
          if (geoData.result && Number.isFinite(geoData.result.lat)) {
            resolvedTarget = {
              query: cleanQuery,
              label: geoData.result.formattedAddress,
              country: geoData.result.country || '',
              center: { lat: geoData.result.lat, lng: geoData.result.lng },
              viewport: geoData.result.viewport || null,
            };
          }
        } else if (geoRes.status === 404) {
          const errJson = (await geoRes.json().catch(() => ({}))) as { error?: string };
          throw new Error(errJson.error || `ZERO_RESULTS for "${cleanQuery}"`);
        }
      } catch (geoErr) {
        // If explicit ZERO_RESULTS from geocoder, still verify with Places Text Search before failing
        if (!(geoErr instanceof Error && geoErr.message.includes('ZERO_RESULTS'))) {
          // Non-fatal fallback to Places Text Search below (e.g. HTTP referrer-restricted key on server REST call)
        }
      }

      // 2. Fallback / enrichment via Places API (New) searchByText when Geocoding REST is unavailable or ambiguous
      if (!resolvedTarget) {
        if (!placesLib) {
          throw new Error('Places library is loading. Please try again.');
        }
        const PlaceClass = placesLib.Place as unknown as {
          searchByText: (req: google.maps.places.SearchByTextRequest) => Promise<{
            places?: Array<
              RawGooglePlaceLike & {
                viewport?: {
                  getNorthEast?: () => { lat: () => number; lng: () => number };
                  getSouthWest?: () => { lat: () => number; lng: () => number };
                } | null;
              }
            >;
          }>;
        };

        const textRes = await PlaceClass.searchByText({
          textQuery: cleanQuery,
          maxResultCount: 5,
          fields: PLACE_SEARCH_FIELDS,
          language: 'en',
        });

        const first = textRes?.places?.[0];
        const firstMapped = first ? mapGooglePlaceToDiscoveredPlace(first, null, category) : null;
        if (!firstMapped) {
          throw new Error(
            `ZERO_RESULTS: No destination or place found for "${cleanQuery}". Check spelling or include a city/country.`,
          );
        }
        resolvedTarget = {
          query: cleanQuery,
          label: firstMapped.formattedAddress !== 'Address not listed'
            ? `${firstMapped.name} — ${firstMapped.formattedAddress}`
            : firstMapped.name,
          country: '',
          center: { lat: firstMapped.lat, lng: firstMapped.lng },
          viewport: null,
        };
      }

      clearPolylines();
      const placesList = await fetchCategoryPlaces(
        resolvedTarget.center,
        cleanQuery,
        category,
      );

      if (map && resolvedTarget.viewport) {
        try {
          const bounds = new google.maps.LatLngBounds(
            resolvedTarget.viewport.southwest,
            resolvedTarget.viewport.northeast,
          );
          map.fitBounds(bounds);
        } catch {
          // ignore viewport fit issues
        }
      }

      return {
        destination: resolvedTarget,
        places: placesList,
      };
    },
    [placesLib, fetchCategoryPlaces, clearPolylines, map],
  );

  const fetchAutocomplete = useCallback(
    async (
      input: string,
      biasCenter?: { lat: number; lng: number },
    ): Promise<AutocompletePredictionItem[]> => {
      if (!placesLib || input.trim().length < 2) return [];
      const PlacesNS = placesLib as unknown as {
        AutocompleteSuggestion?: {
          fetchAutocompleteSuggestions: (
            req: google.maps.places.AutocompleteRequest,
          ) => Promise<{ suggestions?: google.maps.places.AutocompleteSuggestion[] }>;
        };
        AutocompleteSessionToken?: new () => google.maps.places.AutocompleteSessionToken;
      };
      if (!PlacesNS.AutocompleteSuggestion?.fetchAutocompleteSuggestions) return [];

      if (!sessionTokenRef.current && PlacesNS.AutocompleteSessionToken) {
        sessionTokenRef.current = new PlacesNS.AutocompleteSessionToken();
      }

      try {
        const res = await PlacesNS.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: input.trim(),
          ...(biasCenter ? { locationBias: { center: biasCenter, radius: 50000 } } : {}),
          language: 'en',
          ...(sessionTokenRef.current ? { sessionToken: sessionTokenRef.current } : {}),
        });
        return (res?.suggestions || [])
          .map((s) => s.placePrediction)
          .filter((p): p is NonNullable<typeof p> => Boolean(p))
          .slice(0, 5)
          .map((p) => ({
            placeId: p.placeId,
            mainText: p.mainText?.text || p.text.text,
            secondaryText: p.secondaryText?.text || '',
            fullText: p.text.text,
          }));
      } catch {
        return [];
      }
    },
    [placesLib],
  );

  const computeRoute = useCallback(
    async ({
      origin,
      originLabel,
      destination,
      destinationLabel: destLabel,
      travelMode,
    }: {
      origin: string | { lat: number; lng: number };
      originLabel: string;
      destination: string | { lat: number; lng: number };
      destinationLabel: string;
      travelMode: RouteTravelMode;
    }): Promise<ComputedRouteInfo> => {
      if (!routesLib || !map) {
        throw new Error('Google Routes library is still loading. Please try again in a moment.');
      }

      const RouteClass = routesLib.Route as unknown as {
        computeRoutes?: (req: google.maps.routes.ComputeRoutesRequest) => Promise<{
          routes?: google.maps.routes.Route[];
        }>;
      };
      if (typeof RouteClass?.computeRoutes !== 'function') {
        throw new Error('Routes API computeRoutes is unavailable in this browser session.');
      }

      clearPolylines();

      const res = await RouteClass.computeRoutes({
        origin,
        destination,
        travelMode,
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs', 'localizedValues'],
        language: 'en',
        internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
      });

      const primaryRoute = res?.routes?.[0];
      if (!primaryRoute) {
        throw new Error(
          `No ${travelMode.toLowerCase()} route found between "${originLabel}" and "${destLabel}".`,
        );
      }

      if (typeof primaryRoute.createPolylines === 'function') {
        const created = primaryRoute.createPolylines({
          polylineOptions: {
            strokeColor:
              travelMode === 'WALKING' ? '#0d9488' : travelMode === 'BICYCLING' ? '#7c3aed' : '#2563eb',
            strokeOpacity: 0.9,
            strokeWeight: 5,
          },
        });
        for (const pl of created) {
          pl.setMap(map);
        }
        polylinesRef.current = created;
      }

      if (primaryRoute.viewport) {
        map.fitBounds(primaryRoute.viewport);
      }

      const distanceText =
        primaryRoute.localizedValues?.distance ||
        formatDistanceLabel(primaryRoute.distanceMeters) ||
        'Distance unavailable';
      const durationText =
        primaryRoute.localizedValues?.duration ||
        primaryRoute.localizedValues?.staticDuration ||
        formatDurationFromMillis(primaryRoute.durationMillis) ||
        'Duration unavailable';

      const steps =
        primaryRoute.legs?.[0]?.steps
          ?.map((step) => ({
            instruction: step.instructions?.trim() || '',
            distanceText: step.localizedValues?.distance || formatDistanceLabel(step.distanceMeters),
          }))
          .filter((s) => Boolean(s.instruction))
          .slice(0, 10) || [];

      return {
        originLabel,
        destinationLabel: destLabel,
        travelMode,
        distanceText,
        durationText,
        ...(typeof primaryRoute.distanceMeters === 'number'
          ? { distanceMeters: primaryRoute.distanceMeters }
          : {}),
        ...(typeof primaryRoute.durationMillis === 'number'
          ? { durationMillis: primaryRoute.durationMillis }
          : {}),
        steps,
      };
    },
    [routesLib, map, clearPolylines],
  );

  useEffect(() => {
    if (!placesLib || !routesLib) {
      onServicesReady(null);
      return;
    }
    onServicesReady({
      searchDestinationAndPlaces,
      fetchCategoryPlaces,
      fetchAutocomplete,
      computeRoute,
      clearRoute: clearPolylines,
    });
  }, [
    placesLib,
    routesLib,
    searchDestinationAndPlaces,
    fetchCategoryPlaces,
    fetchAutocomplete,
    computeRoute,
    clearPolylines,
    onServicesReady,
  ]);

  const handleMarkerClick = useCallback(
    (place: DiscoveredPlace, markerEl: MarkerElement) => {
      onSelectPlace(place);
      setActiveMarker(markerEl);
    },
    [onSelectPlace],
  );

  if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
    return (
      <div className="h-[460px] lg:h-[560px] bg-slate-100 border border-slate-200 rounded-xl flex flex-col items-center justify-center p-6 text-center">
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
      className="h-[460px] lg:h-[560px] w-full rounded-xl overflow-hidden border border-slate-200 bg-slate-100 relative"
      data-testid="guide-google-map-container"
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
        {/* Destination Center Pin */}
        <AdvancedMarker position={center} title={`${destinationLabel} Center`} zIndex={5}>
          <Pin background="#0b192c" borderColor="#ffffff" glyphColor="#2dd4bf" scale={0.95} />
        </AdvancedMarker>

        {/* Discovered Places Markers */}
        {places.map((place) => (
          <PlaceMarker
            key={place.id}
            place={place}
            isSelected={selectedPlace?.id === place.id}
            onSelect={handleMarkerClick}
          />
        ))}

        {/* Rich InfoWindow */}
        {selectedPlace && activeMarker && (
          <InfoWindow
            anchor={activeMarker}
            pixelOffset={[0, -6]}
            onCloseClick={() => {
              setActiveMarker(null);
            }}
          >
            <div className="p-1 max-w-[260px] space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-teal-700">
                  {selectedPlace.categoryLabel}
                </span>
                {typeof selectedPlace.rating === 'number' && (
                  <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-amber-700">
                    <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                    {selectedPlace.rating.toFixed(1)}
                  </span>
                )}
              </div>
              <div className="font-bold text-sm text-slate-900 leading-snug">
                {selectedPlace.name}
              </div>
              <p className="text-[11px] text-slate-600 leading-snug">
                {selectedPlace.formattedAddress}
              </p>
              {typeof selectedPlace.distanceMeters === 'number' && (
                <div className="text-[11px] font-medium text-slate-500">
                  {formatDistanceLabel(selectedPlace.distanceMeters)} from center
                </div>
              )}
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onAskDirectionsToPlace(selectedPlace)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-navy-900 text-white text-[11px] font-medium hover:bg-navy-800"
                >
                  <Navigation className="w-3 h-3" />
                  Directions
                </button>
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
