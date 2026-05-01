const STATUS_CHANGE_INTERVAL_MS = 10000;

export function shouldRenderStreamStatus(params: {
    current: string;
    rendered: string;
    lastRenderedAt: number;
    now?: number;
    force?: boolean;
}): boolean {
    const now = params.now ?? Date.now();
    if (params.current === params.rendered) return false;
    if (params.force) return true;
    if (!params.current) return true;
    if (!params.rendered) return true;
    return now - params.lastRenderedAt >= STATUS_CHANGE_INTERVAL_MS;
}
