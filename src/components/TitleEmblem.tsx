import type { VisualTheme } from '../game/themes';

interface TitleEmblemProps {
  theme: VisualTheme;
}

export function TitleEmblem({ theme }: TitleEmblemProps) {
  const strokeMain = theme.isLight ? '#0f223d' : '#f8fafc';
  const subInk = theme.isLight ? '#334155' : '#cbd5e1';

  return (
    <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
      <svg
        width="48"
        height="48"
        viewBox="0 0 48 48"
        fill="none"
        aria-hidden="true"
        className="w-10 h-10 sm:w-12 sm:h-12 shrink-0"
      >
        <rect
          x="3"
          y="3"
          width="42"
          height="42"
          rx="10"
          fill={theme.tileFillBottom}
          stroke={theme.accentHex}
          strokeWidth="2"
        />
        {/* 4 vertical piano tile columns inside the crest */}
        <rect x="9" y="9" width="6" height="30" rx="2" fill="rgba(255,255,255,0.14)" />
        <rect x="17" y="9" width="6" height="30" rx="2" fill="rgba(255,255,255,0.14)" />
        <rect x="25" y="9" width="6" height="30" rx="2" fill="rgba(255,255,255,0.14)" />
        <rect x="33" y="9" width="6" height="30" rx="2" fill="rgba(255,255,255,0.14)" />
        {/* Rhythmic proportional black/gold note tiles */}
        <rect x="9" y="13" width="6" height="12" rx="1.5" fill={theme.accentHex} />
        <rect x="17" y="23" width="6" height="14" rx="1.5" fill="#ffffff" />
        <rect x="25" y="10" width="6" height="9" rx="1.5" fill="#ffffff" />
        <rect x="33" y="19" width="6" height="10" rx="1.5" fill={theme.accentHex} />
        {/* Judgment line */}
        <line
          x1="7"
          y1="33"
          x2="41"
          y2="33"
          stroke={theme.accentHex}
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>

      <div className="min-w-0">
        <h1
          className="font-display text-lg sm:text-3xl font-extrabold tracking-tight leading-none whitespace-nowrap"
          style={{ color: strokeMain }}
        >
          音律黑块
        </h1>
        <p
          className="text-[11px] sm:text-sm font-medium tracking-wide mt-1 truncate"
          style={{ color: subInk }}
        >
          <span className="hidden sm:inline">Rhythm Tiles · 音乐节拍动态编谱</span>
          <span className="sm:hidden">Rhythm Tiles</span>
        </p>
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
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      {/* Outer dark silhouette diamond-heart */}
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
