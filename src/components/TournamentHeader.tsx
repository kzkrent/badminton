import { getFormatter, getTranslations } from "next-intl/server";
import { tournamentName, type Tournament } from "@/lib/tournaments";
import { formatTournamentDates } from "@/lib/date-format";

const STATUS_STYLE = {
  draft: "border-border text-muted",
  announced: "border-amber-500 text-amber-600 dark:text-amber-400",
  active: "border-accent text-accent",
  finished: "border-border text-foreground",
};

export async function StatusBadge({ status }: { status: Tournament["status"] }) {
  const t = await getTranslations("tournaments");
  return (
    <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[status]}`}>
      {t(`status_${status}`)}
    </span>
  );
}

/** One-line summary: event · format · game settings. */
export async function tournamentSummary(t: Tournament) {
  const tt = await getTranslations("tournaments");
  const balance = t.balance ? tt("summaryBalance", { cap: t.balance_cap ?? 0 }) : tt("summaryNoBalance");
  const weight =
    Number(t.rating_weight) === 0
      ? tt("summaryUnrated")
      : Number(t.rating_weight) !== 1
        ? tt("summaryWeight", { w: Number(t.rating_weight) })
        : null;
  if (t.type === "royal") {
    return [tt("type_royal"), tt(`royal_disc_${t.discipline as "ANY" | "MM" | "FF"}`), tt("summaryRoyalGame", { target: t.game_target }), balance, weight]
      .filter(Boolean)
      .join(" · ");
  }
  return [
    tt(`disc_${t.discipline}`),
    t.type === "groups_playoff" ? tt("type_groups_playoff") : null,
    t.type === "groups_playoff" ? tt("summaryGroups", { groups: t.groups_count ?? 2, advance: t.advance_per_group ?? 1 }) : null,
    t.type === "groups_playoff" && t.plate ? tt("summaryPlate") : null,
    tt(`rounds_${t.rounds}`),
    tt("summaryGame", { format: tt(`format_${t.match_format}`), target: t.game_target }),
    balance,
    weight,
  ]
    .filter(Boolean)
    .join(" · ");
}

export async function TournamentHeader({ tournament: t, locale }: { tournament: Tournament; locale: string }) {
  const format = await getFormatter();
  return (
    <div className="mb-6">
      <div className="mb-1 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{tournamentName(t, locale)}</h1>
        <StatusBadge status={t.status} />
      </div>
      <p className="text-sm text-muted">
        {t.starts_on && `${formatTournamentDates(format, t, { dateStyle: "long" })} · `}
        {await tournamentSummary(t)}
      </p>
    </div>
  );
}
