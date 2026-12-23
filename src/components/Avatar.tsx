import React, { useState } from 'react';
import { getAvatarTone, getInitials } from '../lib/date';
import { isSafeImageUrl } from '../lib/media';

interface AvatarProps {
  name: string;
  src?: string | null;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-12 w-12 text-base',
  xl: 'h-20 w-20 text-2xl',
};

export const Avatar: React.FC<AvatarProps> = ({
  name,
  src,
  size = 'md',
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const validSrc = !imgFailed && isSafeImageUrl(src) ? (src as string) : null;
  const tone = getAvatarTone(name || 'AgoraSocial');
  const initials = getInitials(name || '?');

  if (validSrc) {
    return (
      <img
        src={validSrc}
        alt={`Photo de profil de ${name}`}
        referrerPolicy="no-referrer"
        loading="lazy"
        onError={() => setImgFailed(true)}
        className={`${SIZE_CLASSES[size]} shrink-0 rounded-full object-cover bg-slate-200 ${className}`}
      />
    );
  }

  return (
    <div
      aria-label={`Initiales de ${name}`}
      className={`${SIZE_CLASSES[size]} ${tone} flex shrink-0 select-none items-center justify-center rounded-full font-display font-bold ${className}`}
    >
      {initials}
    </div>
  );
};
