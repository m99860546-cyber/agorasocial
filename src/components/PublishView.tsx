import React, { useRef, useState } from 'react';
import { ImagePlus, Link2, Loader2, X } from 'lucide-react';
import {
  CompressedImageResult,
  compressImageFile,
  formatKb,
  parseExternalVideoUrl,
} from '../lib/media';
import { Profile, Topic, TOPICS } from '../types/social';
import { Avatar } from './Avatar';

interface PublishViewProps {
  currentUser: Profile | null;
  onPublish: (params: {
    content: string;
    topic: Topic;
    imageUrl: string | null;
    imageSizeKb: number | null;
    videoUrl: string | null;
  }) => Promise<void>;
  onRequireAuth: () => void;
}

export const PublishView: React.FC<PublishViewProps> = ({
  currentUser,
  onPublish,
  onRequireAuth,
}) => {
  const [content, setContent] = useState('');
  const [topic, setTopic] = useState<Topic>('Discussions');
  const [compressedImg, setCompressedImg] = useState<CompressedImageResult | null>(null);
  const [videoUrl, setVideoUrl] = useState('');
  const [compressing, setCompressing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!currentUser) {
    return (
      <div className="bg-white px-5 py-12 text-center sm:rounded-2xl sm:border sm:border-slate-200/80">
        <h2 className="font-display text-xl font-bold text-slate-900">
          Connectez-vous pour publier
        </h2>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-slate-600">
          Tout le monde peut partager des idées, des photos compressées ou des liens vidéo sur AgoraSocial, sans barrière.
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="mt-6 min-h-[46px] rounded-xl bg-blue-700 px-6 text-sm font-semibold text-white transition-colors hover:bg-blue-800"
        >
          Se connecter ou créer un compte
        </button>
      </div>
    );
  }

  const parsedVideo = videoUrl.trim() ? parseExternalVideoUrl(videoUrl) : null;
  const hasInvalidVideo = videoUrl.trim().length > 0 && !parsedVideo;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setCompressing(true);
    try {
      const result = await compressImageFile(file, { maxDimension: 1080, quality: 0.72 });
      setCompressedImg(result);
      setVideoUrl(''); // Image OU lien vidéo pour garder un fil léger
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Impossible de compresser cette image."
      );
    } finally {
      setCompressing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!content.trim()) {
      setError('Écrivez quelques mots avant de publier.');
      return;
    }
    if (hasInvalidVideo) {
      setError('Veuillez saisir un lien vidéo valide commençant par https://');
      return;
    }

    setSubmitting(true);
    try {
      await onPublish({
        content: content.trim(),
        topic,
        imageUrl: compressedImg?.dataUrl ?? null,
        imageSizeKb: compressedImg?.compressedKb ?? null,
        videoUrl: parsedVideo ? parsedVideo.safeUrl : null,
      });
      setContent('');
      setCompressedImg(null);
      setVideoUrl('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la publication.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-white px-4 py-5 sm:rounded-2xl sm:border sm:border-slate-200/80 sm:px-6 sm:py-6">
      <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
        <Avatar name={currentUser.display_name} src={currentUser.avatar_url} size="md" />
        <div>
          <span className="text-sm font-semibold text-slate-900">
            {currentUser.display_name}
          </span>
          <p className="text-xs text-slate-500">@{currentUser.username} · Nouvelle publication</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="mt-4 space-y-5">
        <div>
          <label htmlFor="post-content" className="sr-only">
            Votre message
          </label>
          <textarea
            id="post-content"
            rows={5}
            maxLength={1200}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Partagez une idée, une actualité, une blague ou lancez une discussion..."
            className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-[15px] leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
          />
          <div className="mt-1.5 flex items-center justify-between text-xs text-slate-400">
            <span>Lisible et rapide sur mobile</span>
            <span className="tabular-nums">{content.length} / 1200</span>
          </div>
        </div>

        {/* Choix du sujet */}
        <div>
          <span className="block text-xs font-semibold text-slate-700">Sujet</span>
          <div className="mt-2 flex flex-wrap gap-2">
            {TOPICS.map((t) => {
              const active = topic === t;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTopic(t)}
                  className={`min-h-[40px] rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-blue-700 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {t}
                </button>
              );
            })}
          </div>
        </div>

        {/* Image compressée optionnelle */}
        <div className="space-y-3 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700">
              Média optionnel (image compressée ou lien vidéo externe)
            </span>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={compressing}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-60"
            >
              {compressing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ImagePlus className="h-4 w-4 text-blue-700" />
              )}
              <span>{compressedImg ? "Changer d'image" : 'Ajouter une image'}</span>
            </button>
          </div>

          {compressedImg && (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
              <div className="relative">
                <img
                  src={compressedImg.dataUrl}
                  alt="Aperçu de l'image compressée"
                  className="aspect-[4/3] w-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => setCompressedImg(null)}
                  className="absolute right-2.5 top-2.5 flex h-9 w-9 items-center justify-center rounded-full bg-slate-900/75 text-white hover:bg-slate-900"
                  aria-label="Retirer l'image"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-xs text-slate-600">
                <span>
                  Compressée automatiquement ({compressedImg.width}×{compressedImg.height} px)
                </span>
                <span className="tabular-nums font-semibold text-emerald-700">
                  {formatKb(compressedImg.originalKb)} → {formatKb(compressedImg.compressedKb)}
                  {compressedImg.savingsPercent > 0
                    ? ` (-${compressedImg.savingsPercent} %)`
                    : ''}
                </span>
              </div>
            </div>
          )}

          {/* Lien vidéo externe */}
          {!compressedImg && (
            <div>
              <label
                htmlFor="video-url"
                className="flex items-center gap-1.5 text-xs font-medium text-slate-600"
              >
                <Link2 className="h-3.5 w-3.5 text-slate-400" />
                <span>Ou collez un lien vidéo externe (YouTube, Arte, Vimeo...)</span>
              </label>
              <input
                id="video-url"
                type="url"
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
              {parsedVideo && (
                <p className="mt-1.5 text-xs font-medium text-blue-700">
                  Lien reconnu : {parsedVideo.provider} ({parsedVideo.hostname}) — aucun fichier lourd stocké.
                </p>
              )}
              {hasInvalidVideo && (
                <p className="mt-1.5 text-xs font-medium text-rose-600">
                  Utilisez un lien sécurisé commençant par https://
                </p>
              )}
            </div>
          )}
        </div>

        {error && (
          <p className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700" role="alert">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting || compressing || !content.trim()}
          className="min-h-[48px] w-full rounded-xl bg-blue-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
        >
          {submitting ? 'Publication en cours...' : 'Publier'}
        </button>
      </form>
    </div>
  );
};
