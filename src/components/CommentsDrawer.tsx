import React, { useEffect, useRef, useState } from 'react';
import { Send, Trash2, X } from 'lucide-react';
import { CommentItem, ContentKind, Profile } from '../types/social';
import { formatCompactDateFr } from '../lib/date';
import { Avatar } from './Avatar';

interface CommentsDrawerProps {
  open: boolean;
  targetType: ContentKind;
  targetId: string;
  title?: string;
  comments: CommentItem[];
  profilesById: Record<string, Profile>;
  currentUserId: string | null;
  onClose: () => void;
  onAddComment: (targetType: ContentKind, targetId: string, content: string) => boolean;
  onDeleteComment: (commentId: string) => void;
  onOpenProfile: (profileId: string) => void;
}

export const CommentsDrawer: React.FC<CommentsDrawerProps> = ({
  open,
  targetType,
  targetId,
  title = 'Commentaires',
  comments,
  profilesById,
  currentUserId,
  onClose,
  onAddComment,
  onDeleteComment,
  onOpenProfile,
}) => {
  const [text, setText] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setText('');
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const sortedComments = [...comments].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = text.trim();
    if (!cleaned) return;
    const accepted = onAddComment(targetType, targetId, cleaned);
    if (accepted) {
      setText('');
      inputRef.current?.focus();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className="animate-sheet-up flex max-h-[82dvh] w-full max-w-lg flex-col rounded-t-3xl bg-white shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-base font-bold text-slate-900">
              {title}
            </h2>
            <span className="tabular-nums text-xs font-semibold text-slate-500">
              {sortedComments.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
            aria-label="Fermer les commentaires"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {sortedComments.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm font-medium text-slate-700">
                Aucun commentaire pour le moment.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Soyez le premier à lancer la discussion !
              </p>
            </div>
          ) : (
            <ul className="space-y-4">
              {sortedComments.map((comment) => {
                const author = profilesById[comment.user_id];
                const isMine = Boolean(currentUserId && comment.user_id === currentUserId);
                return (
                  <li key={comment.id} className="flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenProfile(comment.user_id);
                      }}
                      className="shrink-0"
                    >
                      <Avatar
                        name={author?.display_name || author?.username || 'Membre'}
                        src={author?.avatar_url}
                        size="sm"
                      />
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 truncate text-xs">
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenProfile(comment.user_id);
                            }}
                            className="font-semibold text-slate-900 hover:underline"
                          >
                            {author?.display_name || 'Membre'}
                          </button>
                          <span className="text-slate-500">
                            {' '}
                            @{author?.username || 'membre'} ·{' '}
                            {formatCompactDateFr(comment.created_at)}
                          </span>
                        </div>
                        {isMine && (
                          <button
                            type="button"
                            onClick={() => onDeleteComment(comment.id)}
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            aria-label="Supprimer ce commentaire"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                      <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
                        {comment.content}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-2 border-t border-slate-100 bg-white px-4 py-3 pb-safe"
        >
          <input
            ref={inputRef}
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Ajouter un commentaire..."
            maxLength={400}
            className="min-h-[44px] flex-1 rounded-xl bg-slate-100 px-3.5 text-sm text-slate-900 placeholder:text-slate-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <button
            type="submit"
            disabled={!text.trim()}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-700 text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
            aria-label="Envoyer le commentaire"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
