import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Lock,
  LogOut,
  MapPin,
  Plus,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { useTravel } from '../../context/TravelContext';
import { canJoinTravelGroup } from '../../utils/partnerMatching';
import { sanitizeFirestoreId } from '../../utils/validation';

export function TravelGroupsPanel() {
  const {
    user,
    travelPartnerGroups,
    partnerConnections,
    createTravelPartnerGroup,
    invitePartnerToGroup,
    joinTravelPartnerGroup,
    leaveTravelPartnerGroup,
    deleteTravelPartnerGroup,
  } = useTravel();

  const currentUid = sanitizeFirestoreId(user?.uid || 'demo_user');

  const [groupName, setGroupName] = useState('');
  const [destination, setDestination] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [maxGroupSize, setMaxGroupSize] = useState('4');
  const [description, setDescription] = useState('');
  const [selectedInviteUids, setSelectedInviteUids] = useState<string[]>([]);

  const [creating, setCreating] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );
  const [inviteSelectionByGroup, setInviteSelectionByGroup] = useState<Record<string, string>>({});
  const [confirmDeleteGroupId, setConfirmDeleteGroupId] = useState<string | null>(null);

  const acceptedPeers = useMemo(() => {
    return partnerConnections
      .filter((c) => c.status === 'accepted')
      .map((c) => {
        const isSender = c.senderUid === currentUid;
        return {
          uid: isSender ? c.recipientUid : c.senderUid,
          name: isSender ? c.recipientName : c.senderName,
          destination: c.destination,
        };
      });
  }, [partnerConnections, currentUid]);

  const toggleCreateInvite = (uid: string) => {
    setSelectedInviteUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid],
    );
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setCreating(true);
    try {
      const res = await createTravelPartnerGroup({
        groupName,
        destination,
        startDate,
        endDate,
        maxGroupSize: Number(maxGroupSize),
        description,
        invitedUids: selectedInviteUids,
      });
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error || 'Could not create travel group.' });
        return;
      }
      setGroupName('');
      setDestination('');
      setStartDate('');
      setEndDate('');
      setMaxGroupSize('4');
      setDescription('');
      setSelectedInviteUids([]);
      setFeedback({ type: 'success', text: `Created travel group "${res.group?.groupName}".` });
    } finally {
      setCreating(false);
    }
  };

  const handleInviteExisting = async (groupId: string, fallbackPeerUid: string) => {
    const targetUid = inviteSelectionByGroup[groupId] || fallbackPeerUid;
    if (!targetUid) return;
    const res = await invitePartnerToGroup(groupId, targetUid);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error || 'Could not send group invite.' });
      return;
    }
    setFeedback({ type: 'success', text: 'Group invitation sent to your connected partner.' });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Create Travel Group Form */}
      <form
        onSubmit={handleCreateGroup}
        className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
      >
        <div>
          <h2 className="font-display text-base font-bold text-slate-900">
            Create a Travel Group
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Coordinate multi-traveler trips with strict maximum group size limits and connected-partner invitations.
          </p>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Group Name *</label>
          <input
            type="text"
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
            placeholder="e.g., Coorg Trek & Coffee Trail"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Destination *</label>
            <input
              type="text"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              placeholder="e.g., Coorg, Karnataka"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Max Group Size (2–20) *
            </label>
            <input
              type="number"
              min={2}
              max={20}
              value={maxGroupSize}
              onChange={(e) => setMaxGroupSize(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Start Date *</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">End Date *</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Description *</label>
          <textarea
            rows={3}
            maxLength={600}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe itinerary style, shared transport plans, and expectations..."
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>

        <div>
          <div className="text-xs font-medium text-slate-700 mb-1.5">
            Invite Connected Partners (Optional)
          </div>
          {acceptedPeers.length === 0 ? (
            <p className="text-xs text-slate-500">
              Accept a connection request first to invite partners directly.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {acceptedPeers.map((peer) => {
                const selected = selectedInviteUids.includes(peer.uid);
                return (
                  <button
                    key={peer.uid}
                    type="button"
                    onClick={() => toggleCreateInvite(peer.uid)}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                      selected
                        ? 'bg-teal-600 border-teal-600 text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {peer.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={creating}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-navy-900 hover:bg-navy-800 disabled:opacity-60 text-white text-sm font-medium whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          {creating ? 'Creating Group...' : 'Create Travel Group'}
        </button>
      </form>

      {/* Group List & Invitations */}
      <div className="lg:col-span-7 space-y-4">
        {feedback && (
          <div
            className={`p-3 rounded-lg border text-xs ${
              feedback.type === 'success'
                ? 'bg-teal-50 border-teal-200 text-teal-900'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {travelPartnerGroups.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
            No travel groups yet. Create one or accept a group invitation from a connected partner.
          </div>
        ) : (
          <div className="space-y-4">
            {travelPartnerGroups.map((group) => {
              const isCreator = group.creatorUid === currentUid;
              const isMember = group.memberUids.includes(currentUid);
              const isInvited = group.invitedUids.includes(currentUid);
              const memberCount = group.members.length;
              const isFull = memberCount >= group.maxGroupSize;
              const joinCheck = canJoinTravelGroup(group, currentUid);
              const capacityPct = Math.min(100, Math.round((memberCount / group.maxGroupSize) * 100));

              const invitablePeers = acceptedPeers.filter(
                (p) => !group.memberUids.includes(p.uid) && !group.invitedUids.includes(p.uid),
              );

              return (
                <article
                  key={group.id}
                  className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-base font-bold text-slate-900">
                          {group.groupName}
                        </h3>
                        {isFull && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold">
                            <Lock className="w-3 h-3" />
                            Group Full
                          </span>
                        )}
                        {!isMember && isInvited && (
                          <span className="px-2 py-0.5 rounded bg-teal-50 border border-teal-200 text-teal-800 text-[11px] font-semibold">
                            Invited
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-1">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-teal-600" />
                          {group.destination}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          {group.startDate} to {group.endDate}
                        </span>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-slate-900 tabular-nums">
                        <Users className="w-4 h-4 text-teal-600" />
                        {memberCount} / {group.maxGroupSize}
                      </div>
                      <div className="w-24 h-1.5 bg-slate-100 rounded-full overflow-hidden mt-1 ml-auto">
                        <div
                          className={`h-full ${isFull ? 'bg-rose-500' : 'bg-teal-600'}`}
                          style={{ width: `${capacityPct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <p className="text-sm text-slate-600 leading-relaxed">{group.description}</p>

                  {/* Members List */}
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-800">
                      Group Members ({memberCount})
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {group.members.map((m) => (
                        <div
                          key={m.uid}
                          className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900 truncate">
                              {m.displayName}
                              {m.uid === currentUid ? ' (You)' : ''}
                            </div>
                            {m.homeCity && (
                              <div className="text-[11px] text-slate-500 truncate">{m.homeCity}</div>
                            )}
                          </div>
                          <span className="text-[11px] px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-600 capitalize shrink-0">
                            {m.role}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Invite Connected Partners (Creator only) */}
                  {isCreator && (
                    <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center gap-2">
                      {isFull ? (
                        <span className="text-xs text-rose-700 font-medium">
                          Maximum group capacity reached ({group.maxGroupSize}). New joins are blocked.
                        </span>
                      ) : invitablePeers.length === 0 ? (
                        <span className="text-xs text-slate-500">
                          All accepted connections are already members or invited.
                        </span>
                      ) : (
                        <>
                          <select
                            value={inviteSelectionByGroup[group.id] || invitablePeers[0].uid}
                            onChange={(e) =>
                              setInviteSelectionByGroup((prev) => ({
                                ...prev,
                                [group.id]: e.target.value,
                              }))
                            }
                            aria-label="Select connected partner to invite"
                            className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                          >
                            {invitablePeers.map((p) => (
                              <option key={p.uid} value={p.uid}>
                                {p.name} ({p.destination})
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              handleInviteExisting(group.id, invitablePeers[0].uid)
                            }
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium whitespace-nowrap"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            Invite Partner
                          </button>
                        </>
                      )}
                    </div>
                  )}

                  {/* Join / Leave / Delete Actions */}
                  <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500">
                      Organized by {group.creatorName}
                    </span>

                    <div className="flex items-center gap-2">
                      {!isMember && (
                        <button
                          type="button"
                          disabled={!joinCheck.allowed}
                          onClick={async () => {
                            const res = await joinTravelPartnerGroup(group.id);
                            if (!res.ok) {
                              setFeedback({
                                type: 'error',
                                text: res.error || 'Unable to join group.',
                              });
                            } else {
                              setFeedback({
                                type: 'success',
                                text: `Joined "${group.groupName}".`,
                              });
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-navy-900 hover:bg-navy-800 disabled:bg-slate-200 disabled:text-slate-500 text-white text-xs font-medium whitespace-nowrap"
                        >
                          {isFull ? (
                            <>
                              <Lock className="w-3.5 h-3.5" />
                              Group Full
                            </>
                          ) : (
                            <>
                              <UserPlus className="w-3.5 h-3.5" />
                              Join Group
                            </>
                          )}
                        </button>
                      )}

                      {isMember && !isCreator && (
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await leaveTravelPartnerGroup(group.id);
                            if (!res.ok) {
                              setFeedback({
                                type: 'error',
                                text: res.error || 'Could not leave group.',
                              });
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-medium whitespace-nowrap"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          Leave Group
                        </button>
                      )}

                      {isCreator &&
                        (confirmDeleteGroupId === group.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                deleteTravelPartnerGroup(group.id);
                                setConfirmDeleteGroupId(null);
                              }}
                              className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-medium"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteGroupId(null)}
                              className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-700"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteGroupId(group.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-medium whitespace-nowrap"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete
                          </button>
                        ))}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
