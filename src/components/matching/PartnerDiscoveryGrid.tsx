import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Calendar,
  Check,
  DollarSign,
  Filter,
  Loader2,
  MapPin,
  MessageSquare,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  UserCircle2,
  X,
} from 'lucide-react';
import { useTravel } from '../../context/TravelContext';
import type {
  PartnerCompatibilityBreakdown,
  TravelPartnerProfile,
  TravelStyle,
} from '../../types/travel';
import { buildCanonicalConnectionId, buildCanonicalThreadId } from '../../utils/partnerMatching';
import {
  filterAndSortPartnerProfiles,
  getCommunitySamplePartnerProfiles,
  PARTNER_INTEREST_OPTIONS,
  PARTNER_REPORT_REASONS,
  PARTNER_TRAVEL_STYLES,
  sanitizeProfilePhotoUrl,
} from '../../utils/partnerMatching';
import { sanitizeFirestoreId } from '../../utils/validation';

export function PartnerDiscoveryGrid({
  onOpenProfileEditor,
  onOpenChatThread,
}: {
  onOpenProfileEditor: () => void;
  onOpenChatThread: (threadId: string) => void;
}) {
  const {
    user,
    myPartnerProfile,
    discoverablePartners,
    partnerConnections,
    blockedPartnerUids,
    sendPartnerConnectionRequest,
    cancelPartnerConnectionRequest,
    blockOrReportPartner,
    setActivePartnerThreadId,
  } = useTravel();

  const currentUid = sanitizeFirestoreId(user?.uid || 'demo_user');

  const [destinationQuery, setDestinationQuery] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [maxBudgetUsd, setMaxBudgetUsd] = useState('');
  const [selectedInterests, setSelectedInterests] = useState<string[]>([]);
  const [travelStyle, setTravelStyle] = useState<'all' | TravelStyle>('all');
  const [sortBy, setSortBy] = useState<'compatibility' | 'recent' | 'budget_low'>('compatibility');
  const [showSamplePreview, setShowSamplePreview] = useState(!user);

  const [aiBreakdownsByUserId, setAiBreakdownsByUserId] = useState<
    Record<string, PartnerCompatibilityBreakdown>
  >({});
  const [loadingAiUserId, setLoadingAiUserId] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const [requestingUserId, setRequestingUserId] = useState<string | null>(null);
  const [introDraft, setIntroDraft] = useState('');
  const [actionFeedback, setActionFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [safetyModalTarget, setSafetyModalTarget] = useState<TravelPartnerProfile | null>(null);
  const [safetyMode, setSafetyMode] = useState<'block' | 'report'>('report');
  const [safetyReason, setSafetyReason] = useState(PARTNER_REPORT_REASONS[0]);
  const [safetyDetails, setSafetyDetails] = useState('');
  const [brokenPhotos, setBrokenPhotos] = useState<Record<string, boolean>>({});

  const combinedProfiles = useMemo(() => {
    if (!user) {
      return discoverablePartners;
    }
    if (!showSamplePreview) {
      return discoverablePartners;
    }
    const existingIds = new Set(discoverablePartners.map((p) => p.userId));
    const samples = getCommunitySamplePartnerProfiles().filter((s) => !existingIds.has(s.userId));
    return [...discoverablePartners, ...samples];
  }, [user, discoverablePartners, showSamplePreview]);

  const results = useMemo(() => {
    const parsedMax = maxBudgetUsd.trim() ? Number(maxBudgetUsd) : null;
    return filterAndSortPartnerProfiles({
      profiles: combinedProfiles,
      currentUserId: currentUid,
      blockedUserIds: blockedPartnerUids,
      viewerProfile: myPartnerProfile,
      aiBreakdownsByUserId,
      filters: {
        destinationQuery,
        startDate,
        endDate,
        maxBudgetUsd: parsedMax && Number.isFinite(parsedMax) && parsedMax > 0 ? parsedMax : null,
        interests: selectedInterests,
        travelStyle,
        sortBy,
      },
    });
  }, [
    combinedProfiles,
    currentUid,
    blockedPartnerUids,
    myPartnerProfile,
    aiBreakdownsByUserId,
    destinationQuery,
    startDate,
    endDate,
    maxBudgetUsd,
    selectedInterests,
    travelStyle,
    sortBy,
  ]);

  const toggleInterestFilter = (interest: string) => {
    setSelectedInterests((prev) =>
      prev.includes(interest) ? prev.filter((i) => i !== interest) : [...prev, interest],
    );
  };

  const runAiCompatibility = async (target: TravelPartnerProfile) => {
    if (loadingAiUserId) return;
    if (!myPartnerProfile) {
      setAiError('Create and save your Travel Partner Profile first so AI can compare preferences.');
      return;
    }
    setAiError(null);
    setLoadingAiUserId(target.userId);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (user) {
        const token = await user.getIdToken();
        headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch('/api/ai/partner-match', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          viewerProfile: myPartnerProfile,
          targetProfile: target,
        }),
      });
      const data = (await res.json()) as {
        breakdown?: PartnerCompatibilityBreakdown;
        error?: string;
      };
      if (!res.ok || !data.breakdown) {
        setAiError(data.error || 'AI compatibility scoring is currently unavailable.');
        return;
      }
      setAiBreakdownsByUserId((prev) => ({
        ...prev,
        [target.userId]: data.breakdown!,
      }));
    } catch {
      setAiError('Network error while running AI compatibility analysis.');
    } finally {
      setLoadingAiUserId(null);
    }
  };

  const handleSendRequest = async (target: TravelPartnerProfile) => {
    setActionFeedback(null);
    const res = await sendPartnerConnectionRequest(
      target,
      destinationQuery.trim() || target.preferredDestinations[0] || 'Shared Trip',
      introDraft,
    );
    if (!res.ok) {
      setActionFeedback({ type: 'error', text: res.error || 'Could not send travel request.' });
      return;
    }
    setRequestingUserId(null);
    setIntroDraft('');
    setActionFeedback({
      type: 'success',
      text: `Travel connection request sent to ${target.displayName}.`,
    });
  };

  const handleSafetySubmit = async () => {
    if (!safetyModalTarget) return;
    await blockOrReportPartner({
      targetUid: safetyModalTarget.userId,
      targetName: safetyModalTarget.displayName,
      actionType: safetyMode,
      reason: safetyReason,
      details: safetyDetails,
    });
    setActionFeedback({
      type: 'success',
      text:
        safetyMode === 'block'
          ? `${safetyModalTarget.displayName} has been blocked and removed from discovery.`
          : `Safety report submitted for ${safetyModalTarget.displayName}.`,
    });
    setSafetyModalTarget(null);
    setSafetyDetails('');
  };

  return (
    <div className="space-y-6">
      {!myPartnerProfile && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">Create your Travel Partner Profile</span> to unlock AI
              compatibility scores and make your own travel plans discoverable.
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenProfileEditor}
            className="px-4 py-2 rounded-lg bg-amber-900 hover:bg-amber-800 text-white text-xs font-medium whitespace-nowrap shrink-0"
          >
            Create Profile
          </button>
        </div>
      )}

      {/* Search & Filter Panel */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-teal-600" />
            <h2 className="font-display text-base font-bold text-slate-900">
              Discover Compatible Travel Partners
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {user && (
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showSamplePreview}
                  onChange={(e) => setShowSamplePreview(e.target.checked)}
                  className="rounded border-slate-300 text-teal-600"
                />
                Include unverified demo profiles
              </label>
            )}
            <span className="text-xs text-slate-500 tabular-nums">
              {results.length} partner{results.length === 1 ? '' : 's'} found
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-4 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={destinationQuery}
              onChange={(e) => setDestinationQuery(e.target.value)}
              placeholder="Destination, city, or name..."
              aria-label="Filter by destination or traveler name"
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>

          <div className="lg:col-span-2">
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              aria-label="Travel start date filter"
              className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>

          <div className="lg:col-span-2">
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              aria-label="Travel end date filter"
              className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>

          <div className="lg:col-span-2">
            <input
              type="number"
              min={0}
              value={maxBudgetUsd}
              onChange={(e) => setMaxBudgetUsd(e.target.value)}
              placeholder="Max USD budget"
              aria-label="Maximum budget in USD"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg tabular-nums"
            />
          </div>

          <div className="lg:col-span-2">
            <select
              value={travelStyle}
              onChange={(e) => setTravelStyle(e.target.value as 'all' | TravelStyle)}
              aria-label="Filter by travel style"
              className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="all">All Styles</option>
              {PARTNER_TRAVEL_STYLES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Interest Multi-Select + Sort */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap gap-1.5">
            {PARTNER_INTEREST_OPTIONS.map((interest) => {
              const active = selectedInterests.includes(interest);
              return (
                <button
                  key={interest}
                  type="button"
                  onClick={() => toggleInterestFilter(interest)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${
                    active
                      ? 'bg-teal-600 border-teal-600 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {interest}
                </button>
              );
            })}
            {selectedInterests.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedInterests([])}
                className="px-2.5 py-1 rounded-md text-xs font-medium text-slate-500 hover:text-slate-800 underline"
              >
                Clear interests
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs text-slate-500">Sort by:</span>
            <select
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as 'compatibility' | 'recent' | 'budget_low')
              }
              aria-label="Sort partner results"
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-medium"
            >
              <option value="compatibility">Compatibility Score</option>
              <option value="recent">Recently Updated</option>
              <option value="budget_low">Lowest Budget</option>
            </select>
          </div>
        </div>
      </div>

      {aiError && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center justify-between gap-3">
          <span>{aiError}</span>
          <button type="button" onClick={() => setAiError(null)} className="text-rose-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {actionFeedback && (
        <div
          className={`p-3 rounded-lg border text-xs flex items-center justify-between gap-3 ${
            actionFeedback.type === 'success'
              ? 'bg-teal-50 border-teal-200 text-teal-900'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span>{actionFeedback.text}</span>
          <button type="button" onClick={() => setActionFeedback(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Safety Block / Report Panel */}
      {safetyModalTarget && (
        <div className="bg-white border border-rose-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <ShieldAlert className="w-4 h-4 text-rose-600" />
              Safety Action for {safetyModalTarget.displayName}
            </div>
            <button
              type="button"
              onClick={() => setSafetyModalTarget(null)}
              className="text-slate-500 hover:text-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setSafetyMode('report')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                safetyMode === 'report'
                  ? 'bg-rose-600 border-rose-600 text-white'
                  : 'bg-white border-slate-300 text-slate-700'
              }`}
            >
              Report Profile
            </button>
            <button
              type="button"
              onClick={() => setSafetyMode('block')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                safetyMode === 'block'
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : 'bg-white border-slate-300 text-slate-700'
              }`}
            >
              Block Traveler
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Reason</label>
              <select
                value={safetyReason}
                onChange={(e) => setSafetyReason(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {PARTNER_REPORT_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Additional Notes (Optional)
              </label>
              <input
                type="text"
                value={safetyDetails}
                onChange={(e) => setSafetyDetails(e.target.value)}
                placeholder="Brief details..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setSafetyModalTarget(null)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSafetySubmit}
              className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium"
            >
              {safetyMode === 'block' ? 'Confirm Block' : 'Submit Safety Report'}
            </button>
          </div>
        </div>
      )}

      {/* Results Grid */}
      {results.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <p className="text-sm font-medium text-slate-700">
            No discoverable travel partners match your current filters.
          </p>
          <p className="text-xs text-slate-500">
            {user && !showSamplePreview
              ? 'No other verified users have published a discoverable profile matching these filters yet. You can broaden your filters or enable unverified demo profiles above.'
              : 'Try broadening your destination, date range, budget, or interest filters.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {results.map(({ profile, match }) => {
            const canonicalId = buildCanonicalConnectionId(currentUid, profile.userId);
            const conn = partnerConnections.find((c) => c.id === canonicalId);
            const isSentPending = conn?.status === 'pending' && conn.senderUid === currentUid;
            const isReceivedPending =
              conn?.status === 'pending' && conn.recipientUid === currentUid;
            const isAccepted = conn?.status === 'accepted';
            const safePhoto = !brokenPhotos[profile.userId]
              ? sanitizeProfilePhotoUrl(profile.photoUrl)
              : '';
            const isLoadingAi = loadingAiUserId === profile.userId;

            return (
              <article
                key={profile.userId}
                className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-4"
              >
                <div className="space-y-4">
                  {/* Top Header */}
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-3 min-w-0">
                      {safePhoto ? (
                        <img
                          src={safePhoto}
                          alt={profile.displayName}
                          onError={() =>
                            setBrokenPhotos((prev) => ({ ...prev, [profile.userId]: true }))
                          }
                          className="w-12 h-12 rounded-full object-cover border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-600 shrink-0">
                          <UserCircle2 className="w-7 h-7" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-lg font-bold text-slate-900 truncate">
                            {profile.displayName}
                          </h3>
                          {!profile.isVerifiedProfile && (
                            <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                              Demo Sample
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {profile.homeCity}
                          {profile.age ? ` · Age ${profile.age}` : ''} · {profile.preferredTravelStyle}
                        </div>
                      </div>
                    </div>

                    {/* Compatibility Score Badge */}
                    <div className="text-right shrink-0">
                      <div className="text-[11px] font-medium text-slate-500">
                        {match.isAiGenerated ? 'AI Match Score' : 'Baseline Match'}
                      </div>
                      <div
                        className={`font-mono text-lg font-bold tabular-nums ${
                          match.compatibilityScore >= 75
                            ? 'text-teal-700'
                            : match.compatibilityScore >= 50
                              ? 'text-navy-900'
                              : 'text-slate-600'
                        }`}
                      >
                        {match.compatibilityScore}%
                      </div>
                    </div>
                  </div>

                  {/* Destinations, Dates & Budget */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-100 text-xs">
                    <div className="flex items-start gap-2">
                      <MapPin className="w-3.5 h-3.5 text-teal-600 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-semibold text-slate-900">
                          {profile.preferredDestinations.join(', ')}
                        </div>
                        <div className="text-slate-500 mt-0.5">{profile.preferredGroupSize}</div>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5 text-slate-700">
                        <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>
                          {profile.preferredStartDate && profile.preferredEndDate
                            ? `${profile.preferredStartDate} to ${profile.preferredEndDate}`
                            : 'Flexible dates'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 font-mono font-semibold text-slate-900 tabular-nums">
                        <DollarSign className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>
                          {profile.budgetMin.toLocaleString()}–{profile.budgetMax.toLocaleString()}{' '}
                          {profile.currency}
                        </span>
                      </div>
                    </div>
                  </div>

                  <p className="text-sm text-slate-600 leading-relaxed">{profile.shortBio}</p>

                  <div className="text-xs text-slate-600 space-y-1">
                    <div>
                      <span className="font-medium text-slate-800">Interests:</span>{' '}
                      {profile.travelInterests.join(' · ')}
                    </div>
                    <div>
                      <span className="font-medium text-slate-800">Languages:</span>{' '}
                      {profile.languagesSpoken.join(', ')}
                    </div>
                  </div>

                  {/* Compatibility Breakdown Box */}
                  <div className="p-3 rounded-lg border border-slate-200 bg-white space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        Compatibility Insights
                      </span>
                      <div className="flex items-center gap-2 text-[11px] text-slate-600">
                        <span>Budget: {match.budgetCompatibility}</span>
                        <span>·</span>
                        <span>Dates: {match.dateCompatibility}</span>
                      </div>
                    </div>
                    {match.matchingDestinations.length > 0 && (
                      <div className="text-teal-800">
                        Matching destinations: {match.matchingDestinations.join(', ')}
                      </div>
                    )}
                    {match.sharedInterests.length > 0 && (
                      <div className="text-slate-700">
                        Shared interests: {match.sharedInterests.join(', ')}
                      </div>
                    )}
                    <ul className="list-disc pl-4 text-slate-600 space-y-0.5">
                      {match.suggestedReasons.slice(0, 3).map((reason, idx) => (
                        <li key={idx}>{reason}</li>
                      ))}
                    </ul>
                    <div className="text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                      {match.verificationNotice}
                    </div>
                  </div>
                </div>

                {/* Inline Request Note Box */}
                {requestingUserId === profile.userId && (
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                    <label className="block text-xs font-medium text-slate-700">
                      Optional intro message for {profile.displayName}
                    </label>
                    <input
                      type="text"
                      value={introDraft}
                      onChange={(e) => setIntroDraft(e.target.value)}
                      placeholder="Hi! Our dates and interests align — want to plan together?"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setRequestingUserId(null);
                          setIntroDraft('');
                        }}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 bg-white"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSendRequest(profile)}
                        className="px-3.5 py-1.5 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-xs font-medium inline-flex items-center gap-1.5"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Confirm Request
                      </button>
                    </div>
                  </div>
                )}

                {/* Card Footer Actions */}
                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => runAiCompatibility(profile)}
                      disabled={isLoadingAi}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-60"
                    >
                      {isLoadingAi ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      {match.isAiGenerated ? 'Refresh AI Match' : 'AI Compatibility Match'}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setSafetyModalTarget(profile);
                        setSafetyMode('report');
                      }}
                      title="Block or report user"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-rose-700 hover:border-rose-200 text-xs font-medium whitespace-nowrap"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      Safety
                    </button>
                  </div>

                  {isAccepted ? (
                    <button
                      type="button"
                      onClick={() => {
                        const threadId = buildCanonicalThreadId(currentUid, profile.userId);
                        setActivePartnerThreadId(threadId);
                        onOpenChatThread(threadId);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium whitespace-nowrap"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      Accepted · Open Chat
                    </button>
                  ) : isSentPending ? (
                    <button
                      type="button"
                      onClick={() => cancelPartnerConnectionRequest(conn.id)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100 text-xs font-medium whitespace-nowrap"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Pending (Cancel)
                    </button>
                  ) : isReceivedPending ? (
                    <button
                      type="button"
                      onClick={() => onOpenChatThread('')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-50 border border-teal-200 text-teal-800 text-xs font-medium whitespace-nowrap"
                    >
                      Incoming Request · Review
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setRequestingUserId(profile.userId)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-xs font-medium whitespace-nowrap"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Send Travel Request
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
