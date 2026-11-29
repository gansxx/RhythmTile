import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { computeNextPatchRelease } from './bump-version.mjs';
import { parseGitHubRepo, watchWorkflowRun } from './watch-github-action.mjs';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');

test('CI Test 1: Auto-patch version script bumps patch +1 and keeps Gradle/Workflow versions aligned', () => {
  const dry = computeNextPatchRelease(REPO_ROOT);
  assert.match(dry.version, /^\d+\.\d+\.\d+$/);
  assert.equal(dry.tag, `v${dry.version}`);
  assert.ok(dry.versionCode >= 10001, `Expected versionCode >= 10001, got ${dry.versionCode}`);

  // Run built-in --test self verification via CLI
  const selfTest = spawnSync('node', ['scripts/bump-version.mjs', '--test'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  });
  assert.equal(selfTest.status, 0, selfTest.stderr || selfTest.stdout);

  // Cross-check workflow parameters match app/build.gradle.kts & github-action-android skill rules
  const workflow = fs.readFileSync(
    path.join(REPO_ROOT, '.github/workflows/android-auto-release.yml'),
    'utf8',
  );
  const appGradle = fs.readFileSync(path.join(REPO_ROOT, 'app/build.gradle.kts'), 'utf8');

  // compileSdk & buildToolsVersion alignment
  assert.match(appGradle, /compileSdk\s*=\s*36/);
  assert.match(appGradle, /buildToolsVersion\s*=\s*"36\.0\.0"/);
  assert.match(workflow, /"platforms;android-36"/);
  assert.match(workflow, /"build-tools;36\.0\.0"/);

  // Skill rules: no android-actions/setup-android@v3, dual JDK via setup-java@v5, gradle v4, fetch-depth 0, contents: write, concurrency
  assert.doesNotMatch(workflow, /android-actions\/setup-android/);
  assert.match(workflow, /actions\/setup-java@v5/);
  assert.match(workflow, /java-version:\s*"17"/);
  assert.match(workflow, /java-version:\s*"21"/);
  assert.match(workflow, /gradle\/actions\/setup-gradle@v4/);
  assert.match(workflow, /fetch-depth:\s*0/);
  assert.match(workflow, /contents:\s*write/);
  assert.match(workflow, /cancel-in-progress:\s*false/);
  // Signed & unsigned APK fallback guard
  assert.match(workflow, /app-release\.apk/);
  assert.match(workflow, /app-release-unsigned\.apk/);
  // Must tag GITHUB_SHA and never push a bump commit back to main
  assert.match(workflow, /git tag -a "\$TAG" .* "\$GITHUB_SHA"/);
  assert.doesNotMatch(workflow, /git push origin main/);
});

test('CI Test 2: Cloud Action watcher parses remotes and monitors both success and failure (with jobs & annotations)', async () => {
  assert.deepEqual(parseGitHubRepo('https://github.com/octocat/rhythm-tiles.git'), {
    owner: 'octocat',
    repo: 'rhythm-tiles',
  });
  assert.deepEqual(parseGitHubRepo('git@github.com:octocat/rhythm-tiles.git'), {
    owner: 'octocat',
    repo: 'rhythm-tiles',
  });

  // Spin up local mock GitHub REST API server
  let pollCount = 0;
  const server = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (req.url?.includes('head_sha=sha_ok')) {
      pollCount++;
      const status = pollCount >= 2 ? 'completed' : 'in_progress';
      res.end(
        JSON.stringify({
          workflow_runs: [
            {
              id: 7001,
              name: 'Android Auto Patch Release',
              status,
              conclusion: status === 'completed' ? 'success' : null,
              html_url: 'https://github.com/octocat/rhythm-tiles/actions/runs/7001',
            },
          ],
        }),
      );
      return;
    }

    if (req.url?.includes('head_sha=sha_fail')) {
      res.end(
        JSON.stringify({
          workflow_runs: [
            {
              id: 7002,
              name: 'Android Auto Patch Release',
              status: 'completed',
              conclusion: 'failure',
              html_url: 'https://github.com/octocat/rhythm-tiles/actions/runs/7002',
            },
          ],
        }),
      );
      return;
    }

    if (req.url?.includes('/actions/runs/7002/jobs')) {
      res.end(
        JSON.stringify({
          jobs: [
            {
              id: 9901,
              name: 'Build, Test & Auto-Patch Release',
              conclusion: 'failure',
              steps: [
                { name: 'Setup JDK 21', conclusion: 'success' },
                { name: 'Run Android Unit Tests & Build Debug/Release APKs', conclusion: 'failure' },
              ],
            },
          ],
        }),
      );
      return;
    }

    if (req.url?.includes('/check-runs/9901/annotations')) {
      res.end(
        JSON.stringify([
          {
            annotation_level: 'failure',
            title: 'Gradle Error',
            message: 'Missing compileSdk 36',
          },
        ]),
      );
      return;
    }

    res.statusCode = 404;
    res.end(JSON.stringify({ message: 'Not found' }));
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const apiBase = `http://127.0.0.1:${port}`;
  const tmpLog = path.join(os.tmpdir(), `action-watch-${Date.now()}.log`);

  try {
    // 1) Polling queued/in_progress -> completed/success
    const okRes = await watchWorkflowRun({
      owner: 'octocat',
      repo: 'rhythm-tiles',
      sha: 'sha_ok',
      apiBase,
      pollIntervalMs: 25,
      maxAttempts: 5,
      logPath: tmpLog,
    });
    assert.equal(okRes.ok, true);
    assert.equal(pollCount, 2);

    // 2) Polling completed/failure -> inspects /jobs and /check-runs/<id>/annotations
    const failRes = await watchWorkflowRun({
      owner: 'octocat',
      repo: 'rhythm-tiles',
      sha: 'sha_fail',
      apiBase,
      pollIntervalMs: 25,
      maxAttempts: 5,
      logPath: tmpLog,
    });
    assert.equal(failRes.ok, false);
    assert.equal(failRes.failedSteps.length, 1);
    assert.match(failRes.failedSteps[0], /Run Android Unit Tests/);
    assert.equal(failRes.annotations.length, 1);
    assert.match(failRes.annotations[0], /Missing compileSdk 36/);

    const logContent = fs.readFileSync(tmpLog, 'utf8');
    assert.match(logContent, /SUCCESS: GitHub Action run #7001/);
    assert.match(logContent, /\[FAILED STEP\]/);
    assert.match(logContent, /\[ANNOTATION\]/);
  } finally {
    server.close();
    if (fs.existsSync(tmpLog)) fs.unlinkSync(tmpLog);
  }
});

test('CI Test 3: .githooks/pre-push spawns detached watcher without blocking push', async () => {
  const server = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        workflow_runs: [
          {
            id: 8801,
            name: 'Android Auto Patch Release',
            status: 'completed',
            conclusion: 'success',
            html_url: 'https://github.com/octocat/rhythm-tiles/actions/runs/8801',
          },
        ],
      }),
    );
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    const startMs = Date.now();
    const hookRun = spawnSync(
      'bash',
      ['.githooks/pre-push', 'origin', 'https://github.com/octocat/rhythm-tiles.git'],
      {
        cwd: REPO_ROOT,
        input: 'refs/heads/main 1111111111111111111111111111111111111111 refs/heads/main 0000000000000000000000000000000000000000\n',
        encoding: 'utf8',
        env: {
          ...process.env,
          GITHUB_API_BASE: `http://127.0.0.1:${port}`,
          ACTION_WATCH_DELAY_MS: '50',
          ACTION_WATCH_POLL_MS: '50',
          ACTION_WATCH_MAX_ATTEMPTS: '3',
        },
      },
    );
    const elapsedMs = Date.now() - startMs;

    assert.equal(hookRun.status, 0, hookRun.stderr);
    assert.ok(elapsedMs < 2000, `pre-push hook must not block; took ${elapsedMs}ms`);

    // Give detached background watcher 350ms to finish polling our mock server
    await new Promise((resolve) => setTimeout(resolve, 350));
    const logPath = path.join(REPO_ROOT, '.git/action-watch.log');
    assert.ok(fs.existsSync(logPath), '.git/action-watch.log should be written by hook + watcher');
    const logText = fs.readFileSync(logPath, 'utf8');
    assert.match(logText, /\[pre-push\] Queued cloud Action monitor/);
    assert.match(logText, /SUCCESS: GitHub Action run #8801/);
  } finally {
    server.close();
  }
});
