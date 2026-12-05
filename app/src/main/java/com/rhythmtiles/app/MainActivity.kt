package com.rhythmtiles.app

import android.annotation.SuppressLint
import android.net.Uri
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewClientCompat
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.nio.charset.StandardCharsets

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var secureKeyStore: SecureKeyStore
    private lateinit var nativeLyriaService: NativeLyriaService
    private lateinit var nativeLyriaRealtimeClient: NativeLyriaRealtimeClient
    private var filePathCallback: ValueCallback<Array<Uri>>? = null

    private val audioFilePicker =
        registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri: Uri? ->
            val callback = filePathCallback
            filePathCallback = null
            if (callback != null) {
                callback.onReceiveValue(if (uri != null) arrayOf(uri) else emptyArray())
            }
        }

    private val multiImagePicker =
        registerForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris: List<Uri> ->
            val callback = filePathCallback
            filePathCallback = null
            if (callback != null) {
                callback.onReceiveValue(uris.toTypedArray())
            }
        }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        secureKeyStore = SecureKeyStore(applicationContext)
        nativeLyriaService = NativeLyriaService(secureKeyStore)
        nativeLyriaRealtimeClient = NativeLyriaRealtimeClient(secureKeyStore)

        WindowCompat.setDecorFitsSystemWindows(window, false)
        val insetsController = WindowInsetsControllerCompat(window, window.decorView)
        insetsController.systemBarsBehavior =
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        insetsController.hide(WindowInsetsCompat.Type.systemBars())

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.cacheMode = WebSettings.LOAD_DEFAULT
            settings.allowFileAccess = true

            addJavascriptInterface(AndroidBridge(), "RhythmAndroidBridge")

            webViewClient = object : WebViewClientCompat() {
                override fun shouldInterceptRequest(
                    view: WebView,
                    request: WebResourceRequest
                ): WebResourceResponse? {
                    val url = request.url
                    if (url.host == "appassets.androidplatform.net") {
                        val path = url.path.orEmpty()

                        if (path.startsWith("/__native_audio/")) {
                            val token = path.removePrefix("/__native_audio/").trim()
                            val cached = nativeLyriaService.getCachedAudio(token)
                            if (cached != null) {
                                return WebResourceResponse(
                                    cached.mimeType,
                                    null,
                                    200,
                                    "OK",
                                    mapOf(
                                        "Cache-Control" to "no-store",
                                        "Content-Length" to cached.bytes.size.toString()
                                    ),
                                    ByteArrayInputStream(cached.bytes)
                                )
                            }
                            return jsonWebResponse(
                                404,
                                "Not Found",
                                JSONObject().put("error", "音频缓存已过期，请重新生成。")
                            )
                        }

                        if (path == "/api/health") {
                            return jsonWebResponse(
                                200,
                                "OK",
                                JSONObject()
                                    .put("ok", true)
                                    .put("platform", "android-native")
                                    .put("androidBridge", true)
                                    .put("lyriaConfigured", secureKeyStore.hasApiKey())
                                    .put("envKeyConfigured", false)
                                    .put("envKeyName", JSONObject.NULL)
                            )
                        }

                        if (path.startsWith("/api/")) {
                            return jsonWebResponse(
                                404,
                                "Not Found",
                                JSONObject().put(
                                    "error",
                                    "Android 客户端请通过原生安全通道调用 Lyria AI 作曲服务。"
                                )
                            )
                        }
                    }

                    return assetLoader.shouldInterceptRequest(url)
                }
            }

            webChromeClient = object : WebChromeClient() {
                override fun onShowFileChooser(
                    webView: WebView?,
                    filePathCallback: ValueCallback<Array<Uri>>?,
                    fileChooserParams: FileChooserParams?
                ): Boolean {
                    this@MainActivity.filePathCallback?.onReceiveValue(null)
                    this@MainActivity.filePathCallback = filePathCallback
                    val acceptTypes = fileChooserParams?.acceptTypes?.joinToString(",")?.lowercase().orEmpty()
                    val wantsImages = acceptTypes.contains("image") || acceptTypes.contains(".jpg") || acceptTypes.contains(".png") || acceptTypes.contains(".webp")
                    if (wantsImages) {
                        multiImagePicker.launch(arrayOf("image/*"))
                    } else if (acceptTypes.contains("json")) {
                        audioFilePicker.launch(arrayOf("application/json", "text/*", "*/*"))
                    } else {
                        audioFilePicker.launch(arrayOf("audio/*", "*/*"))
                    }
                    return true
                }
            }
        }

        setContentView(webView)
        webView.loadUrl("https://appassets.androidplatform.net/index.html")
    }

    override fun onPause() {
        webView.onPause()
        super.onPause()
    }

    override fun onResume() {
        super.onResume()
        webView.onResume()
    }

    override fun onDestroy() {
        filePathCallback?.onReceiveValue(null)
        filePathCallback = null
        nativeLyriaRealtimeClient.shutdown()
        nativeLyriaService.shutdown()
        webView.removeJavascriptInterface("RhythmAndroidBridge")
        webView.destroy()
        super.onDestroy()
    }

    private fun jsonWebResponse(
        statusCode: Int,
        reasonPhrase: String,
        body: JSONObject
    ): WebResourceResponse {
        val bytes = body.toString().toByteArray(StandardCharsets.UTF_8)
        return WebResourceResponse(
            "application/json",
            "UTF-8",
            statusCode,
            reasonPhrase,
            mapOf(
                "Cache-Control" to "no-store",
                "Content-Length" to bytes.size.toString()
            ),
            ByteArrayInputStream(bytes)
        )
    }

    private inner class AndroidBridge {
        private val safeRequestIdRegex = Regex("^[A-Za-z0-9_-]{1,64}$")

        private fun dispatchAsyncResult(safeId: String, resultJson: JSONObject) {
            val quotedId = JSONObject.quote(safeId)
            val quotedPayload = JSONObject.quote(resultJson.toString())
            val script =
                "(window.__rhythmAndroidAsyncCallback || window.__rhythmAndroidLyriaCallback)?.($quotedId, $quotedPayload);"
            runOnUiThread {
                if (!isFinishing && !isDestroyed) {
                    webView.evaluateJavascript(script, null)
                }
            }
        }

        @JavascriptInterface
        fun isNativeAndroid(): Boolean = true

        @JavascriptInterface
        fun getKeyStatus(): String {
            val stored = secureKeyStore.hasApiKey()
            return JSONObject()
                .put("available", true)
                .put("hasSavedKey", stored)
                .put("maskedKey", if (stored) secureKeyStore.getMaskedApiKey() else "")
                .put("backend", SecureKeyStore.BACKEND_LABEL)
                .toString()
        }

        @JavascriptInterface
        fun saveApiKey(rawKey: String?): String {
            val saved = secureKeyStore.saveApiKey(rawKey.orEmpty())
            val hasKey = secureKeyStore.hasApiKey()
            return JSONObject()
                .put("ok", saved)
                .put("hasSavedKey", hasKey)
                .put("maskedKey", if (hasKey) secureKeyStore.getMaskedApiKey() else "")
                .put("backend", SecureKeyStore.BACKEND_LABEL)
                .toString()
        }

        @JavascriptInterface
        fun clearApiKey(): String {
            val cleared = secureKeyStore.clearApiKey()
            return JSONObject()
                .put("ok", cleared)
                .put("hasSavedKey", false)
                .put("maskedKey", "")
                .put("backend", SecureKeyStore.BACKEND_LABEL)
                .toString()
        }

        @JavascriptInterface
        fun getOpenAiKeyStatus(): String {
            val stored = secureKeyStore.hasOpenAiApiKey()
            return JSONObject()
                .put("available", true)
                .put("hasSavedKey", stored)
                .put("maskedKey", if (stored) secureKeyStore.getMaskedOpenAiApiKey() else "")
                .put("backend", SecureKeyStore.BACKEND_LABEL)
                .toString()
        }

        @JavascriptInterface
        fun saveOpenAiApiKey(rawKey: String?): String {
            val saved = secureKeyStore.saveOpenAiApiKey(rawKey.orEmpty())
            val hasKey = secureKeyStore.hasOpenAiApiKey()
            return JSONObject()
                .put("ok", saved)
                .put("hasSavedKey", hasKey)
                .put("maskedKey", if (hasKey) secureKeyStore.getMaskedOpenAiApiKey() else "")
                .put("backend", SecureKeyStore.BACKEND_LABEL)
                .toString()
        }

        @JavascriptInterface
        fun clearOpenAiApiKey(): String {
            val cleared = secureKeyStore.clearOpenAiApiKey()
            return JSONObject()
                .put("ok", cleared)
                .put("hasSavedKey", false)
                .put("maskedKey", "")
                .put("backend", SecureKeyStore.BACKEND_LABEL)
                .toString()
        }

        @JavascriptInterface
        fun cancelRequest(requestId: String?) {
            val safeId = requestId?.trim().orEmpty()
            if (!safeRequestIdRegex.matches(safeId)) return
            nativeLyriaService.cancelRequest(safeId)
        }

        @JavascriptInterface
        fun generateLyriaMusic(requestId: String?, requestJson: String?) {
            val safeId = requestId?.trim().orEmpty()
            if (!safeRequestIdRegex.matches(safeId)) return
            nativeLyriaService.generateAsync(safeId, requestJson.orEmpty()) { resultJson ->
                dispatchAsyncResult(safeId, resultJson)
            }
        }

        @JavascriptInterface
        fun classifyMusic(requestId: String?, requestJson: String?) {
            val safeId = requestId?.trim().orEmpty()
            if (!safeRequestIdRegex.matches(safeId)) return
            nativeLyriaService.classifyMusicAsync(safeId, requestJson.orEmpty()) { resultJson ->
                dispatchAsyncResult(safeId, resultJson)
            }
        }

        @JavascriptInterface
        fun generateAiSkin(requestId: String?, requestJson: String?) {
            val safeId = requestId?.trim().orEmpty()
            if (!safeRequestIdRegex.matches(safeId)) return
            nativeLyriaService.generateSkinAsync(safeId, requestJson.orEmpty()) { resultJson ->
                dispatchAsyncResult(safeId, resultJson)
            }
        }

        @JavascriptInterface
        fun generateBackdropImage(requestId: String?, requestJson: String?) {
            val safeId = requestId?.trim().orEmpty()
            if (!safeRequestIdRegex.matches(safeId)) return
            nativeLyriaService.generateBackdropImageAsync(safeId, requestJson.orEmpty()) { resultJson ->
                dispatchAsyncResult(safeId, resultJson)
            }
        }

        @JavascriptInterface
        fun updateUserPreference(requestId: String?, requestJson: String?) {
            val safeId = requestId?.trim().orEmpty()
            if (!safeRequestIdRegex.matches(safeId)) return
            nativeLyriaService.updatePreferenceAsync(safeId, requestJson.orEmpty()) { resultJson ->
                dispatchAsyncResult(safeId, resultJson)
            }
        }

        @JavascriptInterface
        fun enhanceMusicPrompt(requestId: String?, requestJson: String?) {
            val safeId = requestId?.trim().orEmpty()
            if (!safeRequestIdRegex.matches(safeId)) return
            nativeLyriaService.enhancePromptAsync(safeId, requestJson.orEmpty()) { resultJson ->
                dispatchAsyncResult(safeId, resultJson)
            }
        }

        @JavascriptInterface
        fun buildRemixBlueprint(requestId: String?, requestJson: String?) {
            val safeId = requestId?.trim().orEmpty()
            if (!safeRequestIdRegex.matches(safeId)) return
            nativeLyriaService.buildRemixBlueprintAsync(safeId, requestJson.orEmpty()) { resultJson ->
                dispatchAsyncResult(safeId, resultJson)
            }
        }

        @JavascriptInterface
        fun embedText(requestId: String?, requestJson: String?) {
            val safeId = requestId?.trim().orEmpty()
            if (!safeRequestIdRegex.matches(safeId)) return
            nativeLyriaService.embedTextAsync(safeId, requestJson.orEmpty()) { resultJson ->
                dispatchAsyncResult(safeId, resultJson)
            }
        }

        @JavascriptInterface
        fun generateRogueIdea(requestId: String?, requestJson: String?) {
            val safeId = requestId?.trim().orEmpty()
            if (!safeRequestIdRegex.matches(safeId)) return
            nativeLyriaService.generateRogueIdeaAsync(safeId, requestJson.orEmpty()) { resultJson ->
                dispatchAsyncResult(safeId, resultJson)
            }
        }

        @JavascriptInterface
        fun shareTextExport(filename: String?, content: String?): Boolean {
            val body = content.orEmpty()
            if (body.isBlank()) return false
            val title = filename?.trim().orEmpty().ifEmpty { "rhythmtile-error-log.txt" }
            return try {
                val shareIntent = android.content.Intent(android.content.Intent.ACTION_SEND).apply {
                    type = "text/plain"
                    putExtra(android.content.Intent.EXTRA_SUBJECT, title)
                    putExtra(android.content.Intent.EXTRA_TEXT, body)
                }
                val chooser = android.content.Intent.createChooser(shareIntent, "导出 $title")
                runOnUiThread {
                    if (!isFinishing && !isDestroyed) {
                        startActivity(chooser)
                    }
                }
                true
            } catch (_: Exception) {
                false
            }
        }

        @JavascriptInterface
        fun startRealtimeMusic(sessionId: String?, requestJson: String?) {
            val safeId = sessionId?.trim().orEmpty()
            if (!safeRequestIdRegex.matches(safeId)) return
            nativeLyriaRealtimeClient.start(safeId, requestJson.orEmpty()) { sid, eventJson ->
                val quotedId = JSONObject.quote(sid)
                val quotedPayload = JSONObject.quote(eventJson.toString())
                val script = "window.__rhythmAndroidRealtimeEvent?.($quotedId, $quotedPayload);"
                runOnUiThread {
                    if (!isFinishing && !isDestroyed) {
                        webView.evaluateJavascript(script, null)
                    }
                }
            }
        }

        @JavascriptInterface
        fun sendRealtimeMusicCommand(commandJson: String?) {
            nativeLyriaRealtimeClient.sendCommand(commandJson.orEmpty())
        }

        @JavascriptInterface
        fun stopRealtimeMusic() {
            nativeLyriaRealtimeClient.stop()
        }

        @JavascriptInterface
        fun checkGithubUpdates(requestId: String?) {
            val safeId = requestId?.trim().orEmpty()
            if (!safeRequestIdRegex.matches(safeId)) return
            nativeLyriaService.checkUpdatesAsync { resultJson ->
                dispatchAsyncResult(safeId, resultJson)
            }
        }

        @JavascriptInterface
        fun openTrustedUrl(rawUrl: String?): Boolean {
            val target = rawUrl?.trim().orEmpty()
            if (!target.startsWith("https://github.com/gansxx/RhythmTile/")) return false
            return try {
                val intent = android.content.Intent(android.content.Intent.ACTION_VIEW, Uri.parse(target))
                runOnUiThread {
                    if (!isFinishing && !isDestroyed) {
                        startActivity(intent)
                    }
                }
                true
            } catch (_: Exception) {
                false
            }
        }
    }
}
