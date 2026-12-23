import React from 'react';

declare const __BUILD_TIMESTAMP__: string;

export const LastUpdatedBadge: React.FC = () => {
  const formatted = React.useMemo(() => {
    try {
      const date = new Date(
        typeof __BUILD_TIMESTAMP__ !== 'undefined'
          ? __BUILD_TIMESTAMP__
          : Date.now()
      );
      return date.toLocaleString(undefined, {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  }, []);

  if (!formatted) return null;

  return (
    <div className="pointer-events-none fixed bottom-3 left-3 z-50 rounded-full bg-black/45 px-2.5 py-1 text-[10px] font-medium text-white/90 backdrop-blur-sm border border-white/10">
      Last update: {formatted}
    </div>
  );
};
