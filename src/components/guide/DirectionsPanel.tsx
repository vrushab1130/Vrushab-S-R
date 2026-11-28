import React from 'react';
import {
  AlertCircle,
  Bike,
  Car,
  ChevronDown,
  ChevronUp,
  Clock,
  Footprints,
  Loader2,
  Navigation,
  Route,
  X,
} from 'lucide-react';
import type { ComputedRouteInfo, RouteTravelMode } from '../../types/travel';

interface DirectionsPanelProps {
  originText: string;
  destinationText: string;
  destinationCenterLabel: string;
  travelMode: RouteTravelMode;
  loading: boolean;
  error: string;
  routeInfo: ComputedRouteInfo | null;
  mapsReady: boolean;
  onOriginChange: (val: string) => void;
  onDestinationChange: (val: string) => void;
  onTravelModeChange: (mode: RouteTravelMode) => void;
  onUseCityCenterOrigin: () => void;
  onComputeDirections: () => void;
  onClearRoute: () => void;
}

const MODE_OPTIONS: {
  mode: RouteTravelMode;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { mode: 'DRIVING', label: 'Driving', icon: Car },
  { mode: 'WALKING', label: 'Walking', icon: Footprints },
  { mode: 'BICYCLING', label: 'Cycling', icon: Bike },
];

export function DirectionsPanel({
  originText,
  destinationText,
  destinationCenterLabel,
  travelMode,
  loading,
  error,
  routeInfo,
  mapsReady,
  onOriginChange,
  onDestinationChange,
  onTravelModeChange,
  onUseCityCenterOrigin,
  onComputeDirections,
  onClearRoute,
}: DirectionsPanelProps) {
  const [stepsExpanded, setStepsExpanded] = React.useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || !mapsReady) return;
    onComputeDirections();
  };

  return (
    <div
      className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
      data-testid="directions-panel"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-navy-900 text-white flex items-center justify-center">
            <Route className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">
              Route & Travel Directions
            </h3>
            <p className="text-[11px] text-slate-500">
              Powered by Google Maps Routes API — exact distance & travel time
            </p>
          </div>
        </div>
        {routeInfo && (
          <button
            type="button"
            onClick={onClearRoute}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-50"
          >
            <X className="w-3.5 h-3.5" />
            Clear
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <div className="flex items-center justify-between mb-1">
            <label htmlFor="route-origin-input" className="text-xs font-medium text-slate-700">
              Starting Point
            </label>
            <button
              type="button"
              onClick={onUseCityCenterOrigin}
              className="text-[11px] font-medium text-teal-700 hover:underline"
            >
              Use {destinationCenterLabel.split(',')[0]} Center
            </button>
          </div>
          <input
            id="route-origin-input"
            type="text"
            value={originText}
            onChange={(e) => onOriginChange(e.target.value)}
            placeholder={`e.g. ${destinationCenterLabel} or railway station`}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
        </div>

        <div>
          <label htmlFor="route-dest-input" className="block text-xs font-medium text-slate-700 mb-1">
            Destination / Attraction
          </label>
          <input
            id="route-dest-input"
            type="text"
            value={destinationText}
            onChange={(e) => onDestinationChange(e.target.value)}
            placeholder="Select a place on the map or enter destination"
            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-3 gap-2">
          {MODE_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = travelMode === opt.mode;
            return (
              <button
                key={opt.mode}
                type="button"
                onClick={() => onTravelModeChange(opt.mode)}
                className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg border text-xs font-medium transition-colors ${
                  active
                    ? 'bg-navy-900 border-navy-900 text-white'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {opt.label}
              </button>
            );
          })}
        </div>

        <button
          type="submit"
          disabled={loading || !mapsReady || !destinationText.trim()}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold transition-colors disabled:opacity-50"
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Computing Route...
            </>
          ) : (
            <>
              <Navigation className="w-3.5 h-3.5" />
              Get Directions
            </>
          )}
        </button>
      </form>

      {error && (
        <div
          role="alert"
          className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {routeInfo && (
        <div
          className="p-4 rounded-xl bg-teal-50/70 border border-teal-200 space-y-3"
          data-testid="computed-route-summary"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <span className="text-[11px] text-slate-500 block">Route Distance</span>
              <span className="font-mono text-base font-bold text-slate-900 tabular-nums">
                {routeInfo.distanceText}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 block">Estimated Time</span>
              <span className="inline-flex items-center gap-1 font-mono text-base font-bold text-teal-800 tabular-nums">
                <Clock className="w-4 h-4 text-teal-600" />
                {routeInfo.durationText}
              </span>
            </div>
          </div>

          <div className="text-[11px] text-slate-600">
            {routeInfo.travelMode} · {routeInfo.originLabel} → {routeInfo.destinationLabel}
          </div>

          {routeInfo.steps.length > 0 && (
            <div className="pt-2 border-t border-teal-200/70">
              <button
                type="button"
                onClick={() => setStepsExpanded((prev) => !prev)}
                className="w-full flex items-center justify-between text-xs font-semibold text-teal-900"
              >
                <span>Turn-by-Turn Steps ({routeInfo.steps.length})</span>
                {stepsExpanded ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </button>
              {stepsExpanded && (
                <ol className="mt-2 space-y-1.5 text-[11px] text-slate-700 max-h-48 overflow-y-auto pr-1">
                  {routeInfo.steps.map((step, idx) => (
                    <li key={`${idx}_${step.instruction.slice(0, 12)}`} className="flex gap-2">
                      <span className="font-mono text-teal-700 font-semibold">{idx + 1}.</span>
                      <span className="flex-1">{step.instruction}</span>
                      {step.distanceText && (
                        <span className="font-mono text-slate-500 shrink-0">
                          {step.distanceText}
                        </span>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
