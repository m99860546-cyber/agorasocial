import React, { useState } from 'react';
import { CheckCircle2, Clock, ExternalLink, Loader2, Wallet } from 'lucide-react';
import {
  NABOOPAY_CHECKOUT_URL,
  PAYMENT_AMOUNTS,
  PaymentRecord,
} from '../types/social';

interface PaymentPanelProps {
  payments: PaymentRecord[];
  defaultPurpose?: string;
  compact?: boolean;
  onInitiatePayment: (params: {
    purpose: string;
    amount: number;
  }) => Promise<PaymentRecord>;
}

function formatFcfa(amount: number): string {
  return `${amount.toLocaleString('fr-FR')} FCFA`;
}

function formatPaymentDate(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function openCheckoutInNewTab(url: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export const PaymentPanel: React.FC<PaymentPanelProps> = ({
  payments,
  defaultPurpose = 'Soutien AgoraSocial',
  compact = false,
  onInitiatePayment,
}) => {
  const [selectedAmount, setSelectedAmount] = useState<number>(1000);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastOrder, setLastOrder] = useState<PaymentRecord | null>(null);

  const handlePay = async () => {
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const created = await onInitiatePayment({
        purpose: defaultPurpose,
        amount: selectedAmount,
      });
      setLastOrder(created);
      openCheckoutInNewTab(NABOOPAY_CHECKOUT_URL);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Impossible d'enregistrer la demande de paiement."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <span className="block text-xs font-semibold text-slate-700">
          Choisir un montant rapide (XOF)
        </span>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {PAYMENT_AMOUNTS.map((amount) => {
            const active = selectedAmount === amount;
            return (
              <button
                key={amount}
                type="button"
                onClick={() => setSelectedAmount(amount)}
                className={`min-h-[46px] rounded-xl border px-2 text-xs font-semibold transition-colors tabular-nums whitespace-nowrap sm:text-sm ${
                  active
                    ? 'border-blue-700 bg-blue-50 text-blue-800'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {formatFcfa(amount)}
              </button>
            );
          })}
        </div>
      </div>

      <button
        type="button"
        onClick={handlePay}
        disabled={submitting}
        className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-70"
      >
        {submitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin shrink-0" />
            <span>Préparation du paiement...</span>
          </>
        ) : (
          <>
            <Wallet className="h-4 w-4 shrink-0" />
            <span>Payer avec Wave / Orange Money</span>
          </>
        )}
      </button>

      {error && (
        <p
          className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
          role="alert"
        >
          {error}
        </p>
      )}

      {lastOrder && (
        <div
          className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 text-xs text-blue-950"
          role="status"
        >
          <p className="font-semibold">
            Commande enregistrée : <span className="font-mono">{lastOrder.order_id}</span>
          </p>
          <p className="mt-1 text-blue-900/80">
            Montant : <span className="tabular-nums font-semibold">{formatFcfa(lastOrder.amount)}</span> · Statut : <span className="font-semibold">pending</span>
          </p>
          <a
            href={NABOOPAY_CHECKOUT_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2.5 inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-white px-3 text-xs font-semibold text-blue-800 shadow-sm hover:bg-blue-50 whitespace-nowrap"
          >
            <span>Ouvrir la page NabooPay</span>
            <ExternalLink className="h-3.5 w-3.5 shrink-0" />
          </a>
        </div>
      )}

      {/* Historique des paiements */}
      <div className="border-t border-slate-100 pt-4">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-semibold text-slate-700">
            Historique de vos paiements
          </h4>
          <span className="tabular-nums text-[11px] font-medium text-slate-500">
            {payments.length} transaction{payments.length > 1 ? 's' : ''}
          </span>
        </div>

        {payments.length === 0 ? (
          <p className="mt-2.5 text-xs text-slate-500">
            Aucun paiement enregistré pour le moment.
          </p>
        ) : (
          <ul className={`mt-2.5 divide-y divide-slate-100 ${compact ? 'max-h-48 overflow-y-auto' : ''}`}>
            {payments.map((payment) => {
              const isPaid = payment.status === 'paid';
              return (
                <li
                  key={payment.id}
                  className="flex items-center justify-between gap-3 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-slate-900">
                      {payment.purpose}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] text-slate-500">
                      <span className="font-mono">{payment.order_id}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{formatPaymentDate(payment.created_at)}</span>
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="tabular-nums text-xs font-bold text-slate-900">
                      {formatFcfa(payment.amount)}
                    </p>
                    <span
                      className={`mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold ${
                        isPaid ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {isPaid ? (
                        <CheckCircle2 className="h-3 w-3 shrink-0" />
                      ) : (
                        <Clock className="h-3 w-3 shrink-0" />
                      )}
                      <span>{payment.status}</span>
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
};
