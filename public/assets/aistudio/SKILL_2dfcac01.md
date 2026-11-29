---
name: github-action-android
description: >-
  Best practices, pitfalls, and verified CI workflow patterns for building, testing,
  auto-versioning, and releasing Android Gradle projects on GitHub Actions. Use when
  creating, debugging, or updating GitHub Actions workflows for Android builds, SDK/JDK
  setup, APK packaging, automated GitHub Releases, or cloud Action monitoring.
---

# GitHub Actions for Android Builds & Releases

Use this runbook when authoring or troubleshooting Android CI/CD workflows on GitHub-hosted `ubuntu-latest` runners.

For a complete working workflow template, see [android-auto-release.yml](./examples/android-auto-release.yml).

## 1. Android SDK Setup on `ubuntu-latest`

- **Avoid `android-actions/setup-android@v3`**: It can fail on current GitHub-hosted runners (including Node 24 forced execution) and is unnecessary because `ubuntu-latest` already preinstalls the Android SDK at `/usr/local/lib/android/sdk`.
- **Locate `sdkmanager` dynamically** under `$ANDROID_HOME` and install the exact `compileSdk` platform and `build-tools` version declared in `app/build.gradle.kts`:

```yaml
- name: Setup Android SDK and Build Tools
  run: |
    SDK_ROOT="${ANDROID_HOME:-/usr/local/lib/android/sdk}"
    echo "ANDROID_HOME=$SDK_ROOT" >> "$GITHUB_ENV"
    echo "ANDROID_SDK_ROOT=$SDK_ROOT" >> "$GITHUB_ENV"
    SDKMANAGER="$(command -v sdkmanager || find "$SDK_ROOT/cmdline-tools" -name sdkmanager -type f 2>/dev/null | head -n 1)"
    if [ -z "$SDKMANAGER" ]; then
      echo "sdkmanager not found under $SDK_ROOT"
      exit 1
    fi
    yes | "$SDKMANAGER" --sdk_root="$SDK_ROOT" --licenses >/dev/null || true
    "$SDKMANAGER" --sdk_root="$SDK_ROOT" "platforms;android-36" "build-tools;36.0.0" "platform-tools"
    echo "$SDK_ROOT/platform-tools" >> "$GITHUB_PATH"
    echo "$(dirname "$SDKMANAGER")" >> "$GITHUB_PATH"
```

## 2. Gradle Wrapper vs. Global Gradle

- Check whether `./gradlew` exists in the repository root before invoking it.
- If the repo omits the Gradle Wrapper, install the exact Gradle version via `gradle/actions/setup-gradle@v4` with `gradle-version: "<version>"` (matching `gradle/libs.versions.toml` / AGP compatibility) and pass `--no-daemon` on CI commands (`gradle :app:testDebugUnitTest --no-daemon`).

## 3. Dual JDK & Action Versions

- Use `actions/setup-java@v5` (avoid deprecated `@v4`, which emits runner warnings).
- When `app/build.gradle.kts` sets `kotlin { jvmToolchain(17) }` without a `foojay-resolver` plugin while Gradle/AGP requires JDK 21:
  1. Run `actions/setup-java@v5` with `java-version: "17"` first (populates hosted toolcache for Gradle toolchain discovery).
  2. Run `actions/setup-java@v5` with `java-version: "21"` second (sets `JAVA_HOME` for the Gradle daemon).

## 4. Auto-Patch Release Safety & Permissions

- **Checkout**: Set `fetch-depth: 0` on `actions/checkout@v4` so `git tag -l` sees full tag history.
- **Permissions & Concurrency**:
  - Set `permissions: contents: write` so the workflow can push tags and create Releases.
  - Set `concurrency: { group: "auto-release-${{ github.ref }}", cancel-in-progress: false }` to serialize concurrent pushes and prevent tag version collisions.
- **Avoid Infinite Trigger Loops**: Compute the next patch version from `max(git tags, repo version)` and patch version files (`package.json`, `app/build.gradle.kts`, in-app version constants) in the CI workspace only. Push the annotated tag (`git tag -a "$TAG" ... "$GITHUB_SHA"`) and publish the GitHub Release — do **not** push a version-bump commit back to `main`.

## 5. Signed vs. Unsigned Release APKs

- If signing secrets (`RELEASE_STORE_FILE`, `RELEASE_STORE_PASSWORD`, `RELEASE_KEY_ALIAS`, `RELEASE_KEY_PASSWORD`) are optional, Gradle outputs either `app-release.apk` (signed) or `app-release-unsigned.apk` (unsigned).
- Always guard asset copying for both filenames so missing signing secrets do not fail release packaging:

```bash
if [ -f app/build/outputs/apk/release/app-release.apk ]; then
  cp app/build/outputs/apk/release/app-release.apk "release-assets/app-v${VERSION}-release.apk"
elif [ -f app/build/outputs/apk/release/app-release-unsigned.apk ]; then
  cp app/build/outputs/apk/release/app-release-unsigned.apk "release-assets/app-v${VERSION}-release-unsigned.apk"
fi
```

## 6. Verification & Cloud Action Monitoring

1. **Before pushing**:
   - Run any version-bump script in `--dry-run` / `--test` mode to verify computed `version`, `tag`, and `versionCode`.
   - Confirm `compileSdk`, `build-tools`, Gradle version, and Java toolchain versions in the workflow match `app/build.gradle.kts`.
2. **After pushing**:
   - Poll GitHub REST API `GET /repos/<owner>/<repo>/actions/runs?head_sha=<sha>` until `status == "completed"`.
   - On failure, inspect `GET /repos/<owner>/<repo>/actions/runs/<run_id>/jobs` for the failing step and `GET /repos/<owner>/<repo>/check-runs/<job_id>/annotations` for deprecation or runtime errors.
   - Optionally attach a `.githooks/pre-push` hook (`git config core.hooksPath .githooks`) that spawns a detached watcher process logging to `.git/action-watch.log` without blocking `git push`.
