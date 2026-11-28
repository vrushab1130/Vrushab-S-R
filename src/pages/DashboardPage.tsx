import {
  ArrowRight,
  Briefcase,
  Calculator,
  Calendar,
  DownloadCloud,
  MapPin,
  MessageSquare,
  Receipt,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { useTravel } from '../context/TravelContext';
import { formatCurrency } from '../utils/budget';

export function DashboardPage() {
  const {
    userProfile,
    trips,
    savedDestinations,
    expenseGroups,
    partnerRequests,
    announcements,
    navigate,
    toggleTripOfflineCache,
  } = useTravel();

  const upcomingTrips = trips.filter((t) => t.status === 'upcoming');
  const totalBudgetPlanned = trips.reduce((sum, t) => sum + (Number(t.budget) || 0), 0);
  const totalGroupExpenses = expenseGroups.reduce(
    (sum, g) => sum + g.expenses.reduce((eSum, ex) => eSum + ex.amount, 0),
    0,
  );
  const offlineCount = trips.filter((t) => t.isOfflineCached).length;

  const recentActivities = [
    ...trips.slice(0, 2).map((t) => ({
      id: `act-trip-${t.id}`,
      label: `Itinerary planned for ${t.destination}`,
      meta: `${t.startDate} to ${t.endDate} · ${t.travelers} travelers`,
      route: 'trips' as const,
    })),
    ...expenseGroups.slice(0, 1).map((g) => ({
      id: `act-grp-${g.id}`,
      label: `Group ledger "${g.name}" active`,
      meta: `${g.members.length} members · ${g.expenses.length} recorded expenses`,
      route: 'splitter' as const,
    })),
    ...partnerRequests
      .filter((r) => r.status === 'pending')
      .slice(0, 1)
      .map((r) => ({
        id: `act-req-${r.id}`,
        label: `Travel partner request sent to ${r.partnerName}`,
        meta: r.destination,
        route: 'matching' as const,
      })),
  ];

  return (
    <div className="space-y-8">
      {/* Greeting Banner */}
      <div className="bg-navy-900 text-white rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <p className="text-xs font-medium text-teal-300 mb-1.5">
            Welcome back, {userProfile.displayName}
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight mb-2">
            Your Travel Command Center
          </h2>
          <p className="text-sm text-slate-300 max-w-xl">
            Base currency {userProfile.preferredCurrency} · Style: {userProfile.travelStyle}
            {userProfile.homeCity ? ` · Home: ${userProfile.homeCity}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-3 shrink-0">
          <button
            type="button"
            onClick={() => navigate('planner')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-sm font-medium transition-colors whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4" />
            Plan AI Trip
          </button>
          <button
            type="button"
            onClick={() => navigate('chat')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-white text-sm font-medium transition-colors whitespace-nowrap"
          >
            <MessageSquare className="w-4 h-4" />
            Ask AI Guide
          </button>
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 mb-2">Upcoming Trips</div>
          <div className="font-display text-2xl font-bold text-slate-900 tabular-nums">
            {upcomingTrips.length}
          </div>
          <div className="text-xs text-slate-500 mt-1">{trips.length} total saved trips</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 mb-2">Planned Trip Budgets</div>
          <div className="font-display text-2xl font-bold text-slate-900 tabular-nums">
            {formatCurrency(totalBudgetPlanned, userProfile.preferredCurrency)}
          </div>
          <div className="text-xs text-slate-500 mt-1">Across active itineraries</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 mb-2">Group Spend Logged</div>
          <div className="font-display text-2xl font-bold text-slate-900 tabular-nums">
            {formatCurrency(totalGroupExpenses, userProfile.preferredCurrency)}
          </div>
          <div className="text-xs text-slate-500 mt-1">{expenseGroups.length} active split groups</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 mb-2">Saved & Offline Ready</div>
          <div className="font-display text-2xl font-bold text-slate-900 tabular-nums">
            {savedDestinations.length} / {offlineCount}
          </div>
          <div className="text-xs text-slate-500 mt-1">Destinations · Offline trips</div>
        </div>
      </div>

      {/* Main Split: Upcoming Trips + Quick Actions & Budget Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between gap-4 mb-5">
              <h3 className="font-display text-lg font-bold text-slate-900">Upcoming Trips</h3>
              <button
                type="button"
                onClick={() => navigate('trips')}
                className="text-xs font-semibold text-teal-700 hover:text-teal-800 inline-flex items-center gap-1"
              >
                View All <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {trips.length === 0 ? (
              <div className="text-center py-10 border border-dashed border-slate-200 rounded-xl">
                <Briefcase className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="text-sm text-slate-600 mb-3">No trips planned yet.</p>
                <button
                  type="button"
                  onClick={() => navigate('planner')}
                  className="px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-medium hover:bg-teal-700"
                >
                  Create First AI Trip
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {trips.slice(0, 4).map((trip) => (
                  <div key={trip.id} className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <div className="text-xs text-slate-500 flex items-center gap-2 mb-1">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" />
                          {trip.startDate} to {trip.endDate}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{trip.travelers} travelers</span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{trip.status}</span>
                      </div>
                      <h4 className="font-display text-base font-bold text-slate-900">{trip.title}</h4>
                      <p className="text-xs text-slate-600 mt-0.5">
                        {trip.origin} to {trip.destination} · Budget{' '}
                        <span className="font-mono font-medium tabular-nums">
                          {formatCurrency(trip.budget, trip.currency)}
                        </span>
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleTripOfflineCache(trip.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                          trip.isOfflineCached
                            ? 'bg-teal-50 border-teal-200 text-teal-800'
                            : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {trip.isOfflineCached ? 'Offline Saved' : 'Save Offline'}
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('trips')}
                        className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium transition-colors"
                      >
                        Details
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Budget Allocation Overview */}
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between gap-4 mb-4">
              <h3 className="font-display text-lg font-bold text-slate-900">
                Budget Allocation Overview
              </h3>
              <button
                type="button"
                onClick={() => navigate('budget')}
                className="text-xs font-semibold text-teal-700 hover:text-teal-800"
              >
                Open Smart Predictor
              </button>
            </div>
            <div className="space-y-3">
              {[
                { label: 'Accommodation', pct: 36, color: 'bg-navy-800' },
                { label: 'Transportation', pct: 28, color: 'bg-teal-600' },
                { label: 'Food & Dining', pct: 18, color: 'bg-cyan-600' },
                { label: 'Sightseeing & Passes', pct: 10, color: 'bg-slate-500' },
                { label: 'Miscellaneous Buffer', pct: 8, color: 'bg-slate-300' },
              ].map((row) => (
                <div key={row.label}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-medium text-slate-700">{row.label}</span>
                    <span className="font-mono tabular-nums text-slate-600">{row.pct}%</span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div className={`h-full ${row.color} rounded-full`} style={{ width: `${row.pct}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Right Column: Quick Actions + Recent Activities + Advisories */}
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="font-display text-lg font-bold text-slate-900 mb-4">Quick Actions</h3>
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { label: 'AI Planner', icon: Sparkles, route: 'planner' as const },
                { label: 'Smart Budget', icon: Calculator, route: 'budget' as const },
                { label: 'Split Bills', icon: Receipt, route: 'splitter' as const },
                { label: 'Maps Guide', icon: MapPin, route: 'guide' as const },
                { label: 'Travel Safety', icon: ShieldAlert, route: 'safety' as const },
                { label: 'Offline Vault', icon: DownloadCloud, route: 'offline' as const },
              ].map((action) => {
                const Icon = action.icon;
                return (
                  <button
                    key={action.label}
                    type="button"
                    onClick={() => navigate(action.route)}
                    className="flex items-center gap-2 p-3 rounded-lg border border-slate-200 hover:border-teal-300 hover:bg-teal-50/40 text-left text-xs font-medium text-slate-800 transition-colors"
                  >
                    <Icon className="w-4 h-4 text-teal-600 shrink-0" />
                    <span className="truncate">{action.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="font-display text-lg font-bold text-slate-900 mb-4">Recent Activity</h3>
            <ul className="space-y-3">
              {recentActivities.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => navigate(item.route)}
                    className="w-full text-left p-2.5 -mx-2.5 rounded-lg hover:bg-slate-50 transition-colors"
                  >
                    <div className="text-sm font-medium text-slate-900">{item.label}</div>
                    <div className="text-xs text-slate-500 mt-0.5">{item.meta}</div>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          {announcements.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-xl p-6">
              <h3 className="font-display text-lg font-bold text-slate-900 mb-3">
                Travel Advisories
              </h3>
              <div className="space-y-3">
                {announcements.slice(0, 3).map((ann) => (
                  <div key={ann.id} className="pb-3 last:pb-0 border-b last:border-b-0 border-slate-100">
                    <div className="text-xs font-medium text-teal-700 mb-0.5">
                      {ann.destination} · {ann.severity.toUpperCase()}
                    </div>
                    <div className="text-sm font-semibold text-slate-900">{ann.title}</div>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">{ann.body}</p>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
