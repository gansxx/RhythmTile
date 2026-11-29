package com.rhythmtiles.app

import org.junit.Assert.assertTrue
import org.junit.Test

class AppVersionTest {
    @Test
    fun versionNameFollowsSemver() {
        val semver = Regex("^\\d+\\.\\d+\\.\\d+$")
        assertTrue(
            "Expected semantic version, got ${AppVersion.VERSION_NAME}",
            semver.matches(AppVersion.VERSION_NAME)
        )
    }

    @Test
    fun versionCodeIsPositive() {
        assertTrue(AppVersion.VERSION_CODE >= 1)
    }
}
