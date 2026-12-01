package com.rhythmtiles.app

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.StringReader
import java.util.Base64

class LyriaStreamParserTest {

    @Test
    fun maskApiKeyHidesMiddleCharacters() {
        assertEquals("AIza••••••9012", LyriaStreamParser.maskApiKey("AIzaSyFakeKey123456789012"))
        assertEquals("ab••••", LyriaStreamParser.maskApiKey("abcdef"))
        assertEquals("", LyriaStreamParser.maskApiKey("   "))
    }

    @Test
    fun resolveAllowedModelEnforcesAllowlistAndDurationMapping() {
        assertEquals("lyria-3-clip-preview", LyriaStreamParser.resolveAllowedModel("", 15))
        assertEquals("lyria-3-clip-preview", LyriaStreamParser.resolveAllowedModel("unknown-model", 30))
        assertEquals("lyria-3-pro-preview", LyriaStreamParser.resolveAllowedModel("unknown-model", 60))
        assertEquals("lyria-3-pro-preview", LyriaStreamParser.resolveAllowedModel("lyria-3-pro-preview", 30))
    }

    @Test
    fun parseStreamExtractsSseAudioChunksAndLyrics() {
        val chunk1 = byteArrayOf(0x49, 0x44, 0x33, 0x03)
        val chunk2 = byteArrayOf(0x00, 0x11, 0x22, 0x33)
        val b64_1 = Base64.getEncoder().encodeToString(chunk1)
        val b64_2 = Base64.getEncoder().encodeToString(chunk2)

        val ssePayload = """
            data: {"candidates":[{"content":{"parts":[{"inlineData":{"mimeType":"audio/mpeg","data":"$b64_1"}}]}}]}

            data: {"candidates":[{"content":{"parts":[{"inlineData":{"mimeType":"audio/mpeg","data":"$b64_2"}},{"text":"Midnight piano melody"}]}}]}

            data: [DONE]
        """.trimIndent()

        val parsed = LyriaStreamParser.parseStream(StringReader(ssePayload)) {
            Base64.getDecoder().decode(it)
        }

        assertEquals("audio/mpeg", parsed.mimeType)
        assertEquals("Midnight piano melody", parsed.lyrics)
        assertArrayEquals(chunk1 + chunk2, parsed.audioBytes)
    }

    @Test
    fun extractErrorMessageTranslatesAuthAndQuotaCodes() {
        val authErr = LyriaStreamParser.extractErrorMessage(
            """{"error":{"code":400,"message":"API_KEY_INVALID"}}""",
            400
        )
        assertTrue(authErr.contains("API Key 无效"))

        val quotaErr = LyriaStreamParser.extractErrorMessage(
            """{"error":{"code":429,"message":"RESOURCE_EXHAUSTED"}}""",
            429
        )
        assertTrue(quotaErr.contains("配额已耗尽"))
    }
}
