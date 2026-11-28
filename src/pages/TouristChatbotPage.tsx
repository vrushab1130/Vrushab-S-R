import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Backpack,
  CalendarPlus,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Globe,
  History,
  Info,
  MessageSquare,
  MessageSquarePlus,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Utensils,
  Wallet,
  X,
} from 'lucide-react';
import { useTravel } from '../context/TravelContext';
import { DESTINATION_GUIDES } from '../data/travelData';
import { auth } from '../services/firebase';
import type {
  AssistantLanguage,
  AssistantToolMode,
  ChatConversation,
  ChatMessage,
  DestinationCardItem,
  ItineraryRecommendationDraft,
} from '../types/travel';
import {
  applyRecommendationToTrip,
  buildSmartToolPrompt,
  buildTripContextForChat,
  buildUserPreferencesSummary,
  deriveConversationTitle,
  getLanguageOption,
  SMART_TOOL_MODES,
  TRIP_QUICK_ACTIONS,
} from '../utils/assistant';
import { formatWholeCurrency } from '../utils/budget';
import { AddToItineraryModal } from '../components/assistant/AddToItineraryModal';
import { ChatHistorySidebar } from '../components/assistant/ChatHistorySidebar';
import { DestinationRecommendationCards } from '../components/assistant/DestinationRecommendationCards';

function formatMessageTime(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function makeWelcomeMessage(destinationLabel: string): ChatMessage {
  const destHint =
    destinationLabel && destinationLabel !== 'Global'
      ? `Ask me anything about ${destinationLabel} — attractions, food, culture, local transit, packing, or budgets.`
      : 'Tell me where you are planning to travel, or link a saved trip on the left — I will remember your destination across follow-up questions.';
  return {
    id: `welcome_${Date.now()}`,
    role: 'assistant',
    content: `Hello! I am your TRAVELGURU AI Tourist Assistant. ${destHint}`,
    timestamp: formatMessageTime(),
  };
}

const TOOL_ICONS: Record<AssistantToolMode, React.ComponentType<{ className?: string }>> = {
  general: MessageSquare,
  packing: Backpack,
  budget: Wallet,
  cultural: Compass,
  preparation: ShieldCheck,
  food: Utensils,
};

export function TouristChatbotPage() {
  const {
    selectedDestinationSlug,
    userProfile,
    trips,
    saveTrip,
    latestGeneratedTrip,
    savedDestinations,
    toggleSavedDestination,
    chatConversations,
    saveChatConversation,
    renameChatConversation,
    deleteChatConversation,
    guideAiPrefill,
    setGuideAiPrefill,
    navigate,
  } = useTravel();

  const defaultGuide =
    DESTINATION_GUIDES.find((d) => d.slug === selectedDestinationSlug) || DESTINATION_GUIDES[0];
  const initialDest = defaultGuide ? `${defaultGuide.name}, ${defaultGuide.country}` : 'Global';

  const [activeConvId, setActiveConvId] = useState<string>(
    () => chatConversations[0]?.id || `chat_${Date.now()}`,
  );
  const [convTitle, setConvTitle] = useState<string>(
    () => chatConversations[0]?.title || 'New Travel Chat',
  );
  const [createdAtIso, setCreatedAtIso] = useState<string>(
    () => chatConversations[0]?.createdAtIso || new Date().toISOString(),
  );
  const [destinationContext, setDestinationContext] = useState<string>(
    () => chatConversations[0]?.destinationContext || initialDest,
  );
  const [linkedTripId, setLinkedTripId] = useState<string>(
    () => chatConversations[0]?.linkedTripId || '',
  );
  const [language, setLanguage] = useState<AssistantLanguage>(
    () => chatConversations[0]?.language || 'English',
  );
  const [toolMode, setToolMode] = useState<AssistantToolMode>('general');
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    chatConversations[0]?.messages?.length
      ? chatConversations[0].messages
      : [makeWelcomeMessage(initialDest)],
  );

  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [itineraryDraft, setItineraryDraft] = useState<ItineraryRecommendationDraft | null>(null);
  const [statusBanner, setStatusBanner] = useState('');

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }, 80);
    return () => clearTimeout(timer);
  }, [messages.length, loading]);

  useEffect(() => {
    if (!guideAiPrefill) return;
    const { destination, question } = guideAiPrefill;
    setGuideAiPrefill(null);
    const newId = `chat_${Date.now()}`;
    setActiveConvId(newId);
    setConvTitle(`Guide: ${destination.slice(0, 60)}`);
    setCreatedAtIso(new Date().toISOString());
    setDestinationContext(destination);
    setLinkedTripId('');
    setToolMode('general');
    setMessages([makeWelcomeMessage(destination)]);
    setInput(question);
    setError('');
  }, [guideAiPrefill, setGuideAiPrefill]);

  const linkedTripObj = useMemo(() => {
    if (!linkedTripId) return null;
    if (linkedTripId.startsWith('draft:') && latestGeneratedTrip) {
      return latestGeneratedTrip;
    }
    return trips.find((t) => t.id === linkedTripId) || null;
  }, [linkedTripId, trips, latestGeneratedTrip]);

  const tripContextPayload = useMemo(
    () => buildTripContextForChat(linkedTripObj),
    [linkedTripObj],
  );

  const persistConversation = async (next: {
    id?: string;
    title?: string;
    destinationContext?: string;
    linkedTripId?: string;
    language?: AssistantLanguage;
    messages: ChatMessage[];
  }) => {
    const targetId = next.id || activeConvId;
    const targetDest = (next.destinationContext ?? destinationContext).trim() || 'Global';
    const targetTitle = (next.title ?? convTitle).trim() || 'New Travel Chat';
    const targetLang = next.language ?? language;
    const targetTripId = next.linkedTripId ?? linkedTripId;

    await saveChatConversation({
      id: targetId,
      title: targetTitle,
      destinationContext: targetDest,
      ...(targetTripId ? { linkedTripId: targetTripId } : {}),
      language: targetLang,
      messages: next.messages,
      createdAtIso,
      updatedAtIso: new Date().toISOString(),
    });
  };

  const handleNewChat = () => {
    if (loading) return;
    const newId = `chat_${Date.now()}`;
    const nextDest = linkedTripObj
      ? 'plan' in linkedTripObj
        ? linkedTripObj.plan.resolvedDestination || linkedTripObj.destination
        : linkedTripObj.resolvedDestination || linkedTripObj.destination
      : initialDest;
    const welcome = makeWelcomeMessage(nextDest);
    setActiveConvId(newId);
    setConvTitle('New Travel Chat');
    setCreatedAtIso(new Date().toISOString());
    setDestinationContext(nextDest);
    setToolMode('general');
    setMessages([welcome]);
    setError('');
    setMobileSidebarOpen(false);
  };

  const handleSelectConversation = (conv: ChatConversation) => {
    if (loading) return;
    setActiveConvId(conv.id);
    setConvTitle(conv.title);
    setCreatedAtIso(conv.createdAtIso);
    setDestinationContext(conv.destinationContext);
    setLinkedTripId(conv.linkedTripId || '');
    setLanguage(conv.language);
    setMessages(
      conv.messages.length > 0 ? conv.messages : [makeWelcomeMessage(conv.destinationContext)],
    );
    setError('');
    setMobileSidebarOpen(false);
  };

  const handleDeleteConversation = async (convId: string) => {
    await deleteChatConversation(convId);
    if (convId === activeConvId) {
      const remaining = chatConversations.filter((c) => c.id !== convId);
      if (remaining.length > 0) {
        handleSelectConversation(remaining[0]);
      } else {
        handleNewChat();
      }
    }
  };

  const handleRenameConversation = async (convId: string, newTitle: string) => {
    await renameChatConversation(convId, newTitle);
    if (convId === activeConvId) {
      setConvTitle(newTitle);
    }
  };

  const handleClearConversation = async () => {
    if (loading) return;
    const cleared: ChatMessage[] = [
      {
        id: `reset_${Date.now()}`,
        role: 'assistant',
        content: `Conversation cleared. Ask me anything about ${destinationContext || 'your next destination'}!`,
        timestamp: formatMessageTime(),
      },
    ];
    setMessages(cleared);
    setError('');
    await persistConversation({ messages: cleared });
  };

  const handleLinkedTripChange = (nextTripId: string) => {
    setLinkedTripId(nextTripId);
    if (!nextTripId) return;
    if (nextTripId.startsWith('draft:') && latestGeneratedTrip) {
      const d = latestGeneratedTrip.plan.resolvedDestination || latestGeneratedTrip.destination;
      setDestinationContext(d);
    } else {
      const found = trips.find((t) => t.id === nextTripId);
      if (found) {
        setDestinationContext(found.resolvedDestination || found.destination);
      }
    }
  };

  const runAssistantTurn = async (
    text: string,
    opts?: {
      toolOverride?: AssistantToolMode;
      regenerateAiMessageId?: string;
    },
  ) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    const effectiveTool = opts?.toolOverride ?? toolMode;
    setError('');
    setMobileSidebarOpen(false);

    let workingMessages: ChatMessage[];
    if (opts?.regenerateAiMessageId) {
      const targetIdx = messages.findIndex((m) => m.id === opts.regenerateAiMessageId);
      workingMessages = targetIdx > 0 ? messages.slice(0, targetIdx) : [...messages];
      setMessages(workingMessages);
    } else {
      const userMsg: ChatMessage = {
        id: `u_${Date.now()}`,
        role: 'user',
        content: trimmed,
        timestamp: formatMessageTime(),
        language,
        toolMode: effectiveTool,
      };
      workingMessages = [...messages, userMsg];
      setMessages(workingMessages);
      setInput('');
    }

    setLoading(true);
    try {
      const idToken = auth.currentUser ? await auth.currentUser.getIdToken() : null;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (idToken) headers.Authorization = `Bearer ${idToken}`;

      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          destination: destinationContext.trim() || 'Global',
          message: trimmed,
          language,
          toolMode: effectiveTool,
          history: workingMessages
            .filter((m) => !m.id.startsWith('welcome_') && !m.id.startsWith('reset_'))
            .slice(-12)
            .map((m) => ({ role: m.role, content: m.content })),
          userPreferencesSummary: buildUserPreferencesSummary(userProfile),
          tripContext: tripContextPayload,
        }),
      });

      const payload = (await res.json()) as {
        reply?: string;
        detectedDestination?: string;
        destinationCards?: DestinationCardItem[];
        suggestedFollowUps?: string[];
        itinerarySuggestion?: ItineraryRecommendationDraft;
        liveInfoNotice?: string;
        error?: string;
      };

      if (!res.ok || !payload.reply) {
        throw new Error(payload.error || 'Assistant did not return a response.');
      }

      const resolvedDest =
        payload.detectedDestination && payload.detectedDestination.trim()
          ? payload.detectedDestination.trim()
          : destinationContext;

      if (resolvedDest && resolvedDest !== destinationContext) {
        setDestinationContext(resolvedDest);
      }

      const aiMsg: ChatMessage = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        content: payload.reply,
        timestamp: formatMessageTime(),
        language,
        toolMode: effectiveTool,
        detectedDestination: resolvedDest,
        destinationCards: payload.destinationCards || [],
        suggestedFollowUps: payload.suggestedFollowUps || [],
        ...(payload.itinerarySuggestion ? { itinerarySuggestion: payload.itinerarySuggestion } : {}),
        ...(payload.liveInfoNotice ? { liveInfoNotice: payload.liveInfoNotice } : {}),
        ...(opts?.regenerateAiMessageId ? { regenerated: true } : {}),
      };

      const finalMessages = [...workingMessages, aiMsg];
      setMessages(finalMessages);

      const nextTitle =
        convTitle === 'New Travel Chat' || !chatConversations.some((c) => c.id === activeConvId)
          ? deriveConversationTitle(trimmed, resolvedDest)
          : convTitle;
      if (nextTitle !== convTitle) {
        setConvTitle(nextTitle);
      }

      await persistConversation({
        title: nextTitle,
        destinationContext: resolvedDest,
        messages: finalMessages,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to reach the Gemini AI Tourist Assistant right now.',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runAssistantTurn(input);
  };

  const handleSmartToolClick = (mode: AssistantToolMode) => {
    setToolMode(mode);
    if (mode === 'general' || loading) return;
    const budgetHint = linkedTripObj
      ? formatWholeCurrency(linkedTripObj.budget, linkedTripObj.currency)
      : undefined;
    const toolPrompt = buildSmartToolPrompt(mode, destinationContext, budgetHint);
    runAssistantTurn(toolPrompt, { toolOverride: mode });
  };

  const handleRegenerate = (aiMessageId: string) => {
    const aiIdx = messages.findIndex((m) => m.id === aiMessageId);
    if (aiIdx <= 0) return;
    let prevUser: ChatMessage | undefined;
    for (let i = aiIdx - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'user') {
        prevUser = messages[i];
        break;
      }
    }
    if (!prevUser) return;
    runAssistantTurn(prevUser.content, {
      toolOverride: prevUser.toolMode || toolMode,
      regenerateAiMessageId: aiMessageId,
    });
  };

  const handleCopy = async (msgId: string, content: string) => {
    let copied = false;
    try {
      const el = document.createElement('textarea');
      el.value = content;
      el.setAttribute('readonly', '');
      el.style.position = 'fixed';
      el.style.left = '-9999px';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.focus();
      el.select();
      copied = document.execCommand('copy');
      document.body.removeChild(el);
    } catch {
      copied = false;
    }

    if (!copied && navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(content);
        copied = true;
      } catch {
        copied = false;
      }
    }

    if (copied) {
      setCopiedId(msgId);
      setTimeout(() => {
        setCopiedId((cur) => (cur === msgId ? null : cur));
      }, 2000);
    }
  };

  const handleSaveDestinationCard = async (card: DestinationCardItem) => {
    const slug = `${card.placeName}-${card.location}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 72);
    const countryPart = card.location.split(',').slice(-1)[0]?.trim() || card.location;
    await toggleSavedDestination(slug, card.placeName, countryPart, card.description);
    setStatusBanner(`Updated saved destinations for ${card.placeName}.`);
    setTimeout(() => setStatusBanner(''), 3500);
  };

  const handleRequestAddCardToTrip = (card: DestinationCardItem) => {
    const categoryMap: ItineraryRecommendationDraft['category'] =
      card.category.toLowerCase().includes('food') || card.category.toLowerCase().includes('dining')
        ? 'food'
        : card.category.toLowerCase().includes('beach') || card.category.toLowerCase().includes('leisure')
          ? 'leisure'
          : 'sightseeing';
    setItineraryDraft({
      title: card.placeName,
      description: `${card.description} (${card.whyVisit})`,
      location: card.location,
      category: categoryMap,
      suggestedTimeSlot: categoryMap === 'food' ? 'afternoon' : 'morning',
      suggestedTimeRange: categoryMap === 'food' ? '01:00 PM – 02:30 PM' : '09:30 AM – 11:30 AM',
      estimatedCost: 0,
      dayNumber: 1,
    });
  };

  const handleConfirmItineraryAdd = async (
    targetTripId: string,
    dayNumber: number,
    slot: 'morning' | 'afternoon' | 'evening',
  ) => {
    if (!itineraryDraft) return;
    const targetTrip = trips.find((t) => t.id === targetTripId);
    if (!targetTrip) return;

    const updatedTrip = applyRecommendationToTrip(targetTrip, itineraryDraft, dayNumber, slot);
    await saveTrip(updatedTrip);
    setStatusBanner(`Added "${itineraryDraft.title}" to Day ${dayNumber} of "${targetTrip.title}".`);
    setTimeout(() => setStatusBanner(''), 4500);
  };

  const activeLangOption = getLanguageOption(language);

  const sidebarContent = (
    <ChatHistorySidebar
      conversations={chatConversations}
      activeConversationId={activeConvId}
      onSelectConversation={handleSelectConversation}
      onNewChat={handleNewChat}
      onRenameConversation={handleRenameConversation}
      onDeleteConversation={handleDeleteConversation}
      destinationContext={destinationContext}
      onDestinationContextChange={setDestinationContext}
      language={language}
      onLanguageChange={setLanguage}
      trips={trips}
      latestGeneratedTrip={latestGeneratedTrip}
      linkedTripId={linkedTripId}
      onLinkedTripChange={handleLinkedTripChange}
      loading={loading}
      onQuickPrompt={(q) => runAssistantTurn(q)}
    />
  );

  return (
    <div className="space-y-4">
      {statusBanner && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-teal-50 border border-teal-200 text-xs text-teal-900"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
            <span>{statusBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusBanner('')}
            className="text-teal-700 hover:text-teal-950 font-medium"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Mobile Sidebar Drawer */}
      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-navy-950/60 backdrop-blur-xs"
            onClick={() => setMobileSidebarOpen(false)}
          />
          <div className="relative w-80 max-w-[88vw] bg-slate-50 h-full overflow-y-auto p-4 z-10 shadow-xl">
            <div className="flex items-center justify-between mb-3">
              <span className="font-display text-sm font-bold text-slate-900">
                History & Context
              </span>
              <button
                type="button"
                onClick={() => setMobileSidebarOpen(false)}
                aria-label="Close history panel"
                className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {sidebarContent}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:block lg:col-span-4">{sidebarContent}</aside>

        {/* Main Chat Workspace */}
        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl flex flex-col min-h-[680px] max-h-[82vh] overflow-hidden">
          {/* Header */}
          <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setMobileSidebarOpen(true)}
                aria-label="Open chat history and context"
                className="lg:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 shrink-0"
              >
                <History className="w-3.5 h-3.5" />
                History
              </button>
              <div className="min-w-0">
                <div className="font-display text-sm font-bold text-slate-900 truncate">
                  {destinationContext && destinationContext !== 'Global'
                    ? `AI Guide · ${destinationContext}`
                    : 'AI Tourist Assistant'}
                </div>
                <div className="text-[11px] text-slate-500 flex items-center gap-1.5 truncate">
                  <Globe className="w-3 h-3 text-teal-600 shrink-0" />
                  <span>
                    {activeLangOption.englishLabel} ({activeLangOption.nativeLabel})
                  </span>
                  {linkedTripObj && (
                    <>
                      <span>·</span>
                      <span className="truncate">Trip: {linkedTripObj.title}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleNewChat}
                disabled={loading}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:border-slate-300 text-xs font-medium text-slate-700 disabled:opacity-50"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">New Chat</span>
              </button>
              <button
                type="button"
                onClick={handleClearConversation}
                disabled={loading}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:border-rose-200 hover:text-rose-700 text-xs font-medium text-slate-600 disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            </div>
          </div>

          {/* Smart Travel Tools Bar */}
          <div className="px-4 sm:px-6 py-2.5 bg-slate-50 border-b border-slate-200 space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setToolMode('general')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  toolMode === 'general'
                    ? 'bg-navy-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-700 hover:border-slate-300'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                General Guide
              </button>
              {SMART_TOOL_MODES.map((tool) => {
                const Icon = TOOL_ICONS[tool.mode];
                const active = toolMode === tool.mode;
                return (
                  <button
                    key={tool.mode}
                    type="button"
                    disabled={loading}
                    onClick={() => handleSmartToolClick(tool.mode)}
                    title={tool.shortDesc}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors disabled:opacity-50 ${
                      active
                        ? 'bg-teal-600 text-white'
                        : 'bg-white border border-slate-200 text-slate-700 hover:border-teal-300 hover:bg-teal-50/40'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {tool.label}
                  </button>
                );
              })}
            </div>

            {/* Trip Planner Quick Actions */}
            <div className="flex flex-wrap items-center gap-1.5">
              {TRIP_QUICK_ACTIONS.map((act) => (
                <button
                  key={act.label}
                  type="button"
                  disabled={loading}
                  onClick={() =>
                    runAssistantTurn(
                      act.prompt(destinationContext.trim() || 'my destination'),
                    )
                  }
                  className="px-2.5 py-1 rounded-md bg-white border border-slate-200 hover:border-teal-300 text-[11px] font-medium text-slate-600 hover:text-teal-800 whitespace-nowrap transition-colors disabled:opacity-50"
                >
                  {act.label}
                </button>
              ))}
            </div>
          </div>

          {/* Chat Messages Thread */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 bg-slate-50/40">
            {messages.map((m, idx) => {
              const isUser = m.role === 'user';
              const isLatestAi = !isUser && idx === messages.length - 1;
              const isGreeting = m.id.startsWith('welcome_') || m.id.startsWith('reset_');

              return (
                <div
                  key={m.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    data-testid="chat-message-bubble"
                    data-role={m.role}
                    className={`max-w-[92%] sm:max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-line ${
                      isUser
                        ? 'bg-navy-900 text-white'
                        : 'bg-white border border-slate-200 text-slate-900 shadow-2xs'
                    }`}
                  >
                    {m.content}
                  </div>

                  {/* Action bar & timestamps */}
                  <div className="mt-1.5 px-1 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                    <span>{m.timestamp}</span>
                    {!isUser && m.language && m.language !== 'English' && (
                      <span>· {m.language}</span>
                    )}
                    {!isUser && m.regenerated && <span>· Regenerated</span>}

                    {!isUser && !isGreeting && (
                      <div className="inline-flex items-center gap-2 ml-1">
                        <button
                          type="button"
                          onClick={() => handleCopy(m.id, m.content)}
                          className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900 font-medium"
                        >
                          {copiedId === m.id ? (
                            <>
                              <Check className="w-3 h-3 text-teal-600" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              Copy
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() => handleRegenerate(m.id)}
                          className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900 font-medium disabled:opacity-50"
                        >
                          <RefreshCw className="w-3 h-3" />
                          Regenerate
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Live Info / Weather Notice */}
                  {!isUser && m.liveInfoNotice && (
                    <div className="mt-2 max-w-[92%] sm:max-w-[85%] flex items-start gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                      <Info className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                      <span>{m.liveInfoNotice}</span>
                    </div>
                  )}

                  {/* Destination Cards */}
                  {!isUser && m.destinationCards && m.destinationCards.length > 0 && (
                    <div className="w-full">
                      <DestinationRecommendationCards
                        cards={m.destinationCards}
                        savedDestinations={savedDestinations}
                        onToggleSaveDestination={handleSaveDestinationCard}
                        onRequestAddToItinerary={handleRequestAddCardToTrip}
                      />
                    </div>
                  )}

                  {/* Actionable Itinerary Suggestion */}
                  {!isUser && m.itinerarySuggestion && (
                    <div className="mt-2.5 max-w-[92%] sm:max-w-[85%] flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-teal-50/70 border border-teal-200">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-teal-950 truncate">
                          Itinerary Suggestion: {m.itinerarySuggestion.title}
                        </div>
                        <div className="text-[11px] text-teal-800 truncate">
                          {m.itinerarySuggestion.location} · {m.itinerarySuggestion.suggestedTimeRange}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setItineraryDraft(m.itinerarySuggestion!)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium shrink-0 transition-colors"
                      >
                        <CalendarPlus className="w-3.5 h-3.5" />
                        Send to Saved Itinerary
                      </button>
                    </div>
                  )}

                  {/* Suggested Follow-up Questions on latest AI message */}
                  {isLatestAi &&
                    m.suggestedFollowUps &&
                    m.suggestedFollowUps.length > 0 &&
                    !loading && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {m.suggestedFollowUps.map((q) => (
                          <button
                            key={q}
                            type="button"
                            onClick={() => runAssistantTurn(q)}
                            className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-teal-400 hover:bg-teal-50/40 text-xs text-slate-700 transition-colors text-left"
                          >
                            {q}
                          </button>
                        ))}
                      </div>
                    )}
                </div>
              );
            })}

            {/* Typing Indicator Animation */}
            {loading && (
              <div
                data-testid="chat-typing-indicator"
                aria-live="polite"
                className="inline-flex items-center gap-2.5 px-4 py-3 rounded-xl bg-white border border-slate-200 text-xs text-slate-600"
              >
                <span className="flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-teal-600 animate-bounce [animation-delay:-0.3s]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-teal-600 animate-bounce [animation-delay:-0.15s]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-teal-600 animate-bounce" />
                </span>
                <span>TRAVELGURU AI is crafting your {language} guide...</span>
              </div>
            )}

            {/* Error Alert */}
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900"
              >
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-semibold">Assistant Request Issue</div>
                  <div>{error}</div>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input Composer */}
          <form onSubmit={handleSubmit} className="p-3.5 sm:p-4 border-t border-slate-200 bg-white flex gap-2">
            <label htmlFor="chat-input" className="sr-only">
              Ask a travel question
            </label>
            <input
              id="chat-input"
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={`Ask about ${destinationContext || 'any destination'} in ${language}...`}
              className="flex-1 min-w-0 px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-medium transition-colors disabled:opacity-50 shrink-0"
            >
              <Send className="w-4 h-4" />
              <span>Send</span>
            </button>
          </form>
        </section>
      </div>

      <AddToItineraryModal
        open={Boolean(itineraryDraft)}
        draft={itineraryDraft}
        trips={trips}
        defaultTripId={linkedTripId && !linkedTripId.startsWith('draft:') ? linkedTripId : undefined}
        onClose={() => setItineraryDraft(null)}
        onConfirm={handleConfirmItineraryAdd}
        onNavigatePlanner={() => navigate('planner')}
      />
    </div>
  );
}
