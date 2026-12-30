import { describe, expect, it } from "vitest";
import { courtGames, courtTable, currentRound, nextRound, roundTables, royalPlaces, royalRounds, tieGames, tieTarget, type RoyalMatch } from "./royal";
import type { Game } from "./scoring";

const court = (round: number, no: number, ids: string[], scores: (Game | null)[]): RoyalMatch[] =>
  courtGames(ids).map((g, i) => ({
    ...g,
    stage: "royal",
    tour: round,
    group_no: no,
    games: scores[i] ? [scores[i]!] : null,
    walkover_winner_id: null,
  }));
const single = (round: number, no: number, home_id: string, away_id: string, score: Game): RoyalMatch => ({
  stage: "royal_tie", tour: round, group_no: no, slot: 1, home_id, away_id, games: [score], walkover_winner_id: null,
});
const order = (t: { rows: { id: string }[] }) => t.rows.map((r) => r.id).join("");
// a 63, b 21+15+12=48, c 10+21+12=43, d 10+15+21=46
const clear: Game[] = [[21, 10], [21, 15], [21, 12]];

describe("royal format", () => {
  it("rounds and tie targets", () => {
    expect([4, 8, 16, 32].map(royalRounds)).toEqual([1, 2, 3, 4]);
    expect(tieTarget(3, 1, 3)).toBe(11);
    expect(tieTarget(3, 2, 3)).toBe(7);
    expect(tieTarget(1, 1, 3)).toBe(7);
  });

  it("everyone partners everyone once", () => {
    const pairs = courtGames(["a", "b", "c", "d"]).flatMap((g) => [g.home_id + g.home2_id, g.away_id + g.away2_id]);
    expect(pairs.sort()).toEqual(["ab", "ac", "ad", "bc", "bd", "cd"]);
  });

  it("ranks by shuttles scored for both partners", () => {
    const t = courtTable(court(1, 1, ["a", "b", "c", "d"], clear), 1, 1, 3, 21);
    expect(order(t)).toBe("abdc");
    expect(t.rows.map((r) => r.scored)).toEqual([63, 48, 46, 43]);
    expect(t.rows.map((r) => r.place)).toEqual(["1", "2", "3", "4"]);
    expect(t.openTies).toEqual([]);
  });

  it("no places and no ties before all games are played", () => {
    const none = courtTable(court(1, 1, ["a", "b", "c", "d"], [null, null, null]), 1, 1, 3, 21);
    expect(none.rows.every((r) => r.place === null)).toBe(true);
    const some = courtTable(court(1, 1, ["a", "b", "c", "d"], [[21, 10], null, null]), 1, 1, 3, 21);
    expect(some.played).toBe(false);
    expect(some.ties).toEqual([]);
  });

  // b and c: 21+15+12 and 15+21+12 = 48 each, equal difference; a 63, d 42
  const level: Game[] = [[21, 15], [21, 15], [21, 12]];

  it("a tie for going up is settled by singles", () => {
    const ms = court(1, 1, ["a", "b", "c", "d"], level);
    const t = courtTable(ms, 1, 1, 3, 21);
    expect(t.rows.map((r) => [r.id, r.scored])).toEqual([["a", 63], ["d", 51], ["b", 48], ["c", 48]]);
    expect(t.ties).toEqual([]); // 3rd–4th before the last round: both go down anyway
    const last = courtTable(ms, 3, 1, 3, 21);
    expect(last.rows).toEqual([]);
    const final = courtTable(court(3, 1, ["a", "b", "c", "d"], level), 3, 1, 3, 21);
    expect(final.openTies).toEqual([["b", "c"]]);
    expect(tieGames(final)).toEqual([{ home_id: "b", away_id: "c" }]);
    expect(final.rows.map((r) => r.place)).toEqual(["1", "2", "3/4", "3/4"]);
    const settled = courtTable([...court(3, 1, ["a", "b", "c", "d"], level), single(3, 1, "b", "c", [9, 11])], 3, 1, 3, 21);
    expect(settled.openTies).toEqual([]);
    expect(order(settled)).toBe("adcb");
  });

  it("2nd–3rd tie in an early round needs singles", () => {
    // a+b 21:11, a+c 21:11, a+d 21:20 → b 21+11+20=52, c 11+21+20=52, d 11+11+21=43
    const ms = court(1, 2, ["a", "b", "c", "d"], [[21, 11], [21, 11], [21, 20]]);
    expect(courtTable(ms, 1, 2, 3, 21).openTies).toEqual([["b", "c"]]);
    expect(order(courtTable([...ms, single(1, 2, "b", "c", [3, 7])], 1, 2, 3, 21))).toBe("acbd");
  });

  it("a forfeiting player ends last, the other three play each other", () => {
    const ms = court(1, 1, ["a", "b", "c", "d"], [null, null, null]).map((m) => {
      const homeHasD = [m.home_id, m.home2_id].includes("d");
      return { ...m, walkover_winner_id: homeHasD ? m.away_id : m.home_id };
    });
    const t = courtTable(ms, 1, 1, 3, 21);
    expect(t.rows.map((r) => r.scored)).toEqual([42, 42, 42, 0]);
    expect(t.rows[3].id).toBe("d");
    expect(tieGames(t)).toHaveLength(3);
    const done = [single(1, 1, "a", "b", [7, 5]), single(1, 1, "a", "c", [7, 1]), single(1, 1, "b", "c", [2, 7])];
    expect(order(courtTable([...ms, ...done], 1, 1, 3, 21))).toBe("acbd");
    const circle = [single(1, 1, "a", "b", [7, 5]), single(1, 1, "a", "c", [5, 7]), single(1, 1, "b", "c", [7, 5])];
    expect(courtTable([...ms, ...circle], 1, 1, 3, 21).openTies).toHaveLength(1);
  });

  // Player "3b" = court 3 of round 1, 2nd in its order there; players always finish a, b, d, c.
  const play = (players: number) => {
    const rounds = royalRounds(players);
    let courts = Array.from({ length: players / 4 }, (_, i) => ["a", "b", "c", "d"].map((x) => `${i + 1}${x}`));
    const all: RoyalMatch[] = [];
    const history: string[][][] = [];
    for (let r = 1; r <= rounds; r++) {
      history.push(courts);
      courts.forEach((ids, i) => all.push(...court(r, i + 1, ids, clear)));
      if (r < rounds) courts = nextRound(roundTables(all, r, rounds, 21), r);
    }
    return { all, history, rounds };
  };

  it("16 players: up and down, nobody meets their first court again in round 2", () => {
    const { history } = play(16);
    expect(history[1][0]).toEqual(["1a", "4a", "2b", "3b"]);
    expect(history[1][1]).toEqual(["2a", "3a", "1b", "4b"]);
    for (const c of history[1]) expect(new Set(c.map((id) => id[0])).size).toBe(4);
    expect(history[1].slice(0, 2).flat().every((id) => /[ab]$/.test(id))).toBe(true);
    // round 3, court 1: the top two of courts 1 and 2
    expect([...history[2][0]].sort()).toEqual(["1a", "2a", "3a", "4a"]);
    expect([...history[2][1]].sort()).toEqual(["1b", "2b", "3b", "4b"]);
  });

  it("every size: all players on court each round, places 1…n", () => {
    for (const n of [4, 8, 16, 32]) {
      const { all, history, rounds } = play(n);
      for (const r of history) expect(new Set(r.flat()).size).toBe(n);
      if (n >= 16) for (const c of history[1]) expect(new Set(c.map((id) => id[0])).size).toBe(4);
      expect(currentRound(all)).toBe(rounds);
      const places = [...royalPlaces(all, n, 21).values()].map(Number).sort((a, b) => a - b);
      expect(places).toEqual(Array.from({ length: n }, (_, i) => i + 1));
    }
  });

  it("no final places until the last round is played", () => {
    const ms = play(8).all.filter((m) => m.tour === 1);
    expect(royalPlaces(ms, 8, 21).size).toBe(0);
  });
});
