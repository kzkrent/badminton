import { describe, expect, it } from "vitest";
import { eligibleRows, seedQualifiers, type GroupRow } from "./playoff";
import { DEFAULT_POINTS, matchPoints, POINT_PRESETS, validPoints, type Game, type MatchLike } from "./scoring";
import { computeStandings, DEFAULT_TIE_BREAKS, type StandingRules, type TieBreak } from "./standings";
import { applyWithdrawals, undoWithdrawal, type WithdrawMatch } from "./withdraw";

const m = (home: string, away: string, ...games: Game[]): MatchLike => ({ home_id: home, away_id: away, games, walkover_winner_id: null });
const rules = (o: Partial<StandingRules>): StandingRules => ({ points: DEFAULT_POINTS, tieBreaks: DEFAULT_TIE_BREAKS, lots: new Map(), ...o });
const order = (ids: string[], ms: MatchLike[], r: StandingRules) => computeStandings(ids, ms, r).rows.map((x) => x.id);

describe("points", () => {
  it("presets", () => {
    const all = (p = DEFAULT_POINTS) => [matchPoints(2, 0, p), matchPoints(1, 2, p), matchPoints(1, 1, p)];
    expect(all()).toEqual([[3, 0], [1, 2], [1, 1]]);
    expect(all(POINT_PRESETS.games)).toEqual([[2, 0], [1, 2], [1, 1]]);
    expect(all(POINT_PRESETS.wins)).toEqual([[2, 0], [0, 2], [1, 1]]);
    expect(Object.values(POINT_PRESETS).every(validPoints)).toBe(true);
  });
  it("rejects nonsense", () => {
    expect(validPoints({ win20: 1, win21: 2, loss12: 0, draw11: 0 })).toBe(false);
    expect(validPoints({ win20: 2, win21: 1, loss12: 1, draw11: 1 })).toBe(false);
    expect(validPoints({ win20: NaN, win21: 2, loss12: 0, draw11: 1 })).toBe(false);
  });
  it("walkover pays the tournament's 2:0", () => {
    const wo: MatchLike = { home_id: "A", away_id: "B", games: null, walkover_winner_id: "B" };
    expect(computeStandings(["A", "B"], [wo], rules({ points: POINT_PRESETS.wins })).rows[0]).toMatchObject({ id: "B", points: 2 });
  });
});

describe("tie-break order", () => {
  // A and B are level on points; A beat B, B has the better difference.
  const ms = [
    m("A", "B", [21, 19], [21, 19]),
    m("A", "C", [10, 21], [10, 21]),
    m("B", "C", [21, 5], [21, 5]),
    m("A", "D", [21, 19], [21, 19]),
    m("B", "D", [21, 5], [21, 5]),
    m("C", "D", [21, 19], [21, 19]),
  ];
  const ids = ["A", "B", "C", "D"];
  const of = (...tieBreaks: TieBreak[]) => order(ids, ms, rules({ tieBreaks }));
  it("diff before or after head-to-head", () => {
    expect(of("diff", "h2h")[0]).toBe("B");
    // Head-to-head is a circle, so the difference decides either way.
    expect(of("h2h", "diff")).toEqual(of("diff", "h2h"));
    const two = [m("A", "B", [21, 19], [21, 19]), m("A", "C", [5, 21], [5, 21]), m("B", "C", [21, 5], [21, 5]), m("C", "D", [21, 0], [21, 0]), m("A", "D", [21, 0], [0, 21]), m("B", "D", [21, 0], [0, 21])];
    const s = (t: TieBreak[]) => order(ids, two, rules({ tieBreaks: t })).filter((x) => x === "A" || x === "B");
    expect(s(["h2h", "diff"])).toEqual(["A", "B"]);
    expect(s(["diff", "h2h"])).toEqual(["B", "A"]);
  });
  it("scored and conceded disagree at an equal difference", () => {
    const eq = [m("A", "X", [21, 19], [21, 19]), m("B", "Y", [15, 13], [15, 13])];
    const top = (c: TieBreak) => order(["A", "B", "X", "Y"], eq, rules({ tieBreaks: ["diff", c] }))[0];
    expect(top("scored")).toBe("A");
    expect(top("conceded")).toBe("B");
  });
  it("lots settle a full tie only", () => {
    const eq = [m("A", "X", [21, 19], [21, 19]), m("B", "Y", [21, 19], [21, 19])];
    const open = computeStandings(["A", "B", "X", "Y"], eq, rules({}));
    expect(open.unresolvedTies).toHaveLength(2);
    const s = computeStandings(["A", "B", "X", "Y"], eq, rules({ lots: new Map([["B", 1], ["A", 2]]) }));
    expect(s.rows.slice(0, 2).map((r) => [r.id, r.place])).toEqual([["B", "1"], ["A", "2"]]);
    expect(s.lotTies).toEqual([["B", "A"]]);
    expect(s.unresolvedTies).toEqual([["X", "Y"]]);
    expect(order(["A", "B"], [m("A", "B", [21, 1], [21, 1])], rules({ lots: new Map([["B", 1], ["A", 2]]) }))).toEqual(["A", "B"]);
  });
});

describe("withdrawal", () => {
  const w = (id: string, stage: WithdrawMatch["stage"], tour: number, slot: number | null, home: string | null, away: string | null, games: Game[] | null = null): WithdrawMatch => ({
    id, stage, tour, slot, home_id: home, away_id: away, games, walkover_winner_id: null, withdrawal: false,
  });
  const win: Game[] = [[21, 5], [21, 5]];
  const get = (all: WithdrawMatch[], id: string) => all.find((x) => x.id === id);
  const merge = (all: WithdrawMatch[], ch: WithdrawMatch[]) => all.map((x) => get(ch, x.id) ?? x);

  it("group: played results stay, the rest are walkovers; can be taken back", () => {
    const all = [w("1", "group", 1, null, "A", "B", win), w("2", "group", 2, null, "C", "A"), w("3", "group", 3, null, "B", "C")];
    const ch = applyWithdrawals(all, new Set(["A"]), true);
    expect(ch).toHaveLength(1);
    expect(ch[0]).toMatchObject({ id: "2", walkover_winner_id: "C", withdrawal: true });
    expect(merge(merge(all, ch), undoWithdrawal(merge(all, ch), "A", true)!)).toEqual(all);
  });

  const bracket = () => [
    w("s1", "playoff", 1, 0, "A", "D"), w("s2", "playoff", 1, 1, "B", "C", win),
    w("f", "playoff", 2, 0, null, "B"), w("t", "playoff", 2, 1, null, "C"),
  ];
  it("bracket: the opponent moves on and the 3rd-place match is lost too", () => {
    const all = bracket();
    const done = merge(all, applyWithdrawals(all, new Set(["A"]), true));
    expect(get(done, "f")).toMatchObject({ home_id: "D", away_id: "B", walkover_winner_id: null });
    expect(get(done, "t")).toMatchObject({ home_id: "A", walkover_winner_id: "C", withdrawal: true });
    expect(merge(done, undoWithdrawal(done, "A", true)!)).toEqual(all);
    get(done, "f")!.games = win;
    expect(undoWithdrawal(done, "A", true)).toBeNull();
  });
  it("both semifinalists withdraw: the bracket still finishes", () => {
    const all = bracket();
    const done = merge(all, applyWithdrawals(all, new Set(["A", "D"]), true));
    expect(get(done, "f")!.walkover_winner_id).toBe("B");
    expect(done.every((x) => x.games || x.walkover_winner_id)).toBe(true);
  });
  it("before the draw the next in the group advances", () => {
    const row = (id: string, group: number, place: number): GroupRow => ({ id, group, place, played: 2, points: 9 - place, diff: 0, against: 0, scored: 0 });
    const rows = eligibleRows([row("a1", 1, 1), row("a2", 1, 2), row("a3", 1, 3), row("b1", 2, 1), row("b2", 2, 2)], new Set(["a1"]));
    expect(seedQualifiers(rows, 1).map((q) => q.id).sort()).toEqual(["a2", "b1"]);
  });
});
