import test from "node:test";
import assert from "node:assert/strict";

test("aggregates charted shots and point outcomes through completed points", async () => {
  const analyticsModule = await import("./matchAnalytics.js").catch(() => ({}));
  assert.equal(typeof analyticsModule.buildMatchAnalytics, "function");

  const result = analyticsModule.buildMatchAnalytics([
    {server: 1, winner: 2, first: "4f1b2f3*", second: ""},
    {server: 2, winner: 1, first: "6f3@", second: ""},
  ], ["R", "R"], ["Player One", "Player Two"]);

  assert.equal(result.pointsCompleted, 2);
  assert.equal(result.players[0].pointsWon, 1);
  assert.equal(result.players[1].pointsWon, 1);
  assert.equal(result.players[1].shotTypes["Forehand groundstroke"], 2);
  assert.equal(result.players[0].shotTypes["Forehand groundstroke"], 1);
  assert.equal(result.players[1].pointEndings.winners, 1);
  assert.equal(result.players[0].pointEndings.unforcedErrorsDrawn, 1);
  assert.equal(result.players[0].returnStats.unforcedErrors, 1);
  assert.equal(result.players[1].returnStats.inPlay, 1);
  assert.equal(result.players[0].serveStats.firstInPlay, 1);
  assert.equal(result.players[1].serveStats.firstInPlay, 1);
  assert.equal(result.rallyLengths["3-6"].points, 1);
  assert.equal(result.rallyLengths["0-2"].points, 1);
});

test("accounts for every won point in the ending breakdown", async () => {
  const {buildMatchAnalytics} = await import("./matchAnalytics.js");
  const result = buildMatchAnalytics([
    {server: 1, winner: 1, first: "", second: ""},
    {server: 2, winner: 1, first: "6f3@", second: ""},
  ]);
  const player = result.players[0];
  const endingTotal = Object.values(player.pointEndings).reduce((sum, count) => sum + count, 0);
  assert.equal(endingTotal, player.pointsWon);
  assert.equal(player.pointEndings.other, 1);
});

test("explains a point lead with the strongest charted point-ending edge", async () => {
  const {buildMatchAnalytics} = await import("./matchAnalytics.js");
  const result = buildMatchAnalytics([
    {server: 1, winner: 1, first: "4f2f1*", second: ""},
    {server: 2, winner: 1, first: "4f2f1*", second: ""},
    {server: 1, winner: 1, first: "4f2f1*", second: ""},
    {server: 2, winner: 2, first: "6f3@", second: ""},
    {server: 2, winner: 2, first: "6f3@", second: ""},
  ], ["R", "R"], ["Player One", "Player Two"]);

  assert.deepEqual(result.insight, {
    leader: "Player One",
    pointScore: "3–2",
    headline: "Player One has the edge so far",
    explanation: "The clearest point-ending difference is winners: 3 for Player One, 0 for Player Two.",
    sampleSize: 5,
    isEarlyRead: true,
  });
});

test("keeps the match takeaway neutral when no point leader has emerged", async () => {
  const {buildMatchAnalytics} = await import("./matchAnalytics.js");
  const result = buildMatchAnalytics([
    {server: 1, winner: 1, first: "4f2f1*", second: ""},
    {server: 2, winner: 2, first: "6f3@", second: ""},
    {server: 1, winner: 1, first: "4f2f1*", second: ""},
    {server: 2, winner: 2, first: "6f3@", second: ""},
  ], ["R", "R"], ["Player One", "Player Two"]);

  assert.deepEqual(result.insight, {
    leader: null,
    pointScore: "2–2",
    headline: "The charted points are level",
    explanation: "No point-ending advantage stands out yet.",
    sampleSize: 4,
    isEarlyRead: true,
  });
});
