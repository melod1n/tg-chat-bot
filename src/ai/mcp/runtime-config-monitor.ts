import fs from "node:fs";
import path from "node:path";
import {Environment} from "../../common/environment.js";
import {toolsLogger} from "../tools/tool-logger.js";
import {refreshMcpTools} from "./mcp-registry.js";
import {refreshBuiltinMcpServer} from "./builtin-mcp-server.js";

const logger = toolsLogger.child("runtime-config-monitor");
const POLL_INTERVAL_MS = 5_000;

let watcher: fs.FSWatcher | undefined;
let pollTimer: NodeJS.Timeout | undefined;
let refreshPromise: Promise<void> | undefined;
let refreshPending = false;
let stopped = false;
let started = false;
let lastObservedMtimeMs: number | undefined;

function getEnvFileMtimeMs(): number | undefined {
    try {
        return fs.statSync(Environment.ENV_FILE_PATH).mtimeMs;
    } catch (error) {
        if (error instanceof Error && "code" in error && (error as {code?: string}).code === "ENOENT") {
            return undefined;
        }

        throw error;
    }
}

function clearWatcher(): void {
    if (!watcher) return;

    watcher.close();
    watcher = undefined;
}

function clearPolling(): void {
    if (!pollTimer) return;

    clearInterval(pollTimer);
    pollTimer = undefined;
}

async function applyRuntimeRefresh(): Promise<void> {
    Environment.reloadRuntimeConfigIfChanged();
    await refreshMcpTools();
    await refreshBuiltinMcpServer();
}

async function runRefreshQueue(): Promise<void> {
    while (!stopped && refreshPending) {
        refreshPending = false;

        try {
            await applyRuntimeRefresh();
            lastObservedMtimeMs = getEnvFileMtimeMs();
        } catch (error) {
            logger.error("refresh.failed", {
                error: error instanceof Error ? error.message : String(error),
            });
        }
    }
}

function scheduleRefresh(trigger: string): void {
    if (stopped) return;

    logger.debug("refresh.scheduled", {trigger});
    refreshPending = true;

    if (refreshPromise) return;

    refreshPromise = runRefreshQueue().finally(() => {
        refreshPromise = undefined;
        if (refreshPending && !stopped) {
            scheduleRefresh("queued");
        }
    });
}

function startPollingFallback(reason: string): void {
    clearWatcher();

    if (pollTimer) return;

    logger.warn("polling.enabled", {reason, intervalMs: POLL_INTERVAL_MS});
    lastObservedMtimeMs = getEnvFileMtimeMs();
    pollTimer = setInterval(() => {
        if (stopped) return;

        const currentMtimeMs = getEnvFileMtimeMs();
        if (currentMtimeMs !== lastObservedMtimeMs) {
            lastObservedMtimeMs = currentMtimeMs;
            scheduleRefresh("poll");
        }
    }, POLL_INTERVAL_MS);

    pollTimer.unref?.();
}

function startWatcher(): void {
    const watchDir = path.dirname(Environment.ENV_FILE_PATH);
    const watchFileName = path.basename(Environment.ENV_FILE_PATH);

    watcher = fs.watch(watchDir, {persistent: false}, (_eventType, filename) => {
        if (stopped) return;

        if (!filename || filename === watchFileName) {
            scheduleRefresh("watch");
        }
    });

    watcher.on("error", error => {
        if (stopped) return;

        logger.warn("watcher.failed", {
            error: error instanceof Error ? error.message : String(error),
        });
        startPollingFallback("watcher_error");
        scheduleRefresh("watcher_error");
    });

    watcher.unref?.();
    logger.info("watcher.enabled", {path: Environment.ENV_FILE_PATH});
}

export function startRuntimeConfigMonitor(): void {
    if (started) return;

    started = true;
    stopped = false;
    lastObservedMtimeMs = getEnvFileMtimeMs();

    try {
        startWatcher();
    } catch (error) {
        logger.warn("watcher.unavailable", {
            error: error instanceof Error ? error.message : String(error),
        });
        startPollingFallback("watcher_unavailable");
    }
}

export async function stopRuntimeConfigMonitor(): Promise<void> {
    started = false;
    stopped = true;

    clearWatcher();
    clearPolling();

    if (refreshPromise) {
        await refreshPromise.catch(() => undefined);
    }

    refreshPending = false;
}
