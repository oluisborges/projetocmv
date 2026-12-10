"use client";

import { useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PendingLabel } from "./spinner";

/**
 * "Excluir" de item arquivado: abre uma janela que diz o que vai sumir e que não tem volta.
 * Cancelar é o botão em foco; o vermelho só age no toque. Se o servidor recusar (ex.: ainda está em fichas), o motivo aparece na própria janela.
 */
export function DeleteForeverButton({
  id,
  name,
  what,
  consequence,
  action,
  variant = "text",
}: {
  id: string;
  name: string;
  /** "insumo", "embalagem", "receita", "produto": entra no título. */
  what: string;
  /** O que some junto, em linguagem simples. */
  consequence: string;
  action: (id: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  /** "text": só o texto vermelho (linha de lista). "block": botão grande com borda (cartão). */
  variant?: "text" | "block";
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function open() {
    setError(null);
    dialog.current?.showModal();
  }

  function confirm() {
    start(async () => {
      const result = await action(id);
      if (result.ok) {
        dialog.current?.close();
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <>
      <button type="button" onClick={open} aria-label={`Excluir ${name} para sempre`} className={variant === "block" ? "h-11 w-full rounded-xl border border-danger/40 text-sm font-semibold text-danger" : "h-11 shrink-0 px-2 text-sm font-semibold text-danger"}>
        Excluir
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        onClick={(e) => e.target === dialog.current && !pending && dialog.current?.close()}
        onCancel={(e) => pending && e.preventDefault()}
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl bg-surface p-0 text-foreground shadow-xl backdrop:bg-black/50"
      >
        <div className="flex flex-col gap-4 p-5">
          <div className="flex flex-col gap-2">
            <h2 id={titleId} className="text-lg font-extrabold leading-snug">
              Excluir {what} para sempre?
            </h2>
            <p className="break-words rounded-lg bg-danger/10 px-3 py-2 text-sm font-semibold text-danger">{name}</p>
            <p className="text-sm leading-relaxed text-muted">
              {consequence} <span className="font-semibold text-foreground">Não dá para desfazer.</span> Se só quer tirar da lista, deixe arquivado.
            </p>
          </div>
          {error ? (
            <p role="alert" className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm leading-snug">
              {error}
            </p>
          ) : null}
          <div className="grid grid-cols-2 gap-3">
            <button type="button" autoFocus disabled={pending} onClick={() => dialog.current?.close()} className={`h-12 card font-semibold disabled:opacity-60 ${error ? "col-span-2" : ""}`}>
              {error ? "Fechar" : "Cancelar"}
            </button>
            {error ? null : (
              <button type="button" onClick={confirm} disabled={pending} aria-busy={pending} className="h-12 rounded-xl bg-danger font-semibold text-white disabled:opacity-70">
                {pending ? <PendingLabel>Excluindo…</PendingLabel> : "Excluir"}
              </button>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}
