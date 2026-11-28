import React, { useState } from 'react';
import {
  BookmarkCheck,
  Briefcase,
  Calculator,
  Compass,
  DownloadCloud,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  MessageSquare,
  Plane,
  Receipt,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { useTravel } from '../context/TravelContext';
import type { AppRoute } from '../types/travel';

interface NavItem {
  route: AppRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'Plan' | 'Finance' | 'Explore' | 'Account';
}

const WORKSPACE_NAV: NavItem[] = [
  { route: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Plan' },
  { route: 'planner', label: 'AI Trip Planner', icon: Sparkles, group: 'Plan' },
  { route: 'trips', label: 'My Trips & Saved', icon: Briefcase, group: 'Plan' },
  { route: 'budget', label: 'Smart Budget', icon: Calculator, group: 'Finance' },
  { route: 'splitter', label: 'Expense Splitter', icon: Receipt, group: 'Finance' },
  { route: 'booking', label: 'Booking Assistance', icon: Plane, group: 'Finance' },
  { route: 'guide', label: 'Tourist Guide & Map', icon: MapPin, group: 'Explore' },
  { route: 'chat', label: 'AI Assistant', icon: MessageSquare, group: 'Explore' },
  { route: 'matching', label: 'Travel Partners', icon: Users, group: 'Explore' },
  { route: 'safety', label: 'Travel Safety', icon: ShieldAlert, group: 'Account' },
  { route: 'offline', label: 'Offline Guide', icon: DownloadCloud, group: 'Account' },
  { route: 'profile', label: 'Profile & Settings', icon: Settings, group: 'Account' },
  { route: 'admin', label: 'Admin Console', icon: ShieldCheck, group: 'Account' },
];

const ROUTE_TITLES: Record<AppRoute, string> = {
  landing: 'TRAVELGURU AI',
  auth: 'Sign In & Registration',
  dashboard: 'Travel Dashboard',
  planner: 'AI Trip Planner',
  budget: 'Smart Expense Predictor',
  splitter: 'Group Expense Splitter',
  matching: 'Travel Partner Matching',
  booking: 'Booking Assistance',
  chat: 'Gemini AI Tourist Assistant',
  guide: 'Interactive Tourist Guide',
  safety: 'Travel Safety & Emergency SOS',
  offline: 'Offline Travel Guide',
  trips: 'My Trips & Saved Destinations',
  profile: 'Profile & Preferences',
  admin: 'Admin Operations Console',
};

export function WorkspaceShell({ children }: { children: React.ReactNode }) {
  const {
    activeRoute,
    navigate,
    user,
    userProfile,
    isCloudSynced,
    signOutSession,
    mapsQuotaExceeded,
  } = useTravel();
  const [mobileOpen, setMobileOpen] = useState(false);

  const groups: NavItem['group'][] = ['Plan', 'Finance', 'Explore', 'Account'];

  const renderSidebarLinks = () => (
    <div className="flex flex-col h-full justify-between py-5 px-3">
      <div>
        <div className="px-3 mb-6">
          <button
            type="button"
            onClick={() => navigate('landing')}
            className="flex items-center gap-2.5 text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 rounded-lg"
          >
            <div className="w-8 h-8 rounded-lg bg-teal-500/20 border border-teal-400/30 flex items-center justify-center text-teal-300">
              <Compass className="w-4 h-4" />
            </div>
            <span className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap">
              TRAVELGURU AI
            </span>
          </button>
        </div>

        <nav aria-label="Workspace navigation" className="space-y-5">
          {groups.map((group) => (
            <div key={group}>
              <div className="px-3 mb-1.5 text-xs font-medium text-slate-400">
                {group}
              </div>
              <div className="space-y-0.5">
                {WORKSPACE_NAV.filter((item) => item.group === group).map((item) => {
                  const Icon = item.icon;
                  const active = activeRoute === item.route;
                  return (
                    <button
                      key={item.route}
                      type="button"
                      onClick={() => {
                        navigate(item.route);
                        setMobileOpen(false);
                      }}
                      aria-current={active ? 'page' : undefined}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-teal-600 text-white shadow-sm'
                          : 'text-slate-300 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </div>

      <div className="pt-4 mt-4 border-t border-white/10 px-2 space-y-2">
        <div className="px-2 py-2 rounded-lg bg-white/5 text-xs text-slate-300">
          <div className="font-medium text-white truncate">{userProfile.displayName}</div>
          <div className="text-slate-400 truncate">
            {isCloudSynced ? 'Cloud Synced (Firestore)' : 'Local Demo Session'}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {!user ? (
            <button
              type="button"
              onClick={() => {
                navigate('auth');
                setMobileOpen(false);
              }}
              className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-white text-xs font-medium transition-colors whitespace-nowrap"
            >
              <BookmarkCheck className="w-3.5 h-3.5" />
              Sign In
            </button>
          ) : (
            <button
              type="button"
              onClick={signOutSession}
              className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-white text-xs font-medium transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block print:hidden w-64 shrink-0 bg-navy-900 text-white sticky top-0 h-screen overflow-y-auto">
        {renderSidebarLinks()}
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-navy-950/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-72 max-w-[82vw] bg-navy-900 text-white h-full overflow-y-auto z-10">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="absolute top-4 right-4 p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10"
            >
              <X className="w-5 h-5" />
            </button>
            {renderSidebarLinks()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {mapsQuotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-40 shadow-sm">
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

        <header className="sticky top-0 z-30 print:hidden bg-white/95 backdrop-blur-sm border-b border-slate-200 px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open workspace navigation"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-display text-lg sm:text-xl font-bold text-slate-900 truncate">
              {ROUTE_TITLES[activeRoute]}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => navigate('landing')}
              className="hidden sm:inline-flex text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => navigate('planner')}
              className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
            >
              New Trip
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 print:p-0 max-w-[1200px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
