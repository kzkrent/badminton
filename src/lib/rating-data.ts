import { cache } from "react";
import { createClient } from "./supabase/server";
import { computeRatings, matchCategory, type RatingMatch } from "./rating";
import type { Game } from "./scoring";
import type { Stage } from "./stages";
import type { Discipline } from "./tournaments";

type TournamentRow = {
  id: string;
  discipline: Discipline;
  starts_on: string | null;
  created_at: string;
  rating_weight: number;
};
type ParticipantRow = { id: string; player1_id: string; player2_id: string | null };
type MatchRow = {
  id: string;
  tournament_id: string;
  stage: Stage;
  tour: number;
  position: number;
  home_id: string;
  away_id: string;
  home2_id: string | null;
  away2_id: string | null;
  games: Game[] | null;
};

/** All ratings, recomputed from every played non-walkover match (SPEC 8). Cached per request. */
export const loadRatings = cache(async () => {
  const supabase = await createClient();
  const [{ data: ts }, { data: ps }, { data: ms }, { data: players }] = await Promise.all([
    supabase.from("tournaments").select("id, discipline, starts_on, created_at, rating_weight").neq("status", "draft"),
    supabase.from("participants").select("id, player1_id, player2_id"),
    supabase
      .from("matches")
      .select("id, tournament_id, stage, tour, position, home_id, away_id, home2_id, away2_id, games")
      .neq("stage", "royal_tie")
      .not("games", "is", null)
      .is("walkover_winner_id", null),
    supabase.from("players").select("id, rating, gender"),
  ]);

  const tournaments = new Map(((ts ?? []) as TournamentRow[]).map((t) => [t.id, t]));
  const participants = new Map(((ps ?? []) as ParticipantRow[]).map((p) => [p.id, p]));
  const side = (id: string) => {
    const p = participants.get(id);
    return p ? [p.player1_id, p.player2_id].filter((x): x is string => !!x) : [];
  };
  const when = (t: TournamentRow) => t.starts_on ?? t.created_at.slice(0, 10);

  const genderOf = new Map(((players ?? []) as { id: string; gender: "M" | "F" }[]).map((p) => [p.id, p.gender]));
  const sidePlayers = (id: string, partner: string | null) => [...side(id), ...(partner ? side(partner) : [])];
  const genders = (ids: string[]) => ids.map((id) => genderOf.get(id) ?? "M");

  const matches: RatingMatch[] = ((ms ?? []) as MatchRow[])
    .filter((m) => tournaments.has(m.tournament_id) && m.games?.length)
    .sort((a, b) => {
      const ta = tournaments.get(a.tournament_id)!;
      const tb = tournaments.get(b.tournament_id)!;
      return (
        when(ta).localeCompare(when(tb)) ||
        ta.created_at.localeCompare(tb.created_at) ||
        // group stage before the brackets ("group" < "plate" < "playoff"; nobody plays in both brackets)
        a.stage.localeCompare(b.stage) ||
        a.tour - b.tour ||
        a.position - b.position
      );
    })
    .map((m) => {
      const home = sidePlayers(m.home_id, m.home2_id);
      const away = sidePlayers(m.away_id, m.away2_id);
      return {
        id: m.id,
        tournamentId: m.tournament_id,
        category: matchCategory(tournaments.get(m.tournament_id)!.discipline, genders(home), genders(away)),
        home,
        away,
        games: m.games!,
        weight: Number(tournaments.get(m.tournament_id)!.rating_weight ?? 1),
      };
    })
    .filter((m) => m.home.length && m.away.length);

  const seeds = new Map(
    ((players ?? []) as { id: string; rating: number | null }[]).map((p) => [p.id, p.rating === null ? null : Number(p.rating)]),
  );
  return computeRatings(matches, seeds);
});
