import { useMemo, useState } from 'react';
import { Compass, MessageSquare, UserCircle2, Users } from 'lucide-react';
import { ConnectionsAndChatPanel } from '../components/matching/ConnectionsAndChatPanel';
import { PartnerDiscoveryGrid } from '../components/matching/PartnerDiscoveryGrid';
import { PartnerProfileEditor } from '../components/matching/PartnerProfileEditor';
import { TravelGroupsPanel } from '../components/matching/TravelGroupsPanel';
import { useTravel } from '../context/TravelContext';
import { isThreadUnread } from '../utils/partnerMatching';
import { sanitizeFirestoreId } from '../utils/validation';

type MatchingTab = 'discover' | 'profile' | 'connections' | 'groups';

export function TravelMatchingPage() {
  const {
    user,
    myPartnerProfile,
    partnerConnections,
    partnerThreads,
    travelPartnerGroups,
    blockedPartnerUids,
  } = useTravel();

  const [activeTab, setActiveTab] = useState<MatchingTab>('discover');
  const currentUid = sanitizeFirestoreId(user?.uid || 'demo_user');

  const pendingReceivedCount = useMemo(
    () =>
      partnerConnections.filter(
        (c) =>
          c.status === 'pending' &&
          c.recipientUid === currentUid &&
          !blockedPartnerUids.includes(c.senderUid),
      ).length,
    [partnerConnections, currentUid, blockedPartnerUids],
  );

  const unreadChatCount = useMemo(
    () => partnerThreads.filter((t) => isThreadUnread(t, currentUid)).length,
    [partnerThreads, currentUid],
  );

  const invitedGroupCount = useMemo(
    () =>
      travelPartnerGroups.filter(
        (g) => g.invitedUids.includes(currentUid) && !g.memberUids.includes(currentUid),
      ).length,
    [travelPartnerGroups, currentUid],
  );

  const tabs: {
    id: MatchingTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badgeCount?: number;
  }[] = [
    { id: 'discover', label: 'Discover Partners', icon: Compass },
    { id: 'profile', label: 'My Partner Profile', icon: UserCircle2 },
    {
      id: 'connections',
      label: 'Requests & Chat',
      icon: MessageSquare,
      badgeCount: pendingReceivedCount + unreadChatCount,
    },
    {
      id: 'groups',
      label: 'Travel Groups',
      icon: Users,
      badgeCount: invitedGroupCount,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header & Workspace Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              AI Travel Partner Matching & Groups
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Discover compatible companions with Gemini AI scoring, connect safely, coordinate in real-time chat, and organize travel groups.
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs text-slate-600 shrink-0">
            <span className="tabular-nums">
              Profile:{' '}
              <strong className="text-slate-900">
                {myPartnerProfile
                  ? myPartnerProfile.isDiscoverable
                    ? 'Discoverable'
                    : 'Hidden'
                  : 'Not Created'}
              </strong>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-navy-900 text-white'
                    : 'bg-slate-50 border border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
                {typeof tab.badgeCount === 'number' && tab.badgeCount > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold tabular-nums ${
                      active ? 'bg-teal-500 text-white' : 'bg-teal-600 text-white'
                    }`}
                  >
                    {tab.badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {activeTab === 'discover' && (
        <PartnerDiscoveryGrid
          onOpenProfileEditor={() => setActiveTab('profile')}
          onOpenChatThread={() => setActiveTab('connections')}
        />
      )}

      {activeTab === 'profile' && (
        <PartnerProfileEditor onSavedNavigateDiscover={() => setActiveTab('discover')} />
      )}

      {activeTab === 'connections' && <ConnectionsAndChatPanel />}

      {activeTab === 'groups' && <TravelGroupsPanel />}
    </div>
  );
}
