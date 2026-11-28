import React, { useState } from 'react';
import {
  Check,
  Edit3,
  Globe,
  MapPin,
  MessageSquarePlus,
  Route,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AssistantLanguage,
  ChatConversation,
  GeneratedTripDraft,
  Trip,
} from '../../types/travel';
import {
  ASSISTANT_LANGUAGES,
  DEFAULT_STARTER_PROMPTS,
  formatTripBudgetLabel,
} from '../../utils/assistant';

interface ChatHistorySidebarProps {
  conversations: ChatConversation[];
  activeConversationId: string;
  onSelectConversation: (conv: ChatConversation) => void;
  onNewChat: () => void;
  onRenameConversation: (id: string, title: string) => void;
  onDeleteConversation: (id: string) => void;
  destinationContext: string;
  onDestinationContextChange: (dest: string) => void;
  language: AssistantLanguage;
  onLanguageChange: (lang: AssistantLanguage) => void;
  trips: Trip[];
  latestGeneratedTrip: GeneratedTripDraft | null;
  linkedTripId: string;
  onLinkedTripChange: (tripId: string) => void;
  loading: boolean;
  onQuickPrompt: (prompt: string) => void;
}

export function ChatHistorySidebar({
  conversations,
  activeConversationId,
  onSelectConversation,
  onNewChat,
  onRenameConversation,
  onDeleteConversation,
  destinationContext,
  onDestinationContextChange,
  language,
  onLanguageChange,
  trips,
  latestGeneratedTrip,
  linkedTripId,
  onLinkedTripChange,
  loading,
  onQuickPrompt,
}: ChatHistorySidebarProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');

  const startRename = (conv: ChatConversation) => {
    setEditingId(conv.id);
    setDraftTitle(conv.title);
  };

  const commitRename = (id: string) => {
    if (draftTitle.trim()) {
      onRenameConversation(id, draftTitle.trim());
    }
    setEditingId(null);
    setDraftTitle('');
  };

  return (
    <div className="space-y-5">
      {/* New Chat & Saved History */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold text-slate-900">Chat History</h2>
          <button
            type="button"
            onClick={onNewChat}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-xs font-medium transition-colors disabled:opacity-50"
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            New Chat
          </button>
        </div>

        <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
          {conversations.length === 0 ? (
            <p className="text-xs text-slate-500 py-2">
              Your conversations appear here automatically once you send a message.
            </p>
          ) : (
            conversations.map((conv) => {
              const isActive = conv.id === activeConversationId;
              const isEditing = editingId === conv.id;
              return (
                <div
                  key={conv.id}
                  className={`group rounded-lg border p-2.5 transition-colors ${
                    isActive
                      ? 'bg-teal-50/70 border-teal-300'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {isEditing ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={draftTitle}
                        onChange={(e) => setDraftTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitRename(conv.id);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        aria-label="Rename conversation title"
                        className="flex-1 min-w-0 px-2 py-1 text-xs border border-teal-400 rounded bg-white focus:outline-none"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => commitRename(conv.id)}
                        aria-label="Save conversation name"
                        className="p-1 text-teal-700 hover:bg-teal-100 rounded"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        aria-label="Cancel rename"
                        className="p-1 text-slate-500 hover:bg-slate-100 rounded"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectConversation(conv)}
                        className="flex-1 min-w-0 text-left"
                      >
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {conv.title}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">
                          {conv.destinationContext} · {conv.messages.length} msg
                          {conv.messages.length === 1 ? '' : 's'}
                        </div>
                      </button>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => startRename(conv)}
                          aria-label={`Rename ${conv.title}`}
                          title="Rename chat"
                          className="p-1 text-slate-400 hover:text-slate-700 rounded hover:bg-slate-100"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteConversation(conv.id)}
                          aria-label={`Delete ${conv.title}`}
                          title="Delete chat"
                          className="p-1 text-slate-400 hover:text-rose-600 rounded hover:bg-rose-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Trip Context, Destination & Language */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div>
          <label
            htmlFor="assistant-trip-link"
            className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 mb-1.5"
          >
            <Route className="w-3.5 h-3.5 text-teal-600" />
            Link Saved Trip Context
          </label>
          <select
            id="assistant-trip-link"
            value={linkedTripId}
            onChange={(e) => onLinkedTripChange(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500"
          >
            <option value="">General travel (no trip linked)</option>
            {latestGeneratedTrip && (
              <option value={`draft:${latestGeneratedTrip.id}`}>
                Latest Planner Draft: {latestGeneratedTrip.destination}
              </option>
            )}
            {trips.map((t) => (
              <option key={t.id} value={t.id}>
                {t.destination} — {t.title} ({formatTripBudgetLabel(t)})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="assistant-dest-input"
            className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 mb-1.5"
          >
            <MapPin className="w-3.5 h-3.5 text-teal-600" />
            Active Destination Context
          </label>
          <input
            id="assistant-dest-input"
            type="text"
            value={destinationContext}
            onChange={(e) => onDestinationContextChange(e.target.value)}
            placeholder="e.g., Goa, India or Kyoto, Japan"
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
          <p className="text-[11px] text-slate-500 mt-1">
            Auto-updates when you mention a new destination in chat.
          </p>
        </div>

        <div>
          <label
            htmlFor="assistant-language-select"
            className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 mb-1.5"
          >
            <Globe className="w-3.5 h-3.5 text-teal-600" />
            Assistant Language
          </label>
          <select
            id="assistant-language-select"
            value={language}
            onChange={(e) => onLanguageChange(e.target.value as AssistantLanguage)}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500"
          >
            {ASSISTANT_LANGUAGES.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.englishLabel} ({opt.nativeLabel})
              </option>
            ))}
          </select>
        </div>

        <div className="pt-3 border-t border-slate-100">
          <div className="text-xs font-semibold text-slate-800 mb-2">Suggested Questions</div>
          <div className="space-y-1.5">
            {DEFAULT_STARTER_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={loading}
                onClick={() => onQuickPrompt(q)}
                className="w-full text-left p-2 rounded-lg border border-slate-200 hover:border-teal-300 hover:bg-teal-50/40 text-xs text-slate-700 transition-colors disabled:opacity-50"
              >
                {q}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
