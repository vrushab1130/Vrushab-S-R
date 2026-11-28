import React from 'react';
import { Bookmark, BookmarkCheck, CalendarPlus, Compass, MapPin } from 'lucide-react';
import type { DestinationCardItem, SavedDestination } from '../../types/travel';
import { resolveDestinationCardVisual } from '../../utils/assistant';
import { TravelImage } from '../TravelImage';

interface DestinationRecommendationCardsProps {
  cards: DestinationCardItem[];
  savedDestinations: SavedDestination[];
  onToggleSaveDestination: (card: DestinationCardItem) => void;
  onRequestAddToItinerary: (card: DestinationCardItem) => void;
}

function makeSlug(card: DestinationCardItem): string {
  return `${card.placeName}-${card.location}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
}

export function DestinationRecommendationCards({
  cards,
  savedDestinations,
  onToggleSaveDestination,
  onRequestAddToItinerary,
}: DestinationRecommendationCardsProps) {
  if (!cards || cards.length === 0) return null;

  return (
    <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
      {cards.map((card, index) => {
        const slug = makeSlug(card);
        const isSaved = savedDestinations.some(
          (s) =>
            s.destinationSlug === slug ||
            s.name.toLowerCase() === card.placeName.toLowerCase(),
        );
        const visual = resolveDestinationCardVisual(card.placeName, card.location);

        return (
          <div
            key={`${card.placeName}-${index}`}
            className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between shadow-xs"
          >
            <div>
              {visual ? (
                <div className="h-28 w-full overflow-hidden bg-slate-100">
                  <TravelImage
                    src={visual.src}
                    alt={visual.alt}
                    className="w-full h-full object-cover"
                    fallbackTitle={card.placeName}
                  />
                </div>
              ) : (
                <div className="h-20 px-3.5 py-2.5 bg-gradient-to-br from-navy-900 to-teal-800 text-white flex flex-col justify-between">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-teal-200 font-medium">
                    <span>{card.category}</span>
                    <Compass className="w-3.5 h-3.5 text-teal-300 shrink-0" />
                  </div>
                  <div className="font-display text-sm font-bold text-white truncate">
                    {card.placeName}
                  </div>
                </div>
              )}

              <div className="p-3.5 space-y-2">
                <div>
                  <h4 className="font-display text-sm font-bold text-slate-900 leading-snug">
                    {card.placeName}
                  </h4>
                  <div className="flex items-center gap-1 text-[11px] text-slate-500 mt-0.5">
                    <MapPin className="w-3 h-3 text-teal-600 shrink-0" />
                    <span className="truncate">
                      {card.category} · {card.location}
                    </span>
                  </div>
                </div>

                <p className="text-xs text-slate-700 leading-relaxed">{card.description}</p>

                <div className="pt-1 border-t border-slate-100 text-[11px] text-slate-600">
                  <span className="font-semibold text-slate-800">Why visit: </span>
                  {card.whyVisit}
                </div>

                {card.estimatedCostNote && (
                  <div className="text-[11px] font-mono text-slate-500">
                    Est. {card.estimatedCostNote}
                  </div>
                )}
              </div>
            </div>

            <div className="px-3.5 py-2.5 bg-slate-50 border-t border-slate-100 flex items-center gap-2">
              <button
                type="button"
                onClick={() => onToggleSaveDestination(card)}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap border transition-colors ${
                  isSaved
                    ? 'bg-teal-50 border-teal-300 text-teal-800'
                    : 'bg-white border-slate-200 hover:border-slate-300 text-slate-700'
                }`}
              >
                {isSaved ? (
                  <>
                    <BookmarkCheck className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                    <span>Saved</span>
                  </>
                ) : (
                  <>
                    <Bookmark className="w-3.5 h-3.5 shrink-0" />
                    <span>Save Place</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => onRequestAddToItinerary(card)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-[11px] font-medium whitespace-nowrap transition-colors"
              >
                <CalendarPlus className="w-3.5 h-3.5 shrink-0" />
                <span>Add to Trip</span>
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
