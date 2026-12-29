import { useState } from 'react';
import { cn, getInitials } from '../lib/utils';

interface AvatarCircleProps {
  src?: string;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_MAP = {
  xs: 'w-6 h-6 text-[10px]',
  sm: 'w-8 h-8 text-[11px]',
  md: 'w-9 h-9 text-[12px]',
  lg: 'w-11 h-11 text-[13px]',
  xl: 'w-14 h-14 text-[16px]',
};

export function AvatarCircle({
  src,
  name,
  size = 'md',
  className,
}: AvatarCircleProps) {
  const [failed, setFailed] = useState(false);

  return (
    <div
      className={cn(
        'relative rounded-full overflow-hidden shrink-0 flex items-center justify-center font-medium select-none border line-border',
        'bg-[#EAEAE6] text-[#333331] dark:bg-[#262626] dark:text-[#EDEDEB]',
        SIZE_MAP[size],
        className,
      )}
    >
      {src && !failed ? (
        <img
          src={src}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover object-center"
        />
      ) : (
        <span>{getInitials(name)}</span>
      )}
    </div>
  );
}
