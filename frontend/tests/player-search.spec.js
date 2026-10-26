import {test, expect} from "@playwright/test";

const player = "Roger Federer";
const otherPlayer = "Rafael Nadal";
const match = {
    match_id: "20200101-M-Test-F-Roger_Federer-Novak_Djokovic",
    player1: player, player2: "Novak Djokovic", tournament: "Test Open", round: "F", surface: "Hard",
};
const secondMatch = {...match, match_id: "20200102-M-Test-SF-Roger_Federer-Novak_Djokovic", round: "SF"};
const otherMatch = {...match, match_id: "20200103-M-Clay-F-Rafael_Nadal-Novak_Djokovic", player1: otherPlayer, tournament: "Clay Open"};

function deferred() {
    let resolve;
    const promise = new Promise((done) => { resolve = done; });
    return {promise, resolve};
}

async function mockApi(page) {
    await page.route("**/getAllPlayers", (route) => route.fulfill({json: {players: [player, otherPlayer]}}));
    await page.route("**/getPlayerServes/**", (route) => route.fulfill({json: {points: []}}));
    await page.route("**/getPlayerServesBulk/**", (route) => route.fulfill({json: {points: [], match_count: 2}}));
    await page.route("**/getMatchPoints/**", (route) => route.fulfill({json: {
        match,
        points: [1, 2].map((n) => ({
            match_id: match.match_id, point_number: n, server: 1, winner: 1,
            game_number: 1, score: n === 1 ? "0-0" : "15-0", set1: 0, set2: 0, game1: 0, game2: 0,
            first: "4*", second: null,
        })),
    }}));
}

async function choosePlayer(page, name = player) {
    const input = page.getByRole("combobox").first();
    await input.fill(name);
    await page.getByRole("option", {name, exact: true}).click();
}

async function chooseSurface(page) {
    await page.getByRole("combobox").nth(1).click();
    await page.getByRole("option", {name: "hard", exact: true}).click();
}

async function startSearch(page, name = player) {
    await page.goto("/matchsimulator");
    await page.getByRole("button", {name: "View One Player", exact: true}).click();
    await choosePlayer(page, name);
    await chooseSurface(page);
    await page.getByRole("button", {name: "View", exact: true}).click();
}

async function selectMatch(page, round = "F") {
    await page.getByRole("button", {name: "Select matches", exact: true}).click();
    await page.getByRole("checkbox", {name: `Test Open ${round} vs. Novak Djokovic`, exact: true}).check();
    await page.getByRole("button", {name: `Test Open ${round} vs. Novak Djokovic`, exact: true}).click();
}

test.beforeEach(async ({page}) => {
    await mockApi(page);
});

test("prefetches on player selection and shows loading until matches arrive", async ({page}) => {
    const release = deferred();
    let requests = 0;
    await page.route("**/getPlayerMatches/**", async (route) => {
        requests++;
        await release.promise;
        await route.fulfill({json: {matches: [match]}});
    });
    try {
        await page.goto("/matchsimulator");
        await page.getByRole("button", {name: "View One Player", exact: true}).click();
        await choosePlayer(page);
        await expect.poll(() => requests).toBe(1);
        await chooseSurface(page);
        await page.getByRole("button", {name: "View", exact: true}).click();
        await expect(page.getByRole("button", {name: "Loading matches…", exact: true})).toBeDisabled();
        await expect(page.getByRole("status")).toContainText(`Loading matches for ${player}`);
        release.resolve();
        await expect(page.getByRole("button", {name: "Select matches", exact: true})).toBeEnabled();
        expect(requests).toBe(1);
    } finally { release.resolve(); }
});

test("a single match opens point replay first and multiple matches use serve map", async ({page}) => {
    let bulkRequests = 0;
    await page.route("**/getPlayerMatches/**", (route) => route.fulfill({json: {matches: [match, secondMatch]}}));
    await page.route("**/getPlayerServesBulk/**", (route) => {
        bulkRequests++;
        return route.fulfill({json: {points: [], match_count: 2}});
    });
    await startSearch(page);
    await selectMatch(page);
    await expect(page.getByRole("button", {name: "Point replay", exact: true})).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", {name: "Play replay", exact: true})).toBeVisible();
    await page.getByRole("button", {name: "Serve map", exact: true}).click();
    await expect(page.getByRole("button", {name: "Serve map", exact: true})).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", {name: "Test Open F vs. Novak Djokovic", exact: true}).click();
    await page.getByRole("checkbox", {name: "Test Open SF vs. Novak Djokovic", exact: true}).check();
    await expect.poll(() => bulkRequests).toBe(1);
    await expect(page.getByRole("button", {name: "Point replay", exact: true})).toHaveCount(0);
    await page.getByRole("checkbox", {name: "Test Open F vs. Novak Djokovic", exact: true}).uncheck();
    await expect(page.getByRole("button", {name: "Point replay", exact: true})).toHaveAttribute("aria-pressed", "true");
});

test("background cache refresh preserves match selection and replay progress", async ({page}) => {
    const release = deferred();
    await page.addInitScript(({player, match}) => {
        const entry = JSON.stringify({savedAt: Date.now() - 2 * 60 * 60 * 1000, data: [match]});
        localStorage.setItem(`tennis_matches_v1:${player}|hard`, entry);
        localStorage.setItem(`tennis_matches_v1:${player}|*`, entry);
    }, {player, match});
    await page.route("**/getPlayerMatches/**", async (route) => {
        await release.promise;
        await route.fulfill({json: {matches: [match, secondMatch]}});
    });
    try {
        await startSearch(page);
        await selectMatch(page);
        // Open manually on the old implementation to isolate the refresh regression.
        await page.getByRole("button", {name: "Point replay", exact: true}).click();
        await page.getByRole("button", {name: "Next shot", exact: true}).click();
        await page.getByRole("button", {name: "Next shot", exact: true}).click();
        await expect(page.getByRole("heading", {name: "Point 2 / 2", exact: true})).toBeVisible();
        const refreshed = page.waitForResponse((response) => response.url().includes("/getPlayerMatches/"));
        release.resolve();
        await refreshed;
        await expect(page.getByRole("button", {name: "Test Open F vs. Novak Djokovic", exact: true})).toBeVisible();
        await expect(page.getByRole("heading", {name: "Point 2 / 2", exact: true})).toBeVisible();
    } finally { release.resolve(); }
});

test("failed matches can retry without reselecting the player", async ({page}) => {
    const release = deferred();
    let requests = 0;
    await page.route("**/getPlayerMatches/**", async (route) => {
        requests++;
        if (requests === 1) {
            await release.promise;
            await route.fulfill({status: 503, json: {detail: "Unavailable"}});
        } else await route.fulfill({json: {matches: [match]}});
    });
    try {
        await startSearch(page);
        release.resolve();
        await expect(page.getByRole("alert").filter({hasText: "Could not load matches"})).toBeVisible();
        await page.getByRole("button", {name: "Retry", exact: true}).click();
        await selectMatch(page);
        expect(requests).toBe(2);
    } finally { release.resolve(); }
});

test("an older player response cannot overwrite a newer search", async ({page}) => {
    const release = deferred();
    await page.route("**/getPlayerMatches/**", async (route) => {
        if (decodeURIComponent(route.request().url()).includes(player)) {
            await release.promise;
            await route.fulfill({json: {matches: [match]}});
        } else await route.fulfill({json: {matches: [otherMatch]}});
    });
    try {
        await startSearch(page);
        await page.getByRole("button", {name: "Back to player selection", exact: true}).click();
        await choosePlayer(page, otherPlayer);
        await chooseSurface(page);
        await page.getByRole("button", {name: "View", exact: true}).click();
        await page.getByRole("button", {name: "Select matches", exact: true}).click();
        await expect(page.getByRole("checkbox", {name: "Clay Open F vs. Novak Djokovic", exact: true})).toBeVisible();
        const oldResponse = page.waitForResponse((response) => decodeURIComponent(response.url()).includes(`/getPlayerMatches/${player}`));
        release.resolve();
        await oldResponse;
        await expect(page.getByRole("checkbox", {name: "Clay Open F vs. Novak Djokovic", exact: true})).toBeVisible();
        await expect(page.getByRole("checkbox", {name: "Test Open F vs. Novak Djokovic", exact: true})).toHaveCount(0);
    } finally { release.resolve(); }
});

test("cached history is reused when selecting a different surface", async ({page}) => {
    let requests = 0;
    await page.route("**/getPlayerMatches/**", (route) => {
        requests++;
        return route.fulfill({json: {matches: [match, {...secondMatch, tournament: "Clay Open", surface: "Clay"}]}});
    });
    await startSearch(page);
    await selectMatch(page);
    await page.getByRole("button", {name: "Back to player selection", exact: true}).click();
    await page.getByRole("combobox").nth(1).click();
    await page.getByRole("option", {name: "clay", exact: true}).click();
    await page.getByRole("button", {name: "View", exact: true}).click();
    await page.getByRole("button", {name: "Select matches", exact: true}).click();
    await expect(page.getByRole("checkbox", {name: "Clay Open SF vs. Novak Djokovic", exact: true})).toBeVisible();
    await expect(page.getByRole("checkbox", {name: "Test Open F vs. Novak Djokovic", exact: true})).toHaveCount(0);
    expect(requests).toBe(1);
});

test("both comparison panels share match loading and default to replay", async ({page}) => {
    let requests = 0;
    await page.route("**/getPlayerMatches/**", (route) => {
        requests++;
        return route.fulfill({json: {matches: [match]}});
    });
    await page.goto("/matchsimulator");
    await page.getByRole("button", {name: "Compare Players", exact: true}).click();
    for (const playerIndex of [0, 2]) {
        await page.getByRole("combobox").nth(playerIndex).fill(player);
        await page.getByRole("option", {name: player, exact: true}).click();
        await page.getByRole("combobox").nth(playerIndex + 1).click();
        await page.getByRole("option", {name: "hard", exact: true}).click();
    }
    await page.getByRole("button", {name: "View", exact: true}).click();
    for (const panelIndex of [0, 1]) {
        await page.getByRole("button", {name: "Select matches", exact: true}).first().click();
        await page.getByRole("checkbox", {name: "Test Open F vs. Novak Djokovic", exact: true}).check();
        await page.getByRole("button", {name: "Test Open F vs. Novak Djokovic", exact: true}).nth(panelIndex).click();
    }
    await expect(page.getByRole("button", {name: "Play replay", exact: true})).toHaveCount(2);
    for (const toggle of await page.getByRole("button", {name: "Point replay", exact: true}).all()) {
        await expect(toggle).toHaveAttribute("aria-pressed", "true");
    }
    expect(requests).toBe(1);
});

test("an empty history shows an empty state after loading", async ({page}) => {
    await page.route("**/getPlayerMatches/**", (route) => route.fulfill({json: {matches: []}}));
    await startSearch(page);
    await expect(page.getByText("No charted matches found on this surface. Try another surface.", {exact: true})).toBeVisible();
    await expect(page.getByRole("button", {name: "Select matches", exact: true})).toBeEnabled();
    await expect(page.getByRole("button", {name: "Loading matches…", exact: true})).toHaveCount(0);
});
