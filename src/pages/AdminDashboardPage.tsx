import React, { useState } from 'react';
import { Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { useTravel } from '../context/TravelContext';
import { DESTINATION_GUIDES, SAMPLE_TRAVELER_PROFILES } from '../data/travelData';
import type { Announcement } from '../types/travel';

export function AdminDashboardPage() {
  const {
    isAdmin,
    trips,
    expenseGroups,
    announcements,
    publishAnnouncement,
    deleteAnnouncement,
    navigate,
  } = useTravel();

  const [title, setTitle] = useState('');
  const [destination, setDestination] = useState('Kyoto, Japan');
  const [severity, setSeverity] = useState<Announcement['severity']>('advisory');
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (title.trim().length < 4) {
      setError('Enter an advisory title of at least 4 characters.');
      return;
    }
    if (body.trim().length < 10) {
      setError('Enter advisory details of at least 10 characters.');
      return;
    }

    await publishAnnouncement({
      title: title.trim(),
      destination: destination.trim(),
      severity,
      body: body.trim(),
    });
    setTitle('');
    setBody('');
    setNotice(
      isAdmin
        ? 'Published to Cloud Firestore announcements.'
        : 'Saved locally in Demo Preview. Sign in with verified admin account to publish globally to Firestore.',
    );
  };

  return (
    <div className="space-y-6">
      <div className="bg-navy-900 text-white rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-teal-300 shrink-0 mt-0.5" />
          <div>
            <h2 className="font-display text-lg font-bold">Admin Operations Console</h2>
            <p className="text-xs text-slate-300 mt-0.5">
              {isAdmin
                ? 'Verified Administrator Session — Firestore write access active.'
                : 'Preview Mode — Cloud Firestore advisory writes are restricted to verified admin sessions.'}
            </p>
          </div>
        </div>
        {!isAdmin && (
          <button
            type="button"
            onClick={() => navigate('auth')}
            className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-medium whitespace-nowrap shrink-0"
          >
            Admin Sign In
          </button>
        )}
      </div>

      {/* Platform KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500 mb-1">Active Trips</div>
          <div className="font-display text-2xl font-bold text-slate-900 tabular-nums">
            {trips.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500 mb-1">Expense Groups</div>
          <div className="font-display text-2xl font-bold text-slate-900 tabular-nums">
            {expenseGroups.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500 mb-1">Curated Guides</div>
          <div className="font-display text-2xl font-bold text-slate-900 tabular-nums">
            {DESTINATION_GUIDES.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500 mb-1">Partner Profiles</div>
          <div className="font-display text-2xl font-bold text-slate-900 tabular-nums">
            {SAMPLE_TRAVELER_PROFILES.length}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Publish Advisory */}
        <form
          onSubmit={handlePublish}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <h3 className="font-display text-base font-bold text-slate-900">
            Publish Travel Advisory
          </h3>
          {error && (
            <div role="alert" className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
              {error}
            </div>
          )}
          {notice && (
            <div className="p-2.5 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-900">
              {notice}
            </div>
          )}

          <div>
            <label htmlFor="adm-title" className="block text-xs font-medium text-slate-700 mb-1">
              Advisory Title
            </label>
            <input
              id="adm-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Seasonal Rail Maintenance Notice"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="adm-dest" className="block text-xs font-medium text-slate-700 mb-1">
                Destination
              </label>
              <input
                id="adm-dest"
                type="text"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>
            <div>
              <label htmlFor="adm-sev" className="block text-xs font-medium text-slate-700 mb-1">
                Severity
              </label>
              <select
                id="adm-sev"
                value={severity}
                onChange={(e) => setSeverity(e.target.value as Announcement['severity'])}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="info">Info</option>
                <option value="advisory">Advisory</option>
                <option value="alert">Alert</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="adm-body" className="block text-xs font-medium text-slate-700 mb-1">
              Advisory Details
            </label>
            <textarea
              id="adm-body"
              rows={3}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Actionable guidance for travelers..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>

          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium"
          >
            <Plus className="w-3.5 h-3.5" />
            Publish Advisory
          </button>
        </form>

        {/* Destination Catalog & Advisories */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="font-display text-base font-bold text-slate-900 mb-4">
              Active Travel Advisories ({announcements.length})
            </h3>
            <div className="divide-y divide-slate-100">
              {announcements.map((ann) => (
                <div key={ann.id} className="py-3 flex items-start justify-between gap-4">
                  <div>
                    <div className="text-xs font-medium text-teal-700">
                      {ann.destination} · {ann.severity.toUpperCase()}
                    </div>
                    <div className="text-sm font-semibold text-slate-900">{ann.title}</div>
                    <p className="text-xs text-slate-600 mt-1">{ann.body}</p>
                  </div>
                  <button
                    type="button"
                    aria-label={`Delete advisory ${ann.title}`}
                    onClick={() => deleteAnnouncement(ann.id)}
                    className="p-1.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 overflow-x-auto">
            <h3 className="font-display text-base font-bold text-slate-900 mb-4">
              Destination Catalog Registry
            </h3>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="pb-2 font-medium">Destination</th>
                  <th className="pb-2 font-medium">Region</th>
                  <th className="pb-2 font-medium text-right">Attractions</th>
                  <th className="pb-2 font-medium text-right">Daily Avg</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {DESTINATION_GUIDES.map((d) => (
                  <tr key={d.slug}>
                    <td className="py-2.5 font-semibold text-slate-900">
                      {d.name}, {d.country}
                    </td>
                    <td className="py-2.5 text-slate-600">{d.region}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums">{d.attractions.length}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums">${d.dailyBudgetUsd}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
