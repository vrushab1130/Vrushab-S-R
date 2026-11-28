import React, { useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  BookmarkCheck,
  CalendarPlus,
  Check,
  Clock,
  Compass,
  Copy,
  ExternalLink,
  Loader2,
  MapPin,
  MessageSquare,
  Navigation,
  Send,
  Sparkles,
  Star,
} from 'lucide-react';
import type { DiscoveredPlace } from '../../types/travel';
import {
  PLACE_AI_QUESTIONS,
  formatDistanceLabel,
  getCategoryConfig,
} from '../../utils/maps';

interface PlaceDetailsDrawerProps {
  place: DiscoveredPlace | null;
  destinationLabel: string;
  isSaved: boolean;
  aiLoading: boolean;
  aiError: string;
  aiResponse: {
    question: string;
    reply: string;
    liveInfoNotice?: string;
  } | null;
  onSavePlace: (place: DiscoveredPlace) => void;
  onAddToItinerary: (place: DiscoveredPlace) => void;
  onPlanTripHere: (destination: string) => void;
  onGetDirections: (place: DiscoveredPlace) => void;
  onAskAiQuestion: (place: DiscoveredPlace, question: string) => void;
  onOpenFullAssistant: (place: DiscoveredPlace, question: string) => void;
}

export function PlaceDetailsDrawer({
  place,
  destinationLabel,
  isSaved,
  aiLoading,
  aiError,
  aiResponse,
  onSavePlace,
  onAddToItinerary,
  onPlanTripHere,
  onGetDirections,
  onAskAiQuestion,
  onOpenFullAssistant,
}: PlaceDetailsDrawerProps) {
  const [customQuestion, setCustomQuestion] = useState('');
  const [copiedAi, setCopiedAi] = useState(false);
  const [showHours, setShowHours] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  React.useEffect(() => {
    setImgFailed(false);
  }, [place?.id, place?.photoUrl]);

  if (!place) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 text-center space-y-2">
        <MapPin className="w-7 h-7 text-slate-400 mx-auto" />
        <h3 className="font-display text-base font-bold text-slate-900">
          Select any marker or place result
        </h3>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          Click a pin on the map or choose a place from the search results to view verified Google Maps details, opening hours, directions, and Gemini AI attraction insights.
        </p>
      </div>
    );
  }

  const catConfig = getCategoryConfig(place.categoryKey);
  const distText = formatDistanceLabel(place.distanceMeters);

  const handleCopyAi = async () => {
    if (!aiResponse?.reply) return;
    try {
      await navigator.clipboard.writeText(aiResponse.reply);
      setCopiedAi(true);
      setTimeout(() => setCopiedAi(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = customQuestion.trim();
    if (!q || aiLoading) return;
    onAskAiQuestion(place, q);
    setCustomQuestion('');
  };

  return (
    <div
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
      data-testid="selected-place-details"
    >
      {/* Top Verified Google Maps Header */}
      <div className="grid grid-cols-1 md:grid-cols-12 border-b border-slate-200">
        <div className="md:col-span-5 h-52 md:h-auto min-h-[210px] bg-slate-100 relative overflow-hidden">
          {place.photoUrl && !imgFailed ? (
            <img
              src={place.photoUrl}
              alt={place.name}
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
              loading="lazy"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-slate-100 text-slate-500">
              <MapPin className="w-8 h-8 text-slate-400 mb-2" />
              <span className="text-xs font-medium text-slate-600">
                No Google Maps photo returned
              </span>
            </div>
          )}
          <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5">
            <span
              className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold shadow-xs ${catConfig.badgeClass}`}
            >
              {place.categoryLabel}
            </span>
          </div>
        </div>

        <div className="md:col-span-7 p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                <MapPin className="w-3.5 h-3.5 text-teal-600" />
                {place.source === 'google_places'
                  ? 'Verified Google Maps Place Data'
                  : 'Demonstration Sample Entry'}
              </span>
              {distText && (
                <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                  {distText} from center
                </span>
              )}
            </div>

            <h3 className="font-display text-xl font-bold text-slate-900 leading-snug">
              {place.name}
            </h3>

            <p className="text-xs text-slate-600 leading-relaxed">{place.formattedAddress}</p>

            {/* Verified Rating & Hours Row */}
            <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
              {typeof place.rating === 'number' ? (
                <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
                  <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                  <span className="tabular-nums">{place.rating.toFixed(1)}</span>
                  {typeof place.userRatingCount === 'number' && (
                    <span className="font-normal text-amber-800">
                      ({place.userRatingCount.toLocaleString()} reviews)
                    </span>
                  )}
                </div>
              ) : (
                <span className="text-slate-500">Rating: Not listed</span>
              )}

              {typeof place.isOpenNow === 'boolean' && (
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border font-medium ${
                    place.isOpenNow
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  {place.isOpenNow ? 'Open now' : 'Closed now'}
                </span>
              )}

              {place.weekdayDescriptions && place.weekdayDescriptions.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowHours((prev) => !prev)}
                  className="text-teal-700 hover:text-teal-800 font-medium underline underline-offset-2"
                >
                  {showHours ? 'Hide hours' : 'Opening hours'}
                </button>
              )}
            </div>

            {showHours && place.weekdayDescriptions && (
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-700 grid grid-cols-1 sm:grid-cols-2 gap-1">
                {place.weekdayDescriptions.map((line) => (
                  <div key={line}>{line}</div>
                ))}
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => onGetDirections(place)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-xs font-medium transition-colors"
            >
              <Navigation className="w-3.5 h-3.5" />
              Get Directions
            </button>
            <button
              type="button"
              onClick={() => onAddToItinerary(place)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium transition-colors"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              Add to Itinerary
            </button>
            <button
              type="button"
              onClick={() => onSavePlace(place)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-colors ${
                isSaved
                  ? 'bg-teal-50 border-teal-300 text-teal-800'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {isSaved ? (
                <BookmarkCheck className="w-3.5 h-3.5 text-teal-700" />
              ) : (
                <Bookmark className="w-3.5 h-3.5" />
              )}
              {isSaved ? 'Saved' : 'Save Place'}
            </button>
            <button
              type="button"
              onClick={() => onPlanTripHere(destinationLabel)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium transition-colors"
            >
              <Compass className="w-3.5 h-3.5 text-teal-600" />
              Plan Trip Here
            </button>
            {place.googleMapsUri && (
              <a
                href={place.googleMapsUri}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors"
              >
                Open Maps
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        </div>
      </div>

      {/* Gemini AI Tourist Guide Integration for Selected Place */}
      <div className="p-5 bg-slate-50/70 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-teal-600 text-white flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h4 className="font-display text-sm font-bold text-slate-900">
                Ask AI Tourist Guide about {place.name}
              </h4>
              <p className="text-[11px] text-slate-500">
                AI-Generated Travel Guide (Gemini) — kept separate from verified Google Maps facts above.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              onOpenFullAssistant(
                place,
                aiResponse?.question || `Tell me about ${place.name} in ${destinationLabel}.`,
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:border-teal-400 text-xs font-medium text-slate-700 transition-colors"
          >
            <MessageSquare className="w-3.5 h-3.5 text-teal-600" />
            Open Full AI Assistant
          </button>
        </div>

        {/* 5 One-Click Quick Prompts */}
        <div className="flex flex-wrap gap-2">
          {PLACE_AI_QUESTIONS.map((item) => (
            <button
              key={item.key}
              type="button"
              disabled={aiLoading}
              onClick={() => onAskAiQuestion(place, item.question)}
              className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-teal-500 hover:bg-teal-50/50 text-xs font-medium text-slate-700 transition-colors disabled:opacity-50"
            >
              {item.question}
            </button>
          ))}
        </div>

        {/* Custom Question Input */}
        <form onSubmit={handleCustomSubmit} className="flex items-center gap-2">
          <input
            type="text"
            value={customQuestion}
            onChange={(e) => setCustomQuestion(e.target.value)}
            placeholder={`Ask anything else about ${place.name}...`}
            aria-label={`Ask AI about ${place.name}`}
            className="flex-1 min-w-0 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
          <button
            type="submit"
            disabled={aiLoading || !customQuestion.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium transition-colors disabled:opacity-50 shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            Ask AI
          </button>
        </form>

        {/* Loading / Error / AI Answer */}
        {aiLoading && (
          <div className="p-4 rounded-xl bg-white border border-slate-200 flex items-center gap-2.5 text-xs text-slate-600">
            <Loader2 className="w-4 h-4 text-teal-600 animate-spin shrink-0" />
            <span>Generating local guide insights for {place.name}...</span>
          </div>
        )}

        {aiError && !aiLoading && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{aiError}</span>
          </div>
        )}

        {aiResponse && !aiLoading && (
          <div
            className="p-4 rounded-xl bg-white border border-teal-200 space-y-2.5"
            data-testid="place-ai-response"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-teal-800">
                AI Guide Answer · “{aiResponse.question}”
              </span>
              <button
                type="button"
                onClick={handleCopyAi}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-900"
              >
                {copiedAi ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-teal-600" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>
            <p className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line">
              {aiResponse.reply}
            </p>
            {aiResponse.liveInfoNotice && (
              <p className="text-[11px] text-slate-500 border-t border-slate-100 pt-2">
                {aiResponse.liveInfoNotice}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
