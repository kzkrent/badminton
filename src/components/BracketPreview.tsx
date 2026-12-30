import { getTranslations } from "next-intl/server";
import { seedPairs, slotLabel, type BracketSlot } from "@/lib/fixed-bracket";
import { roundKey } from "@/lib/playoff";
import { participantMembers, participantName, type Participant } from "@/lib/tournaments";

export type PreviewGroup = {
  group: number;
  /** Current holders of the places, empty before the group's first result; final once the group is over */
  rows: { place: number; participant: Participant; final: boolean }[];
};

type Props = {
  groups: PreviewGroup[];
  plan: BracketSlot[];
  thirdPlace: boolean;
  locale: string;
  /** places taken above this bracket (bracket B) */
  offset?: number;
};

/** Playoff tree by group places (A1–B4), shown until the real bracket is built. */
export async function BracketPreview({ groups, plan, thirdPlace, locale, offset = 0 }: Props) {
  const t = await getTranslations("tournaments");
  const pairs = seedPairs(plan);
  const rounds = Math.log2(plan.length);
  const hasExtra = plan.some((s) => s && "extra" in s);
  const rest = plan.find((s) => s && "rest" in s) as { place: number } | undefined;

  const place = (s: BracketSlot) => {
    if (!s) return null;
    if ("extra" in s) return <div className="truncate font-semibold text-amber-600 dark:text-amber-400">{t("extraShort", { n: s.extra })}</div>;
    if ("rest" in s) return <div className="truncate font-semibold text-amber-600 dark:text-amber-400">{t("restShort", { place: s.place, n: s.rest })}</div>;
    const holder = groups.find((g) => g.group === s.group)?.rows.find((r) => r.place === s.place);
    return (
      <div className="flex items-baseline gap-2">
        <span className="w-6 shrink-0 font-semibold tabular-nums">{slotLabel(s)}</span>
        {holder && (
          <span className="min-w-0">
            <span className={`block truncate ${holder.final ? "" : "text-xs text-muted"}`}>{participantName(holder.participant, locale)}</span>
            {holder.participant.player2 && (
              <span className="block text-xs text-muted">{participantMembers(holder.participant, locale)}</span>
            )}
          </span>
        )}
      </div>
    );
  };
  const waiting = (text: string) => <div className="truncate text-xs text-muted">{text}</div>;

  /** One side of a later match: whoever passed round 1 without playing, or the winner of a numbered pair. */
  const cell = (round: number, slot: number, side: 0 | 1) => {
    const from = slot * 2 + side;
    if (round === 2) {
      const [a, b] = pairs[from];
      if (!a || !b) return place(a ?? b);
      return waiting(t("previewWinner", { n: numbers.get(from)! }));
    }
    return waiting("—");
  };
  // Pairs that are really played, numbered from the top.
  const numbers = new Map(pairs.flatMap(([a, b], i) => (a && b ? [i] : [])).map((slot, i) => [slot, i + 1]));

  return (
    <div className="space-y-6">
      <div className="space-y-1 text-sm text-muted">
        <p>{t("previewHint")}</p>
        {hasExtra && <p>{t("previewExtra")}</p>}
        {rest && <p>{t("previewRest", { place: rest.place })}</p>}
      </div>
      <div className="overflow-x-auto pb-2">
        <div className="flex min-w-max gap-4">
          {Array.from({ length: rounds }, (_, i) => i + 1).map((r) => (
            <div key={r} className="flex flex-col">
              <h3 className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">{t(`round_${roundKey(r, rounds)}`)}</h3>
              <div className="flex flex-1 flex-col justify-around gap-3">
                {Array.from({ length: 2 ** (rounds - r) }, (_, slot) => {
                  if (r === 1 && !numbers.has(slot)) return <div key={slot} className="h-[3.25rem] w-64" aria-hidden />;
                  return (
                    <div key={slot} className="card flex w-64 items-center gap-2 p-2 text-sm">
                      {r === 1 && rounds > 1 && <span className="text-xs text-muted tabular-nums">{numbers.get(slot)}</span>}
                      <div className="min-w-0 flex-1 space-y-1">
                        {r === 1 ? place(pairs[slot][0]) : cell(r, slot, 0)}
                        {r === 1 ? place(pairs[slot][1]) : cell(r, slot, 1)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
      {thirdPlace && plan.filter(Boolean).length >= 4 && (
        <div>
          <h3 className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">{offset ? t("placeMatch", { place: offset + 3 }) : t("round_third")}</h3>
          <div className="card w-64 space-y-1 p-2 text-sm">
            {waiting(t("previewLoser", { n: 1 }))}
            {waiting(t("previewLoser", { n: 2 }))}
          </div>
        </div>
      )}
    </div>
  );
}
