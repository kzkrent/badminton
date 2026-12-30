import { groupLetter } from "./groups";
import { bracketOrder, nextPowerOfTwo, rankWildcards, seedQualifiers, type GroupRow, type Qualifier } from "./playoff";
import type { TieBreak } from "./standings";

/**
 * Bracket known before the groups are played (SPEC 5.6): pairs are set by group places (A1–B4), not by points.
 * Seeds go tier by tier (all 1st places, all 2nd …); inside a tier groups are arranged so that participants of one
 * group meet as late as possible.
 */
export type BracketSlot =
  | { group: number; place: number }
  /** best of the next places, in the playoff */
  | { extra: number }
  /** bracket B: one of those on this place who didn't get an extra spot */
  | { rest: number; place: number }
  | null;

/** Cheapest one-to-one assignment (Hungarian algorithm); result[row] = column. */
function assign(cost: number[][]): number[] {
  const n = cost.length;
  const u = Array(n + 1).fill(0);
  const v = Array(n + 1).fill(0);
  const match = Array(n + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    const way = Array(n + 1).fill(0);
    const min = Array(n + 1).fill(Infinity);
    const used = Array(n + 1).fill(false);
    match[0] = i;
    let col = 0;
    do {
      used[col] = true;
      const row = match[col];
      let delta = Infinity;
      let next = 0;
      for (let j = 1; j <= n; j++) {
        if (used[j]) continue;
        const c = cost[row - 1][j - 1] - u[row] - v[j];
        if (c < min[j]) {
          min[j] = c;
          way[j] = col;
        }
        if (min[j] < delta) {
          delta = min[j];
          next = j;
        }
      }
      for (let j = 0; j <= n; j++) {
        if (used[j]) {
          u[match[j]] += delta;
          v[j] -= delta;
        } else min[j] -= delta;
      }
      col = next;
    } while (match[col] !== 0);
    while (col) {
      match[col] = match[way[col]];
      col = way[col];
    }
  }
  const out = Array(n).fill(0);
  for (let j = 1; j <= n; j++) out[match[j] - 1] = j - 1;
  return out;
}

/** Puts members of `groups` on `seeds` (0-based), keeping them away from group mates already in the bracket. */
function spread(groups: number[], seeds: number[], placed: Map<number, number>, size: number): number[] {
  const line = new Map(bracketOrder(size).map((seed, i) => [seed - 1, i]));
  const rounds = Math.log2(size);
  const meeting = (a: number, b: number) => {
    let r = 1;
    while (line.get(a)! >> r !== line.get(b)! >> r) r++;
    return r;
  };
  // Each earlier round of a meeting outweighs all later ones; the natural order decides between equals.
  const cost = groups.map((g, i) =>
    seeds.map(
      (seed, j) =>
        [...placed].filter(([, other]) => other === g).reduce((sum, [s]) => sum + 1e4 * 100 ** (rounds - meeting(seed, s)), 0) +
        Math.abs(i - j),
    ),
  );
  return assign(cost).map((j) => seeds[j]);
}

/** Who stands on each seed: a group place, one of the extra qualifiers (at most `extras`), or nobody (bye). */
export function bracketPlan(groups: number[], advance: number, fill: boolean, extras = Infinity): BracketSlot[] {
  const direct = groups.length * advance;
  const size = nextPowerOfTwo(direct);
  const slots: BracketSlot[] = Array(size).fill(null);
  const placed = new Map<number, number>();
  for (let place = 1; place <= advance; place++) {
    const seeds = groups.map((_, i) => (place - 1) * groups.length + i);
    const at = spread(groups, seeds, placed, size);
    groups.forEach((group, i) => {
      slots[at[i]] = { group, place };
      placed.set(at[i], group);
    });
  }
  if (fill) for (let i = direct; i < Math.min(size, direct + extras); i++) slots[i] = { extra: i - direct + 1 };
  return slots;
}

/**
 * Bracket B by the same principle: everyone below the qualifying places, tier by tier. `extras` of the next places
 * go to the playoff; if they take only a part of a tier, it isn't known yet who of it stays, so those seeds are "rest".
 */
export function platePlan(rows: Pick<GroupRow, "group" | "place">[], advance: number, extras: number): BracketSlot[] {
  const outside = rows.filter((r) => r.place > advance);
  const total = outside.length - extras;
  if (total < 2) return [];
  const size = nextPowerOfTwo(total);
  const slots: BracketSlot[] = Array(size).fill(null);
  const placed = new Map<number, number>();
  let gone = extras;
  let next = 0;
  for (const place of [...new Set(outside.map((r) => r.place))].sort((a, b) => a - b)) {
    const groups = outside.filter((r) => r.place === place).map((r) => r.group).sort((a, b) => a - b);
    const left = Math.max(0, groups.length - gone);
    if (left === groups.length) {
      const at = spread(groups, groups.map((_, i) => next + i), placed, size);
      groups.forEach((group, i) => {
        slots[at[i]] = { group, place };
        placed.set(at[i], group);
      });
    } else {
      for (let i = 0; i < left; i++) slots[next + i] = { rest: i + 1, place };
    }
    gone = Math.max(0, gone - groups.length);
    next += left;
  }
  return slots;
}

/** Real pairs of bracket B on the planned places; "rest" seeds are filled away from their own group. */
export function platePairs(
  rows: GroupRow[],
  qualified: Set<string>,
  advance: number,
  tiebreak?: Map<string, number>,
  criteria?: TieBreak[],
): [Qualifier | null, Qualifier | null][] {
  const extras = rows.filter((r) => r.place > advance && qualified.has(r.id)).length;
  const plan = platePlan(rows, advance, extras);
  const seeds: (Qualifier | null)[] = plan.map((s) => {
    const row = s && "group" in s ? rows.find((r) => r.group === s.group && r.place === s.place) : undefined;
    return row ? { id: row.id, group: row.group } : null;
  });
  const free = plan.flatMap((s, i) => (s && "rest" in s ? [i] : []));
  if (free.length) {
    const place = (plan[free[0]] as { place: number }).place;
    const rest = rankWildcards(rows, advance, tiebreak, criteria).filter((r) => r.place === place && !qualified.has(r.id));
    const placed = new Map(seeds.flatMap((s, i) => (s ? [[i, s.group] as const] : [])));
    const at = spread(rest.map((r) => r.group), free, placed, seeds.length);
    rest.forEach((r, i) => (seeds[at[i]] = { id: r.id, group: r.group }));
  }
  return seedPairs(seeds);
}

/** First-round pairs of a seeded list. */
export function seedPairs<T>(seeds: (T | null)[]): [T | null, T | null][] {
  const order = bracketOrder(seeds.length);
  return Array.from({ length: seeds.length / 2 }, (_, i) => [seeds[order[2 * i] - 1], seeds[order[2 * i + 1] - 1]]);
}

/**
 * The planned pairs with real participants. Extra qualifiers take the free seeds, away from their own group.
 * A place nobody holds (withdrawals) is a bye. Null if that leaves a pair empty: then seed by results instead.
 */
export function fixedPairs(
  rows: GroupRow[],
  groups: number[],
  advance: number,
  fill: boolean,
  tiebreak?: Map<string, number>,
  criteria?: TieBreak[],
): [Qualifier | null, Qualifier | null][] | null {
  const plan = bracketPlan(groups, advance, false);
  const seeds: (Qualifier | null)[] = plan.map((s) => {
    const row = s && "group" in s ? rows.find((r) => r.group === s.group && r.place === s.place) : undefined;
    return row ? { id: row.id, group: row.group } : null;
  });
  if (fill) {
    const free = seeds.flatMap((s, i) => (s ? [] : [i]));
    const extra = rankWildcards(rows, advance, tiebreak, criteria).slice(0, free.length);
    const placed = new Map(seeds.flatMap((s, i) => (s ? [[i, s.group] as const] : [])));
    const at = spread(extra.map((r) => r.group), free.slice(0, extra.length), placed, seeds.length);
    extra.forEach((r, i) => (seeds[at[i]] = { id: r.id, group: r.group }));
  }
  const pairs = seedPairs(seeds);
  return pairs.some(([a, b]) => !a && !b) ? null : pairs;
}

/** Everyone the playoff would take now, for highlighting in the group tables. */
export const qualifiedIds = (rows: GroupRow[], groups: number[], advance: number, fill: boolean, fixed: boolean, criteria?: TieBreak[]) => {
  const pairs = fixed ? fixedPairs(rows, groups, advance, fill, undefined, criteria) : null;
  const list = pairs ? pairs.flat().filter((q) => !!q) : seedQualifiers(rows, advance, fill, undefined, criteria);
  return new Set(list.map((q) => q.id));
};

/** "A1" for a group place. */
export const slotLabel = (s: { group: number; place: number }) => `${groupLetter(s.group)}${s.place}`;
