"use client";
import Header from "../components/header";
import TennisCourt from "../components/TennisCourt";
import PointReplay from "../components/PointReplay";
import MatchAnalytics from "../components/MatchAnalytics";
import {useState, useEffect, useMemo, useRef, useCallback} from "react";
import OnePlayerBox from "../components/onePlayerBox";
import TwoPlayerBox from "../components/TwoPlayerBox";
import { API_BASE } from "../../lib/api";
import { flattenServesFromPoints } from "../lib/serveStats";
import {loadPlayerMatches} from "../lib/playerMatches";
import {usePlayerMatches} from "./hooks/usePlayerMatches";
import {
    PLAYERS_CACHE_KEY,
    PLAYERS_TTL_MS,
    readCache,
    writeCache,
} from "../../lib/cache";
import {chunkIds, fetchServesChunk} from "../lib/fetchBulkServes";
import {STAGE_H, STAGE_W} from "../lib/courtConstants";
import {CaretDownIcon} from "@phosphor-icons/react";
import {
    Combobox,
    ComboboxContent,
    ComboboxEmpty,
    ComboboxInput,
    ComboboxItem,
    ComboboxList
} from "../../components/ui/combobox";

function formatMatchDisplay(match, viewerName) {
    const tournament =
        (match.tournament && String(match.tournament).trim()) || "Unknown tournament";
    const round = (match.round && String(match.round).trim()) || "";
    const p1 = match.player1;
    const p2 = match.player2;
    let opponent = null;
    if (p1 === viewerName) opponent = p2;
    else if (p2 === viewerName) opponent = p1;
    else opponent = p1 || p2;
    const head = [tournament, round].filter(Boolean).join(" ");
    return `${head} vs. ${opponent ?? "Unknown"}`;
}

function getTennisAbstractPlayerUrl(playerName) {
    const slug = String(playerName || "")
        .trim()
        .replace(/[\s-]+/g, "");
    return `https://www.tennisabstract.com/cgi-bin/player.cgi?p=${encodeURIComponent(slug)}`;
}

function buildMatchOptions(matches, viewerName) {
    if (!Array.isArray(matches)) return [];
    return matches.map((match) => ({
        label: formatMatchDisplay(match, viewerName),
        value: String(match.match_id),
    }));
}

const POINT_TYPE_OPTIONS = [
    {label: "Serve", value: "serve"},
    {label: "Return (coming soon)", value: "return"},
];

const SERVE_OUTCOME_OPTIONS = [
    {label: "All serves", value: "all"},
    {label: "Ace", value: "Ace"},
    {label: "Unreturnable", value: "Unreturnable"},
    {label: "In play", value: "in_play"},
    {label: "Fault / error", value: "fault"},
];

const PRESSURE_OPTIONS = [
    {label: "All points", value: "all"},
    {label: "Pressure points only", value: "pressure_only"},
    {label: "Non-pressure only", value: "non_pressure"},
];

const POINT_RESULT_OPTIONS = [
    {label: "Won or lost", value: "all"},
    {label: "Won the point", value: "won"},
    {label: "Lost the point", value: "lost"},
];

const VIEW_MODE_OPTIONS = [
    {label: "Scatter", value: "scatter"},
    {label: "Heatmap", value: "heatmap"},
];

function SelectionCombobox({
    items,
    value,
    onValueChange,
    placeholder,
    className = "w-full min-w-0",
    emptyText,
    comboKey,
}) {
    return (
        <Combobox key={comboKey} items={items} value={value} onValueChange={onValueChange}>
            <ComboboxInput placeholder={placeholder} className={className}/>
            <ComboboxContent>
                {emptyText ? <ComboboxEmpty>{emptyText}</ComboboxEmpty> : null}
                <ComboboxList>
                    {(item) => (
                        <ComboboxItem key={item.value} value={item}>
                            {item.label}
                        </ComboboxItem>
                    )}
                </ComboboxList>
            </ComboboxContent>
        </Combobox>
    );
}

function MatchMultiSelect({
    items,
    selectedIds,
    onChange,
    placeholder = "Select matches",
    emptyText = "No matches found on this surface",
    className = "w-full min-w-0",
    disabled = false,
}) {
    const [open, setOpen] = useState(false);
    const rootRef = useRef(null);

    useEffect(() => {
        if (!open) return;
        const onPointerDown = (e) => {
            if (!rootRef.current?.contains(e.target)) {
                setOpen(false);
            }
        };
        document.addEventListener("pointerdown", onPointerDown);
        return () => document.removeEventListener("pointerdown", onPointerDown);
    }, [open]);

    const displayLabel = useMemo(() => {
        if (!selectedIds.length) return "";
        if (selectedIds.length === 1) {
            return items.find((item) => item.value === selectedIds[0])?.label ?? "1 match";
        }
        return `${selectedIds.length} matches selected`;
    }, [items, selectedIds]);

    const allSelected = items.length > 0 && selectedIds.length === items.length;

    const toggleId = (id) => {
        onChange(
            selectedIds.includes(id)
                ? selectedIds.filter((x) => x !== id)
                : [...selectedIds, id]
        );
    };

    return (
        <div ref={rootRef} className={`relative ${className}`.trim()}>
            <button
                type="button"
                disabled={disabled}
                onClick={() => setOpen((prev) => !prev)}
                className="flex h-9 w-full items-center justify-between gap-2 rounded-md border border-zinc-200 bg-white px-3 text-left text-sm text-zinc-900 shadow-xs transition-colors hover:bg-zinc-50 disabled:cursor-wait disabled:opacity-60"
                aria-haspopup="listbox"
                aria-expanded={open}
            >
                <span className={displayLabel ? "truncate" : "truncate text-zinc-500"}>
                    {displayLabel || placeholder}
                </span>
                <CaretDownIcon className="size-4 shrink-0 text-zinc-500"/>
            </button>

            {open && (
                <div className="absolute z-50 mt-1 w-full overflow-hidden rounded-md border border-zinc-200 bg-white shadow-md">
                    <div className="flex items-center justify-between border-b border-zinc-100 px-3 py-2">
                        <span className="text-xs text-zinc-500">
                            {selectedIds.length} of {items.length} selected
                        </span>
                        {items.length > 0 ? (
                            <button
                                type="button"
                                className="text-xs font-medium text-zinc-700 hover:text-zinc-900"
                                onClick={() =>
                                    onChange(allSelected ? [] : items.map((item) => item.value))
                                }
                            >
                                {allSelected ? "Clear all" : "Select all"}
                            </button>
                        ) : null}
                    </div>

                    {items.length === 0 ? (
                        <p className="px-3 py-4 text-center text-xs text-zinc-500">{emptyText}</p>
                    ) : (
                        <ul
                            className="max-h-48 overflow-y-auto py-1"
                            role="listbox"
                            aria-multiselectable="true"
                        >
                            {items.map((item) => {
                                const checked = selectedIds.includes(item.value);
                                return (
                                    <li key={item.value}>
                                        <label className="flex cursor-pointer items-start gap-2 px-3 py-2 hover:bg-zinc-50">
                                            <input
                                                type="checkbox"
                                                className="mt-0.5"
                                                checked={checked}
                                                onChange={() => toggleId(item.value)}
                                            />
                                            <span className="text-xs leading-snug text-zinc-700">
                                                {item.label}
                                            </span>
                                        </label>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </div>
            )}
        </div>
    );
}

function ModeToggle({options, value, onChange, ariaLabel}) {
    return (
        <div
            className="flex w-full flex-wrap gap-1 rounded-lg border border-zinc-200 bg-zinc-50 p-1"
            role="group"
            aria-label={ariaLabel}
        >
            {options.map((opt) => {
                const active = value === opt.value;
                return (
                    <button
                        key={opt.value}
                        type="button"
                        onClick={() => onChange(opt.value)}
                        className={`flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                            active
                                ? "bg-zinc-900 text-white shadow-sm"
                                : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
                        }`}
                    >
                        {opt.label}
                    </button>
                );
            })}
        </div>
    );
}

function FilterControls({
    selectedPointTypeOption,
    selectedServeOutcomeOption,
    selectedPressureOption,
    selectedPointResultOption,
    onPointTypeChange,
    onServeOutcomeChange,
    onPressureChange,
    onPointResultChange,
    showServeOutcome,
    className = "",
}) {
    return (
        <div className={`grid w-full gap-2 ${className}`.trim()}>
            <SelectionCombobox
                items={POINT_TYPE_OPTIONS}
                value={selectedPointTypeOption}
                onValueChange={onPointTypeChange}
                placeholder="Point type"
            />
            {showServeOutcome ? (
                <SelectionCombobox
                    items={SERVE_OUTCOME_OPTIONS}
                    value={selectedServeOutcomeOption}
                    onValueChange={onServeOutcomeChange}
                    placeholder="Serve outcome"
                />
            ) : null}
            <SelectionCombobox
                items={PRESSURE_OPTIONS}
                value={selectedPressureOption}
                onValueChange={onPressureChange}
                placeholder="Pressure points"
            />
            <SelectionCombobox
                items={POINT_RESULT_OPTIONS}
                value={selectedPointResultOption}
                onValueChange={onPointResultChange}
                placeholder="Point result"
            />
        </div>
    );
}

function PlayerPanel({
    name,
    surface,
    matchOptions,
    matchesLoading,
    matchesError,
    onRetryMatches,
    selectedMatchIds,
    onMatchIdsChange,
    filtersNode,
    pointTypeFilter,
    serveOutcomeFilter,
    pressureFilter,
    pointResultFilter,
    viewMode,
    replayOpen,
    onReplayOpenChange,
    onReplayProgress,
    showFiltersAboveCourt = false,
}) {
    const [bulkPoints, setBulkPoints] = useState([]);
    const [bulkMatchCount, setBulkMatchCount] = useState(0);
    const [bulkLoading, setBulkLoading] = useState(false);
    const [bulkChunksDone, setBulkChunksDone] = useState(0);
    const [bulkChunksTotal, setBulkChunksTotal] = useState(0);
    const [bulkError, setBulkError] = useState(null);

    const hasSelection = selectedMatchIds.length > 0;
    const useBulkPoints = selectedMatchIds.length > 1;
    const singleSelectedMatchId =
        selectedMatchIds.length === 1 ? selectedMatchIds[0] : "";

    useEffect(() => {
        if (!name || selectedMatchIds.length <= 1) {
            setBulkPoints([]);
            setBulkMatchCount(0);
            setBulkLoading(false);
            setBulkChunksDone(0);
            setBulkChunksTotal(0);
            setBulkError(null);
            return;
        }

        let cancelled = false;
        const chunks = chunkIds(selectedMatchIds);
        setBulkPoints([]);
        setBulkMatchCount(0);
        setBulkLoading(true);
        setBulkChunksDone(0);
        setBulkChunksTotal(chunks.length);
        setBulkError(null);

        (async () => {
            let loadedMatches = 0;
            for (let i = 0; i < chunks.length; i++) {
                if (cancelled) return;
                try {
                    const data = await fetchServesChunk(name, surface, chunks[i]);
                    if (cancelled) return;
                    setBulkPoints((prev) => prev.concat(data.points));
                    loadedMatches += data.match_count;
                    setBulkMatchCount(loadedMatches);
                    setBulkChunksDone(i + 1);
                } catch {
                    if (cancelled) return;
                    setBulkError("Some matches failed to load.");
                    setBulkChunksDone(i + 1);
                }
            }
            if (!cancelled) setBulkLoading(false);
        })();

        return () => {
            cancelled = true;
        };
    }, [name, surface, selectedMatchIds]);

    const serveCount = useMemo(
        () => flattenServesFromPoints(bulkPoints).length,
        [bulkPoints]
    );

    const showCourtSkeleton = useBulkPoints && bulkLoading && bulkPoints.length === 0;
    const courtScale = 0.62;
    const skeletonW = STAGE_W * courtScale;
    const skeletonH = STAGE_H * courtScale;
    const controlsNode = (
        <div className="flex w-full flex-col gap-3">
            <MatchMultiSelect
                items={matchOptions}
                selectedIds={selectedMatchIds}
                onChange={onMatchIdsChange}
                placeholder={matchesLoading && !matchOptions.length ? "Loading matches…" : "Select matches"}
                emptyText="No matches found on this surface"
                disabled={matchesLoading && !matchOptions.length}
            />
            {matchesLoading ? <p role="status" className="text-center text-xs text-zinc-500">{matchOptions.length ? `Updating matches for ${name}…` : `Loading matches for ${name}…`}</p> : null}
            {matchesError ? (
                <div className="text-center text-xs text-red-600">
                    <p role="alert">{matchesError}</p>
                    <button type="button" onClick={onRetryMatches} className="mt-1 min-h-9 rounded-md border border-zinc-200 px-3 font-medium text-zinc-800 hover:bg-zinc-100">Retry</button>
                </div>
            ) : null}
            {singleSelectedMatchId && (
                <div className="inline-flex self-center rounded-lg border border-zinc-200 bg-zinc-100 p-0.5" role="group" aria-label="Court view">
                    <button type="button" onClick={() => onReplayOpenChange(false)} aria-pressed={!replayOpen} className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${!replayOpen ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500 hover:text-zinc-800"}`}>Serve map</button>
                    <button type="button" onClick={() => onReplayOpenChange(true)} aria-pressed={replayOpen} className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${replayOpen ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500 hover:text-zinc-800"}`}>Point replay</button>
                </div>
            )}
            {hasSelection && showFiltersAboveCourt && !replayOpen ? filtersNode : null}
            {hasSelection && selectedMatchIds.length > 1 && (
                <div className="space-y-0.5 text-center text-xs text-zinc-500">
                    <p>{bulkLoading
                        ? `Loading serves… ${bulkChunksDone}/${bulkChunksTotal} batches`
                        : `${serveCount} serve${serveCount === 1 ? "" : "s"} across ${bulkMatchCount} match${bulkMatchCount === 1 ? "" : "es"}`}</p>
                    {bulkError ? <p className="text-red-600">{bulkError}</p> : null}
                </div>
            )}
        </div>
    );
    const playerLink = (
        <h3 className="mb-2 text-sm font-semibold text-zinc-800">
            <a href={getTennisAbstractPlayerUrl(name)} target="_blank" rel="noreferrer noopener" className="hover:text-zinc-900">{name}</a>
        </h3>
    );
    const courtCard = (content) => (
        <div className="flex flex-col items-center rounded-xl border border-zinc-200 bg-zinc-50 p-3">
            {playerLink}
            {content}
        </div>
    );
    const normalCourt = !hasSelection ? (
        <p className="py-8 text-center text-sm text-zinc-500">{matchesLoading && !matchOptions.length
            ? "Your matches will appear here when they finish loading."
            : matchesError && !matchOptions.length
                ? "Retry loading matches to continue."
                : !matchOptions.length
                    ? "No charted matches found on this surface. Try another surface."
                    : "Select a match for point-by-point replay."}</p>
    ) : showCourtSkeleton ? (
        <div className="animate-pulse rounded-xl bg-zinc-200/80" style={{width: skeletonW, height: skeletonH}} aria-hidden/>
    ) : (
        <TennisCourt
            surface={surface}
            playerName={name}
            matchId={useBulkPoints ? "" : singleSelectedMatchId}
            points={useBulkPoints ? bulkPoints : null}
            courtScale={courtScale}
            viewMode={viewMode}
            pointTypeFilter={pointTypeFilter}
            serveOutcomeFilter={serveOutcomeFilter}
            pressureFilter={pressureFilter}
            pointResultFilter={pointResultFilter}
        />
    );

    return (
        <div className="flex w-full flex-col gap-3">
            {controlsNode}
            {replayOpen && singleSelectedMatchId ? (
                <PointReplay key={singleSelectedMatchId} matchId={singleSelectedMatchId} surface={surface} onReplayProgress={onReplayProgress}>
                    {({court, summary}) => (
                        <div className="flex w-full flex-col items-center gap-4 xl:flex-row xl:items-start xl:justify-center">
                            {courtCard(court)}
                            {summary}
                        </div>
                    )}
                </PointReplay>
            ) : (
                <div className="flex w-full flex-col gap-3">
                    {courtCard(normalCourt)}
                    {hasSelection && !showFiltersAboveCourt ? <div className="w-full">{filtersNode}</div> : null}
                </div>
            )}
        </div>
    );
}

export default function MatchSimulatorPage() {
    const [players, setPlayers] = useState([]);
    const [playersLoading, setPlayersLoading] = useState(true);
    const [playerOne, setPlayerOne] = useState(null);
    const [playerTwo, setPlayerTwo] = useState(null);
    const [queryOne, setQueryOne] = useState("");
    const [queryTwo, setQueryTwo] = useState("");
    const [clicked, setClicked] = useState(false);
    const [onePlayer, setOnePlayer] = useState(false);
    const [twoPlayers, setTwoPlayers] = useState(false);
    const [tennisCourt, setTennisCourt] = useState(false);
    const surfaces = ["clay", "hard", "grass"];
    const [selectedSurfaceOne, setSelectedSurfaceOne] = useState(null);
    const [selectedSurfaceTwo, setSelectedSurfaceTwo] = useState(null);
    const [selectedNameOne, setSelectedNameOne] = useState("");
    const [selectedNameTwo, setSelectedNameTwo] = useState("");
    const [selectedMatchIdsOne, setSelectedMatchIdsOne] = useState([]);
    const [selectedMatchIdsTwo, setSelectedMatchIdsTwo] = useState([]);
    const [selectedPointType, setSelectedPointType] = useState("serve");
    const [selectedServeOutcome, setSelectedServeOutcome] = useState("all");
    const [selectedPressureFilter, setSelectedPressureFilter] = useState("all");
    const [selectedPointResultFilter, setSelectedPointResultFilter] = useState("all");
    const [viewMode, setViewMode] = useState("scatter");
    const [replayOpenOne, setReplayOpenOne] = useState(false);
    const [replayOpenTwo, setReplayOpenTwo] = useState(false);
    const [replayAnalyticsOne, setReplayAnalyticsOne] = useState(null);
    const [replayAnalyticsTwo, setReplayAnalyticsTwo] = useState(null);
    const updateReplayAnalyticsOne = useCallback((snapshot) => setReplayAnalyticsOne(snapshot), []);
    const updateReplayAnalyticsTwo = useCallback((snapshot) => setReplayAnalyticsTwo(snapshot), []);
    const matchesOne = usePlayerMatches(selectedNameOne, selectedSurfaceOne, tennisCourt);
    const matchesTwo = usePlayerMatches(selectedNameTwo, selectedSurfaceTwo, tennisCourt && twoPlayers);

    const changePlayerOne = (name) => {
        setPlayerOne(name);
        if (name) loadPlayerMatches(name).catch(() => {});
    };
    const changePlayerTwo = (name) => {
        setPlayerTwo(name);
        if (name) loadPlayerMatches(name).catch(() => {});
    };
    const changeMatchIdsOne = useCallback((ids) => {
        setSelectedMatchIdsOne(ids);
        setReplayOpenOne(ids.length === 1);
    }, []);
    const changeMatchIdsTwo = useCallback((ids) => {
        setSelectedMatchIdsTwo(ids);
        setReplayOpenTwo(ids.length === 1);
    }, []);

    useEffect(() => {
        // Drop old "jump back to last viewed match" restore on refresh.
        sessionStorage.removeItem("devState");
    }, []);

    useEffect(() => {
        const cached = readCache(PLAYERS_CACHE_KEY, PLAYERS_TTL_MS);
        // Ignore previously cached empty lists (bad backfill / empty players table).
        if (cached?.data && Array.isArray(cached.data) && cached.data.length > 0) {
            setPlayers(cached.data);
            setPlayersLoading(false);
        } else if (cached?.data && Array.isArray(cached.data) && cached.data.length === 0) {
            try {
                window.localStorage.removeItem(PLAYERS_CACHE_KEY);
            } catch {
            }
        }

        fetch(`${API_BASE}/getAllPlayers`)
            .then((res) => res.json())
            .then((data) => {
                const nextPlayers = data.players ?? [];
                setPlayers(nextPlayers);
                if (nextPlayers.length > 0) {
                    writeCache(PLAYERS_CACHE_KEY, nextPlayers);
                }
            })
            .catch(() => {
                if (!(cached?.data?.length > 0)) setPlayers([]);
            })
            .finally(() => setPlayersLoading(false));
    }, []);

    useEffect(() => {
        const prevBodyOverflow = document.body.style.overflow;
        const prevHtmlOverflow = document.documentElement.style.overflow;

        if (tennisCourt) {
            document.body.style.overflow = "auto";
            document.documentElement.style.overflow = "auto";
        } else {
            document.body.style.overflow = "hidden";
            document.documentElement.style.overflow = "hidden";
        }

        return () => {
            document.body.style.overflow = prevBodyOverflow;
            document.documentElement.style.overflow = prevHtmlOverflow;
        };
    }, [tennisCourt]);

    const matchOptionsOne = useMemo(
        () => buildMatchOptions(matchesOne.matches, selectedNameOne),
        [matchesOne.matches, selectedNameOne]
    );
    const matchOptionsTwo = useMemo(
        () => buildMatchOptions(matchesTwo.matches, selectedNameTwo),
        [matchesTwo.matches, selectedNameTwo]
    );

    const selectedPointTypeOption =
        POINT_TYPE_OPTIONS.find((o) => o.value === selectedPointType) ?? POINT_TYPE_OPTIONS[0];
    const selectedServeOutcomeOption =
        SERVE_OUTCOME_OPTIONS.find((o) => o.value === selectedServeOutcome) ?? SERVE_OUTCOME_OPTIONS[0];
    const selectedPressureOption =
        PRESSURE_OPTIONS.find((o) => o.value === selectedPressureFilter) ?? PRESSURE_OPTIONS[0];
    const selectedPointResultOption =
        POINT_RESULT_OPTIONS.find((o) => o.value === selectedPointResultFilter) ?? POINT_RESULT_OPTIONS[0];

    const showServeOutcome = selectedPointType === "serve";

    const onPointTypeChange = (val) => {
        setSelectedPointType(val.value);
        if (val.value !== "serve") setSelectedServeOutcome("all");
    };

    const resetFilters = () => {
        setSelectedPointType("serve");
        setSelectedServeOutcome("all");
        setSelectedPressureFilter("all");
        setSelectedPointResultFilter("all");
        setViewMode("scatter");
    };

    const resetView = () => {
        setClicked(false);
        setOnePlayer(false);
        setTwoPlayers(false);
        setTennisCourt(false);
        setPlayerOne(null);
        setPlayerTwo(null);
        setQueryOne("");
        setQueryTwo("");
        setSelectedSurfaceOne(null);
        setSelectedSurfaceTwo(null);
        setSelectedNameOne("");
        setSelectedNameTwo("");
        setReplayOpenOne(false);
        setReplayOpenTwo(false);
        setSelectedMatchIdsOne([]);
        setSelectedMatchIdsTwo([]);
        resetFilters();
    };

    const sharedFiltersNode = (
        <div className="flex w-full flex-col gap-2">
            <ModeToggle
                options={VIEW_MODE_OPTIONS}
                value={viewMode}
                onChange={setViewMode}
                ariaLabel="Court view mode"
            />
            <FilterControls
                selectedPointTypeOption={selectedPointTypeOption}
                selectedServeOutcomeOption={selectedServeOutcomeOption}
                selectedPressureOption={selectedPressureOption}
                selectedPointResultOption={selectedPointResultOption}
                onPointTypeChange={onPointTypeChange}
                onServeOutcomeChange={(val) => setSelectedServeOutcome(val.value)}
                onPressureChange={(val) => setSelectedPressureFilter(val.value)}
                onPointResultChange={(val) => setSelectedPointResultFilter(val.value)}
                showServeOutcome={showServeOutcome}
            />
        </div>
    );

    const showSharedFilters =
        (onePlayer && selectedMatchIdsOne.length > 0) ||
        (twoPlayers && (selectedMatchIdsOne.length > 0 || selectedMatchIdsTwo.length > 0));
    const showReplayAnalyticsOne = onePlayer && tennisCourt && replayOpenOne && selectedMatchIdsOne.length === 1;
    const showReplayAnalyticsTwo = twoPlayers && tennisCourt && replayOpenTwo && selectedMatchIdsTwo.length === 1;
    const hasReplayAnalytics = showReplayAnalyticsOne || showReplayAnalyticsTwo;
    const analyticsLayoutClass = hasReplayAnalytics
        ? twoPlayers ? "min-[1600px]:flex-row min-[1600px]:items-start" : "xl:flex-row xl:items-start"
        : "";
    const analyticsViews = [
        showReplayAnalyticsOne ? {
            key: selectedMatchIdsOne[0],
            snapshot: replayAnalyticsOne?.matchId === selectedMatchIdsOne[0] ? replayAnalyticsOne : null,
        } : null,
        showReplayAnalyticsTwo ? {
            key: selectedMatchIdsTwo[0],
            snapshot: replayAnalyticsTwo?.matchId === selectedMatchIdsTwo[0] ? replayAnalyticsTwo : null,
        } : null,
    ].filter(Boolean);

    return (
        <div className="flex min-h-screen flex-col bg-zinc-100 text-zinc-900">
            <Header/>
            <main className="flex flex-1 flex-col items-center px-4 py-8 sm:px-6 sm:py-10">
                <div className={`relative flex w-full flex-col items-center gap-5 ${analyticsLayoutClass} ${hasReplayAnalytics ? "xl:justify-center" : ""} ${
                            twoPlayers && tennisCourt
                            ? hasReplayAnalytics ? "max-w-[1540px]" : "max-w-[1180px]"
                            : onePlayer && tennisCourt
                                ? hasReplayAnalytics ? "max-w-[1040px]" : "max-w-[640px]"
                                : "max-w-[520px]"
                    }`}>
                <div className={`relative flex w-full min-w-0 min-h-[180px] flex-col items-center justify-center gap-5 rounded-2xl border border-zinc-200/90 bg-white p-4 shadow-sm sm:p-6 ${hasReplayAnalytics && onePlayer ? "xl:w-[660px] xl:flex-none" : hasReplayAnalytics && twoPlayers ? "min-[1600px]:w-[1180px] min-[1600px]:flex-none" : ""}`}>
                    {clicked && (
                        <button
                            type="button"
                            aria-label={
                                tennisCourt ? "Back to player selection" : "Back to main menu"
                            }
                            className="absolute left-4 top-3 flex h-4 w-6 items-center justify-center rounded text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900"
                            onClick={() => {
                                if (tennisCourt) {
                                    setTennisCourt(false);
                                    setSelectedMatchIdsOne([]);
                                    setSelectedMatchIdsTwo([]);
                                    return;
                                }
                                resetView();
                            }}>
                            <span className="text-sm leading-none">←</span>
                        </button>
                    )}
                    {!clicked && (
                        <div className="flex w-full flex-col items-center justify-center gap-5">
                            <h2 className="text-center text-xl font-semibold tracking-tight text-zinc-900">
                                Match simulator
                            </h2>
                            <div className="flex flex-wrap justify-center gap-3">
                                <button
                                    onClick={() => {
                                        setOnePlayer(true)
                                        setClicked(true)
                                    }}
                                    className="flex h-11 w-50 justify-center items-center rounded-lg bg-zinc-900 text-sm font-medium text-white shadow-sm transition-colors hover:bg-zinc-800">
                                    View One Player
                                </button>
                                <button onClick={() => {
                                    setTwoPlayers(true)
                                    setClicked(true)
                                }}
                                        className="flex h-11 w-50 justify-center items-center rounded-lg bg-zinc-900 text-sm font-medium text-white shadow-sm transition-colors hover:bg-zinc-800">
                                    Compare Players
                                </button>
                            </div>
                        </div>
                    )}
                    {twoPlayers && !tennisCourt && (
                        <TwoPlayerBox
                            players={players}
                            playerOne={playerOne}
                            playerTwo={playerTwo}
                            setPlayerTwo={changePlayerTwo}
                            setPlayerOne={changePlayerOne}
                            queryTwo={queryTwo}
                            setQueryTwo={setQueryTwo}
                            queryOne={queryOne}
                            setQueryOne={setQueryOne}
                            surfaces={surfaces}
                            playersLoading={playersLoading}
                            onView={({playerOne, playerTwo, surfaceOne, surfaceTwo}) => {
                                setSelectedNameOne(playerOne);
                                setSelectedNameTwo(playerTwo);
                                setSelectedSurfaceOne(surfaceOne);
                                setSelectedSurfaceTwo(surfaceTwo);
                                setSelectedMatchIdsOne([]);
                                setSelectedMatchIdsTwo([]);
                                setReplayOpenOne(false);
                                setReplayOpenTwo(false);
                                resetFilters();
                                setTennisCourt(true);
                            }}
                        />
                    )}

                    {(twoPlayers && tennisCourt) && (
                        <div className={`pt-6 grid w-full gap-5 ${replayOpenOne || replayOpenTwo ? "2xl:grid-cols-2" : "md:grid-cols-2"}`}>
                            {showSharedFilters && !replayOpenOne && !replayOpenTwo && (
                                <div className="col-span-full">
                                    {sharedFiltersNode}
                                </div>
                            )}
                            <PlayerPanel
                                name={selectedNameOne}
                                surface={selectedSurfaceOne}
                                matchOptions={matchOptionsOne}
                                matchesLoading={matchesOne.loading}
                                matchesError={matchesOne.error}
                                onRetryMatches={matchesOne.retry}
                                selectedMatchIds={selectedMatchIdsOne}
                                onMatchIdsChange={changeMatchIdsOne}
                                filtersNode={null}
                                pointTypeFilter={selectedPointType}
                                serveOutcomeFilter={selectedServeOutcome}
                                pressureFilter={selectedPressureFilter}
                                pointResultFilter={selectedPointResultFilter}
                                viewMode={viewMode}
                                replayOpen={replayOpenOne}
                                onReplayOpenChange={setReplayOpenOne}
                                onReplayProgress={updateReplayAnalyticsOne}
                            />
                            <PlayerPanel
                                name={selectedNameTwo}
                                surface={selectedSurfaceTwo}
                                matchOptions={matchOptionsTwo}
                                matchesLoading={matchesTwo.loading}
                                matchesError={matchesTwo.error}
                                onRetryMatches={matchesTwo.retry}
                                selectedMatchIds={selectedMatchIdsTwo}
                                onMatchIdsChange={changeMatchIdsTwo}
                                filtersNode={null}
                                pointTypeFilter={selectedPointType}
                                serveOutcomeFilter={selectedServeOutcome}
                                pressureFilter={selectedPressureFilter}
                                pointResultFilter={selectedPointResultFilter}
                                viewMode={viewMode}
                                replayOpen={replayOpenTwo}
                                onReplayOpenChange={setReplayOpenTwo}
                                onReplayProgress={updateReplayAnalyticsTwo}
                            />
                        </div>
                    )}

                    {onePlayer && !tennisCourt && (
                        <OnePlayerBox
                            players={players}
                            playerOne={playerOne}
                            setPlayerOne={changePlayerOne}
                            queryOne={queryOne}
                            setQueryOne={setQueryOne}
                            surfaces={surfaces}
                            playersLoading={playersLoading}
                            onView={(surface) => {
                                setSelectedNameOne(playerOne);
                                setSelectedSurfaceOne(surface);
                                setSelectedMatchIdsOne([]);
                                setReplayOpenOne(false);
                                resetFilters();
                                setTennisCourt(true);
                            }}
                        />
                    )}
                    {onePlayer && tennisCourt && (
                        <div className="flex w-full max-w-[640px] flex-col gap-3 pt-10 pb-10">
                            <PlayerPanel
                                name={selectedNameOne}
                                surface={selectedSurfaceOne}
                                matchOptions={matchOptionsOne}
                                matchesLoading={matchesOne.loading}
                                matchesError={matchesOne.error}
                                onRetryMatches={matchesOne.retry}
                                selectedMatchIds={selectedMatchIdsOne}
                                onMatchIdsChange={changeMatchIdsOne}
                                filtersNode={sharedFiltersNode}
                                showFiltersAboveCourt
                                pointTypeFilter={selectedPointType}
                                serveOutcomeFilter={selectedServeOutcome}
                                pressureFilter={selectedPressureFilter}
                                pointResultFilter={selectedPointResultFilter}
                                viewMode={viewMode}
                                replayOpen={replayOpenOne}
                                onReplayOpenChange={setReplayOpenOne}
                                onReplayProgress={updateReplayAnalyticsOne}
                            />
                        </div>
                    )}
                </div>
                {analyticsViews.map(({key, snapshot}) => <MatchAnalytics key={key} snapshot={snapshot}/>) }
                </div>
            </main>
        </div>
    );
}
