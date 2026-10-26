"use client";

import {useCallback, useEffect, useMemo, useState} from "react";
import {getCachedPlayerMatches, loadPlayerMatches} from "../../lib/playerMatches";

const EMPTY_MATCHES = [];

export function usePlayerMatches(name, surface, enabled) {
    const [attempt, setAttempt] = useState(0);
    const [result, setResult] = useState(null);
    const request = useMemo(() => ({name, enabled, attempt}), [name, enabled, attempt]);
    const retry = useCallback(() => setAttempt((value) => value + 1), []);

    useEffect(() => {
        if (!enabled || !name) return;
        let cancelled = false;
        loadPlayerMatches(name).then(
            (matches) => {
                if (!cancelled) setResult({request, matches, error: null});
            },
            (error) => {
                if (!cancelled) setResult({request, matches: getCachedPlayerMatches(name)?.data ?? EMPTY_MATCHES, error: error.message});
            },
        );
        return () => { cancelled = true; };
    }, [name, enabled, request]);

    const current = result?.request === request;
    const allMatches = !enabled ? EMPTY_MATCHES : current
        ? result.matches
        : getCachedPlayerMatches(name)?.data ?? EMPTY_MATCHES;
    const matches = useMemo(() => {
        if (!surface) return allMatches;
        return allMatches.filter((match) => String(match.surface).toLowerCase() === surface.toLowerCase());
    }, [allMatches, surface]);

    return {
        matches,
        loading: Boolean(enabled && name && !current),
        error: enabled && current ? result.error : null,
        retry,
    };
}
