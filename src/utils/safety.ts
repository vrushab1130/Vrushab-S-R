import type {
  CountryEmergencyDirectory,
  EmergencyPlaceResult,
  EmergencyServiceCategory,
} from '../types/travel';
import { haversineDistanceMeters, type RawGooglePlaceLike } from './maps';

export interface EmergencyCategoryMeta {
  id: EmergencyServiceCategory;
  label: string;
  shortLabel: string;
  includedPrimaryTypes: string[];
  textSearchQuery: string;
  pinBg: string;
  pinBorder: string;
}

export const EMERGENCY_SERVICE_CATEGORIES: EmergencyCategoryMeta[] = [
  {
    id: 'hospital',
    label: 'Hospitals',
    shortLabel: 'Hospitals',
    includedPrimaryTypes: ['hospital'],
    textSearchQuery: 'hospital emergency care',
    pinBg: '#dc2626',
    pinBorder: '#991b1b',
  },
  {
    id: 'police',
    label: 'Police Stations',
    shortLabel: 'Police',
    includedPrimaryTypes: ['police'],
    textSearchQuery: 'police station',
    pinBg: '#1e293b',
    pinBorder: '#0f172a',
  },
  {
    id: 'pharmacy',
    label: 'Pharmacies',
    shortLabel: 'Pharmacies',
    includedPrimaryTypes: ['pharmacy', 'drugstore'],
    textSearchQuery: 'pharmacy medical store',
    pinBg: '#0d9488',
    pinBorder: '#115e59',
  },
  {
    id: 'emergency_medical',
    label: 'Emergency Medical Services',
    shortLabel: 'Medical EMS',
    includedPrimaryTypes: ['hospital', 'medical_clinic', 'doctor'],
    textSearchQuery: 'emergency medical clinic urgent care ambulance',
    pinBg: '#b91c1c',
    pinBorder: '#7f1d1d',
  },
];

export const INDIA_EMERGENCY_DIRECTORY: CountryEmergencyDirectory = {
  countryCode: 'IN',
  countryName: 'India',
  emergencyResponse: '112',
  ambulance: '108 (where available)',
  police: '100 (where available)',
  fire: '101 (where available)',
  touristHelpline: '1363 / 1800-11-1363 (24x7 Incredible India Helpline)',
  notes:
    '112 is the unified pan-India emergency helpline (ERSS). 108 (Ambulance), 100 (Police), and 101 (Fire) also operate across most Indian states and cities.',
};

export const INTERNATIONAL_EMERGENCY_DIRECTORIES: CountryEmergencyDirectory[] = [
  INDIA_EMERGENCY_DIRECTORY,
  {
    countryCode: 'JP',
    countryName: 'Japan',
    emergencyResponse: '110 / 119',
    ambulance: '119',
    police: '110',
    fire: '119',
    touristHelpline: '050-3816-2787 (JNTO Visitor Hotline)',
    notes: '110 connects directly to Police; 119 connects to Ambulance and Fire services.',
  },
  {
    countryCode: 'CH',
    countryName: 'Switzerland',
    emergencyResponse: '112',
    ambulance: '144',
    police: '117',
    fire: '118',
    touristHelpline: '1414 (REGA Alpine Rescue)',
    notes: '112 routes to European emergency dispatch; 1414 reaches Swiss mountain air rescue.',
  },
  {
    countryCode: 'GR',
    countryName: 'Greece / EU',
    emergencyResponse: '112',
    ambulance: '166',
    police: '100',
    fire: '199',
    touristHelpline: '1571 (Tourist Police)',
    notes: '112 provides multilingual EU emergency dispatch across Greece and EU member states.',
  },
  {
    countryCode: 'AE',
    countryName: 'United Arab Emirates',
    emergencyResponse: '999 / 112',
    ambulance: '998',
    police: '999',
    fire: '997',
    touristHelpline: '800-4438 (Dubai Tourist Security)',
    notes: 'Dial 999 for Police or 998 for Ambulance across the UAE.',
  },
  {
    countryCode: 'ID',
    countryName: 'Indonesia (Bali)',
    emergencyResponse: '112',
    ambulance: '118 / 119',
    police: '110',
    fire: '113',
    touristHelpline: '+62-361-224111 (Bali Tourist Police)',
    notes: '112 operates in major Indonesian hubs including Denpasar/Bali alongside 110 & 118.',
  },
  {
    countryCode: 'MA',
    countryName: 'Morocco',
    emergencyResponse: '19 / 112',
    ambulance: '15',
    police: '19 (urban) / 177 (rural)',
    fire: '15',
    notes: 'Dial 19 inside cities or 177 on highways/rural areas; 112 works from mobile phones.',
  },
  {
    countryCode: 'US',
    countryName: 'United States / Canada',
    emergencyResponse: '911',
    ambulance: '911',
    police: '911',
    fire: '911',
    notes: '911 handles police, fire, and medical emergencies nationwide.',
  },
  {
    countryCode: 'GB',
    countryName: 'United Kingdom',
    emergencyResponse: '999 / 112',
    ambulance: '999',
    police: '999',
    fire: '999',
    touristHelpline: '111 (NHS Non-Emergency Medical)',
    notes: 'Dial 999 or 112 for urgent life-threatening emergencies; 101 for non-urgent police.',
  },
];

export function resolveEmergencyDirectory(locationOrCountry: string): CountryEmergencyDirectory {
  const lower = locationOrCountry.toLowerCase();
  if (
    !lower.trim() ||
    lower.includes('india') ||
    lower.includes('bengaluru') ||
    lower.includes('bangalore') ||
    lower.includes('goa') ||
    lower.includes('mysuru') ||
    lower.includes('mysore') ||
    lower.includes('manali') ||
    lower.includes('mumbai') ||
    lower.includes('delhi') ||
    lower.includes('jaipur') ||
    lower.includes('kerala') ||
    lower.includes('chennai') ||
    lower.includes('hyderabad') ||
    lower.includes('kolkata')
  ) {
    return INDIA_EMERGENCY_DIRECTORY;
  }
  if (lower.includes('japan') || lower.includes('kyoto') || lower.includes('tokyo') || lower.includes('osaka')) {
    return INTERNATIONAL_EMERGENCY_DIRECTORIES[1];
  }
  if (lower.includes('switzerland') || lower.includes('swiss') || lower.includes('zurich') || lower.includes('interlaken')) {
    return INTERNATIONAL_EMERGENCY_DIRECTORIES[2];
  }
  if (lower.includes('greece') || lower.includes('santorini') || lower.includes('athens')) {
    return INTERNATIONAL_EMERGENCY_DIRECTORIES[3];
  }
  if (lower.includes('uae') || lower.includes('dubai') || lower.includes('abu dhabi')) {
    return INTERNATIONAL_EMERGENCY_DIRECTORIES[4];
  }
  if (lower.includes('indonesia') || lower.includes('bali') || lower.includes('jakarta')) {
    return INTERNATIONAL_EMERGENCY_DIRECTORIES[5];
  }
  if (lower.includes('morocco') || lower.includes('marrakech') || lower.includes('casablanca')) {
    return INTERNATIONAL_EMERGENCY_DIRECTORIES[6];
  }
  if (lower.includes('usa') || lower.includes('united states') || lower.includes('canada') || lower.includes('san francisco') || lower.includes('new york')) {
    return INTERNATIONAL_EMERGENCY_DIRECTORIES[7];
  }
  if (lower.includes('uk') || lower.includes('united kingdom') || lower.includes('london') || lower.includes('scotland')) {
    return INTERNATIONAL_EMERGENCY_DIRECTORIES[8];
  }
  return INDIA_EMERGENCY_DIRECTORY;
}

export function sanitizePhoneHref(rawPhone: string | undefined | null): string | null {
  if (!rawPhone || typeof rawPhone !== 'string') return null;
  // Extract first explicit number token before notes like "(where available)"
  const mainSegment = rawPhone.split('(')[0].split('/')[0].trim();
  const cleaned = mainSegment.replace(/[^\d+]/g, '');
  if (!cleaned || cleaned.replace(/\+/g, '').length < 3) {
    return null;
  }
  return `tel:${cleaned}`;
}

export function buildGoogleMapsPinUrl(lat: number, lng: number): string {
  const safeLat = Number(lat.toFixed(6));
  const safeLng = Number(lng.toFixed(6));
  return `https://www.google.com/maps?q=${safeLat},${safeLng}`;
}

export function buildGoogleMapsDirectionsUrl(
  destLat: number,
  destLng: number,
  origin?: { lat: number; lng: number } | null,
): string {
  const safeDest = `${Number(destLat.toFixed(6))},${Number(destLng.toFixed(6))}`;
  const url = new URL('https://www.google.com/maps/dir/');
  url.searchParams.set('api', '1');
  if (origin && Number.isFinite(origin.lat) && Number.isFinite(origin.lng)) {
    url.searchParams.set(
      'origin',
      `${Number(origin.lat.toFixed(6))},${Number(origin.lng.toFixed(6))}`,
    );
  }
  url.searchParams.set('destination', safeDest);
  return url.toString();
}

export function buildSosSharePayload(opts: {
  travelerName?: string;
  contactName?: string;
  coords?: { lat: number; lng: number } | null;
  locationLabel: string;
}): { title: string; message: string; mapsUrl: string | null } {
  const greeting = opts.contactName ? `Hi ${opts.contactName}, ` : '';
  const sender = opts.travelerName?.trim() || 'TRAVELGURU AI traveler';
  const locLabel = opts.locationLabel.trim() || 'Current destination';

  if (opts.coords && Number.isFinite(opts.coords.lat) && Number.isFinite(opts.coords.lng)) {
    const mapsUrl = buildGoogleMapsPinUrl(opts.coords.lat, opts.coords.lng);
    return {
      title: `Emergency Location Share (${sender})`,
      mapsUrl,
      message: `${greeting}this is ${sender} sharing my current safety location near ${locLabel}. GPS coordinates: ${opts.coords.lat.toFixed(5)}, ${opts.coords.lng.toFixed(5)}. Google Maps link: ${mapsUrl}`,
    };
  }

  const encodedQuery = encodeURIComponent(locLabel);
  const searchUrl = `https://www.google.com/maps/search/?api=1&query=${encodedQuery}`;
  return {
    title: `Safety Check-in (${sender})`,
    mapsUrl: searchUrl,
    message: `${greeting}this is ${sender} checking in from ${locLabel}. GPS coordinates were unavailable, approximate map area: ${searchUrl}`,
  };
}

export function buildSmsShareHref(phone: string, message: string): string | null {
  const tel = sanitizePhoneHref(phone);
  if (!tel) return null;
  const cleanedPhone = tel.replace(/^tel:/, '');
  return `sms:${cleanedPhone}?body=${encodeURIComponent(message)}`;
}

export function buildMailtoShareHref(
  email: string | undefined,
  subject: string,
  body: string,
): string | null {
  if (!email || !email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return null;
  }
  return `mailto:${encodeURIComponent(email.trim())}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export interface RawGoogleEmergencyPlaceLike extends RawGooglePlaceLike {
  nationalPhoneNumber?: string | null;
  internationalPhoneNumber?: string | null;
}

function readPlaceName(raw: RawGoogleEmergencyPlaceLike['displayName']): string {
  if (typeof raw === 'string') return raw.trim();
  if (raw && typeof raw === 'object' && typeof raw.text === 'string') {
    return raw.text.trim();
  }
  return '';
}

function readPlaceCoords(
  loc: RawGoogleEmergencyPlaceLike['location'],
): { lat: number; lng: number } | null {
  if (!loc) return null;
  const lat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
  const lng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng };
}

export function getEmergencyCategoryMeta(id: EmergencyServiceCategory): EmergencyCategoryMeta {
  return (
    EMERGENCY_SERVICE_CATEGORIES.find((c) => c.id === id) || EMERGENCY_SERVICE_CATEGORIES[0]
  );
}

export function mapEmergencyPlaceResult(
  raw: RawGoogleEmergencyPlaceLike,
  originCenter: { lat: number; lng: number } | null,
  category: EmergencyServiceCategory,
): EmergencyPlaceResult | null {
  const name = readPlaceName(raw.displayName);
  const coords = readPlaceCoords(raw.location);
  if (!name || !coords) return null;

  const meta = getEmergencyCategoryMeta(category);
  const formattedAddress =
    typeof raw.formattedAddress === 'string' && raw.formattedAddress.trim()
      ? raw.formattedAddress.trim()
      : 'Address not listed by Google Places';

  const phoneRaw =
    (typeof raw.internationalPhoneNumber === 'string' && raw.internationalPhoneNumber.trim()) ||
    (typeof raw.nationalPhoneNumber === 'string' && raw.nationalPhoneNumber.trim()) ||
    '';

  const distanceMeters =
    originCenter && Number.isFinite(originCenter.lat) && Number.isFinite(originCenter.lng)
      ? haversineDistanceMeters(originCenter, coords)
      : undefined;

  const mapsUri =
    typeof raw.googleMapsURI === 'string' && /^https:\/\//i.test(raw.googleMapsURI.trim())
      ? raw.googleMapsURI.trim()
      : buildGoogleMapsPinUrl(coords.lat, coords.lng);

  return {
    id:
      typeof raw.id === 'string' && raw.id.trim()
        ? raw.id.trim()
        : `ems_${category}_${coords.lat.toFixed(5)}_${coords.lng.toFixed(5)}`,
    name,
    category,
    categoryLabel: meta.shortLabel,
    formattedAddress,
    lat: coords.lat,
    lng: coords.lng,
    ...(typeof distanceMeters === 'number' ? { distanceMeters } : {}),
    ...(phoneRaw ? { phoneNumber: phoneRaw } : {}),
    ...(typeof raw.regularOpeningHours?.openNow === 'boolean'
      ? { isOpenNow: raw.regularOpeningHours.openNow }
      : {}),
    googleMapsUri: mapsUri,
    directionsUrl: buildGoogleMapsDirectionsUrl(coords.lat, coords.lng, originCenter),
    source: 'google_places',
  };
}

export const PRESET_SAFETY_QUESTIONS: string[] = [
  'What safety precautions should I take in this destination?',
  'What should I do if I lose my passport, phone, or wallet here?',
  'What should I do in a medical emergency or injury here?',
  'Are taxis, rideshares, and public transport safe at night here?',
  'What local tourist scams should I watch out for here?',
];

export const EMERGENCY_PLACE_FIELDS_WITH_PHONE: string[] = [
  'id',
  'displayName',
  'formattedAddress',
  'location',
  'primaryType',
  'types',
  'googleMapsURI',
  'regularOpeningHours',
  'nationalPhoneNumber',
  'internationalPhoneNumber',
];

export const EMERGENCY_PLACE_FIELDS_BASIC: string[] = [
  'id',
  'displayName',
  'formattedAddress',
  'location',
  'primaryType',
  'types',
  'googleMapsURI',
  'regularOpeningHours',
];
