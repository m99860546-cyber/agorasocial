import React, { useState } from 'react';
import { Flag, X } from 'lucide-react';
import { FeedPost, REPORT_REASONS, ReportReason } from '../types/social';

interface ReportModalProps {
  post: FeedPost | null;
  authorLabel?: string;
  onClose: () => void;
  onSubmit: (payload: { postId: string; reason: ReportReason; details: string }) => void;
}

export const ReportModal: React.FC<ReportModalProps> = ({
  post,
  authorLabel,
  onClose,
  onSubmit,
}) => {
  const [reason, setReason] = useState<ReportReason>(REPORT_REASONS[0]);
  const [details, setDetails] = useState('');

  if (!post) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit({ postId: post.id, reason, details: details.trim() });
    setDetails('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Signaler une publication"
      onClick={onClose}
    >
      <div
        className="animate-sheet-up w-full max-w-md rounded-t-3xl bg-white p-5 pb-8 shadow-2xl sm:rounded-2xl sm:pb-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Flag className="h-4 w-4 text-rose-600" />
            <h2 className="font-display text-base font-bold text-slate-900">
              Signaler ce contenu
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
            aria-label="Fermer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {authorLabel && (
          <p className="mb-3 text-xs text-slate-500">
            Publication de <span className="font-semibold text-slate-800">{authorLabel}</span>
          </p>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            {REPORT_REASONS.map((item) => (
              <label
                key={item}
                className={`flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border px-3.5 text-sm transition-colors ${
                  reason === item
                    ? 'border-blue-700 bg-blue-50 font-semibold text-blue-900'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <input
                  type="radio"
                  name="report-reason"
                  value={item}
                  checked={reason === item}
                  onChange={() => setReason(item)}
                  className="h-4 w-4 accent-blue-700"
                />
                <span>{item}</span>
              </label>
            ))}
          </div>

          <textarea
            rows={2}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            placeholder="Précisions facultatives..."
            maxLength={300}
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
          />

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="min-h-[44px] flex-1 rounded-xl bg-rose-600 text-sm font-semibold text-white hover:bg-rose-700"
            >
              Envoyer
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
