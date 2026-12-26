"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { DEFAULT_PLATE_RULES, type RoundRules } from "@/lib/playoff";

type Props = { enabled: boolean; settings: RoundRules | null; playoffBuilt?: boolean; disabled?: boolean };

/** Bracket B on/off and its rules (one set for all rounds). */
export function PlateSettingsEditor({ enabled, settings, playoffBuilt, disabled }: Props) {
  const tt = useTranslations("tournaments");
  const rules = settings ?? DEFAULT_PLATE_RULES;
  const [on, setOn] = useState(enabled);
  const [target, setTarget] = useState(rules.game_target);
  const [balance, setBalance] = useState(rules.balance);

  return (
    <fieldset disabled={disabled} className="space-y-3">
      {/* An unchecked box isn't submitted; this tells the server the section was editable. */}
      <input type="hidden" name="plate_sent" value="1" />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="plate" checked={on} onChange={(e) => setOn(e.target.checked)} />
        {tt("plateOn")}
      </label>
      <p className="text-xs text-muted">{tt("plateHint")}</p>
      {playoffBuilt && !disabled && <p className="text-xs text-muted">{tt("plateRebuildHint")}</p>}
      {on && (
        <div className="flex flex-wrap items-end gap-4">
          <label className="block text-sm">
            <span className="label">{tt("gameTarget")}</span>
            <select
              name="plate_target"
              value={target}
              onChange={(e) => setTarget(e.target.value === "15" ? 15 : 21)}
              className="input w-20"
            >
              <option value={15}>15</option>
              <option value={21}>21</option>
            </select>
          </label>
          <label className="flex items-center gap-2 pb-2 text-sm">
            <input type="checkbox" name="plate_balance" checked={balance} onChange={(e) => setBalance(e.target.checked)} />
            {tt("balance")}
          </label>
          {balance && (
            <label className="block text-sm">
              <span className="label">{tt("balanceCap")}</span>
              <input
                key={target}
                type="number"
                name="plate_cap"
                min={target + 2}
                max={99}
                defaultValue={rules.balance_cap && rules.game_target === target ? rules.balance_cap : target === 21 ? 30 : 21}
                className="input w-24"
              />
            </label>
          )}
        </div>
      )}
    </fieldset>
  );
}
