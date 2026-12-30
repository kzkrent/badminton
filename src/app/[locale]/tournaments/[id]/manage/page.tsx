import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import { getStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { loadTournament } from "@/lib/tournament-data";
import { PLAYER_COLUMNS, type Player } from "@/lib/players";
import { canEdit, isPreStart, matchSides, participantName, type Match, type MatchFormat } from "@/lib/tournaments";
import { groupLetter } from "@/lib/groups";
import { DEFAULT_PLATE_RULES, roundKey, rulesFor } from "@/lib/playoff";
import { currentRound, isRoyalSize, royalRounds, tieTarget } from "@/lib/royal";
import { bracketMembers, groupTables, inStage } from "@/lib/stages";
import { ORGANIZER_COLUMNS, type Organizer } from "@/lib/organizers";
import {
  addParticipant,
  backToDraft,
  deleteTournament,
  finishTournament,
  removeParticipant,
  reopenTournament,
  saveTournament,
  startTournament,
  updateTeamNames,
  setCover,
  setLots,
  setParticipantGroup,
  buildPlayoffStage,
  buildRoyalRound,
  announceTournament,
  unannounceTournament,
} from "@/app/actions/tournaments";
import { CoverEditor } from "@/components/CoverEditor";
import { TournamentHeader } from "@/components/TournamentHeader";
import { TournamentForm } from "@/components/TournamentForm";
import { ParticipantsManager } from "@/components/ParticipantsManager";
import { ParticipantLabel } from "@/components/ParticipantLabel";
import { TeamNameEditor } from "@/components/TeamNameEditor";
import { StatusActions } from "@/components/StatusActions";
import { MatchResultEditor } from "@/components/MatchResultEditor";
import { LotEditor } from "@/components/LotEditor";
import { WithdrawButton } from "@/components/WithdrawButton";
import { computeStandings, standingRules } from "@/lib/standings";
import { HidePlayedToggle } from "@/components/HidePlayedToggle";
import { clearResult, reinstateParticipant, saveResult, withdrawParticipant } from "@/app/actions/results";

export default async function ManageTournamentPage({ params }: PageProps<"/[locale]/tournaments/[id]/manage">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const staff = await getStaff();
  if (!staff) redirect({ href: "/login", locale });

  const data = await loadTournament(id);
  if (!data) notFound();
  const { tournament, participants, matches } = data;
  if (!canEdit(staff?.role, tournament.status)) redirect({ href: `/tournaments/${id}`, locale });

  const t = await getTranslations("tournaments");
  const tr = await getTranslations("results");
  const isDraft = isPreStart(tournament.status);
  const byId = new Map(participants.map((p) => [p.id, p]));
  const { data: orgRows } = await (await createClient()).from("organizers").select(ORGANIZER_COLUMNS).order("name");
  const organizers = (orgRows ?? []) as Organizer[];

  // Result editors: league — by tour; groups — by group and tour; playoff — by round with its own format.
  const isGroups = tournament.type === "groups_playoff";
  const isRoyal = tournament.type === "royal";
  const royalTotal = royalRounds(participants.length);
  const royalRound = currentRound(matches);
  const groupMatches = inStage(matches, "group");
  const playoffMatches = inStage(matches, "playoff");
  type Block = { key: string; title: string; matches: Match[]; format: (m: Match) => MatchFormat; caption?: (m: Match) => string | undefined };
  const groupFormat = () => tournament.match_format;
  const blocks: Block[] = [];
  const groupNos = isGroups ? [...new Set(groupMatches.map((m) => m.group_no ?? 0))].sort((a, b) => a - b) : [0];
  for (const g of groupNos) {
    const inGroup = groupMatches.filter((m) => !isGroups || m.group_no === g);
    for (const tour of [...new Set(inGroup.map((m) => m.tour))].sort((a, b) => a - b)) {
      blocks.push({
        key: `g${g}-${tour}`,
        title: isGroups
          ? `${t("groupName", { letter: groupLetter(g) })} · ${t("tour", { n: tour })}`
          : t("tour", { n: tour }),
        matches: inGroup.filter((m) => m.tour === tour),
        format: groupFormat,
      });
    }
  }
  for (const stage of ["playoff", "plate"] as const) {
    const bracket = inStage(matches, stage);
    const rounds = Math.max(0, ...bracket.map((m) => m.tour));
    for (let r = 1; r <= rounds; r++) {
      for (const slot of r === rounds ? [0, 1] : [null]) {
        const ms = bracket.filter((m) => m.tour === r && (slot === null || m.slot === slot));
        if (!ms.length) continue;
        const key = roundKey(r, rounds, slot ?? 0);
        const round =
          stage === "plate" && key === "third"
            ? t("placeMatch", { place: bracketMembers(playoffMatches).size + 3 })
            : t(`round_${key}`);
        const rules =
          stage === "plate" ? (tournament.plate_settings ?? DEFAULT_PLATE_RULES) : rulesFor(tournament.playoff_settings, key);
        blocks.push({
          key: `${stage}${r}-${slot ?? "all"}`,
          title: `${t(stage === "plate" ? "tabPlate" : "tabPlayoff")} · ${round}`,
          matches: ms,
          format: () => rules.match_format,
        });
      }
    }
  }

  // Royal format: by round and court, tie-break singles after the court's games.
  const royalMatches = [...inStage(matches, "royal"), ...inStage(matches, "royal_tie")];
  for (let r = 1; r <= royalRound; r++) {
    for (const court of [...new Set(royalMatches.filter((m) => m.tour === r).map((m) => m.group_no ?? 0))].sort((a, b) => a - b)) {
      blocks.push({
        key: `royal${r}-${court}`,
        title: `${t("royalRound", { n: r })} · ${t("courtName", { n: court })}`,
        matches: royalMatches.filter((m) => m.tour === r && m.group_no === court),
        format: () => "one_game",
        caption: (m) => (m.stage === "royal_tie" ? t("royalSingle", { target: tieTarget(r, court, royalTotal) }) : undefined),
      });
    }
  }

  const isDecided = (m: Match) => !!m.games?.length || !!m.walkover_winner_id;

  const bracketsStarted = matches.some((m) => m.stage !== "group" && !m.withdrawal && isDecided(m));
  // Full ties that need a draw of lots, once the group (or the league) is played out.
  const rules = standingRules(tournament, participants);
  const tables = isGroups
    ? groupTables(participants, matches, rules)
    : [{ group: 0, matches: groupMatches, standings: computeStandings(participants.map((p) => p.id), groupMatches, rules) }];
  const lots = matches.some((m) => m.stage !== "group" && isDecided(m))
    ? []
    : tables
        .filter((g) => g.matches.length > 0 && g.matches.every(isDecided))
        .flatMap((g) => [
          ...g.standings.unresolvedTies.map((ids) => ({ group: g.group, ids, drawn: false })),
          ...g.standings.lotTies.map((ids) => ({ group: g.group, ids, drawn: true })),
        ]);

  let players: Player[] = [];
  if (isDraft) {
    const supabase = await createClient();
    const { data: rows } = await supabase.from("players").select(PLAYER_COLUMNS).order("last_name_ru");
    players = (rows ?? []) as Player[];
  }

  return (
    <section className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <TournamentHeader tournament={tournament} locale={locale} />
        <div className="flex flex-wrap gap-2">
          {matches.length > 0 && (
            <Link href={`/tournaments/${id}/scoresheets`} className="btn-secondary">
              🖨 {t("scoresheets")}
            </Link>
          )}
          <Link href={`/tournaments/${id}`} className="btn-secondary">
            {t("openPublic")}
          </Link>
        </div>
      </div>

      <CoverEditor tournamentId={id} coverPath={tournament.cover_path} setCover={setCover.bind(null, id)} />

      <details open={isDraft && participants.length === 0} className="group">
        <summary className="mb-3 cursor-pointer text-lg font-semibold">{t("settings")}</summary>
        <TournamentForm
          action={saveTournament.bind(null, id)}
          tournament={tournament}
          disciplineLocked={participants.length > 0}
          canSetWeight={staff?.role === "owner"}
          organizers={organizers}
          playoffBuilt={playoffMatches.length > 0}
          bracketsStarted={bracketsStarted}
          cancelHref={`/tournaments/${id}/manage`}
        />
      </details>

      <div>
        <h2 className="mb-3 text-lg font-semibold">{t("participantsCount", { count: participants.length })}</h2>
        {isDraft && isRoyal && !isRoyalSize(participants.length) && (
          <p className="mb-3 text-sm text-amber-600 dark:text-amber-400">{t("err_royalCount")}</p>
        )}
        {isDraft ? (
          <ParticipantsManager
            discipline={tournament.discipline}
            type={tournament.type}
            players={players}
            participants={participants}
            addAction={addParticipant.bind(null, id)}
            removeAction={removeParticipant.bind(null, id)}
            renameAction={updateTeamNames.bind(null, id)}
            manualGroups={
              tournament.group_seeding !== "manual" ? 0 : isGroups ? (tournament.groups_count ?? 2) : isRoyal ? Math.min(8, Math.ceil(participants.length / 4)) : 0
            }
            setGroup={setParticipantGroup.bind(null, id)}
          />
        ) : (
          <ul className="card divide-y divide-border">
            {participants.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-2">
                <span className="min-w-0 flex-1">
                  <ParticipantLabel participant={p} locale={locale} />
                </span>
                {p.withdrawn && <span className="text-xs text-danger">{t("withdrawn")}</span>}
                {p.player2 && <TeamNameEditor participant={p} save={updateTeamNames.bind(null, id, p.id)} />}
                {tournament.status === "active" && !isRoyal && (
                  <WithdrawButton
                    key={String(p.withdrawn)}
                    name={participantName(p, locale)}
                    withdrawn={p.withdrawn}
                    action={(p.withdrawn ? reinstateParticipant : withdrawParticipant).bind(null, id, p.id)}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {lots.map(({ group, ids, drawn }) => (
        <LotEditor
          key={ids.join() + drawn}
          title={isGroups ? t("groupName", { letter: groupLetter(group) }) : t("lotTitle")}
          names={ids.map((x) => ({ id: x, name: participantName(byId.get(x)!, locale) }))}
          drawn={drawn}
          save={setLots.bind(null, id)}
        />
      ))}

      <div className="card p-4">
        <StatusActions
          status={tournament.status}
          isOwner={staff?.role === "owner"}
          start={startTournament.bind(null, id)}
          announce={announceTournament.bind(null, id)}
          unannounce={unannounceTournament.bind(null, id)}
          backToDraft={backToDraft.bind(null, id)}
          finish={finishTournament.bind(null, id)}
          reopen={reopenTournament.bind(null, id)}
          buildPlayoff={isGroups ? buildPlayoffStage.bind(null, id) : undefined}
          playoffBuilt={playoffMatches.length > 0}
          nextRound={
            isRoyal && royalRound > 0 && royalRound < royalTotal
              ? { n: royalRound + 1, action: buildRoyalRound.bind(null, id) }
              : undefined
          }
          remove={deleteTournament.bind(null, id)}
        />
      </div>

      {blocks.length > 0 && (
        <div>
          <h2 className="mb-3 text-lg font-semibold">{tr("title")}</h2>
          <HidePlayedToggle playedCount={matches.filter(isDecided).length}>
          <div className="space-y-4">
            {blocks.map((b) => (
              <div
                key={b.key}
                className="card overflow-hidden"
                data-all-played={b.matches.every(isDecided) ? "" : undefined}
              >
                <h3 className="border-b border-border bg-background px-4 py-2 text-sm font-semibold">{b.title}</h3>
                <div className="divide-y divide-border">
                  {b.matches.map((m) => {
                    const [home, away] = matchSides(m, byId);
                    if (!home || !away) {
                      return (
                        <p key={m.id} className="px-4 py-3 text-sm text-muted">
                          {[home, away].map((p) => (p ? participantName(p, locale) : "—")).join(" — ")} · {tr("waiting")}
                        </p>
                      );
                    }
                    return (
                      <div key={m.id} data-played={isDecided(m) ? "" : undefined}>
                        <MatchResultEditor
                          match={m}
                          home={home}
                          away={away}
                          format={b.format(m)}
                          caption={b.caption?.(m)}
                          save={saveResult.bind(null, m.id)}
                          clear={clearResult.bind(null, m.id)}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          </HidePlayedToggle>
        </div>
      )}
    </section>
  );
}
