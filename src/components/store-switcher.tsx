"use client";

import { useEffect, useId, useRef, useState } from "react";
import { switchStore } from "@/app/(app)/actions";

export type StoreOption = { id: string; name: string; role: "owner" | "manager" | "viewer" };

const ROLE: Record<StoreOption["role"], string> = { owner: "dono", manager: "gerente", viewer: "só leitura" };

/**
 * Troca de loja no cabeçalho: o nome da loja em uso vira um botão que abre a lista das lojas da pessoa.
 * Escolher uma leva para o Início dela; cada loja tem os próprios dados e números.
 */
export function StoreSwitcher({ stores, activeId }: { stores: StoreOption[]; activeId: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const active = stores.find((s) => s.id === activeId) ?? stores[0];

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => e.target instanceof Node && !root.current?.contains(e.target) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div ref={root} className="relative min-w-0">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-label={`Loja em uso: ${active.name}. Trocar de loja`}
        onClick={() => setOpen((v) => !v)}
        className="relative flex max-w-full items-center gap-1.5 text-left text-xs font-semibold text-white/90 before:absolute before:-inset-x-1 before:-inset-y-3 before:content-['']"
      >
        <span className="truncate">{active.name}</span>
        <svg aria-hidden viewBox="0 0 20 20" className={`size-3.5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="m5 8 5 5 5-5" />
        </svg>
      </button>
      {open ? (
        <div id={id} role="menu" className="absolute left-0 top-full z-30 mt-3 w-[min(22rem,calc(100vw-2rem))] overflow-hidden card text-foreground shadow-xl">
          <p className="border-b border-border px-4 py-2 text-xs font-semibold uppercase tracking-wider text-muted">Suas lojas</p>
          <ul className="max-h-[60dvh] divide-y divide-border overflow-y-auto">
            {stores.map((s) => (
              <li key={s.id}>
                <form action={switchStore}>
                  <input type="hidden" name="orgId" value={s.id} />
                  <button type="submit" role="menuitem" aria-current={s.id === activeId ? "true" : undefined} className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-2 text-left">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">{s.name}</span>
                      <span className="block text-xs text-muted">{ROLE[s.role]}</span>
                    </span>
                    {s.id === activeId ? <span aria-hidden className="shrink-0 text-base font-bold text-primary">✓</span> : null}
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
