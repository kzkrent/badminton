import { getTranslations } from "next-intl/server";
import { groupLetter } from "@/lib/groups";
import {
  byPlaceLabel,
  eligibleRows,
  rankWildcards,
  wildcardCount,
} from "@/lib/playoff";
import { bracketPlan, platePlan, qualifiedIds } from "@/lib/fixed-bracket";
import { bracketMembers, finalPlaces, groupRows as rowsOf, groupTables, inStage } from "@/lib/stages";
import type { Match, Participant, Tournament } from "@/lib/tournaments";
import { standingRules } from "@/lib/standings";
import { RulesNote } from "./RulesNote";
import { StandingsTable } from "./StandingsTable";
import { ScheduleView } from "./ScheduleView";
import { Bracket } from "./Bracket";
import { BracketPreview, type PreviewGroup } from "./BracketPreview";
import { StageTabs } from "./StageTabs";
import { ParticipantLabel } from "./ParticipantLabel";

type Props = { tournament: Tournament; participants: Participant[]; matches: Match[]; locale: string };

/** Public view of a groups + playoff tournament: group tables, brackets and final places (SPEC 5.6). */
export async function GroupsPlayoffView({ tournament, participants, matches, locale }: Props) {
  const t = await getTranslations("tournaments");
  const ts = await getTranslations("standings");
  const advance = tournament.advance_per_group ?? 1;
  const playoff = inStage(matches, "playoff");
  const plate = inStage(matches, "plate");
  const rules = standingRules(tournament, participants);
  const tables = groupTables(participants, matches, rules);
  // Withdrawn participants free their place for the next one.
  const groupRows = eligibleRows(rowsOf(tables), new Set(participants.filter((p) => p.withdrawn).map((p) => p.id)));

  // Who reaches the playoff: once built — whoever is in it; before — the projection from the current tables.
  const qualified = playoff.length
    ? bracketMembers(playoff)
    : qualifiedIds(
        groupRows,
        tables.map((g) => g.group),
        advance,
        tournament.fill_bracket,
        tournament.fixed_bracket,
        rules.tieBreaks,
      );
  const direct = new Set(groupRows.filter((r) => r.place <= advance && qualified.has(r.id)).map((r) => r.id));
  const wildcards = new Set(groupRows.filter((r) => r.place > advance && qualified.has(r.id)).map((r) => r.id));
  const candidates = tournament.fill_bracket ? rankWildcards(groupRows, advance, undefined, rules.tieBreaks) : [];
  const extraSpots = tournament.fill_bracket
    ? wildcardCount(groupRows.filter((r) => r.place <= advance).length, candidates.length)
    : 0;

  const groups = tables.map(({ group: g, members: parts, matches: ms, standings }) => (
    <section key={g} className="space-y-3">
      <h3 className="text-lg font-semibold">{t("groupName", { letter: groupLetter(g) })}</h3>
      <StandingsTable
        rows={standings.rows}
        unresolvedTies={standings.unresolvedTies}
        participants={parts}
        matches={ms}
        lotTies={standings.lotTies}
        direct={direct}
        wildcards={wildcards}
      />
      <details>
        <summary className="cursor-pointer text-sm text-accent">{t("groupSchedule")}</summary>
        <div className="mt-3">
          <ScheduleView matches={ms} participants={parts} />
        </div>
      </details>
    </section>
  ));

  const byIdAll = new Map(participants.map((p) => [p.id, p]));
  // Candidates for the extra spots, up to the group-place tier where the last spot is decided.
  const lastTier = candidates[Math.max(0, extraSpots - 1)]?.place ?? 0;
  const race = extraSpots > 0 ? candidates.filter((r) => r.place <= lastTier) : [];
  const fmt = (x: number) => (Math.round(x * 100) / 100).toString();
  const byScored = rules.tieBreaks.includes("scored");
  const raceTable = race.length > 0 && (
    <section className="space-y-2">
      <h3 className="text-lg font-semibold">{t("wildcardTable")}</h3>
      <p className="text-xs text-muted">{t("wildcardTableHint")}</p>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-xs text-muted">
              <th className="px-3 py-2 text-left font-medium">{ts("participant")}</th>
              <th className="px-2 py-2 text-center font-medium">{ts("place")}</th>
              <th className="px-2 py-2 text-center font-medium">
                {ts("points")} / {t("perMatch")}
              </th>
              <th className="px-2 py-2 text-center font-medium">
                {ts("diff")} / {t("perMatch")}
              </th>
              <th className="hidden px-2 py-2 text-center font-medium sm:table-cell">
                {ts(byScored ? "for" : "against")} / {t("perMatch")}
              </th>
            </tr>
          </thead>
          <tbody>
            {race.map((r) => {
              const p = byIdAll.get(r.id);
              if (!p) return null;
              const pm = (x: number) => (r.played ? x / r.played : 0);
              const through = qualified.has(r.id);
              return (
                <tr
                  key={r.id}
                  className={`border-b border-border last:border-0 ${
                    through ? "bg-amber-500/10 shadow-[inset_3px_0_0_rgb(245_158_11)]" : ""
                  }`}
                >
                  <td className="px-3 py-2">
                    <ParticipantLabel participant={p} locale={locale} size={24} photosOnMobile={false} />
                  </td>
                  <td className="px-2 py-2 text-center tabular-nums">
                    {r.place} ({groupLetter(r.group)})
                  </td>
                  <td className="px-2 py-2 text-center tabular-nums">{fmt(pm(r.points))}</td>
                  <td className="px-2 py-2 text-center tabular-nums">{fmt(pm(r.diff))}</td>
                  <td className="hidden px-2 py-2 text-center tabular-nums sm:table-cell">{fmt(pm(byScored ? r.scored : r.against))}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );

  const legend = (
    <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
      <span className="flex items-center gap-2">
        <span className="inline-block h-3 w-1 rounded bg-accent" aria-hidden /> {t("legendDirect")}
      </span>
      {(wildcards.size > 0 || race.length > 0) && (
        <span className="flex items-center gap-2">
          <span className="inline-block h-3 w-1 rounded bg-amber-500" aria-hidden /> {t("legendWildcard")}
        </span>
      )}
    </div>
  );

  // Final places once the playoff has started.
  const places = [...finalPlaces(participants, matches, rules)].sort(([, a], [, b]) => byPlaceLabel(a, b));

  // Who holds each place now, for the bracket shown before the groups are over.
  const previewGroups: PreviewGroup[] = tables.map((g) => {
    const over = g.matches.length > 0 && g.matches.every((m) => m.games?.length || m.walkover_winner_id);
    const started = g.matches.some((m) => m.games?.length || m.walkover_winner_id);
    const tied = new Set(g.standings.unresolvedTies.flat());
    return {
      group: g.group,
      rows: started
        ? groupRows
            .filter((r) => r.group === g.group)
            .map((r) => ({ place: r.place, participant: byIdAll.get(r.id)!, final: over && !tied.has(r.id) }))
        : [],
    };
  });

  const playoffContent = playoff.length ? (
    <div className="space-y-8">
      <Bracket matches={playoff} participants={participants} locale={locale} />
      {places.length > 0 && (
        <section>
          <h3 className="mb-3 text-lg font-semibold">{t("finalPlaces")}</h3>
          <ol className="card divide-y divide-border">
            {places.map(([id, place]) => {
              const p = byIdAll.get(id);
              if (!p) return null;
              return (
                <li key={id} className="flex items-center gap-3 px-4 py-2">
                  <span className="w-12 text-sm font-semibold tabular-nums">{place}</span>
                  <ParticipantLabel participant={p} locale={locale} size={24} />
                </li>
              );
            })}
          </ol>
        </section>
      )}
    </div>
  ) : tournament.fixed_bracket ? (
    <BracketPreview
      groups={previewGroups}
      plan={bracketPlan(
        tables.map((g) => g.group),
        advance,
        tournament.fill_bracket,
        groupRows.filter((r) => r.place > advance).length,
      )}
      thirdPlace={tournament.third_place}
      locale={locale}
    />
  ) : (
    <div className="card p-6 text-sm text-muted">{t("playoffNotYet", { count: advance })}</div>
  );

  // Switched on after the brackets were built: nothing to show until they are rebuilt.
  const showPlate = plate.length > 0 || (tournament.plate && !playoff.length);
  const plateSlots = tournament.fixed_bracket ? platePlan(groupRows, advance, wildcards.size) : [];
  const plateContent = plate.length ? (
    <div className="space-y-4">
      <p className="text-sm text-muted">{t("plateAbout", { place: qualified.size + 1 })}</p>
      <Bracket matches={plate} participants={participants} locale={locale} offset={qualified.size} />
    </div>
  ) : plateSlots.length ? (
    <div className="space-y-4">
      <p className="text-sm text-muted">{t("plateAbout", { place: qualified.size + 1 })}</p>
      <BracketPreview
        groups={previewGroups}
        plan={plateSlots}
        thirdPlace={tournament.third_place}
        locale={locale}
        offset={qualified.size}
      />
    </div>
  ) : (
    <div className="card p-6 text-sm text-muted">{t("plateNotYet")}</div>
  );

  return (
    <StageTabs
      initial={playoff.length ? "playoff" : "groups"}
      tabs={[
        {
          key: "groups",
          label: t("tabGroups"),
          content: (
            <div className="space-y-10">
              <div className="space-y-2">
                {legend}
                <RulesNote tournament={tournament} />
              </div>
              {groups}
              {raceTable}
            </div>
          ),
        },
        { key: "playoff", label: t("tabPlayoff"), content: playoffContent },
        ...(showPlate ? [{ key: "plate", label: t("tabPlate"), content: plateContent }] : []),
      ]}
    />
  );
}
