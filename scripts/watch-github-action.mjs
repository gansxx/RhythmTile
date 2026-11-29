#!/usr/bin/env node
/**
 * Cloud GitHub Actions Run Monitor.
 * Polls GET /repos/<owner>/<repo>/actions/runs?head_sha=<sha> until status == "completed".
 * On failure, inspects /actions/runs/<run_id>/jobs and /check-runs/<job_id>/annotations.
 *
 * Usage:
 *   node scripts/watch-github-action.mjs --remote <url> --sha <commit_sha> [--log .git/action-watch.log]
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);

export function parseGitHubRepo(remoteUrl) {
  if (!remoteUrl || typeof remoteUrl !== 'string') return null;
  const trimmed = remoteUrl.trim();
  // Match https://github.com/owner/repo(.git) or git@github.com:owner/repo(.git) or ssh://git@github.com/owner/repo
  const match = trimmed.match(/github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i);
  if (!match) return null;
  return { owner: match[1], repo: match[2] };
}

function createLogger(logPath) {
  return (line) => {
    const ts = new Date().toISOString();
    const formatted = `[${ts}] ${line}`;
    if (logPath) {
      fs.mkdirSync(path.dirname(logPath), { recursive: true });
      fs.appendFileSync(logPath, `${formatted}\n`, 'utf8');
    } else {
      console.log(formatted);
    }
  };
}

async function fetchJson(url, token) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'rhythm-tiles-action-watcher',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const resp = await fetch(url, { headers });
  if (!resp.ok) {
    const body = await resp.text().catch(() => '');
    throw new Error(`GitHub API ${resp.status} for ${url}: ${body.slice(0, 200)}`);
  }
  return resp.json();
}

export async function watchWorkflowRun({
  owner,
  repo,
  sha,
  apiBase = 'https://api.github.com',
  token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '',
  pollIntervalMs = 10000,
  maxAttempts = 90,
  logPath = null,
}) {
  const log = createLogger(logPath);
  const base = apiBase.replace(/\/+$/, '');
  const runsUrl = `${base}/repos/${owner}/${repo}/actions/runs?head_sha=${encodeURIComponent(sha)}`;

  log(`Started watching GitHub Actions for ${owner}/${repo} @ ${sha.slice(0, 8)}`);

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const data = await fetchJson(runsUrl, token);
      const runs = Array.isArray(data.workflow_runs) ? data.workflow_runs : [];

      if (runs.length === 0) {
        log(`Attempt ${attempt}/${maxAttempts}: waiting for workflow run to appear...`);
      } else {
        const latest = runs[0];
        log(
          `Run #${latest.id} (${latest.name || 'workflow'}): status=${latest.status}, conclusion=${latest.conclusion ?? 'pending'} (${latest.html_url || ''})`,
        );

        if (latest.status === 'completed') {
          if (latest.conclusion === 'success') {
            log(`SUCCESS: GitHub Action run #${latest.id} passed cleanly.`);
            return { ok: true, run: latest, failedSteps: [], annotations: [] };
          }

          // Inspect failing jobs & check-run annotations per skill guidelines
          log(`FAILURE: Run #${latest.id} concluded with "${latest.conclusion}". Inspecting jobs & annotations...`);
          const jobsData = await fetchJson(
            `${base}/repos/${owner}/${repo}/actions/runs/${latest.id}/jobs`,
            token,
          );
          const jobs = Array.isArray(jobsData.jobs) ? jobsData.jobs : [];
          const failedSteps = [];
          const annotations = [];

          for (const job of jobs) {
            if (job.conclusion && job.conclusion !== 'success' && job.conclusion !== 'skipped') {
              const badSteps = (job.steps || []).filter(
                (s) => s.conclusion && s.conclusion !== 'success' && s.conclusion !== 'skipped',
              );
              for (const st of badSteps) {
                const detail = `Job "${job.name}" failed at step "${st.name}" (${st.conclusion})`;
                failedSteps.push(detail);
                log(`  [FAILED STEP] ${detail}`);
              }

              try {
                const annList = await fetchJson(
                  `${base}/repos/${owner}/${repo}/check-runs/${job.id}/annotations`,
                  token,
                );
                if (Array.isArray(annList)) {
                  for (const ann of annList) {
                    const msg = `${ann.annotation_level || 'notice'}: ${ann.title || ''} ${ann.message || ''}`.trim();
                    annotations.push(msg);
                    log(`  [ANNOTATION] ${msg}`);
                  }
                }
              } catch (annErr) {
                log(`  [ANNOTATION LOOKUP SKIPPED] ${annErr.message}`);
              }
            }
          }

          return { ok: false, run: latest, failedSteps, annotations };
        }
      }
    } catch (err) {
      log(`Attempt ${attempt}/${maxAttempts} error: ${err.message}`);
    }

    if (attempt < maxAttempts) {
      await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
    }
  }

  log(`TIMEOUT: Workflow run for ${sha.slice(0, 8)} did not complete within ${maxAttempts} polls.`);
  return { ok: false, timeout: true, failedSteps: [], annotations: [] };
}

function parseCliArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--') && i + 1 < argv.length) {
      out[a.slice(2)] = argv[i + 1];
      i++;
    }
  }
  return out;
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  const remoteUrl = args.remote || '';
  const sha = args.sha || '';
  const logPath = args.log ? path.resolve(args.log) : null;
  const apiBase = args['api-base'] || process.env.GITHUB_API_BASE || 'https://api.github.com';
  const pollMs = Number(args['poll-ms'] || 10000);
  const maxAttempts = Number(args['max-attempts'] || 90);

  const parsed = parseGitHubRepo(remoteUrl);
  if (!parsed || !sha) {
    const log = createLogger(logPath);
    log(`Watcher skipped: invalid GitHub remote ("${remoteUrl}") or missing sha ("${sha}").`);
    process.exit(0);
  }

  // Brief initial delay so GitHub registers the push event before first poll
  const initialDelayMs = Number(args['initial-delay-ms'] ?? 4000);
  if (initialDelayMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, initialDelayMs));
  }

  const res = await watchWorkflowRun({
    owner: parsed.owner,
    repo: parsed.repo,
    sha,
    apiBase,
    pollIntervalMs: pollMs,
    maxAttempts,
    logPath,
  });

  process.exit(res.ok ? 0 : 1);
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isDirectRun) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
