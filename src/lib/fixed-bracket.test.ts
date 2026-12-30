import { describe, expect, it } from "vitest";
import { bracketPlan, fixedPairs, platePairs, platePlan, seedPairs, slotLabel, type BracketSlot } from "./fixed-bracket";
import { buildFromPairs, type GroupRow } from "./playoff";

const name = (s: BracketSlot) => (!s ? "-" : "extra" in s ? `+${s.extra}` : "rest" in s ? `r${s.rest}` : slotLabel(s));
const pairs = (groups: number, advance: number, fill = false) =>
  seedPairs(bracketPlan(Array.from({ length: groups }, (_, i) => i + 1), advance, fill)).map((p) => p.map(name).join("–"));

/** Rows of groups with the given sizes; ids are "A1", "B2"… */
const rows = (sizes: number[]): GroupRow[] =>
  sizes.flatMap((n, g) =>
    Array.from({ length: n }, (_, i) => ({
      id: slotLabel({ group: g + 1, place: i + 1 }), group: g + 1, place: i + 1, played: n - 1, points: (n - i) * 2, diff: g, against: 0, scored: 0,
    })),
  );

describe("fixed bracket", () => {
  it("two groups: A1–B4 crossover", () => {
    expect(pairs(2, 1)).toEqual(["A1–B1"]);
    expect(pairs(2, 2)).toEqual(["A1–B2", "B1–A2"]);
    expect(pairs(2, 4)).toEqual(["A1–B4", "B2–A3", "B1–A4", "A2–B3"]);
  });

  it("four groups: group mates can meet only in the final", () => {
    const p = pairs(4, 2);
    expect(p).toHaveLength(4);
    for (const half of [p.slice(0, 2), p.slice(2)]) expect(new Set(half.join("–").split("–").map((x) => x[0])).size).toBe(4);
    for (const x of p) expect(x).toMatch(/^[A-D]1–[A-D]2$/);
  });

  it("extra qualifiers and byes go against group winners", () => {
    expect(pairs(3, 2, true).filter((x) => x.includes("+"))).toEqual(["A1–+2", "B1–+1"]);
    expect(pairs(3, 2).filter((x) => x.includes("-")).length).toBe(2);
  });

  it("no first-round meeting inside a group, everyone placed once", () => {
    for (let g = 2; g <= 8; g++) {
      for (let a = 1; a <= 8; a++) {
        const p = pairs(g, a).map((x) => x.split("–"));
        for (const [x, y] of p) expect(x[0], `${g}x${a}`).not.toBe(y[0]);
        const all = p.flat().filter((x) => x !== "-");
        expect(new Set(all).size).toBe(g * a);
      }
    }
  });

  it("real participants stand exactly where the plan says", () => {
    for (const [g, a] of [[2, 4], [4, 2], [3, 2], [5, 3]]) {
      const groups = Array.from({ length: g }, (_, i) => i + 1);
      const real = fixedPairs(rows(groups.map(() => a + 1)), groups, a, false)!;
      expect(real.map((p) => p.map((q) => q?.id ?? "-").join("–"))).toEqual(pairs(g, a));
    }
  });

  it("an extra qualifier avoids its own group", () => {
    const real = fixedPairs(rows([5, 5, 4]), [1, 2, 3], 2, true)!;
    expect(real.flat().every((q) => q)).toBe(true);
    for (const [x, y] of real) expect(x!.group).not.toBe(y!.group);
  });

  it("a missing place becomes a bye; an empty pair falls back to seeding by results", () => {
    const short = fixedPairs(rows([1, 3]), [1, 2], 2, false)!;
    expect(short.map((p) => p.map((q) => q?.id ?? "-").join("–"))).toEqual(["A1–B2", "B1–-"]);
    expect(fixedPairs(rows([0, 1]), [1, 2], 2, false)).toBeNull();
  });

  const ids = (p: ReturnType<typeof platePairs>) => p.map((x) => x.map((q) => q?.id ?? "-").join("–"));
  const planned = (r: GroupRow[], advance: number, extras: number) =>
    seedPairs(platePlan(r, advance, extras)).map((p) => p.map(name).join("–"));

  it("bracket B: the same crossover for the places below", () => {
    const r = rows([4, 4]);
    expect(planned(r, 2, 0)).toEqual(["A3–B4", "B3–A4"]);
    expect(ids(platePairs(r, new Set(["A1", "A2", "B1", "B2"]), 2))).toEqual(["A3–B4", "B3–A4"]);
    expect(platePlan(rows([3, 2]), 2, 0)).toEqual([]);
  });

  it("bracket B: real pairs match the plan for groups of different sizes", () => {
    for (const sizes of [[5, 5, 4], [4, 4, 4, 3], [6, 5], [3, 3, 3, 3, 3], [5, 4, 4, 4, 4, 4, 4, 4]]) {
      const r = rows(sizes);
      const top = new Set(r.filter((x) => x.place <= 2).map((x) => x.id));
      const real = platePairs(r, top, 2);
      expect(ids(real)).toEqual(planned(r, 2, 0));
      expect(real.flat().filter(Boolean)).toHaveLength(r.length - top.size);
      expect(real.some(([a, b]) => !a && !b)).toBe(false);
    }
  });

  it("bracket B: part of a tier went to the playoff as extras", () => {
    const r = rows([5, 5, 4]);
    // 3 groups × 2 + 2 extras (C3, B3 by results): only A3 of the 3rd places stays
    const qualified = new Set(fixedPairs(r, [1, 2, 3], 2, true)!.flat().map((q) => q!.id));
    expect(planned(r, 2, 2).filter((x) => x.includes("r"))).toHaveLength(1);
    const real = platePairs(r, qualified, 2);
    const all = real.flat().filter((q) => !!q).map((q) => q.id);
    expect(all.sort()).toEqual(r.map((x) => x.id).filter((x) => !qualified.has(x)).sort());
    for (const [a, b] of real) if (a && b) expect(a.group).not.toBe(b.group);
    // a whole tier taken: the next one starts the bracket
    expect(planned(rows([4, 4]), 1, 2)).toEqual(["A3–B4", "B3–A4"]);
  });

  it("builds matches from pairs without rearranging them", () => {
    const real = fixedPairs(rows([5, 5]), [1, 2], 4, false)!;
    const first = buildFromPairs(real, true).filter((m) => m.round === 1);
    expect(first.map((m) => `${m.home}–${m.away}`)).toEqual(["A1–B4", "B2–A3", "B1–A4", "A2–B3"]);
  });
});
