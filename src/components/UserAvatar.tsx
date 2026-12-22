import React, { useEffect, useState } from 'react';
import { sanitizeAvatarUrl } from '../shared/validation';

interface UserAvatarProps {
  name: string;
  avatarUrl?: string | null;
  sizeClass?: string;
  textClass?: string;
  toneClass?: string;
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  name,
  avatarUrl,
  sizeClass = 'w-10 h-10',
  textClass = 'text-sm',
  toneClass = 'bg-[var(--sf-primary-soft)] text-[var(--sf-primary)]',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [avatarUrl]);

  const cleanUrl = sanitizeAvatarUrl(avatarUrl) || '';
  const initial = (name || '?').trim().charAt(0).toUpperCase() || '?';

  if (cleanUrl && !imgFailed) {
    return (
      <img
        src={cleanUrl}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${sizeClass} rounded-full object-cover shrink-0 border border-[var(--sf-border)] bg-[var(--sf-surface-subtle)]`}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`${sizeClass} rounded-full ${toneClass} font-display font-bold flex items-center justify-center shrink-0 ${textClass}`}
    >
      {initial}
    </span>
  );
};
