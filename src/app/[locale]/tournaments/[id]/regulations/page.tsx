import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getStaff, isOwner } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatTournamentDates } from "@/lib/date-format";
import { ORGANIZER_COLUMNS, organizerName, type Organizer } from "@/lib/organizers";
import { DEFAULT_GENERAL, splitRules, tournamentRules } from "@/lib/regulations";
import { TOURNAMENT_COLUMNS, tournamentName, tournamentVenue, type Tournament } from "@/lib/tournaments";
import { saveGeneralRules } from "@/app/actions/regulations";
import { GeneralRulesEditor } from "@/components/GeneralRulesEditor";
import { PrintButton } from "@/components/PrintButton";

/** Regulations of a tournament: its settings in words plus the general rules (SPEC 7a). */
export default async function RegulationsPage({ params }: PageProps<"/[locale]/tournaments/[id]/regulations">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const supabase = await createClient();
  const [{ data }, { data: stored }] = await Promise.all([
    supabase.from("tournaments").select(TOURNAMENT_COLUMNS).eq("id", id).maybeSingle(),
    supabase.from("regulations").select("general_ru, general_en").maybeSingle(),
  ]);
  if (!data) notFound();
  const tournament = data as Tournament;
  const { data: organizer } = tournament.organizer_id
    ? await supabase.from("organizers").select(ORGANIZER_COLUMNS).eq("id", tournament.organizer_id).maybeSingle()
    : { data: null };

  const t = await getTranslations("regulations");
  const format = await getFormatter();
  const staff = await getStaff();
  const general = { ru: stored?.general_ru || DEFAULT_GENERAL.ru, en: stored?.general_en || DEFAULT_GENERAL.en };
  const sections = [
    ...tournamentRules(tournament, locale),
    { title: t("general"), items: splitRules(locale === "en" ? general.en : general.ru) },
  ];
  const facts = [
    [
      t("date"),
      [formatTournamentDates(format, tournament, { dateStyle: "long" }), tournament.start_time?.slice(0, 5)].filter(Boolean).join(", "),
    ],
    [t("venue"), tournamentVenue(tournament, locale)],
    [t("organizer"), organizer && organizerName(organizer as Organizer, locale)],
  ].filter(([, v]) => v);

  return (
    <section className="mx-auto max-w-3xl space-y-6 print:max-w-none print:space-y-3 print:text-[10.5pt]">
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <Link href={`/tournaments/${id}`} className="mr-auto text-sm text-muted hover:text-accent">
          ← {t("back")}
        </Link>
        <PrintButton label={t("print")} />
      </div>
      <header>
        <p className="text-sm text-muted">{t("title")}</p>
        <h1 className="text-2xl font-semibold">{tournamentName(tournament, locale)}</h1>
        {facts.length > 0 && (
          <dl className="mt-2 space-y-0.5 text-sm">
            {facts.map(([k, v]) => (
              <div key={k} className="flex gap-2">
                <dt className="text-muted">{k}:</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        )}
      </header>
      {sections.map((s, i) => (
        <section key={s.title} className="card p-5 print:rounded-none print:border-0 print:p-0">
          <h2 className="mb-2 font-semibold print:break-after-avoid">
            {i + 1}. {s.title}
          </h2>
          <ol className="space-y-1.5 text-sm print:space-y-0.5 print:text-[10.5pt]">
            {s.items.map((item, j) => (
              <li key={j} className="flex gap-3 break-inside-avoid">
                <span className="w-8 shrink-0 text-muted tabular-nums">
                  {i + 1}.{j + 1}
                </span>
                <span className="min-w-0 break-words">{item}</span>
              </li>
            ))}
          </ol>
        </section>
      ))}
      {isOwner(staff) && <GeneralRulesEditor ru={general.ru} en={general.en} save={saveGeneralRules} />}
    </section>
  );
}
