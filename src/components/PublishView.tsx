import React, { useRef, useState } from 'react';
import { Film, FileText, ImagePlus, PlaySquare, Trash2, Video } from 'lucide-react';
import {
  LongVideo,
  POST_CATEGORIES,
  PostCategory,
  PublishFormat,
  SAMPLE_VIDEO_OPTIONS,
  VIDEO_CATEGORIES,
  VideoCategory,
} from '../types/social';
import { compressImageFile, formatKb } from '../lib/media';

interface PublishViewProps {
  onPublishPost: (payload: {
    content: string;
    category: PostCategory;
    imageUrl: string | null;
  }) => void;
  onPublishShort: (payload: {
    caption: string;
    category: PostCategory;
    videoUrl: string;
    posterUrl: string;
  }) => void;
  onPublishVideo: (payload: {
    title: string;
    description: string;
    category: Exclude<VideoCategory, 'Tout'>;
    videoUrl: string;
    thumbnailUrl: string;
    duration: string;
  }) => void;
}

const DEFAULT_SHORT_POSTER = '/src/assets/images/post_paris_cafe_1797970889272.jpg';
const DEFAULT_VIDEO_THUMB = '/src/assets/images/thumb_tech_video_1798041466361.jpg';

const LONG_VIDEO_CATS = VIDEO_CATEGORIES.filter(
  (c): c is Exclude<VideoCategory, 'Tout'> => c !== 'Tout'
);

export const PublishView: React.FC<PublishViewProps> = ({
  onPublishPost,
  onPublishShort,
  onPublishVideo,
}) => {
  const [format, setFormat] = useState<PublishFormat>('post');
  const [postCategory, setPostCategory] = useState<PostCategory>('Lifestyle');
  const [videoCategory, setVideoCategory] = useState<LongVideo['category']>('Lifestyle');
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageInfo, setImageInfo] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState<string>(SAMPLE_VIDEO_OPTIONS[0].url);
  const [localVideoName, setLocalVideoName] = useState<string | null>(null);
  const [duration, setDuration] = useState('04:30');
  const [error, setError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);

  const handleImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setProcessing(true);
    try {
      const result = await compressImageFile(file, { maxDimension: 1200, quality: 0.78 });
      setImagePreview(result.dataUrl);
      setImageInfo(
        `${formatKb(result.compressedKb)} (réduit de ${result.savingsPercent} %)`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Impossible d'importer cette image."
      );
    } finally {
      setProcessing(false);
    }
  };

  const handleVideoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('video/')) {
      setError('Veuillez choisir un fichier vidéo valide (MP4, WebM, MOV).');
      return;
    }
    setError(null);
    const blobUrl = URL.createObjectURL(file);
    setVideoUrl(blobUrl);
    setLocalVideoName(file.name);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (format === 'post') {
      if (!text.trim() && !imagePreview) {
        setError('Ajoutez un message ou une photo avant de publier.');
        return;
      }
      onPublishPost({
        content: text.trim() || 'Nouveau partage photo',
        category: postCategory,
        imageUrl: imagePreview,
      });
    } else if (format === 'short') {
      if (!text.trim()) {
        setError('Ajoutez une courte légende pour votre Short.');
        return;
      }
      onPublishShort({
        caption: text.trim(),
        category: postCategory,
        videoUrl,
        posterUrl: imagePreview || DEFAULT_SHORT_POSTER,
      });
    } else {
      if (!title.trim()) {
        setError('Indiquez un titre pour votre vidéo.');
        return;
      }
      onPublishVideo({
        title: title.trim(),
        description: text.trim() || title.trim(),
        category: videoCategory,
        videoUrl,
        thumbnailUrl: imagePreview || DEFAULT_VIDEO_THUMB,
        duration: duration.trim() || '04:30',
      });
    }
  };

  return (
    <div className="bg-white px-4 py-5 sm:px-5">
      <h1 className="font-display text-xl font-bold text-slate-900">
        Publier sur AgoraSocial
      </h1>
      <p className="mt-1 text-sm text-slate-500">
        Choisissez votre format : discussion avec photo, Short vertical ou vidéo complète.
      </p>

      {/* Sélecteur de format */}
      <div className="mt-5 grid grid-cols-3 gap-2">
        {[
          { id: 'post' as const, label: 'Post', icon: FileText },
          { id: 'short' as const, label: 'Short (9:16)', icon: Film },
          { id: 'video' as const, label: 'Vidéo (16:9)', icon: PlaySquare },
        ].map(({ id, label, icon: Icon }) => {
          const active = format === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                setFormat(id);
                setError(null);
              }}
              className={`flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-xs font-semibold transition-colors ${
                active
                  ? 'border-blue-700 bg-blue-50 text-blue-800'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="whitespace-nowrap">{label}</span>
            </button>
          );
        })}
      </div>

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        {format === 'video' && (
          <div>
            <label
              htmlFor="video-title"
              className="block text-xs font-semibold text-slate-700"
            >
              Titre de la vidéo
            </label>
            <input
              id="video-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex. Mon week-end photo à Bordeaux"
              maxLength={120}
              className="mt-1.5 min-h-[46px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>
        )}

        {/* Catégorie */}
        <div>
          <span className="block text-xs font-semibold text-slate-700">
            Catégorie
          </span>
          <div className="no-scrollbar mt-2 flex gap-1.5 overflow-x-auto pb-0.5">
            {format === 'video'
              ? LONG_VIDEO_CATS.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setVideoCategory(cat)}
                    className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition-colors ${
                      videoCategory === cat
                        ? 'bg-blue-700 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                ))
              : POST_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setPostCategory(cat)}
                    className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition-colors ${
                      postCategory === cat
                        ? 'bg-blue-700 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
          </div>
        </div>

        {/* Texte / Légende / Description */}
        <div>
          <label
            htmlFor="publish-text"
            className="block text-xs font-semibold text-slate-700"
          >
            {format === 'post'
              ? 'Votre message'
              : format === 'short'
              ? 'Légende du Short'
              : 'Description'}
          </label>
          <textarea
            id="publish-text"
            rows={format === 'short' ? 3 : 5}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={
              format === 'post'
                ? 'Partagez une idée, une photo ou lancez une discussion...'
                : format === 'short'
                ? 'Décrivez votre vidéo courte en quelques mots...'
                : 'Présentez le contenu et les moments clés de votre vidéo...'
            }
            maxLength={1200}
            className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          />
        </div>

        {/* Import média vidéo pour Short ou Vidéo longue */}
        {(format === 'short' || format === 'video') && (
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800">
                Source vidéo
              </span>
              <input
                ref={videoInputRef}
                type="file"
                accept="video/*"
                onChange={handleVideoFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => videoInputRef.current?.click()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-blue-700 bg-white px-3 text-xs font-semibold text-blue-700 hover:bg-blue-50"
              >
                <Video className="h-4 w-4" />
                <span>Choisir un fichier vidéo</span>
              </button>
            </div>

            {localVideoName ? (
              <div className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 text-xs text-slate-700">
                <span className="truncate font-medium">{localVideoName}</span>
                <button
                  type="button"
                  onClick={() => {
                    setLocalVideoName(null);
                    setVideoUrl(SAMPLE_VIDEO_OPTIONS[0].url);
                  }}
                  className="text-rose-600 hover:underline shrink-0"
                >
                  Retirer
                </button>
              </div>
            ) : (
              <div>
                <label
                  htmlFor="sample-video"
                  className="block text-[11px] font-medium text-slate-600"
                >
                  Ou utiliser une vidéo d&apos;exemple libre de droits
                </label>
                <select
                  id="sample-video"
                  value={videoUrl}
                  onChange={(e) => setVideoUrl(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
                >
                  {SAMPLE_VIDEO_OPTIONS.map((opt) => (
                    <option key={opt.url} value={opt.url}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {format === 'video' && (
              <div>
                <label
                  htmlFor="video-duration"
                  className="block text-[11px] font-medium text-slate-600"
                >
                  Durée affichée (ex. 06:45)
                </label>
                <input
                  id="video-duration"
                  type="text"
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                  maxLength={8}
                  className="mt-1 min-h-[40px] w-28 rounded-xl border border-slate-200 bg-white px-3 text-xs tabular-nums text-slate-900"
                />
              </div>
            )}
          </div>
        )}

        {/* Image / Miniature */}
        <div>
          <input
            ref={imageInputRef}
            type="file"
            accept="image/*"
            onChange={handleImageFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => imageInputRef.current?.click()}
            disabled={processing}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100"
          >
            <ImagePlus className="h-4 w-4 text-blue-700" />
            <span>
              {processing
                ? 'Optimisation en cours...'
                : format === 'post'
                ? 'Ajouter une photo'
                : 'Ajouter une miniature personnalisée'}
            </span>
          </button>

          {imagePreview && (
            <div className="relative mt-3 overflow-hidden rounded-2xl bg-slate-100">
              <img
                src={imagePreview}
                alt="Aperçu avant publication"
                className="max-h-64 w-full object-cover"
              />
              <button
                type="button"
                onClick={() => {
                  setImagePreview(null);
                  setImageInfo(null);
                }}
                className="absolute right-2.5 top-2.5 flex h-9 w-9 items-center justify-center rounded-full bg-slate-950/70 text-white hover:bg-slate-950"
                aria-label="Retirer l'image"
              >
                <Trash2 className="h-4 w-4" />
              </button>
              {imageInfo && (
                <p className="px-3 py-1.5 text-[11px] font-medium text-slate-600">
                  Image optimisée : {imageInfo}
                </p>
              )}
            </div>
          )}
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
          >
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={processing}
          className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-blue-700 px-5 text-sm font-bold text-white transition-colors hover:bg-blue-800 disabled:opacity-60"
        >
          {format === 'post'
            ? 'Publier maintenant'
            : format === 'short'
            ? 'Publier ce Short'
            : 'Publier cette vidéo'}
        </button>
      </form>
    </div>
  );
};
