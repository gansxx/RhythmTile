package com.rhythmtiles.app

import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/**
 * Native OkHttp WebSocket client for Google Lyria RealTime (`models/lyria-realtime-exp`).
 * Keeps the decrypted Gemini API key strictly inside native memory via [SecureKeyStore].
 */
class NativeLyriaRealtimeClient(
    private val keyStore: SecureKeyStore
) {
    private val httpClient: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(0, TimeUnit.MILLISECONDS)
        .pingInterval(20, TimeUnit.SECONDS)
        .build()

    @Volatile
    private var activeSocket: WebSocket? = null

    @Volatile
    private var activeSessionId: String? = null

    @Volatile
    private var eventCallback: ((String, JSONObject) -> Unit)? = null

    fun start(
        sessionId: String,
        requestJson: String,
        onEvent: (String, JSONObject) -> Unit
    ) {
        stop()

        val req = try {
            JSONObject(requestJson)
        } catch (_: Exception) {
            onEvent(sessionId, errorEvent("实时街机请求参数格式无效。", "INVALID_REQUEST"))
            return
        }

        val overrideKey = req.optString("apiKeyOverride", "").trim()
        val apiKey = if (overrideKey.isNotEmpty()) overrideKey else keyStore.readApiKeyForNativeUse().orEmpty()
        if (apiKey.isEmpty()) {
            onEvent(
                sessionId,
                errorEvent(
                    "尚未保存 Gemini API Key。请在“设置”中填入并保存 Gemini Key 后再开启实时街机模式。",
                    "API_KEY_MISSING"
                )
            )
            return
        }

        val initialPrompts = req.optJSONArray("weightedPrompts") ?: JSONArray().put(
            JSONObject().put("text", "Energetic electronic rhythm game synthwave").put("weight", 1.0)
        )
        val initialConfig = req.optJSONObject("config") ?: JSONObject()
            .put("bpm", 124)
            .put("density", 0.65)
            .put("brightness", 0.65)
            .put("temperature", 1.0)

        activeSessionId = sessionId
        eventCallback = onEvent

        val wsUrl =
            "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateMusic?key=$apiKey"
        val request = Request.Builder()
            .url(wsUrl)
            .header("User-Agent", "aistudio-build")
            .build()

        activeSocket = httpClient.newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                if (activeSessionId != sessionId) return
                // 1. Setup
                webSocket.send(
                    JSONObject().put(
                        "setup",
                        JSONObject().put("model", "models/lyria-realtime-exp")
                    ).toString()
                )
                // 2. Initial weighted prompts
                webSocket.send(
                    JSONObject().put(
                        "clientContent",
                        JSONObject().put("weightedPrompts", initialPrompts)
                    ).toString()
                )
                // 3. Initial music generation config
                webSocket.send(
                    JSONObject().put("musicGenerationConfig", initialConfig).toString()
                )
                // 4. Start playback
                webSocket.send(JSONObject().put("playbackControl", "PLAY").toString())

                onEvent(sessionId, JSONObject().put("type", "ready"))
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                if (activeSessionId != sessionId) return
                handleServerPayload(sessionId, text, onEvent)
            }

            override fun onMessage(webSocket: WebSocket, bytes: okio.ByteString) {
                if (activeSessionId != sessionId) return
                handleServerPayload(sessionId, bytes.utf8(), onEvent)
            }

            override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                webSocket.close(1000, null)
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                if (activeSessionId == sessionId) {
                    onEvent(
                        sessionId,
                        JSONObject()
                            .put("type", "closed")
                            .put("code", code)
                            .put("reason", reason)
                    )
                }
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                if (activeSessionId == sessionId) {
                    val code = response?.code ?: 0
                    val msg = t.localizedMessage?.take(180) ?: "Lyria RealTime WebSocket 连接中断"
                    onEvent(
                        sessionId,
                        errorEvent(
                            if (code > 0) "Lyria RealTime 连接失败 (HTTP $code)：$msg" else "Lyria RealTime 连接失败：$msg",
                            "WS_FAILURE"
                        )
                    )
                }
            }
        })
    }

    private fun handleServerPayload(
        sessionId: String,
        payload: String,
        onEvent: (String, JSONObject) -> Unit
    ) {
        try {
            val root = JSONObject(payload)
            val errObj = root.optJSONObject("error")
            if (errObj != null) {
                val msg = errObj.optString("message", "Lyria RealTime 返回错误")
                onEvent(sessionId, errorEvent(msg, "REALTIME_API_ERROR"))
                return
            }

            val serverContent = root.optJSONObject("serverContent") ?: return
            val audioChunks = serverContent.optJSONArray("audioChunks") ?: return
            for (i in 0 until audioChunks.length()) {
                val chunk = audioChunks.optJSONObject(i) ?: continue
                val data = chunk.optString("data", "")
                if (data.isNotEmpty()) {
                    val mime = chunk.optString("mimeType", "").ifBlank { "audio/l16;rate=48000;channels=2" }
                    onEvent(
                        sessionId,
                        JSONObject()
                            .put("type", "audio")
                            .put("data", data)
                            .put("mimeType", mime)
                    )
                }
            }
        } catch (_: Exception) {
            // Ignore non-JSON keepalive frames
        }
    }

    fun sendCommand(commandJson: String) {
        val sock = activeSocket ?: return
        val cmd = try {
            JSONObject(commandJson)
        } catch (_: Exception) {
            return
        }

        when (cmd.optString("type", "")) {
            "prompts" -> {
                val prompts = cmd.optJSONArray("weightedPrompts") ?: return
                sock.send(
                    JSONObject().put(
                        "clientContent",
                        JSONObject().put("weightedPrompts", prompts)
                    ).toString()
                )
            }
            "config" -> {
                val cfg = cmd.optJSONObject("config") ?: return
                sock.send(JSONObject().put("musicGenerationConfig", cfg).toString())
                if (cmd.optBoolean("resetContext", false)) {
                    sock.send(JSONObject().put("playbackControl", "RESET_CONTEXT").toString())
                }
            }
            "play" -> sock.send(JSONObject().put("playbackControl", "PLAY").toString())
            "pause" -> sock.send(JSONObject().put("playbackControl", "PAUSE").toString())
            "stop" -> sock.send(JSONObject().put("playbackControl", "STOP").toString())
            "resetContext" -> sock.send(JSONObject().put("playbackControl", "RESET_CONTEXT").toString())
        }
    }

    fun stop() {
        val sock = activeSocket
        activeSocket = null
        activeSessionId = null
        eventCallback = null
        if (sock != null) {
            try {
                sock.send(JSONObject().put("playbackControl", "STOP").toString())
            } catch (_: Exception) {
            }
            try {
                sock.close(1000, "client stopped")
            } catch (_: Exception) {
            }
        }
    }

    fun shutdown() {
        stop()
        httpClient.dispatcher.executorService.shutdown()
    }

    private fun errorEvent(message: String, code: String): JSONObject {
        return JSONObject()
            .put("type", "error")
            .put("error", message)
            .put("code", code)
    }
}
