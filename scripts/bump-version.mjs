#!/usr/bin/env node
/**
 * Auto-patch version bumper for Android + Web hybrid releases.
 * Computes next patch version from max(git tags vX.Y.Z, package.json, app/build.gradle.kts)
 * and patches workspace files only (never commits back to main to avoid CI trigger loops).
 *
 * Usage:
 *   node scripts/bump-version.mjs --dry-run
 *   node scripts/bump-version.mjs --apply --github-output "$GITHUB_OUTPUT"
 *   node scripts/bump-version.mjs --test
 */

import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ROOT = path.resolve(__dirname, '..');

export function parseSemver(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/^v/i, '');
  const match = cleaned.match(/^(\d+)\.(\d+)\.(\d+)$/);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  };
}

export function compareSemver(a, b) {
  if (a.major !== b.major) return a.major - b.major;
  if (a.minor !== b.minor) return a.minor - b.minor;
  return a.patch - b.patch;
}

export function formatSemver(v) {
  return `${v.major}.${v.minor}.${v.patch}`;
}

export function computeVersionCode(semver, currentCode = 0) {
  const fromSemver = semver.major * 10000 + semver.minor * 100 + semver.patch;
  return Math.max(fromSemver, Number(currentCode || 0) + 1);
}

export function readGitTags(rootDir) {
  try {
    const out = execSync('git tag -l', {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return out
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

export function readRepoVersions(rootDir) {
  const candidates = [];
  let currentVersionCode = 0;

  const pkgPath = path.join(rootDir, 'package.json');
  if (fs.existsSync(pkgPath)) {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    const parsed = parseSemver(pkg.version);
    if (parsed) candidates.push({ source: 'package.json', semver: parsed });
  }

  const gradlePath = path.join(rootDir, 'app/build.gradle.kts');
  if (fs.existsSync(gradlePath)) {
    const gradleText = fs.readFileSync(gradlePath, 'utf8');
    const nameMatch = gradleText.match(/versionName\s*=\s*"([^"]+)"/);
    if (nameMatch) {
      const parsed = parseSemver(nameMatch[1]);
      if (parsed) candidates.push({ source: 'app/build.gradle.kts', semver: parsed });
    }
    const codeMatch = gradleText.match(/versionCode\s*=\s*(\d+)/);
    if (codeMatch) {
      currentVersionCode = Math.max(currentVersionCode, Number(codeMatch[1]));
    }
  }

  for (const tag of readGitTags(rootDir)) {
    const parsed = parseSemver(tag);
    if (parsed) {
      candidates.push({ source: `git-tag:${tag}`, semver: parsed });
    }
  }

  return { candidates, currentVersionCode };
}

export function computeNextPatchRelease(rootDir, extraTags = []) {
  const { candidates, currentVersionCode } = readRepoVersions(rootDir);

  for (const tag of extraTags) {
    const parsed = parseSemver(tag);
    if (parsed) candidates.push({ source: `extra-tag:${tag}`, semver: parsed });
  }

  let base = { major: 1, minor: 0, patch: 0 };
  let baseSource = 'default';

  for (const item of candidates) {
    if (baseSource === 'default' || compareSemver(item.semver, base) > 0) {
      base = item.semver;
      baseSource = item.source;
    }
  }

  const next = {
    major: base.major,
    minor: base.minor,
    patch: base.patch + 1,
  };
  const version = formatSemver(next);
  const tag = `v${version}`;
  const versionCode = computeVersionCode(next, currentVersionCode);

  return {
    previousVersion: formatSemver(base),
    previousSource: baseSource,
    version,
    tag,
    versionCode,
  };
}

export function applyVersionToWorkspace(rootDir, release) {
  const updatedFiles = [];

  // 1. package.json
  const pkgPath = path.join(rootDir, 'package.json');
  if (fs.existsSync(pkgPath)) {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    pkg.version = release.version;
    fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
    updatedFiles.push('package.json');
  }

  // 2. app/build.gradle.kts
  const gradlePath = path.join(rootDir, 'app/build.gradle.kts');
  if (fs.existsSync(gradlePath)) {
    let gradle = fs.readFileSync(gradlePath, 'utf8');
    gradle = gradle
      .replace(/versionCode\s*=\s*\d+/, `versionCode = ${release.versionCode}`)
      .replace(/versionName\s*=\s*"[^"]+"/, `versionName = "${release.version}"`);
    fs.writeFileSync(gradlePath, gradle, 'utf8');
    updatedFiles.push('app/build.gradle.kts');
  }

  // 3. app/src/main/java/com/rhythmtiles/app/AppVersion.kt
  const ktPath = path.join(rootDir, 'app/src/main/java/com/rhythmtiles/app/AppVersion.kt');
  if (fs.existsSync(ktPath)) {
    let kt = fs.readFileSync(ktPath, 'utf8');
    kt = kt
      .replace(/VERSION_NAME:\s*String\s*=\s*"[^"]+"/, `VERSION_NAME: String = "${release.version}"`)
      .replace(/VERSION_CODE:\s*Int\s*=\s*\d+/, `VERSION_CODE: Int = ${release.versionCode}`);
    fs.writeFileSync(ktPath, kt, 'utf8');
    updatedFiles.push('app/src/main/java/com/rhythmtiles/app/AppVersion.kt');
  }

  // 4. src/version.ts
  const tsPath = path.join(rootDir, 'src/version.ts');
  if (fs.existsSync(tsPath)) {
    const tsContent = `export const APP_VERSION = '${release.version}';\nexport const APP_VERSION_CODE = ${release.versionCode};\n`;
    fs.writeFileSync(tsPath, tsContent, 'utf8');
    updatedFiles.push('src/version.ts');
  }

  return updatedFiles;
}

function runSelfTest() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bump-version-test-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'app/src/main/java/com/rhythmtiles/app'), {
      recursive: true,
    });
    fs.mkdirSync(path.join(tmpDir, 'src'), { recursive: true });

    fs.writeFileSync(
      path.join(tmpDir, 'package.json'),
      JSON.stringify({ name: 'test-app', version: '1.0.2' }, null, 2),
    );
    fs.writeFileSync(
      path.join(tmpDir, 'app/build.gradle.kts'),
      'versionCode = 10002\nversionName = "1.0.2"\n',
    );
    fs.writeFileSync(
      path.join(tmpDir, 'app/src/main/java/com/rhythmtiles/app/AppVersion.kt'),
      'object AppVersion {\n  const val VERSION_NAME: String = "1.0.2"\n  const val VERSION_CODE: Int = 10002\n}\n',
    );
    fs.writeFileSync(
      path.join(tmpDir, 'src/version.ts'),
      "export const APP_VERSION = '1.0.2';\nexport const APP_VERSION_CODE = 10002;\n",
    );

    // Case 1: git tag is ahead of workspace files (e.g., v1.0.7 > 1.0.2) -> next must be 1.0.8
    const rel = computeNextPatchRelease(tmpDir, ['v1.0.1', 'v1.0.7', 'v1.0.4']);
    assert.equal(rel.previousVersion, '1.0.7');
    assert.equal(rel.version, '1.0.8');
    assert.equal(rel.tag, 'v1.0.8');
    assert.equal(rel.versionCode, 10008);

    // Case 2: workspace patching updates all 4 files cleanly
    const touched = applyVersionToWorkspace(tmpDir, rel);
    assert.equal(touched.length, 4);
    assert.match(fs.readFileSync(path.join(tmpDir, 'package.json'), 'utf8'), /"version": "1\.0\.8"/);
    assert.match(fs.readFileSync(path.join(tmpDir, 'app/build.gradle.kts'), 'utf8'), /versionCode = 10008/);
    assert.match(fs.readFileSync(path.join(tmpDir, 'app/build.gradle.kts'), 'utf8'), /versionName = "1\.0\.8"/);
    assert.match(
      fs.readFileSync(path.join(tmpDir, 'app/src/main/java/com/rhythmtiles/app/AppVersion.kt'), 'utf8'),
      /VERSION_NAME: String = "1\.0\.8"/,
    );
    assert.match(fs.readFileSync(path.join(tmpDir, 'src/version.ts'), 'utf8'), /APP_VERSION = '1\.0\.8'/);

    console.log('bump-version self-test PASSED:', JSON.stringify(rel));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--test')) {
    runSelfTest();
    return;
  }

  const rootIdx = args.indexOf('--root');
  const rootDir = rootIdx !== -1 && args[rootIdx + 1] ? path.resolve(args[rootIdx + 1]) : DEFAULT_ROOT;
  const shouldApply = args.includes('--apply');
  const ghOutIdx = args.indexOf('--github-output');
  const ghOutPath = ghOutIdx !== -1 ? args[ghOutIdx + 1] : process.env.GITHUB_OUTPUT;

  const release = computeNextPatchRelease(rootDir);
  let updatedFiles = [];
  if (shouldApply) {
    updatedFiles = applyVersionToWorkspace(rootDir, release);
  }

  if (ghOutPath && !args.includes('--dry-run')) {
    const lines = [
      `previous_version=${release.previousVersion}`,
      `version=${release.version}`,
      `tag=${release.tag}`,
      `version_code=${release.versionCode}`,
    ].join('\n');
    fs.appendFileSync(ghOutPath, `${lines}\n`, 'utf8');
  }

  console.log(
    JSON.stringify(
      {
        mode: shouldApply ? 'apply' : 'dry-run',
        ...release,
        updatedFiles,
      },
      null,
      2,
    ),
  );
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isDirectRun) {
  main();
}
