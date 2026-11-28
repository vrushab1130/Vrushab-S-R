import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Ban,
  Check,
  Clock,
  Lock,
  MessageSquare,
  Send,
  ShieldAlert,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { useTravel } from '../../context/TravelContext';
import type { PartnerConnection } from '../../types/travel';
import {
  buildCanonicalThreadId,
  isThreadUnread,
  PARTNER_REPORT_REASONS,
} from '../../utils/partnerMatching';
import { sanitizeFirestoreId } from '../../utils/validation';

function formatMessageTime(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ConnectionsAndChatPanel() {
  const {
    user,
    partnerConnections,
    partnerThreads,
    activePartnerThreadId,
    setActivePartnerThreadId,
    activePartnerMessages,
    blockedPartnerUids,
    partnerSafetyActions,
    respondPartnerConnectionRequest,
    cancelPartnerConnectionRequest,
    removePartnerConnection,
    sendPartnerMessage,
    markPartnerThreadRead,
    blockOrReportPartner,
    unblockPartner,
  } = useTravel();

  const currentUid = sanitizeFirestoreId(user?.uid || 'demo_user');
  const [messageInput, setMessageInput] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  const [safetyTarget, setSafetyTarget] = useState<{
    uid: string;
    name: string;
    mode: 'block' | 'report';
  } | null>(null);
  const [safetyReason, setSafetyReason] = useState(PARTNER_REPORT_REASONS[0]);
  const [safetyDetails, setSafetyDetails] = useState('');

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const receivedPending = useMemo(
    () =>
      partnerConnections.filter(
        (c) =>
          c.status === 'pending' &&
          c.recipientUid === currentUid &&
          !blockedPartnerUids.includes(c.senderUid),
      ),
    [partnerConnections, currentUid, blockedPartnerUids],
  );

  const sentRequests = useMemo(
    () =>
      partnerConnections.filter(
        (c) =>
          c.senderUid === currentUid &&
          (c.status === 'pending' || c.status === 'rejected' || c.status === 'cancelled'),
      ),
    [partnerConnections, currentUid],
  );

  const acceptedConnections = useMemo(
    () => partnerConnections.filter((c) => c.status === 'accepted'),
    [partnerConnections],
  );

  const getPeerInfo = (conn: PartnerConnection) => {
    const isSender = conn.senderUid === currentUid;
    return {
      peerUid: isSender ? conn.recipientUid : conn.senderUid,
      peerName: isSender ? conn.recipientName : conn.senderName,
      peerCity: isSender ? conn.recipientHomeCity : conn.senderHomeCity,
    };
  };

  // Auto-select first accepted connection's thread if none selected
  useEffect(() => {
    if (!activePartnerThreadId && acceptedConnections.length > 0) {
      const first = acceptedConnections[0];
      setActivePartnerThreadId(buildCanonicalThreadId(first.senderUid, first.recipientUid));
    }
  }, [activePartnerThreadId, acceptedConnections, setActivePartnerThreadId]);

  const activeConnection = useMemo(() => {
    if (!activePartnerThreadId) return null;
    return (
      acceptedConnections.find(
        (c) => buildCanonicalThreadId(c.senderUid, c.recipientUid) === activePartnerThreadId,
      ) || null
    );
  }, [activePartnerThreadId, acceptedConnections]);

  const activeThread = useMemo(
    () => partnerThreads.find((t) => t.id === activePartnerThreadId) || null,
    [partnerThreads, activePartnerThreadId],
  );

  useEffect(() => {
    if (activeThread && isThreadUnread(activeThread, currentUid)) {
      markPartnerThreadRead(activeThread.id).catch(() => {});
    }
  }, [activeThread, currentUid, markPartnerThreadRead]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activePartnerMessages.length]);

  const activePeer = activeConnection ? getPeerInfo(activeConnection) : null;
  const activePeerBlocked = activePeer ? blockedPartnerUids.includes(activePeer.peerUid) : false;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConnection || !messageInput.trim()) return;
    setChatError(null);
    setSendingMsg(true);
    try {
      const res = await sendPartnerMessage(activeConnection.id, messageInput);
      if (!res.ok) {
        setChatError(res.error || 'Could not send message.');
        return;
      }
      setMessageInput('');
    } finally {
      setSendingMsg(false);
    }
  };

  const blockedRecords = useMemo(() => {
    const seen = new Map<string, string>();
    for (const a of partnerSafetyActions) {
      if (a.actionType === 'block' && !seen.has(a.targetUid)) {
        seen.set(a.targetUid, a.targetName);
      }
    }
    return Array.from(seen.entries()).map(([uid, name]) => ({ uid, name }));
  }, [partnerSafetyActions]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Column: Requests & Accepted Connections */}
      <div className="lg:col-span-5 space-y-5">
        {/* Received Requests */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-slate-900">
              Received Requests
            </h3>
            <span className="text-xs font-mono font-semibold text-teal-700 tabular-nums">
              {receivedPending.length}
            </span>
          </div>

          {receivedPending.length === 0 ? (
            <p className="text-xs text-slate-500">No pending incoming connection requests.</p>
          ) : (
            <div className="space-y-3">
              {receivedPending.map((req) => (
                <div
                  key={req.id}
                  className="p-3.5 rounded-lg border border-slate-200 bg-slate-50 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-slate-900">{req.senderName}</div>
                      <div className="text-xs text-slate-500">
                        {req.senderHomeCity ? `${req.senderHomeCity} · ` : ''}
                        Trip: {req.destination}
                      </div>
                    </div>
                    <span className="text-[11px] px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-medium">
                      Pending
                    </span>
                  </div>
                  {req.introMessage && (
                    <p className="text-xs text-slate-600 leading-relaxed">"{req.introMessage}"</p>
                  )}
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => respondPartnerConnectionRequest(req.id, 'accepted')}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium whitespace-nowrap"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Accept
                    </button>
                    <button
                      type="button"
                      onClick={() => respondPartnerConnectionRequest(req.id, 'rejected')}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-medium whitespace-nowrap"
                    >
                      <UserX className="w-3.5 h-3.5" />
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Accepted Connections */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-slate-900">
              Accepted Connections
            </h3>
            <span className="text-xs font-mono font-semibold text-navy-900 tabular-nums">
              {acceptedConnections.length}
            </span>
          </div>

          {acceptedConnections.length === 0 ? (
            <p className="text-xs text-slate-500">
              Accept a travel request or wait for a peer to accept yours to unlock real-time chat.
            </p>
          ) : (
            <div className="space-y-2.5">
              {acceptedConnections.map((conn) => {
                const { peerUid, peerName, peerCity } = getPeerInfo(conn);
                const threadId = buildCanonicalThreadId(conn.senderUid, conn.recipientUid);
                const thread = partnerThreads.find((t) => t.id === threadId);
                const unread = thread ? isThreadUnread(thread, currentUid) : false;
                const isSelected = activePartnerThreadId === threadId;
                const isBlocked = blockedPartnerUids.includes(peerUid);

                return (
                  <div
                    key={conn.id}
                    className={`p-3.5 rounded-lg border transition-colors space-y-2 ${
                      isSelected
                        ? 'border-teal-500 bg-teal-50/40'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900 truncate">
                            {peerName}
                          </span>
                          {unread && (
                            <span className="px-1.5 py-0.5 rounded bg-teal-600 text-white text-[10px] font-semibold">
                              New
                            </span>
                          )}
                          {isBlocked && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-semibold">
                              Blocked
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 truncate">
                          {peerCity ? `${peerCity} · ` : ''}
                          {conn.destination}
                        </div>
                        {thread?.lastMessageText && (
                          <div className="text-xs text-slate-600 truncate mt-1">
                            {thread.lastMessageText}
                          </div>
                        )}
                      </div>
                      <UserCheck className="w-4 h-4 text-teal-600 shrink-0" />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setActivePartnerThreadId(threadId)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-xs font-medium whitespace-nowrap"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        Open Chat
                      </button>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setSafetyTarget({ uid: peerUid, name: peerName, mode: 'report' })
                          }
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-600 hover:text-rose-700"
                        >
                          Report / Block
                        </button>
                        {confirmRemoveId === conn.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                removePartnerConnection(conn.id);
                                setConfirmRemoveId(null);
                              }}
                              className="px-2 py-1 rounded bg-rose-600 text-white text-[11px] font-medium"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRemoveId(null)}
                              className="px-2 py-1 rounded border border-slate-300 text-[11px] text-slate-600"
                            >
                              Keep
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveId(conn.id)}
                            title="Remove connection"
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-rose-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Sent Requests */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-slate-900">Sent Requests</h3>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {sentRequests.length}
            </span>
          </div>

          {sentRequests.length === 0 ? (
            <p className="text-xs text-slate-500">No outgoing connection requests yet.</p>
          ) : (
            <div className="space-y-2.5">
              {sentRequests.map((req) => (
                <div
                  key={req.id}
                  className="p-3 rounded-lg border border-slate-200 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 truncate">
                      {req.recipientName}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {req.destination} · Status:{' '}
                      <span className="font-medium capitalize">{req.status}</span>
                    </div>
                  </div>
                  {req.status === 'pending' ? (
                    <button
                      type="button"
                      onClick={() => cancelPartnerConnectionRequest(req.id)}
                      className="px-2.5 py-1 rounded-md border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      Cancel
                    </button>
                  ) : (
                    <span className="text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-600 capitalize">
                      {req.status}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Blocked Users */}
        {blockedRecords.length > 0 && (
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5">
            <h3 className="font-display text-sm font-bold text-slate-900">Blocked Travelers</h3>
            <div className="space-y-2">
              {blockedRecords.map((b) => (
                <div
                  key={b.uid}
                  className="flex items-center justify-between gap-2 text-xs p-2.5 rounded-lg bg-slate-50 border border-slate-200"
                >
                  <span className="font-medium text-slate-800">{b.name}</span>
                  <button
                    type="button"
                    onClick={() => unblockPartner(b.uid)}
                    className="text-xs font-medium text-teal-700 hover:underline"
                  >
                    Unblock
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Right Column: Real-Time Partner Messaging */}
      <div className="lg:col-span-7 space-y-4">
        {safetyTarget && (
          <div className="bg-white border border-rose-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <ShieldAlert className="w-4 h-4 text-rose-600" />
                Report or Block {safetyTarget.name}
              </div>
              <button type="button" onClick={() => setSafetyTarget(null)}>
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSafetyTarget({ ...safetyTarget, mode: 'report' })}
                className={`px-3 py-1 rounded text-xs font-medium border ${
                  safetyTarget.mode === 'report'
                    ? 'bg-rose-600 border-rose-600 text-white'
                    : 'border-slate-300 text-slate-700'
                }`}
              >
                Report
              </button>
              <button
                type="button"
                onClick={() => setSafetyTarget({ ...safetyTarget, mode: 'block' })}
                className={`px-3 py-1 rounded text-xs font-medium border ${
                  safetyTarget.mode === 'block'
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'border-slate-300 text-slate-700'
                }`}
              >
                Block
              </button>
            </div>
            <select
              value={safetyReason}
              onChange={(e) => setSafetyReason(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              {PARTNER_REPORT_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={safetyDetails}
              onChange={(e) => setSafetyDetails(e.target.value)}
              placeholder="Optional context..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSafetyTarget(null)}
                className="px-3 py-1.5 rounded border border-slate-300 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await blockOrReportPartner({
                    targetUid: safetyTarget.uid,
                    targetName: safetyTarget.name,
                    actionType: safetyTarget.mode,
                    reason: safetyReason,
                    details: safetyDetails,
                  });
                  setSafetyTarget(null);
                  setSafetyDetails('');
                }}
                className="px-3.5 py-1.5 rounded bg-rose-600 text-white text-xs font-medium"
              >
                Submit
              </button>
            </div>
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-xl flex flex-col h-[560px]">
          {!activeConnection || !activePeer ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-500">
                <Lock className="w-5 h-5" />
              </div>
              <h3 className="font-display text-base font-bold text-slate-900">
                Accepted Connection Required for Chat
              </h3>
              <p className="text-xs text-slate-500 max-w-sm">
                Real-time messaging is strictly enabled for accepted travel partner connections.
                Accept an incoming request or select an accepted traveler to start chatting.
              </p>
            </div>
          ) : (
            <>
              {/* Chat Header */}
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
                <div>
                  <div className="font-display text-sm font-bold text-slate-900">
                    {activePeer.peerName}
                  </div>
                  <div className="text-xs text-slate-500">
                    Trip Coordination · {activeConnection.destination}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSafetyTarget({
                        uid: activePeer.peerUid,
                        name: activePeer.peerName,
                        mode: 'block',
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-600 hover:text-rose-700"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    Block / Report
                  </button>
                </div>
              </div>

              {/* Message History */}
              <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-slate-50/60">
                {activePartnerMessages.length === 0 ? (
                  <div className="text-center py-12 text-xs text-slate-500">
                    You are connected with {activePeer.peerName}. Send a message to start planning
                    dates, stays, or sightseeing together.
                  </div>
                ) : (
                  activePartnerMessages.map((msg) => {
                    const isMine = msg.senderUid === currentUid;
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                      >
                        <div className="text-[11px] text-slate-500 mb-1 flex items-center gap-1.5">
                          <span className="font-medium text-slate-700">
                            {isMine ? 'You' : msg.senderName}
                          </span>
                          <Clock className="w-3 h-3 text-slate-400" />
                          <span>{formatMessageTime(msg.sentAtIso)}</span>
                        </div>
                        <div
                          className={`max-w-[80%] px-3.5 py-2.5 rounded-xl text-sm leading-relaxed ${
                            isMine
                              ? 'bg-navy-900 text-white'
                              : 'bg-white border border-slate-200 text-slate-800'
                          }`}
                        >
                          {msg.text}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Composer */}
              {activePeerBlocked ? (
                <div className="p-4 border-t border-slate-200 bg-rose-50 text-xs text-rose-800 flex items-center justify-between gap-3">
                  <span>You blocked {activePeer.peerName}. Unblock to resume messaging.</span>
                  <button
                    type="button"
                    onClick={() => unblockPartner(activePeer.peerUid)}
                    className="px-3 py-1 rounded bg-white border border-rose-200 text-rose-800 font-medium"
                  >
                    Unblock
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={handleSend}
                  className="p-3.5 border-t border-slate-200 bg-white space-y-2"
                >
                  {chatError && (
                    <div className="text-xs text-rose-700">{chatError}</div>
                  )}
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={messageInput}
                      onChange={(e) => setMessageInput(e.target.value)}
                      placeholder={`Message ${activePeer.peerName}...`}
                      maxLength={1200}
                      className="flex-1 px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                    <button
                      type="submit"
                      disabled={sendingMsg || !messageInput.trim()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-sm font-medium whitespace-nowrap"
                    >
                      <Send className="w-4 h-4" />
                      Send
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
