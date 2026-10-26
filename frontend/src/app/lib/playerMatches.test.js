import test, {afterEach} from "node:test";
import assert from "node:assert/strict";
import {getCachedPlayerMatches, loadPlayerMatches} from "./playerMatches.js";
import {readCache} from "../../lib/cache.js";

const originalFetch = globalThis.fetch;
afterEach(() => {
    globalThis.fetch = originalFetch;
    delete globalThis.window;
});

test("deduplicates overlapping requests for a player's all-surface history", async () => {
    let calls = 0;
    let release;
    globalThis.fetch = async (url) => {
        calls++;
        assert.match(url, /getPlayerMatches\/Dedup%20Player$/);
        await new Promise((resolve) => { release = resolve; });
        return {ok: true, json: async () => ({matches: [{match_id: "one", surface: "Hard"}]})};
    };
    const first = loadPlayerMatches("Dedup Player");
    const second = loadPlayerMatches(" Dedup   Player ");
    release();
    assert.deepEqual(await first, await second);
    assert.equal(calls, 1);
});

test("reuses successful results even when persistent storage is unavailable", async () => {
    let calls = 0;
    globalThis.window = {get localStorage() { throw new Error("Storage blocked"); }};
    globalThis.fetch = async () => {
        calls++;
        return {ok: true, json: async () => ({matches: [{match_id: "memory"}]})};
    };
    assert.equal(readCache("blocked"), null);
    await loadPlayerMatches("Memory Player");
    await loadPlayerMatches("Memory Player");
    assert.equal(calls, 1);
    assert.equal(getCachedPlayerMatches("Memory Player").fresh, true);
});

test("retries a rejected request instead of retaining a rejected promise", async () => {
    let calls = 0;
    globalThis.fetch = async () => {
        calls++;
        if (calls === 1) return {ok: false, status: 503};
        return {ok: true, json: async () => ({matches: []})};
    };
    await assert.rejects(loadPlayerMatches("Retry Player"), /Could not load matches/);
    assert.deepEqual(await loadPlayerMatches("Retry Player"), []);
    assert.equal(calls, 2);
});

test("does not replace cached matches with a malformed API response", async () => {
    globalThis.fetch = async () => ({ok: true, json: async () => ({detail: "Unexpected response"})});
    await assert.rejects(loadPlayerMatches("Malformed Player"), /Could not load matches/);
    assert.equal(getCachedPlayerMatches("Malformed Player"), null);
});

test("a fresh persistent cache avoids a network request", async () => {
    globalThis.window = {localStorage: {getItem: () => JSON.stringify({savedAt: Date.now(), data: [{match_id: "cached"}]})}};
    globalThis.fetch = async () => { throw new Error("Should use cache"); };
    assert.deepEqual(await loadPlayerMatches("Cached Player"), [{match_id: "cached"}]);
});
