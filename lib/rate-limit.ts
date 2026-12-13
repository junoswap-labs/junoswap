// ponytail: in-memory fixed window, so each server instance counts on its own and the count
// resets on cold start. Move to a shared store (Upstash/Vercel KV) if abuse gets past it.
export function createRateLimiter(limit: number, windowMs: number) {
    const hits = new Map<string, { count: number; resetAt: number }>()

    return function allow(key: string, now = Date.now()): boolean {
        if (hits.size > 10_000) {
            for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k)
        }
        const entry = hits.get(key)
        if (!entry || entry.resetAt <= now) {
            hits.set(key, { count: 1, resetAt: now + windowMs })
            return true
        }
        entry.count++
        return entry.count <= limit
    }
}
