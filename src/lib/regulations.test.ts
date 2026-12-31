import { describe, expect, it } from "vitest";
import { DEFAULT_GENERAL, splitRules, tournamentRules } from "./regulations";
import type { Tournament } from "./tournaments";

const base = {
  type: "league", rounds: 2, discipline: "MF", match_format: "best_of_three", game_target: 21, balance: true, balance_cap: 30, rating_weight: 1.25,
  groups_count: null, advance_per_group: null, group_seeding: null, third_place: true, fill_bracket: false, fixed_bracket: true,
  playoff_settings: null, plate: false, plate_settings: null, scoring: null, tie_breaks: null,
} as unknown as Tournament;
const text = (t: Partial<Tournament>, locale = "ru") =>
  tournamentRules({ ...base, ...t }, locale).map((s) => [s.title, ...s.items].join("\n")).join("\n");

describe("regulations", () => {
  it("league", () => {
    const x = text({});
    expect(x).toContain("в два круга");
    expect(x).toContain("победа 2:1 — 2");
    expect(x).toContain("личные встречи → разница воланов → меньше пропущенных воланов → жребий");
    expect(x).toContain("с весом 1,25");
    expect(x).not.toContain("Плей-офф");
  });

  it("follows changed points and tie-breaks", () => {
    const x = text({ scoring: { win20: 2, win21: 2, loss12: 0, draw11: 1 }, tie_breaks: ["diff"], rating_weight: 0 });
    expect(x).toContain("поражение 1:2 — 0");
    expect(x).toContain("по порядку: разница воланов → жребий");
    expect(x).toContain("не влияют на рейтинг");
  });

  it("groups and playoff: pairs, rounds with different games, bracket B", () => {
    const x = text({
      type: "groups_playoff", rounds: 1, groups_count: 2, advance_per_group: 4, group_seeding: "random", plate: true,
      playoff_settings: { qf: { match_format: "best_of_three", game_target: 15, balance: false, balance_cap: null } },
    });
    expect(x).toContain("А1".replace("А", "A") + "–B4, B2–A3, B1–A4, A2–B3");
    expect(x).toContain("1/4 финала: гейм до 15, без баланса.");
    expect(x).toContain("1/2 финала, финал, матч за 3-е место: гейм до 21");
    expect(x).toContain("Сетка B");
    expect(text({ type: "groups_playoff", groups_count: 3, advance_per_group: 2, fill_bracket: true })).toContain("Свободные места в сетке");
    expect(text({ type: "groups_playoff", groups_count: 2, advance_per_group: 2, fixed_bracket: false })).toContain("Пары определяются после групп");
  });

  it("royal format has its own rules only", () => {
    const x = text({ type: "royal", discipline: "ANY", balance: false, balance_cap: null, rating_weight: 0.25 });
    expect(x).toContain("сингл до 7");
    expect(x).toContain("21:0");
    expect(x).toContain("0,25");
    expect(x).not.toContain("0:2");
  });

  it("English has no Russian left, and as many items", () => {
    for (const t of [{}, { type: "groups_playoff", groups_count: 3, advance_per_group: 2, fill_bracket: true, plate: true }, { type: "royal", discipline: "MM" }] as Partial<Tournament>[]) {
      expect(text(t, "en")).not.toMatch(/[а-яё]/i);
      expect(text(t, "en").split("\n").length).toBe(text(t).split("\n").length);
    }
    expect(splitRules(DEFAULT_GENERAL.en)).toHaveLength(splitRules(DEFAULT_GENERAL.ru).length);
    expect(splitRules(" a \n\n b")).toEqual(["a", "b"]);
  });
});
