import Image from "next/image";
import Link from "next/link";
import { AdminLink, SettingsLink } from "@/components/header-icons";
import { ActivityTracker } from "@/components/activity-tracker";
import { AdminAlertBanner } from "@/components/admin-alert-banner";
import { BottomNav } from "@/components/bottom-nav";
import { pickAnnouncement } from "@/lib/announcements";
import { AnnouncementModal } from "./announcement-modal";
import { devLockApplies, menuLocksFrom, PRODUCAO_DEV_LOCK, type MenuLock } from "@/lib/menu-locks";
import { NoticesBell } from "@/components/notices-bell";
import { StoreSwitcher } from "@/components/store-switcher";
import { getActiveOrg, requireUser } from "@/lib/auth";
import { loadMenuAlerts } from "@/lib/menu/server/alerts";
import { createClient } from "@/lib/supabase/server";
import { exitViewAs } from "./actions";
import { SubmitButton } from "@/components/submit-button";

/** Menus travados (sempre visíveis): "Produção" até a primeira marmita. */
async function menuLocks(orgId: string): Promise<{ producao: MenuLock | null }> {
  const supabase = await createClient();
  const recipes = await supabase.from("recipes").select("id", { count: "exact", head: true }).eq("org_id", orgId).eq("kind", "marmita").eq("active", true);
  return menuLocksFrom(recipes);
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await requireUser();
  const active = await getActiveOrg();
  const orgName = active?.orgName;
  // Lojas da pessoa (quando tem mais de uma, o nome da loja no topo vira o botão de trocar).
  const stores = session.memberships.map((m) => ({ id: m.org.id, name: m.org.name, role: m.role }));
  // Equipe Shogun (fora do "ver como"): cardápios que pararam de importar aparecem em qualquer tela.
  // O aviso é um extra: se falhar (chave de serviço ausente, banco lento), a tela continua funcionando.
  const locks = devLockApplies(session.isPlatformAdmin)
    ? { producao: PRODUCAO_DEV_LOCK }
    : active
      ? await menuLocks(active.orgId).catch(() => ({ producao: null }))
      : { producao: null };
  // Aviso de novidades: o que está no ar e que esta PESSOA (não o cliente que o admin está vendo) ainda não dispensou.
  const supabaseForNotices = await createClient();
  const { data: dismissed } = await supabaseForNotices.from("notice_dismissals").select("notice_id").eq("user_id", session.userId);
  const notice = pickAnnouncement({ dismissedIds: (dismissed ?? []).map((d) => d.notice_id as string), previewAllowed: session.isPlatformAdmin });
  const alerts = session.isPlatformAdmin && !active?.viewingAs ? await loadMenuAlerts().catch(() => []) : [];

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col lg:bg-background lg:shadow-[0_0_0_1px_var(--border),0_24px_70px_-34px_rgb(15_23_42/0.4)]" style={{ "--sticky-top": active?.viewingAs ? "6.75rem" : "4rem" } as React.CSSProperties}>
      {active?.viewingAs ? (
        <div role="status" className="sticky top-0 z-30 flex h-11 items-center justify-between gap-3 bg-warning px-4 text-sm text-white">
          <p className="min-w-0 truncate leading-tight">
            <span className="text-[11px] font-semibold uppercase tracking-wider opacity-90">Visualizando como </span>
            <span className="font-extrabold">{active.orgName}</span>
          </p>
          <form action={exitViewAs}>
            <SubmitButton pendingLabel="Saindo…" className="relative h-9 shrink-0 rounded-lg bg-white px-3 text-sm font-bold text-warning before:absolute before:-inset-1 before:content-['']">
              Sair
            </SubmitButton>
          </form>
        </div>
      ) : null}
      <header className={`sticky z-20 flex h-16 items-center justify-between gap-3 bg-brand-deep px-4 text-primary-foreground shadow-md ${active?.viewingAs ? "top-[2.75rem]" : "top-0"}`}>
        <span aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 bg-accent" />
        <div className="flex min-w-0 flex-1 flex-col gap-1 leading-none">
          <Link href="/" className="self-start">
            <Image src="/brand/logo-horizontal-escuro.svg" alt="Precificaí" width={635} height={128} priority className="h-6 w-auto shrink-0" />
          </Link>
          {stores.length > 1 && active && !active.viewingAs ? (
            <StoreSwitcher stores={stores} activeId={active.orgId} />
          ) : orgName ? (
            <span title={orgName} className="hidden truncate text-xs font-medium text-white/80 min-[360px]:block">
              {orgName}
            </span>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {active ? (
            <>
              <NoticesBell orgId={active.orgId} />
            </>
          ) : null}
          {/* Em "ver como", a barra é a da marmitaria: sem configurações nem atalhos de admin; a saída é o botão da faixa laranja. */}
          {active?.viewingAs ? null : (
            <>
              {session.isStaff ? <AdminLink alertCount={alerts.length} /> : null}
              <SettingsLink />
            </>
          )}
        </div>
      </header>
      <main className="flex flex-1 flex-col gap-6 px-4 py-6 pb-24">
        <AdminAlertBanner alerts={alerts} />
        {children}
      </main>
      <ActivityTracker />
      {notice ? <AnnouncementModal announcement={notice.announcement} preview={notice.preview} /> : null}
      <BottomNav locks={locks} producaoOpen={session.isPlatformAdmin} />
    </div>
  );
}
