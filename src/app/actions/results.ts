"use server";

import { revalidatePath } from "next/cache";
import { getStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { matchWinner, maxGames, validateMatch, type Game } from "@/lib/scoring";
import { DEFAULT_PLATE_RULES, loserTarget, roundKey, rulesFor, winnerTarget, type PlayoffSettings } from "@/lib/playoff";
import type { Stage } from "@/lib/stages";
import { courtTable, royalRounds, tieGames, tieTarget, type RoyalMatch } from "@/lib/royal";
import { applyWithdrawals, undoWithdrawal, type WithdrawMatch } from "@/lib/withdraw";
import type { MatchFormat, Tournament } from "@/lib/tournaments";

export type ResultState = {
  error?: "forbidden" | "generic" | "count" | "game" | "empty" | "notReady" | "nextPlayed" | "nextRound";
  gameIndex?: number;
  saved?: number;
};

export type WithdrawState = { error?: "forbidden" | "generic" | "nextPlayed" };

type Rules = { match_format: MatchFormat; game_target: number; balance: boolean; balance_cap: number | null };

const isRoyal = (stage: Stage) => stage === "royal" || stage === "royal_tie";

type EditMatch = {
  id: string;
  tournament_id: string;
  home_id: string | null;
  away_id: string | null;
  stage: Stage;
  group_no: number | null;
  tour: number;
  slot: number | null;
  games: Game[] | null;
  walkover_winner_id: string | null;
};

async function loadForEdit(matchId: string) {
  const staff = await getStaff();
  if (!staff) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("matches")
    .select(
      "id, tournament_id, home_id, away_id, stage, group_no, tour, slot, games, walkover_winner_id, tournament:tournaments(status, match_format, game_target, balance, balance_cap, playoff_settings, plate_settings, third_place)",
    )
    .eq("id", matchId)
    .maybeSingle();
  if (!data) return null;
  const t = data.tournament as unknown as Pick<
    Tournament,
    "status" | "match_format" | "game_target" | "balance" | "balance_cap" | "playoff_settings" | "plate_settings" | "third_place"
  >;
  // Results are entered while the tournament runs; only the owner may correct a finished one.
  const allowed = t.status === "active" || (t.status === "finished" && staff.role === "owner");
  if (!allowed) return null;
  const match = data as unknown as EditMatch;

  let rules: Rules = t;
  let rounds = 0;
  if (isRoyal(match.stage)) {
    const { count } = await supabase
      .from("participants")
      .select("id", { count: "exact", head: true })
      .eq("tournament_id", match.tournament_id);
    rounds = royalRounds(count ?? 0);
    rules =
      match.stage === "royal"
        ? { ...t, match_format: "one_game" }
        : { match_format: "one_game", game_target: tieTarget(match.tour, match.group_no ?? 0, rounds), balance: false, balance_cap: null };
  } else if (match.stage !== "group") {
    const { data: last } = await supabase
      .from("matches")
      .select("tour")
      .eq("tournament_id", match.tournament_id)
      .eq("stage", match.stage)
      .order("tour", { ascending: false })
      .limit(1)
      .maybeSingle();
    rounds = last?.tour ?? match.tour;
    rules =
      match.stage === "plate"
        ? (t.plate_settings ?? DEFAULT_PLATE_RULES)
        : rulesFor(t.playoff_settings as PlayoffSettings | null, roundKey(match.tour, rounds, match.slot ?? 0));
  }
  return { supabase, match, t, rules, rounds };
}

type Ctx = NonNullable<Awaited<ReturnType<typeof loadForEdit>>>;

/** Next matches of the same bracket fed by this one (winner → next round, semifinal loser → 3rd-place match). */
async function feeds(ctx: Ctx) {
  const { supabase, match, t, rounds } = ctx;
  if (match.stage === "group" || isRoyal(match.stage) || match.slot === null) return [];
  const targets = [
    { kind: "winner" as const, at: winnerTarget(match.tour, match.slot, rounds) },
    { kind: "loser" as const, at: loserTarget(match.tour, match.slot, rounds, t.third_place) },
  ].filter((x) => x.at);
  const out = [];
  for (const { kind, at } of targets) {
    const { data } = await supabase
      .from("matches")
      .select("id, home_id, away_id, games, walkover_winner_id")
      .eq("tournament_id", match.tournament_id)
      .eq("stage", match.stage)
      .eq("tour", at!.round)
      .eq("slot", at!.slot)
      .maybeSingle();
    if (data) out.push({ kind, side: at!.side, next: data as Omit<EditMatch, "stage" | "group_no" | "tour" | "slot" | "tournament_id"> });
  }
  return out;
}

const decided = (m: { games: Game[] | null; walkover_winner_id: string | null }) =>
  !!m.games?.length || !!m.walkover_winner_id;

/** Puts winner / loser into the next matches; refuses if a next match already has a result. */
async function propagate(ctx: Ctx, winner: string | null): Promise<ResultState | null> {
  const { supabase, match } = ctx;
  const loser = winner ? (winner === match.home_id ? match.away_id : match.home_id) : null;
  const links = await feeds(ctx);
  for (const { kind, side, next } of links) {
    const value = kind === "winner" ? winner : loser;
    const column = side === "home" ? "home_id" : "away_id";
    if (next[column] === value) continue;
    if (decided(next)) return { error: "nextPlayed" };
  }
  for (const { kind, side, next } of links) {
    const value = kind === "winner" ? winner : loser;
    const column = side === "home" ? "home_id" : "away_id";
    if (next[column] === value) continue;
    const { error } = await supabase.from("matches").update({ [column]: value }).eq("id", next.id);
    if (error) return { error: "generic" };
  }
  return null;
}

type Db = Awaited<ReturnType<typeof createClient>>;

/** Everything a withdrawal can touch. */
async function loadWithdrawalData(supabase: Db, tournamentId: string) {
  const [{ data: ms }, { data: ps }, { data: t }] = await Promise.all([
    supabase
      .from("matches")
      .select("id, stage, tour, slot, home_id, away_id, games, walkover_winner_id, withdrawal")
      .eq("tournament_id", tournamentId)
      .order("tour")
      .order("position"),
    supabase.from("participants").select("id").eq("tournament_id", tournamentId).eq("withdrawn", true),
    supabase.from("tournaments").select("status, third_place").eq("id", tournamentId).maybeSingle(),
  ]);
  return {
    matches: (ms ?? []) as WithdrawMatch[],
    withdrawn: new Set((ps ?? []).map((p) => p.id as string)),
    tournament: t as Pick<Tournament, "status" | "third_place"> | null,
  };
}

async function writeMatches(supabase: Db, changed: WithdrawMatch[]) {
  for (const { id, home_id, away_id, walkover_winner_id, withdrawal } of changed) {
    const { error } = await supabase.from("matches").update({ home_id, away_id, walkover_winner_id, withdrawal }).eq("id", id);
    if (error) return false;
  }
  return true;
}

/** Gives walkovers against everyone who withdrew, following the bracket. */
async function settleWithdrawals(supabase: Db, tournamentId: string) {
  const { matches, withdrawn, tournament } = await loadWithdrawalData(supabase, tournamentId);
  if (!withdrawn.size || !tournament) return true;
  return writeMatches(supabase, applyWithdrawals(matches, withdrawn, tournament.third_place));
}

/** A changed group result voids the lots drawn in that group (or league). */
async function voidLots({ supabase, match }: Ctx) {
  if (match.stage !== "group") return;
  let query = supabase.from("participants").update({ lot: null }).eq("tournament_id", match.tournament_id).not("lot", "is", null);
  if (match.group_no !== null) query = query.eq("group_no", match.group_no);
  await query;
}

/**
 * A changed result changes who goes up and down (SPEC 5.7): the next round is dropped to be drawn again,
 * unless it already has results.
 */
async function dropLaterRounds({ supabase, match }: Ctx): Promise<ResultState | null> {
  const { count: played } = await supabase
    .from("matches")
    .select("id", { count: "exact", head: true })
    .eq("tournament_id", match.tournament_id)
    .gt("tour", match.tour)
    .or("games.not.is.null,walkover_winner_id.not.is.null");
  if (played) return { error: "nextRound" };
  const { error } = await supabase.from("matches").delete().eq("tournament_id", match.tournament_id).gt("tour", match.tour);
  return error ? { error: "generic" } : null;
}

/** Creates the singles a royal court needs after its last game, and removes those no longer needed. */
async function syncTies({ supabase, match, t, rounds }: Ctx) {
  const { data } = await supabase
    .from("matches")
    .select("id, stage, tour, group_no, slot, home_id, home2_id, away_id, away2_id, games, walkover_winner_id")
    .eq("tournament_id", match.tournament_id)
    .eq("tour", match.tour)
    .eq("group_no", match.group_no);
  const matches = (data ?? []) as (RoyalMatch & { id: string })[];
  const needed = tieGames(courtTable(matches, match.tour, match.group_no ?? 0, rounds, t.game_target));
  const pair = (m: { home_id: string | null; away_id: string | null }) => [m.home_id, m.away_id].sort().join();
  const singles = matches.filter((m) => m.stage === "royal_tie");
  const wanted = new Set(needed.map(pair));
  const extra = singles.filter((m) => !wanted.has(pair(m)));
  if (extra.length) {
    const { error } = await supabase.from("matches").delete().in("id", extra.map((m) => m.id));
    if (error) return false;
  }
  const kept = singles.filter((m) => wanted.has(pair(m)));
  const have = new Set(kept.map(pair));
  const used = new Set(kept.map((m) => m.slot));
  const free = [1, 2, 3, 4, 5, 6].filter((s) => !used.has(s));
  const rows = needed
    .filter((n) => !have.has(pair(n)))
    .map((n, i) => ({
      ...n,
      tournament_id: match.tournament_id,
      stage: "royal_tie",
      tour: match.tour,
      group_no: match.group_no,
      slot: free[i],
      position: 1000 + (match.group_no ?? 0) * 10 + free[i],
    }));
  if (!rows.length) return true;
  const { error } = await supabase.from("matches").insert(rows);
  // 23505: someone saving at the same moment has already created them.
  return !error || error.code === "23505";
}

/** Withdraws a participant: results so far stay, every unplayed match is lost by walkover (SPEC 5.4). */
export async function withdrawParticipant(tournamentId: string, participantId: string): Promise<WithdrawState> {
  if (!(await getStaff())) return { error: "forbidden" };
  const supabase = await createClient();
  const { tournament } = await loadWithdrawalData(supabase, tournamentId);
  if (tournament?.status !== "active") return { error: "forbidden" };
  const { data, error } = await supabase
    .from("participants")
    .update({ withdrawn: true })
    .eq("id", participantId)
    .eq("tournament_id", tournamentId)
    .select("id");
  if (error || !data?.length) return { error: "generic" };
  const ok = await settleWithdrawals(supabase, tournamentId);
  revalidatePath("/[locale]", "layout");
  return ok ? {} : { error: "generic" };
}

/** Takes a withdrawal back, unless a real result already followed from it. */
export async function reinstateParticipant(tournamentId: string, participantId: string): Promise<WithdrawState> {
  if (!(await getStaff())) return { error: "forbidden" };
  const supabase = await createClient();
  const { tournament, matches } = await loadWithdrawalData(supabase, tournamentId);
  if (tournament?.status !== "active") return { error: "forbidden" };
  const changed = undoWithdrawal(matches, participantId, tournament.third_place);
  if (!changed) return { error: "nextPlayed" };
  const { error } = await supabase
    .from("participants")
    .update({ withdrawn: false })
    .eq("id", participantId)
    .eq("tournament_id", tournamentId);
  if (error || !(await writeMatches(supabase, changed))) return { error: "generic" };
  // Others who withdrew may meet the returned participant's opponents again.
  const ok = await settleWithdrawals(supabase, tournamentId);
  revalidatePath("/[locale]", "layout");
  return ok ? {} : { error: "generic" };
}

export async function saveResult(matchId: string, prev: ResultState, fd: FormData): Promise<ResultState> {
  const ctx = await loadForEdit(matchId);
  if (!ctx) return { error: "forbidden" };
  const { supabase, match, rules } = ctx;
  if (!match.home_id || !match.away_id) return { error: "notReady" };

  let update: { games: Game[] | null; walkover_winner_id: string | null };
  const walkover = String(fd.get("walkover") ?? "");
  if (walkover === "home" || walkover === "away") {
    update = { games: null, walkover_winner_id: walkover === "home" ? match.home_id : match.away_id };
  } else {
    const games: Game[] = [];
    for (let i = 0; i < maxGames(rules.match_format); i++) {
      const h = String(fd.get(`g${i}_h`) ?? "").trim();
      const a = String(fd.get(`g${i}_a`) ?? "").trim();
      if (h === "" && a === "") continue;
      games.push([Number(h), Number(a)]);
    }
    if (games.length === 0) return { error: "empty" };
    const err = validateMatch(games, rules.match_format, {
      target: rules.game_target,
      balance: rules.balance,
      cap: rules.balance_cap,
    });
    if (err) return err.code === "game" ? { error: "game", gameIndex: err.index } : { error: "count" };
    update = { games, walkover_winner_id: null };
  }

  if (isRoyal(match.stage)) {
    const blocked = await dropLaterRounds(ctx);
    if (blocked) return blocked;
  } else if (match.stage !== "group") {
    const blocked = await propagate(ctx, matchWinner({ ...match, ...update }));
    if (blocked) return blocked;
  }
  const { error } = await supabase.from("matches").update({ ...update, withdrawal: false }).eq("id", matchId);
  if (error) return { error: "generic" };
  if (isRoyal(match.stage)) {
    const synced = match.stage === "royal_tie" || (await syncTies(ctx));
    revalidatePath("/[locale]", "layout");
    return synced ? { saved: (prev.saved ?? 0) + 1 } : { error: "generic" };
  }
  await voidLots(ctx);
  // The next opponent may have withdrawn already.
  if (match.stage !== "group" && !(await settleWithdrawals(supabase, match.tournament_id))) return { error: "generic" };
  revalidatePath("/[locale]", "layout"); // home shows recent results
  return { saved: (prev.saved ?? 0) + 1 };
}

export async function clearResult(matchId: string): Promise<ResultState> {
  const ctx = await loadForEdit(matchId);
  if (!ctx) return { error: "forbidden" };
  const royal = isRoyal(ctx.match.stage);
  if (ctx.match.stage !== "group") {
    const blocked = await (royal ? dropLaterRounds(ctx) : propagate(ctx, null));
    if (blocked) return blocked;
  }
  await ctx.supabase.from("matches").update({ games: null, walkover_winner_id: null, withdrawal: false }).eq("id", matchId);
  if (ctx.match.stage === "royal") await syncTies(ctx);
  await voidLots(ctx);
  revalidatePath("/[locale]", "layout"); // home shows recent results
  return {};
}
