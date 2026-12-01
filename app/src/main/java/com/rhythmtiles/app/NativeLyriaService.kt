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
        private const val NATIVE_AUDIO_URL_PREFIX = "https://appassets.androidplatform.net/__native_audio/"
        private const val CONNECT_TIMEOUT_MS = 20_000
        private const val READ_TIMEOUT_MS = 180_000
        private const val MAX_CACHED_AUDIO_ITEMS = 3
    }

    private val executor: ExecutorService = Executors.newSingleThreadExecutor()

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
            val result = executeGeneration(requestJson)
            onComplete(result)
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
                "尚未保存 Gemini API Key。请在上方“API 密钥设置”中填入并加密保存至 Android 安全模块，之后无需重复输入。",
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

        // Safe allowlisted model interpolated into fixed Google API endpoint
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
                val rawError = try {
                    val errStream = connection.errorStream
                    errStream?.bufferedReader(StandardCharsets.UTF_8)?.use { it.readText() }.orEmpty()
                } catch (_: Exception) {
                    ""
                }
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
        } catch (e: java.net.UnknownHostException) {
            errorJson(
                "无法连接 Google Lyria 服务器（DNS 解析失败），请检查 Android 设备网络或代理连接。",
                "NETWORK_UNREACHABLE"
            )
        } catch (e: java.net.SocketTimeoutException) {
            errorJson(
                "Google Lyria 生成超时，请尝试选择更短时长（如 15s/30s）或检查网络稳定性后重试。",
                "NETWORK_TIMEOUT"
            )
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

    private fun errorJson(message: String, code: String): JSONObject {
        return JSONObject()
            .put("ok", false)
            .put("error", message)
            .put("code", code)
    }
}
