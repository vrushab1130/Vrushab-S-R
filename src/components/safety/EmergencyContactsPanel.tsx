import React, { useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  Mail,
  MessageSquare,
  PhoneCall,
  Plus,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import type { TrustedContact } from '../../types/travel';
import {
  buildMailtoShareHref,
  buildSmsShareHref,
  buildSosSharePayload,
  sanitizePhoneHref,
} from '../../utils/safety';
import { validateTrustedContact } from '../../utils/validation';

interface EmergencyContactsPanelProps {
  contacts: TrustedContact[];
  travelerName: string;
  coords: { lat: number; lng: number } | null;
  locationLabel: string;
  onAddContact: (contact: Omit<TrustedContact, 'id' | 'userId'>) => Promise<void>;
  onUpdateContact: (
    contactId: string,
    contact: Omit<TrustedContact, 'id' | 'userId'>,
  ) => Promise<void>;
  onDeleteContact: (contactId: string) => Promise<void>;
}

export function EmergencyContactsPanel({
  contacts,
  travelerName,
  coords,
  locationLabel,
  onAddContact,
  onUpdateContact,
  onDeleteContact,
}: EmergencyContactsPanelProps) {
  const [name, setName] = useState('');
  const [relationship, setRelationship] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editRel, setEditRel] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editError, setEditError] = useState('');

  const [shareMenuContactId, setShareMenuContactId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [shareStatus, setShareStatus] = useState('');

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const check = validateTrustedContact({ name, relationship, phone, email });
    if (!check.valid) {
      setFormError(check.error || 'Please check contact details.');
      return;
    }
    setSaving(true);
    try {
      await onAddContact({
        name: name.trim(),
        relationship: relationship.trim(),
        phone: phone.trim(),
        email: email.trim(),
      });
      setName('');
      setRelationship('');
      setPhone('');
      setEmail('');
    } catch {
      setFormError('Unable to save contact right now. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const beginEdit = (c: TrustedContact) => {
    setEditingId(c.id);
    setEditName(c.name);
    setEditRel(c.relationship);
    setEditPhone(c.phone);
    setEditEmail(c.email || '');
    setEditError('');
  };

  const handleSaveEdit = async (e: React.FormEvent, contactId: string) => {
    e.preventDefault();
    setEditError('');
    const check = validateTrustedContact({
      name: editName,
      relationship: editRel,
      phone: editPhone,
      email: editEmail,
    });
    if (!check.valid) {
      setEditError(check.error || 'Invalid contact details.');
      return;
    }
    setSaving(true);
    try {
      await onUpdateContact(contactId, {
        name: editName.trim(),
        relationship: editRel.trim(),
        phone: editPhone.trim(),
        email: editEmail.trim(),
      });
      setEditingId(null);
    } catch {
      setEditError('Failed to update contact.');
    } finally {
      setSaving(false);
    }
  };

  const handleNativeShareForContact = async (c: TrustedContact) => {
    const payload = buildSosSharePayload({
      travelerName,
      contactName: c.name,
      coords,
      locationLabel,
    });
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: payload.title,
          text: payload.message,
          ...(payload.mapsUrl ? { url: payload.mapsUrl } : {}),
        });
        setShareStatus(`Opened device share dialog for ${c.name}.`);
        return;
      } catch {
        // User canceled or unsupported
      }
    }
    setShareMenuContactId((prev) => (prev === c.id ? null : c.id));
  };

  const handleCopyForContact = async (c: TrustedContact) => {
    const payload = buildSosSharePayload({
      travelerName,
      contactName: c.name,
      coords,
      locationLabel,
    });
    try {
      await navigator.clipboard.writeText(payload.message);
      setCopiedId(c.id);
      setShareStatus(`Emergency location message for ${c.name} copied to clipboard.`);
      setTimeout(() => setCopiedId(null), 2200);
    } catch {
      setShareStatus('Clipboard unavailable — open SMS or Email below to send manually.');
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-base font-bold text-slate-900">
            Emergency Contacts ({contacts.length})
          </h3>
          <p className="text-xs text-slate-500">
            Save family or companions to call quickly or share your location explicitly when needed.
          </p>
        </div>
      </div>

      {shareStatus && (
        <div
          role="status"
          className="px-3 py-2 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-900 flex items-center justify-between gap-2"
        >
          <span>{shareStatus}</span>
          <button
            type="button"
            onClick={() => setShareStatus('')}
            aria-label="Dismiss status message"
            className="text-teal-700 hover:text-teal-900"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {contacts.length === 0 ? (
        <p className="text-xs text-slate-500 py-5 text-center border border-dashed border-slate-200 rounded-lg">
          No emergency contacts saved yet. Add your primary emergency contact below.
        </p>
      ) : (
        <div className="divide-y divide-slate-100">
          {contacts.map((c) => {
            const telHref = sanitizePhoneHref(c.phone);
            const payload = buildSosSharePayload({
              travelerName,
              contactName: c.name,
              coords,
              locationLabel,
            });
            const smsHref = buildSmsShareHref(c.phone, payload.message);
            const mailHref = buildMailtoShareHref(c.email, payload.title, payload.message);
            const isEditing = editingId === c.id;
            const showShareOptions = shareMenuContactId === c.id;

            if (isEditing) {
              return (
                <form
                  key={c.id}
                  onSubmit={(e) => void handleSaveEdit(e, c.id)}
                  className="py-4 space-y-3 bg-slate-50/70 px-3 rounded-lg"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-800">Edit Contact</span>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="text-xs text-slate-500 hover:text-slate-800"
                    >
                      Cancel
                    </button>
                  </div>
                  {editError && (
                    <div role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded px-2.5 py-1.5">
                      {editError}
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      placeholder="Full Name"
                      aria-label="Edit contact name"
                      className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    />
                    <input
                      type="text"
                      value={editRel}
                      onChange={(e) => setEditRel(e.target.value)}
                      placeholder="Relationship"
                      aria-label="Edit relationship"
                      className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    />
                    <input
                      type="tel"
                      value={editPhone}
                      onChange={(e) => setEditPhone(e.target.value)}
                      placeholder="Phone Number"
                      aria-label="Edit phone number"
                      className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    />
                    <input
                      type="email"
                      value={editEmail}
                      onChange={(e) => setEditEmail(e.target.value)}
                      placeholder="Email (optional)"
                      aria-label="Edit email"
                      className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={saving}
                      className="px-3.5 py-1.5 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-xs font-semibold disabled:opacity-60"
                    >
                      Save Changes
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              );
            }

            return (
              <div key={c.id} className="py-3.5 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 flex flex-wrap items-center gap-1.5">
                      <span>{c.name}</span>
                      <span className="text-xs font-normal text-slate-500">· {c.relationship}</span>
                    </div>
                    <div className="text-xs text-slate-600 flex flex-wrap items-center gap-2 mt-0.5">
                      <span className="font-mono tabular-nums">{c.phone}</span>
                      {c.email && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{c.email}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {telHref && (
                      <a
                        href={telHref}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                      >
                        <PhoneCall className="w-3.5 h-3.5" />
                        Call
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleNativeShareForContact(c)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      Share Location
                    </button>
                    <button
                      type="button"
                      aria-label={`Edit contact ${c.name}`}
                      onClick={() => beginEdit(c)}
                      className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove contact ${c.name}`}
                      onClick={() => void onDeleteContact(c.id)}
                      className="p-1.5 rounded-lg border border-slate-200 text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {showShareOptions && (
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-xs">
                    <div className="font-medium text-slate-700">
                      Choose how to share your location with {c.name} (requires your tap to send):
                    </div>
                    <p className="font-mono text-[11px] text-slate-600 break-all bg-white p-2 rounded border border-slate-200">
                      {payload.message}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      {smsHref && (
                        <a
                          href={smsHref}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-medium"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          Open SMS App
                        </a>
                      )}
                      {mailHref && (
                        <a
                          href={mailHref}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-medium"
                        >
                          <Mail className="w-3.5 h-3.5" />
                          Send Email
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleCopyForContact(c)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-medium"
                      >
                        {copiedId === c.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedId === c.id ? 'Copied' : 'Copy Message'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <form onSubmit={(e) => void handleAddSubmit(e)} className="pt-4 border-t border-slate-100 space-y-3">
        <div className="text-xs font-semibold text-slate-800">Add Emergency Contact</div>
        {formError && (
          <div role="alert" className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
            {formError}
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Full Name"
            aria-label="Emergency contact name"
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
          <input
            type="text"
            value={relationship}
            onChange={(e) => setRelationship(e.target.value)}
            placeholder="Relationship (e.g., Parent, Partner)"
            aria-label="Relationship"
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Phone (+91 98765 43210)"
            aria-label="Contact phone number"
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email (optional)"
            aria-label="Contact email"
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold transition-colors disabled:opacity-60"
        >
          <Plus className="w-3.5 h-3.5" />
          Save Emergency Contact
        </button>
      </form>
    </div>
  );
}
