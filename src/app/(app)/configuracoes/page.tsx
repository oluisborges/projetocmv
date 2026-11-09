import Link from "next/link";
import { BackLink } from "@/components/back-link";
import { BrandFooter } from "@/components/brand-footer";
import { SubmitButton } from "@/components/submit-button";
import { getActiveMembership, getActiveOrg, requireUser } from "@/lib/auth";
import { signOut, switchStore } from "../actions";
import { CompanyForm, NameForm, PasswordForm } from "./settings-forms";

export const metadata = { title: "Configurações" };

const ROLE: Record<string, string> = { owner: "dono", manager: "gerente", viewer: "só leitura" };

export default async function SettingsPage() {
  const session = await requireUser();
  const active = await getActiveOrg();
  const membership = await getActiveMembership();
  const isOwner = membership?.role === "owner";

  if (active?.viewingAs) {
    return (
      <>
        <BackLink href="/">Início</BackLink>
        <h1 className="text-2xl font-extrabold tracking-tight">Configurações</h1>
        <p className="card p-4 text-sm text-muted">As configurações ficam desligadas no &quot;Ver como&quot;, porque são do cliente. Saia do &quot;Ver como&quot; para mexer nas suas.</p>
      </>
    );
  }

  const section = "flex flex-col gap-3 card p-4";
  const heading = "text-sm font-semibold uppercase tracking-wider text-muted";
  return (
    <>
      <BackLink href="/">Início</BackLink>
      <section className="flex flex-col gap-1">
        <h1 className="text-2xl font-extrabold tracking-tight">Configurações</h1>
        <p className="text-muted">
          {session.email}
          {membership ? ` · ${ROLE[membership.role] ?? membership.role}` : session.isStaff ? " · equipe Shogun" : ""}
        </p>
      </section>

      <section className={section}>
        <h2 className={heading}>Você</h2>
        <NameForm defaultName={session.fullName ?? ""} />
      </section>

      {session.memberships.length > 1 && membership ? (
        <section className={section}>
          <h2 className={heading}>Suas lojas</h2>
          <p className="text-sm text-muted">Cada loja tem os próprios dados e números. Você pode trocar a qualquer hora, aqui ou pelo nome da loja no topo.</p>
          <ul className="flex flex-col divide-y divide-border">
            {session.memberships.map((m) => (
              <li key={m.org.id} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{m.org.name}</span>
                  <span className="block text-xs text-muted">{ROLE[m.role] ?? m.role}</span>
                </span>
                {m.org.id === membership.org.id ? (
                  <span className="shrink-0 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">Em uso</span>
                ) : (
                  <form action={switchStore}>
                    <input type="hidden" name="orgId" value={m.org.id} />
                    <SubmitButton pendingLabel="Trocando…" className="h-11 shrink-0 rounded-xl border border-border bg-surface px-4 text-sm font-semibold">
                      Usar esta
                    </SubmitButton>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {membership ? (
        <section className={section}>
          <h2 className={heading}>Empresa</h2>
          {isOwner ? (
            <CompanyForm defaultName={membership.org.name} />
          ) : (
            <p className="text-sm">
              <strong>{membership.org.name}</strong>
              <span className="block text-muted">Só o dono da marmitaria pode mudar o nome da empresa.</span>
            </p>
          )}
        </section>
      ) : null}

      <section className={section}>
        <h2 className={heading}>Senha</h2>
        <PasswordForm />
      </section>

      <section className={section}>
        <h2 className={heading}>Outros</h2>
        {session.isStaff ? (
          <Link href="/admin" className="tap-area font-semibold text-primary underline">
            Painel Shogun
          </Link>
        ) : null}
        <Link href="/privacidade" className="tap-area font-semibold text-primary underline">
          Como seus dados são tratados
        </Link>
        <form action={signOut}>
          <SubmitButton pendingLabel="Saindo…" className="h-12 w-full rounded-xl border border-border bg-surface font-semibold text-danger">
            Sair da conta
          </SubmitButton>
        </form>
      </section>

      <BrandFooter />
    </>
  );
}
