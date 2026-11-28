import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  UserCircle2,
  X,
} from 'lucide-react';
import { useTravel } from '../../context/TravelContext';
import type { CurrencyCode, PartnerPreferredGroupSize, TravelStyle } from '../../types/travel';
import {
  PARTNER_GROUP_SIZE_OPTIONS,
  PARTNER_INTEREST_OPTIONS,
  PARTNER_LANGUAGE_OPTIONS,
  PARTNER_TRAVEL_STYLES,
  sanitizeProfilePhotoUrl,
} from '../../utils/partnerMatching';

export function PartnerProfileEditor({
  onSavedNavigateDiscover,
}: {
  onSavedNavigateDiscover?: () => void;
}) {
  const { myPartnerProfile, userProfile, saveMyPartnerProfile, deleteMyPartnerProfile, isCloudSynced } =
    useTravel();

  const [displayName, setDisplayName] = useState(
    myPartnerProfile?.displayName || userProfile.displayName || '',
  );
  const [photoUrl, setPhotoUrl] = useState(myPartnerProfile?.photoUrl || '');
  const [photoBroken, setPhotoBroken] = useState(false);
  const [age, setAge] = useState<string>(
    myPartnerProfile?.age ? String(myPartnerProfile.age) : '',
  );
  const [homeCity, setHomeCity] = useState(
    myPartnerProfile?.homeCity || userProfile.homeCity || '',
  );
  const [preferredDestinations, setPreferredDestinations] = useState<string[]>(
    myPartnerProfile?.preferredDestinations || [],
  );
  const [destinationDraft, setDestinationDraft] = useState('');
  const [travelInterests, setTravelInterests] = useState<string[]>(
    myPartnerProfile?.travelInterests || ['Adventure', 'Food exploration'],
  );
  const [preferredTravelStyle, setPreferredTravelStyle] = useState<TravelStyle>(
    myPartnerProfile?.preferredTravelStyle || userProfile.travelStyle || 'balanced',
  );
  const [currency, setCurrency] = useState<CurrencyCode>(
    myPartnerProfile?.currency || userProfile.preferredCurrency || 'USD',
  );
  const [budgetMin, setBudgetMin] = useState<string>(
    String(myPartnerProfile?.budgetMin ?? 500),
  );
  const [budgetMax, setBudgetMax] = useState<string>(
    String(myPartnerProfile?.budgetMax ?? 1800),
  );
  const [preferredStartDate, setPreferredStartDate] = useState(
    myPartnerProfile?.preferredStartDate || '',
  );
  const [preferredEndDate, setPreferredEndDate] = useState(
    myPartnerProfile?.preferredEndDate || '',
  );
  const [preferredGroupSize, setPreferredGroupSize] = useState<PartnerPreferredGroupSize>(
    myPartnerProfile?.preferredGroupSize || 'Small Group (3-4)',
  );
  const [languagesSpoken, setLanguagesSpoken] = useState<string[]>(
    myPartnerProfile?.languagesSpoken || ['English'],
  );
  const [customLanguageDraft, setCustomLanguageDraft] = useState('');
  const [shortBio, setShortBio] = useState(myPartnerProfile?.shortBio || '');
  const [isDiscoverable, setIsDiscoverable] = useState(
    myPartnerProfile ? myPartnerProfile.isDiscoverable : true,
  );

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (myPartnerProfile) {
      setDisplayName(myPartnerProfile.displayName);
      setPhotoUrl(myPartnerProfile.photoUrl || '');
      setPhotoBroken(false);
      setAge(myPartnerProfile.age ? String(myPartnerProfile.age) : '');
      setHomeCity(myPartnerProfile.homeCity);
      setPreferredDestinations(myPartnerProfile.preferredDestinations);
      setTravelInterests(myPartnerProfile.travelInterests);
      setPreferredTravelStyle(myPartnerProfile.preferredTravelStyle);
      setCurrency(myPartnerProfile.currency);
      setBudgetMin(String(myPartnerProfile.budgetMin));
      setBudgetMax(String(myPartnerProfile.budgetMax));
      setPreferredStartDate(myPartnerProfile.preferredStartDate || '');
      setPreferredEndDate(myPartnerProfile.preferredEndDate || '');
      setPreferredGroupSize(myPartnerProfile.preferredGroupSize);
      setLanguagesSpoken(myPartnerProfile.languagesSpoken);
      setShortBio(myPartnerProfile.shortBio);
      setIsDiscoverable(myPartnerProfile.isDiscoverable);
    }
  }, [myPartnerProfile]);

  const addDestinationsFromDraft = () => {
    const parts = destinationDraft
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    setPreferredDestinations((prev) => {
      const existingLower = new Set(prev.map((d) => d.toLowerCase()));
      const additions = parts.filter((p) => !existingLower.has(p.toLowerCase()));
      return [...prev, ...additions].slice(0, 12);
    });
    setDestinationDraft('');
  };

  const toggleInterest = (interest: string) => {
    setTravelInterests((prev) =>
      prev.includes(interest) ? prev.filter((item) => item !== interest) : [...prev, interest],
    );
  };

  const toggleLanguage = (lang: string) => {
    setLanguagesSpoken((prev) =>
      prev.includes(lang) ? prev.filter((item) => item !== lang) : [...prev, lang],
    );
  };

  const addCustomLanguage = () => {
    const clean = customLanguageDraft.trim().slice(0, 40);
    if (!clean) return;
    if (!languagesSpoken.some((l) => l.toLowerCase() === clean.toLowerCase())) {
      setLanguagesSpoken((prev) => [...prev, clean].slice(0, 12));
    }
    setCustomLanguageDraft('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    let finalDestinations = [...preferredDestinations];
    if (destinationDraft.trim()) {
      const extra = destinationDraft
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const lower = new Set(finalDestinations.map((d) => d.toLowerCase()));
      for (const item of extra) {
        if (!lower.has(item.toLowerCase())) {
          finalDestinations.push(item);
        }
      }
      finalDestinations = finalDestinations.slice(0, 12);
      setPreferredDestinations(finalDestinations);
      setDestinationDraft('');
    }

    const parsedAge = age.trim() ? Number(age.trim()) : undefined;
    const parsedMin = Number(budgetMin);
    const parsedMax = Number(budgetMax);

    setSaving(true);
    try {
      const res = await saveMyPartnerProfile({
        displayName,
        photoUrl: photoUrl.trim() || undefined,
        age: parsedAge,
        homeCity,
        preferredDestinations: finalDestinations,
        travelInterests,
        preferredTravelStyle,
        budgetMin: parsedMin,
        budgetMax: parsedMax,
        currency,
        preferredStartDate: preferredStartDate || undefined,
        preferredEndDate: preferredEndDate || undefined,
        preferredGroupSize,
        languagesSpoken,
        shortBio,
        isDiscoverable,
      });
      if (!res.ok) {
        setErrorMsg(res.error || 'Could not save your partner profile.');
        return;
      }
      setSuccessMsg(
        isDiscoverable
          ? 'Travel Partner Profile saved and visible in partner discovery.'
          : 'Travel Partner Profile saved in hidden mode (not listed in discovery).',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    await deleteMyPartnerProfile();
    setConfirmDelete(false);
    setPreferredDestinations([]);
    setShortBio('');
    setSuccessMsg('Your Travel Partner Profile has been deleted.');
  };

  const safePreviewUrl = !photoBroken ? sanitizeProfilePhotoUrl(photoUrl) : '';

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              {myPartnerProfile ? 'Manage Your Travel Partner Profile' : 'Create Your Travel Partner Profile'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Share your destinations, travel dates, budget range, and interests. Private account fields (email, phone, dietary notes) are never exposed.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 px-3 py-1.5 rounded-lg">
              <ShieldCheck className="w-3.5 h-3.5" />
              {isCloudSynced ? 'Firestore Synced' : 'Demo Session'}
            </span>
          </div>
        </div>

        {/* Privacy & Visibility Switch */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
          <div className="flex items-start gap-3">
            {isDiscoverable ? (
              <Eye className="w-5 h-5 text-teal-600 shrink-0 mt-0.5" />
            ) : (
              <EyeOff className="w-5 h-5 text-slate-500 shrink-0 mt-0.5" />
            )}
            <div>
              <div className="text-sm font-semibold text-slate-900">
                {isDiscoverable ? 'Discoverable by Compatible Travelers' : 'Profile Hidden from Discovery'}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Only profiles marked discoverable appear in partner search results.
              </p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={isDiscoverable}
            onClick={() => setIsDiscoverable((prev) => !prev)}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              isDiscoverable
                ? 'bg-teal-600 text-white hover:bg-teal-700'
                : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
            }`}
          >
            {isDiscoverable ? 'Discoverable: ON' : 'Discoverable: OFF'}
          </button>
        </div>

        {/* Identity & Optional Photo */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
          <div className="md:col-span-2 flex flex-col items-center gap-2 pt-1">
            {safePreviewUrl ? (
              <img
                src={safePreviewUrl}
                alt={displayName || 'Traveler avatar'}
                onError={() => setPhotoBroken(true)}
                className="w-20 h-20 rounded-full object-cover border border-slate-200"
              />
            ) : (
              <div className="w-20 h-20 rounded-full bg-navy-900/10 border border-slate-200 flex items-center justify-center text-navy-900">
                <UserCircle2 className="w-10 h-10 text-slate-500" />
              </div>
            )}
            <span className="text-[11px] text-slate-500 text-center">Optional Photo</span>
          </div>

          <div className="md:col-span-10 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Display Name *
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g., Alex Rivera"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Home City *
              </label>
              <input
                type="text"
                value={homeCity}
                onChange={(e) => setHomeCity(e.target.value)}
                placeholder="e.g., Bengaluru, India"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Profile Photo URL (Optional, https://)
              </label>
              <input
                type="url"
                value={photoUrl}
                onChange={(e) => {
                  setPhotoUrl(e.target.value);
                  setPhotoBroken(false);
                }}
                placeholder="https://example.com/avatar.jpg"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Age (Optional, 18+)
              </label>
              <input
                type="number"
                min={18}
                max={110}
                value={age}
                onChange={(e) => setAge(e.target.value)}
                placeholder="e.g., 28"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 tabular-nums"
              />
            </div>
          </div>
        </div>

        {/* Preferred Destinations */}
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Preferred Destinations * (comma-separated or add one at a time)
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={destinationDraft}
              onChange={(e) => setDestinationDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addDestinationsFromDraft();
                }
              }}
              placeholder="e.g., Goa, India or Manali, Himachal"
              className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
            <button
              type="button"
              onClick={addDestinationsFromDraft}
              className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Destination
            </button>
          </div>
          {preferredDestinations.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-2.5">
              {preferredDestinations.map((dest) => (
                <span
                  key={dest}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200 text-xs font-medium text-slate-800"
                >
                  {dest}
                  <button
                    type="button"
                    aria-label={`Remove ${dest}`}
                    onClick={() =>
                      setPreferredDestinations((prev) => prev.filter((d) => d !== dest))
                    }
                    className="text-slate-500 hover:text-rose-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Travel Interests (All 13 options) */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="text-xs font-medium text-slate-700">
              Travel Interests * (select multiple)
            </label>
            <span className="text-xs text-slate-500 tabular-nums">
              {travelInterests.length} selected
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
            {PARTNER_INTEREST_OPTIONS.map((interest) => {
              const selected = travelInterests.includes(interest);
              return (
                <button
                  key={interest}
                  type="button"
                  onClick={() => toggleInterest(interest)}
                  className={`px-3 py-2 rounded-lg border text-xs font-medium text-left transition-colors ${
                    selected
                      ? 'bg-teal-50 border-teal-500 text-teal-900'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {interest}
                </button>
              );
            })}
          </div>
        </div>

        {/* Travel Style, Group Size, Budget, Dates */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Preferred Travel Style *
            </label>
            <select
              value={preferredTravelStyle}
              onChange={(e) => setPreferredTravelStyle(e.target.value as TravelStyle)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {PARTNER_TRAVEL_STYLES.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Preferred Group Size *
            </label>
            <select
              value={preferredGroupSize}
              onChange={(e) =>
                setPreferredGroupSize(e.target.value as PartnerPreferredGroupSize)
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {PARTNER_GROUP_SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Budget Currency
            </label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="INR">INR (₹)</option>
              <option value="USD">USD ($)</option>
              <option value="EUR">EUR (€)</option>
              <option value="GBP">GBP (£)</option>
              <option value="JPY">JPY (¥)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Min Budget ({currency}) *
            </label>
            <input
              type="number"
              min={0}
              value={budgetMin}
              onChange={(e) => setBudgetMin(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Max Budget ({currency}) *
            </label>
            <input
              type="number"
              min={1}
              value={budgetMax}
              onChange={(e) => setBudgetMax(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Start Date
              </label>
              <input
                type="date"
                value={preferredStartDate}
                onChange={(e) => setPreferredStartDate(e.target.value)}
                className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                End Date
              </label>
              <input
                type="date"
                value={preferredEndDate}
                onChange={(e) => setPreferredEndDate(e.target.value)}
                className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          </div>
        </div>

        {/* Languages Spoken */}
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-2">
            Languages Spoken *
          </label>
          <div className="flex flex-wrap gap-2 mb-2.5">
            {PARTNER_LANGUAGE_OPTIONS.map((lang) => {
              const active = languagesSpoken.includes(lang);
              return (
                <button
                  key={lang}
                  type="button"
                  onClick={() => toggleLanguage(lang)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                    active
                      ? 'bg-navy-900 border-navy-900 text-white'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {lang}
                </button>
              );
            })}
            {languagesSpoken
              .filter((l) => !PARTNER_LANGUAGE_OPTIONS.includes(l))
              .map((extraLang) => (
                <button
                  key={extraLang}
                  type="button"
                  onClick={() => toggleLanguage(extraLang)}
                  className="px-3 py-1.5 rounded-lg border bg-navy-900 border-navy-900 text-white text-xs font-medium inline-flex items-center gap-1"
                >
                  {extraLang}
                  <X className="w-3 h-3" />
                </button>
              ))}
          </div>
          <div className="flex gap-2 max-w-sm">
            <input
              type="text"
              value={customLanguageDraft}
              onChange={(e) => setCustomLanguageDraft(e.target.value)}
              placeholder="Add another language..."
              className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
            <button
              type="button"
              onClick={addCustomLanguage}
              className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              Add
            </button>
          </div>
        </div>

        {/* Short Introduction */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-xs font-medium text-slate-700">
              Short Introduction *
            </label>
            <span className="text-[11px] text-slate-400 tabular-nums">
              {shortBio.length}/600
            </span>
          </div>
          <textarea
            rows={3}
            maxLength={600}
            value={shortBio}
            onChange={(e) => setShortBio(e.target.value)}
            placeholder="Share your travel pace, preferred daytime activities, and what kind of travel companion dynamic works best for you..."
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
        </div>

        {errorMsg && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
            {errorMsg}
          </div>
        )}
        {successMsg && (
          <div className="p-3 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-900 flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
              {successMsg}
            </span>
            {onSavedNavigateDiscover && (
              <button
                type="button"
                onClick={onSavedNavigateDiscover}
                className="text-xs font-semibold underline text-teal-800 whitespace-nowrap"
              >
                Browse Matches
              </button>
            )}
          </div>
        )}

        {/* Footer Actions */}
        <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          {myPartnerProfile ? (
            confirmDelete ? (
              <div className="flex items-center gap-2">
                <span className="text-xs text-rose-700 font-medium">
                  Delete your partner profile permanently?
                </span>
                <button
                  type="button"
                  onClick={handleDelete}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium whitespace-nowrap"
                >
                  Confirm Delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-medium whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Profile
              </button>
            )
          ) : (
            <span className="text-xs text-slate-500">
              Complete required fields (*) to enable AI compatibility matching.
            </span>
          )}

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-navy-900 hover:bg-navy-800 disabled:opacity-60 text-white text-sm font-medium transition-colors whitespace-nowrap"
          >
            <Save className="w-4 h-4" />
            {saving
              ? 'Saving...'
              : myPartnerProfile
                ? 'Update Partner Profile'
                : 'Save Partner Profile'}
          </button>
        </div>
      </div>
    </form>
  );
}
