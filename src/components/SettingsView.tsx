import { useState } from 'react';
import {
  Award,
  CheckCircle2,
  Download,
  ExternalLink,
  Flame,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Trophy,
} from 'lucide-react';
import { ACHIEVEMENT_CATALOG } from '../game/engagement';
import type { GameSkinPack } from '../game/skinEngine';
import type { AiStyleProviderPrefs, PlayerProgress } from '../game/types';
import {
  checkAppUpdateFromGithub,
  clearAndroidApiKey,
  clearAndroidOpenAiKey,
  openTrustedReleaseUrl,
  saveAndroidApiKey,
  saveAndroidOpenAiKey,
  type AndroidKeyStatus,
} from '../utils/androidBridge';
import {
  formatBytesCompact,
  GITHUB_RELEASES_URL,
  type UpdateCheckResult,
} from '../utils/updateChecker';
import { APP_VERSION } from '../version';

interface SettingsViewProps {
  skin: GameSkinPack;
  aiProviderPrefs: AiStyleProviderPrefs;
  onChangeAiProviderPrefs: (next: AiStyleProviderPrefs) => void;
  sessionGeminiKey: string;
  onChangeSessionGeminiKey: (key: string) => void;
  sessionOpenAiKey: string;
  onChangeSessionOpenAiKey: (key: string) => void;
  androidGeminiStatus: AndroidKeyStatus;
  onChangeAndroidGeminiStatus: (s: AndroidKeyStatus) => void;
  androidOpenAiStatus: AndroidKeyStatus;
  onChangeAndroidOpenAiStatus: (s: AndroidKeyStatus) => void;
  envGeminiConfigured: boolean;
  envGeminiName: string | null;
  playerProgress: PlayerProgress;
  updateResult: UpdateCheckResult | null;
  onUpdateCheckResult: (res: UpdateCheckResult) => void;
  onOpenScoreHistory: () => void;
}

const GEMINI_SKIN_MODELS = [
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Flash / Hydrogen (推荐·极速)' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite (轻量快速)' },
  { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite' },
  { id: 'gemini-4-neon', label: 'Gemini 4 Pro / Neon (精细美学)' },
];

export function SettingsView({
  skin,
  aiProviderPrefs,
  onChangeAiProviderPrefs,
  sessionGeminiKey,
  onChangeSessionGeminiKey,
  sessionOpenAiKey,
  onChangeSessionOpenAiKey,
  androidGeminiStatus,
  onChangeAndroidGeminiStatus,
  androidOpenAiStatus,
  onChangeAndroidOpenAiStatus,
  envGeminiConfigured,
  envGeminiName,
  playerProgress,
  updateResult,
  onUpdateCheckResult,
  onOpenScoreHistory,
}: SettingsViewProps) {
  const [geminiDraft, setGeminiDraft] = useState(sessionGeminiKey);
  const [openaiDraft, setOpenaiDraft] = useState(sessionOpenAiKey);
  const [keyNotice, setKeyNotice] = useState<string | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateError, setUpdateError] = useState<string | null>(null);

  const isAndroid = androidGeminiStatus.available;

  const handleSaveGeminiKey = () => {
    const trimmed = geminiDraft.trim();
    if (isAndroid) {
      const res = saveAndroidApiKey(trimmed);
      onChangeAndroidGeminiStatus(res.status);
      onChangeSessionGeminiKey('');
      setGeminiDraft('');
      setKeyNotice(
        res.ok
          ? `已使用 ${res.status.backend} 加密保存 Gemini API Key，后续重启免输入。`
          : '保存 Gemini API Key 失败，请重试。',
      );
    } else {
      onChangeSessionGeminiKey(trimmed);
      setKeyNotice(
        trimmed
          ? '已设置当前会话临时 Gemini API Key（仅存于内存，刷新页面即销毁，不落盘）。'
          : '已清除当前会话 Gemini API Key。',
      );
    }
  };

  const handleSaveOpenAiKey = () => {
    const trimmed = openaiDraft.trim();
    if (isAndroid) {
      const res = saveAndroidOpenAiKey(trimmed);
      onChangeAndroidOpenAiStatus(res.status);
      onChangeSessionOpenAiKey('');
      setOpenaiDraft('');
      setKeyNotice(
        res.ok
          ? `已使用 ${res.status.backend} 加密保存 OpenAI 兼容 API Key。`
          : '保存 OpenAI API Key 失败，请重试。',
      );
    } else {
      onChangeSessionOpenAiKey(trimmed);
      setKeyNotice(
        trimmed
          ? '已设置当前会话临时 OpenAI 兼容 API Key（仅内存有效，不写入浏览器存储）。'
          : '已清除当前会话 OpenAI 兼容 API Key。',
      );
    }
  };

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    setUpdateError(null);
    try {
      const res = await checkAppUpdateFromGithub();
      onUpdateCheckResult(res);
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : '检查更新失败。');
    } finally {
      setCheckingUpdate(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-20 overflow-y-auto pb-24 pt-4 px-3 sm:px-6"
      data-testid="settings-screen"
    >
      <div className="max-w-2xl mx-auto space-y-4">
        {/* Section 1: AI Style & Music API Configuration */}
        <section className="skin-panel p-4 space-y-4">
          <div className="flex items-center gap-2">
            <KeyRound className="w-5 h-5" style={{ color: skin.ui.accentHex }} />
            <div>
              <h1
                className="font-display text-lg font-extrabold"
                style={{ color: skin.ui.textPrimary }}
              >
                AI 接口与密钥设置
              </h1>
              <p className="text-xs" style={{ color: skin.ui.textMuted }}>
                {isAndroid
                  ? 'Android 端采用硬件级 Android Keystore (AES-256-GCM) 加密持久化'
                  : '网页端密钥仅保存于内存会话，绝不写入 localStorage 或本地存储'}
              </p>
            </div>
          </div>

          {/* Style Generator Provider Switch */}
          <div className="space-y-2">
            <div className="text-xs font-bold" style={{ color: skin.ui.textPrimary }}>
              动态前端皮肤生成引擎
            </div>
            <div
              className="grid grid-cols-2 p-1 border-solid"
              style={{
                backgroundColor: skin.ui.surfaceAltBg,
                borderColor: skin.ui.borderColor,
                borderWidth: `${skin.ui.borderWidthPx}px`,
                borderRadius: `${Math.min(12, skin.ui.borderRadiusPx)}px`,
              }}
            >
              <button
                type="button"
                data-testid="provider-gemini-btn"
                onClick={() =>
                  onChangeAiProviderPrefs({ ...aiProviderPrefs, provider: 'gemini' })
                }
                className="h-9 text-xs font-bold cursor-pointer"
                style={{
                  borderRadius: `${Math.max(0, Math.min(8, skin.ui.borderRadiusPx - 2))}px`,
                  backgroundColor:
                    aiProviderPrefs.provider === 'gemini' ? skin.ui.accentHex : 'transparent',
                  color:
                    aiProviderPrefs.provider === 'gemini'
                      ? skin.ui.accentTextHex
                      : skin.ui.textMuted,
                }}
              >
                Google Gemini API
              </button>
              <button
                type="button"
                data-testid="provider-openai-btn"
                onClick={() =>
                  onChangeAiProviderPrefs({ ...aiProviderPrefs, provider: 'openai' })
                }
                className="h-9 text-xs font-bold cursor-pointer"
                style={{
                  borderRadius: `${Math.max(0, Math.min(8, skin.ui.borderRadiusPx - 2))}px`,
                  backgroundColor:
                    aiProviderPrefs.provider === 'openai' ? skin.ui.accentHex : 'transparent',
                  color:
                    aiProviderPrefs.provider === 'openai'
                      ? skin.ui.accentTextHex
                      : skin.ui.textMuted,
                }}
              >
                OpenAI 兼容外部 API
              </button>
            </div>
          </div>

          {/* Gemini Key + Model Settings */}
          <div
            className="skin-card p-3.5 space-y-2.5"
            style={{ backgroundColor: skin.ui.surfaceAltBg }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold" style={{ color: skin.ui.textPrimary }}>
                Gemini API Key（用于 Lyria 作曲 / Decision Model / 皮肤生成）
              </span>
              {envGeminiConfigured && (
                <span className="text-[11px] font-mono-num" style={{ color: '#22c55e' }}>
                  已就绪 ({envGeminiName})
                </span>
              )}
            </div>

            {isAndroid && androidGeminiStatus.hasSavedKey && (
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1" style={{ color: '#22c55e' }}>
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>已加密保存: {androidGeminiStatus.maskedKey}</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const res = clearAndroidApiKey();
                    onChangeAndroidGeminiStatus(res.status);
                    setKeyNotice('已从 Android Keystore 清除 Gemini API Key。');
                  }}
                  className="inline-flex items-center gap-1 text-xs cursor-pointer"
                  style={{ color: skin.ui.dangerHex }}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>清除</span>
                </button>
              </div>
            )}

            <div className="flex gap-2">
              <input
                type="password"
                autoComplete="off"
                value={geminiDraft}
                onChange={(e) => setGeminiDraft(e.target.value)}
                placeholder={
                  isAndroid
                    ? '输入 Gemini API Key 并加密保存'
                    : '输入临时 Gemini API Key（留空则使用服务端密钥）'
                }
                className="skin-btn flex-1 h-9 px-3 text-xs outline-none"
                style={{
                  backgroundColor: skin.ui.surfaceBg,
                  borderColor: skin.ui.borderColor,
                  color: skin.ui.textPrimary,
                }}
              />
              <button
                type="button"
                onClick={handleSaveGeminiKey}
                className="skin-accent-btn h-9 px-3.5 text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                {isAndroid ? '加密保存' : '应用密钥'}
              </button>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <label
                htmlFor="gemini-skin-model"
                className="text-xs shrink-0"
                style={{ color: skin.ui.textMuted }}
              >
                Gemini 皮肤模型：
              </label>
              <select
                id="gemini-skin-model"
                value={aiProviderPrefs.geminiModel}
                onChange={(e) =>
                  onChangeAiProviderPrefs({ ...aiProviderPrefs, geminiModel: e.target.value })
                }
                className="skin-btn flex-1 h-8 px-2 text-xs outline-none"
                style={{
                  backgroundColor: skin.ui.surfaceBg,
                  borderColor: skin.ui.borderColor,
                  color: skin.ui.textPrimary,
                }}
              >
                {GEMINI_SKIN_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* OpenAI-Compatible External API Settings */}
          <div
            className="skin-card p-3.5 space-y-2.5"
            style={{ backgroundColor: skin.ui.surfaceAltBg }}
          >
            <div className="text-xs font-bold" style={{ color: skin.ui.textPrimary }}>
              OpenAI 兼容外部 API（支持 OpenAI / DeepSeek / OpenRouter / 任意 HTTPS 中转）
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="url"
                data-testid="openai-baseurl-input"
                value={aiProviderPrefs.openaiBaseUrl}
                onChange={(e) =>
                  onChangeAiProviderPrefs({ ...aiProviderPrefs, openaiBaseUrl: e.target.value })
                }
                placeholder="https://api.openai.com/v1"
                className="skin-btn h-9 px-3 text-xs outline-none"
                style={{
                  backgroundColor: skin.ui.surfaceBg,
                  borderColor: skin.ui.borderColor,
                  color: skin.ui.textPrimary,
                }}
              />
              <input
                type="text"
                data-testid="openai-model-input"
                value={aiProviderPrefs.openaiModel}
                onChange={(e) =>
                  onChangeAiProviderPrefs({ ...aiProviderPrefs, openaiModel: e.target.value })
                }
                placeholder="模型名称，如 gpt-4o-mini"
                className="skin-btn h-9 px-3 text-xs outline-none"
                style={{
                  backgroundColor: skin.ui.surfaceBg,
                  borderColor: skin.ui.borderColor,
                  color: skin.ui.textPrimary,
                }}
              />
            </div>

            {isAndroid && androidOpenAiStatus.hasSavedKey && (
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1" style={{ color: '#22c55e' }}>
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>已加密保存: {androidOpenAiStatus.maskedKey}</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const res = clearAndroidOpenAiKey();
                    onChangeAndroidOpenAiStatus(res.status);
                    setKeyNotice('已清除 Android Keystore 中的 OpenAI 密钥。');
                  }}
                  className="inline-flex items-center gap-1 text-xs cursor-pointer"
                  style={{ color: skin.ui.dangerHex }}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>清除</span>
                </button>
              </div>
            )}

            <div className="flex gap-2">
              <input
                type="password"
                autoComplete="off"
                data-testid="openai-key-input"
                value={openaiDraft}
                onChange={(e) => setOpenaiDraft(e.target.value)}
                placeholder="输入 OpenAI 兼容 API Key (sk-...)"
                className="skin-btn flex-1 h-9 px-3 text-xs outline-none"
                style={{
                  backgroundColor: skin.ui.surfaceBg,
                  borderColor: skin.ui.borderColor,
                  color: skin.ui.textPrimary,
                }}
              />
              <button
                type="button"
                onClick={handleSaveOpenAiKey}
                className="skin-accent-btn h-9 px-3.5 text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                {isAndroid ? '加密保存' : '应用密钥'}
              </button>
            </div>
          </div>

          {keyNotice && (
            <div className="text-xs font-medium" style={{ color: skin.ui.accentHex }}>
              {keyNotice}
            </div>
          )}
        </section>

        {/* Section 2: In-App Version Update Checker (GitHub Releases Source) */}
        <section className="skin-panel p-4 space-y-3" data-testid="update-checker-section">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src="/icon-192.png"
                alt="音律黑块"
                className="w-11 h-11 shrink-0 object-cover border-solid"
                style={{
                  borderRadius: `${Math.min(12, skin.ui.borderRadiusPx)}px`,
                  borderWidth: `${skin.ui.borderWidthPx}px`,
                  borderColor: skin.ui.accentHex,
                }}
              />
              <div className="min-w-0">
                <h2
                  className="font-display text-base font-extrabold"
                  style={{ color: skin.ui.textPrimary }}
                >
                  版本更新 · v{APP_VERSION}
                </h2>
                <p className="text-[11px] truncate" style={{ color: skin.ui.textMuted }}>
                  更新源：github.com/gansxx/RhythmTile/releases
                </p>
              </div>
            </div>

            <button
              type="button"
              data-testid="check-update-btn"
              disabled={checkingUpdate}
              onClick={() => void handleCheckUpdate()}
              className="skin-accent-btn h-10 px-3.5 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap"
            >
              {checkingUpdate ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              <span>检查更新</span>
            </button>
          </div>

          {updateError && (
            <div className="text-xs" style={{ color: '#f87171' }}>
              {updateError}
            </div>
          )}

          {updateResult && (
            <div
              className="skin-card p-3 space-y-2.5"
              style={{
                backgroundColor: skin.ui.surfaceAltBg,
                borderColor: updateResult.hasUpdate ? skin.ui.accentHex : skin.ui.borderColor,
              }}
              data-testid="update-result-card"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold flex items-center gap-1.5" style={{ color: skin.ui.textPrimary }}>
                  <CheckCircle2
                    className="w-4 h-4"
                    style={{ color: updateResult.hasUpdate ? skin.ui.accentHex : '#22c55e' }}
                  />
                  <span>
                    {updateResult.hasUpdate
                      ? `发现新版本 v${updateResult.latestVersion} (${updateResult.releaseName})`
                      : updateResult.noReleasesYet
                        ? '当前为最新开发版（仓库暂无已发布 Tag）'
                        : `当前已是最新版本 (v${updateResult.currentVersion})`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => openTrustedReleaseUrl(updateResult.releaseUrl)}
                  className="text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                  style={{ color: skin.ui.accentHex }}
                >
                  <span>发布页</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>

              {updateResult.releaseNotes && (
                <p
                  className="text-xs whitespace-pre-line line-clamp-4"
                  style={{ color: skin.ui.textMuted }}
                >
                  {updateResult.releaseNotes}
                </p>
              )}

              {updateResult.apkAssets.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {updateResult.apkAssets.map((asset) => (
                    <button
                      key={asset.name}
                      type="button"
                      onClick={() => openTrustedReleaseUrl(asset.downloadUrl)}
                      className="skin-accent-btn h-9 px-3 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>
                        下载 {asset.name} ({formatBytesCompact(asset.sizeBytes)})
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {!updateResult && (
            <button
              type="button"
              onClick={() => openTrustedReleaseUrl(GITHUB_RELEASES_URL)}
              className="text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
              style={{ color: skin.ui.textMuted }}
            >
              <span>访问 GitHub Releases 页面</span>
              <ExternalLink className="w-3 h-3" />
            </button>
          )}
        </section>

        {/* Section 3: Player Progress & 8 Achievements */}
        <section className="skin-panel p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Award className="w-5 h-5" style={{ color: skin.ui.accentHex }} />
              <div>
                <h2
                  className="font-display text-base font-extrabold"
                  style={{ color: skin.ui.textPrimary }}
                >
                  节奏成就与生涯 ({playerProgress.unlockedAchievements.length}/{ACHIEVEMENT_CATALOG.length})
                </h2>
                <p className="text-[11px]" style={{ color: skin.ui.textMuted }}>
                  累计演奏 {playerProgress.totalPlays} 局 · 连续打卡 {playerProgress.dailyStreak} 天 · 狂热 FEVER {playerProgress.totalFeversTriggered} 次
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenScoreHistory}
              className="skin-btn h-9 px-3 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: skin.ui.surfaceAltBg,
                borderColor: skin.ui.borderColor,
                color: skin.ui.textPrimary,
              }}
            >
              <Trophy className="w-3.5 h-3.5" style={{ color: skin.ui.accentHex }} />
              <span>历史战绩</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {ACHIEVEMENT_CATALOG.map((ach) => {
              const unlocked = playerProgress.unlockedAchievements.includes(ach.id);
              return (
                <div
                  key={ach.id}
                  className="skin-card p-2.5 flex items-start gap-2.5"
                  style={{
                    backgroundColor: skin.ui.surfaceAltBg,
                    borderColor: unlocked ? skin.ui.accentHex : skin.ui.borderColor,
                    opacity: unlocked ? 1 : 0.62,
                  }}
                >
                  <div
                    className="w-7 h-7 shrink-0 flex items-center justify-center"
                    style={{
                      borderRadius: `${Math.min(8, skin.ui.borderRadiusPx)}px`,
                      backgroundColor: unlocked ? skin.ui.accentHex : 'rgba(148,163,184,0.16)',
                      color: unlocked ? skin.ui.accentTextHex : skin.ui.textMuted,
                    }}
                  >
                    {unlocked ? <CheckCircle2 className="w-4 h-4" /> : <Flame className="w-4 h-4" />}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold" style={{ color: skin.ui.textPrimary }}>
                      {ach.title}
                    </div>
                    <div className="text-[11px]" style={{ color: skin.ui.textMuted }}>
                      {ach.description}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
