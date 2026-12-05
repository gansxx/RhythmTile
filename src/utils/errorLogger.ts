import { APP_VERSION } from '../version';

export type ErrorLogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface ErrorLogEntry {
  id: string;
  timestamp: number;
  level: ErrorLogLevel;
  source: string;
  message: string;
  detail?: string;
  code?: string;
}

const ERROR_LOGS_KEY = 'rhythm_tiles_error_logs_v1';
const LOG_LEVEL_KEY = 'rhythm_tiles_log_level_v1';
const MAX_ERROR_LOGS = 200;

const LOG_LEVEL_PRIORITY: Record<ErrorLogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

let memoryLogs: ErrorLogEntry[] | null = null;
let memoryLogLevel: ErrorLogLevel | null = null;
const listeners = new Set<() => void>();
let hooksInstalled = false;

export function getLogLevel(): ErrorLogLevel {
  if (memoryLogLevel) return memoryLogLevel;
  const storage = safeStorage();
  if (storage) {
    try {
      const raw = storage.getItem(LOG_LEVEL_KEY);
      if (raw === 'debug' || raw === 'info' || raw === 'warn' || raw === 'error') {
        memoryLogLevel = raw;
        return raw;
      }
    } catch {
      // Ignore storage read errors
    }
  }
  memoryLogLevel = 'info';
  return memoryLogLevel;
}

export function setLogLevel(level: ErrorLogLevel): void {
  memoryLogLevel = level;
  const storage = safeStorage();
  if (storage) {
    try {
      storage.setItem(LOG_LEVEL_KEY, level);
    } catch {
      // Ignore storage write errors
    }
  }
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // Ignore subscriber errors
    }
  }
}

export function redactSensitiveText(input: string): string {
  if (!input) return '';
  return input
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_GEMINI_KEY]')
    .replace(/\bsk-[A-Za-z0-9_-]{16,}/g, '[REDACTED_API_KEY]')
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]{12,}/gi, '$1[REDACTED_TOKEN]')
    .replace(
      /(x-(?:goog|user-gemini|openai)-api-key\s*[:=]\s*["']?)[^\s"',}]+/gi,
      '$1[REDACTED_HEADER_KEY]',
    );
}

function safeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore storage unavailability
  }
  return null;
}

function readPersistedLogs(): ErrorLogEntry[] {
  if (memoryLogs) return memoryLogs;
  const storage = safeStorage();
  if (!storage) {
    memoryLogs = [];
    return memoryLogs;
  }
  try {
    const raw = storage.getItem(ERROR_LOGS_KEY);
    if (!raw) {
      memoryLogs = [];
      return memoryLogs;
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      memoryLogs = [];
      return memoryLogs;
    }
    memoryLogs = parsed
      .filter((item): item is ErrorLogEntry => Boolean(item && typeof item === 'object'))
      .slice(0, MAX_ERROR_LOGS);
    return memoryLogs;
  } catch {
    memoryLogs = [];
    return memoryLogs;
  }
}

function persistLogs(logs: ErrorLogEntry[]): void {
  memoryLogs = logs.slice(0, MAX_ERROR_LOGS);
  const storage = safeStorage();
  if (storage) {
    try {
      storage.setItem(ERROR_LOGS_KEY, JSON.stringify(memoryLogs));
    } catch {
      // Ignore quota errors
    }
  }
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // Ignore subscriber errors
    }
  }
}

function normalizeErrorInput(
  errOrMsg: unknown,
  explicitDetail?: string,
): { message: string; detail?: string; code?: string } {
  if (errOrMsg instanceof Error) {
    const msg = redactSensitiveText(errOrMsg.message || errOrMsg.name || '未知错误').slice(0, 400);
    const rawDetail = explicitDetail ?? errOrMsg.stack;
    const detail = rawDetail ? redactSensitiveText(String(rawDetail)).slice(0, 1800) : undefined;
    const maybeCode = (errOrMsg as { code?: unknown }).code;
    return {
      message: msg,
      detail,
      code: typeof maybeCode === 'string' ? maybeCode.slice(0, 64) : undefined,
    };
  }
  const msg = redactSensitiveText(
    typeof errOrMsg === 'string' ? errOrMsg : JSON.stringify(errOrMsg ?? '未知错误'),
  ).slice(0, 400);
  const detail = explicitDetail
    ? redactSensitiveText(String(explicitDetail)).slice(0, 1800)
    : undefined;
  return { message: msg, detail };
}

export function appendLogEntry(
  level: ErrorLogLevel,
  source: string,
  errOrMsg: unknown,
  extra?: { detail?: string; code?: string },
): ErrorLogEntry {
  const norm = normalizeErrorInput(errOrMsg, extra?.detail);
  const entry: ErrorLogEntry = {
    id: `log-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    timestamp: Date.now(),
    level,
    source: source.slice(0, 64) || 'app',
    message: norm.message,
    detail: norm.detail,
    code: extra?.code ?? norm.code,
  };
  if (LOG_LEVEL_PRIORITY[level] < LOG_LEVEL_PRIORITY[getLogLevel()]) {
    return entry;
  }
  const next = [entry, ...readPersistedLogs()].slice(0, MAX_ERROR_LOGS);
  persistLogs(next);
  return entry;
}

export function logAppError(
  source: string,
  errOrMsg: unknown,
  extra?: { detail?: string; code?: string },
): ErrorLogEntry {
  return appendLogEntry('error', source, errOrMsg, extra);
}

export function logAppWarn(
  source: string,
  errOrMsg: unknown,
  extra?: { detail?: string; code?: string },
): ErrorLogEntry {
  return appendLogEntry('warn', source, errOrMsg, extra);
}

export function logAppInfo(
  source: string,
  errOrMsg: unknown,
  extra?: { detail?: string; code?: string },
): ErrorLogEntry {
  return appendLogEntry('info', source, errOrMsg, extra);
}

export function logAppDebug(
  source: string,
  errOrMsg: unknown,
  extra?: { detail?: string; code?: string },
): ErrorLogEntry {
  return appendLogEntry('debug', source, errOrMsg, extra);
}

export function getErrorLogs(): ErrorLogEntry[] {
  return [...readPersistedLogs()];
}

export function clearErrorLogs(): void {
  persistLogs([]);
}

export function subscribeErrorLogs(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function formatErrorLogsAsText(meta: Record<string, unknown> = {}): string {
  const logs = readPersistedLogs();
  const lines = [
    `=== RhythmTile 音律黑块 诊断错误日志 ===`,
    `App Version: v${APP_VERSION}`,
    `Exported At: ${new Date().toISOString()}`,
    `Total Entries: ${logs.length}`,
    ...Object.entries(meta).map(([k, v]) => `${k}: ${String(v)}`),
    `========================================`,
    '',
  ];
  for (const item of logs) {
    const timeStr = new Date(item.timestamp).toISOString();
    lines.push(
      `[${timeStr}] [${item.level.toUpperCase()}] [${item.source}]${item.code ? ` (${item.code})` : ''} ${item.message}`,
    );
    if (item.detail) {
      lines.push(`  Detail: ${item.detail.replace(/\n/g, '\n  ')}`);
    }
  }
  if (logs.length === 0) {
    lines.push('(当前无报错记录)');
  }
  return lines.join('\n');
}

export function formatErrorLogsAsJson(meta: Record<string, unknown> = {}): string {
  return JSON.stringify(
    {
      appVersion: APP_VERSION,
      exportedAt: new Date().toISOString(),
      meta,
      logs: readPersistedLogs(),
    },
    null,
    2,
  );
}

export function installGlobalErrorHooks(): void {
  if (hooksInstalled || typeof window === 'undefined') return;
  hooksInstalled = true;

  window.addEventListener('error', (event) => {
    const detail = event.filename
      ? `${event.filename}:${event.lineno}:${event.colno}${event.error?.stack ? `\n${event.error.stack}` : ''}`
      : event.error?.stack;
    logAppError('window.error', event.error ?? event.message ?? 'Uncaught window error', {
      detail,
      code: 'UNCAUGHT_ERROR',
    });
  });

  window.addEventListener('unhandledrejection', (event) => {
    logAppError('unhandledrejection', event.reason ?? 'Unhandled Promise rejection', {
      code: 'UNHANDLED_REJECTION',
    });
  });
}
