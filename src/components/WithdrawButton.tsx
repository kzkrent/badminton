"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import type { WithdrawState } from "@/app/actions/results";

type Props = { name: string; withdrawn: boolean; action: () => Promise<WithdrawState> };

/** Withdraws a participant from a running tournament, or takes the withdrawal back. */
export function WithdrawButton({ name, withdrawn, action }: Props) {
  const t = useTranslations("tournaments");
  const te = useTranslations("errors");
  const [state, run, pending] = useActionState<WithdrawState>(() => action(), {});
  return (
    <form
      action={run}
      onSubmit={(e) => {
        if (!confirm(t(withdrawn ? "reinstateConfirm" : "withdrawConfirm", { name }))) e.preventDefault();
      }}
      className="flex items-center gap-2"
    >
      {state.error && <span className="text-xs text-danger">{state.error === "nextPlayed" ? t("err_reinstate") : te(state.error)}</span>}
      <button className={`${withdrawn ? "btn-secondary" : "btn-danger"} px-3 py-1 text-sm`} disabled={pending}>
        {t(withdrawn ? "reinstate" : "withdraw")}
      </button>
    </form>
  );
}
