import { useMemo, useRef, useState } from 'react';
import {
  Award,
  Check,
  CheckCircle2,
  Download,
  Edit3,
  Flame,
  Folder,
  FolderPlus,
  GitBranch,
  Heart,
  Loader2,
  Play,
  Plus,
  Search,
  Sparkles,
  Tag,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Trophy,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { analyzeAudioBuffer } from '../game/audioAnalyzer';
import { ACHIEVEMENT_CATALOG } from '../game/engagement';
import {
  classifyMusicLightweight,
  createRemixStage,
  MUSIC_CATEGORIES,
  MUSIC_CATEGORY_MAP,
  REMIX_STYLES,
} from '../game/musicTaxonomy';
import { sortStagesNewestFirst } from '../game/preferenceUtils';
import { generateProportionalChart } from '../game/rhythmGenerator';
import { SAMPLE_SKIN_PACKS, type GameSkinPack } from '../game/skinEngine';
import { VISUAL_THEME_LIST } from '../game/themes';
import type {
  MusicCategoryId,
  MusicFolder,
  PlayerProgress,
  RatioScalePreset,
  RemixStyleId,
  StageConfig,
} from '../game/types';
import {
  classifyMusicWithDecisionModel,
  embedTextWithGemini,
} from '../utils/androidBridge';
import { audioPlayer } from '../utils/audioPlayer';
import { logAppDebug } from '../utils/errorLogger';
import {
  buildSongEmbeddingText,
  cosineSimilarity,
  loadSongEmbeddings,
  saveSongEmbedding,
  type SongEmbeddingRecord,
} from '../utils/storage';

interface MusicLibraryViewProps {
  stages: StageConfig[];
  selectedStageId: string;
  skin: GameSkinPack;
  customSkins: GameSkinPack[];
  folders: MusicFolder[];
  playerProgress: PlayerProgress;
  defaultRatioScale: RatioScalePreset;
  sessionGeminiKey: string;
  onSelectAndPlay: (stage: StageConfig) => void;
  onSelectStage: (stageId: string) => void;
  onImportTrack: (
    stage: StageConfig,
    audioBuffer: AudioBuffer,
    audioBytes: ArrayBuffer,
    mimeType: string,
    autoPlay: boolean,
  ) => void;
  onRenameTrack: (stageId: string, newTitle: string) => void;
  onToggleFavorite: (stageId: string) => void;
  onSetTrackFeedback: (stage: StageConfig, feedback: 'like' | 'dislike' | null) => void;
  onUpdateTrackCategory: (
    stageId: string,
    category: MusicCategoryId,
    confidence: number,
    method: 'gemini-decision-1' | 'acoustic-lite' | 'manual',
  ) => void;
  onUpdateTrackDefaultSkin: (stageId: string, skinId: string | null) => void;
  onToggleTrackFolder: (stageId: string, folderId: string) => void;
  onCreateFolder: (name: string) => void;
  onDeleteFolder: (folderId: string) => void;
  onCreateRemix: (sourceStage: StageConfig, remixStage: StageConfig) => void;
  onExportTrackAudio: (stage: StageConfig) => Promise<void>;
  onDeleteTrack: (stageId: string) => void;
  onGoToAiComposer: () => void;
  onOpenScoreHistory: () => void;
}

type LibraryFilter =
  | { type: 'all' }
  | { type: 'favorites' }
  | { type: 'remixes' }
  | { type: 'folder'; folderId: string }
  | { type: 'category'; category: MusicCategoryId };

export function MusicLibraryView({
  stages,
  selectedStageId,
  skin,
  customSkins,
  folders,
  playerProgress,
  defaultRatioScale,
  sessionGeminiKey,
  onSelectAndPlay,
  onSelectStage,
  onImportTrack,
  onRenameTrack,
  onToggleFavorite,
  onSetTrackFeedback,
  onUpdateTrackCategory,
  onUpdateTrackDefaultSkin,
  onToggleTrackFolder,
  onCreateFolder,
  onDeleteFolder,
  onCreateRemix,
  onExportTrackAudio,
  onDeleteTrack,
  onGoToAiComposer,
  onOpenScoreHistory,
}: MusicLibraryViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [filter, setFilter] = useState<LibraryFilter>({ type: 'all' });
  const [newFolderName, setNewFolderName] = useState('');
  const [showFolderForm, setShowFolderForm] = useState(false);

  // Inline rename state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');

  // Folder assignment drawer for a track
  const [folderAssignStageId, setFolderAssignStageId] = useState<string | null>(null);

  // Remix builder drawer for a track
  const [remixSourceStage, setRemixSourceStage] = useState<StageConfig | null>(null);
  const [remixStyle, setRemixStyle] = useState<RemixStyleId>('standard');
  const [remixRatio, setRemixRatio] = useState<RatioScalePreset>(defaultRatioScale);
  const [remixTitle, setRemixTitle] = useState('');

  // Search & Vector Search state
  const [searchMode, setSearchMode] = useState<'name' | 'vector'>('name');
  const [searchQuery, setSearchQuery] = useState('');
  const [vectorScores, setVectorScores] = useState<Record<string, number> | null>(null);
  const [vectorSearching, setVectorSearching] = useState(false);
  const [indexingVectors, setIndexingVectors] = useState(false);
  const [embeddingsMap, setEmbeddingsMap] = useState<Record<string, SongEmbeddingRecord>>(() =>
    loadSongEmbeddings(),
  );

  // Async action statuses
  const [importing, setImporting] = useState(false);
  const [classifyingId, setClassifyingId] = useState<string | null>(null);
  const [batchClassifying, setBatchClassifying] = useState(false);
  const [exportingId, setExportingId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const indexedCount = useMemo(
    () => stages.filter((s) => Boolean(embeddingsMap[s.id])).length,
    [stages, embeddingsMap],
  );

  const filteredStages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = stages.filter((st) => {
      if (filter.type === 'favorites' && !st.favorite) return false;
      if (filter.type === 'remixes' && !st.remixOfId) return false;
      if (filter.type === 'folder' && !st.folderIds?.includes(filter.folderId)) return false;
      if (filter.type === 'category' && st.category !== filter.category) return false;
      if (searchMode === 'name' && q) {
        const hay = `${st.title} ${st.subtitle} ${st.composerTag} ${st.aiPrompt ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (searchMode === 'vector' && vectorScores) {
        if (!(st.id in vectorScores)) return false;
      }
      return true;
    });
    if (searchMode === 'vector' && vectorScores) {
      return [...matched].sort((a, b) => (vectorScores[b.id] ?? 0) - (vectorScores[a.id] ?? 0));
    }
    return sortStagesNewestFirst(matched);
  }, [stages, filter, searchMode, searchQuery, vectorScores]);

  const handleRunVectorSearch = async () => {
    const q = searchQuery.trim();
    if (!q) {
      setVectorScores(null);
      return;
    }
    const latestMap = loadSongEmbeddings();
    setEmbeddingsMap(latestMap);
    const indexedIds = Object.keys(latestMap);
    if (indexedIds.length === 0) {
      setErrorMessage('本地尚无歌曲向量索引，请先点击“补全曲库向量”或生成一首 AI 新曲。');
      return;
    }
    setVectorSearching(true);
    setErrorMessage(null);
    setStatusMessage(`正在调用嵌入模型检索「${q}」...`);
    try {
      const qEmb = await embedTextWithGemini({
        text: q,
        userApiKey: sessionGeminiKey,
      });
      const scores: Record<string, number> = {};
      for (const st of stages) {
        const rec = latestMap[st.id];
        if (rec && Array.isArray(rec.vector) && rec.vector.length > 0) {
          scores[st.id] = cosineSimilarity(qEmb.embedding, rec.vector);
        }
      }
      setVectorScores(scores);
      logAppDebug(
        'embedding.search',
        `向量搜曲完成：「${q}」，匹配 ${Object.keys(scores).length} 首已索引曲目`,
      );
      setStatusMessage(`已完成语义向量搜曲（匹配 ${Object.keys(scores).length} 首曲目）。`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : '向量搜索失败。');
    } finally {
      setVectorSearching(false);
    }
  };

  const handleIndexMissingEmbeddings = async () => {
    const latestMap = loadSongEmbeddings();
    const missing = stages.filter((s) => !latestMap[s.id]);
    if (missing.length === 0) {
      setStatusMessage('当前曲库所有曲目均已生成本地嵌入向量。');
      return;
    }
    setIndexingVectors(true);
    setErrorMessage(null);
    let successCount = 0;
    try {
      for (const st of missing.slice(0, 12)) {
        setStatusMessage(`正在为「${st.title}」计算嵌入向量 (${successCount + 1}/${Math.min(missing.length, 12)})...`);
        const textToEmbed = buildSongEmbeddingText(st);
        const embRes = await embedTextWithGemini({
          text: textToEmbed,
          userApiKey: sessionGeminiKey,
        });
        const nextMap = saveSongEmbedding({
          stageId: st.id,
          vector: embRes.embedding,
          model: embRes.model,
          textPreview: textToEmbed.slice(0, 120),
          updatedAt: Date.now(),
        });
        setEmbeddingsMap(nextMap);
        logAppDebug(
          'embedding.song',
          `调用嵌入模型计算向量存入本地成功：「${st.title}」(${embRes.model}, ${embRes.dimensions}维)`,
        );
        successCount += 1;
      }
      setStatusMessage(`已为 ${successCount} 首曲目生成并保存本地嵌入向量。`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : '批量计算歌曲向量失败。');
    } finally {
      setIndexingVectors(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImporting(true);
    setErrorMessage(null);
    setStatusMessage(`正在解析「${file.name}」的节拍与声学特征...`);

    try {
      const fileBytes = await file.arrayBuffer();
      const { audioBuffer, rawBytes } = await audioPlayer.decodeAudioBytes(
        fileBytes,
        file.type || 'audio/mpeg',
      );
      const analysis = analyzeAudioBuffer(audioBuffer);
      const chart = generateProportionalChart(analysis, {
        ratioScale: defaultRatioScale,
        seed: Math.floor(Date.now() % 100000),
      });

      const cleanTitle =
        file.name.replace(/\.[^/.]+$/, '').trim().slice(0, 36) || '本地导入曲目';
      const lite = classifyMusicLightweight({
        title: cleanTitle,
        bpm: analysis.detectedBpm,
        features: analysis.features,
      });

      const maxPossibleScore = Math.max(2400, chart.tiles.length * 360);
      const newStage: StageConfig = {
        id: `upload-${Date.now()}-${Math.floor(Math.random() * 999)}`,
        stageNumber: stages.length + 1,
        title: cleanTitle,
        subtitle: `本地音频 · ${analysis.detectedBpm} BPM · ${Math.round(analysis.durationSec)}s`,
        composerTag: '本地导入',
        source: 'upload',
        difficultyLabel: `自定义 · ${defaultRatioScale}x`,
        targetScore: Math.round(maxPossibleScore * 0.62),
        starThresholds: [
          Math.round(maxPossibleScore * 0.35),
          Math.round(maxPossibleScore * 0.62),
          Math.round(maxPossibleScore * 0.85),
        ],
        themeId: analysis.suggestedThemeId,
        ratioScale: defaultRatioScale,
        bpm: analysis.detectedBpm,
        durationSec: analysis.durationSec,
        chart,
        analysis,
        persistedOffline: true,
        category: lite.category,
        categoryConfidence: lite.confidence,
        categoryMethod: lite.method,
        createdAt: Date.now(),
      };

      onImportTrack(newStage, audioBuffer, rawBytes, file.type || 'audio/mpeg', false);
      setStatusMessage(
        `已离线保存「${cleanTitle}」至本地曲库（${analysis.detectedBpm} BPM · 归类：${MUSIC_CATEGORY_MAP[lite.category].label}）。`,
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : '无法解析该音频文件，请尝试 MP3 / WAV / OGG / M4A。',
      );
    } finally {
      setImporting(false);
    }
  };

  const handleClassifyTrackWithDecisionModel = async (stage: StageConfig) => {
    setClassifyingId(stage.id);
    setErrorMessage(null);
    try {
      const res = await classifyMusicWithDecisionModel({
        title: stage.title,
        subtitle: stage.subtitle,
        prompt: stage.aiPrompt,
        lyrics: stage.lyrics,
        bpm: stage.bpm,
        brightness: stage.analysis?.features.brightness,
        bassRatio: stage.analysis?.features.bassRatio,
        dynamicRange: stage.analysis?.features.dynamicRange,
        averageEnergy: stage.analysis?.features.averageEnergy,
        userApiKey: sessionGeminiKey,
      });
      onUpdateTrackCategory(stage.id, res.category, res.confidence, 'gemini-decision-1');
      setStatusMessage(
        `Google Decision Model 已将「${stage.title}」归类为「${MUSIC_CATEGORY_MAP[res.category].label}」（置信度 ${Math.round(res.confidence * 100)}%）。`,
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'AI 自动分类失败。');
    } finally {
      setClassifyingId(null);
    }
  };

  const handleBatchClassifyAll = async (mode: 'decision' | 'lite') => {
    setErrorMessage(null);
    if (mode === 'lite') {
      let updated = 0;
      for (const st of stages) {
        const res = classifyMusicLightweight({
          title: st.title,
          prompt: st.aiPrompt ?? st.subtitle,
          bpm: st.bpm,
          features: st.analysis?.features,
        });
        onUpdateTrackCategory(st.id, res.category, res.confidence, 'acoustic-lite');
        updated++;
      }
      setStatusMessage(`已使用离线声学轻量引擎完成全部 ${updated} 首曲目自动分类。`);
      return;
    }

    setBatchClassifying(true);
    let successCount = 0;
    try {
      const targets = stages.filter((s) => s.categoryMethod !== 'gemini-decision-1').slice(0, 6);
      const list = targets.length > 0 ? targets : stages.slice(0, 4);
      for (const st of list) {
        const res = await classifyMusicWithDecisionModel({
          title: st.title,
          subtitle: st.subtitle,
          prompt: st.aiPrompt,
          lyrics: st.lyrics,
          bpm: st.bpm,
          brightness: st.analysis?.features.brightness,
          bassRatio: st.analysis?.features.bassRatio,
          dynamicRange: st.analysis?.features.dynamicRange,
          averageEnergy: st.analysis?.features.averageEnergy,
          userApiKey: sessionGeminiKey,
        });
        onUpdateTrackCategory(st.id, res.category, res.confidence, 'gemini-decision-1');
        successCount++;
      }
      setStatusMessage(`Google Decision Model 已完成 ${successCount} 首曲目的精准分类。`);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Decision Model 批量分类失败，可点击“离线轻量分类”立即分类。',
      );
    } finally {
      setBatchClassifying(false);
    }
  };

  const openRemixBuilder = (stage: StageConfig) => {
    setRemixSourceStage(stage);
    setRemixStyle('standard');
    setRemixRatio(stage.ratioScale);
    setRemixTitle(`${stage.title} · 经典重编`);
  };

  const handleConfirmRemix = () => {
    if (!remixSourceStage) return;
    const remix = createRemixStage(remixSourceStage, {
      remixTitle: remixTitle.trim() || `${remixSourceStage.title} (Remix)`,
      remixStyle,
      ratioScale: remixRatio,
    });
    onCreateRemix(remixSourceStage, remix);
    setStatusMessage(`已基于「${remixSourceStage.title}」创建新 Remix 曲目「${remix.title}」！`);
    setRemixSourceStage(null);
  };

  const handleSubmitFolder = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    onCreateFolder(trimmed);
    setNewFolderName('');
    setShowFolderForm(false);
    setStatusMessage(`已创建收藏夹「${trimmed}」。`);
  };

  return (
    <div
      className="fixed inset-0 z-20 overflow-y-auto pb-24 pt-4 px-3 sm:px-6"
      data-testid="music-library-screen"
    >
      <div className="max-w-3xl mx-auto space-y-4">
        {/* Top Action Header */}
        <header className="skin-panel p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <h1
              className="font-display text-xl sm:text-2xl font-extrabold"
              style={{ color: skin.ui.textPrimary }}
            >
              曲库与收藏管理
            </h1>
            <p className="text-xs mt-0.5" style={{ color: skin.ui.textMuted }}>
              本地导入保存 · 音频导出 · 改名收藏 · AI 自动分类 · Remix 编谱
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*,.mp3,.wav,.ogg,.m4a,.flac"
              className="hidden"
              onChange={(e) => void handleFileChange(e)}
            />
            <button
              type="button"
              data-testid="library-import-btn"
              disabled={importing}
              onClick={() => fileInputRef.current?.click()}
              className="skin-accent-btn h-10 px-3.5 text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {importing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Upload className="w-4 h-4" />
              )}
              <span>导入本地音乐</span>
            </button>

            <button
              type="button"
              onClick={onGoToAiComposer}
              className="skin-btn h-10 px-3 text-xs sm:text-sm font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: skin.ui.surfaceAltBg,
                borderColor: skin.ui.borderColor,
                color: skin.ui.textPrimary,
              }}
            >
              <Sparkles className="w-4 h-4" style={{ color: skin.ui.accentHex }} />
              <span>AI 作曲</span>
            </button>
          </div>
        </header>

        {/* Auto-Classification Toolbar (Google Decision Model + Offline Lightweight) */}
        <section className="skin-panel p-3.5 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs" style={{ color: skin.ui.textMuted }}>
            智能分类引擎：支持 <strong style={{ color: skin.ui.textPrimary }}>Google Decision Model</strong> 与离线声学分类
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="batch-decision-classify-btn"
              disabled={batchClassifying}
              onClick={() => void handleBatchClassifyAll('decision')}
              className="skin-btn h-9 px-3 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: skin.ui.surfaceAltBg,
                borderColor: skin.ui.accentHex,
                color: skin.ui.accentHex,
              }}
            >
              {batchClassifying ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Wand2 className="w-3.5 h-3.5" />
              )}
              <span>Decision Model 分类</span>
            </button>

            <button
              type="button"
              data-testid="batch-lite-classify-btn"
              onClick={() => void handleBatchClassifyAll('lite')}
              className="skin-btn h-9 px-3 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: skin.ui.surfaceAltBg,
                borderColor: skin.ui.borderColor,
                color: skin.ui.textPrimary,
              }}
            >
              <Tag className="w-3.5 h-3.5" />
              <span>离线轻量分类</span>
            </button>
          </div>
        </section>

        {/* Feedback Banners */}
        {statusMessage && (
          <div
            className="skin-card px-3.5 py-2.5 text-xs flex items-center justify-between gap-2"
            style={{
              backgroundColor: skin.ui.surfaceBg,
              borderColor: skin.ui.accentHex,
              color: skin.ui.textPrimary,
            }}
          >
            <span>{statusMessage}</span>
            <button
              type="button"
              onClick={() => setStatusMessage(null)}
              aria-label="关闭提示"
              className="cursor-pointer opacity-70 hover:opacity-100"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        {errorMessage && (
          <div
            className="skin-card px-3.5 py-2.5 text-xs flex items-center justify-between gap-2"
            style={{
              backgroundColor: 'rgba(127, 29, 29, 0.88)',
              borderColor: '#ef4444',
              color: '#fecaca',
            }}
          >
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              aria-label="关闭错误"
              className="cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Folders & Categories Filter Shelf */}
        <section className="skin-panel p-3.5 space-y-3">
          {/* Name Search & AI Vector Search Bar */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                className="inline-flex p-0.5 border-solid"
                style={{
                  backgroundColor: skin.ui.surfaceAltBg,
                  borderColor: skin.ui.borderColor,
                  borderWidth: `${skin.ui.borderWidthPx}px`,
                  borderRadius: `${Math.min(10, skin.ui.borderRadiusPx)}px`,
                }}
              >
                <button
                  type="button"
                  data-testid="music-search-mode-name"
                  onClick={() => {
                    setSearchMode('name');
                    setVectorScores(null);
                  }}
                  className="h-7 px-2.5 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  style={{
                    borderRadius: `${Math.max(0, Math.min(8, skin.ui.borderRadiusPx - 2))}px`,
                    backgroundColor: searchMode === 'name' ? skin.ui.accentHex : 'transparent',
                    color: searchMode === 'name' ? skin.ui.accentTextHex : skin.ui.textMuted,
                  }}
                >
                  <Search className="w-3 h-3" />
                  <span>名称搜索</span>
                </button>
                <button
                  type="button"
                  data-testid="music-search-mode-vector"
                  onClick={() => {
                    setSearchMode('vector');
                    setEmbeddingsMap(loadSongEmbeddings());
                  }}
                  className="h-7 px-2.5 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  style={{
                    borderRadius: `${Math.max(0, Math.min(8, skin.ui.borderRadiusPx - 2))}px`,
                    backgroundColor: searchMode === 'vector' ? skin.ui.accentHex : 'transparent',
                    color: searchMode === 'vector' ? skin.ui.accentTextHex : skin.ui.textMuted,
                  }}
                >
                  <Sparkles className="w-3 h-3" />
                  <span>AI 向量搜曲</span>
                </button>
              </div>

              {searchMode === 'vector' && (
                <div className="flex items-center gap-2 text-[11px]" style={{ color: skin.ui.textMuted }}>
                  <span>
                    已索引 <strong style={{ color: skin.ui.accentHex }}>{indexedCount}/{stages.length}</strong>
                  </span>
                  {indexedCount < stages.length && (
                    <button
                      type="button"
                      data-testid="index-missing-vectors-btn"
                      disabled={indexingVectors}
                      onClick={() => void handleIndexMissingEmbeddings()}
                      className="skin-btn h-7 px-2 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                      style={{
                        backgroundColor: skin.ui.surfaceAltBg,
                        borderColor: skin.ui.accentHex,
                        color: skin.ui.accentHex,
                      }}
                    >
                      {indexingVectors ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                      <span>补全曲库向量</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="flex gap-1.5">
              <div className="relative flex-1">
                <Search
                  className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: skin.ui.textMuted }}
                />
                <input
                  type="text"
                  data-testid="music-library-search-input"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && searchMode === 'vector') {
                      void handleRunVectorSearch();
                    }
                  }}
                  placeholder={
                    searchMode === 'vector'
                      ? '输入心情、风格或场景描述进行语义向量搜曲（如：深夜放松的钢琴曲）...'
                      : '搜索曲库名称、风格标签或提示词...'
                  }
                  className="skin-btn w-full h-9 pl-8 pr-8 text-xs outline-none"
                  style={{
                    backgroundColor: skin.ui.surfaceAltBg,
                    borderColor: skin.ui.borderColor,
                    color: skin.ui.textPrimary,
                  }}
                />
                {searchQuery.length > 0 && (
                  <button
                    type="button"
                    aria-label="清空曲库搜索"
                    onClick={() => {
                      setSearchQuery('');
                      setVectorScores(null);
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 cursor-pointer opacity-75 hover:opacity-100"
                    style={{ color: skin.ui.textMuted }}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              {searchMode === 'vector' && (
                <button
                  type="button"
                  data-testid="run-vector-search-btn"
                  disabled={vectorSearching || !searchQuery.trim()}
                  onClick={() => void handleRunVectorSearch()}
                  className="skin-accent-btn h-9 px-3 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  {vectorSearching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                  <span>向量搜索</span>
                </button>
              )}
            </div>
          </div>

          {/* Primary views + Custom Folders */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `全部 (${stages.length})` },
                {
                  id: 'favorites',
                  label: `收藏 (${stages.filter((s) => s.favorite).length})`,
                },
                {
                  id: 'remixes',
                  label: `Remix (${stages.filter((s) => s.remixOfId).length})`,
                },
              ] as const
            ).map((item) => {
              const active = filter.type === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setFilter({ type: item.id })}
                  className="skin-btn h-8 px-3 text-xs font-semibold cursor-pointer whitespace-nowrap"
                  style={{
                    backgroundColor: active ? skin.ui.accentHex : skin.ui.surfaceAltBg,
                    borderColor: active ? skin.ui.accentHex : skin.ui.borderColor,
                    color: active ? skin.ui.accentTextHex : skin.ui.textPrimary,
                  }}
                >
                  {item.label}
                </button>
              );
            })}

            {folders.map((folder) => {
              const active = filter.type === 'folder' && filter.folderId === folder.id;
              const count = stages.filter((s) => s.folderIds?.includes(folder.id)).length;
              return (
                <div key={folder.id} className="inline-flex items-center">
                  <button
                    type="button"
                    onClick={() => setFilter({ type: 'folder', folderId: folder.id })}
                    className="skin-btn h-8 px-2.5 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor: active ? skin.ui.accentHex : skin.ui.surfaceAltBg,
                      borderColor: active ? skin.ui.accentHex : skin.ui.borderColor,
                      color: active ? skin.ui.accentTextHex : skin.ui.textPrimary,
                    }}
                  >
                    <Folder className="w-3.5 h-3.5" />
                    <span>
                      {folder.name} ({count})
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={`删除收藏夹 ${folder.name}`}
                    onClick={() => {
                      if (active) setFilter({ type: 'all' });
                      onDeleteFolder(folder.id);
                    }}
                    className="ml-0.5 p-1 opacity-65 hover:opacity-100 cursor-pointer"
                    style={{ color: skin.ui.textMuted }}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}

            <button
              type="button"
              data-testid="new-folder-toggle-btn"
              onClick={() => setShowFolderForm((v) => !v)}
              className="skin-btn h-8 px-2.5 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: 'transparent',
                borderColor: skin.ui.borderColor,
                color: skin.ui.accentHex,
              }}
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>新建收藏夹</span>
            </button>
          </div>

          {showFolderForm && (
            <form onSubmit={handleSubmitFolder} className="flex items-center gap-2">
              <input
                type="text"
                data-testid="new-folder-input"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="输入收藏夹名称，如：夜跑高燃 / 睡前钢琴"
                maxLength={20}
                className="skin-btn flex-1 h-9 px-3 text-xs outline-none"
                style={{
                  backgroundColor: skin.ui.surfaceAltBg,
                  borderColor: skin.ui.borderColor,
                  color: skin.ui.textPrimary,
                }}
              />
              <button
                type="submit"
                data-testid="new-folder-submit-btn"
                className="skin-accent-btn h-9 px-3 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>创建</span>
              </button>
            </form>
          )}

          {/* Category Filter Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-solid" style={{ borderColor: skin.ui.borderColor }}>
            <span className="text-[11px] font-medium mr-1" style={{ color: skin.ui.textMuted }}>
              分类：
            </span>
            {MUSIC_CATEGORIES.map((cat) => {
              const active = filter.type === 'category' && filter.category === cat.id;
              const count = stages.filter((s) => s.category === cat.id).length;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() =>
                    setFilter(active ? { type: 'all' } : { type: 'category', category: cat.id })
                  }
                  className="text-xs px-2 py-1 font-medium cursor-pointer transition-colors"
                  style={{
                    borderRadius: `${Math.min(8, skin.ui.borderRadiusPx)}px`,
                    backgroundColor: active ? skin.ui.accentHex : 'transparent',
                    color: active ? skin.ui.accentTextHex : skin.ui.textMuted,
                  }}
                >
                  {cat.label}
                  {count > 0 ? ` ${count}` : ''}
                </button>
              );
            })}
          </div>
        </section>

        {/* Inline Remix Builder Card */}
        {remixSourceStage && (
          <section
            className="skin-panel p-4 space-y-3"
            style={{ borderColor: skin.ui.accentHex }}
            data-testid="remix-builder-panel"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <GitBranch className="w-4 h-4" style={{ color: skin.ui.accentHex }} />
                <h2 className="font-display text-sm font-extrabold" style={{ color: skin.ui.textPrimary }}>
                  基于「{remixSourceStage.title}」创建 Remix 编谱
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setRemixSourceStage(null)}
                className="p-1 cursor-pointer"
                style={{ color: skin.ui.textMuted }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={remixTitle}
                onChange={(e) => setRemixTitle(e.target.value)}
                placeholder="输入 Remix 曲目名称"
                maxLength={36}
                className="skin-btn h-9 px-3 text-xs outline-none"
                style={{
                  backgroundColor: skin.ui.surfaceAltBg,
                  borderColor: skin.ui.borderColor,
                  color: skin.ui.textPrimary,
                }}
              />
              <div className="grid grid-cols-4 gap-1">
                {([0.75, 1.0, 1.25, 1.5] as RatioScalePreset[]).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRemixRatio(r)}
                    className="skin-btn h-9 text-xs font-mono-num font-bold cursor-pointer"
                    style={{
                      backgroundColor: remixRatio === r ? skin.ui.accentHex : skin.ui.surfaceAltBg,
                      borderColor: remixRatio === r ? skin.ui.accentHex : skin.ui.borderColor,
                      color: remixRatio === r ? skin.ui.accentTextHex : skin.ui.textPrimary,
                    }}
                  >
                    {r}x
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
              {REMIX_STYLES.map((st) => {
                const active = remixStyle === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      setRemixStyle(st.id);
                      setRemixRatio(st.ratioScaleSuggestion);
                      setRemixTitle(`${remixSourceStage.title} · ${st.label}`);
                    }}
                    className="skin-btn p-2 text-left cursor-pointer"
                    style={{
                      backgroundColor: active ? skin.ui.accentHex : skin.ui.surfaceAltBg,
                      borderColor: active ? skin.ui.accentHex : skin.ui.borderColor,
                      color: active ? skin.ui.accentTextHex : skin.ui.textPrimary,
                    }}
                  >
                    <div className="text-xs font-bold">{st.label}</div>
                    <div className="text-[10px] opacity-80 line-clamp-2 mt-0.5">{st.description}</div>
                  </button>
                );
              })}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRemixSourceStage(null)}
                className="skin-btn h-9 px-3 text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: skin.ui.surfaceAltBg,
                  borderColor: skin.ui.borderColor,
                  color: skin.ui.textPrimary,
                }}
              >
                取消
              </button>
              <button
                type="button"
                data-testid="confirm-remix-btn"
                onClick={handleConfirmRemix}
                className="skin-accent-btn h-9 px-4 text-xs font-bold cursor-pointer"
              >
                生成并保存 Remix
              </button>
            </div>
          </section>
        )}

        {/* Track List */}
        <section className="space-y-2.5">
          {filteredStages.length === 0 ? (
            <div className="skin-panel p-8 text-center space-y-2">
              <p className="text-sm font-semibold" style={{ color: skin.ui.textPrimary }}>
                当前筛选下暂无曲目
              </p>
              <p className="text-xs" style={{ color: skin.ui.textMuted }}>
                可切换至「全部」视图、导入本地音频，或前往 AI 工坊创作一首新曲。
              </p>
            </div>
          ) : (
            filteredStages.map((stage) => {
              const isSelected = stage.id === selectedStageId;
              const isEditing = editingId === stage.id;
              const catMeta = stage.category ? MUSIC_CATEGORY_MAP[stage.category] : null;
              const canDelete = stage.source !== 'builtin' || Boolean(stage.remixOfId);
              const simScore = searchMode === 'vector' && vectorScores ? vectorScores[stage.id] : undefined;

              return (
                <article
                  key={stage.id}
                  data-testid={`library-track-${stage.id}`}
                  className="skin-panel p-3.5 space-y-2.5 transition-colors"
                  style={{
                    borderColor: isSelected ? skin.ui.accentHex : skin.ui.borderColor,
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1" onClick={() => onSelectStage(stage.id)}>
                      {isEditing ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={editingTitle}
                            onChange={(e) => setEditingTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && editingTitle.trim()) {
                                onRenameTrack(stage.id, editingTitle.trim());
                                setEditingId(null);
                              } else if (e.key === 'Escape') {
                                setEditingId(null);
                              }
                            }}
                            autoFocus
                            maxLength={36}
                            className="skin-btn flex-1 h-8 px-2 text-xs outline-none"
                            style={{
                              backgroundColor: skin.ui.surfaceAltBg,
                              borderColor: skin.ui.accentHex,
                              color: skin.ui.textPrimary,
                            }}
                          />
                          <button
                            type="button"
                            aria-label="保存新名称"
                            onClick={() => {
                              if (editingTitle.trim()) {
                                onRenameTrack(stage.id, editingTitle.trim());
                              }
                              setEditingId(null);
                            }}
                            className="skin-accent-btn w-8 h-8 flex items-center justify-center cursor-pointer"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <h3
                          className="font-display text-sm sm:text-base font-extrabold truncate cursor-pointer flex items-center gap-1.5"
                          style={{ color: skin.ui.textPrimary }}
                        >
                          <span className="truncate">{stage.title}</span>
                          {typeof simScore === 'number' && (
                            <span
                              className="text-[10px] font-mono-num font-bold px-1.5 py-0.5 shrink-0"
                              style={{
                                backgroundColor: skin.ui.accentHex,
                                color: skin.ui.accentTextHex,
                                borderRadius: '4px',
                              }}
                            >
                              相似度 {Math.max(0, Math.min(99, Math.round(simScore * 100)))}%
                            </span>
                          )}
                        </h3>
                      )}

                      <div
                        className="text-[11px] mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5"
                        style={{ color: skin.ui.textMuted }}
                      >
                        <span className="font-mono-num">{stage.bpm} BPM</span>
                        <span>·</span>
                        <span>{Math.round(stage.durationSec)}s</span>
                        <span>·</span>
                        <span style={{ color: skin.ui.accentHex }}>
                          {catMeta ? catMeta.label : '未分类'}
                          {stage.categoryMethod === 'gemini-decision-1' ? ' (AI)' : ''}
                        </span>
                        {stage.remixOfId && (
                          <>
                            <span>·</span>
                            <span>{stage.composerTag}</span>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Primary Play CTA */}
                    <button
                      type="button"
                      onClick={() => onSelectAndPlay(stage)}
                      className="skin-accent-btn h-10 px-3.5 text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>演奏</span>
                    </button>
                  </div>

                  {/* Clean Action Row: Favorite, Rename, Folder, AI Classify, Remix, Export, Delete */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-solid" style={{ borderColor: skin.ui.borderColor }}>
                    <button
                      type="button"
                      data-testid={`fav-btn-${stage.id}`}
                      onClick={() => onToggleFavorite(stage.id)}
                      className="skin-btn h-8 px-2.5 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      style={{
                        backgroundColor: stage.favorite ? skin.ui.surfaceAltBg : 'transparent',
                        borderColor: stage.favorite ? skin.ui.accentHex : skin.ui.borderColor,
                        color: stage.favorite ? skin.ui.accentHex : skin.ui.textMuted,
                      }}
                    >
                      <Heart className="w-3.5 h-3.5" fill={stage.favorite ? 'currentColor' : 'none'} />
                      <span>{stage.favorite ? '已收藏' : '收藏'}</span>
                    </button>

                    <button
                      type="button"
                      data-testid={`like-btn-${stage.id}`}
                      title="喜欢此曲，同步更新 AI 音乐偏好"
                      onClick={() => {
                        const next = stage.feedback === 'like' ? null : 'like';
                        onSetTrackFeedback(stage, next);
                        if (next === 'like') {
                          setStatusMessage(`已标记喜欢「${stage.title}」，AI 将在后台更新你的音乐偏好。`);
                        }
                      }}
                      className="skin-btn h-8 px-2 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      style={{
                        backgroundColor: stage.feedback === 'like' ? 'rgba(16, 185, 129, 0.16)' : 'transparent',
                        borderColor: stage.feedback === 'like' ? '#10b981' : skin.ui.borderColor,
                        color: stage.feedback === 'like' ? '#34d399' : skin.ui.textMuted,
                      }}
                    >
                      <ThumbsUp className="w-3.5 h-3.5" />
                      <span>喜欢</span>
                    </button>

                    <button
                      type="button"
                      data-testid={`dislike-btn-${stage.id}`}
                      title="不喜欢此曲，同步避开相似元素"
                      onClick={() => {
                        const next = stage.feedback === 'dislike' ? null : 'dislike';
                        onSetTrackFeedback(stage, next);
                        if (next === 'dislike') {
                          setStatusMessage(`已标记不喜欢「${stage.title}」，AI 将在后台更新偏好避雷。`);
                        }
                      }}
                      className="skin-btn h-8 px-2 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      style={{
                        backgroundColor: stage.feedback === 'dislike' ? 'rgba(244, 63, 94, 0.16)' : 'transparent',
                        borderColor: stage.feedback === 'dislike' ? '#f43f5e' : skin.ui.borderColor,
                        color: stage.feedback === 'dislike' ? '#fb7185' : skin.ui.textMuted,
                      }}
                    >
                      <ThumbsDown className="w-3.5 h-3.5" />
                      <span>不喜欢</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(stage.id);
                        setEditingTitle(stage.title);
                      }}
                      className="skin-btn h-8 px-2.5 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      style={{
                        backgroundColor: 'transparent',
                        borderColor: skin.ui.borderColor,
                        color: skin.ui.textPrimary,
                      }}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>改名</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setFolderAssignStageId(folderAssignStageId === stage.id ? null : stage.id)
                      }
                      className="skin-btn h-8 px-2.5 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      style={{
                        backgroundColor: 'transparent',
                        borderColor: skin.ui.borderColor,
                        color: skin.ui.textPrimary,
                      }}
                    >
                      <Folder className="w-3.5 h-3.5" />
                      <span>收藏夹</span>
                    </button>

                    <button
                      type="button"
                      data-testid={`remix-btn-${stage.id}`}
                      onClick={() => openRemixBuilder(stage)}
                      className="skin-btn h-8 px-2.5 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      style={{
                        backgroundColor: 'transparent',
                        borderColor: skin.ui.borderColor,
                        color: skin.ui.textPrimary,
                      }}
                    >
                      <GitBranch className="w-3.5 h-3.5" />
                      <span>Remix</span>
                    </button>

                    <button
                      type="button"
                      disabled={classifyingId === stage.id}
                      onClick={() => void handleClassifyTrackWithDecisionModel(stage)}
                      className="skin-btn h-8 px-2.5 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      style={{
                        backgroundColor: 'transparent',
                        borderColor: skin.ui.borderColor,
                        color: skin.ui.textPrimary,
                      }}
                    >
                      {classifyingId === stage.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Wand2 className="w-3.5 h-3.5" />
                      )}
                      <span>AI 分类</span>
                    </button>

                    <button
                      type="button"
                      disabled={exportingId === stage.id}
                      onClick={async () => {
                        setExportingId(stage.id);
                        try {
                          await onExportTrackAudio(stage);
                          setStatusMessage(`已导出「${stage.title}」音频文件。`);
                        } catch (err) {
                          setErrorMessage(err instanceof Error ? err.message : '音频导出失败。');
                        } finally {
                          setExportingId(null);
                        }
                      }}
                      className="skin-btn h-8 px-2.5 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      style={{
                        backgroundColor: 'transparent',
                        borderColor: skin.ui.borderColor,
                        color: skin.ui.textPrimary,
                      }}
                    >
                      {exportingId === stage.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      <span>导出</span>
                    </button>

                    <select
                      aria-label={`为 ${stage.title} 配置默认风格`}
                      data-testid={`default-skin-select-${stage.id}`}
                      value={stage.defaultSkinId ?? ''}
                      onChange={(e) => {
                        const val = e.target.value || null;
                        onUpdateTrackDefaultSkin(stage.id, val);
                        setStatusMessage(
                          val
                            ? `已为「${stage.title}」绑定默认风格，选曲及轮换播放时将自动切换。`
                            : `已取消「${stage.title}」的专属默认风格，将跟随全局风格。`,
                        );
                      }}
                      className="skin-btn h-8 px-2 text-[11px] font-semibold outline-none cursor-pointer max-w-[165px]"
                      style={{
                        backgroundColor: stage.defaultSkinId ? skin.ui.surfaceAltBg : 'transparent',
                        borderColor: stage.defaultSkinId ? skin.ui.accentHex : skin.ui.borderColor,
                        color: stage.defaultSkinId ? skin.ui.accentHex : skin.ui.textPrimary,
                      }}
                    >
                      <option value="">默认风格：跟随全局</option>
                      {customSkins.length > 0 && (
                        <optgroup label="AI 定制皮肤">
                          {customSkins.map((cs) => (
                            <option key={cs.id} value={cs.id}>
                              AI · {cs.name}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      <optgroup label="动态 / 结构预设皮肤">
                        {SAMPLE_SKIN_PACKS.map((sp) => (
                          <option key={sp.id} value={sp.id}>
                            {sp.dynamicEffects?.enabled ? '✨ ' : ''}
                            {sp.name}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="经典插画主题">
                        {VISUAL_THEME_LIST.map((vt) => (
                          <option key={`theme-${vt.id}`} value={`theme-${vt.id}`}>
                            主题 · {vt.name}
                          </option>
                        ))}
                      </optgroup>
                    </select>

                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => onDeleteTrack(stage.id)}
                        aria-label={`删除 ${stage.title}`}
                        className="skin-btn h-8 px-2 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ml-auto"
                        style={{
                          backgroundColor: 'transparent',
                          borderColor: skin.ui.borderColor,
                          color: skin.ui.dangerHex,
                        }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Folder Assignment Popover */}
                  {folderAssignStageId === stage.id && (
                    <div
                      className="p-2.5 space-y-2 border-t border-solid"
                      style={{
                        borderColor: skin.ui.borderColor,
                        backgroundColor: skin.ui.surfaceAltBg,
                        borderRadius: `${Math.min(8, skin.ui.borderRadiusPx)}px`,
                      }}
                    >
                      <div className="text-[11px] font-semibold" style={{ color: skin.ui.textMuted }}>
                        选择归属收藏夹：
                      </div>
                      {folders.length === 0 ? (
                        <div className="text-xs" style={{ color: skin.ui.textMuted }}>
                          还没有收藏夹，请先点击上方「新建收藏夹」。
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {folders.map((folder) => {
                            const included = Boolean(stage.folderIds?.includes(folder.id));
                            return (
                              <button
                                key={folder.id}
                                type="button"
                                onClick={() => onToggleTrackFolder(stage.id, folder.id)}
                                className="skin-btn h-8 px-2.5 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                style={{
                                  backgroundColor: included ? skin.ui.accentHex : 'transparent',
                                  borderColor: included ? skin.ui.accentHex : skin.ui.borderColor,
                                  color: included ? skin.ui.accentTextHex : skin.ui.textPrimary,
                                }}
                              >
                                {included && <Check className="w-3 h-3" />}
                                <span>{folder.name}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })
          )}
        </section>

        {/* Moved Achievement System into Music Library */}
        <section className="skin-panel p-4 space-y-3" data-testid="library-achievements-section">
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
