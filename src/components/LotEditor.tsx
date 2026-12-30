"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import type { StatusActionState } from "@/app/actions/tournaments";

type Props = {
  title: string;
  names: { id: string; name: string }[];
  /** The order was already drawn */
  drawn: boolean;
  save: (ids: string[]) => Promise<StatusActionState>;
};

/** The organizer records a draw of lots among fully tied participants: top of the list = higher place. */
export function LotEditor({ title, names, drawn, save }: Props) {
  const t = useTranslations("tournaments");
  const tc = useTranslations("common");
  const te = useTranslations("errors");
  const [order, setOrder] = useState(names);
  const [state, action, pending] = useActionState<StatusActionState>(() => save(order.map((x) => x.id)), {});
  const up = (i: number) => setOrder([...order.slice(0, i - 1), order[i], order[i - 1], ...order.slice(i + 1)]);

  return (
    <form action={action} className="card space-y-3 border-amber-500 p-4">
      <h3 className="text-sm font-semibold">
        🎲 {title} · {t(drawn ? "lotDrawn" : "lotNeeded")}
      </h3>
      <p className="text-xs text-muted">{t("lotHint")}</p>
      <ol className="space-y-1">
        {order.map((x, i) => (
          <li key={x.id} className="flex items-center gap-3 text-sm">
            <span className="w-4 text-muted">{i + 1}</span>
            <span className="min-w-0 flex-1 truncate font-medium">{x.name}</span>
            <button
              type="button"
              disabled={i === 0}
              onClick={() => up(i)}
              aria-label={t("lotUp", { name: x.name })}
              className="btn-secondary px-3 py-1 disabled:invisible"
            >
              ↑
            </button>
          </li>
        ))}
      </ol>
      <button className="btn-primary px-3 py-1" disabled={pending}>
        {tc("save")}
      </button>
      {state.error && <p className="text-xs text-danger">{te(state.error === "forbidden" ? "forbidden" : "generic")}</p>}
    </form>
  );
}
