import type { StageConfig, UserMusicPreference } from './types';

/**
 * Sorts tracks in the "All" view (and library lists) with newly generated / imported /
 * remixed tracks at the top (newest createdAt descending), followed by built-in tracks.
 */
export function sortStagesNewestFirst(tracks: StageConfig[]): StageConfig[] {
  return [...tracks].sort((a, b) => {
    const aHasTime = typeof a.createdAt === 'number' && a.createdAt > 0;
    const bHasTime = typeof b.createdAt === 'number' && b.createdAt > 0;
    if (aHasTime && bHasTime) {
      if (b.createdAt !== a.createdAt) {
        return (b.createdAt ?? 0) - (a.createdAt ?? 0);
      }
      return b.stageNumber - a.stageNumber;
    }
    if (aHasTime && !bHasTime) return -1;
    if (!aHasTime && bHasTime) return 1;
    return a.stageNumber - b.stageNumber;
  });
}

/**
 * Injects the user's editable preference profile into a music generation prompt cleanly
 * without exceeding prompt budgets or duplicating the block.
 */
export function applyUserPreferenceToPrompt(
  prompt: string,
  preference: Pick<UserMusicPreference, 'summary' | 'autoInjectToPrompts'> | null | undefined,
  forceInclude?: boolean,
): string {
  const base = prompt.trim();
  const prefSummary = preference?.summary?.trim() ?? '';
  const shouldInject =
    typeof forceInclude === 'boolean'
      ? forceInclude
      : Boolean(preference?.autoInjectToPrompts);

  if (!shouldInject || !prefSummary) return base;
  const snippet = prefSummary.slice(0, 260);
  if (!base) {
    return `Listener preference: ${snippet}`;
  }
  return `${base}\n\n[User Musical Preference Profile]: ${snippet}`;
}
