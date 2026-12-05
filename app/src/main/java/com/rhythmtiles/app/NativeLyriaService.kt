package com.rhythmtiles.app

import android.util.Base64
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.URL
import java.nio.charset.StandardCharsets
import java.util.Collections
import java.util.LinkedHashMap
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import javax.net.ssl.HttpsURLConnection

data class CachedNativeAudio(
    val bytes: ByteArray,
    val mimeType: String
)

/**
 * Native Android HTTPS client for Google Lyria music generation.
 *
 * Runs off the main/WebView threads, reads the decrypted API key strictly inside native
 * memory via [SecureKeyStore], and stores generated binary audio in a bounded LRU cache
 * served back to the WebView over same-origin `GET /__native_audio/<token>` (avoiding
 * WebView CORS limitations and huge Base64 strings over `evaluateJavascript`).
 */
class NativeLyriaService(
    private val keyStore: SecureKeyStore
) {
    companion object {
        private const val GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models"
        private const val GEMINI_INTERACTIONS_URL = "https://generativelanguage.googleapis.com/v1beta/interactions"
        private const val GEMINI_DECISIONS_URL = "https://generativelanguage.googleapis.com/v1beta/decisions"
        private const val GITHUB_RELEASES_API = "https://api.github.com/repos/gansxx/RhythmTile/releases"
        private const val NATIVE_AUDIO_URL_PREFIX = "https://appassets.androidplatform.net/__native_audio/"
        private const val CONNECT_TIMEOUT_MS = 20_000
        private const val READ_TIMEOUT_MS = 240_000
        private const val MAX_CACHED_AUDIO_ITEMS = 4
        private val ALLOWED_IMAGE_MIMES = setOf("image/jpeg", "image/png", "image/webp")
        private val ALLOWED_SKIN_MODELS = setOf(
            "gemini-4-hydrogen",
            "gemini-3.1-flash-lite",
            "gemini-3.5-flash-lite",
            "gemini-4-neon"
        )
        private val ALLOWED_IMAGE_MODELS = setOf(
            "gemini-nano-banana-2.1",
            "gemini-3.1-flash-image"
        )
    }

    private val executor: ExecutorService = Executors.newFixedThreadPool(4)
    private val activeConnections = ConcurrentHashMap<String, HttpsURLConnection>()
    private val cancelledRequestIds: MutableSet<String> = ConcurrentHashMap.newKeySet()

    fun cancelRequest(requestId: String) {
        cancelledRequestIds.add(requestId)
        val conn = activeConnections.remove(requestId)
        try {
            conn?.disconnect()
        } catch (_: Exception) {
            // Ignore disconnect errors
        }
    }

    private fun registerConnection(requestId: String?, conn: HttpsURLConnection) {
        if (requestId.isNullOrBlank()) return
        if (cancelledRequestIds.contains(requestId)) {
            conn.disconnect()
            throw IllegalStateException("Request cancelled")
        }
        activeConnections[requestId] = conn
    }

    private fun unregisterConnection(requestId: String?, conn: HttpsURLConnection?) {
        if (requestId != null && conn != null) {
            activeConnections.remove(requestId, conn)
        }
        try {
            conn?.disconnect()
        } catch (_: Exception) {
            // Ignore
        }
    }

    private val audioCache: MutableMap<String, CachedNativeAudio> = Collections.synchronizedMap(
        object : LinkedHashMap<String, CachedNativeAudio>(4, 0.75f, true) {
            override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, CachedNativeAudio>?): Boolean {
                return size > MAX_CACHED_AUDIO_ITEMS
            }
        }
    )

    fun getCachedAudio(token: String): CachedNativeAudio? {
        return audioCache[token]
    }

    fun generateAsync(
        requestId: String,
        requestJson: String,
        onComplete: (JSONObject) -> Unit
    ) {
        executor.execute {
            onComplete(executeGeneration(requestId, requestJson))
        }
    }

    fun classifyMusicAsync(
        requestId: String,
        requestJson: String,
        onComplete: (JSONObject) -> Unit
    ) {
        executor.execute {
            onComplete(executeDecisionClassification(requestId, requestJson))
        }
    }

    fun generateSkinAsync(
        requestId: String,
        requestJson: String,
        onComplete: (JSONObject) -> Unit
    ) {
        executor.execute {
            onComplete(executeSkinGeneration(requestId, requestJson))
        }
    }

    fun generateBackdropImageAsync(
        requestId: String,
        requestJson: String,
        onComplete: (JSONObject) -> Unit
    ) {
        executor.execute {
            onComplete(executeBackdropImageGeneration(requestId, requestJson))
        }
    }

    fun updatePreferenceAsync(
        requestId: String,
        requestJson: String,
        onComplete: (JSONObject) -> Unit
    ) {
        executor.execute {
            onComplete(executePreferenceUpdate(requestId, requestJson))
        }
    }

    fun enhancePromptAsync(
        requestId: String,
        requestJson: String,
        onComplete: (JSONObject) -> Unit
    ) {
        executor.execute {
            onComplete(executeEnhancePrompt(requestId, requestJson))
        }
    }

    fun buildRemixBlueprintAsync(
        requestId: String,
        requestJson: String,
        onComplete: (JSONObject) -> Unit
    ) {
        executor.execute {
            onComplete(executeRemixBlueprint(requestId, requestJson))
        }
    }

    fun generateRogueIdeaAsync(
        requestId: String,
        requestJson: String,
        onComplete: (JSONObject) -> Unit
    ) {
        executor.execute {
            onComplete(executeRogueIdea(requestId, requestJson))
        }
    }

    fun embedTextAsync(
        requestId: String,
        requestJson: String,
        onComplete: (JSONObject) -> Unit
    ) {
        executor.execute {
            onComplete(executeEmbedText(requestId, requestJson))
        }
    }

    fun checkUpdatesAsync(
        onComplete: (JSONObject) -> Unit
    ) {
        executor.execute {
            onComplete(executeGithubUpdateCheck())
        }
    }

    fun shutdown() {
        cancelledRequestIds.clear()
        for (conn in activeConnections.values) {
            try { conn.disconnect() } catch (_: Exception) {}
        }
        activeConnections.clear()
        audioCache.clear()
        executor.shutdownNow()
    }

    private fun executeGeneration(requestId: String, requestJson: String): JSONObject {
        val req = try {
            JSONObject(requestJson)
        } catch (_: Exception) {
            return errorJson("请求参数格式无效。", "INVALID_REQUEST")
        }

        val rawImages = req.optJSONArray("images")
        val inputImages = mutableListOf<LyriaInputImage>()
        if (rawImages != null) {
            for (i in 0 until minOf(4, rawImages.length())) {
                val imgObj = rawImages.optJSONObject(i) ?: continue
                val mime = imgObj.optString("mimeType", "").trim().lowercase()
                val dataB64 = imgObj.optString("dataBase64", "").trim()
                if (mime in ALLOWED_IMAGE_MIMES && dataB64.isNotEmpty()) {
                    inputImages.add(LyriaInputImage(mime, dataB64))
                }
            }
        }

        val prompt = req.optString("prompt", "").trim()
        if (prompt.isEmpty() && inputImages.isEmpty()) {
            return errorJson("请输入音乐创作提示词，或上传灵感图片后再生成。", "INVALID_PROMPT")
        }
        val effectivePrompt = if (prompt.isNotEmpty()) prompt else "Compose an evocative rhythm game soundtrack inspired by these images, with clear beat pulse and dynamic progression."

        val durationSec = LyriaStreamParser.clampDurationSec(req.optInt("durationSec", 90))
        val model = LyriaStreamParser.resolveAllowedModel(
            req.optString("model", ""),
            durationSec,
            hasImages = inputImages.isNotEmpty()
        )
        val bpmHint = if (req.has("bpmHint") && !req.isNull("bpmHint")) req.optInt("bpmHint", 120) else null
        val styleHint = req.optString("styleHint", "").takeIf { it.isNotBlank() }
        val titleHint = req.optString("titleHint", "").takeIf { it.isNotBlank() }

        val overrideKey = req.optString("apiKeyOverride", "").trim()
        val saveOverrideKey = req.optBoolean("saveOverrideKey", false)
        if (overrideKey.isNotEmpty() && saveOverrideKey) {
            keyStore.saveApiKey(overrideKey)
        }

        val apiKey = if (overrideKey.isNotEmpty()) {
            overrideKey
        } else {
            keyStore.readApiKeyForNativeUse().orEmpty()
        }

        if (apiKey.isEmpty()) {
            return errorJson(
                "尚未保存 Gemini API Key。请在“设置”中填入并加密保存至 Android 安全模块，之后无需重复输入。",
                "API_KEY_MISSING"
            )
        }

        val fullPrompt = LyriaStreamParser.buildLyriaPrompt(
            prompt = effectivePrompt,
            durationSec = durationSec,
            bpmHint = bpmHint,
            styleHint = styleHint
        )
        val useInteractions = model == "lyria-3.5" || inputImages.isNotEmpty()
        val bodyJson = if (useInteractions) {
            LyriaStreamParser.buildInteractionsRequestBody(model, fullPrompt, inputImages)
        } else {
            LyriaStreamParser.buildRequestBody(fullPrompt)
        }

        val endpoint = if (useInteractions) {
            GEMINI_INTERACTIONS_URL
        } else {
            "$GEMINI_API_BASE/$model:streamGenerateContent?alt=sse"
        }

        var connection: HttpsURLConnection? = null
        return try {
            val url = URL(endpoint)
            connection = (url.openConnection() as HttpsURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = CONNECT_TIMEOUT_MS
                readTimeout = READ_TIMEOUT_MS
                doInput = true
                doOutput = true
                useCaches = false
                setRequestProperty("Content-Type", "application/json; charset=UTF-8")
                setRequestProperty("Accept", if (useInteractions) "application/json" else "text/event-stream")
                if (useInteractions) {
                    setRequestProperty("Api-Revision", "2026-05-20")
                }
                setRequestProperty("x-goog-api-key", apiKey)
                setRequestProperty("User-Agent", "aistudio-build")
            }
            registerConnection(requestId, connection)

            OutputStreamWriter(connection.outputStream, StandardCharsets.UTF_8).use { writer ->
                writer.write(bodyJson)
                writer.flush()
            }

            val statusCode = connection.responseCode
            if (statusCode !in 200..299) {
                val rawError = readStreamSafe(connection.errorStream)
                val friendlyError = LyriaStreamParser.extractErrorMessage(rawError, statusCode)
                return errorJson(friendlyError, "HTTP_$statusCode")
            }

            val parsed = if (useInteractions) {
                val respText = readStreamSafe(connection.inputStream)
                LyriaStreamParser.parseInteractionsResponse(respText) { base64Str ->
                    Base64.decode(base64Str, Base64.DEFAULT)
                }
            } else {
                BufferedReader(
                    InputStreamReader(connection.inputStream, StandardCharsets.UTF_8)
                ).use { reader ->
                    LyriaStreamParser.parseStream(reader) { base64Str ->
                        Base64.decode(base64Str, Base64.DEFAULT)
                    }
                }
            }

            if (parsed.audioBytes.isEmpty()) {
                return errorJson(
                    "Lyria 未返回有效音频流，请尝试更换提示词或缩短时长后重试。",
                    "EMPTY_AUDIO_STREAM"
                )
            }

            val token = UUID.randomUUID().toString()
            audioCache[token] = CachedNativeAudio(
                bytes = parsed.audioBytes,
                mimeType = parsed.mimeType
            )

            JSONObject()
                .put("ok", true)
                .put("audioUrl", "$NATIVE_AUDIO_URL_PREFIX$token")
                .put("mimeType", parsed.mimeType)
                .put("lyrics", parsed.lyrics)
                .put("model", model)
                .put("durationSec", durationSec)
                .put("titleHint", titleHint ?: "")
                .put("keySource", if (overrideKey.isNotEmpty() && !saveOverrideKey) "override" else "android-keystore")
                .put("keySaved", keyStore.hasApiKey())
                .put("maskedKey", keyStore.getMaskedApiKey())
        } catch (_: java.net.UnknownHostException) {
            errorJson("无法连接 Google Lyria 服务器（DNS 解析失败），请检查 Android 设备网络。", "NETWORK_UNREACHABLE")
        } catch (_: java.net.SocketTimeoutException) {
            errorJson("Google Lyria 生成超时，请尝试选择 15s/30s 短曲或检查网络后重试。", "NETWORK_TIMEOUT")
        } catch (e: Exception) {
            if (cancelledRequestIds.remove(requestId)) {
                return errorJson("已提前结束请求。", "ABORTED")
            }
            val detail = e.localizedMessage?.take(180).orEmpty()
            errorJson(
                if (detail.isNotBlank()) "Android 原生请求 Lyria 失败：$detail" else "Android 原生请求 Lyria 失败，请检查网络连接。",
                "NATIVE_NETWORK_ERROR"
            )
        } finally {
            unregisterConnection(requestId, connection)
        }
    }

    private fun executeDecisionClassification(requestId: String, requestJson: String): JSONObject {
        val req = try {
            JSONObject(requestJson)
        } catch (_: Exception) {
            return errorJson("分类请求参数无效。", "INVALID_REQUEST")
        }

        val overrideKey = req.optString("apiKeyOverride", "").trim()
        val apiKey = if (overrideKey.isNotEmpty()) overrideKey else keyStore.readApiKeyForNativeUse().orEmpty()
        if (apiKey.isEmpty()) {
            return errorJson("未配置 Gemini API Key，无法调用 Google Decision Model。", "API_KEY_MISSING")
        }

        val title = req.optString("title", "").trim()
        val summary = buildString {
            append("Track Title: ").append(title).append('\n')
            val sub = req.optString("subtitle", "")
            if (sub.isNotBlank()) append("Subtitle: ").append(sub).append('\n')
            val prompt = req.optString("prompt", "")
            if (prompt.isNotBlank()) append("AI Prompt: ").append(prompt.take(400)).append('\n')
            append("Tempo: ").append(req.optInt("bpm", 120)).append(" BPM\n")
            append("Brightness: ").append(req.optDouble("brightness", 0.5))
                .append(", BassRatio: ").append(req.optDouble("bassRatio", 0.4))
                .append(", Energy: ").append(req.optDouble("averageEnergy", 0.5))
        }

        val choices = JSONObject()
            .put("piano", "Solo piano, music box, jazz piano, gentle lyrical acoustic ballads, celesta.")
            .put("oriental", "Chinese guzheng, bamboo flute (dizi), pipa, pentatonic traditional or neo-Chinese fusion.")
            .put("electronic", "Synthwave, EDM, trance, future bass, cyber club beats, high-energy electronic drops.")
            .put("orchestral", "Symphonic orchestra, opera, strings, brass, flamenco acoustic guitar, dramatic classical.")
            .put("pixel-arcade", "8-bit chiptune, retro arcade boss theme, square-wave video game music.")
            .put("groove", "Funk, jazz swing, Latin groove, pop percussion, upbeat rhythmic jam.")

        val energyRubric = org.json.JSONArray()
            .put("Very calm, slow ballad or serene ambient piece.")
            .put("Gentle lyrical groove with moderate steady pulse.")
            .put("Upbeat energetic track with lively rhythmic momentum.")
            .put("High-speed intense drop, boss theme, or peak arcade energy.")

        val body = JSONObject()
            .put("model", "gemini-decision-1")
            .put("input", summary)
            .put(
                "questions",
                JSONObject()
                    .put(
                        "music_category",
                        JSONObject()
                            .put("type", "choice")
                            .put("instructions", "Classify this rhythm game track into the single best matching musical category.")
                            .put("criteria", choices)
                    )
                    .put(
                        "energy_level",
                        JSONObject()
                            .put("type", "score")
                            .put("instructions", "Rate the track rhythmic intensity and energy level.")
                            .put("criteria", energyRubric)
                    )
            )

        var conn: HttpsURLConnection? = null
        return try {
            conn = (URL(GEMINI_DECISIONS_URL).openConnection() as HttpsURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = CONNECT_TIMEOUT_MS
                readTimeout = 35_000
                doInput = true
                doOutput = true
                setRequestProperty("Content-Type", "application/json; charset=UTF-8")
                setRequestProperty("x-goog-api-key", apiKey)
                setRequestProperty("User-Agent", "aistudio-build")
            }
            registerConnection(requestId, conn)
            OutputStreamWriter(conn.outputStream, StandardCharsets.UTF_8).use {
                it.write(body.toString())
                it.flush()
            }
            val status = conn.responseCode
            if (status !in 200..299) {
                val errBody = readStreamSafe(conn.errorStream)
                return errorJson("Decision Model 分类失败 ($status)：${errBody.take(160)}", "HTTP_$status")
            }
            val respText = readStreamSafe(conn.inputStream)
            val parsed = JSONObject(respText)
            val answers = parsed.optJSONObject("answers") ?: JSONObject()
            val catObj = answers.optJSONObject("music_category") ?: JSONObject()
            val category = catObj.optString("choice", "").ifBlank { catObj.optString("value", "") }
            if (category.isBlank()) {
                return errorJson("Decision Model 未返回分类标签。", "INVALID_DECISION_OUTPUT")
            }
            val probs = catObj.optJSONObject("probabilities") ?: catObj.optJSONObject("choice_probabilities")
            val confidence = probs?.optDouble(category, catObj.optDouble("confidence", 0.9))
                ?: catObj.optDouble("confidence", 0.9)
            val energyObj = answers.optJSONObject("energy_level")
            val rawScore = energyObj?.optDouble("score", 1.5) ?: 1.5
            val energy = (rawScore / 3.0).coerceIn(0.0, 1.0)

            JSONObject()
                .put("ok", true)
                .put("category", category)
                .put("confidence", confidence)
                .put("energyLevel", energy)
                .put("model", "gemini-decision-1")
        } catch (e: Exception) {
            if (cancelledRequestIds.remove(requestId)) {
                return errorJson("已提前结束请求。", "ABORTED")
            }
            errorJson("Android 原生分类请求失败：${e.localizedMessage?.take(140) ?: "网络错误"}", "CLASSIFY_ERROR")
        } finally {
            unregisterConnection(requestId, conn)
        }
    }

    private fun executeSkinGeneration(requestId: String, requestJson: String): JSONObject {
        val req = try {
            JSONObject(requestJson)
        } catch (_: Exception) {
            return errorJson("皮肤生成请求参数无效。", "INVALID_REQUEST")
        }

        val prompt = req.optString("prompt", "").trim().take(800)
        val audioBase64 = req.optString("audioBase64", "").trim()
        val audioMimeType = req.optString("audioMimeType", "audio/wav").trim().ifEmpty { "audio/wav" }
        val musicMeta = req.optJSONObject("musicMeta")
        val energySections = req.optJSONArray("energySections")
        val baseSkinObj = req.optJSONObject("baseSkin")

        val rawRefImages = req.optJSONArray("referenceImages")
        val refImages = mutableListOf<LyriaInputImage>()
        if (rawRefImages != null) {
            for (i in 0 until minOf(2, rawRefImages.length())) {
                val imgObj = rawRefImages.optJSONObject(i) ?: continue
                val mime = imgObj.optString("mimeType", "").trim().lowercase()
                val dataB64 = imgObj.optString("dataBase64", "").trim()
                if (mime in ALLOWED_IMAGE_MIMES && dataB64.isNotEmpty() && dataB64.length <= 3_500_000) {
                    refImages.add(LyriaInputImage(mime, dataB64))
                }
            }
        }

        if (prompt.isEmpty() && musicMeta == null && audioBase64.isEmpty() && refImages.isEmpty()) {
            return errorJson("请输入皮肤风格描述或上传参考图片。", "INVALID_PROMPT")
        }

        val sectionsSummary = buildString {
            if (musicMeta != null) {
                append("Track: ").append(musicMeta.optString("title", "")).append(", ")
                append("BPM: ").append(musicMeta.optInt("bpm", 120)).append(", ")
                append("Category: ").append(musicMeta.optString("category", "")).append('\n')
                val p = musicMeta.optString("prompt", "")
                if (p.isNotBlank()) append("Music Prompt: ").append(p.take(300)).append('\n')
                val l = musicMeta.optString("lyrics", "")
                if (l.isNotBlank()) append("Lyrics snippet: ").append(l.take(200)).append('\n')
            }
            if (energySections != null && energySections.length() > 0) {
                append("Detected musical energy sections (use these to craft dynamicEffects.sections):\n")
                for (i in 0 until minOf(8, energySections.length())) {
                    val sec = energySections.optJSONObject(i) ?: continue
                    append("- ").append(sec.optString("intensity", "groove"))
                        .append(" [").append(sec.optDouble("startRatio", 0.0))
                        .append("..").append(sec.optDouble("endRatio", 1.0))
                        .append("] energy=").append(sec.optDouble("meanEnergy", 0.5))
                        .append('\n')
                }
            }
        }

        val userDesignPrompt = buildString {
            if (baseSkinObj != null) {
                val uiObj = baseSkinObj.optJSONObject("ui")
                if (uiObj != null && uiObj.optString("backdropUrl", "").startsWith("data:image/")) {
                    uiObj.remove("backdropUrl")
                }
                append("SECOND-PASS REFINEMENT: Modify the EXISTING GameSkinPack JSON according to: ")
                append(if (prompt.isNotBlank()) prompt else "Polish aesthetic and dynamic contrast")
                append(". Keep existing structural continuity unless asked to change.\n")
                if (refImages.isNotEmpty()) {
                    append("Also harmonize colors, lighting, and texture with the attached reference image(s).\n")
                }
                append("\nExisting Skin JSON:\n").append(baseSkinObj.toString().take(6000))
            } else {
                append("Design a complete structural GameSkinPack JSON with segmented dynamicEffects for: ")
                append(if (prompt.isNotBlank()) prompt else "the provided reference image and music track")
                if (refImages.isNotEmpty()) {
                    append("\nStudy the attached reference image(s) carefully and build the color palette, texture mood, typography, and tile style from them.")
                }
            }
            if (sectionsSummary.isNotBlank()) {
                append("\n\nMusical Analysis Context:\n").append(sectionsSummary)
            }
        }

        val provider = if (req.optString("provider", "gemini") == "openai") "openai" else "gemini"
        val temperature = if (baseSkinObj != null) 0.65 else 0.9
        val systemPrompt =
            "You are a 2D rhythm-tile game art director. Return ONLY one valid JSON object matching GameSkinPack {name, description, styleTag, isLight, ui:{fontStyle,borderRadiusPx,borderWidthPx,shadowStyle,surfacePattern,hudStyle,backdropMode,backdropImageMotion,canvasBaseColor,scrimTop,scrimBottom,surfaceBg,surfaceAltBg,borderColor,accentHex,accentTextHex,textPrimary,textMuted,dangerHex}, canvas:{trackBg,trackLaneAltBg,trackBorder,laneDivider,hitPadBg,hitPadActiveBg,whiteTileErrorFill,tileShape,tileTexture,tileBorderWidth,tileFillTop,tileFillBottom,tileBorderColor,tileHighlight,tileHoldColor,tileChordColor,judgmentLineStyle,judgmentLineColor,judgmentGlowColor,particleShape,particleColors,hitRingStyle,spectrumColor,ambientEffect,scanlineOpacity,pixelateCanvas,laneHighlightStyle}, dynamicEffects:{enabled,opacityPulse:{trackMin,trackMax,tileMin,tileMax,speedHz,beatReactive},backgroundMotion:{mode,palette,speed,beatFlashStrength},sections:[{intensity,startRatio,endRatio,trackOpacity,tileOpacity,bgColorA,bgColorB,accentOverride,backdropModeOverride,ambientOverride,pulseIntensity,scanlineBoost}]}}. Make structural changes AND dynamicEffects sections (calm/groove/chorus/drop) with smooth opacity breathing and background motion while keeping tiles readable."

        var conn: HttpsURLConnection? = null
        return try {
            if (provider == "openai") {
                val overrideKey = req.optString("openaiKeyOverride", "").trim()
                val apiKey = if (overrideKey.isNotEmpty()) overrideKey else keyStore.readOpenAiApiKeyForNativeUse().orEmpty()
                if (apiKey.isEmpty()) {
                    return errorJson("未配置 OpenAI 兼容 API Key，请先在设置中保存。", "OPENAI_KEY_MISSING")
                }
                val rawBase = req.optString("openaiBaseUrl", "https://api.openai.com/v1").trim().trimEnd('/')
                val parsedUrl = URL(rawBase)
                if (parsedUrl.protocol != "https") {
                    return errorJson("OpenAI 兼容地址必须使用 HTTPS。", "INVALID_URL")
                }
                val host = parsedUrl.host.lowercase()
                if (host == "localhost" || host.startsWith("127.") || host.startsWith("10.") || host.startsWith("192.168.") || host.endsWith(".local")) {
                    return errorJson("禁止访问本机或内网地址。", "BLOCKED_HOST")
                }
                val endpoint = if (rawBase.endsWith("/chat/completions")) rawBase else "$rawBase/chat/completions"
                val model = req.optString("openaiModel", "gpt-4o-mini").trim().ifEmpty { "gpt-4o-mini" }

                val userMsgContent: Any = if (refImages.isNotEmpty()) {
                    val arr = org.json.JSONArray().put(JSONObject().put("type", "text").put("text", userDesignPrompt))
                    for (img in refImages) {
                        arr.put(
                            JSONObject()
                                .put("type", "image_url")
                                .put("image_url", JSONObject().put("url", "data:${img.mimeType};base64,${img.dataBase64}"))
                        )
                    }
                    arr
                } else {
                    userDesignPrompt
                }

                val messages = org.json.JSONArray()
                    .put(JSONObject().put("role", "system").put("content", systemPrompt))
                    .put(JSONObject().put("role", "user").put("content", userMsgContent))
                val body = JSONObject()
                    .put("model", model)
                    .put("temperature", temperature)
                    .put("response_format", JSONObject().put("type", "json_object"))
                    .put("messages", messages)

                conn = (URL(endpoint).openConnection() as HttpsURLConnection).apply {
                    requestMethod = "POST"
                    connectTimeout = CONNECT_TIMEOUT_MS
                    readTimeout = 50_000
                    doInput = true
                    doOutput = true
                    setRequestProperty("Content-Type", "application/json; charset=UTF-8")
                    setRequestProperty("Authorization", "Bearer $apiKey")
                }
                registerConnection(requestId, conn)
                OutputStreamWriter(conn.outputStream, StandardCharsets.UTF_8).use {
                    it.write(body.toString())
                    it.flush()
                }
                val status = conn.responseCode
                if (status !in 200..299) {
                    return errorJson("OpenAI 接口调用失败 ($status)：${readStreamSafe(conn.errorStream).take(160)}", "HTTP_$status")
                }
                val parsed = JSONObject(readStreamSafe(conn.inputStream))
                val content = parsed.optJSONArray("choices")?.optJSONObject(0)?.optJSONObject("message")?.optString("content", "") ?: ""
                val extracted = extractJsonSlice(content)
                return JSONObject().put("ok", true).put("skinJson", extracted).put("provider", "openai").put("model", model)
            } else {
                val overrideKey = req.optString("geminiKeyOverride", "").trim()
                val apiKey = if (overrideKey.isNotEmpty()) overrideKey else keyStore.readApiKeyForNativeUse().orEmpty()
                if (apiKey.isEmpty()) {
                    return errorJson("未配置 Gemini API Key，请先在设置中保存。", "API_KEY_MISSING")
                }
                val requestedModel = req.optString("geminiModel", "gemini-4-hydrogen").trim()
                val model = if (ALLOWED_SKIN_MODELS.contains(requestedModel)) requestedModel else "gemini-4-hydrogen"
                val endpoint = "$GEMINI_API_BASE/$model:generateContent"

                val userParts = org.json.JSONArray()
                    .put(JSONObject().put("text", userDesignPrompt))
                for (img in refImages) {
                    userParts.put(
                        JSONObject().put(
                            "inlineData",
                            JSONObject()
                                .put("mimeType", img.mimeType)
                                .put("data", img.dataBase64)
                        )
                    )
                }
                if (audioBase64.isNotEmpty() && audioBase64.length <= 4_500_000) {
                    userParts.put(
                        JSONObject().put(
                            "inlineData",
                            JSONObject()
                                .put("mimeType", audioMimeType)
                                .put("data", audioBase64)
                        )
                    )
                }

                val body = JSONObject()
                    .put("system_instruction", JSONObject().put("parts", org.json.JSONArray().put(JSONObject().put("text", systemPrompt))))
                    .put(
                        "contents",
                        org.json.JSONArray().put(
                            JSONObject().put("parts", userParts)
                        )
                    )
                    .put(
                        "generationConfig",
                        JSONObject()
                            .put("temperature", temperature)
                            .put("responseMimeType", "application/json")
                    )

                conn = (URL(endpoint).openConnection() as HttpsURLConnection).apply {
                    requestMethod = "POST"
                    connectTimeout = CONNECT_TIMEOUT_MS
                    readTimeout = 55_000
                    doInput = true
                    doOutput = true
                    setRequestProperty("Content-Type", "application/json; charset=UTF-8")
                    setRequestProperty("x-goog-api-key", apiKey)
                    setRequestProperty("User-Agent", "aistudio-build")
                }
                registerConnection(requestId, conn)
                OutputStreamWriter(conn.outputStream, StandardCharsets.UTF_8).use {
                    it.write(body.toString())
                    it.flush()
                }
                val status = conn.responseCode
                if (status !in 200..299) {
                    return errorJson("Gemini 皮肤生成失败 ($status)：${readStreamSafe(conn.errorStream).take(160)}", "HTTP_$status")
                }
                val parsed = JSONObject(readStreamSafe(conn.inputStream))
                val content = parsed.optJSONArray("candidates")?.optJSONObject(0)
                    ?.optJSONObject("content")?.optJSONArray("parts")?.optJSONObject(0)?.optString("text", "") ?: ""
                val extracted = extractJsonSlice(content)
                return JSONObject().put("ok", true).put("skinJson", extracted).put("provider", "gemini").put("model", model)
            }
        } catch (e: Exception) {
            if (cancelledRequestIds.remove(requestId)) {
                return errorJson("已提前结束请求。", "ABORTED")
            }
            errorJson("Android 原生皮肤生成失败：${e.localizedMessage?.take(140) ?: "网络错误"}", "SKIN_ERROR")
        } finally {
            unregisterConnection(requestId, conn)
        }
    }

    private fun executeBackdropImageGeneration(requestId: String, requestJson: String): JSONObject {
        val req = try {
            JSONObject(requestJson)
        } catch (_: Exception) {
            return errorJson("背景生图请求参数无效。", "INVALID_REQUEST")
        }
        val overrideKey = req.optString("apiKeyOverride", "").trim()
        val apiKey = if (overrideKey.isNotEmpty()) overrideKey else keyStore.readApiKeyForNativeUse().orEmpty()
        if (apiKey.isEmpty()) {
            return errorJson("生图模型需要配置 Gemini API Key。", "API_KEY_MISSING")
        }
        val requestedModel = req.optString("model", "gemini-nano-banana-2.1").trim()
        val model = if (ALLOWED_IMAGE_MODELS.contains(requestedModel)) requestedModel else "gemini-nano-banana-2.1"

        val rawPrompt = req.optString("prompt", "").trim().take(600)
        val skinName = req.optString("skinName", "Rhythm Tiles").trim()
        val styleTag = req.optString("styleTag", "music visual").trim()
        val rawPalette = req.optJSONArray("palette")
        val paletteList = mutableListOf<String>()
        if (rawPalette != null) {
            for (i in 0 until minOf(4, rawPalette.length())) {
                val c = rawPalette.optString(i, "").trim()
                if (c.isNotEmpty()) paletteList.add(c)
            }
        }
        val paletteHint = if (paletteList.isNotEmpty()) "Color palette harmony: ${paletteList.joinToString(", ")}. " else ""
        val fullPrompt =
            "Atmospheric vertical 9:16 mobile rhythm-game background wallpaper art for theme \"$skinName\" ($styleTag). " +
                paletteHint +
                "Visual concept: ${if (rawPrompt.isNotEmpty()) rawPrompt else "Match reference aesthetic"}. " +
                "Cohesive ambient lighting, dreamy depth, subtle center calm so 4 vertical piano lanes remain readable over it. NO text, NO logos, NO UI buttons, NO watermarks."

        val inputArray = org.json.JSONArray().put(
            JSONObject().put("type", "text").put("text", fullPrompt)
        )
        val rawRefImages = req.optJSONArray("referenceImages")
        var hasRef = false
        if (rawRefImages != null) {
            for (i in 0 until minOf(2, rawRefImages.length())) {
                val imgObj = rawRefImages.optJSONObject(i) ?: continue
                val mime = imgObj.optString("mimeType", "").trim().lowercase()
                val dataB64 = imgObj.optString("dataBase64", "").trim()
                if (mime in ALLOWED_IMAGE_MIMES && dataB64.isNotEmpty() && dataB64.length <= 3_500_000) {
                    hasRef = true
                    inputArray.put(
                        JSONObject()
                            .put("type", "image")
                            .put("data", dataB64)
                            .put("mime_type", mime)
                    )
                }
            }
        }
        if (rawPrompt.isEmpty() && !hasRef) {
            return errorJson("请提供背景图像创作描述或参考图。", "INVALID_PROMPT")
        }

        val body = JSONObject()
            .put("model", model)
            .put("input", inputArray)
            .put(
                "response_format",
                JSONObject()
                    .put("type", "image")
                    .put("aspect_ratio", "9:16")
                    .put("image_size", "1K")
            )

        var conn: HttpsURLConnection? = null
        return try {
            conn = (URL(GEMINI_INTERACTIONS_URL).openConnection() as HttpsURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = CONNECT_TIMEOUT_MS
                readTimeout = 75_000
                doInput = true
                doOutput = true
                setRequestProperty("Content-Type", "application/json; charset=UTF-8")
                setRequestProperty("x-goog-api-key", apiKey)
                setRequestProperty("Api-Revision", "2026-05-20")
                setRequestProperty("User-Agent", "aistudio-build")
            }
            registerConnection(requestId, conn)
            OutputStreamWriter(conn.outputStream, StandardCharsets.UTF_8).use {
                it.write(body.toString())
                it.flush()
            }
            val status = conn.responseCode
            if (status !in 200..299) {
                return errorJson("AI 背景生图失败 ($status)：${readStreamSafe(conn.errorStream).take(160)}", "HTTP_$status")
            }
            val parsed = JSONObject(readStreamSafe(conn.inputStream))
            val (outData, outMime) = extractImageFromInteractionsResponse(parsed)
            if (outData.isEmpty()) {
                return errorJson("生图模型未返回图像数据，请重试。", "EMPTY_IMAGE")
            }
            JSONObject()
                .put("ok", true)
                .put("imageBase64", outData)
                .put("mimeType", outMime)
                .put("model", model)
        } catch (e: Exception) {
            if (cancelledRequestIds.remove(requestId)) {
                return errorJson("已提前结束请求。", "ABORTED")
            }
            errorJson("Android 原生背景生图失败：${e.localizedMessage?.take(140) ?: "网络错误"}", "IMAGE_GEN_ERROR")
        } finally {
            unregisterConnection(requestId, conn)
        }
    }

    private fun extractImageFromInteractionsResponse(parsed: JSONObject): Pair<String, String> {
        val outImg = parsed.optJSONObject("output_image")
        var outData = outImg?.optString("data", "").orEmpty()
        var outMime = outImg?.optString("mime_type", "").orEmpty()
            .ifEmpty { outImg?.optString("mimeType", "").orEmpty() }
            .ifEmpty { "image/png" }
        if (outData.isNotEmpty()) return outData to outMime

        val outputs = parsed.optJSONArray("outputs")
        if (outputs != null) {
            for (i in 0 until outputs.length()) {
                val item = outputs.optJSONObject(i) ?: continue
                if (item.optString("type") == "image") {
                    val d = item.optString("data", "")
                    if (d.isNotEmpty()) {
                        outData = d
                        outMime = item.optString("mime_type", "")
                            .ifEmpty { item.optString("mimeType", "image/png") }
                    }
                } else {
                    val inline = item.optJSONObject("inlineData")
                    val d = inline?.optString("data", "").orEmpty()
                    if (d.isNotEmpty()) {
                        outData = d
                        outMime = inline?.optString("mimeType", "image/png").orEmpty().ifEmpty { "image/png" }
                    }
                }
            }
        }
        if (outData.isNotEmpty()) return outData to outMime

        val steps = parsed.optJSONArray("steps")
        if (steps != null) {
            for (i in 0 until steps.length()) {
                val step = steps.optJSONObject(i) ?: continue
                val content = step.optJSONArray("content") ?: continue
                for (j in 0 until content.length()) {
                    val block = content.optJSONObject(j) ?: continue
                    if (block.optString("type") == "image") {
                        val d = block.optString("data", "")
                        if (d.isNotEmpty()) {
                            outData = d
                            outMime = block.optString("mime_type", "")
                                .ifEmpty { block.optString("mimeType", "image/png") }
                        }
                    } else {
                        val inline = block.optJSONObject("inlineData")
                        val d = inline?.optString("data", "").orEmpty()
                        if (d.isNotEmpty()) {
                            outData = d
                            outMime = inline?.optString("mimeType", "image/png").orEmpty().ifEmpty { "image/png" }
                        }
                    }
                }
            }
        }
        if (outData.isNotEmpty()) return outData to outMime

        val candidates = parsed.optJSONArray("candidates")
        if (candidates != null) {
            for (i in 0 until candidates.length()) {
                val parts = candidates.optJSONObject(i)?.optJSONObject("content")?.optJSONArray("parts") ?: continue
                for (j in 0 until parts.length()) {
                    val part = parts.optJSONObject(j) ?: continue
                    val inline = part.optJSONObject("inlineData") ?: part.optJSONObject("inline_data")
                    val d = inline?.optString("data", "").orEmpty()
                    if (d.isNotEmpty()) {
                        outData = d
                        outMime = inline?.optString("mimeType", "")
                            .orEmpty()
                            .ifEmpty { inline?.optString("mime_type", "image/png").orEmpty() }
                            .ifEmpty { "image/png" }
                    }
                }
            }
        }
        return outData to outMime
    }

    private fun executePreferenceUpdate(requestId: String, requestJson: String): JSONObject {
        val req = try {
            JSONObject(requestJson)
        } catch (_: Exception) {
            return errorJson("用户偏好更新参数无效。", "INVALID_REQUEST")
        }
        val overrideKey = req.optString("apiKeyOverride", "").trim()
        val apiKey = if (overrideKey.isNotEmpty()) overrideKey else keyStore.readApiKeyForNativeUse().orEmpty()
        if (apiKey.isEmpty()) {
            return errorJson("未配置 Gemini API Key，无法异步分析用户偏好。", "API_KEY_MISSING")
        }

        val feedback = if (req.optString("feedback") == "dislike") "dislike" else "like"
        val trackTitle = req.optString("trackTitle", "未命名曲目").take(80)
        val trackCategory = req.optString("trackCategory", "")
        val trackBpm = req.optInt("trackBpm", 120)
        val trackPrompt = req.optString("trackPrompt", "").take(320)
        val currentPref = req.optJSONObject("currentPreference")
        val existingSummary = currentPref?.optString("summary", "").orEmpty().take(400)

        val userText = buildString {
            append("Player clicked \"").append(feedback.uppercase()).append("\" on track: \"").append(trackTitle).append("\"\n")
            if (trackCategory.isNotBlank()) append("Category: ").append(trackCategory).append('\n')
            append("Tempo: ").append(trackBpm).append(" BPM\n")
            if (trackPrompt.isNotBlank()) append("Track Prompt/Desc: ").append(trackPrompt).append('\n')
            append("Existing Preference Summary: ").append(if (existingSummary.isNotBlank()) existingSummary else "(empty)").append('\n')
        }

        val model = "gemini-3.1-flash-lite"
        val sysPrompt = "You maintain a concise, actionable musical taste profile for a rhythm-game player so future AI music generation matches their tastes. Synthesize the new like/dislike feedback with any existing preference summary. Output ONLY valid JSON: {\"summary\":\"Concise Chinese summary <=180 chars describing preferred genres, instruments, tempo/BPM range, mood, and elements to avoid\",\"likedKeywords\":[\"3-8 short tags\"],\"dislikedKeywords\":[\"0-6 short tags to avoid\"]}"

        val parsed = callGeminiJsonHelper(
            requestId = requestId,
            apiKey = apiKey,
            model = model,
            systemPrompt = sysPrompt,
            userParts = org.json.JSONArray().put(JSONObject().put("text", userText)),
            errorPrefix = "偏好更新失败"
        ) ?: return errorJson(
            if (cancelledRequestIds.remove(requestId)) "已提前结束请求。" else "用户偏好模型更新失败。",
            "PREFERENCE_UPDATE_ERROR"
        )

        return JSONObject()
            .put("ok", true)
            .put("summary", parsed.optString("summary", existingSummary))
            .put("likedKeywords", parsed.optJSONArray("likedKeywords") ?: org.json.JSONArray())
            .put("dislikedKeywords", parsed.optJSONArray("dislikedKeywords") ?: org.json.JSONArray())
            .put("model", model)
    }

    private fun executeEnhancePrompt(requestId: String, requestJson: String): JSONObject {
        val req = try {
            JSONObject(requestJson)
        } catch (_: Exception) {
            return errorJson("提示词增强请求参数无效。", "INVALID_REQUEST")
        }
        val prompt = req.optString("prompt", "").trim()
        if (prompt.isEmpty()) return errorJson("请先输入简短的音乐想法再进行增强。", "INVALID_PROMPT")
        val overrideKey = req.optString("apiKeyOverride", "").trim()
        val apiKey = if (overrideKey.isNotEmpty()) overrideKey else keyStore.readApiKeyForNativeUse().orEmpty()
        if (apiKey.isEmpty()) return errorJson("未配置 Gemini API Key，无法调用提示词增强。", "API_KEY_MISSING")

        val durationSec = req.optInt("durationSec", 90)
        val bpmHint = req.optInt("bpmHint", 120)
        val withLyrics = req.optBoolean("withLyrics", false)
        val userPref = req.optString("userPreference", "").trim().take(400)
        val model = "gemini-3.1-flash-lite"

        val sysPrompt = "You are a Google Lyria 3.5 prompt engineer for a piano-tiles rhythm game. Expand the user's brief music idea into a vivid, rich Lyria 3.5 prompt specifying instruments, BPM, mood, rhythmic phrasing, and section progression for ~${durationSec}s. ${if (withLyrics) "Include structured [Verse]/[Chorus]/[Bridge] lyrics matching the theme." else "Make it instrumental with crisp rhythmic accents."} Return ONLY JSON: {\"enhancedPrompt\":\"...\",\"suggestedTitle\":\"Chinese <=12 chars\",\"suggestedBpm\":70..175}"
        val userMsg = "User music idea: $prompt (target ~${durationSec}s, ~${bpmHint} BPM)" +
            if (userPref.isNotEmpty()) "\nRespect user's saved musical preference profile: $userPref" else ""

        return callGeminiJsonHelper(
            requestId = requestId,
            apiKey = apiKey,
            model = model,
            systemPrompt = sysPrompt,
            userParts = org.json.JSONArray().put(
                JSONObject().put("text", userMsg)
            ),
            errorPrefix = "提示词增强失败"
        )?.let { parsed ->
            JSONObject()
                .put("ok", true)
                .put("enhancedPrompt", parsed.optString("enhancedPrompt", prompt))
                .put("suggestedTitle", parsed.optString("suggestedTitle", ""))
                .put("suggestedBpm", parsed.optInt("suggestedBpm", bpmHint))
                .put("model", model)
        } ?: errorJson(
            if (cancelledRequestIds.remove(requestId)) "已提前结束请求。" else "提示词增强未能返回有效结构，请重试。",
            "ENHANCE_ERROR"
        )
    }

    private fun executeRemixBlueprint(requestId: String, requestJson: String): JSONObject {
        val req = try {
            JSONObject(requestJson)
        } catch (_: Exception) {
            return errorJson("Remix 解析参数无效。", "INVALID_REQUEST")
        }
        val overrideKey = req.optString("apiKeyOverride", "").trim()
        val apiKey = if (overrideKey.isNotEmpty()) overrideKey else keyStore.readApiKeyForNativeUse().orEmpty()
        if (apiKey.isEmpty()) return errorJson("未配置 Gemini API Key，无法执行 AI 听音 Remix。", "API_KEY_MISSING")

        val sourceTitle = req.optString("sourceTitle", "原曲")
        val sourceBpm = req.optInt("sourceBpm", 120)
        val sourcePrompt = req.optString("sourcePrompt", "")
        val sourceLyrics = req.optString("sourceLyrics", "")
        val remixDirection = req.optString("remixDirection", "High-energy rhythmic rearrangement")
        val targetDurationSec = req.optInt("targetDurationSec", 90)
        val audioBase64 = req.optString("audioBase64", "").trim()
        val audioMimeType = req.optString("audioMimeType", "audio/wav").trim().ifEmpty { "audio/wav" }

        val model = "gemini-3.5-flash-lite"
        val userText = buildString {
            append("Analyze the provided source track (listen carefully to the audio if attached) and create a creative Lyria 3.5 re-composition prompt.\n")
            append("Source Title: ").append(sourceTitle).append('\n')
            append("Source BPM: ").append(sourceBpm).append('\n')
            if (sourcePrompt.isNotBlank()) append("Source Prompt: ").append(sourcePrompt.take(400)).append('\n')
            if (sourceLyrics.isNotBlank()) append("Source Lyrics: ").append(sourceLyrics.take(300)).append('\n')
            append("Player Remix Direction: ").append(remixDirection).append('\n')
            append("Target Duration: ~").append(targetDurationSec).append("s\n")
            append("Return ONLY JSON: {\"remixPrompt\":\"detailed Lyria 3.5 prompt preserving recognizable melodic/mood DNA while transforming into the target remix style\",\"suggestedTitle\":\"Chinese <=14 chars\",\"suggestedBpm\":75..175,\"styleSummary\":\"Chinese <=28 chars\"}")
        }

        val parts = org.json.JSONArray().put(JSONObject().put("text", userText))
        val usedAudio = audioBase64.isNotEmpty() && audioBase64.length <= 4_500_000
        if (usedAudio) {
            parts.put(
                JSONObject().put(
                    "inlineData",
                    JSONObject().put("mimeType", audioMimeType).put("data", audioBase64)
                )
            )
        }

        val parsed = callGeminiJsonHelper(
            requestId = requestId,
            apiKey = apiKey,
            model = model,
            systemPrompt = "You are a master music producer and remix arranger.",
            userParts = parts,
            errorPrefix = "AI Remix 分析失败"
        ) ?: return errorJson(
            if (cancelledRequestIds.remove(requestId)) "已提前结束请求。" else "AI Remix 分析失败，请重试。",
            "REMIX_ANALYSIS_ERROR"
        )

        return JSONObject()
            .put("ok", true)
            .put("remixPrompt", parsed.optString("remixPrompt", remixDirection))
            .put("suggestedTitle", parsed.optString("suggestedTitle", "$sourceTitle · AI Remix"))
            .put("suggestedBpm", parsed.optInt("suggestedBpm", sourceBpm))
            .put("styleSummary", parsed.optString("styleSummary", "AI 听音重编"))
            .put("usedAudioAnalysis", usedAudio)
            .put("model", model)
    }

    private fun executeRogueIdea(requestId: String, requestJson: String): JSONObject {
        val req = try {
            JSONObject(requestJson)
        } catch (_: Exception) {
            return errorJson("Rogue 创意请求参数无效。", "INVALID_REQUEST")
        }
        val overrideKey = req.optString("apiKeyOverride", "").trim()
        val apiKey = if (overrideKey.isNotEmpty()) overrideKey else keyStore.readApiKeyForNativeUse().orEmpty()
        if (apiKey.isEmpty()) return errorJson("未配置 Gemini API Key。", "API_KEY_MISSING")

        val avoidStyles = req.optString("avoidStyles", "")
        val depth = req.optInt("depth", 4)
        val model = "gemini-3.1-flash-lite"

        val parsed = callGeminiJsonHelper(
            requestId = requestId,
            apiKey = apiKey,
            model = model,
            systemPrompt = "You are a rhythm game director designing Rogue-like music stages. Propose a fresh, contrasting musical genre & prompt for Lyria 3.5 (~180s). Avoid repeating recent styles: [$avoidStyles]. Return ONLY JSON: {\"title\":\"Chinese <=12 chars\",\"prompt\":\"detailed English Lyria 3.5 prompt with instruments, groove, and dynamic arc\",\"bpmHint\":100..168,\"styleTag\":\"Chinese <=8 chars\",\"categoryLabel\":\"Chinese <=6 chars\"}",
            userParts = org.json.JSONArray().put(
                JSONObject().put("text", "Generate a bold new Rogue Stage #$depth music concept distinct from: $avoidStyles")
            ),
            errorPrefix = "Rogue 风格生成失败"
        ) ?: return errorJson(
            if (cancelledRequestIds.remove(requestId)) "已提前结束请求。" else "生成 Rogue 新风格失败。",
            "ROGUE_IDEA_ERROR"
        )

        return JSONObject()
            .put("ok", true)
            .put("title", parsed.optString("title", "幻境变奏曲"))
            .put("prompt", parsed.optString("prompt", "Energetic electronic fusion with crisp piano leads and driving percussion, 138 BPM."))
            .put("bpmHint", parsed.optInt("bpmHint", 136))
            .put("styleTag", parsed.optString("styleTag", "新风探索"))
            .put("categoryLabel", parsed.optString("categoryLabel", "电子疾速"))
            .put("model", model)
    }

    private fun callGeminiJsonHelper(
        requestId: String,
        apiKey: String,
        model: String,
        systemPrompt: String,
        userParts: org.json.JSONArray,
        errorPrefix: String
    ): JSONObject? {
        var conn: HttpsURLConnection? = null
        return try {
            val endpoint = "$GEMINI_API_BASE/$model:generateContent"
            val body = JSONObject()
                .put("system_instruction", JSONObject().put("parts", org.json.JSONArray().put(JSONObject().put("text", systemPrompt))))
                .put("contents", org.json.JSONArray().put(JSONObject().put("parts", userParts)))
                .put(
                    "generationConfig",
                    JSONObject()
                        .put("temperature", 0.85)
                        .put("responseMimeType", "application/json")
                )
            conn = (URL(endpoint).openConnection() as HttpsURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = CONNECT_TIMEOUT_MS
                readTimeout = 45_000
                doInput = true
                doOutput = true
                setRequestProperty("Content-Type", "application/json; charset=UTF-8")
                setRequestProperty("x-goog-api-key", apiKey)
                setRequestProperty("User-Agent", "aistudio-build")
            }
            registerConnection(requestId, conn)
            OutputStreamWriter(conn.outputStream, StandardCharsets.UTF_8).use {
                it.write(body.toString())
                it.flush()
            }
            if (conn.responseCode !in 200..299) {
                return null
            }
            val parsed = JSONObject(readStreamSafe(conn.inputStream))
            val text = parsed.optJSONArray("candidates")?.optJSONObject(0)
                ?.optJSONObject("content")?.optJSONArray("parts")?.optJSONObject(0)?.optString("text", "") ?: ""
            if (text.isBlank()) return null
            JSONObject(extractJsonSlice(text))
        } catch (_: Exception) {
            null
        } finally {
            unregisterConnection(requestId, conn)
        }
    }

    private fun executeEmbedText(requestId: String, requestJson: String): JSONObject {
        val req = try {
            JSONObject(requestJson)
        } catch (_: Exception) {
            return errorJson("嵌入向量请求参数无效。", "INVALID_REQUEST")
        }
        val overrideKey = req.optString("apiKeyOverride", "").trim()
        val apiKey = if (overrideKey.isNotEmpty()) overrideKey else keyStore.readApiKeyForNativeUse().orEmpty()
        if (apiKey.isEmpty()) {
            return errorJson("未配置 Gemini API Key，无法调用嵌入模型。", "API_KEY_MISSING")
        }
        val text = req.optString("text", "").trim().take(4000)
        if (text.isEmpty()) {
            return errorJson("嵌入文本不能为空。", "INVALID_PROMPT")
        }
        val model = req.optString("model", "gemini-embedding-001").trim()
            .ifEmpty { "gemini-embedding-001" }
        val outputDim = req.optInt("outputDimensionality", 256).coerceIn(128, 3072)

        val body = JSONObject()
            .put("model", "models/$model")
            .put(
                "content",
                JSONObject().put(
                    "parts",
                    org.json.JSONArray().put(JSONObject().put("text", text))
                )
            )
            .put("outputDimensionality", outputDim)

        var conn: HttpsURLConnection? = null
        return try {
            conn = (URL("$GEMINI_API_BASE/$model:embedContent").openConnection() as HttpsURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = CONNECT_TIMEOUT_MS
                readTimeout = 30_000
                doInput = true
                doOutput = true
                setRequestProperty("Content-Type", "application/json; charset=UTF-8")
                setRequestProperty("x-goog-api-key", apiKey)
                setRequestProperty("User-Agent", "aistudio-build")
            }
            registerConnection(requestId, conn)
            OutputStreamWriter(conn.outputStream, StandardCharsets.UTF_8).use {
                it.write(body.toString())
                it.flush()
            }
            val status = conn.responseCode
            if (status !in 200..299) {
                return errorJson("嵌入模型调用失败 ($status)：${readStreamSafe(conn.errorStream).take(160)}", "HTTP_$status")
            }
            val parsed = JSONObject(readStreamSafe(conn.inputStream))
            val values = parsed.optJSONObject("embedding")?.optJSONArray("values")
            if (values == null || values.length() == 0) {
                return errorJson("嵌入模型未返回有效向量。", "EMPTY_EMBEDDING")
            }
            JSONObject()
                .put("ok", true)
                .put("embedding", values)
                .put("model", model)
                .put("dimensions", values.length())
        } catch (e: Exception) {
            if (cancelledRequestIds.remove(requestId)) {
                return errorJson("已提前结束请求。", "ABORTED")
            }
            errorJson("Android 原生嵌入计算失败：${e.localizedMessage?.take(140) ?: "网络错误"}", "EMBED_ERROR")
        } finally {
            unregisterConnection(requestId, conn)
        }
    }

    private fun executeGithubUpdateCheck(): JSONObject {
        var conn: HttpsURLConnection? = null
        return try {
            conn = (URL("$GITHUB_RELEASES_API/latest").openConnection() as HttpsURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 12_000
                readTimeout = 15_000
                setRequestProperty("Accept", "application/vnd.github+json")
                setRequestProperty("User-Agent", "RhythmTile-Android")
            }
            val status = conn.responseCode
            if (status == 404) {
                conn.disconnect()
                conn = (URL("$GITHUB_RELEASES_API?per_page=1").openConnection() as HttpsURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 12_000
                    readTimeout = 15_000
                    setRequestProperty("Accept", "application/vnd.github+json")
                    setRequestProperty("User-Agent", "RhythmTile-Android")
                }
                if (conn.responseCode in 200..299) {
                    val arr = org.json.JSONArray(readStreamSafe(conn.inputStream))
                    if (arr.length() > 0) {
                        return JSONObject().put("ok", true).put("releaseJson", arr.getJSONObject(0).toString())
                    }
                }
                return JSONObject().put("ok", true).put("noReleasesYet", true)
            }
            if (status !in 200..299) {
                return errorJson("无法连接 GitHub Releases (HTTP $status)", "HTTP_$status")
            }
            val body = readStreamSafe(conn.inputStream)
            JSONObject().put("ok", true).put("releaseJson", body)
        } catch (e: Exception) {
            errorJson("检查 GitHub 更新失败：${e.localizedMessage?.take(140) ?: "网络错误"}", "UPDATE_ERROR")
        } finally {
            conn?.disconnect()
        }
    }

    private fun extractJsonSlice(raw: String): String {
        val cleaned = raw.trim()
        val start = cleaned.indexOf('{')
        val end = cleaned.lastIndexOf('}')
        if (start >= 0 && end > start) return cleaned.substring(start, end + 1)
        throw IllegalArgumentException("AI 未返回合法 JSON 对象")
    }

    private fun readStreamSafe(stream: java.io.InputStream?): String {
        if (stream == null) return ""
        return try {
            stream.bufferedReader(StandardCharsets.UTF_8).use { it.readText() }
        } catch (_: Exception) {
            ""
        }
    }

    private fun errorJson(message: String, code: String): JSONObject {
        return JSONObject()
            .put("ok", false)
            .put("error", message)
            .put("code", code)
    }
}
