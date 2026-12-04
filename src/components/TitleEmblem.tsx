import { useState } from 'react';
import type { GameSkinPack } from '../game/skinEngine';

interface AppIconBadgeProps {
  skin: GameSkinPack;
  sizeClassName?: string;
}

export function AppIconBadge({
  skin,
  sizeClassName = 'w-10 h-10 sm:w-11 sm:h-11',
}: AppIconBadgeProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const iconRadius = `${Math.min(12, skin.ui.borderRadiusPx)}px`;

  return (
    <div
      className={`${sizeClassName} shrink-0 overflow-hidden border-solid flex items-center justify-center`}
      style={{
        borderRadius: iconRadius,
        borderWidth: `${skin.ui.borderWidthPx}px`,
        borderColor: skin.ui.accentHex,
        backgroundColor: '#0C1229',
        boxShadow:
          skin.ui.shadowStyle === 'hard-pixel'
            ? '3px 3px 0px rgba(0,0,0,0.88)'
            : '0 4px 12px rgba(0,0,0,0.28)',
      }}
    >
      {!imgFailed ? (
        <img
          src="/icon-192.png"
          alt="音律黑块图标"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover block"
          style={{
            imageRendering: skin.canvas.pixelateCanvas ? 'pixelated' : 'auto',
          }}
        />
      ) : (
        <svg
          viewBox="0 0 108 108"
          className="w-full h-full block"
          aria-hidden="true"
        >
          <rect width="108" height="108" fill="#0C1229" />
          <rect x="20" y="16" width="14" height="76" rx="3" fill="#16224A" />
          <rect x="38" y="16" width="14" height="76" rx="3" fill="#1A2856" />
          <rect x="56" y="16" width="14" height="76" rx="3" fill="#16224A" />
          <rect x="74" y="16" width="14" height="76" rx="3" fill="#1A2856" />
          <rect x="21" y="20" width="12" height="22" rx="3" fill="#38BDF8" />
          <rect x="39" y="50" width="12" height="28" rx="3" fill="#A855F7" />
          <rect x="57" y="26" width="12" height="28" rx="3" fill="#22D3EE" />
          <rect x="75" y="38" width="12" height="24" rx="3" fill="#818CF8" />
          <rect x="16" y="71" width="76" height="3" rx="1.5" fill="#F8FAFC" />
          <polygon points="45,65 49,72.5 45,80 41,72.5" fill="#FDE047" />
        </svg>
      )}
    </div>
  );
}

interface TitleEmblemProps {
  skin: GameSkinPack;
  compact?: boolean;
}

export function TitleEmblem({ skin, compact = false }: TitleEmblemProps) {
  return (
    <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
      <AppIconBadge skin={skin} />

      <div className="min-w-0">
        <h1
          className="font-display text-lg sm:text-2xl font-extrabold tracking-tight leading-none whitespace-nowrap"
          style={{ color: skin.ui.textPrimary }}
        >
          音律黑块
        </h1>
        {!compact && (
          <p
            className="text-[11px] sm:text-xs font-medium tracking-wide mt-1 truncate"
            style={{ color: skin.ui.textMuted }}
          >
            Rhythm Tiles
          </p>
        )}
      </div>
    </div>
  );
}

interface VitalitySocketProps {
  state: 'full' | 'cracked' | 'empty';
  accentHex: string;
}

export function VitalitySocket({ state, accentHex }: VitalitySocketProps) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        d="M12 20.5L4.4 13.1C2.6 11.3 2.6 8.3 4.4 6.5C6.1 4.8 8.9 4.8 10.6 6.5L12 7.9L13.4 6.5C15.1 4.8 17.9 4.8 19.6 6.5C21.4 8.3 21.4 11.3 19.6 13.1L12 20.5Z"
        fill={
          state === 'full'
            ? accentHex
            : state === 'cracked'
              ? 'rgba(220, 38, 38, 0.35)'
              : 'rgba(15, 23, 42, 0.45)'
        }
        stroke={state === 'empty' ? 'rgba(255,255,255,0.28)' : '#0f172a'}
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      {state === 'full' && (
        <path
          d="M6.8 8.2C7.4 7.5 8.5 7.3 9.3 7.8"
          stroke="rgba(255,255,255,0.75)"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      )}
      {state === 'cracked' && (
        <path
          d="M12 8.2L10.5 11.6L13.3 13.4L11.6 17.6"
          stroke="#fca5a5"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}
