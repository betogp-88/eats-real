"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { generarToken, hashToken } from "@/lib/tokens";
import { sincronizarShopify } from "@/lib/shopify";
import type { Result } from "@/components/ui/client";

export async function crearToken(_p: Result, fd: FormData): Promise<Result & { token?: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Sesión no válida." };
  const nombre = String(fd.get("nombre") ?? "").trim() || "Claude";
  const token = generarToken();
  const { error } = await supabase.from("api_tokens").insert({ user_id: user.id, nombre, token_hash: hashToken(token) });
  if (error) return { error: error.message };
  revalidatePath("/integraciones");
  return { ok: "Token creado. Cópialo ahora: no se vuelve a mostrar.", token };
}

export async function revocarToken(id: string): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.from("api_tokens").update({ activo: false }).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/integraciones");
  return { ok: "Token revocado." };
}

export async function sincronizarAhora(_p: Result, fd: FormData): Promise<Result> {
  const dias = [7, 15, 30].includes(Number(fd.get("dias"))) ? Number(fd.get("dias")) : 7;
  try {
    const r = await sincronizarShopify(dias);
    revalidatePath("/integraciones"); revalidatePath("/pedidos"); revalidatePath("/resumen");
    return { ok: `Shopify (${dias} días): ${r.resumen}` };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Error al sincronizar" };
  }
}
