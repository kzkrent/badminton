import { bracketPlan, seedPairs, slotLabel } from "./fixed-bracket";
import { DEFAULT_PLATE_RULES, nextPowerOfTwo, rulesFor, usedRoundKeys, type RoundKey, type RoundRules } from "./playoff";
import { DEFAULT_POINTS } from "./scoring";
import { DEFAULT_TIE_BREAKS, type TieBreak } from "./standings";
import type { Discipline, Tournament } from "./tournaments";

export type RegulationSection = { title: string; items: string[] };

/** General rules of the league until the owner edits them on the site; one rule per line. */
export const DEFAULT_GENERAL = {
  ru: [
    "Если участник не вышел на корт в течение 5 минут после вызова на матч, это неявка: ему засчитывается техническое поражение.",
    "Разминка перед матчем — 2 минуты.",
    "Воланы для игры выдаёт организатор.",
    "До начала своего первого матча игрока можно заменить на другого, того же или более низкого уровня.",
    "Спорные вопросы решает главный организатор.",
    "Возврат взноса организатор рассматривает в каждом случае индивидуально.",
    "Взнос не возвращается, если команда ввела организаторов в заблуждение и заявилась в заведомо более низкий уровень.",
  ].join("\n"),
  en: [
    "A participant who is not on court within 5 minutes of being called for a match is a no-show and loses it by walkover.",
    "Warm-up before a match: 2 minutes.",
    "Shuttles are provided by the organizer.",
    "Before their first match starts, a player may be replaced by another of the same or a lower level.",
    "Disputes are settled by the head organizer.",
    "Refunds of the entry fee are considered by the organizer case by case.",
    "The fee is not refunded if a team misled the organizers by entering a level clearly below its own.",
  ].join("\n"),
};

export const splitRules = (text: string) =>
  text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

type Settings = Pick<
  Tournament,
  | "type" | "rounds" | "discipline" | "match_format" | "game_target" | "balance" | "balance_cap" | "rating_weight"
  | "groups_count" | "advance_per_group" | "group_seeding" | "third_place" | "fill_bracket" | "fixed_bracket"
  | "playoff_settings" | "plate" | "plate_settings" | "scoring" | "tie_breaks"
>;

const DISCIPLINE: Record<Discipline, [string, string]> = {
  M: ["мужской одиночный", "men's singles"],
  F: ["женский одиночный", "women's singles"],
  MF: ["микст, пары М+Ж", "mixed doubles"],
  MM: ["мужские пары", "men's doubles"],
  FF: ["женские пары", "women's doubles"],
  ANY: ["пары любого состава", "pairs of any composition"],
};
const ROYAL_WHO: Partial<Record<Discipline, [string, string]>> = {
  ANY: ["мужчины и женщины вместе", "men and women together"],
  MM: ["только мужчины", "men only"],
  FF: ["только женщины", "women only"],
};
const ROUND: Record<RoundKey, [string, string]> = {
  r64: ["1/32 финала", "round of 64"],
  r32: ["1/16 финала", "round of 32"],
  r16: ["1/8 финала", "round of 16"],
  qf: ["1/4 финала", "quarterfinals"],
  sf: ["1/2 финала", "semifinals"],
  final: ["финал", "final"],
  third: ["матч за 3-е место", "3rd-place match"],
};
const TIE: Record<TieBreak, [string, string]> = {
  h2h: ["личные встречи", "head-to-head"],
  diff: ["разница воланов", "point difference"],
  scored: ["больше забитых воланов", "more points scored"],
  conceded: ["меньше пропущенных воланов", "fewer points conceded"],
};

/** Everything the tournament's settings decide, in words (SPEC 7a). */
export function tournamentRules(t: Settings, locale: string): RegulationSection[] {
  const L = (ru: string, en: string) => (locale === "en" ? en : ru);
  const pick = ([ru, en]: [string, string]) => L(ru, en);
  const game = (r: { game_target: number; balance: boolean; balance_cap: number | null }) =>
    r.balance
      ? L(
          `гейм до ${r.game_target} с отрывом в 2 очка, но не дальше ${r.balance_cap}`,
          `games to ${r.game_target}, win by 2, capped at ${r.balance_cap}`,
        )
      : L(`гейм до ${r.game_target}, без баланса`, `games to ${r.game_target}, no win-by-2`);
  const format =
    t.match_format === "two_games"
      ? L("Матч — два гейма, возможна ничья 1:1", "A match is two games; a 1:1 draw is possible")
      : L("Матч — до двух побед", "A match is best of three games");
  const rating =
    Number(t.rating_weight) === 0
      ? L("Результаты не влияют на рейтинг.", "Results do not affect the ratings.")
      : L(
          `Результаты идут в рейтинг Эло с весом ${String(Number(t.rating_weight)).replace(".", ",")}. Технические победы не учитываются.`,
          `Results count for the Elo rating with weight ${Number(t.rating_weight)}. Walkovers don't count.`,
        );

  if (t.type === "royal") {
    return [
      {
        title: L("Формат", "Format"),
        items: [
          L(
            `Королевский формат: личный турнир со сменой партнёров, ${pick(ROYAL_WHO[t.discipline] ?? ROYAL_WHO.ANY!)}. Участников 4, 8, 16 или 32, по четыре на корт.`,
            `Royal format: an individual event with rotating partners, ${pick(ROYAL_WHO[t.discipline] ?? ROYAL_WHO.ANY!)}. 4, 8, 16 or 32 players, four to a court.`,
          ),
          L(
            `В раунде три партии: каждый по разу играет в паре с каждым на своём корте. Партия — ${game(t)}.`,
            `A round is three games: everyone partners everyone on their court once. Format: ${game(t)}.`,
          ),
          L(
            "Раундов: 1 при 4 игроках, 2 при 8, 3 при 16, 4 при 32. Каждый раунд считается с нуля.",
            "Rounds: 1 for 4 players, 2 for 8, 3 for 16, 4 for 32. Every round starts from zero.",
          ),
          L(
            "После раунда двое лучших с каждого корта переходят в верхнюю половину, двое худших — в нижнюю.",
            "After a round the top two of each court move to the upper half, the bottom two to the lower half.",
          ),
        ],
      },
      {
        title: L("Как определяются места", "How places are decided"),
        items: [
          L(
            "На корте: забитые воланы (их получают оба партнёра), затем разница, затем сингл до 7. На корте 1 последнего раунда сингл до 11.",
            "On a court: points scored (credited to both partners), then difference, then a singles game to 7. On court 1 of the last round it is to 11.",
          ),
          L(
            "До последнего раунда сингл играется, только если равенство решает, кто идёт вверх.",
            "Before the last round the singles are played only if the tie decides who moves up.",
          ),
          L(
            "Итоговые места — по последнему раунду: корт 1 разыгрывает 1–4 места, корт 2 — 5–8 и так далее.",
            "Final places come from the last round: court 1 plays for places 1–4, court 2 for 5–8 and so on.",
          ),
          L(
            `Техническая победа в партии записывается как ${t.game_target}:0.`,
            `A walkover counts as ${t.game_target}:0.`,
          ),
          rating,
        ],
      },
    ];
  }

  const isGroups = t.type === "groups_playoff";
  const groups = t.groups_count ?? 2;
  const advance = t.advance_per_group ?? 1;
  const circles =
    t.rounds === 2 ? L("в два круга", "twice") : L("в один круг", "once");
  const sections: RegulationSection[] = [];
  sections.push({
    title: isGroups ? L("Групповой этап", "Group stage") : L("Формат", "Format"),
    items: [
      L(`Разряд: ${pick(DISCIPLINE[t.discipline])}.`, `Event: ${pick(DISCIPLINE[t.discipline])}.`),
      ...(isGroups
        ? [
            t.group_seeding === "random"
              ? L(`Участники делятся на группы (${groups}) случайной жеребьёвкой.`, `Participants are drawn into ${groups} groups at random.`)
              : t.group_seeding === "manual"
                ? L(`Участников по группам (${groups}) распределяет организатор.`, `The organizer assigns participants to ${groups} groups.`)
                : L(`Участники делятся на группы (${groups}) по рейтингу «змейкой».`, `Participants are split into ${groups} groups by rating (snake order).`),
            L(`В группе каждый играет с каждым ${circles}.`, `In a group everyone plays everyone ${circles}.`),
          ]
        : [L(`Каждый играет с каждым ${circles}.`, `Everyone plays everyone ${circles}.`)]),
      `${format}, ${game(t)}.`,
    ],
  });

  const p = t.scoring ?? DEFAULT_POINTS;
  sections.push({
    title: isGroups ? L("Места в группе", "Places in a group") : L("Очки и места", "Points and places"),
    items: [
      t.match_format === "two_games"
        ? L(`Очки: победа 2:0 — ${p.win20}, ничья 1:1 — ${p.draw11}, поражение 0:2 — 0.`, `Points: 2:0 win — ${p.win20}, 1:1 draw — ${p.draw11}, 0:2 loss — 0.`)
        : L(
            `Очки: победа 2:0 — ${p.win20}, победа 2:1 — ${p.win21}, поражение 1:2 — ${p.loss12}, поражение 0:2 — 0.`,
            `Points: 2:0 win — ${p.win20}, 2:1 win — ${p.win21}, 1:2 loss — ${p.loss12}, 0:2 loss — 0.`,
          ),
      L("При равенстве очков по порядку: ", "Ties on points are broken in this order: ") +
        [...(t.tie_breaks ?? DEFAULT_TIE_BREAKS).map((c) => pick(TIE[c])), L("жребий", "drawing lots")].join(" → ") +
        ".",
      ...(isGroups ? [] : [rating]),
    ],
  });

  if (isGroups) {
    const direct = groups * advance;
    const size = nextPowerOfTwo(direct);
    const keys = usedRoundKeys(direct, t.third_place);
    const describe = (r: RoundRules) => game(r);
    const byRules = new Map<string, RoundKey[]>();
    for (const k of keys) {
      const text = describe(rulesFor(t.playoff_settings, k));
      byRules.set(text, [...(byRules.get(text) ?? []), k]);
    }
    const pairs = seedPairs(bracketPlan(Array.from({ length: groups }, (_, i) => i + 1), advance, false))
      .flatMap(([a, b]) => (a && b && "group" in a && "group" in b ? [`${slotLabel(a)}–${slotLabel(b)}`] : []))
      .join(", ");
    sections.push({
      title: L("Плей-офф", "Playoff"),
      items: [
        advance === 1
          ? L("Из каждой группы выходит победитель.", "The winner of each group advances.")
          : L(`Из каждой группы выходят участники, занявшие места с 1-го по ${advance}-е.`, `The top ${advance} of each group advance.`),
        ...(size > direct
          ? [
              t.fill_bracket
                ? L(
                    "Свободные места в сетке занимают лучшие из следующих мест групп. Их сравнивают по очкам и критериям выше (кроме личных встреч) в среднем за матч.",
                    "Free spots in the bracket go to the best of the next group places, compared by points and the criteria above (except head-to-head) per match.",
                  )
                : L("Сетка неполная: сильнейшие по посеву проходят первый раунд без игры.", "The bracket is not full: the top seeds get a bye in the first round."),
            ]
          : []),
        t.fixed_bracket
          ? L(`Пары первого раунда заданы местами в группах: ${pairs}.`, `First-round pairs are set by group places: ${pairs}.`)
          : L(
              "Пары определяются после групп: сначала сеются первые места, затем вторые и так далее, внутри — по результатам.",
              "Pairs are set after the groups: first places are seeded first, then second places and so on, by results.",
            ),
        L("Все матчи — до двух побед.", "All matches are best of three games."),
        ...[...byRules].map(([text, ks]) =>
          byRules.size === 1
            ? L(`Во всех раундах ${text}.`, `In every round: ${text}.`)
            : `${ks.map((k) => pick(ROUND[k])).join(", ")}: ${text}.`.replace(/^./, (c) => c.toUpperCase()),
        ),
        ...(direct >= 4
          ? [
              t.third_place
                ? L("Проигравшие полуфиналов играют матч за 3-е место.", "The losing semifinalists play for 3rd place.")
                : L("Матч за 3-е место не играется, проигравшие полуфиналов делят 3–4 места.", "There is no 3rd-place match: the losing semifinalists share places 3–4."),
            ]
          : []),
        rating,
      ],
    });
    if (t.plate) {
      sections.push({
        title: L("Сетка B", "Bracket B"),
        items: [
          L(
            "Играют все, кто не вышел в плей-офф. Победитель занимает место сразу после участников плей-офф.",
            "For everyone who didn't reach the playoff. The winner takes the place right after the playoff participants.",
          ),
          L(`Матчи до двух побед, ${game(t.plate_settings ?? DEFAULT_PLATE_RULES)}.`, `Best of three, ${game(t.plate_settings ?? DEFAULT_PLATE_RULES)}.`),
        ],
      });
    }
  }

  sections.push({
    title: L("Неявка и снятие", "No-shows and withdrawals"),
    items: [
      L(
        "Неявка на матч — техническое поражение 0:2. Воланы при этом не начисляются.",
        "A no-show loses the match 0:2 by walkover. No points are added to the shuttle totals.",
      ),
      L(
        "Если участник снялся с турнира, сыгранные матчи остаются в силе, а в несыгранных ему засчитываются технические поражения.",
        "If a participant withdraws, played matches stand and the remaining ones are lost by walkover.",
      ),
    ],
  });
  return sections;
}
