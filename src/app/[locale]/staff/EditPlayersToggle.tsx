"use client";

import { startTransition, useActionState, useOptimistic } from "react";
import { useTranslations } from "next-intl";
import { setCanEditPlayers } from "@/app/actions/staff";

export function EditPlayersToggle({ email, allowed }: { email: string; allowed: boolean }) {
  const t = useTranslations("staff");
  const te = useTranslations("errors");
  const [state, save, pending] = useActionState(setCanEditPlayers.bind(null, email), {});
  const [checked, setChecked] = useOptimistic(allowed);

  return (
    <div>
      <label className="flex items-center gap-2 text-muted">
        <input
          type="checkbox"
          checked={checked}
          disabled={pending}
          onChange={(e) => {
            const next = e.target.checked;
            startTransition(() => {
              setChecked(next);
              save(next);
            });
          }}
        />
        {t("canEditPlayers")}
      </label>
      {state.error && <p className="mt-1 text-xs text-danger">{te("generic")}</p>}
    </div>
  );
}
