"use server";

import { sinPermiso, soloMaestro } from "@/lib/sesion";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { generarToken, hashToken } from "@/lib/tokens";
import { sincronizarShopify, publicarInventarioShopify } from "@/lib/shopify";
import type { Result } from "@/components/ui/client";

export async function crearToken(_p: Result, fd: FormData): Promise<Result & { token?: string }> {
  const sinAcceso = await sinPermiso("integraciones"); if (sinAcceso) return { error: sinAcceso };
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
  const sinAcceso = await sinPermiso("integraciones"); if (sinAcceso) return { error: sinAcceso };
  const supabase = await createClient();
  const { error } = await supabase.from("api_tokens").update({ activo: false }).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/integraciones");
  return { ok: "Token revocado." };
}

export async function sincronizarAhora(_p: Result, fd: FormData): Promise<Result> {
  const sinAcceso = await sinPermiso("integraciones"); if (sinAcceso) return { error: sinAcceso };
  const dias = [7, 15, 30].includes(Number(fd.get("dias"))) ? Number(fd.get("dias")) : 7;
  try {
    const r = await sincronizarShopify(dias);
    revalidatePath("/integraciones"); revalidatePath("/pedidos"); revalidatePath("/resumen");
    return { ok: `Shopify (${dias} días): ${r.resumen}` };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Error al sincronizar" };
  }
}

export async function publicarInventario(): Promise<Result> {
  const sinAcceso = await sinPermiso("integraciones"); if (sinAcceso) return { error: sinAcceso };
  const r = await publicarInventarioShopify();
  const resumen = `${r.actualizados} productos actualizados en Shopify, ${r.sinCambio} sin cambio`;
  const { createAdminClient } = await import("@/lib/supabase/admin");
  await createAdminClient().from("sync_log").insert({ fuente: "shopify", resultado: `Inventario: ${resumen}`, detalle: { errores: r.avisos.slice(0, 50) } });
  revalidatePath("/integraciones");
  return r.avisos.length && !r.actualizados && !r.sinCambio ? { error: r.avisos.join(" · ") } : { ok: `${resumen}${r.avisos.length ? `. ${r.avisos.length} aviso(s) en la bitácora` : ""}.` };
}

export async function cambiarEscrituraShopify(activa: boolean): Promise<Result> {
  const sinAcceso = await soloMaestro(); if (sinAcceso) return { error: sinAcceso };
  const supabase = await createClient();
  const { error } = await supabase.from("ajustes").upsert({ clave: "shopify_escritura", valor: activa, actualizado_en: new Date().toISOString() });
  if (error) return { error: error.message.includes("ajustes") ? "Falta correr la migración 0013_pruebas.sql en Supabase." : error.message };
  revalidatePath("/integraciones");
  return { ok: activa ? "Listo: la app ya envía inventario y guías a Shopify." : "Modo pruebas: la app ya no escribe en Shopify." };
}

const GRUPOS = ["clientes", "puntos_venta", "maquiladores", "direccion"];

/** Borra los datos de prueba. Siempre la operación; los grupos marcados además. Pide escribir BORRAR. */
export async function reiniciarDatos(_p: Result, fd: FormData): Promise<Result> {
  const sinAcceso = await soloMaestro(); if (sinAcceso) return { error: sinAcceso };
  if (String(fd.get("confirmacion") ?? "").trim().toUpperCase() !== "BORRAR") return { error: "Escribe BORRAR para confirmar." };
  const grupos = GRUPOS.filter((g) => fd.get(g) === "on");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("reiniciar_datos", { p_grupos: grupos });
  if (error) return { error: error.message.includes("reiniciar_datos") ? "Falta correr la migración 0013_pruebas.sql en Supabase." : error.message };
  revalidatePath("/", "layout");
  const conteo = Object.entries((data ?? {}) as Record<string, number>).filter(([, n]) => n > 0).map(([t, n]) => `${n} ${t.replace(/_/g, " ")}`).join(", ");
  return { ok: `Datos borrados${conteo ? `: ${conteo}` : ""}. Ya puedes sincronizar Shopify (30 días) para traer los pedidos reales.` };
}
