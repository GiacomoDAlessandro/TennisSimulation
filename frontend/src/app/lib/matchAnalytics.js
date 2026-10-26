import {parsePoint} from "./pointReplay.js";

const RALLY_BUCKETS = ["0-2", "3-6", "7+"];
const MIN_POINTS_FOR_TAKEAWAY = 10;
const POINT_ENDING_LABELS = {
  winners: "winners",
  forcedErrorsDrawn: "forced errors drawn",
  unforcedErrorsDrawn: "unforced errors drawn",
  aces: "aces",
  unreturnables: "unreturnable serves",
  doubleFaults: "points won on opponent double faults",
};

function buildMatchInsight(players, pointsCompleted) {
  const [first, second] = players;
  const firstLeads = first.pointsWon > second.pointsWon;
  const secondLeads = second.pointsWon > first.pointsWon;
  const leader = firstLeads ? first : secondLeads ? second : null;
  const pointScore = `${first.pointsWon}–${second.pointsWon}`;
  const isEarlyRead = pointsCompleted < MIN_POINTS_FOR_TAKEAWAY;

  if (!leader) {
    return {
      leader: null,
      pointScore,
      headline: "The charted points are level",
      explanation: "No point-ending advantage stands out yet.",
      sampleSize: pointsCompleted,
      isEarlyRead,
    };
  }

  const trailingPlayer = leader === first ? second : first;
  const edges = Object.entries(POINT_ENDING_LABELS)
    .map(([key, label]) => ({
      key,
      label,
      leaderCount: leader.pointEndings[key],
      trailerCount: trailingPlayer.pointEndings[key],
    }))
    .filter((edge) => edge.leaderCount - edge.trailerCount >= 2)
    .sort((a, b) => (b.leaderCount - b.trailerCount) - (a.leaderCount - a.trailerCount));
  const strongestEdge = edges[0];
  const explanation = strongestEdge
    ? `The clearest point-ending difference is ${strongestEdge.label}: ${strongestEdge.leaderCount} for ${leader.name}, ${strongestEdge.trailerCount} for ${trailingPlayer.name}.`
    : "No single point-ending category explains the point lead yet.";

  return {
    leader: leader.name,
    pointScore,
    headline: `${leader.name} has the edge so far`,
    explanation,
    sampleSize: pointsCompleted,
    isEarlyRead,
  };
}

function directionGroup(shot, playerHands) {
  const code = Number(shot.directionCode);
  if (code === 2 || code === 0) return code === 2 ? "Middle" : "Unknown";
  if (code !== 1 && code !== 3) return "Unknown";

  const receiver = Number(shot.player) === 1 ? 2 : 1;
  const receiverIsLeftHanded = String(playerHands?.[receiver - 1] || "R").toUpperCase() === "L";
  const toForehand = code === 1 ? !receiverIsLeftHanded : receiverIsLeftHanded;
  return toForehand ? "Forehand side" : "Backhand side";
}

function pointEndingCategory(shots) {
  const ending = shots.at(-1);
  if (!ending) return null;
  if (ending.outcome?.includes("Winner")) return "winners";
  if (ending.outcome?.includes("Forced error")) return "forcedErrorsDrawn";
  if (ending.outcome?.includes("Unforced error")) return "unforcedErrorsDrawn";
  if (ending.outcome === "Ace") return "aces";
  if (ending.outcome === "Unreturnable serve") return "unreturnables";
  if (ending.kind === "serve" && ending.attempt === 2) return "doubleFaults";
  return "other";
}

export function buildMatchAnalytics(points = [], playerHands = [], playerNames = []) {
  const players = [1, 2].map((slot) => ({
    name: playerNames[slot - 1] || `Player ${slot}`,
    pointsWon: 0,
    pointsPlayed: 0,
    shotTypes: {},
    shotDirections: {"Forehand side": 0, Middle: 0, "Backhand side": 0, Unknown: 0},
    pointEndings: {
      winners: 0,
      forcedErrorsDrawn: 0,
      unforcedErrorsDrawn: 0,
      aces: 0,
      unreturnables: 0,
      doubleFaults: 0,
      other: 0,
    },
    serveStats: {
      firstInPlay: 0,
      secondInPlay: 0,
      firstFaults: 0,
      secondFaults: 0,
      aces: 0,
      unreturnables: 0,
    },
    returnStats: {inPlay: 0, winners: 0, forcedErrors: 0, unforcedErrors: 0},
  }));
  const rallyLengths = Object.fromEntries(RALLY_BUCKETS.map((bucket) => [bucket, {
    points: 0,
    wins: [0, 0],
  }]));

  for (const point of points) {
    const winner = Number(point?.winner);
    const parsed = parsePoint(point);
    const rallyShots = parsed.shots.filter((shot) => shot.kind === "rally");
    const hasRally = rallyShots.length > 0;
    for (const player of players) player.pointsPlayed += 1;
    if (winner === 1 || winner === 2) players[winner - 1].pointsWon += 1;

    for (const shot of rallyShots) {
      const player = players[Number(shot.player) - 1];
      if (!player) continue;
      player.shotTypes[shot.label] = (player.shotTypes[shot.label] || 0) + 1;
      const direction = directionGroup(shot, playerHands);
      player.shotDirections[direction] += 1;

      if (shot.isServiceReturn) {
        if (shot.outcome?.includes("Winner")) player.returnStats.winners += 1;
        else if (shot.outcome?.includes("Forced error")) player.returnStats.forcedErrors += 1;
        else if (shot.outcome?.includes("Unforced error")) player.returnStats.unforcedErrors += 1;
        else player.returnStats.inPlay += 1;
      }
    }

    for (const serve of parsed.shots.filter((shot) => shot.kind === "serve" && shot.outcome !== "Let")) {
      const player = players[Number(serve.player) - 1];
      if (!player) continue;
      const isSecondServe = serve.attempt === 2;
      if (serve.outcome === "Ace") player.serveStats.aces += 1;
      else if (serve.outcome === "Unreturnable serve") player.serveStats.unreturnables += 1;
      else if (serve.outcome) player.serveStats[isSecondServe ? "secondFaults" : "firstFaults"] += 1;
      else if (hasRally) player.serveStats[isSecondServe ? "secondInPlay" : "firstInPlay"] += 1;
    }

    const endingCategory = pointEndingCategory(parsed.shots) || "other";
    if (winner === 1 || winner === 2) {
      players[winner - 1].pointEndings[endingCategory] += 1;
    }

    const bucket = rallyShots.length <= 2 ? "0-2" : rallyShots.length <= 6 ? "3-6" : "7+";
    rallyLengths[bucket].points += 1;
    if (winner === 1 || winner === 2) rallyLengths[bucket].wins[winner - 1] += 1;
  }

  return {
    pointsCompleted: points.length,
    players,
    rallyLengths,
    insight: buildMatchInsight(players, points.length),
  };
}
