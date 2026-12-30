import { getTranslations } from "next-intl/server";
import { DEFAULT_POINTS } from "@/lib/scoring";
import { DEFAULT_TIE_BREAKS } from "@/lib/standings";
import type { Tournament } from "@/lib/tournaments";

/** How this table is counted: points and tie-breaks, for players and disputes. */
export async function RulesNote({ tournament: t }: { tournament: Tournament }) {
  const tt = await getTranslations("tournaments");
  const p = t.scoring ?? DEFAULT_POINTS;
  const twoGames = t.match_format === "two_games";
  const points = twoGames
    ? tt("rulesPointsTwoGames", { win20: p.win20, draw11: p.draw11 })
    : tt("rulesPoints", { win20: p.win20, win21: p.win21, loss12: p.loss12 });
  const order = [...(t.tie_breaks ?? DEFAULT_TIE_BREAKS).map((c) => tt(`tb_${c}`)), tt("tb_lot")];
  return (
    <p className="text-xs text-muted">
      {points} {tt("rulesTie", { order: order.join(" → ") })}
    </p>
  );
}
