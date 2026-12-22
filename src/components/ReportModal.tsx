import React, { useState } from 'react';
import { X } from 'lucide-react';
import { Post, REPORT_REASONS, ReportReason } from '../types/social';

interface ReportModalProps {
  post: Post | null;
  onClose: () => void;
  onSubmit: (postId: string, reason: ReportReason, details: string) => Promise<void>;
}

export const ReportModal: React.FC<ReportModalProps> = ({ post, onClose, onSubmit }) => {
  const [reason, setReason] = useState<ReportReason>(REPORT_REASONS[0]);
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!post) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      await onSubmit(post.id, reason, details);
      setDetails('');
      setReason(REPORT_REASONS[0]);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Signaler une publication"
      onClick={onClose}
    >
      <div
        className="animate-sheet-up w-full max-w-md rounded-t-3xl bg-white p-6 pb-8 shadow-xl sm:rounded-2xl sm:pb-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" />
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-lg font-bold text-slate-900">
            Signaler cette publication
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
            aria-label="Fermer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-1 text-sm text-slate-500">
          Choisissez le motif qui décrit le mieux le problème. Votre signalement reste confidentiel.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <fieldset className="space-y-2">
            <legend className="sr-only">Motif du signalement</legend>
            {REPORT_REASONS.map((opt) => (
              <label
                key={opt}
                className={`flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 text-sm transition-colors ${
                  reason === opt
                    ? 'border-blue-600 bg-blue-50/70 font-semibold text-blue-900'
                    : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <input
                  type="radio"
                  name="report-reason"
                  value={opt}
                  checked={reason === opt}
                  onChange={() => setReason(opt)}
                  className="h-4 w-4 accent-blue-700"
                />
                <span>{opt}</span>
              </label>
            ))}
          </fieldset>

          <div>
            <label htmlFor="report-details" className="block text-xs font-semibold text-slate-700">
              Précision facultative
            </label>
            <textarea
              id="report-details"
              rows={2}
              maxLength={400}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Ajoutez un contexte utile si nécessaire..."
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] flex-1 rounded-xl bg-rose-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-rose-700 disabled:opacity-60"
            >
              {submitting ? 'Envoi...' : 'Envoyer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
