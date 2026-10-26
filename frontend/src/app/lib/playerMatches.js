import {API_BASE} from "../../lib/api.js";
import {MATCHES_TTL_MS, matchesCacheKey, readCache, writeCache} from "../../lib/cache.js";

const pending = new Map();
const memory = new Map();
const normalizeName = (name) => String(name || "").trim().replace(/\s+/g, " ");

export function getCachedPlayerMatches(playerName) {
    const name = normalizeName(playerName);
    const stored = readCache(matchesCacheKey(name), MATCHES_TTL_MS);
    const cached = Array.isArray(stored?.data) ? stored : null;
    if (cached?.fresh) return cached;
    const entry = memory.get(name);
    if (entry) {
        const result = {data: entry.data, fresh: Date.now() - entry.savedAt < MATCHES_TTL_MS};
        if (result.fresh || !cached) return result;
    }
    return cached;
}

/** Fetch metadata only; reuse it across surfaces and share overlapping requests. */
export function loadPlayerMatches(playerName) {
    const name = normalizeName(playerName);
    if (!name) return Promise.resolve([]);
    const cached = getCachedPlayerMatches(name);
    if (cached?.fresh) return Promise.resolve(cached.data);
    if (pending.has(name)) return pending.get(name);

    const request = (async () => {
        try {
            const response = await fetch(`${API_BASE}/getPlayerMatches/${encodeURIComponent(name)}`, {
                signal: AbortSignal.timeout(30000),
            });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const data = await response.json();
            if (!Array.isArray(data?.matches)) throw new Error("Invalid match response");
            memory.set(name, {data: data.matches, savedAt: Date.now()});
            writeCache(matchesCacheKey(name), data.matches);
            return data.matches;
        } catch (error) {
            throw new Error(error.name === "TimeoutError"
                ? "Could not load matches. The request timed out. Please retry."
                : "Could not load matches. Please retry.", {cause: error});
        } finally {
            pending.delete(name);
        }
    })();
    pending.set(name, request);
    return request;
}
