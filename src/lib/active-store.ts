/**
 * Uma pessoa pode ter mais de uma loja (empresa) no mesmo login. A loja em uso fica num cookie, mas o cookie só vale
 * se a pessoa realmente tiver vínculo com ela: a decisão é sempre conferida no servidor, com os vínculos vindos do banco.
 */
export const STORE_COOKIE = "precificai_store";

/** Máximo de lojas por pessoa (trava de segurança para o cadastro feito pela equipe Shogun). */
export const MAX_STORES_PER_USER = 10;

/** Vínculo escolhido: o da loja do cookie, se for uma das lojas da pessoa; senão a mais antiga (a primeira da lista). */
export function pickMembership<T extends { org: { id: string } }>(memberships: T[], wanted: string | null | undefined): T | null {
  if (memberships.length === 0) return null;
  return memberships.find((m) => m.org.id === wanted) ?? memberships[0];
}
