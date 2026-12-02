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
        private const val GEMINI_DECISIONS_URL = "https://generativelanguage.googleapis.com/v1beta/decisions"
        private const val GITHUB_RELEASES_API = "https://api.github.com/repos/gansxx/RhythmTile/releases"
        private const val NATIVE_AUDIO_URL_PREFIX = "https://appassets.androidplatform.net/__native_audio/"
        private const val CONNECT_TIMEOUT_MS = 20_000
        private const val READ_TIMEOUT_MS = 180_000
        private const val MAX_CACHED_AUDIO_ITEMS = 3
        private val ALLOWED_SKIN_MODELS = setOf(
            "gemini-4-hydrogen",
            "gemini-3.1-flash-lite",
            "gemini-3.5-flash-lite",
            "gemini-4-neon"
        )
    }

    private val executor: ExecutorService = Executors.newFixedThreadPool(2)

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
        requestJson: String,
        onComplete: (JSONObject) -> Unit
    ) {
        executor.execute {
            onComplete(executeGeneration(requestJson))
        }
    }

    fun classifyMusicAsync(
        requestJson: String,
        onComplete: (JSONObject) -> Unit
    ) {
        executor.execute {
            onComplete(executeDecisionClassification(requestJson))
        }
    }

    fun generateSkinAsync(
        requestJson: String,
        onComplete: (JSONObject) -> Unit
    ) {
        executor.execute {
            onComplete(executeSkinGeneration(requestJson))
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
        audioCache.clear()
        executor.shutdownNow()
    }

    private fun executeGeneration(requestJson: String): JSONObject {
        val req = try {
            JSONObject(requestJson)
        } catch (_: Exception) {
            return errorJson("请求参数格式无效。", "INVALID_REQUEST")
        }

        val prompt = req.optString("prompt", "").trim()
        if (prompt.isEmpty()) {
            return errorJson("请输入音乐创作提示词，或点击“随机 AI 音乐一键生成”。", "INVALID_PROMPT")
        }

        val durationSec = LyriaStreamParser.clampDurationSec(req.optInt("durationSec", 30))
        val model = LyriaStreamParser.resolveAllowedModel(req.optString("model", ""), durationSec)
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
            prompt = prompt,
            durationSec = durationSec,
            bpmHint = bpmHint,
            styleHint = styleHint
        )
        val bodyJson = LyriaStreamParser.buildRequestBody(fullPrompt)

        val endpoint = "$GEMINI_API_BASE/$model:streamGenerateContent?alt=sse"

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
                setRequestProperty("Accept", "text/event-stream")
                setRequestProperty("x-goog-api-key", apiKey)
                setRequestProperty("User-Agent", "aistudio-build")
            }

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

            val parsed = BufferedReader(
                InputStreamReader(connection.inputStream, StandardCharsets.UTF_8)
            ).use { reader ->
                LyriaStreamParser.parseStream(reader) { base64Str ->
                    Base64.decode(base64Str, Base64.DEFAULT)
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
            val detail = e.localizedMessage?.take(180).orEmpty()
            errorJson(
                if (detail.isNotBlank()) "Android 原生请求 Lyria 失败：$detail" else "Android 原生请求 Lyria 失败，请检查网络连接。",
                "NATIVE_NETWORK_ERROR"
            )
        } finally {
            connection?.disconnect()
        }
    }

    private fun executeDecisionClassification(requestJson: String): JSONObject {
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
            errorJson("Android 原生分类请求失败：${e.localizedMessage?.take(140) ?: "网络错误"}", "CLASSIFY_ERROR")
        } finally {
            conn?.disconnect()
        }
    }

    private fun executeSkinGeneration(requestJson: String): JSONObject {
        val req = try {
            JSONObject(requestJson)
        } catch (_: Exception) {
            return errorJson("皮肤生成请求参数无效。", "INVALID_REQUEST")
        }

        val prompt = req.optString("prompt", "").trim().take(500)
        if (prompt.isEmpty()) return errorJson("请输入皮肤风格描述。", "INVALID_PROMPT")

        val provider = if (req.optString("provider", "gemini") == "openai") "openai" else "gemini"
        val systemPrompt =
            "You are a 2D rhythm-tile game art director. Return ONLY one valid JSON object matching GameSkinPack {name, description, styleTag, isLight, ui:{fontStyle,borderRadiusPx,borderWidthPx,shadowStyle,surfacePattern,hudStyle,backdropMode,canvasBaseColor,scrimTop,scrimBottom,surfaceBg,surfaceAltBg,borderColor,accentHex,accentTextHex,textPrimary,textMuted,dangerHex}, canvas:{trackBg,trackLaneAltBg,trackBorder,laneDivider,hitPadBg,hitPadActiveBg,whiteTileErrorFill,tileShape,tileTexture,tileBorderWidth,tileFillTop,tileFillBottom,tileBorderColor,tileHighlight,tileHoldColor,tileChordColor,judgmentLineStyle,judgmentLineColor,judgmentGlowColor,particleShape,particleColors,hitRingStyle,spectrumColor,ambientEffect,scanlineOpacity,pixelateCanvas,laneHighlightStyle}}. Make structural changes (tileShape, tileTexture, fontStyle, borderRadiusPx, shadowStyle, particleShape, judgmentLineStyle), not just colors."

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

                val messages = org.json.JSONArray()
                    .put(JSONObject().put("role", "system").put("content", systemPrompt))
                    .put(JSONObject().put("role", "user").put("content", "Design a complete structural GameSkinPack JSON for: $prompt"))
                val body = JSONObject()
                    .put("model", model)
                    .put("temperature", 0.9)
                    .put("response_format", JSONObject().put("type", "json_object"))
                    .put("messages", messages)

                conn = (URL(endpoint).openConnection() as HttpsURLConnection).apply {
                    requestMethod = "POST"
                    connectTimeout = CONNECT_TIMEOUT_MS
                    readTimeout = 45_000
                    doInput = true
                    doOutput = true
                    setRequestProperty("Content-Type", "application/json; charset=UTF-8")
                    setRequestProperty("Authorization", "Bearer $apiKey")
                }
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

                val body = JSONObject()
                    .put("system_instruction", JSONObject().put("parts", org.json.JSONArray().put(JSONObject().put("text", systemPrompt))))
                    .put(
                        "contents",
                        org.json.JSONArray().put(
                            JSONObject().put("parts", org.json.JSONArray().put(JSONObject().put("text", "Design a complete structural GameSkinPack JSON for: $prompt")))
                        )
                    )
                    .put(
                        "generationConfig",
                        JSONObject()
                            .put("temperature", 0.9)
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
            errorJson("Android 原生皮肤生成失败：${e.localizedMessage?.take(140) ?: "网络错误"}", "SKIN_ERROR")
        } finally {
            conn?.disconnect()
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
