import { fullName, lastName, type Gender, type Player } from "./players";
import type { PlayoffSettings, RoundRules } from "./playoff";
import type { PointRules } from "./scoring";
import type { Stage } from "./stages";
import type { TieBreak } from "./standings";

/** ANY — pairs of any composition (M+M, F+F or M+F) in one tournament. */
export type Discipline = "M" | "F" | "MF" | "MM" | "FF" | "ANY";
/** one_game — only in the royal format, never stored */
export type MatchFormat = "two_games" | "best_of_three" | "one_game";
export type TournamentType = "league" | "groups_playoff" | "royal";
export type TournamentStatus = "draft" | "announced" | "active" | "finished";

/** Before the draw: participants and format can still change. */
export const isPreStart = (s: TournamentStatus) => s === "draft" || s === "announced";

export const DISCIPLINES: Discipline[] = ["M", "F", "MF", "MM", "FF", "ANY"];
/** Royal format: who plays; the pairs change every game */
export const ROYAL_DISCIPLINES: Discipline[] = ["ANY", "MM", "FF"];

export type Tournament = {
  id: string;
  name_ru: string;
  name_en: string | null;
  type: TournamentType;
  rounds: 1 | 2;
  discipline: Discipline;
  match_format: MatchFormat;
  game_target: 15 | 21;
  balance: boolean;
  balance_cap: number | null;
  starts_on: string | null;
  ends_on: string | null;
  status: TournamentStatus;
  /** Elo K multiplier, 0..3 (SPEC 8) */
  rating_weight: number;
  /** Path in the tournament-photos bucket */
  cover_path: string | null;
  venue_ru: string | null;
  venue_en: string | null;
  /** "HH:MM:SS" */
  start_time: string | null;
  announcement_ru: string | null;
  announcement_en: string | null;
  registration_contact: string | null;
  organizer_id: string | null;
  /** groups_playoff only */
  groups_count: number | null;
  advance_per_group: number | null;
  group_seeding: "rating" | "random" | "manual" | null;
  third_place: boolean;
  /** complete the bracket with the best of the next places instead of byes */
  fill_bracket: boolean;
  /** pairs set by group places (A1–B4) and known in advance; false = seeded by results */
  fixed_bracket: boolean;
  playoff_settings: PlayoffSettings | null;
  /** bracket B for those who didn't reach the playoff */
  plate: boolean;
  plate_settings: RoundRules | null;
  /** table points; null = 3-2-1 */
  scoring: PointRules | null;
  /** tie-break criteria in order; null = the default order */
  tie_breaks: TieBreak[] | null;
};

export const TOURNAMENT_COLUMNS =
  "id, name_ru, name_en, type, rounds, discipline, match_format, game_target, balance, balance_cap, starts_on, ends_on, status, rating_weight, cover_path, venue_ru, venue_en, start_time, announcement_ru, announcement_en, registration_contact, organizer_id, groups_count, advance_per_group, group_seeding, third_place, fill_bracket, fixed_bracket, playoff_settings, plate, plate_settings, scoring, tie_breaks";

export type Participant = {
  id: string;
  tournament_id: string;
  team_name: string | null;
  team_name_en: string | null;
  /** groups_playoff: 1-based group; royal: court of the first round */
  group_no: number | null;
  withdrawn: boolean;
  /** draw of lots among fully tied, 1 = highest */
  lot: number | null;
  player1: Player;
  player2: Player | null;
};

export const PARTICIPANT_COLUMNS = `id, tournament_id, team_name, team_name_en, group_no, withdrawn, lot,
  player1:players!participants_player1_id_fkey(*),
  player2:players!participants_player2_id_fkey(*)`;

export type Match = {
  id: string;
  tour: number;
  position: number;
  /** null in bracket matches whose participants aren't known yet */
  home_id: string | null;
  away_id: string | null;
  stage: Stage;
  /** royal: court (tour = round) */
  group_no: number | null;
  /** partners of home / away, royal only */
  home2_id: string | null;
  away2_id: string | null;
  /** brackets: position in the round (tour = round); slot 1 of the last round is the 3rd-place match */
  slot: number | null;
  games: [number, number][] | null;
  walkover_winner_id: string | null;
  /** the walkover came from a withdrawal */
  withdrawal: boolean;
};

export const MATCH_COLUMNS = "id, tour, position, home_id, away_id, home2_id, away2_id, games, walkover_winner_id, stage, group_no, slot, withdrawal";

export const isDoubles = (d: Discipline) => d !== "M" && d !== "F";

/** Required genders of the lineup, in any order; null = any gender. */
const LINEUP: Record<Discipline, (Gender | null)[]> = {
  M: ["M"],
  F: ["F"],
  MF: ["M", "F"],
  MM: ["M", "M"],
  FF: ["F", "F"],
  ANY: [null, null],
};

export type LineupError = "size" | "gender" | "samePlayer";

/** Gender each player slot must have when picking a lineup; null = any. In the royal format players enter alone. */
export const lineupSlots = (d: Discipline, type: TournamentType = "league") =>
  type === "royal" ? LINEUP[d].slice(0, 1) : LINEUP[d];

export function validateLineup(
  discipline: Discipline,
  players: Pick<Player, "id" | "gender">[],
  type?: TournamentType,
): LineupError | null {
  const need = lineupSlots(discipline, type);
  if (players.length !== need.length) return "size";
  if (players.length === 2 && players[0].id === players[1].id) return "samePlayer";
  if (need.every((g) => g === null)) return null;
  const have = players.map((p) => p.gender).sort();
  return have.join() === [...need].sort().join() ? null : "gender";
}

export const tournamentVenue = (t: Pick<Tournament, "venue_ru" | "venue_en">, locale: string) =>
  (locale === "en" && t.venue_en) || t.venue_ru;

export const tournamentAnnouncement = (t: Pick<Tournament, "announcement_ru" | "announcement_en">, locale: string) =>
  (locale === "en" ? t.announcement_en || t.announcement_ru : t.announcement_ru || t.announcement_en) ?? "";

export function tournamentName(t: Pick<Tournament, "name_ru" | "name_en">, locale: string) {
  return (locale === "en" && t.name_en) || t.name_ru;
}

/** Display name: singles — player's name; doubles — team name or "Last1 / Last2". */
export function participantName(p: Participant, locale: string): string {
  if (!p.player2) return fullName(p.player1, locale);
  const team = (locale === "en" && p.team_name_en) || p.team_name;
  return team || `${lastName(p.player1, locale) || fullName(p.player1, locale)} / ${lastName(p.player2, locale) || fullName(p.player2, locale)}`;
}

/** Second line under a team name: "Name1 / Name2". */
export function participantMembers(p: Participant, locale: string): string | null {
  if (!p.player2) return null;
  return `${fullName(p.player1, locale)} / ${fullName(p.player2, locale)}`;
}

/** Two players shown as one side of a royal game. */
export const asPair = (a: Participant, b: Participant): Participant => ({
  ...a,
  team_name: null,
  team_name_en: null,
  withdrawn: false,
  player2: b.player1,
});

/** Both sides of a match for display, with partners joined; undefined while a side isn't known. */
export function matchSides(
  m: Pick<Match, "home_id" | "away_id" | "home2_id" | "away2_id">,
  byId: Map<string, Participant>,
): [Participant | undefined, Participant | undefined] {
  const side = (id: string | null, partner: string | null) => {
    const p = byId.get(id ?? "");
    const q = byId.get(partner ?? "");
    return p && q ? asPair(p, q) : p;
  };
  return [side(m.home_id, m.home2_id), side(m.away_id, m.away2_id)];
}

/** Can the given staff role still change this tournament? */
export function canEdit(role: "owner" | "admin" | undefined, status: TournamentStatus) {
  return role === "owner" || (role === "admin" && status !== "finished");
}
