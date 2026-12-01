package com.rhythmtiles.app

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.nio.charset.StandardCharsets
import java.security.GeneralSecurityException
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Hardware-backed Android Keystore (AES-256-GCM) credential vault for persisting
 * the user's Gemini / Lyria API key on-device without storing plaintext.
 *
 * The backing SharedPreferences file is explicitly excluded from Android Auto Backup
 * and device transfer so hardware-bound ciphertext never leaves the device.
 */
class SecureKeyStore(context: Context) {

    companion object {
        private const val ANDROID_KEYSTORE = "AndroidKeyStore"
        private const val KEY_ALIAS = "com.rhythmtiles.app.gemini_api_key_v1"
        private const val PREFS_NAME = "rhythm_tiles_secure_prefs"
        private const val PREF_CIPHERTEXT = "gemini_key_ct"
        private const val PREF_IV = "gemini_key_iv"
        private const val PREF_MASKED = "gemini_key_masked"
        private const val TRANSFORMATION = "AES/GCM/NoPadding"
        private const val GCM_TAG_LENGTH_BITS = 128
        const val BACKEND_LABEL = "Android Keystore (AES-256-GCM)"
    }

    private val prefs = context.applicationContext.getSharedPreferences(
        PREFS_NAME,
        Context.MODE_PRIVATE
    )

    @Synchronized
    fun saveApiKey(rawKey: String): Boolean {
        val trimmed = rawKey.trim()
        if (trimmed.isEmpty()) {
            return clearApiKey()
        }

        return try {
            val secretKey = getOrCreateSecretKey()
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.ENCRYPT_MODE, secretKey)
            val iv = cipher.iv
            val ciphertext = cipher.doFinal(trimmed.toByteArray(StandardCharsets.UTF_8))

            val masked = LyriaStreamParser.maskApiKey(trimmed)
            prefs.edit()
                .putString(PREF_CIPHERTEXT, Base64.encodeToString(ciphertext, Base64.NO_WRAP))
                .putString(PREF_IV, Base64.encodeToString(iv, Base64.NO_WRAP))
                .putString(PREF_MASKED, masked)
                .apply()
            true
        } catch (_: GeneralSecurityException) {
            // If the existing Keystore key was invalidated (e.g. lock screen reset), regenerate once
            resetKeystoreAlias()
            try {
                val secretKey = getOrCreateSecretKey()
                val cipher = Cipher.getInstance(TRANSFORMATION)
                cipher.init(Cipher.ENCRYPT_MODE, secretKey)
                val iv = cipher.iv
                val ciphertext = cipher.doFinal(trimmed.toByteArray(StandardCharsets.UTF_8))
                val masked = LyriaStreamParser.maskApiKey(trimmed)
                prefs.edit()
                    .putString(PREF_CIPHERTEXT, Base64.encodeToString(ciphertext, Base64.NO_WRAP))
                    .putString(PREF_IV, Base64.encodeToString(iv, Base64.NO_WRAP))
                    .putString(PREF_MASKED, masked)
                    .apply()
                true
            } catch (_: Exception) {
                false
            }
        } catch (_: Exception) {
            false
        }
    }

    /**
     * Decrypts the stored API key exclusively inside native Kotlin memory.
     * Never expose this plaintext string directly to WebView DOM or logs.
     */
    @Synchronized
    fun readApiKeyForNativeUse(): String? {
        val ctBase64 = prefs.getString(PREF_CIPHERTEXT, null) ?: return null
        val ivBase64 = prefs.getString(PREF_IV, null) ?: return null

        return try {
            val secretKey = loadExistingSecretKey() ?: run {
                clearApiKey()
                return null
            }
            val ciphertext = Base64.decode(ctBase64, Base64.NO_WRAP)
            val iv = Base64.decode(ivBase64, Base64.NO_WRAP)
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.DECRYPT_MODE, secretKey, GCMParameterSpec(GCM_TAG_LENGTH_BITS, iv))
            val plainBytes = cipher.doFinal(ciphertext)
            String(plainBytes, StandardCharsets.UTF_8).trim().takeIf { it.isNotEmpty() }
        } catch (_: GeneralSecurityException) {
            // Corrupted or invalidated key material — wipe cleanly so user can re-save
            clearApiKey()
            null
        } catch (_: Exception) {
            null
        }
    }

    @Synchronized
    fun hasApiKey(): Boolean {
        val hasStored = !prefs.getString(PREF_CIPHERTEXT, null).isNullOrEmpty() &&
            !prefs.getString(PREF_IV, null).isNullOrEmpty()
        if (!hasStored) return false
        return loadExistingSecretKey() != null
    }

    @Synchronized
    fun getMaskedApiKey(): String {
        if (!hasApiKey()) return ""
        return prefs.getString(PREF_MASKED, "") ?: ""
    }

    @Synchronized
    fun clearApiKey(): Boolean {
        prefs.edit()
            .remove(PREF_CIPHERTEXT)
            .remove(PREF_IV)
            .remove(PREF_MASKED)
            .apply()
        return true
    }

    private fun loadExistingSecretKey(): SecretKey? {
        val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        val entry = keyStore.getEntry(KEY_ALIAS, null) as? KeyStore.SecretKeyEntry
        return entry?.secretKey
    }

    private fun getOrCreateSecretKey(): SecretKey {
        loadExistingSecretKey()?.let { return it }

        val keyGenerator = KeyGenerator.getInstance(
            KeyProperties.KEY_ALGORITHM_AES,
            ANDROID_KEYSTORE
        )
        val spec = KeyGenParameterSpec.Builder(
            KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .setRandomizedEncryptionRequired(true)
            .build()

        keyGenerator.init(spec)
        return keyGenerator.generateKey()
    }

    private fun resetKeystoreAlias() {
        try {
            val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
            if (keyStore.containsAlias(KEY_ALIAS)) {
                keyStore.deleteEntry(KEY_ALIAS)
            }
        } catch (_: Exception) {
            // Ignore cleanup failure
        }
    }
}
