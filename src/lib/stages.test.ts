import { describe, expect, it } from "vitest";
import { buildPlayoff, loserTarget, playoffPlaces, seedPlate, seedQualifiers, winnerTarget, type Qualifier } from "./playoff";
import { bracketMembers, finalPlaces, groupRows, groupTables, inStage, type Stage } from "./stages";

type M = {
  stage: Stage;
  group_no: number | null;
  tour: number;
  slot: number | null;
  home_id: string | null;
  away_id: string | null;
  games: [number, number][] | null;
  walkover_winner_id: string | null;
};

const num = (id: string) => Number(id.slice(1));
/** The lower number always wins 2:0. */
const play = (m: M) => {
  const home = num(m.home_id!) < num(m.away_id!);
  m.games = home ? [[15, 5], [15, 5]] : [[5, 15], [5, 15]];
};

/** p1..pN dealt into groups in order; group matches played. */
function groupStage(count: number, groups: number) {
  const participants = Array.from({ length: count }, (_, i) => ({ id: `p${i + 1}`, group_no: (i % groups) + 1 }));
  const matches: M[] = [];
  for (const a of participants)
    for (const b of participants)
      if (a.group_no === b.group_no && num(a.id) < num(b.id)) {
        const m: M = { stage: "group", group_no: a.group_no, tour: 1, slot: null, home_id: a.id, away_id: b.id, games: null, walkover_winner_id: null };
        play(m);
        matches.push(m);
      }
  return { participants, matches };
}

const toMatches = (stage: Stage, seeds: Qualifier[], third = true): M[] =>
  buildPlayoff(seeds, third).map((m) => ({
    stage, group_no: null, tour: m.round, slot: m.slot, home_id: m.home, away_id: m.away, games: null, walkover_winner_id: null,
  }));

/** Plays a bracket the way results.ts does: winner → next round, semifinal loser → 3rd-place match. */
function playBracket(ms: M[], third = true) {
  const rounds = Math.max(...ms.map((m) => m.tour));
  for (const m of ms) {
    expect(m.home_id && m.away_id).toBeTruthy(); // every match gets both sides
    play(m);
    const [w, l] = num(m.home_id!) < num(m.away_id!) ? [m.home_id, m.away_id] : [m.away_id, m.home_id];
    for (const [at, id] of [[winnerTarget(m.tour, m.slot!, rounds), w], [loserTarget(m.tour, m.slot!, rounds, third), l]] as const) {
      const next = at && ms.find((x) => x.tour === at.round && x.slot === at.slot);
      if (next) next[at.side === "home" ? "home_id" : "away_id"] = id;
    }
  }
}

describe("bracket B", () => {
  it("12 pairs, 4 groups, 2 advance: the plate takes places 9–12", () => {
    const { participants, matches } = groupStage(12, 4);
    const rows = groupRows(groupTables(participants, matches));
    const seeded = seedQualifiers(rows, 2);
    const plateSeeds = seedPlate(rows, new Set(seeded.map((q) => q.id)));
    expect(plateSeeds.map((q) => q.id).sort()).toEqual(["p10", "p11", "p12", "p9"]);

    const playoff = toMatches("playoff", seeded);
    const plate = toMatches("plate", plateSeeds);
    expect(plate).toHaveLength(4); // 2 semifinals, final, 3rd place
    playBracket(playoff);
    playBracket(plate);
    const all = [...matches, ...playoff, ...plate];
    const members = bracketMembers(inStage(all, "playoff"));
    expect([...bracketMembers(plate)].some((id) => members.has(id))).toBe(false);

    const places = finalPlaces(participants, all);
    expect(places.size).toBe(12);
    expect(places.get("p1")).toBe("1");
    expect(places.get("p9")).toBe("9");
    expect(places.get("p10")).toBe("10");
    expect([places.get("p11"), places.get("p12")].sort()).toEqual(["11", "12"]);
  });

  it("seeds by group place, then per match", () => {
    const row = (id: string, group: number, place: number, played: number, points: number) => ({ id, group, place, played, points, diff: 0, against: 0, scored: 0 });
    const seeds = seedPlate([row("a", 1, 4, 3, 3), row("b", 1, 3, 3, 3), row("c", 2, 3, 2, 3), row("in", 1, 1, 3, 9)], new Set(["in"]));
    expect(seeds.map((s) => s.id)).toEqual(["c", "b", "a"]);
  });

  it.each([2, 3, 5, 6])("%i participants: playable to the end, no dead matches", (n) => {
    const seeds = Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, group: i + 1 }));
    const ms = toMatches("plate", seeds);
    playBracket(ms);
    const places = playoffPlaces(
      ms.map((m) => ({ round: m.tour, slot: m.slot!, home: m.home_id, away: m.away_id, winner: num(m.home_id!) < num(m.away_id!) ? m.home_id : m.away_id })),
      Math.max(...ms.map((m) => m.tour)),
      { total: n, offset: 8 },
    );
    expect(places.size).toBe(n);
    expect(places.get("p1")).toBe("9");
    if (n === 3) expect(places.get("p3")).toBe("11");
    if (n === 5) expect(places.get("p5")).toBe("13");
    if (n === 6) expect([...places.values()].filter((p) => p === "13–14")).toHaveLength(2);
  });

  it("without bracket B the rest share places by group place; before the playoff there are none", () => {
    const { participants, matches } = groupStage(12, 4);
    expect(finalPlaces(participants, matches).size).toBe(0);
    const playoff = toMatches("playoff", seedQualifiers(groupRows(groupTables(participants, matches)), 2));
    expect(finalPlaces(participants, [...matches, ...playoff]).get("p9")).toBe("9–12");
  });
});
