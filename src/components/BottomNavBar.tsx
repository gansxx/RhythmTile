import { ListMusic, Play, Settings, Sparkles } from 'lucide-react';
import type { GameSkinPack } from '../game/skinEngine';
import type { AppTabId } from '../game/types';

interface BottomNavBarProps {
  activeTab: AppTabId;
  skin: GameSkinPack;
  trackCount: number;
  hasUpdate?: boolean;
  onSelectTab: (tab: AppTabId) => void;
}

const NAV_ITEMS: Array<{
  id: AppTabId;
  label: string;
  Icon: typeof Play;
}> = [
  { id: 'play', label: '演奏', Icon: Play },
  { id: 'music', label: '曲库', Icon: ListMusic },
  { id: 'ai', label: 'AI 工坊', Icon: Sparkles },
  { id: 'settings', label: '设置', Icon: Settings },
];

export function BottomNavBar({
  activeTab,
  skin,
  trackCount,
  hasUpdate = false,
  onSelectTab,
}: BottomNavBarProps) {
  return (
    <nav
      aria-label="主导航栏"
      data-testid="bottom-nav"
      className="fixed bottom-0 inset-x-0 z-30 border-t border-solid"
      style={{
        backgroundColor: skin.ui.surfaceBg,
        borderTopColor: skin.ui.borderColor,
        borderTopWidth: `${skin.ui.borderWidthPx}px`,
        backdropFilter:
          skin.ui.fontStyle === 'pixel' || skin.ui.shadowStyle === 'hard-pixel'
            ? 'none'
            : 'blur(16px)',
      }}
    >
      <div className="max-w-xl mx-auto h-16 px-2 grid grid-cols-4 gap-1 items-center">
        {NAV_ITEMS.map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              data-testid={`nav-tab-${id}`}
              aria-current={active ? 'page' : undefined}
              onClick={() => onSelectTab(id)}
              className="relative h-12 flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer whitespace-nowrap"
              style={{
                borderRadius: `${Math.min(12, skin.ui.borderRadiusPx)}px`,
                backgroundColor: active ? skin.ui.surfaceAltBg : 'transparent',
                color: active ? skin.ui.accentHex : skin.ui.textMuted,
              }}
            >
              <div className="relative flex items-center justify-center">
                <Icon className="w-5 h-5" />
                {id === 'settings' && hasUpdate && (
                  <span
                    className="absolute -top-0.5 -right-1.5 w-2 h-2 rounded-full"
                    style={{ backgroundColor: skin.ui.dangerHex }}
                    aria-label="有可用更新"
                  />
                )}
              </div>
              <span className="text-[11px] font-semibold leading-none whitespace-nowrap">
                {id === 'music' ? `${label} (${trackCount})` : label}
              </span>
              {active && (
                <span
                  className="absolute bottom-0.5 w-6 h-0.5"
                  style={{ backgroundColor: skin.ui.accentHex }}
                />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
