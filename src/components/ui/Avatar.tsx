import { useEffect, useState } from 'react';
import { getInitials } from '../../shared/rules.ts';

interface AvatarProps {
  firstName: string;
  lastName: string;
  src: string | null | undefined;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  decorative?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-xs',
  lg: 'h-12 w-12 text-sm',
  xl: 'h-16 w-16 text-lg',
};

const TONE_CLASSES = [
  'bg-slate-200 text-slate-700',
  'bg-blue-100 text-blue-800',
  'bg-emerald-100 text-emerald-800',
  'bg-amber-100 text-amber-800',
];

function getToneIndex(seed: string): number {
  let sum = 0;
  for (let i = 0; i < seed.length; i++) sum += seed.charCodeAt(i);
  return sum % TONE_CLASSES.length;
}

export function Avatar({
  firstName,
  lastName,
  src,
  size = 'md',
  decorative = false,
}: AvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [src]);

  const initials = getInitials(firstName, lastName);
  const tone = TONE_CLASSES[getToneIndex(`${firstName}${lastName}`)];

  if (src && !imgFailed) {
    return (
      <img
        src={src}
        alt={decorative ? '' : `${firstName} ${lastName}`}
        aria-hidden={decorative || undefined}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${SIZE_CLASSES[size]} shrink-0 rounded-full object-cover object-top border border-slate-200 bg-slate-100`}
      />
    );
  }

  return (
    <div
      aria-label={decorative ? undefined : `${firstName} ${lastName}`}
      aria-hidden={decorative || undefined}
      className={`${SIZE_CLASSES[size]} ${tone} shrink-0 rounded-full flex items-center justify-center font-semibold border border-slate-200/80 select-none`}
    >
      {initials}
    </div>
  );
}
