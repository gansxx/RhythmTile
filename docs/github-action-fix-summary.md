# GitHub Actions 运行失败排查与修复总结

## 1. 问题背景

- **仓库**：`gansxx/RhythmTile`
- **工作流**：`.github/workflows/android-auto-release.yml`（`Android Auto Patch Release`）
- **失败运行**：Run `#46874184869`（Job `#143435929693`，触发提交 `390f7a523029f291d7f3bda3d1ceac10b8ca0327`）
- **失败位置**：第 11 步 `Run Android Unit Tests & Build Debug/Release APKs`（`Process completed with exit code 1`）
- **现象**：前 10 步（Checkout、Node 22、JDK 17/21、Android SDK 36 & Build Tools 36.0.0、Gradle 8.13、自动版本号计算、`npm run lint`、`npx tsx --test src/game/gameLogic.test.ts`、`node scripts/bump-version.mjs --test`、`npm run build`）全部通过，但在执行 `gradle :app:testDebugUnitTest :app:assembleDebug :app:assembleRelease --no-daemon` 时失败。

---

## 2. 排查过程

1. **通过 GitHub REST API 定位失败步骤与 Annotations**
   - 查询 `GET /repos/gansxx/RhythmTile/actions/runs?per_page=5` 确认最新失败运行为 `#46874184869`（`head_sha: 390f7a5`）。
   - 查询 `GET /repos/gansxx/RhythmTile/actions/runs/46874184869/jobs` 定位失败步骤为第 11 步 `Run Android Unit Tests & Build Debug/Release APKs`。
   - 查询 `GET /repos/gansxx/RhythmTile/check-runs/143435929693/annotations` 确认错误定位在 `.github/workflows/android-auto-release.yml` 第 90 行附近步骤（Gradle 构建命令退出码为 1），同时附带 Node.js 20 弃用警告。
2. **审查最新提交 `390f7a5` 的 `app/` 目录变更**
   - `git show 390f7a5 -- app/` 显示该提交新增/修改了以下 Android 文件：
     - 修改 `app/src/main/AndroidManifest.xml`：新增 `android:icon="@mipmap/ic_launcher"` 与 `android:roundIcon="@mipmap/ic_launcher_round"`。
     - 新增 `app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml` 与 `ic_launcher_round.xml`：两者均引用 `<background android:drawable="@color/ic_launcher_background" />` 与 `<foreground android:drawable="@drawable/ic_launcher_foreground" />`。
     - 新增 `app/src/main/res/values/colors.xml`：定义了 `ic_launcher_background`（`#0C1229`）。
     - 修改 `MainActivity.kt`、`NativeLyriaService.kt`、`SecureKeyStore.kt` 实现 OpenAI API Key 支持与异步回调分发。
3. **核对 `app/src/main/res/` 资源目录完整性**
   - 枚举 `app/src/` 下全部文件后，发现仓库中**根本不存在 `drawable/ic_launcher_foreground.xml`（或任何 `ic_launcher_foreground` 资源）**，且 `mipmap-anydpi/`（API 24–25 兼容目录）也不存在。

---

## 3. 根因分析

### 主要根因（导致 AAPT2 资源链接失败）

1. **缺失 `@drawable/ic_launcher_foreground` 资源**
   - `app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml` 和 `ic_launcher_round.xml` 均引用了 `@drawable/ic_launcher_foreground`，但提交 `390f7a5` 漏掉了该前景资源文件。
   - 在 Gradle 执行资源处理/链接（AAPT2）阶段时，由于找不到 `drawable/ic_launcher_foreground`，`:app:assembleDebug` / `:app:assembleRelease` / `:app:testDebugUnitTest` 必然报错退出。
2. **缺失 API 24–25 启动图标回退资源**
   - `app/build.gradle.kts` 中配置了 `minSdk = 24`，而 `mipmap-anydpi-v26/`（自适应图标 `<adaptive-icon>`）仅在 Android 8.0（API 26）及以上生效。
   - `AndroidManifest.xml` 声明了 `@mipmap/ic_launcher` 与 `@mipmap/ic_launcher_round`，在没有 `mipmap-anydpi/`（或各密度 PNG mipmap）的情况下，API 24–25 设备缺少基础图标回退，且在部分构建校验下存在兼容性风险。

### 附加观察（非本次阻塞，但建议后续关注）

1. **GitHub Actions Runner Node.js 20 弃用警告**
   - Annotations 显示 `actions/checkout@v4`、`actions/setup-node@v4`、`gradle/actions/setup-gradle@v4`、`softprops/action-gh-release@v2` 仍以 Node.js 20 为目标运行时，当前在 runner 上被强制运行于 Node.js 24。
   - 由于 `scripts/ci-automation.test.mjs` 对工作流中的 Action 主版本号存在强正则断言（如 `gradle/actions/setup-gradle@v4`），本次修复保留原工作流版本以确保 CI 自动化测试一致性。
2. **Web 静态图标引用检查**
   - `index.html` 引用了 `/favicon.png`、`/icon-192.png`、`/icon-512.png`，`src/components/TitleEmblem.tsx` 也引用了 `/icon-192.png`，但 `public/` 目录下目前未包含这几个 PNG 文件（不影响 Vite 编译和 Android APK 打包，但可在后续完善 Web/PWA 图标）。
3. **Windows 本地开发脚本换行符与构建环境差异**
   - 在 Windows（`core.autocrlf=true`）环境下检出 `.githooks/pre-push` 时会转换为 CRLF，导致 `scripts/ci-automation.test.mjs` 中的 Test 3 在 Git Bash 下执行 `set -euo pipefail` 报错；此外项目依赖 `vite@8.4.1` / `rolldown@1.3.4` 要求 Node `^20.19.0 || >=22.12.0`。

---

## 4. 修复方案

在提交 `cfc055aaa69245863036cf9a244880c0ab51a544` 中补充了 3 个纯矢量（Android `<vector>` XML，仅使用 `<path>` 标签）启动图标资源，确保与 `app/src/main/res/values/colors.xml` 中的 `#0C1229` 背景配色一致：

1. `app/src/main/res/drawable/ic_launcher_foreground.xml`
   - `108dp x 108dp` 自适应图标前景矢量图（`viewportWidth="108"`、`viewportHeight="108"`），主体 4 轨道节奏块、判定线与打击高光严格居于 `21..87` 安全区内。
2. `app/src/main/res/mipmap-anydpi/ic_launcher.xml`
   - 面向 API 24–25 的方形圆角回退矢量启动图标（内置 `#0C1229` 圆角背景与 4 轨道前景）。
3. `app/src/main/res/mipmap-anydpi/ic_launcher_round.xml`
   - 面向 API 24–25 的圆形回退矢量启动图标（内置 `#0C1229` 圆形背景与 4 轨道前景）。

---

## 5. 验证结果

### 本地验证（修复后、推送前）

- **Android XML 结构校验**：`ic_launcher_foreground.xml`、`mipmap-anydpi/ic_launcher.xml`、`mipmap-anydpi/ic_launcher_round.xml` 均通过 XML 解析校验（根节点为 `<vector>`）。
- **`npm run lint` (`tsc --noEmit`)**：通过（Exit Code 0）。
- **`npx tsx --test src/game/gameLogic.test.ts`**：12/12 全部通过。
- **`node scripts/bump-version.mjs --test`**：通过。
- **`node --test scripts/ci-automation.test.mjs`**：Test 1、Test 2 通过（Test 3 因 Windows CRLF 检出 `.githooks/pre-push` 在本地 Git Bash 报错，CI Linux 环境不受影响）。

### 云端 GitHub Actions 验证

- **修复提交**：`cfc055aaa69245863036cf9a244880c0ab51a544`（`fix(android): add missing ic_launcher_foreground drawable and API 24 fallback icons`）
- **运行记录**：[Run #46932065687](https://github.com/gansxx/RhythmTile/actions/runs/46932065687)
- **最终状态**：`completed` / **`success`**
- **关键步骤结果**：
  - Step 9 `Install Web Dependencies, Run Unit Tests & Build Assets`：`success`
  - Step 11 `Run Android Unit Tests & Build Debug/Release APKs`：`success`
  - Step 12 `Package Release Assets (Signed or Unsigned APK Guard)`：`success`
  - Step 13 `Create & Push Annotated Release Tag`：`success`
  - Step 14 `Publish GitHub Release`：`success`
- **发布产物**：[Rhythm Tiles v1.0.5](https://github.com/gansxx/RhythmTile/releases/tag/v1.0.5)
  - `rhythm-tiles-v1.0.5-debug.apk`（11,653,468 bytes）
  - `rhythm-tiles-v1.0.5-release-unsigned.apk`（10,780,508 bytes）

---

## 6. 后续防复发建议

1. **Android 资源引用核对清单**：在 `AndroidManifest.xml` 或 `res/mipmap-anydpi-v26/` 新增 `@drawable/...` / `@mipmap/...` 引用后，提交前务必检查对应资源文件是否已纳入 Git 跟踪（`git status`），并确保当 `minSdk < 26` 时同步提供 `mipmap-anydpi/` 或多分辨率 PNG 回退图标。
2. **矢量图语法规范**：Android `<vector>` XML 仅支持 `<path>`、`<group>`、`<clip-path>`，禁止直接使用 SVG 的 `<rect>`、`<circle>` 或 CSS 样式属性，否则 AAPT2 编译会失败。
3. **推送后自动盯盘**：可启用仓库内置的 `.githooks/pre-push`（`git config core.hooksPath .githooks` 并确保 `.githooks/pre-push` 保持 LF 换行），在推送后自动监听云端 Actions 运行结果并捕获失败步骤和 annotations。
