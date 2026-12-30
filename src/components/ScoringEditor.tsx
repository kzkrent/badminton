"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { DEFAULT_POINTS, POINT_KEYS, POINT_PRESETS, type PointRules } from "@/lib/scoring";
import { DEFAULT_TIE_BREAKS, TIE_BREAKS, type TieBreak } from "@/lib/standings";

type Props = { scoring: PointRules | null; tieBreaks: TieBreak[] | null };

/** Table points and the order of tie-break criteria. */
export function ScoringEditor({ scoring, tieBreaks }: Props) {
  const tt = useTranslations("tournaments");
  const [points, setPoints] = useState<Record<string, number | string>>(scoring ?? DEFAULT_POINTS);
  const [order, setOrder] = useState<(TieBreak | "")[]>(() => {
    const own = tieBreaks ?? DEFAULT_TIE_BREAKS;
    return TIE_BREAKS.map((_, i) => own[i] ?? "");
  });
  const isPreset = (p: PointRules) => POINT_KEYS.every((k) => Number(points[k]) === p[k]);

  return (
    <div className="grid gap-6 sm:grid-cols-2">
      <div className="space-y-3">
        <span className="label">{tt("scoring")}</span>
        <div className="flex flex-wrap gap-2">
          {Object.entries(POINT_PRESETS).map(([key, p]) => (
            <button
              key={key}
              type="button"
              onClick={() => setPoints(p)}
              aria-pressed={isPreset(p)}
              className={`cursor-pointer rounded-full border px-3 py-1 text-xs disabled:cursor-default ${
                isPreset(p) ? "border-accent bg-accent text-white" : "border-border"
              }`}
            >
              {tt(`preset_${key}`)}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          {POINT_KEYS.map((k) => (
            <label key={k} className="flex items-center justify-between gap-2 text-sm">
              {tt(`points_${k}`)}
              <input
                type="number"
                name={`pt_${k}`}
                min={0}
                max={10}
                required
                value={points[k]}
                onChange={(e) => setPoints({ ...points, [k]: e.target.value })}
                className="input w-16 py-1 text-center"
              />
            </label>
          ))}
        </div>
        <p className="text-xs text-muted">{tt("scoringHint")}</p>
      </div>
      <div className="space-y-2">
        <span className="label">{tt("tieBreaks")}</span>
        {order.map((value, i) => (
          <label key={i} className="flex items-center gap-2 text-sm">
            <span className="w-4 text-muted">{i + 1}</span>
            <select
              name={`tb_${i}`}
              value={value}
              onChange={(e) => {
                const next = e.target.value as TieBreak | "";
                // Picking a criterion used elsewhere swaps the two.
                setOrder(order.map((x, j) => (j === i ? next : next && x === next ? value : x)));
              }}
              className="input py-1"
            >
              <option value="">—</option>
              {TIE_BREAKS.map((c) => (
                <option key={c} value={c}>
                  {tt(`tb_${c}`)}
                </option>
              ))}
            </select>
          </label>
        ))}
        <p className="text-xs text-muted">{tt("tieBreaksHint")}</p>
      </div>
    </div>
  );
}
