import { APP_VERSION } from '../version';

export const GITHUB_REPO_OWNER = 'gansxx';
export const GITHUB_REPO_NAME = 'RhythmTile';
export const GITHUB_RELEASES_URL = `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases`;

export interface ReleaseAssetInfo {
  name: string;
  sizeBytes: number;
  downloadUrl: string;
}

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string | null;
  hasUpdate: boolean;
  releaseName: string;
  releaseNotes: string;
  publishedAt: string | null;
  releaseUrl: string;
  apkAssets: ReleaseAssetInfo[];
  checkedAt: number;
  noReleasesYet?: boolean;
}

export function normalizeVersionTag(tag: string): string {
  return tag.trim().replace(/^v/i, '').split('-')[0] || '0.0.0';
}

/**
 * Compares two semantic version strings (e.g. "1.2.0" vs "1.1.9").
 * Returns > 0 if `a > b`, < 0 if `a < b`, 0 if equal.
 */
export function compareVersions(a: string, b: string): number {
  const pa = normalizeVersionTag(a)
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const pb = normalizeVersionTag(b)
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va !== vb) return va - vb;
  }
  return 0;
}

export function isTrustedGithubReleaseUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.hostname === 'github.com') {
      return parsed.pathname.toLowerCase().startsWith(`/${GITHUB_REPO_OWNER.toLowerCase()}/${GITHUB_REPO_NAME.toLowerCase()}/`);
    }
    return false;
  } catch {
    return false;
  }
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

export function buildUpdateResultFromGithubRelease(
  release: {
    tag_name?: string;
    name?: string;
    body?: string;
    published_at?: string;
    html_url?: string;
    assets?: Array<{
      name?: string;
      size?: number;
      browser_download_url?: string;
    }>;
  } | null,
  currentVersion = APP_VERSION,
): UpdateCheckResult {
  if (!release || !release.tag_name) {
    return {
      currentVersion,
      latestVersion: null,
      hasUpdate: false,
      releaseName: '暂无已发布版本',
      releaseNotes: 'GitHub Releases 仓库尚未发布正式 Tag，您可以直接访问发布页查看最新构建。',
      publishedAt: null,
      releaseUrl: GITHUB_RELEASES_URL,
      apkAssets: [],
      checkedAt: Date.now(),
      noReleasesYet: true,
    };
  }

  const latestVersion = normalizeVersionTag(release.tag_name);
  const hasUpdate = compareVersions(latestVersion, currentVersion) > 0;
  const apkAssets: ReleaseAssetInfo[] = Array.isArray(release.assets)
    ? release.assets
        .filter(
          (a) =>
            typeof a.name === 'string' &&
            typeof a.browser_download_url === 'string' &&
            isTrustedGithubReleaseUrl(a.browser_download_url),
        )
        .map((a) => ({
          name: a.name!,
          sizeBytes: typeof a.size === 'number' ? a.size : 0,
          downloadUrl: a.browser_download_url!,
        }))
    : [];

  const safeUrl =
    typeof release.html_url === 'string' && isTrustedGithubReleaseUrl(release.html_url)
      ? release.html_url
      : GITHUB_RELEASES_URL;

  return {
    currentVersion,
    latestVersion,
    hasUpdate,
    releaseName: release.name?.trim() || `v${latestVersion}`,
    releaseNotes: (release.body || '').trim() || '包含性能优化与功能体验更新。',
    publishedAt: release.published_at ?? null,
    releaseUrl: safeUrl,
    apkAssets,
    checkedAt: Date.now(),
  };
}
