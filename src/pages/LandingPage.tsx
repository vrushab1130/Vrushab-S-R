import React, { useState } from 'react';
import {
  ArrowRight,
  Calculator,
  Compass,
  DownloadCloud,
  MapPin,
  Receipt,
  Search,
  ShieldAlert,
  Sparkles,
  Users,
} from 'lucide-react';
import { TravelImage } from '../components/TravelImage';
import { useTravel } from '../context/TravelContext';
import { DESTINATION_GUIDES, HERO_IMAGE } from '../data/travelData';

export function LandingPage() {
  const {
    navigate,
    setPlannerPrefillDestination,
    setSelectedDestinationSlug,
    user,
    mapsQuotaExceeded,
  } = useTravel();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchError, setSearchError] = useState('');

  const handleHeroSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = searchQuery.trim();
    if (cleaned.length < 2) {
      setSearchError('Enter a city or region to start planning.');
      return;
    }
    setSearchError('');
    setPlannerPrefillDestination(cleaned);
    navigate('planner');
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => navigate('landing')}
            className="font-display text-lg font-bold tracking-tight text-navy-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 rounded-md"
          >
            TRAVELGURU AI
          </button>

          <nav aria-label="Primary" className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#destinations" className="hover:text-navy-900 transition-colors whitespace-nowrap shrink-0">
              Destinations
            </a>
            <button
              type="button"
              onClick={() => navigate('planner')}
              className="hover:text-navy-900 transition-colors whitespace-nowrap shrink-0"
            >
              AI Planner
            </button>
            <button
              type="button"
              onClick={() => navigate('splitter')}
              className="hover:text-navy-900 transition-colors whitespace-nowrap shrink-0"
            >
              Budget & Split
            </button>
            <button
              type="button"
              onClick={() => navigate('guide')}
              className="hover:text-navy-900 transition-colors whitespace-nowrap shrink-0"
            >
              Tourist Guide
            </button>
            <button
              type="button"
              onClick={() => navigate('safety')}
              className="hover:text-navy-900 transition-colors whitespace-nowrap shrink-0"
            >
              Safety
            </button>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => navigate(user ? 'dashboard' : 'auth')}
              className="px-4 py-2 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
            >
              {user ? 'Open Dashboard' : 'Get Started'}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Section */}
        <section className="relative bg-navy-950 text-white overflow-hidden">
          <div className="absolute inset-0">
            <TravelImage
              src={HERO_IMAGE}
              alt="Sunlit coastal cliffs overlooking deep turquoise sea at golden hour"
              className="w-full h-full object-cover"
              fallbackTitle="TRAVELGURU AI"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-navy-950/90 via-navy-950/70 to-navy-950/35" />
          </div>

          <div className="relative max-w-[1200px] mx-auto px-4 sm:px-8 py-20 lg:py-28">
            <div className="max-w-2xl">
              <p className="text-sm font-medium text-teal-300 mb-3 tracking-wide">
                TRAVELGURU AI · Built by Team GEOPBYTE
              </p>
              <h1
                className="font-display font-bold tracking-tight text-white mb-5"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.75rem)', lineHeight: 1.08, textWrap: 'balance' }}
              >
                Your Journey. Your Budget. Your Adventure.
              </h1>
              <p className="text-base sm:text-lg text-slate-200 leading-relaxed mb-8 max-w-xl">
                Build day-wise AI itineraries, forecast per-person costs, split group expenses cleanly, and explore curated maps with offline safety readiness in one unified workspace.
              </p>

              {/* Destination Search Bar */}
              <form onSubmit={handleHeroSearch} className="bg-white p-2 rounded-xl shadow-lg max-w-xl">
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="flex-1 flex items-center gap-2.5 px-3">
                    <Search className="w-4 h-4 text-slate-400 shrink-0" />
                    <label htmlFor="hero-destination-search" className="sr-only">
                      Search destination
                    </label>
                    <input
                      id="hero-destination-search"
                      type="text"
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        if (searchError) setSearchError('');
                      }}
                      placeholder="Where do you want to go? (e.g., Kyoto, Swiss Alps)"
                      className="w-full py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none bg-transparent"
                    />
                  </div>
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
                  >
                    Plan Trip
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
                {searchError && (
                  <p className="text-xs text-rose-600 px-3 pt-1.5 pb-1">{searchError}</p>
                )}
              </form>

              <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-slate-300">
                <button
                  type="button"
                  onClick={() => navigate('dashboard')}
                  className="hover:text-white underline underline-offset-4 transition-colors"
                >
                  Open Live Workspace
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => navigate('guide')}
                  className="hover:text-white underline underline-offset-4 transition-colors"
                >
                  Explore Interactive Maps
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => navigate('chat')}
                  className="hover:text-white underline underline-offset-4 transition-colors"
                >
                  Ask Gemini Tourist Guide
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Popular Destinations */}
        <section id="destinations" className="max-w-[1200px] mx-auto px-4 sm:px-8 py-16 lg:py-20">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight mb-2">
                Curated Destination Guides
              </h2>
              <p className="text-slate-600 max-w-xl">
                Jump straight into local attractions, realistic daily budgets, emergency numbers, and interactive maps.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('guide')}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700 hover:text-teal-800 whitespace-nowrap shrink-0"
            >
              Open Full Tourist Guide
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {DESTINATION_GUIDES.map((dest, idx) => (
              <article
                key={dest.slug}
                className={`group bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5 ${
                  idx === 0 ? 'lg:col-span-2' : ''
                }`}
              >
                <div className={`${idx === 0 ? 'h-64 sm:h-72' : 'h-52'} overflow-hidden bg-slate-100`}>
                  <TravelImage
                    src={dest.image}
                    alt={`${dest.name}, ${dest.country}`}
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                    fallbackTitle={dest.name}
                  />
                </div>
                <div className="p-6 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="text-xs font-medium text-slate-500 mb-1.5 flex items-center gap-2">
                      <span>{dest.region}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">Avg ${dest.dailyBudgetUsd}/day</span>
                      <span aria-hidden="true">·</span>
                      <span>{dest.attractions.length} landmarks</span>
                    </div>
                    <h3 className="font-display text-xl font-bold text-slate-900 mb-2">
                      {dest.name}, {dest.country}
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed mb-5">
                      {dest.tagline}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 pt-4 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDestinationSlug(dest.slug);
                        navigate('guide');
                      }}
                      className="px-4 py-2 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-xs font-medium transition-colors whitespace-nowrap"
                    >
                      Explore Map
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPlannerPrefillDestination(`${dest.name}, ${dest.country}`);
                        navigate('planner');
                      }}
                      className="px-4 py-2 rounded-lg border border-slate-200 hover:border-slate-300 text-slate-700 hover:text-slate-900 text-xs font-medium transition-colors whitespace-nowrap"
                    >
                      Generate Itinerary
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Core Platform Capabilities (Asymmetric Bento) */}
        <section className="bg-navy-900 text-white py-16 lg:py-20">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-8">
            <div className="max-w-2xl mb-12">
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight mb-3">
                Every Stage of Travel, Connected
              </h2>
              <p className="text-slate-300 leading-relaxed">
                From AI itinerary drafting and group cost settlement to offline readiness and live safety contacts.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 bg-navy-800/80 border border-white/10 rounded-xl p-7 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2.5 text-teal-300 text-sm font-medium mb-3">
                    <Sparkles className="w-4 h-4" />
                    <span>01. AI Trip Planner & Conversational Guide</span>
                  </div>
                  <h3 className="font-display text-xl font-bold mb-2">
                    Day-wise schedules tailored to your dates, group size, and budget
                  </h3>
                  <p className="text-sm text-slate-300 leading-relaxed max-w-xl mb-6">
                    Enter your origin, destination, budget ceiling, and interests. Gemini generates timed daily blocks, food picks, transit tips, and stay recommendations ready to save to your cloud or offline vault.
                  </p>
                </div>
                <div>
                  <button
                    type="button"
                    onClick={() => navigate('planner')}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-sm font-medium transition-colors"
                  >
                    Launch AI Planner
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="bg-navy-800/80 border border-white/10 rounded-xl p-7 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2.5 text-teal-300 text-sm font-medium mb-3">
                    <Calculator className="w-4 h-4" />
                    <span>02. Smart Expense Predictor</span>
                  </div>
                  <h3 className="font-display text-lg font-bold mb-2">
                    Transparent pre-trip forecasting
                  </h3>
                  <p className="text-sm text-slate-300 leading-relaxed mb-6">
                    Model transport, stay, food, and sightseeing costs across USD, EUR, INR, JPY, and GBP with per-person breakdowns.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('budget')}
                  className="text-sm font-medium text-teal-300 hover:text-teal-200 inline-flex items-center gap-1.5"
                >
                  Open Budget Predictor <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              <div className="bg-navy-800/80 border border-white/10 rounded-xl p-7 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2.5 text-teal-300 text-sm font-medium mb-3">
                    <Receipt className="w-4 h-4" />
                    <span>03. Group Expense Splitter</span>
                  </div>
                  <h3 className="font-display text-lg font-bold mb-2">
                    Minimal-transfer group settlements
                  </h3>
                  <p className="text-sm text-slate-300 leading-relaxed mb-6">
                    Create shared trip ledgers, select split participants per bill, and compute exact net settlements.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('splitter')}
                  className="text-sm font-medium text-teal-300 hover:text-teal-200 inline-flex items-center gap-1.5"
                >
                  Split Group Expenses <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              <div className="bg-navy-800/80 border border-white/10 rounded-xl p-7 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2.5 text-teal-300 text-sm font-medium mb-3">
                    <Users className="w-4 h-4" />
                    <span>04. Travel Partner Matching</span>
                  </div>
                  <h3 className="font-display text-lg font-bold mb-2">
                    Connect with aligned travelers
                  </h3>
                  <p className="text-sm text-slate-300 leading-relaxed mb-6">
                    Browse travelers with overlapping dates, destination interests, and budget bands to share rides or excursions.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('matching')}
                  className="text-sm font-medium text-teal-300 hover:text-teal-200 inline-flex items-center gap-1.5"
                >
                  Browse Travel Partners <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              <div className="bg-navy-800/80 border border-white/10 rounded-xl p-7 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2.5 text-teal-300 text-sm font-medium mb-3">
                    <ShieldAlert className="w-4 h-4" />
                    <span>05. Safety & Offline Readiness</span>
                  </div>
                  <h3 className="font-display text-lg font-bold mb-2">
                    Emergency numbers & cached guides
                  </h3>
                  <p className="text-sm text-slate-300 leading-relaxed mb-6">
                    Keep trusted contacts, local emergency hotlines, phrases, and saved itineraries ready even off the grid.
                  </p>
                </div>
                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => navigate('safety')}
                    className="text-sm font-medium text-teal-300 hover:text-teal-200 inline-flex items-center gap-1"
                  >
                    Travel Safety <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('offline')}
                    className="text-sm font-medium text-slate-300 hover:text-white inline-flex items-center gap-1"
                  >
                    <DownloadCloud className="w-3.5 h-3.5" /> Offline Vault
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="bg-white border-t border-slate-200 py-10">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div>
            <div className="flex items-center gap-2 font-display font-bold text-navy-900 mb-1">
              <Compass className="w-4 h-4 text-teal-600" />
              <span>TRAVELGURU AI</span>
            </div>
            <p className="text-xs text-slate-500">
              Your Journey. Your Budget. Your Adventure. · Engineered by Team GEOPBYTE
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-xs font-medium text-slate-600">
            <button type="button" onClick={() => navigate('dashboard')} className="hover:text-navy-900">
              Dashboard
            </button>
            <button type="button" onClick={() => navigate('booking')} className="hover:text-navy-900">
              Booking Assistance
            </button>
            <button type="button" onClick={() => navigate('guide')} className="hover:text-navy-900 flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5" /> Maps Guide
            </button>
            <button type="button" onClick={() => navigate('admin')} className="hover:text-navy-900">
              Admin Console
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
