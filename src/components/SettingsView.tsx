import { useEffect, useState } from 'react';
import {
  Bug,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Heart,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { GameSkinPack } from '../game/skinEngine';
import type { AiStyleProviderPrefs, UserMusicPreference } from '../game/types';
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
  clearErrorLogs,
  formatErrorLogsAsJson,
  formatErrorLogsAsText,
  getErrorLogs,
  getLogLevel,
  logAppDebug,
  setLogLevel,
  subscribeErrorLogs,
  type ErrorLogEntry,
  type ErrorLogLevel,
} from '../utils/errorLogger';
import { exportTextFileCrossPlatform } from '../utils/storage';
import {
  formatBytesCompact,
  GITHUB_RELEASES_URL,
  type UpdateCheckResult,
} from '../utils/updateChecker';
import { APP_VERSION } from '../version';
import { AppIconBadge } from './TitleEmblem';

interface SettingsViewProps {
  skin: GameSkinPack;
  aiProviderPrefs: AiStyleProviderPrefs;
  onChangeAiProviderPrefs: (next: AiStyleProviderPrefs) => void;
  userMusicPreference: UserMusicPreference;
  onSaveUserMusicPreference: (next: UserMusicPreference) => void;
  preferenceSyncing?: boolean;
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
  updateResult: UpdateCheckResult | null;
  onUpdateCheckResult: (res: UpdateCheckResult) => void;
}

const GEMINI_SKIN_MODELS = [
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Flash / Hydrogen (推荐·极速)' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite (轻量快速)' },
  { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite' },
  { id: 'gemini-4-neon', label: 'Gemini 4 Pro / Neon (精细美学)' },
];

const GEMINI_IMAGE_MODELS = [
  { id: 'gemini-nano-banana-2.1', label: 'Nano Banana 2.1 (推荐 · 高效艺术背景)' },
  { id: 'gemini-3.1-flash-image', label: 'Gemini 3.1 Flash Image (轻量生图)' },
] as const;

export function SettingsView({
  skin,
  aiProviderPrefs,
  onChangeAiProviderPrefs,
  userMusicPreference,
  onSaveUserMusicPreference,
  preferenceSyncing = false,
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
  updateResult,
  onUpdateCheckResult,
}: SettingsViewProps) {
  const [geminiDraft, setGeminiDraft] = useState(sessionGeminiKey);
  const [openaiDraft, setOpenaiDraft] = useState(sessionOpenAiKey);
  const [keyNotice, setKeyNotice] = useState<string | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [prefDraft, setPrefDraft] = useState(userMusicPreference.summary);
  const [prefNotice, setPrefNotice] = useState<string | null>(null);
  const [errorLogs, setErrorLogs] = useState<ErrorLogEntry[]>(() => getErrorLogs());
  const [logLevel, setLogLevelState] = useState<ErrorLogLevel>(() => getLogLevel());
  const [logNotice, setLogNotice] = useState<string | null>(null);

  useEffect(() => {
    setPrefDraft(userMusicPreference.summary);
  }, [userMusicPreference.summary]);

  useEffect(() => {
    return subscribeErrorLogs(() => {
      setErrorLogs(getErrorLogs());
      setLogLevelState(getLogLevel());
    });
  }, []);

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

            {/* Opt-in Image Generation Toggle for Style Backdrops (#9) */}
            <div
              className="mt-2 pt-2.5 border-t border-solid space-y-2"
              style={{ borderColor: skin.ui.borderColor }}
            >
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <div className="flex items-start gap-2 min-w-0">
                  <ImageIcon className="w-4 h-4 shrink-0 mt-0.5" style={{ color: skin.ui.accentHex }} />
                  <div className="min-w-0">
                    <div className="text-xs font-bold" style={{ color: skin.ui.textPrimary }}>
                      启用 AI 生图模型生成动态背景图
                    </div>
                    <div className="text-[11px]" style={{ color: skin.ui.textMuted }}>
                      默认关闭（仅程序化动态背景）。开启后，生成风格时将额外调用生图模型绘制壁纸并配合动态运镜。
                    </div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  data-testid="toggle-image-gen-skins"
                  checked={Boolean(aiProviderPrefs.enableImageGenForSkins)}
                  onChange={(e) =>
                    onChangeAiProviderPrefs({
                      ...aiProviderPrefs,
                      enableImageGenForSkins: e.target.checked,
                    })
                  }
                  className="w-4 h-4 shrink-0 accent-current"
                  style={{ color: skin.ui.accentHex }}
                />
              </label>

              {aiProviderPrefs.enableImageGenForSkins && (
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="gemini-image-model"
                    className="text-xs shrink-0"
                    style={{ color: skin.ui.textMuted }}
                  >
                    背景生图模型：
                  </label>
                  <select
                    id="gemini-image-model"
                    value={aiProviderPrefs.geminiImageModel}
                    onChange={(e) =>
                      onChangeAiProviderPrefs({
                        ...aiProviderPrefs,
                        geminiImageModel: e.target.value as AiStyleProviderPrefs['geminiImageModel'],
                      })
                    }
                    className="skin-btn flex-1 h-8 px-2 text-xs outline-none"
                    style={{
                      backgroundColor: skin.ui.surfaceBg,
                      borderColor: skin.ui.borderColor,
                      color: skin.ui.textPrimary,
                    }}
                  >
                    {GEMINI_IMAGE_MODELS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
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

        {/* Section 2: Saved User Music Preference Profile (#3 & #10) */}
        <section className="skin-panel p-4 space-y-3" data-testid="settings-user-preference-section">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Heart className="w-5 h-5" style={{ color: skin.ui.accentHex }} />
              <div>
                <h2
                  className="font-display text-base font-extrabold"
                  style={{ color: skin.ui.textPrimary }}
                >
                  我的 AI 音乐偏好档案
                </h2>
                <p className="text-[11px]" style={{ color: skin.ui.textMuted }}>
                  点击曲库“喜欢 / 不喜欢”时异步提炼并保存于此，可直接编辑并自动加入 AI 作曲提示词
                </p>
              </div>
            </div>
            {preferenceSyncing && (
              <span className="inline-flex items-center gap-1 text-[11px]" style={{ color: skin.ui.accentHex }}>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>模型更新中</span>
              </span>
            )}
          </div>

          <label className="flex items-center justify-between gap-2 text-xs cursor-pointer">
            <span style={{ color: skin.ui.textPrimary }}>AI 生成音乐与增强提示词时自动融入个人偏好</span>
            <input
              type="checkbox"
              data-testid="pref-autoinject-checkbox"
              checked={userMusicPreference.autoInjectToPrompts}
              onChange={(e) =>
                onSaveUserMusicPreference({
                  ...userMusicPreference,
                  autoInjectToPrompts: e.target.checked,
                  updatedAt: Date.now(),
                  lastUpdatedBy: 'manual',
                })
              }
              className="w-4 h-4 accent-current"
              style={{ color: skin.ui.accentHex }}
            />
          </label>

          <textarea
            rows={3}
            data-testid="settings-preference-textarea"
            value={prefDraft}
            onChange={(e) => setPrefDraft(e.target.value)}
            placeholder="例如：偏好 128~148 BPM 钢琴电音、国风古筝摇滚或轻快 Synthwave；避免过于噪杂的重金属嘶吼。"
            className="skin-btn w-full p-2.5 text-xs outline-none resize-y"
            style={{
              backgroundColor: skin.ui.surfaceAltBg,
              borderColor: skin.ui.borderColor,
              color: skin.ui.textPrimary,
            }}
          />

          {(userMusicPreference.likedKeywords.length > 0 ||
            userMusicPreference.dislikedKeywords.length > 0) && (
            <div className="flex flex-wrap gap-1.5 text-[10.5px]">
              {userMusicPreference.likedKeywords.map((kw) => (
                <span
                  key={`like-${kw}`}
                  className="px-2 py-0.5 rounded-full border"
                  style={{ borderColor: '#10b981', color: '#34d399' }}
                >
                  + {kw}
                </span>
              ))}
              {userMusicPreference.dislikedKeywords.map((kw) => (
                <span
                  key={`dislike-${kw}`}
                  className="px-2 py-0.5 rounded-full border"
                  style={{ borderColor: '#f43f5e', color: '#fb7185' }}
                >
                  - {kw}
                </span>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px]" style={{ color: skin.ui.textMuted }}>
              {userMusicPreference.updatedAt > 0
                ? `最近更新：${new Date(userMusicPreference.updatedAt).toLocaleString()} (${
                    userMusicPreference.lastUpdatedBy === 'ai' ? 'AI 异步提炼' : '手动编辑'
                  })`
                : '尚未建立偏好记录'}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setPrefDraft('');
                  onSaveUserMusicPreference({
                    summary: '',
                    likedKeywords: [],
                    dislikedKeywords: [],
                    autoInjectToPrompts: userMusicPreference.autoInjectToPrompts,
                    updatedAt: Date.now(),
                    lastUpdatedBy: 'manual',
                  });
                  setPrefNotice('已清空音乐偏好档案。');
                }}
                className="skin-btn h-8 px-2.5 text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: skin.ui.surfaceAltBg,
                  borderColor: skin.ui.borderColor,
                  color: skin.ui.dangerHex,
                }}
              >
                清空
              </button>
              <button
                type="button"
                data-testid="save-settings-preference-btn"
                onClick={() => {
                  onSaveUserMusicPreference({
                    ...userMusicPreference,
                    summary: prefDraft.trim(),
                    updatedAt: Date.now(),
                    lastUpdatedBy: 'manual',
                  });
                  setPrefNotice('已保存音乐偏好至设置，将在下次 AI 作曲时自动应用。');
                }}
                className="skin-accent-btn h-8 px-3 text-xs font-bold cursor-pointer"
              >
                保存偏好
              </button>
            </div>
          </div>
          {prefNotice && (
            <div className="text-xs font-medium" style={{ color: skin.ui.accentHex }}>
              {prefNotice}
            </div>
          )}
        </section>

        {/* Section 3: In-App Version Update Checker (GitHub Releases Source) */}
        <section className="skin-panel p-4 space-y-3" data-testid="update-checker-section">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <AppIconBadge skin={skin} sizeClassName="w-11 h-11" />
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

        {/* Section 4: Built-in Error Logger & Diagnostic Export (#8) */}
        <section className="skin-panel p-4 space-y-3" data-testid="error-logger-section">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bug className="w-5 h-5" style={{ color: skin.ui.accentHex }} />
              <div>
                <h2
                  className="font-display text-base font-extrabold"
                  style={{ color: skin.ui.textPrimary }}
                >
                  内置报错日志与诊断导出 ({errorLogs.length})
                </h2>
                <p className="text-[11px]" style={{ color: skin.ui.textMuted }}>
                  自动记录运行异常与接口报错（已自动脱敏 API 密钥），便于快速定位问题
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                data-testid="copy-error-logs-btn"
                onClick={async () => {
                  const txt = formatErrorLogsAsText({
                    platform: isAndroid ? 'android-native' : 'web',
                    provider: aiProviderPrefs.provider,
                  });
                  try {
                    await navigator.clipboard.writeText(txt);
                    setLogNotice('已复制完整诊断日志到剪贴板。');
                  } catch {
                    setLogNotice('剪贴板不可用，请点击“导出 TXT”。');
                  }
                }}
                className="skin-btn h-8 px-2.5 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                style={{
                  backgroundColor: skin.ui.surfaceAltBg,
                  borderColor: skin.ui.borderColor,
                  color: skin.ui.textPrimary,
                }}
              >
                <Copy className="w-3.5 h-3.5" />
                <span>复制</span>
              </button>

              <button
                type="button"
                data-testid="export-error-logs-txt-btn"
                onClick={() => {
                  const txt = formatErrorLogsAsText({
                    platform: isAndroid ? 'android-native' : 'web',
                    provider: aiProviderPrefs.provider,
                  });
                  const method = exportTextFileCrossPlatform(
                    `rhythmtile-logs-${Date.now()}.txt`,
                    txt,
                    'text/plain;charset=utf-8',
                  );
                  setLogNotice(method === 'native-share' ? '已调起系统分享导出 TXT 日志。' : '已下载 TXT 报错日志。');
                }}
                className="skin-btn h-8 px-2.5 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                style={{
                  backgroundColor: skin.ui.surfaceAltBg,
                  borderColor: skin.ui.borderColor,
                  color: skin.ui.accentHex,
                }}
              >
                <Download className="w-3.5 h-3.5" />
                <span>导出 TXT</span>
              </button>

              <button
                type="button"
                data-testid="export-error-logs-json-btn"
                onClick={() => {
                  const jsonStr = formatErrorLogsAsJson({
                    platform: isAndroid ? 'android-native' : 'web',
                    provider: aiProviderPrefs.provider,
                  });
                  const method = exportTextFileCrossPlatform(
                    `rhythmtile-logs-${Date.now()}.json`,
                    jsonStr,
                    'application/json;charset=utf-8',
                  );
                  setLogNotice(method === 'native-share' ? '已调起系统分享导出 JSON 日志。' : '已下载 JSON 报错日志。');
                }}
                className="skin-btn h-8 px-2.5 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                style={{
                  backgroundColor: skin.ui.surfaceAltBg,
                  borderColor: skin.ui.borderColor,
                  color: skin.ui.textPrimary,
                }}
              >
                <Download className="w-3.5 h-3.5" />
                <span>JSON</span>
              </button>

              <button
                type="button"
                data-testid="clear-error-logs-btn"
                onClick={() => {
                  clearErrorLogs();
                  setLogNotice('已清空本地报错日志。');
                }}
                className="skin-btn h-8 px-2 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                style={{
                  backgroundColor: skin.ui.surfaceAltBg,
                  borderColor: skin.ui.borderColor,
                  color: skin.ui.dangerHex,
                }}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>清空</span>
              </button>
            </div>
          </div>

          {logNotice && (
            <div className="text-xs font-medium" style={{ color: skin.ui.accentHex }}>
              {logNotice}
            </div>
          )}

          {/* Selectable Log Level */}
          <div
            className="skin-card p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
            style={{ backgroundColor: skin.ui.surfaceAltBg }}
          >
            <div style={{ color: skin.ui.textMuted }}>
              <strong style={{ color: skin.ui.textPrimary }}>日志记录等级：</strong>
              <span>{logLevel === 'debug' ? '记录全部调试、信息、警告与报错' : `仅记录 ${logLevel.toUpperCase()} 及以上级别`}</span>
            </div>
            <div className="flex items-center gap-1" data-testid="log-level-selector">
              {(['debug', 'info', 'warn', 'error'] as const).map((lvl) => {
                const active = logLevel === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    data-testid={`log-level-${lvl}`}
                    onClick={() => {
                      setLogLevel(lvl);
                      setLogLevelState(lvl);
                      if (lvl === 'debug') {
                        logAppDebug('settings.logger', '已切换日志等级为 DEBUG，后续将记录嵌入向量与详细调试日志。');
                      }
                      setLogNotice(`日志等级已切换为 ${lvl.toUpperCase()}。`);
                    }}
                    className="skin-btn h-7 px-2 text-[11px] font-mono-num font-bold uppercase cursor-pointer"
                    style={{
                      backgroundColor: active ? skin.ui.accentHex : skin.ui.surfaceBg,
                      borderColor: active ? skin.ui.accentHex : skin.ui.borderColor,
                      color: active ? skin.ui.accentTextHex : skin.ui.textMuted,
                    }}
                  >
                    {lvl}
                  </button>
                );
              })}
            </div>
          </div>

          {errorLogs.length === 0 ? (
            <div
              className="skin-card p-3 text-xs text-center"
              style={{ backgroundColor: skin.ui.surfaceAltBg, color: skin.ui.textMuted }}
            >
              当前运行平稳，暂无报错记录。
            </div>
          ) : (
            <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
              {errorLogs.slice(0, 30).map((entry) => (
                <div
                  key={entry.id}
                  className="skin-card p-2.5 text-[11px] space-y-1"
                  style={{ backgroundColor: skin.ui.surfaceAltBg }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="font-mono-num font-bold"
                      style={{
                        color:
                          entry.level === 'error'
                            ? '#f87171'
                            : entry.level === 'warn'
                              ? '#fbbf24'
                              : entry.level === 'debug'
                                ? '#38bdf8'
                                : '#34d399',
                      }}
                    >
                      [{entry.level.toUpperCase()}] {entry.source}
                      {entry.code ? ` (${entry.code})` : ''}
                    </span>
                    <span className="font-mono-num text-[10px]" style={{ color: skin.ui.textMuted }}>
                      {new Date(entry.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  <div className="break-words" style={{ color: skin.ui.textPrimary }}>
                    {entry.message}
                  </div>
                  {entry.detail && (
                    <pre
                      className="text-[10px] font-mono-num whitespace-pre-wrap break-all opacity-75 max-h-20 overflow-y-auto"
                      style={{ color: skin.ui.textMuted }}
                    >
                      {entry.detail}
                    </pre>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
