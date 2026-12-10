"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireMember } from "@/lib/auth";
import { baseUnitOf, isCompatibleUnit, isPurchaseUnit, toBaseQty, type PurchaseUnit } from "@/lib/calc";
import { parseDecimal } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export type FormState = { error?: string; ok?: string };
export type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const NO_PERMISSION = "Você só tem acesso de leitura. Peça a um gerente para alterar.";

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

/** Número em formato brasileiro. Vazio = null (campo opcional). */
function optionalNumber(raw: unknown, label: string, { min = 0, max = 1_000_000 } = {}): Parsed<number | null> {
  const text = String(raw ?? "").trim();
  if (text === "") return { ok: true, value: null };
  const s = parseDecimal(text);
  const n = s === null ? NaN : Number(s);
  if (!Number.isFinite(n) || n <= min || n > max) {
    return { ok: false, error: `${label}: digite um número maior que ${min}.` };
  }
  return { ok: true, value: n };
}

type RecipeSettingsInput = {
  name: string;
  category: string | null;
  portions: number | null;
  /** sempre em gramas */
  portionWeight: number | null;
  portionWeightUnit: "g" | "kg" | "ml" | "l" | "un";
  cookingLossPct: number;
};

function readSettings(raw: {
  name: unknown;
  category?: unknown;
  portions: unknown;
  portionWeight: unknown;
  portionWeightUnit?: unknown;
  cookingLoss: unknown;
}, labels: { name: string; weight: string } = { name: "Dê um nome à ficha (até 80 letras).", weight: "Peso da porção" }): Parsed<RecipeSettingsInput> {
  const name = String(raw.name ?? "").trim();
  if (!name || name.length > 80) return { ok: false, error: labels.name };

  const category = String(raw.category ?? "").trim() || null;
  if (category && category.length > 40) return { ok: false, error: "Categoria muito longa." };

  const portions = optionalNumber(raw.portions, "Porções", { max: 100_000 });
  if (!portions.ok) return portions;
  const weightUnit = raw.portionWeightUnit === "kg" || raw.portionWeightUnit === "ml" || raw.portionWeightUnit === "l" || raw.portionWeightUnit === "un" ? raw.portionWeightUnit : "g";
  const weightTyped = optionalNumber(raw.portionWeight, labels.weight, { max: 100_000 });
  if (!weightTyped.ok) return weightTyped;
  // O que o dono digitou (em g ou kg) vira gramas, que é o que o cálculo usa.
  const weight: { value: number | null } = {
    value: weightTyped.value === null ? null : toBaseQty(weightTyped.value, weightUnit).toNumber(),
  };
  if (portions.value === null && weight.value === null) {
    return { ok: false, error: "Informe quantas porções a receita rende, ou o peso de cada porção." };
  }

  let loss = 0;
  const lossText = String(raw.cookingLoss ?? "").trim();
  if (lossText !== "") {
    const s = parseDecimal(lossText);
    const n = s === null ? NaN : Number(s);
    if (!Number.isFinite(n) || n < 0 || n >= 100) return { ok: false, error: "Perda de cocção: digite um valor entre 0 e 99 (%)." };
    loss = n / 100;
  }

  return {
    ok: true,
    value: { name, category, portions: portions.value, portionWeight: weight.value, portionWeightUnit: weightUnit, cookingLossPct: loss },
  };
}

const toRow = (v: RecipeSettingsInput) => ({
  name: v.name,
  category: v.category,
  portions: v.portions,
  portion_weight: v.portionWeight,
  portion_weight_unit: v.portionWeightUnit,
  cooking_loss_pct: v.cookingLossPct,
});

export async function createRecipe(_prev: FormState, formData: FormData): Promise<FormState> {
  const { orgId, canWrite } = await requireMember();
  if (!canWrite) return { error: NO_PERMISSION };

  // Por unidade (padrão): uma porção, sem perda de cocção. Em lote: o dono informa porções/peso.
  if (formData.get("mode") !== "batch") {
    const name = String(formData.get("name") ?? "").trim();
    const category = String(formData.get("category") ?? "").trim() || null;
    if (!name) return { error: "Dê um nome ao produto." };
    if (name.length > 80) return { error: `O nome pode ter até 80 letras (este tem ${name.length}).` };
    if (category && category.length > 40) return { error: "Categoria muito longa." };

    const supabase = await createClient();
    const { data, error } = await supabase
      .from("recipes")
      .insert({ org_id: orgId, name, category, portions: 1, portion_weight: null, cooking_loss_pct: 0, mode: "serving" })
      .select("id")
      .single();
    if (error || !data) return { error: "Não foi possível criar a ficha." };

    revalidatePath("/cardapio");
    redirect(`/cardapio/${data.id}`);
  }

  const read = readSettings({
    name: formData.get("name"),
    category: formData.get("category"),
    portions: formData.get("portions"),
    portionWeight: formData.get("portion_weight"),
    portionWeightUnit: formData.get("portion_weight_unit"),
    cookingLoss: formData.get("cooking_loss"),
  });
  if (!read.ok) return { error: read.error };

  const supabase = await createClient();
  const { data, error } = await supabase.from("recipes").insert({ ...toRow(read.value), org_id: orgId, mode: "batch" }).select("id").single();
  if (error || !data) return { error: "Não foi possível criar a ficha." };

  revalidatePath("/cardapio");
  redirect(`/cardapio/${data.id}`);
}

/** Receita nova (arroz, estrogonofe…): um lote que rende 1 "porção", que é o peso total pronto. */
export async function createReceita(_prev: FormState, formData: FormData): Promise<FormState> {
  const { orgId, canWrite } = await requireMember();
  if (!canWrite) return { error: NO_PERMISSION };

  const read = readSettings({
    name: formData.get("name"),
    portions: "1",
    portionWeight: formData.get("ready_weight"),
    portionWeightUnit: formData.get("ready_unit"),
    cookingLoss: "0",
  }, { name: "Dê um nome à receita (até 80 letras).", weight: "Quanto rende pronta" });
  if (!read.ok) return { error: read.error };
  if (read.value.portionWeight === null) return { error: "Informe quanto a receita rende pronta (o peso total depois de cozida)." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("recipes")
    .insert({ ...toRow(read.value), org_id: orgId, mode: "batch", kind: "receita" })
    .select("id")
    .single();
  if (error || !data) return { error: "Não foi possível criar a receita." };

  revalidatePath("/ingredientes");
  redirect(`/ingredientes/receitas/${data.id}`);
}

export async function updateRecipeSettings(input: {
  id: string;
  name: string;
  portions: string;
  portionWeight: string;
  portionWeightUnit: string;
  cookingLoss: string;
}): Promise<Result> {
  const { orgId, canWrite } = await requireMember();
  if (!canWrite) return { ok: false, error: NO_PERMISSION };

  const id = z.uuid().safeParse(input.id);
  if (!id.success) return { ok: false, error: "Ficha inválida." };

  const supabase = await createClient();
  const { data: current } = await supabase.from("recipes").select("mode, kind").eq("id", id.data).eq("org_id", orgId).maybeSingle();
  if (!current) return { ok: false, error: "Ficha não encontrada." };
  // Receita: sempre 1 "porção" (o lote inteiro) e sem perda de cocção à parte; o que vale é o peso pronto informado.
  if (current.kind === "receita") input = { ...input, portions: "1", cookingLoss: "0" };

  if (current.mode === "serving") {
    // Ficha por unidade: porções e perda de cocção não existem; só o nome muda.
    const name = input.name.trim();
    if (!name || name.length > 80) return { ok: false, error: "Dê um nome à ficha (até 80 letras)." };
    const { data, error } = await supabase.from("recipes").update({ name }).eq("id", id.data).eq("org_id", orgId).select("id").maybeSingle();
    if (error || !data) return { ok: false, error: "Não foi possível salvar." };
    revalidatePath("/cardapio");
    return { ok: true };
  }

  const read = readSettings(input);
  if (!read.ok) return read;

  const v = read.value;
  const row = {
    name: v.name,
    portions: v.portions,
    portion_weight: v.portionWeight,
    portion_weight_unit: v.portionWeightUnit,
    cooking_loss_pct: v.cookingLossPct,
  };
  const { data, error } = await supabase.from("recipes").update(row).eq("id", id.data).eq("org_id", orgId).select("id").maybeSingle();
  if (error || !data) return { ok: false, error: "Não foi possível salvar." };

  revalidatePath("/cardapio");
  revalidatePath("/ingredientes");
  return { ok: true };
}

/** Código do produto e observação sobre a porção: campos de organização, opcionais. */
export async function updateRecipeDetails(input: { id: string; code: string; note: string }): Promise<Result> {
  const { orgId, canWrite } = await requireMember();
  if (!canWrite) return { ok: false, error: NO_PERMISSION };

  const id = z.uuid().safeParse(input.id);
  if (!id.success) return { ok: false, error: "Ficha inválida." };
  const code = input.code.trim();
  const note = input.note.trim();
  if (code.length > 40) return { ok: false, error: "O código pode ter até 40 caracteres." };
  if (note.length > 200) return { ok: false, error: "A observação pode ter até 200 caracteres." };

  const supabase = await createClient();
  const { data, error } = await supabase.from("recipes").update({ code: code || null, portion_note: note || null }).eq("id", id.data).eq("org_id", orgId).select("id").maybeSingle();
  if (error || !data) return { ok: false, error: "Não foi possível salvar." };
  revalidatePath("/cardapio");
  return { ok: true };
}

/** Quantidade + unidade escolhida -> quantidade na unidade-base do item (g/ml/un). `null` se inválida. */
function toBase(qtyText: string, unit: string, ingredientUnit: string): { qty: number; unit: PurchaseUnit } | { error: string } {
  const parsed = parseDecimal(qtyText);
  const typed = parsed === null ? NaN : Number(parsed);
  if (!(typed > 0)) return { error: "Digite uma quantidade maior que zero, como 500." };
  if (!isPurchaseUnit(unit) || !isPurchaseUnit(ingredientUnit) || !isCompatibleUnit(unit, baseUnitOf(ingredientUnit))) {
    return { error: "Essa unidade não combina com o item (ex.: litro para algo em gramas)." };
  }
  const base = toBaseQty(typed, unit).toNumber();
  if (base > 10_000_000) return { error: "Quantidade muito grande." };
  if (base < 0.0001) return { error: "Quantidade muito pequena." };
  return { qty: base, unit };
}

export async function addRecipeItem(input: { recipeId: string; ingredientId: string; qty: string; unit: string }): Promise<Result<{ itemId: string; qty: number; unit: string }>> {
  const { orgId, canWrite } = await requireMember();
  if (!canWrite) return { ok: false, error: NO_PERMISSION };

  const ids = z.object({ recipeId: z.uuid(), ingredientId: z.uuid() }).safeParse(input);
  if (!ids.success) return { ok: false, error: "Item inválido." };

  const supabase = await createClient();
  const { data: found } = await supabase.from("ingredients").select("kind, purchase_unit").eq("id", ids.data.ingredientId).eq("org_id", orgId).maybeSingle();
  // Não é um insumo? Pode ser uma Receita (o item é pesado em gramas prontas).
  const { data: receita } = found ? { data: null } : await supabase.from("recipes").select("id").eq("id", ids.data.ingredientId).eq("org_id", orgId).eq("kind", "receita").maybeSingle();
  const ing = found ?? (receita ? { kind: "receita", purchase_unit: "g" } : null);
  if (!ing) return { ok: false, error: "Insumo não encontrado." };

  const base = toBase(input.qty, input.unit, ing.purchase_unit);
  if ("error" in base) return { ok: false, error: base.error };

  // Insumo e receita entram no lote; embalagem é por porção. O servidor decide, não o navegador.
  const scope = ing.kind === "embalagem" ? "portion" : "batch";
  const { data, error } = await supabase
    .from("recipe_items")
    .insert({
      org_id: orgId,
      recipe_id: ids.data.recipeId,
      ...(receita ? { receita_id: receita.id } : { ingredient_id: ids.data.ingredientId }),
      net_qty: base.qty,
      qty_unit: base.unit,
      scope,
      counts_for_yield: scope === "batch",
    })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: receita ? "Não foi possível adicionar a receita (só marmitas usam receitas)." : "Não foi possível adicionar o item." };

  revalidatePath("/cardapio");
  return { ok: true, itemId: data.id, qty: base.qty, unit: base.unit };
}

export async function updateRecipeItemQty(itemId: string, rawQty: string, unit: string): Promise<Result<{ qty: number; unit: string }>> {
  const { orgId, canWrite } = await requireMember();
  if (!canWrite) return { ok: false, error: NO_PERMISSION };

  const id = z.uuid().safeParse(itemId);
  if (!id.success) return { ok: false, error: "Item inválido." };

  const supabase = await createClient();
  const { data: item } = await supabase.from("recipe_items").select("ingredient_id, receita_id").eq("id", id.data).eq("org_id", orgId).maybeSingle();
  // Item de receita é sempre em gramas prontas; o resto segue a unidade do insumo.
  const { data: ing } = !item
    ? { data: null }
    : item.receita_id
      ? { data: { purchase_unit: "g" } }
      : await supabase.from("ingredients").select("purchase_unit").eq("id", item.ingredient_id).eq("org_id", orgId).maybeSingle();
  if (!item || !ing) return { ok: false, error: "Item não encontrado." };

  const base = toBase(rawQty, unit, ing.purchase_unit);
  if ("error" in base) return { ok: false, error: base.error };

  const { data, error } = await supabase
    .from("recipe_items")
    .update({ net_qty: base.qty, qty_unit: base.unit })
    .eq("id", id.data)
    .eq("org_id", orgId)
    .select("net_qty")
    .maybeSingle();
  if (error || !data) return { ok: false, error: "Não foi possível salvar." };

  revalidatePath("/cardapio");
  return { ok: true, qty: Number(data.net_qty), unit: base.unit };
}

export async function removeRecipeItem(itemId: string): Promise<Result> {
  const { orgId, canWrite } = await requireMember();
  if (!canWrite) return { ok: false, error: NO_PERMISSION };
  const id = z.uuid().safeParse(itemId);
  if (!id.success) return { ok: false, error: "Item inválido." };

  const supabase = await createClient();
  const { error } = await supabase.from("recipe_items").delete().eq("id", id.data).eq("org_id", orgId);
  if (error) return { ok: false, error: "Não foi possível remover." };

  revalidatePath("/cardapio");
  return { ok: true };
}

export async function duplicateRecipe(formData: FormData): Promise<void> {
  const { orgId, canWrite } = await requireMember();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!canWrite || !id.success) return;

  const supabase = await createClient();
  const [{ data: recipe }, { data: items }] = await Promise.all([
    supabase.from("recipes").select("name, category, portions, portion_weight, portion_weight_unit, cooking_loss_pct, mode, kind, instructions").eq("id", id.data).eq("org_id", orgId).maybeSingle(),
    supabase.from("recipe_items").select("ingredient_id, receita_id, net_qty, qty_unit, scope, counts_for_yield, sort_order").eq("recipe_id", id.data).eq("org_id", orgId),
  ]);
  if (!recipe) return;

  const { data: copy } = await supabase
    .from("recipes")
    .insert({ ...recipe, name: `${recipe.name} (cópia)`.slice(0, 80), org_id: orgId })
    .select("id")
    .single();
  if (!copy) return;

  if (items && items.length > 0) {
    const { error } = await supabase.from("recipe_items").insert(items.map((i) => ({ ...i, org_id: orgId, recipe_id: copy.id })));
    if (error) {
      await supabase.from("recipes").delete().eq("id", copy.id).eq("org_id", orgId); // não deixa uma cópia vazia para trás
      return;
    }
  }

  revalidatePath("/cardapio");
  redirect(recipe.kind === "receita" ? `/ingredientes/receitas/${copy.id}` : `/cardapio/${copy.id}`);
}

export async function archiveRecipe(formData: FormData): Promise<void> {
  const { orgId, canWrite } = await requireMember();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!canWrite || !id.success) return;

  const supabase = await createClient();
  const { data: archived } = await supabase.from("recipes").update({ active: false }).eq("id", id.data).eq("org_id", orgId).select("kind").maybeSingle();
  revalidatePath("/cardapio");
  redirect(archived?.kind === "receita" ? "/ingredientes" : "/cardapio");
}

export async function restoreRecipe(formData: FormData): Promise<void> {
  const { orgId, canWrite } = await requireMember();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!canWrite || !id.success) return;

  const supabase = await createClient();
  const { data: restored } = await supabase.from("recipes").update({ active: true }).eq("id", id.data).eq("org_id", orgId).select("kind").maybeSingle();
  revalidatePath("/cardapio");
  redirect(restored?.kind === "receita" ? `/ingredientes/receitas/${id.data}` : `/cardapio/${id.data}`);
}

/** Exclui para sempre uma receita ou produto que já está arquivado (receita ainda usada por produto não sai). */
export async function deleteArchivedRecipe(id: string): Promise<Result> {
  const { orgId, canWrite } = await requireMember();
  if (!canWrite) return { ok: false, error: NO_PERMISSION };
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { ok: false, error: "Ficha inválida." };

  const supabase = await createClient();
  const { data: recipe } = await supabase.from("recipes").select("id, kind, active").eq("id", parsed.data).eq("org_id", orgId).maybeSingle();
  if (!recipe) return { ok: false, error: "Essa ficha não foi encontrada (talvez já tenha sido excluída)." };
  if (recipe.active) return { ok: false, error: "Só dá para excluir o que está arquivado. Arquive primeiro." };

  if (recipe.kind === "receita") {
    const { data: used } = await supabase.from("recipe_items").select("recipe_id").eq("org_id", orgId).eq("receita_id", parsed.data);
    const ids = [...new Set((used ?? []).map((u) => u.recipe_id as string))];
    if (ids.length > 0) {
      const { data: users } = await supabase.from("recipes").select("name").eq("org_id", orgId).in("id", ids).order("name");
      const names = (users ?? []).map((r) => r.name as string);
      const shown = names.length > 5 ? `${names.slice(0, 5).join(", ")} e mais ${names.length - 5}` : names.join(", ");
      return { ok: false, error: `Ainda é usada em ${names.length === 1 ? "uma ficha" : `${names.length} fichas`}: ${shown}. Tire a receita de lá primeiro, ou deixe arquivada.` };
    }
  }

  const { error } = await supabase.from("recipes").delete().eq("id", parsed.data).eq("org_id", orgId);
  if (error) return { ok: false, error: error.code === "23503" ? "Ainda é usada em outra ficha. Tire de lá primeiro." : "Não foi possível excluir. Tente de novo." };

  revalidatePath("/cardapio");
  revalidatePath("/ingredientes");
  return { ok: true };
}

/** Modo de preparo (receita) ou passo a passo da montagem (produto). Vazio apaga o texto. */
export async function saveRecipeInstructions(recipeId: string, text: string): Promise<Result> {
  const { orgId, canWrite } = await requireMember();
  if (!canWrite) return { ok: false, error: NO_PERMISSION };
  const id = z.uuid().safeParse(recipeId);
  if (!id.success) return { ok: false, error: "Ficha inválida." };
  const value = text.replace(/\r\n/g, "\n").trim();
  if (value.length > 4000) return { ok: false, error: "O texto passou de 4.000 letras. Resuma um pouco." };

  const supabase = await createClient();
  const { data, error } = await supabase.from("recipes").update({ instructions: value === "" ? null : value }).eq("id", id.data).eq("org_id", orgId).select("id").maybeSingle();
  if (error || !data) return { ok: false, error: "Não foi possível salvar o texto." };

  revalidatePath("/cardapio");
  revalidatePath("/ingredientes");
  return { ok: true };
}

/** A foto de referência do produto: o navegador já manda reduzida (JPEG em base64, até uns 300 KB). */
export async function saveRecipePhoto(recipeId: string, dataUrl: string): Promise<Result> {
  const { orgId, canWrite } = await requireMember();
  if (!canWrite) return { ok: false, error: NO_PERMISSION };
  const id = z.uuid().safeParse(recipeId);
  if (!id.success) return { ok: false, error: "Produto inválido." };
  if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(dataUrl)) return { ok: false, error: "Use uma foto em JPEG ou PNG." };
  if (dataUrl.length > 400_000) return { ok: false, error: "A foto ficou grande demais. Tente outra, de menor resolução." };

  const supabase = await createClient();
  const { data: product } = await supabase.from("recipes").select("id").eq("id", id.data).eq("org_id", orgId).eq("kind", "marmita").maybeSingle();
  if (!product) return { ok: false, error: "Produto não encontrado." };
  const { error } = await supabase.from("recipe_photos").upsert({ recipe_id: id.data, org_id: orgId, data_url: dataUrl, updated_at: new Date().toISOString() }, { onConflict: "recipe_id" });
  if (error) return { ok: false, error: "Não foi possível salvar a foto." };

  revalidatePath(`/cardapio/${id.data}/ficha`);
  return { ok: true };
}

export async function removeRecipePhoto(recipeId: string): Promise<Result> {
  const { orgId, canWrite } = await requireMember();
  if (!canWrite) return { ok: false, error: NO_PERMISSION };
  const id = z.uuid().safeParse(recipeId);
  if (!id.success) return { ok: false, error: "Produto inválido." };

  const supabase = await createClient();
  const { error } = await supabase.from("recipe_photos").delete().eq("recipe_id", id.data).eq("org_id", orgId);
  if (error) return { ok: false, error: "Não foi possível remover a foto." };

  revalidatePath(`/cardapio/${id.data}/ficha`);
  return { ok: true };
}

/** A ordem de montagem do produto: os ids dos itens na ordem escolhida (1, 2, 3…). Embalagens ficam fora. */
export async function saveItemOrder(recipeId: string, itemIds: string[]): Promise<Result> {
  const { orgId, canWrite } = await requireMember();
  if (!canWrite) return { ok: false, error: NO_PERMISSION };
  const parsed = z.object({ recipeId: z.uuid(), itemIds: z.array(z.uuid()).min(1).max(200) }).safeParse({ recipeId, itemIds });
  if (!parsed.success || new Set(parsed.data.itemIds).size !== parsed.data.itemIds.length) return { ok: false, error: "Ordem inválida." };

  const supabase = await createClient();
  // Só mexe em itens deste produto (e desta marmitaria): o resto do pedido é ignorado.
  const { data: own } = await supabase.from("recipe_items").select("id").eq("recipe_id", parsed.data.recipeId).eq("org_id", orgId).in("id", parsed.data.itemIds);
  const valid = new Set((own ?? []).map((r) => r.id as string));
  if (valid.size !== parsed.data.itemIds.length) return { ok: false, error: "Ordem inválida." };

  const results = await Promise.all(parsed.data.itemIds.map((itemId, index) => supabase.from("recipe_items").update({ sort_order: index + 1 }).eq("id", itemId).eq("org_id", orgId)));
  if (results.some((r) => r.error)) return { ok: false, error: "Não foi possível salvar a ordem." };

  revalidatePath(`/cardapio/${parsed.data.recipeId}/ficha`);
  return { ok: true };
}
