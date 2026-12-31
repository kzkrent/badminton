"use client";

import { startTransition, useActionState } from "react";
import { useTranslations } from "next-intl";
import type { RegulationsState } from "@/app/actions/regulations";

type Props = {
  ru: string;
  en: string;
  save: (prev: RegulationsState, fd: FormData) => Promise<RegulationsState>;
};

/** Owner's editor of the rules common to all tournaments: one rule per line. */
export function GeneralRulesEditor({ ru, en, save }: Props) {
  const t = useTranslations("regulations");
  const tc = useTranslations("common");
  const te = useTranslations("errors");
  const [state, action, pending] = useActionState(save, {});
  return (
    <details className="card p-4 print:hidden">
      <summary className="cursor-pointer text-sm font-semibold">{t("edit")}</summary>
      <form
        className="mt-4 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          startTransition(() => action(fd));
        }}
      >
        <p className="text-xs text-muted">{t("editHint")}</p>
        {(
          [
            ["general_ru", ru, t("textRu")],
            ["general_en", en, t("textEn")],
          ] as const
        ).map(([name, value, label]) => (
          <div key={name}>
            <label htmlFor={name} className="label">
              {label}
            </label>
            <textarea id={name} name={name} rows={10} maxLength={10000} defaultValue={value} className="input" />
          </div>
        ))}
        <div className="flex items-center gap-3">
          <button className="btn-primary" disabled={pending}>
            {tc("save")}
          </button>
          {state.error && <span className="text-sm text-danger">{te(state.error)}</span>}
          {state.ok && !state.error && !pending && <span className="text-sm text-accent">✓ {t("saved")}</span>}
        </div>
      </form>
    </details>
  );
}
