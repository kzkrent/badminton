import { DEFAULT_POINTS, outcome, type MatchLike, type PointRules } from "./scoring";

/** h2h — mini-table of the tied; diff — shuttle difference; scored — more shuttles won; conceded — fewer lost. */
export const TIE_BREAKS = ["h2h", "diff", "scored", "conceded"] as const;
export type TieBreak = (typeof TIE_BREAKS)[number];
export const DEFAULT_TIE_BREAKS: TieBreak[] = ["h2h", "diff", "conceded"];

export type StandingRules = {
  points: PointRules;
  tieBreaks: TieBreak[];
  /** Draw of lots by participant, 1 = highest; used only when everything else is equal */
  lots: Map<string, number>;
};

const DEFAULT_RULES: StandingRules = { points: DEFAULT_POINTS, tieBreaks: DEFAULT_TIE_BREAKS, lots: new Map() };

/** Rules of a tournament together with the lots drawn for its participants. */
export const standingRules = (
  t: { scoring: PointRules | null; tie_breaks: TieBreak[] | null },
  participants: { id: string; lot: number | null }[],
): StandingRules => ({
  points: t.scoring ?? DEFAULT_POINTS,
  tieBreaks: t.tie_breaks ?? DEFAULT_TIE_BREAKS,
  lots: new Map(participants.flatMap((p) => (p.lot === null ? [] : [[p.id, p.lot] as const]))),
});

export type StandingRow = {
  id: string;
  played: number;
  shuttlesFor: number;
  shuttlesAgainst: number;
  diff: number;
  points: number;
  /** "3", or "5/6" when the tie couldn't be broken; null before any match is played */
  place: string | null;
  /** 0-based sort position */
  order: number;
};

export type Standings = {
  rows: StandingRow[];
  /** Groups of ids that remained fully tied after all tiebreakers. */
  unresolvedTies: string[][];
  /** Full ties settled by a draw of lots, in the drawn order. */
  lotTies: string[][];
};

type Totals = Omit<StandingRow, "place" | "order">;

function totals(ids: string[], matches: MatchLike[], points: PointRules): Map<string, Totals> {
  const t = new Map<string, Totals>(
    ids.map((id) => [id, { id, played: 0, shuttlesFor: 0, shuttlesAgainst: 0, diff: 0, points: 0 }]),
  );
  for (const m of matches) {
    if (!m.home_id || !m.away_id) continue;
    const o = outcome(m, points);
    const home = t.get(m.home_id);
    const away = t.get(m.away_id);
    if (!o || !home || !away) continue;
    home.played++;
    away.played++;
    home.points += o.homePoints;
    away.points += o.awayPoints;
    home.shuttlesFor += o.homeShuttles;
    home.shuttlesAgainst += o.awayShuttles;
    away.shuttlesFor += o.awayShuttles;
    away.shuttlesAgainst += o.homeShuttles;
  }
  for (const r of t.values()) r.diff = r.shuttlesFor - r.shuttlesAgainst;
  return t;
}

/** Splits an ordered list into runs of equal key. */
function groupBy<T>(items: T[], key: (x: T) => number): T[][] {
  const groups: T[][] = [];
  for (const x of items) {
    const last = groups[groups.length - 1];
    if (last && key(last[0]) === key(x)) last.push(x);
    else groups.push([x]);
  }
  return groups;
}

/**
 * Standings (SPEC 6.2–6.3): points → the tournament's tie-break criteria in their order (head-to-head is
 * re-applied to every still-tied subgroup) → draw of lots → shared place.
 */
export function computeStandings(ids: string[], matches: MatchLike[], rules: StandingRules = DEFAULT_RULES): Standings {
  const { points, tieBreaks, lots } = rules;
  const all = totals(ids, matches, points);
  const anyPlayed = [...all.values()].some((r) => r.played > 0);
  const unresolvedTies: string[][] = [];
  const lotTies: string[][] = [];

  const sortBy = (group: string[], key: (id: string) => number) =>
    groupBy(
      [...group].sort((a, b) => key(b) - key(a)),
      key,
    );

  // Returns the group in final order, as tiers of ids that stay tied; criteria before `from` are already equal.
  const resolve = (group: string[], from = 0): string[][] => {
    if (group.length === 1) return [group];
    for (let i = from; i < tieBreaks.length; i++) {
      const c = tieBreaks[i];
      if (c === "h2h") {
        const set = new Set(group);
        const among = matches.filter((m) => !!m.home_id && !!m.away_id && set.has(m.home_id) && set.has(m.away_id));
        const mini = totals(group, among, points);
        const split = sortBy(group, (id) => mini.get(id)!.points);
        // The subgroups are smaller, so their own mini-tables may separate them.
        if (split.length > 1) return split.flatMap((g) => resolve(g, i));
      } else {
        const split = sortBy(group, (id) => {
          const r = all.get(id)!;
          return c === "diff" ? r.diff : c === "scored" ? r.shuttlesFor : -r.shuttlesAgainst;
        });
        if (split.length > 1) return split.flatMap((g) => resolve(g, i + 1));
      }
    }
    const drawn = new Set(group.map((id) => lots.get(id)));
    if (drawn.size === group.length && !drawn.has(undefined)) {
      const ordered = [...group].sort((a, b) => lots.get(a)! - lots.get(b)!);
      lotTies.push(ordered);
      return ordered.map((id) => [id]);
    }
    return [group];
  };

  const byPoints = groupBy(
    [...ids].sort((a, b) => all.get(b)!.points - all.get(a)!.points),
    (id) => all.get(id)!.points,
  );
  const tiers = anyPlayed ? byPoints.flatMap((g) => resolve(g)) : [ids];

  const rows: StandingRow[] = [];
  let position = 1;
  for (const tier of tiers) {
    const place = !anyPlayed
      ? null
      : tier.length === 1
        ? String(position)
        : tier.map((_, i) => position + i).join("/");
    if (anyPlayed && tier.length > 1) unresolvedTies.push(tier);
    for (const id of tier) rows.push({ ...all.get(id)!, place, order: rows.length });
    position += tier.length;
  }
  return { rows, unresolvedTies, lotTies };
}
