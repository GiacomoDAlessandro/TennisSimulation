"use client";

import {useEffect} from "react";
import {API_BASE} from "../../lib/api";

export default function BackendWarmup() {
    useEffect(() => {
        // Wake the API even when the visitor opens a cached homepage first.
        // This request is best-effort and must never block the page.
        fetch(`${API_BASE}/`, {cache: "no-store"}).catch(() => {});
    }, []);

    return null;
}
