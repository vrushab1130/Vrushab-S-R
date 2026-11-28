import React, { useState } from 'react';
import { Check, Cloud, HardDrive, MailCheck } from 'lucide-react';
import { useTravel } from '../context/TravelContext';
import { resendVerificationEmail } from '../services/firebase';
import type { CurrencyCode, TravelStyle } from '../types/travel';

export function ProfileSettingsPage() {
  const { user, userProfile, isCloudSynced, updateUserProfile, navigate, signOutSession } =
    useTravel();

  const [displayName, setDisplayName] = useState(userProfile.displayName);
  const [homeCity, setHomeCity] = useState(userProfile.homeCity || '');
  const [preferredCurrency, setPreferredCurrency] = useState<CurrencyCode>(
    userProfile.preferredCurrency,
  );
  const [travelStyle, setTravelStyle] = useState<TravelStyle>(userProfile.travelStyle);
  const [dietaryNotes, setDietaryNotes] = useState(userProfile.dietaryNotes || '');

  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState('');
  const [verifyFeedback, setVerifyFeedback] = useState('');
  const [verifySending, setVerifySending] = useState(false);

  const handleResendVerification = async () => {
    setVerifyFeedback('');
    setVerifySending(true);
    try {
      await resendVerificationEmail();
      setVerifyFeedback('Verification email sent. Check your inbox, verify, then reload.');
    } catch (err) {
      setVerifyFeedback(
        err instanceof Error ? err.message.replace('Firebase: ', '') : 'Unable to send email.',
      );
    } finally {
      setVerifySending(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSavedNotice(false);
    if (displayName.trim().length < 2) {
      setError('Display name must be at least 2 characters.');
      return;
    }
    setSaving(true);
    try {
      await updateUserProfile({
        displayName,
        homeCity,
        preferredCurrency,
        travelStyle,
        dietaryNotes,
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <form
        onSubmit={handleSave}
        className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
      >
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">
            Traveler Profile & Preferences
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Default currency, home city, and travel style automatically prefill the AI Trip Planner and Smart Budget Predictor.
          </p>
        </div>

        {error && (
          <div role="alert" className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
            {error}
          </div>
        )}

        {savedNotice && (
          <div className="p-3 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-900 flex items-center gap-2">
            <Check className="w-4 h-4 text-teal-600" />
            Preferences saved successfully.
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="prof-name" className="block text-xs font-medium text-slate-700 mb-1">
              Display Name
            </label>
            <input
              id="prof-name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>

          <div>
            <label htmlFor="prof-email" className="block text-xs font-medium text-slate-700 mb-1">
              Account Email
            </label>
            <input
              id="prof-email"
              type="email"
              disabled
              value={user?.email || userProfile.email}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 text-slate-500"
            />
          </div>

          <div>
            <label htmlFor="prof-home" className="block text-xs font-medium text-slate-700 mb-1">
              Home Departure City
            </label>
            <input
              id="prof-home"
              type="text"
              value={homeCity}
              onChange={(e) => setHomeCity(e.target.value)}
              placeholder="e.g., San Francisco, USA"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>

          <div>
            <label htmlFor="prof-curr" className="block text-xs font-medium text-slate-700 mb-1">
              Preferred Currency
            </label>
            <select
              id="prof-curr"
              value={preferredCurrency}
              onChange={(e) => setPreferredCurrency(e.target.value as CurrencyCode)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="USD">USD ($)</option>
              <option value="EUR">EUR (€)</option>
              <option value="INR">INR (₹)</option>
              <option value="JPY">JPY (¥)</option>
              <option value="GBP">GBP (£)</option>
            </select>
          </div>

          <div>
            <label htmlFor="prof-style" className="block text-xs font-medium text-slate-700 mb-1">
              Default Travel Style
            </label>
            <select
              id="prof-style"
              value={travelStyle}
              onChange={(e) => setTravelStyle(e.target.value as TravelStyle)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="balanced">Balanced Explorer</option>
              <option value="backpacker">Budget / Backpacker</option>
              <option value="cultural">Cultural & Culinary</option>
              <option value="adventure">Outdoor & Adventure</option>
              <option value="luxury">Comfort & Luxury</option>
            </select>
          </div>

          <div>
            <label htmlFor="prof-diet" className="block text-xs font-medium text-slate-700 mb-1">
              Dietary / Accessibility Notes
            </label>
            <input
              id="prof-diet"
              type="text"
              value={dietaryNotes}
              onChange={(e) => setDietaryNotes(e.target.value)}
              placeholder="e.g., Vegetarian, step-free transit"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-sm font-medium transition-colors disabled:opacity-60"
        >
          {saving ? 'Saving...' : 'Save Preferences'}
        </button>
      </form>

      {/* Account Sync Status */}
      <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          {isCloudSynced ? (
            <Cloud className="w-5 h-5 text-teal-600" />
          ) : (
            <HardDrive className="w-5 h-5 text-slate-500" />
          )}
          <h3 className="font-display text-base font-bold text-slate-900">
            Data Persistence
          </h3>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed">
          {isCloudSynced
            ? 'Your account is authenticated with Firebase. Trips, expense ledgers, and safety contacts sync directly to Cloud Firestore.'
            : user
              ? 'Email verification is required before Cloud Firestore sync is enabled. Verify your email address below.'
              : 'Currently running in Local Demo Session. Trips and expenses persist in browser storage; sign in with Google to sync across devices via Cloud Firestore.'}
        </p>

        {user && !user.emailVerified && (
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
              <MailCheck className="w-4 h-4 text-amber-700 shrink-0" />
              Verify Email for Cloud Sync
            </div>
            <button
              type="button"
              disabled={verifySending}
              onClick={handleResendVerification}
              className="w-full py-2 px-3 rounded-lg bg-amber-900 hover:bg-amber-800 text-white text-xs font-medium disabled:opacity-60"
            >
              {verifySending ? 'Sending...' : 'Send Verification Email'}
            </button>
            {verifyFeedback && (
              <p className="text-[11px] text-amber-900 leading-relaxed">{verifyFeedback}</p>
            )}
          </div>
        )}

        {user ? (
          <button
            type="button"
            onClick={signOutSession}
            className="w-full py-2.5 px-4 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-medium"
          >
            Sign Out
          </button>
        ) : (
          <button
            type="button"
            onClick={() => navigate('auth')}
            className="w-full py-2.5 px-4 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium"
          >
            Sign In / Link Google Account
          </button>
        )}
      </div>
    </div>
  );
}
