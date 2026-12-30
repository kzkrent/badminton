import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { byPlaceLabel } from "@/lib/playoff";
import { currentRound, roundTables, royalPlaces, royalRounds, tieTarget, type CourtTable } from "@/lib/royal";
import { matchSides, participantName, type Match, type Participant, type Tournament } from "@/lib/tournaments";
import { MatchScore } from "./ScheduleView";
import { ParticipantLabel } from "./ParticipantLabel";
import { StageTabs } from "./StageTabs";

type Props = { tournament: Tournament; participants: Participant[]; matches: Match[]; locale: string };

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/** Public view of a royal tournament: courts of every round and the final table (SPEC 5.7). */
export async function RoyalView({ tournament, participants, matches, locale }: Props) {
  const t = await getTranslations("tournaments");
  const ts = await getTranslations("standings");
  const byId = new Map(participants.map((p) => [p.id, p]));
  const rounds = royalRounds(participants.length);
  const current = currentRound(matches);
  const target = tournament.game_target;
  const tables = Array.from({ length: current }, (_, i) => roundTables(matches, i + 1, rounds, target));

  const playerLink = (id: string) => {
    const p = byId.get(id);
    return p ? (
      <Link href={`/players/${p.player1.id}`} className="hover:text-accent">
        <ParticipantLabel participant={p} locale={locale} size={24} />
      </Link>
    ) : null;
  };

  const courtCard = (c: CourtTable) => {
    const games = matches.filter(
      (m) => m.tour === c.round && m.group_no === c.court && (m.stage === "royal" || m.stage === "royal_tie"),
    );
    const last = c.round === rounds;
    return (
      <section key={c.court} className="card overflow-hidden">
        <h3 className="flex items-baseline gap-2 border-b border-border bg-background px-4 py-2 text-sm font-semibold">
          {t("courtName", { n: c.court })}
          {last && (
            <span className="text-xs font-normal text-muted">
              {c.court === 1 && rounds > 1 && `${t("royalFinalCourt")} · `}
              {t("royalPlaces", { from: c.court * 4 - 3, to: c.court * 4 })}
            </span>
          )}
        </h3>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-xs text-muted">
              <th className="min-w-12 px-2 py-2 text-center font-medium" title={ts("placeFull")}>{ts("place")}</th>
              <th className="w-full px-2 py-2 text-left font-medium">{t("player")}</th>
              <th className="px-2 py-2 text-center font-medium" title={ts("forFull")}>{ts("for")}</th>
              <th className="px-3 py-2 text-center font-medium" title={ts("diffFull")}>{ts("diff")}</th>
            </tr>
          </thead>
          <tbody>
            {c.rows.map((r, i) => {
              const settled = c.played && !c.openTies.some((ids) => ids.includes(r.id));
              return (
                <tr
                  key={r.id}
                  className={`border-b border-border last:border-0 ${
                    !last && settled && i < 2 ? "bg-accent/10 shadow-[inset_3px_0_0_var(--accent)]" : ""
                  }`}
                >
                  <td className="px-2 py-2 text-center font-semibold whitespace-nowrap tabular-nums">{r.place ?? "—"}</td>
                  <td className="max-w-0 px-2 py-2">
                    <div className="flex items-center gap-2">
                      <div className="min-w-0 flex-1">{playerLink(r.id)}</div>
                      {!last && settled && (
                        <span
                          className={i < 2 ? "text-accent" : "text-muted"}
                          title={t(i < 2 ? "goesUp" : "goesDown")}
                          aria-label={t(i < 2 ? "goesUp" : "goesDown")}
                          role="img"
                        >
                          {i < 2 ? "↑" : "↓"}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-2 py-2 text-center font-semibold tabular-nums">{r.scored}</td>
                  <td className="px-3 py-2 text-center text-muted tabular-nums">{signed(r.diff)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <ul className="divide-y divide-border border-t border-border">
          {games.map((m) => {
            const [home, away] = matchSides(m, byId);
            if (!home || !away) return null;
            return (
              <li key={m.id} className="px-3 py-2 text-xs">
                {m.stage === "royal_tie" && (
                  <p className="mb-1 text-amber-600 dark:text-amber-400">
                    {t("royalSingle", { target: tieTarget(c.round, c.court, rounds) })}
                  </p>
                )}
                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                  <span>{participantName(home, locale)}</span>
                  <MatchScore match={m} />
                  <span className="text-right">{participantName(away, locale)}</span>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    );
  };

  const places = [...royalPlaces(matches, participants.length, target)].sort(([, a], [, b]) => byPlaceLabel(a, b));
  /** Court and shuttles scored in a round, e.g. "1 · 58". */
  const inRound = (id: string, round: CourtTable[]) => {
    const c = round.find((x) => x.rows.some((r) => r.id === id));
    return c && { court: c.court, scored: c.rows.find((r) => r.id === id)!.scored };
  };

  const finalTable = places.length ? (
    <div className="card overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border text-xs text-muted">
            <th className="w-12 px-2 py-2 text-center font-medium" title={ts("placeFull")}>{ts("place")}</th>
            <th className="px-2 py-2 text-left font-medium">{t("player")}</th>
            {tables.map((_, i) => (
              <th key={i} className={`px-2 py-2 text-center font-medium ${i + 1 < rounds ? "hidden sm:table-cell" : ""}`}>{t("royalRound", { n: i + 1 })}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {places.map(([id, place]) => {
            const cells = tables.map((round) => inRound(id, round));
            return (
              <tr key={id} className="border-b border-border last:border-0">
                <td className="px-2 py-2 text-center font-semibold whitespace-nowrap tabular-nums">
                  {place === "1" ? "🏆" : place}
                </td>
                <td className="px-2 py-2">{playerLink(id)}</td>
                {cells.map((c, i) => (
                  <td
                    key={i}
                    className={`px-2 py-2 text-center whitespace-nowrap tabular-nums ${i + 1 < rounds ? "hidden sm:table-cell" : ""}`}
                  >
                    {c && (
                      <>
                        <span className="font-medium">{c.scored}</span>{" "}
                        <span className="text-xs text-muted">({t("courtName", { n: c.court })})</span>
                      </>
                    )}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  ) : (
    <div className="card p-6 text-sm text-muted">{t("royalFinalNotYet", { n: rounds })}</div>
  );

  const complete = places.length === participants.length;
  return (
    <div className="space-y-4">
      <p className="text-xs text-muted">{t("royalRules", { target })}</p>
      <StageTabs
        // A new round, or the final table, comes to the front by itself.
        key={complete ? "final" : current}
        initial={complete ? "final" : `r${current}`}
        tabs={[
          ...tables.map((round, i) => ({
            key: `r${i + 1}`,
            label: t("royalRound", { n: i + 1 }),
            content: <div className="grid items-start gap-4 md:grid-cols-2">{round.map(courtCard)}</div>,
          })),
          { key: "final", label: t("tabFinal"), content: finalTable },
        ]}
      />
    </div>
  );
}
