import { DeleteForeverButton } from "./delete-forever-button";
import { SubmitButton } from "./submit-button";

type Result = { ok: true } | { ok: false; error: string };

export type ArchivedItem = { id: string; name: string; sub?: string };

/**
 * Lista de itens arquivados: um cartão por item, com os dois botões grandes embaixo (Restaurar e Excluir).
 * Quem só lê (sem permissão de escrita) vê a lista, sem os botões.
 */
export function ArchivedRows({
  items,
  what,
  consequence,
  restore,
  remove,
  canWrite,
}: {
  items: ArchivedItem[];
  /** "insumo", "receita", "produto"… entra no texto da confirmação. */
  what: string | ((item: ArchivedItem) => string);
  consequence: string;
  restore: (formData: FormData) => Promise<void>;
  remove: (id: string) => Promise<Result>;
  canWrite: boolean;
}) {
  return (
    <ul className="flex flex-col gap-2">
      {items.map((it) => (
        <li key={it.id} className="flex flex-col gap-3 card p-3.5">
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="truncate font-semibold">{it.name}</span>
            {it.sub ? <span className="text-xs text-muted">{it.sub}</span> : null}
          </span>
          {canWrite ? (
            <div className="grid grid-cols-2 gap-2">
              <form action={restore} className="contents">
                <input type="hidden" name="id" value={it.id} />
                <SubmitButton pendingLabel="Restaurando…" className="h-11 w-full rounded-xl border border-primary/40 bg-tint text-sm font-semibold text-primary">
                  Restaurar
                </SubmitButton>
              </form>
              <DeleteForeverButton id={it.id} name={it.name} what={typeof what === "function" ? what(it) : what} consequence={consequence} action={remove} variant="block" />
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
