# Reliable player search and replay default

The player list is fast, but match requests start only after View. The simulator has no match-loading/error UI, accepts late responses from previous searches, and clears selected match IDs whenever cached metadata is refreshed. Each single-match change also explicitly disables replay. These explain an empty selection after waiting; no automatic navigation to `/` exists in this flow.

Use the existing Next.js/React/FastAPI stack and visual style. Keep player search available, prefetch match metadata when a player is chosen, reuse one all-surfaces match list per player, and filter surfaces locally. This avoids loading every player's history before allowing search. Show explicit loading, empty, and recoverable error states beside the match picker. Preserve selected matches across background refreshes and ignore responses belonging to an old player or an abandoned view. A single selected match opens point replay immediately; multiple selected matches retain the aggregate serve map.

Alternatives considered: blocking all search until every history loads delays every visitor and transfers unused data; loading only after View leaves the avoidable wait intact. Prefetching selected players is the implementation choice because it overlaps loading with surface selection and reuses existing cache behavior.

Scope: both simulator modes and shared match metadata loading on Progress. Keep bulk point chunking, empty-player cache protection, existing analytics work, and API contracts. Parallelize the backend's two independent indexed player-slot queries using the existing bounded pool. No database migration, deployment, new feature page, or raw point-history preload.

Success: a delayed request shows progress rather than a false empty result; failures can retry without choosing the player again; background refresh and stale responses never clear the current selection; fresh cached histories need no repeat request; single-match selection renders replay first. Cover these cases with regression tests and verify the production build.

Authorization: the user explicitly requested planning followed by execution. Proceed without a separate approval checkpoint.
