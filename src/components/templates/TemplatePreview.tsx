import React from 'react';
import type { TemplateConfig } from '../../types/photobooth';

interface TemplatePreviewProps {
  template: TemplateConfig;
  className?: string;
  size?: 'card' | 'modal' | 'fit';
}

const SLOT_PALETTE = ['#FDE68A', '#BAE6FD', '#FBCFE8', '#DDD6FE'];

export const TemplatePreview: React.FC<TemplatePreviewProps> = ({
  template,
  className = '',
  size = 'card',
}) => {
  const { canvasWidth, canvasHeight, backgroundColor, slots, borderStyle, footerLabel } =
    template;

  const sizeClass =
    size === 'fit'
      ? 'h-full w-full max-h-full max-w-full'
      : size === 'modal'
      ? 'h-[65vh] max-h-[560px] w-auto max-w-full'
      : 'h-52 w-auto max-w-full';

  return (
    <div className={`flex h-full w-full items-center justify-center ${className}`}>
      <svg
        viewBox={`0 0 ${canvasWidth} ${canvasHeight}`}
        preserveAspectRatio="xMidYMid meet"
        style={size === 'fit' ? undefined : { aspectRatio: `${canvasWidth} / ${canvasHeight}` }}
        className={`${sizeClass} rounded-xl shadow-[0_10px_24px_-8px_rgba(37,36,58,0.2)] border border-[#25243A]/10`}
        role="img"
        aria-label={`${template.name} layout preview`}
      >
        <rect x="0" y="0" width={canvasWidth} height={canvasHeight} fill={backgroundColor} />

        {borderStyle === 'filmstrip' &&
          Array.from({ length: Math.floor((canvasHeight - 160) / 62) }).map((_, i) => {
            const y = 44 + i * 62;
            return (
              <g key={i} fill="rgba(37,36,58,0.14)">
                <rect x="22" y={y} width="20" height="26" rx="5" />
                <rect x={canvasWidth - 42} y={y} width="20" height="26" rx="5" />
              </g>
            );
          })}

        {slots.map((slot, idx) => (
          <g key={idx}>
            <rect
              x={slot.x}
              y={slot.y}
              width={slot.width}
              height={slot.height}
              rx={slot.borderRadius}
              fill={SLOT_PALETTE[idx % SLOT_PALETTE.length]}
              stroke="rgba(37,36,58,0.12)"
              strokeWidth="3"
            />
            <text
              x={slot.x + slot.width / 2}
              y={slot.y + slot.height / 2}
              textAnchor="middle"
              dominantBaseline="middle"
              fill="rgba(37,36,58,0.45)"
              fontSize={canvasWidth > 900 ? 44 : 34}
              fontWeight="700"
              fontFamily="Plus Jakarta Sans, sans-serif"
            >
              {idx + 1}
            </text>
          </g>
        ))}

        {template.overlayImageUrl ? (
          <image
            href={template.overlayImageUrl}
            x="0"
            y="0"
            width={canvasWidth}
            height={canvasHeight}
            preserveAspectRatio="none"
          />
        ) : (
          <text
            x={canvasWidth / 2}
            y={canvasHeight - 54}
            textAnchor="middle"
            fill={template.textColor}
            fontSize={canvasWidth > 900 ? 32 : 24}
            fontWeight="800"
            fontFamily="Plus Jakarta Sans, sans-serif"
          >
            {footerLabel}
          </text>
        )}
      </svg>
    </div>
  );
};
