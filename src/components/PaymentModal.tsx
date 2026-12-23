import React from 'react';
import { X } from 'lucide-react';
import { FeedPost, PaymentRecord } from '../types/social';
import { PaymentPanel } from './PaymentPanel';

interface PaymentModalProps {
  post: FeedPost | null;
  authorLabel?: string;
  payments: PaymentRecord[];
  onClose: () => void;
  onInitiatePayment: (params: {
    purpose: string;
    amount: number;
  }) => Promise<PaymentRecord>;
}

export const PaymentModal: React.FC<PaymentModalProps> = ({
  post,
  authorLabel,
  payments,
  onClose,
  onInitiatePayment,
}) => {
  if (!post) return null;

  const purpose = authorLabel
    ? `Soutien publication (${authorLabel})`
    : 'Soutien publication';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Soutenir cette publication"
      onClick={onClose}
    >
      <div
        className="animate-sheet-up w-full max-w-md rounded-t-3xl bg-white p-6 pb-8 shadow-xl sm:rounded-2xl sm:pb-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" />
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-lg font-bold text-slate-900">
            Soutenir / Paiement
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
          {authorLabel
            ? `Soutenez la publication de ${authorLabel} avec Wave ou Orange Money.`
            : 'Soutenez cette publication avec Wave ou Orange Money.'}
        </p>

        <div className="mt-4">
          <PaymentPanel
            payments={payments}
            defaultPurpose={purpose}
            compact
            onInitiatePayment={onInitiatePayment}
          />
        </div>
      </div>
    </div>
  );
};
