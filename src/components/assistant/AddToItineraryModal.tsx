import React, { useEffect, useState } from 'react';
import { CalendarPlus, CheckCircle2, MapPin, X } from 'lucide-react';
import type { ItineraryRecommendationDraft, Trip } from '../../types/travel';

interface AddToItineraryModalProps {
  open: boolean;
  draft: ItineraryRecommendationDraft | null;
  trips: Trip[];
  defaultTripId?: string;
  onClose: () => void;
  onConfirm: (
    tripId: string,
    dayNumber: number,
    slot: 'morning' | 'afternoon' | 'evening',
  ) => Promise<void>;
  onNavigatePlanner: () => void;
}

export function AddToItineraryModal({
  open,
  draft,
  trips,
  defaultTripId,
  onClose,
  onConfirm,
  onNavigatePlanner,
}: AddToItineraryModalProps) {
  const [selectedTripId, setSelectedTripId] = useState('');
  const [targetDayNumber, setTargetDayNumber] = useState(1);
  const [slot, setSlot] = useState<'morning' | 'afternoon' | 'evening'>('afternoon');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open || !draft) return;
    const preferred =
      (defaultTripId && trips.some((t) => t.id === defaultTripId) && defaultTripId) ||
      trips[0]?.id ||
      '';
    setSelectedTripId(preferred);
    setTargetDayNumber(draft.dayNumber || 1);
    setSlot(draft.suggestedTimeSlot || 'afternoon');
  }, [open, draft, trips, defaultTripId]);

  if (!open || !draft) return null;

  const selectedTrip = trips.find((t) => t.id === selectedTripId);
  const dayOptions = selectedTrip
    ? [
        ...selectedTrip.days.map((d) => ({
          dayNumber: d.dayNumber,
          label: `Day ${d.dayNumber}: ${d.title}`,
        })),
        {
          dayNumber: selectedTrip.days.length + 1,
          label: `Add Day ${selectedTrip.days.length + 1} to itinerary`,
        },
      ]
    : [{ dayNumber: 1, label: 'Day 1' }];

  const handleConfirm = async () => {
    if (!selectedTripId || submitting) return;
    setSubmitting(true);
    try {
      await onConfirm(selectedTripId, targetDayNumber, slot);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-itinerary-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5 shadow-xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <CalendarPlus className="w-5 h-5 text-teal-600 shrink-0" />
            <h3 id="add-itinerary-modal-title" className="font-display text-base font-bold text-slate-900">
              Confirm Itinerary Update
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close confirmation dialog"
            className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
          <div className="text-sm font-semibold text-slate-900">{draft.title}</div>
          <div className="flex items-center gap-1.5 text-xs text-slate-600">
            <MapPin className="w-3.5 h-3.5 text-teal-600 shrink-0" />
            <span>
              {draft.location} · {draft.category}
            </span>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">{draft.description}</p>
        </div>

        {trips.length === 0 ? (
          <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2">
            <p>You don’t have a saved trip yet. Generate and save a trip in the AI Trip Planner first.</p>
            <button
              type="button"
              onClick={() => {
                onClose();
                onNavigatePlanner();
              }}
              className="px-3 py-1.5 rounded-lg bg-teal-600 text-white font-medium hover:bg-teal-700"
            >
              Open AI Trip Planner
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div>
              <label htmlFor="modal-trip-select" className="block text-xs font-medium text-slate-700 mb-1">
                Target Saved Trip
              </label>
              <select
                id="modal-trip-select"
                value={selectedTripId}
                onChange={(e) => {
                  setSelectedTripId(e.target.value);
                  setTargetDayNumber(1);
                }}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {trips.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} ({t.destination})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="modal-day-select" className="block text-xs font-medium text-slate-700 mb-1">
                  Target Day
                </label>
                <select
                  id="modal-day-select"
                  value={targetDayNumber}
                  onChange={(e) => setTargetDayNumber(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {dayOptions.map((opt) => (
                    <option key={opt.dayNumber} value={opt.dayNumber}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="modal-slot-select" className="block text-xs font-medium text-slate-700 mb-1">
                  Time Slot
                </label>
                <select
                  id="modal-slot-select"
                  value={slot}
                  onChange={(e) =>
                    setSlot(e.target.value as 'morning' | 'afternoon' | 'evening')
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="morning">Morning</option>
                  <option value="afternoon">Afternoon</option>
                  <option value="evening">Evening</option>
                </select>
              </div>
            </div>

            <p className="text-[11px] text-slate-500">
              Confirming will add this recommendation to your saved trip itinerary. No changes are made until you confirm.
            </p>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          {trips.length > 0 && (
            <button
              type="button"
              disabled={submitting || !selectedTripId}
              onClick={handleConfirm}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium disabled:opacity-50"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {submitting ? 'Adding...' : 'Confirm & Add to Itinerary'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
