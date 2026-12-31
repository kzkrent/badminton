"use server";

import { revalidatePath } from "next/cache";
import { getStaff, isOwner } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type RegulationsState = { error?: "forbidden" | "generic"; ok?: number };

/** General rules for every tournament (owner only); an empty text returns to the default one. */
export async function saveGeneralRules(prev: RegulationsState, fd: FormData): Promise<RegulationsState> {
  if (!isOwner(await getStaff())) return { error: "forbidden" };
  const text = (key: string) => String(fd.get(key) ?? "").replace(/\r\n/g, "\n").trim().slice(0, 10000) || null;
  const supabase = await createClient();
  const { error } = await supabase
    .from("regulations")
    .upsert({ id: 1, general_ru: text("general_ru"), general_en: text("general_en"), updated_at: new Date().toISOString() });
  if (error) return { error: "generic" };
  revalidatePath("/[locale]", "layout");
  return { ok: (prev.ok ?? 0) + 1 };
}
