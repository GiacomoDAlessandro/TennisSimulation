import test from "node:test";
import assert from "node:assert/strict";
import {filterPlayers} from "./playerSearch.js";

const players = ["Roger Federer", "Rafael Nadal", "Novak Djokovic"];

test("player search accepts full names and multiple word prefixes", () => {
    assert.deepEqual(filterPlayers(players, "Roger Federer"), ["Roger Federer"]);
    assert.deepEqual(filterPlayers(players, " rog   fed "), ["Roger Federer"]);
});

test("player search preserves surname and first-name prefix matching", () => {
    assert.deepEqual(filterPlayers(players, "Nad"), ["Rafael Nadal"]);
    assert.deepEqual(filterPlayers(players, "ra"), ["Rafael Nadal"]);
    assert.deepEqual(filterPlayers(players, ""), players);
    assert.deepEqual(filterPlayers(players, "Federer Nadal"), []);
});
