import { groupOutPlaces, playoffPlaces, type GroupRow } from "./playoff";
import { matchWinner, type MatchLike } from "./scoring";
import { computeStandings, type StandingRules } from "./standings";

/**
 * group — round robin; playoff — the main bracket; plate — bracket B for those who didn't reach it;
 * royal — games with rotating partners; royal_tie — singles that settle a tie on a royal court.
 */
export type Stage = "group" | "playoff" | "plate" | "royal" | "royal_tie";

type GroupMember = { id: string; group_no: number | null };
type GroupMatch = MatchLike & { stage: Stage; group_no: number | null };
type StageMatch = GroupMatch & { tour: number; slot: number | null };

export const inStage = <M extends { stage: Stage }>(matches: M[], stage: Stage) => matches.filter((m) => m.stage === stage);

/** Standings of every group, in group order. */
export function groupTables<P extends GroupMember, M extends GroupMatch>(
  participants: P[],
  matches: M[],
  rules?: StandingRules,
) {
  const groupMatches = inStage(matches, "group");
  const numbers = [...new Set(participants.map((p) => p.group_no).filter((g): g is number => !!g))].sort((a, b) => a - b);
  return numbers.map((group) => {
    const members = participants.filter((p) => p.group_no === group);
    const ms = groupMatches.filter((m) => m.group_no === group);
    return { group, members, matches: ms, standings: computeStandings(members.map((p) => p.id), ms, rules) };
  });
}

export const groupRows = (tables: ReturnType<typeof groupTables>): GroupRow[] =>
  tables.flatMap(({ group, standings }) =>
    standings.rows.map((r) => ({
      id: r.id,
      group,
      place: r.order + 1,
      played: r.played,
      points: r.points,
      diff: r.diff,
      against: r.shuttlesAgainst,
      scored: r.shuttlesFor,
    })),
  );

/** Everyone who appears in a bracket. */
export const bracketMembers = (matches: Pick<MatchLike, "home_id" | "away_id">[]) =>
  new Set(matches.flatMap((m) => [m.home_id, m.away_id]).filter((x): x is string => !!x));

function bracketPlaces(matches: StageMatch[], offset: number) {
  if (!matches.length) return new Map<string, string>();
  return playoffPlaces(
    matches.map((m) => ({ round: m.tour, slot: m.slot ?? 0, home: m.home_id, away: m.away_id, winner: matchWinner(m) })),
    Math.max(...matches.map((m) => m.tour)),
    { total: bracketMembers(matches).size, offset },
  );
}

/**
 * Places in a groups + playoff tournament (SPEC 5.6): the main bracket, then bracket B, then those in
 * neither by group place. Empty until the playoff is built.
 */
export function finalPlaces(participants: GroupMember[], matches: StageMatch[], rules?: StandingRules): Map<string, string> {
  const playoff = inStage(matches, "playoff");
  const plate = inStage(matches, "plate");
  if (!playoff.length) return new Map();
  const main = bracketMembers(playoff);
  return new Map([
    ...bracketPlaces(playoff, 0),
    ...bracketPlaces(plate, main.size),
    ...groupOutPlaces(groupRows(groupTables(participants, matches, rules)), new Set([...main, ...bracketMembers(plate)])),
  ]);
}
