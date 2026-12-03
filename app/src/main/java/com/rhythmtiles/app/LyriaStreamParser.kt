package com.rhythmtiles.app

import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.ByteArrayOutputStream
import java.io.Reader

data class LyriaParsedResult(
    val audioBytes: ByteArray,
    val mimeType: String,
    val lyrics: String
)

data class LyriaInputImage(
    val mimeType: String,
    val dataBase64: String
)

/**
 * Pure Kotlin helper for Lyria prompt construction, model validation, API key masking,
 * Interactions API JSON encoding/decoding, and SSE stream parsing. Free of Android
 * framework dependencies so it can be unit-tested directly under `:app:testDebugUnitTest`.
 */
object LyriaStreamParser {

    val ALLOWED_MODELS: Set<String> = setOf(
        "lyria-3.5",
        "lyria-3-clip-preview",
        "lyria-3-pro-preview"
    )

    fun maskApiKey(rawKey: String): String {
        val trimmed = rawKey.trim()
        if (trimmed.isEmpty()) return ""
        if (trimmed.length <= 8) {
            return "${trimmed.take(2)}••••"
        }
        return "${trimmed.take(4)}••••••${trimmed.takeLast(4)}"
    }

    fun clampDurationSec(rawDuration: Int): Int {
        return rawDuration.coerceIn(15, 240)
    }

    fun resolveAllowedModel(
        requestedModel: String?,
        durationSec: Int,
        hasImages: Boolean = false
    ): String {
        if (hasImages) return "lyria-3.5"
        val trimmed = requestedModel?.trim().orEmpty()
        if (trimmed in ALLOWED_MODELS) return trimmed
        return if (durationSec > 30) "lyria-3.5" else "lyria-3-clip-preview"
    }

    private fun formatTimeLabel(sec: Int): String {
        val s = sec.coerceAtLeast(0)
        val m = s / 60
        val r = s % 60
        return "$m:${r.toString().padStart(2, '0')}"
    }

    fun buildLyriaPrompt(
        prompt: String,
        durationSec: Int,
        bpmHint: Int?,
        styleHint: String? = null
    ): String {
        val clampedDuration = clampDurationSec(durationSec)
        val styleLine = styleHint?.trim()?.takeIf { it.isNotEmpty() }
            ?.let { "Style direction: $it. " }
            ?: ""
        val bpmLine = if (bpmHint != null && bpmHint in 70..180) {
            "Target tempo around $bpmHint BPM with clear rhythmic accents suitable for a piano tiles rhythm game. "
        } else {
            "Include clear rhythmic phrasing and melodic dynamics suitable for a rhythm game. "
        }

        if (clampedDuration <= 35) {
            val durationLine = "Target track length: approximately $clampedDuration seconds. "
            return "$durationLine$styleLine$bpmLine${prompt.trim()}"
        }

        val introEnd = (clampedDuration * 0.14).toInt()
        val verse1End = (clampedDuration * 0.36).toInt()
        val chorus1End = (clampedDuration * 0.58).toInt()
        val bridgeEnd = (clampedDuration * 0.74).toInt()
        val climaxEnd = (clampedDuration * 0.92).toInt()

        val timeline =
            "Full-length $clampedDuration-second composition timeline: " +
                "[0:00 - ${formatTimeLabel(introEnd)}] Intro establishing motif; " +
                "[${formatTimeLabel(introEnd)} - ${formatTimeLabel(verse1End)}] Verse groove building pulse; " +
                "[${formatTimeLabel(verse1End)} - ${formatTimeLabel(chorus1End)}] Energetic Chorus; " +
                "[${formatTimeLabel(chorus1End)} - ${formatTimeLabel(bridgeEnd)}] Contrast Bridge & breakdown; " +
                "[${formatTimeLabel(bridgeEnd)} - ${formatTimeLabel(climaxEnd)}] Peak Climax Drop; " +
                "[${formatTimeLabel(climaxEnd)} - ${formatTimeLabel(clampedDuration)}] Natural Outro ending cleanly around ${formatTimeLabel(clampedDuration)}. "

        return "$timeline$styleLine$bpmLine${prompt.trim()}"
    }

    fun buildRequestBody(fullPrompt: String): String {
        val textPart = JSONObject().put("text", fullPrompt)
        val content = JSONObject()
            .put("role", "user")
            .put("parts", JSONArray().put(textPart))
        return JSONObject()
            .put("contents", JSONArray().put(content))
            .toString()
    }

    fun buildInteractionsRequestBody(
        model: String,
        fullPrompt: String,
        images: List<LyriaInputImage> = emptyList()
    ): String {
        val body = JSONObject().put("model", model)
        if (images.isEmpty()) {
            body.put("input", fullPrompt)
        } else {
            val arr = JSONArray()
            arr.put(
                JSONObject()
                    .put("type", "text")
                    .put("text", fullPrompt)
            )
            for (img in images.take(4)) {
                arr.put(
                    JSONObject()
                        .put("type", "image")
                        .put("mime_type", img.mimeType)
                        .put("data", img.dataBase64)
                )
            }
            body.put("input", arr)
        }
        return body.toString()
    }

    fun parseInteractionsResponse(
        jsonPayload: String,
        base64Decoder: (String) -> ByteArray
    ): LyriaParsedResult {
        val root = JSONObject(jsonPayload)
        val audioOut = ByteArrayOutputStream()
        val lyricsBuilder = StringBuilder()
        var mimeType = "audio/mpeg"
        var hasAudio = false

        val topAudio = root.optJSONObject("output_audio") ?: root.optJSONObject("outputAudio")
        if (topAudio != null) {
            val b64 = topAudio.optString("data", "")
            if (b64.isNotEmpty()) {
                val decoded = base64Decoder(b64)
                if (decoded.isNotEmpty()) {
                    audioOut.write(decoded)
                    val m = topAudio.optString("mime_type", "").ifBlank { topAudio.optString("mimeType", "") }
                    if (m.isNotBlank()) mimeType = m
                    hasAudio = true
                }
            }
        }

        val topText = root.optString("output_text", "").ifBlank { root.optString("outputText", "") }
        if (topText.isNotBlank()) {
            lyricsBuilder.append(topText.trim())
        }

        val steps = root.optJSONArray("steps") ?: root.optJSONArray("outputs")
        if (steps != null) {
            for (i in 0 until steps.length()) {
                val step = steps.optJSONObject(i) ?: continue
                val content = step.optJSONArray("content")
                if (content != null) {
                    for (j in 0 until content.length()) {
                        val block = content.optJSONObject(j) ?: continue
                        val bType = block.optString("type", "")
                        if (bType == "audio" && !hasAudio) {
                            val b64 = block.optString("data", "")
                            if (b64.isNotEmpty()) {
                                val decoded = base64Decoder(b64)
                                if (decoded.isNotEmpty()) {
                                    audioOut.write(decoded)
                                    val m = block.optString("mime_type", "").ifBlank { block.optString("mimeType", "") }
                                    if (m.isNotBlank()) mimeType = m
                                    hasAudio = true
                                }
                            }
                        } else if (bType == "text" && topText.isBlank()) {
                            val txt = block.optString("text", "")
                            if (txt.isNotBlank()) {
                                if (lyricsBuilder.isNotEmpty()) lyricsBuilder.append('\n')
                                lyricsBuilder.append(txt.trim())
                            }
                        }
                    }
                } else {
                    // Direct output object shape (outputs array in Interactions REST)
                    val bType = step.optString("type", "")
                    if (bType == "audio" && !hasAudio) {
                        val b64 = step.optString("data", "")
                        if (b64.isNotEmpty()) {
                            val decoded = base64Decoder(b64)
                            if (decoded.isNotEmpty()) {
                                audioOut.write(decoded)
                                val m = step.optString("mime_type", "").ifBlank { step.optString("mimeType", "") }
                                if (m.isNotBlank()) mimeType = m
                                hasAudio = true
                            }
                        }
                    } else if (bType == "text" && topText.isBlank()) {
                        val txt = step.optString("text", "")
                        if (txt.isNotBlank()) {
                            if (lyricsBuilder.isNotEmpty()) lyricsBuilder.append('\n')
                            lyricsBuilder.append(txt.trim())
                        }
                    }
                }
            }
        }

        return LyriaParsedResult(
            audioBytes = audioOut.toByteArray(),
            mimeType = mimeType,
            lyrics = lyricsBuilder.toString().trim()
        )
    }

    /**
     * Parses a Gemini `streamGenerateContent?alt=sse` stream (or fallback JSON response)
     * and extracts concatenated audio bytes, MIME type, and generated lyrics/text.
     */
    fun parseStream(
        reader: Reader,
        base64Decoder: (String) -> ByteArray
    ): LyriaParsedResult {
        val audioOut = ByteArrayOutputStream()
        val lyricsBuilder = StringBuilder()
        var mimeType = "audio/mpeg"
        var hasAudio = false

        val buffered = if (reader is BufferedReader) reader else BufferedReader(reader)
        val rawFallback = StringBuilder()
        val eventData = StringBuilder()
        var sawSseDataLine = false

        fun flushSseEvent() {
            val payload = eventData.toString().trim()
            eventData.setLength(0)
            if (payload.isEmpty() || payload == "[DONE]") return
            extractFromJsonChunk(
                payload = payload,
                base64Decoder = base64Decoder,
                audioOut = audioOut,
                lyricsBuilder = lyricsBuilder,
                onMimeType = { candidateMime ->
                    if (!hasAudio && candidateMime.isNotBlank()) {
                        mimeType = candidateMime
                    }
                    hasAudio = true
                }
            )
        }

        while (true) {
            val line = buffered.readLine() ?: break
            if (!sawSseDataLine && rawFallback.length < 2_000_000) {
                rawFallback.append(line).append('\n')
            }

            if (line.startsWith("data:")) {
                sawSseDataLine = true
                val dataPart = line.substring(5).trimStart()
                if (eventData.isNotEmpty()) {
                    eventData.append('\n')
                }
                eventData.append(dataPart)
            } else if (line.isBlank()) {
                if (eventData.isNotEmpty()) {
                    flushSseEvent()
                }
            }
        }

        if (eventData.isNotEmpty()) {
            flushSseEvent()
        }

        // Fallback if upstream returned a non-SSE single JSON object or JSON array
        if (!sawSseDataLine) {
            val whole = rawFallback.toString().trim()
            if (whole.startsWith("[")) {
                val arr = JSONArray(whole)
                for (i in 0 until arr.length()) {
                    val obj = arr.optJSONObject(i) ?: continue
                    extractFromJsonObject(
                        root = obj,
                        base64Decoder = base64Decoder,
                        audioOut = audioOut,
                        lyricsBuilder = lyricsBuilder,
                        onMimeType = { candidateMime ->
                            if (!hasAudio && candidateMime.isNotBlank()) {
                                mimeType = candidateMime
                            }
                            hasAudio = true
                        }
                    )
                }
            } else if (whole.startsWith("{")) {
                extractFromJsonChunk(
                    payload = whole,
                    base64Decoder = base64Decoder,
                    audioOut = audioOut,
                    lyricsBuilder = lyricsBuilder,
                    onMimeType = { candidateMime ->
                        if (!hasAudio && candidateMime.isNotBlank()) {
                            mimeType = candidateMime
                        }
                        hasAudio = true
                    }
                )
            }
        }

        return LyriaParsedResult(
            audioBytes = audioOut.toByteArray(),
            mimeType = mimeType,
            lyrics = lyricsBuilder.toString().trim()
        )
    }

    fun extractErrorMessage(rawErrorBody: String, httpCode: Int): String {
        val trimmed = rawErrorBody.trim()
        var apiMessage = ""
        if (trimmed.startsWith("{")) {
            try {
                val root = JSONObject(trimmed)
                val errObj = root.optJSONObject("error")
                apiMessage = errObj?.optString("message").orEmpty()
            } catch (_: Exception) {
                // Ignore malformed JSON error payload
            }
        } else if (trimmed.startsWith("[")) {
            try {
                val arr = JSONArray(trimmed)
                val first = arr.optJSONObject(0)
                apiMessage = first?.optJSONObject("error")?.optString("message").orEmpty()
            } catch (_: Exception) {
                // Ignore malformed JSON array error payload
            }
        }

        val combined = if (apiMessage.isNotBlank()) apiMessage else trimmed.take(240)
        return when {
            httpCode == 400 || httpCode == 403 || combined.contains("API_KEY_INVALID", ignoreCase = true) ->
                "API Key 无效或无权访问 Lyria 模型，请检查已保存的 Gemini API Key 是否正确并已开通付费层级。"
            httpCode == 429 || combined.contains("RESOURCE_EXHAUSTED", ignoreCase = true) ->
                "Lyria 模型配额已耗尽或当前密钥未开通付费层级，请检查密钥配额或切换付费 API Key。"
            httpCode == 404 || combined.contains("NOT_FOUND", ignoreCase = true) ->
                "当前请求的 Lyria 模型不可用（HTTP 404），请切换模型版本或稍后重试。"
            combined.isNotBlank() ->
                "Google Lyria 生成失败 (HTTP $httpCode)：$combined"
            else ->
                "Google Lyria 请求失败 (HTTP $httpCode)，请检查网络连接或代理设置。"
        }
    }

    private fun extractFromJsonChunk(
        payload: String,
        base64Decoder: (String) -> ByteArray,
        audioOut: ByteArrayOutputStream,
        lyricsBuilder: StringBuilder,
        onMimeType: (String) -> Unit
    ) {
        try {
            val root = JSONObject(payload)
            extractFromJsonObject(root, base64Decoder, audioOut, lyricsBuilder, onMimeType)
        } catch (_: Exception) {
            // Skip malformed SSE keepalive frames
        }
    }

    private fun extractFromJsonObject(
        root: JSONObject,
        base64Decoder: (String) -> ByteArray,
        audioOut: ByteArrayOutputStream,
        lyricsBuilder: StringBuilder,
        onMimeType: (String) -> Unit
    ) {
        val candidates = root.optJSONArray("candidates") ?: return
        val firstCandidate = candidates.optJSONObject(0) ?: return
        val content = firstCandidate.optJSONObject("content") ?: return
        val parts = content.optJSONArray("parts") ?: return

        for (i in 0 until parts.length()) {
            val part = parts.optJSONObject(i) ?: continue
            val inlineData = part.optJSONObject("inlineData")
            if (inlineData != null) {
                val base64Data = inlineData.optString("data", "")
                if (base64Data.isNotEmpty()) {
                    val candidateMime = inlineData.optString("mimeType", "")
                    val decoded = base64Decoder(base64Data)
                    if (decoded.isNotEmpty()) {
                        onMimeType(candidateMime)
                        audioOut.write(decoded)
                    }
                }
            }
            val text = part.optString("text", "")
            if (text.isNotEmpty()) {
                lyricsBuilder.append(text)
            }
        }
    }
}
