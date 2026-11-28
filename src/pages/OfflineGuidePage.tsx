import { Download, DownloadCloud, Printer, Volume2 } from 'lucide-react';
import { useTravel } from '../context/TravelContext';
import { DESTINATION_GUIDES } from '../data/travelData';
import { formatCurrency } from '../utils/budget';

export function OfflineGuidePage() {
  const { trips, toggleTripOfflineCache, selectedDestinationSlug, setSelectedDestinationSlug } =
    useTravel();

  const cachedTrips = trips.filter((t) => t.isOfflineCached);
  const guide =
    DESTINATION_GUIDES.find((d) => d.slug === selectedDestinationSlug) || DESTINATION_GUIDES[0];

  const downloadOfflinePack = () => {
    const bundle = {
      exportedAt: new Date().toISOString(),
      destinationGuide: guide,
      cachedTrips,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `travelguru-offline-${guide.slug}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">
            Offline Travel Vault
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Itineraries and phrasebooks cached here persist locally in your browser and can be exported as JSON or printed.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={downloadOfflinePack}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-xs font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            Export Offline JSON
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Pack
          </button>
        </div>
      </div>

      {/* Cached Trips */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-base font-bold text-slate-900">
            Cached Trip Itineraries ({cachedTrips.length})
          </h3>
        </div>

        {trips.length === 0 ? (
          <p className="text-xs text-slate-500">No trips created yet.</p>
        ) : (
          <div className="space-y-4">
            {trips.map((trip) => (
              <div
                key={trip.id}
                className={`p-4 rounded-xl border ${
                  trip.isOfflineCached
                    ? 'bg-teal-50/40 border-teal-200'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-2">
                  <div>
                    <div className="text-xs text-slate-500">
                      {trip.destination} · {trip.startDate} to {trip.endDate} ·{' '}
                      <span className="font-mono tabular-nums">
                        {formatCurrency(trip.budget, trip.currency)}
                      </span>
                    </div>
                    <h4 className="font-display text-base font-bold text-slate-900">{trip.title}</h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleTripOfflineCache(trip.id)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors shrink-0 ${
                      trip.isOfflineCached
                        ? 'bg-teal-600 text-white hover:bg-teal-700'
                        : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <DownloadCloud className="w-3.5 h-3.5" />
                    {trip.isOfflineCached ? 'Cached Offline (Remove)' : 'Cache for Offline'}
                  </button>
                </div>

                {trip.isOfflineCached && trip.days.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-teal-200/60 space-y-2 text-xs text-slate-700">
                    {trip.days.map((d) => (
                      <div key={d.dayNumber}>
                        <span className="font-semibold text-slate-900">
                          Day {d.dayNumber} — {d.title}:
                        </span>{' '}
                        {d.activities.map((a) => `${a.time} ${a.title}`).join(' · ')}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Essential Offline Destination Cheat Sheet */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="font-display text-base font-bold text-slate-900">
            Destination Offline Phrasebook & Essentials
          </h3>
          <select
            value={selectedDestinationSlug}
            onChange={(e) => setSelectedDestinationSlug(e.target.value)}
            aria-label="Select destination cheat sheet"
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            {DESTINATION_GUIDES.map((d) => (
              <option key={d.slug} value={d.slug}>
                {d.name}, {d.country}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <div className="text-xs font-semibold text-slate-700 mb-3 flex items-center gap-1.5">
              <Volume2 className="w-4 h-4 text-teal-600" />
              Essential Phrases ({guide.languageLocal})
            </div>
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {guide.essentialPhrases.map((p) => (
                <div key={p.phrase} className="p-3 flex items-center justify-between gap-3 text-xs">
                  <span className="font-semibold text-slate-900">{p.phrase}</span>
                  <span className="text-slate-600">{p.meaning}</span>
                </div>
              ))}
            </div>
          </div>

          <div>
            <div className="text-xs font-semibold text-slate-700 mb-3">
              Emergency Hotlines & Currency ({guide.currencyLocal})
            </div>
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-xs">
              <div>
                Police: <span className="font-mono font-bold">{guide.emergencyNumbers.police}</span>
              </div>
              <div>
                Medical:{' '}
                <span className="font-mono font-bold">{guide.emergencyNumbers.ambulance}</span>
              </div>
              <div>
                Fire: <span className="font-mono font-bold">{guide.emergencyNumbers.fire}</span>
              </div>
              <div>
                Visitor Help:{' '}
                <span className="font-mono font-bold">{guide.emergencyNumbers.general}</span>
              </div>
              <div className="pt-2 border-t border-slate-200 text-slate-600">
                Best Travel Season: {guide.bestSeason}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
