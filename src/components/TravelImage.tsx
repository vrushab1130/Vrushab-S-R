import { useState } from 'react';
import { Compass } from 'lucide-react';

interface TravelImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
}

export function TravelImage({ src, alt, className = '', fallbackTitle }: TravelImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-navy-900 via-navy-800 to-teal-700 text-white p-6 ${className}`}
        role="img"
        aria-label={alt}
      >
        <Compass className="w-8 h-8 text-teal-300 mb-2" />
        {fallbackTitle && (
          <span className="font-display text-sm font-semibold text-white/90 text-center">
            {fallbackTitle}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
