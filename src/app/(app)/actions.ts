"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { STORE_COOKIE } from "@/lib/active-store";
import { requireStaff, requireUser, VIEW_AS_COOKIE } from "@/lib/auth";
import { findAnnouncement } from "@/lib/announcements";
import { createClient } from "@/lib/supabase/server";

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  (await cookies()).delete(VIEW_AS_COOKIE);
  (await cookies()).delete(STORE_COOKIE);
  redirect("/login");
}

/**
 * A pessoa troca de loja a qualquer hora. Só vale uma loja em que ela tem vínculo (conferido no servidor, nunca pelo que o navegador mandou);
 * depois da troca ela cai no Início da loja escolhida, que tem os próprios dados e números.
 */
export async function switchStore(formData: FormData) {
  const session = await requireUser();
  const orgId = z.uuid().safeParse(formData.get("orgId"));
  if (!orgId.success || !session.memberships.some((m) => m.org.id === orgId.data)) redirect("/");

  (await cookies()).set(STORE_COOKIE, orgId.data, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  revalidatePath("/", "layout");
  redirect("/");
}

/** Equipe Shogun passa a ver o app como a marmitaria escolhida: o admin com permissão de editar, o gestor só leitura (e só das liberadas). */
export async function viewAsOrganization(formData: FormData) {
  await requireStaff();
  const orgId = z.uuid().safeParse(formData.get("orgId"));
  if (!orgId.success) redirect("/admin");

  const supabase = await createClient();
  const { data: org } = await supabase.from("organizations").select("id").eq("id", orgId.data).maybeSingle();
  if (!org) redirect("/admin");

  (await cookies()).set(VIEW_AS_COOKIE, org.id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 2, // some sozinho em 2 horas
  });
  redirect("/");
}

export async function exitViewAs() {
  (await cookies()).delete(VIEW_AS_COOKIE);
  redirect("/admin");
}

/** "Entendi, não precisa mais mostrar": grava na conta da PESSOA logada (o admin que entra "vendo como" um cliente conta como o admin, não como o cliente). */
export async function dismissAnnouncement(noticeId: string): Promise<void> {
  const session = await requireUser();
  if (!findAnnouncement(noticeId)) return;
  const supabase = await createClient();
  await supabase.from("notice_dismissals").upsert({ user_id: session.userId, notice_id: noticeId }, { onConflict: "user_id,notice_id", ignoreDuplicates: true });
}
