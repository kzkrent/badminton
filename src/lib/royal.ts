import { matchWinner, type MatchLike } from "./scoring";
import type { Stage } from "./stages";

/** Royal format (SPEC 5.7): courts of four, partners rotate, the top two of a court go up, the bottom two go down. */
export const ROYAL_SIZES = [4, 8, 16, 32];
export const isRoyalSize = (n: number) => ROYAL_SIZES.includes(n);

/** 4 → 1, 8 → 2, 16 → 3, 32 → 4. */
export const royalRounds = (players: number) => Math.max(1, Math.round(Math.log2(players)) - 1);

/** Singles that settle a tie: to 11 on court 1 of the last round, to 7 everywhere else. */
export const tieTarget = (round: number, court: number, rounds: number) => (round === rounds && court === 1 ? 11 : 7);

export type RoyalMatch = MatchLike & { stage: Stage; tour: number; group_no: number | null; slot: number | null };

type Pairing = { slot: number; home_id: string; home2_id: string; away_id: string; away2_id: string };

/** Three games in which everyone partners everyone once. */
export function courtGames([a, b, c, d]: string[]): Pairing[] {
  return [
    { slot: 1, home_id: a, home2_id: b, away_id: c, away2_id: d },
    { slot: 2, home_id: a, home2_id: c, away_id: b, away2_id: d },
    { slot: 3, home_id: a, home2_id: d, away_id: b, away2_id: c },
  ];
}

export type CourtRow = {
  id: string;
  played: number;
  scored: number;
  conceded: number;
  diff: number;
  /** "2", or "2/3" while tied; null before the first game */
  place: string | null;
};

export type CourtTable = {
  round: number;
  court: number;
  /** Best first */
  rows: CourtRow[];
  /** All three games have a result */
  played: boolean;
  /** Ties that must be settled by singles */
  ties: string[][];
  /** Those of them that aren't settled yet */
  openTies: string[][];
};

const isPlayed = (m: MatchLike) => !!m.games?.length || !!m.walkover_winner_id;
const key = (a: string, b: string) => [a, b].sort().join();

/** Splits into runs of equal rank, best first; the original order is kept inside a run. */
function tiersBy(ids: string[], compare: (a: string, b: string) => number): string[][] {
  const out: string[][] = [];
  for (const id of [...ids].sort(compare)) {
    const last = out[out.length - 1];
    if (last && compare(last[0], id) === 0) last.push(id);
    else out.push([id]);
  }
  return out;
}

/**
 * Table of one court: shuttles scored → difference → singles. A forfeited game counts as target:0.
 * Before the last round only a tie between 2nd and 3rd place matters (who goes up); in the last round every tie does.
 */
export function courtTable(matches: RoyalMatch[], round: number, court: number, rounds: number, target: number): CourtTable {
  const here = matches.filter((m) => m.tour === round && m.group_no === court);
  const games = here.filter((m) => m.stage === "royal").sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0));
  const singles = here.filter((m) => m.stage === "royal_tie" && isPlayed(m));
  const sides = (m: RoyalMatch) => [
    [m.home_id, m.home2_id ?? null].filter((x): x is string => !!x),
    [m.away_id, m.away2_id ?? null].filter((x): x is string => !!x),
  ];
  const ids = games.length ? sides(games[0]).flat() : [];
  const stats = new Map(ids.map((id) => [id, { id, played: 0, scored: 0, conceded: 0, diff: 0 }]));
  for (const m of games) {
    if (!isPlayed(m)) continue;
    const [h, a] = m.walkover_winner_id ? (m.walkover_winner_id === m.home_id ? [target, 0] : [0, target]) : m.games![0];
    sides(m).forEach((side, i) => {
      for (const id of side) {
        const s = stats.get(id);
        if (!s) continue;
        s.played++;
        s.scored += i ? a : h;
        s.conceded += i ? h : a;
        s.diff = s.scored - s.conceded;
      }
    });
  }
  const played = games.length > 0 && games.every(isPlayed);
  const started = games.some(isPlayed);

  const ties: string[][] = [];
  const openTies: string[][] = [];
  const settle = (tier: string[]): string[][] => {
    const won = new Map(tier.map((id) => [id, { wins: 0, diff: 0, scored: 0 }]));
    const done = new Set<string>();
    for (const m of singles) {
      const h = won.get(m.home_id ?? "");
      const a = won.get(m.away_id ?? "");
      if (!h || !a) continue;
      done.add(key(m.home_id!, m.away_id!));
      (matchWinner(m) === m.home_id ? h : a).wins++;
      const [gh, ga] = m.walkover_winner_id ? [0, 0] : m.games![0];
      h.diff += gh - ga;
      a.diff += ga - gh;
      h.scored += gh;
      a.scored += ga;
    }
    if (done.size < (tier.length * (tier.length - 1)) / 2) return [tier];
    return tiersBy(tier, (x, y) => {
      const p = won.get(x)!;
      const q = won.get(y)!;
      return q.wins - p.wins || q.diff - p.diff || q.scored - p.scored;
    });
  };

  let from = 0;
  const tiers = tiersBy(ids, (x, y) => {
    const p = stats.get(x)!;
    const q = stats.get(y)!;
    return q.scored - p.scored || q.diff - p.diff;
  }).flatMap((tier) => {
    const to = from + tier.length; // places from+1 … to
    const matters = tier.length > 1 && (round === rounds || (from < 2 && to > 2));
    from = to;
    if (!played || !matters) return [tier];
    ties.push(tier);
    const settled = settle(tier);
    if (settled.length < tier.length) openTies.push(tier);
    return settled;
  });

  const rows: CourtRow[] = [];
  for (const tier of tiers) {
    const place = started ? tier.map((_, i) => rows.length + 1 + i).join("/") : null;
    rows.push(...tier.map((id) => ({ ...stats.get(id)!, place })));
  }
  return { round, court, rows, played, ties, openTies };
}

/** Singles needed on a court right now, in a stable order. */
export const tieGames = (table: CourtTable) =>
  table.ties.flatMap((ids) => ids.flatMap((a, i) => ids.slice(i + 1).map((b) => ({ home_id: a, away_id: b }))));

/** Tables of every court of a round, by court number. */
export function roundTables(matches: RoyalMatch[], round: number, rounds: number, target: number): CourtTable[] {
  const courts = [...new Set(matches.filter((m) => m.stage === "royal" && m.tour === round).map((m) => m.group_no ?? 0))];
  return courts.sort((a, b) => a - b).map((court) => courtTable(matches, round, court, rounds, target));
}

/** Last round that has been drawn, 0 before the start. */
export const currentRound = (matches: Pick<RoyalMatch, "stage" | "tour">[]) =>
  Math.max(0, ...matches.filter((m) => m.stage === "royal").map((m) => m.tour));

/**
 * Courts of the next round: every block of courts splits into an upper half (1st–2nd places) and a lower half
 * (3rd–4th). The better places of the block's courts, best first, open the half's courts one by one and come back in
 * reverse (1, 2, 2, 1); the other places join a court none of their previous opponents went to. With one court per
 * half its four players come from the two courts above.
 */
export function nextRound(tables: CourtTable[], round: number): string[][] {
  const block = tables.length / 2 ** (round - 1);
  const out: string[][] = [];
  for (let start = 0; start < tables.length; start += block) {
    const courts = tables.slice(start, start + block);
    for (const [lead, second] of [[0, 1], [2, 3]]) {
      const ranked = [...courts].sort(
        (a, b) => b.rows[lead].scored - a.rows[lead].scored || b.rows[lead].diff - a.rows[lead].diff || a.court - b.court,
      );
      const half = block / 2;
      for (let i = 0; i < half; i++) {
        const mirror = half - 1 - i;
        out.push([
          ranked[i].rows[lead].id,
          ranked[block - 1 - i].rows[lead].id,
          ranked[mirror].rows[second].id,
          ranked[block - 1 - mirror].rows[second].id,
        ]);
      }
    }
  }
  return out;
}

/** Final places from the last round: court 1 → 1–4, court 2 → 5–8 … Only courts that are played out. */
export function royalPlaces(matches: RoyalMatch[], players: number, target: number): Map<string, string> {
  const rounds = royalRounds(players);
  return new Map(
    roundTables(matches, rounds, rounds, target)
      .filter((t) => t.played)
      .flatMap((t) =>
        t.rows.map((r) => {
          const places = (r.place ?? "").split("/").map((p) => Number(p) + (t.court - 1) * 4);
          return [r.id, places.join("/")] as const;
        }),
      ),
  );
}
