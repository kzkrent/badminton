"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";

const KEY = "hidePlayedMatches";

/**
 * "Hide played matches" for result entry. Children mark played matches with `data-played` and fully
 * played blocks with `data-all-played`; the choice is remembered in this browser.
 */
export function HidePlayedToggle({ playedCount, children }: { playedCount: number; children: React.ReactNode }) {
  const t = useTranslations("results");
  const [hide, setHide] = useState(false);

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- restoring a saved preference after hydration
      setHide(localStorage.getItem(KEY) === "1");
    } catch {
      // storage unavailable: keep the default
    }
  }, []);

  const toggle = (value: boolean) => {
    setHide(value);
    try {
      localStorage.setItem(KEY, value ? "1" : "0");
    } catch {
      // ignore
    }
  };

  return (
    <div>
      <label className="mb-3 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={hide} onChange={(e) => toggle(e.target.checked)} />
        {t("hidePlayed")}
        {hide && playedCount > 0 && <span className="text-muted">({t("hiddenCount", { count: playedCount })})</span>}
      </label>
      <div className={hide ? "[&_[data-all-played]]:hidden [&_[data-played]]:hidden" : ""}>{children}</div>
    </div>
  );
}
