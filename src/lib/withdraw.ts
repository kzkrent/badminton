import { loserTarget, winnerTarget } from "./playoff";
import { matchWinner, type Game } from "./scoring";
import type { Stage } from "./stages";

export type WithdrawMatch = {
  id: string;
  stage: Stage;
  tour: number;
  slot: number | null;
  home_id: string | null;
  away_id: string | null;
  games: Game[] | null;
  walkover_winner_id: string | null;
  withdrawal: boolean;
};

const decided = (m: WithdrawMatch) => !!m.games?.length || !!m.walkover_winner_id;

/** Matches of the same bracket fed by `m`, with the side and who goes there. */
function targets(all: WithdrawMatch[], m: WithdrawMatch, thirdPlace: boolean) {
  if (m.stage === "group" || m.slot === null) return [];
  const bracket = all.filter((x) => x.stage === m.stage);
  const rounds = Math.max(...bracket.map((x) => x.tour));
  const winner = matchWinner(m);
  const loser = winner ? (winner === m.home_id ? m.away_id : m.home_id) : null;
  return [
    { at: winnerTarget(m.tour, m.slot, rounds), id: winner },
    { at: loserTarget(m.tour, m.slot, rounds, thirdPlace), id: loser },
  ].flatMap(({ at, id }) => {
    const next = at && bracket.find((x) => x.tour === at.round && x.slot === at.slot);
    return next ? [{ next, column: at.side === "home" ? ("home_id" as const) : ("away_id" as const), id }] : [];
  });
}

const changed = (before: WithdrawMatch[], after: WithdrawMatch[]) =>
  after.filter((m, i) => JSON.stringify(m) !== JSON.stringify(before[i]));

/**
 * Every unplayed match of a withdrawn participant becomes a walkover for the opponent, who moves on in the
 * bracket (SPEC 5.4). Played results stay. Returns only the matches that changed.
 */
export function applyWithdrawals(matches: WithdrawMatch[], withdrawn: Set<string>, thirdPlace: boolean): WithdrawMatch[] {
  const all = matches.map((m) => ({ ...m }));
  for (;;) {
    const m = all.find(
      (x) => !decided(x) && x.home_id && x.away_id && (withdrawn.has(x.home_id) || withdrawn.has(x.away_id)),
    );
    if (!m) return changed(matches, all);
    // Both withdrew: somebody has to move on, the next match is lost by walkover anyway.
    m.walkover_winner_id = withdrawn.has(m.home_id!) && !withdrawn.has(m.away_id!) ? m.away_id : m.home_id;
    m.withdrawal = true;
    for (const { next, column, id } of targets(all, m, thirdPlace)) next[column] = id;
  }
}

/**
 * Takes a withdrawal back: clears the automatic walkovers of this participant and everything that followed
 * from them. Null if a real result was already played on top of them.
 */
export function undoWithdrawal(matches: WithdrawMatch[], participantId: string, thirdPlace: boolean): WithdrawMatch[] | null {
  const all = matches.map((m) => ({ ...m }));
  const clear = (m: WithdrawMatch): boolean => {
    for (const { next, column } of targets(all, m, thirdPlace)) {
      if (decided(next) && (!next.withdrawal || !clear(next))) return false;
      next[column] = null;
    }
    m.walkover_winner_id = null;
    m.withdrawal = false;
    return true;
  };
  for (const m of all) {
    if (m.withdrawal && (m.home_id === participantId || m.away_id === participantId) && m.walkover_winner_id !== participantId) {
      if (!clear(m)) return null;
    }
  }
  return changed(matches, all);
}
