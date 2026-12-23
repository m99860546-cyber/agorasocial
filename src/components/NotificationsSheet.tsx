import React, { useEffect } from 'react';
import { Bell, CheckCheck, X } from 'lucide-react';
import { NotificationItem, Profile } from '../types/social';
import { formatCompactDateFr } from '../lib/date';
import { Avatar } from './Avatar';

interface NotificationsSheetProps {
  open: boolean;
  notifications: NotificationItem[];
  profilesById: Record<string, Profile>;
  onClose: () => void;
  onMarkAllRead: () => void;
  onSelectNotification: (item: NotificationItem) => void;
}

export const NotificationsSheet: React.FC<NotificationsSheetProps> = ({
  open,
  notifications,
  profilesById,
  onClose,
  onMarkAllRead,
  onSelectNotification,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Notifications"
      onClick={onClose}
    >
      <div
        className="animate-sheet-up flex max-h-[82dvh] w-full max-w-md flex-col rounded-t-3xl bg-white shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-blue-700" />
            <h2 className="font-display text-base font-bold text-slate-900">
              Notifications
            </h2>
            {unreadCount > 0 && (
              <span className="tabular-nums rounded-md bg-blue-50 px-1.5 py-0.5 text-[11px] font-bold text-blue-700">
                {unreadCount}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-blue-700 hover:bg-blue-50"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span>Tout lire</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="flex h-10 w-10 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
              aria-label="Fermer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {notifications.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-medium text-slate-700">
                Aucune notification pour le moment.
              </p>
            </div>
          ) : (
            notifications.map((item) => {
              const actor = profilesById[item.user_id];
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectNotification(item);
                    onClose();
                  }}
                  className={`flex w-full items-start gap-3 px-5 py-3.5 text-left transition-colors hover:bg-slate-50 ${
                    item.read ? 'bg-white' : 'bg-blue-50/40'
                  }`}
                >
                  <Avatar
                    name={actor?.display_name || 'AgoraSocial'}
                    src={actor?.avatar_url}
                    size="sm"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm leading-snug text-slate-800">
                      {item.message}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {formatCompactDateFr(item.created_at)}
                    </p>
                  </div>
                  {!item.read && (
                    <span
                      className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-blue-700"
                      aria-label="Non lue"
                    />
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
