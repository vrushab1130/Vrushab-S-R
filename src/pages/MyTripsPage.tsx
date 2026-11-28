import { useState } from 'react';
import {
  Briefcase,
  Calendar,
  ChevronDown,
  ChevronUp,
  DownloadCloud,
  MapPin,
  Plane,
  Trash2,
} from 'lucide-react';
import { useTravel } from '../context/TravelContext';
import { DESTINATION_GUIDES } from '../data/travelData';
import { formatWholeCurrency } from '../utils/budget';
import { downloadItineraryPdf } from '../utils/pdfExport';

export function MyTripsPage() {
  const {
    trips,
    deleteTrip,
    toggleTripOfflineCache,
    savedDestinations,
    toggleSavedDestination,
    setSelectedDestinationSlug,
    openBookingWithTrip,
    navigate,
  } = useTravel();

  const [tab, setTab] = useState<'trips' | 'saved'>('trips');
  const [expandedTripId, setExpandedTripId] = useState<string | null>(trips[0]?.id || null);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setTab('trips')}
            className={`px-4 py-2 rounded-md text-xs font-semibold transition-colors ${
              tab === 'trips' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Planned Trips ({trips.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('saved')}
            className={`px-4 py-2 rounded-md text-xs font-semibold transition-colors ${
              tab === 'saved' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Saved Destinations ({savedDestinations.length})
          </button>
        </div>

        <button
          type="button"
          onClick={() => navigate('planner')}
          className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium transition-colors w-fit"
        >
          Plan New Trip
        </button>
      </div>

      {tab === 'trips' && (
        <div className="space-y-4">
          {trips.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
              <Briefcase className="w-8 h-8 text-slate-300 mx-auto mb-3" />
              <h3 className="font-display text-base font-bold text-slate-900 mb-1">
                No saved trips yet
              </h3>
              <p className="text-xs text-slate-500 mb-4">
                Generate a personalized itinerary in the AI Trip Planner to store it here.
              </p>
              <button
                type="button"
                onClick={() => navigate('planner')}
                className="px-4 py-2 rounded-lg bg-navy-900 text-white text-xs font-medium"
              >
                Open AI Trip Planner
              </button>
            </div>
          ) : (
            trips.map((trip) => {
              const isOpen = expandedTripId === trip.id;
              return (
                <article key={trip.id} className="bg-white border border-slate-200 rounded-xl p-6">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                      <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2 mb-1">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" />
                          {trip.startDate} to {trip.endDate}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{trip.travelers} travelers</span>
                        {trip.travelCategory && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{trip.travelCategory}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="font-mono font-semibold text-slate-700 tabular-nums">
                          {formatWholeCurrency(trip.budget, trip.currency)}
                        </span>
                      </div>
                      <h3 className="font-display text-lg font-bold text-slate-900">{trip.title}</h3>
                      <p className="text-xs text-slate-600 mt-0.5">
                        {trip.origin} to {trip.resolvedDestination || trip.destination}
                        {trip.endingLocation && trip.endingLocation !== trip.origin
                          ? ` → ${trip.endingLocation}`
                          : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openBookingWithTrip({ kind: 'trip', trip })}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold transition-colors"
                      >
                        <Plane className="w-3.5 h-3.5" />
                        Find Booking Options
                      </button>
                      {trip.budgetBreakdown && (
                        <button
                          type="button"
                          onClick={() =>
                            downloadItineraryPdf({
                              plan: {
                                title: trip.title,
                                resolvedOrigin: trip.origin,
                                resolvedDestination: trip.resolvedDestination || trip.destination,
                                resolvedEndingLocation: trip.endingLocation,
                                correctionNote: trip.correctionNote,
                                currency: trip.budgetBreakdown?.currency || trip.currency,
                                tripSummary: trip.tripSummary || '',
                                destinationOverview: trip.destinationOverview || '',
                                accommodationSummary: trip.accommodationSummary || '',
                                transportSummary: trip.transportSummary || '',
                                transportationRecommendations:
                                  trip.transportationRecommendations || [],
                                accommodationSuggestions: trip.accommodationSuggestions || [],
                                travelTips: trip.travelTips || [],
                                budgetBreakdown: trip.budgetBreakdown!,
                                days: trip.days,
                              },
                              origin: trip.origin,
                              destination: trip.resolvedDestination || trip.destination,
                              endingLocation: trip.endingLocation,
                              startDate: trip.startDate,
                              endDate: trip.endDate,
                              travelers: trip.travelers,
                              travelCategory: trip.travelCategory || 'Adventure',
                              transportationPreference:
                                trip.transportationPreference || 'Mixed / Best Value',
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium transition-colors"
                        >
                          PDF
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => toggleTripOfflineCache(trip.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                          trip.isOfflineCached
                            ? 'bg-teal-50 border-teal-200 text-teal-800'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <DownloadCloud className="w-3.5 h-3.5" />
                        {trip.isOfflineCached ? 'Offline Cached' : 'Cache Offline'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setExpandedTripId(isOpen ? null : trip.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium"
                      >
                        {isOpen ? (
                          <>
                            Hide Days <ChevronUp className="w-3.5 h-3.5" />
                          </>
                        ) : (
                          <>
                            View Days ({trip.days.length}) <ChevronDown className="w-3.5 h-3.5" />
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete trip ${trip.title}`}
                        onClick={() => deleteTrip(trip.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="mt-5 pt-5 border-t border-slate-100 space-y-4">
                      {trip.tripSummary && (
                        <p className="text-xs text-slate-600 leading-relaxed">{trip.tripSummary}</p>
                      )}

                      {trip.budgetBreakdown && (() => {
                        const bCurrency = trip.budgetBreakdown.currency || trip.currency;
                        const totalEst =
                          trip.budgetBreakdown.totalEstimatedCost ??
                          trip.budgetBreakdown.totalEstimatedCostInr ??
                          0;
                        const perPersonEst =
                          trip.budgetBreakdown.perPersonEstimated ??
                          trip.budgetBreakdown.perPersonEstimatedInr ??
                          0;
                        return (
                          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-100 text-xs flex flex-wrap items-center gap-x-5 gap-y-1.5">
                            <span>
                              Total Est.:{' '}
                              <strong className="font-mono text-navy-900 tabular-nums">
                                {formatWholeCurrency(totalEst, bCurrency)}
                              </strong>
                            </span>
                            <span>
                              Per Traveler:{' '}
                              <strong className="font-mono text-teal-700 tabular-nums">
                                {formatWholeCurrency(perPersonEst, bCurrency)}
                              </strong>
                            </span>
                            <span>
                              Utilization:{' '}
                              <strong className="font-mono text-slate-900 tabular-nums">
                                {trip.budgetBreakdown.utilizationPercent}%
                              </strong>
                            </span>
                            <span className="text-slate-500">(AI {bCurrency} estimates)</span>
                          </div>
                        );
                      })()}

                      {(trip.accommodationSummary || trip.transportSummary) && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                          {trip.accommodationSummary && (
                            <div className="p-3 rounded-lg bg-slate-50">
                              <strong className="text-slate-900">Accommodation:</strong>{' '}
                              <span className="text-slate-600">{trip.accommodationSummary}</span>
                            </div>
                          )}
                          {trip.transportSummary && (
                            <div className="p-3 rounded-lg bg-slate-50">
                              <strong className="text-slate-900">Transport:</strong>{' '}
                              <span className="text-slate-600">{trip.transportSummary}</span>
                            </div>
                          )}
                        </div>
                      )}

                      <div className="space-y-3">
                        {trip.days.map((day) => (
                          <div key={day.dayNumber} className="p-4 rounded-lg border border-slate-200">
                            <div className="flex items-center justify-between text-xs font-bold text-slate-900 mb-2">
                              <span>
                                Day {day.dayNumber}: {day.title}
                              </span>
                              <span className="font-mono text-teal-700 tabular-nums">
                                {formatWholeCurrency(day.dayCostEstimate || 0, trip.currency)}
                              </span>
                            </div>
                            <ul className="space-y-1.5 text-xs text-slate-600">
                              {day.activities.map((act, idx) => (
                                <li key={idx}>
                                  <span className="font-mono text-slate-800">{act.time}</span> —{' '}
                                  <strong className="text-slate-800">{act.title}</strong>:{' '}
                                  {act.description}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      )}

      {tab === 'saved' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {savedDestinations.length === 0 ? (
            <div className="md:col-span-2 bg-white border border-slate-200 rounded-xl p-10 text-center">
              <MapPin className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-sm text-slate-600 mb-3">No destinations bookmarked yet.</p>
              <button
                type="button"
                onClick={() => navigate('guide')}
                className="px-4 py-2 rounded-lg bg-navy-900 text-white text-xs font-medium"
              >
                Browse Tourist Guide
              </button>
            </div>
          ) : (
            savedDestinations.map((dest) => {
              const guideMatch = DESTINATION_GUIDES.find((g) => g.slug === dest.destinationSlug);
              return (
                <div key={dest.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
                  <div>
                    <div className="text-xs text-slate-500 mb-1">{dest.country}</div>
                    <h3 className="font-display text-lg font-bold text-slate-900 mb-1">
                      {dest.name}
                    </h3>
                    <p className="text-xs text-slate-600 mb-4">
                      {dest.notes || guideMatch?.tagline || 'Saved destination'}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDestinationSlug(dest.destinationSlug);
                        navigate('guide');
                      }}
                      className="text-xs font-semibold text-teal-700 hover:text-teal-800"
                    >
                      Open Map & Guide
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleSavedDestination(dest.destinationSlug, dest.name, dest.country)}
                      className="text-xs text-rose-600 hover:text-rose-700 font-medium"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
