"use server";

import { sinPermiso } from "@/lib/sesion";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import type { Result } from "@/components/ui/client";

function revalidar() { ["/resumen", "/resumen/configuracion", "/consejo", "/"].forEach((p) => revalidatePath(p)); }

export async function agregarNota(_p: Result, fd: FormData): Promise<Result> {
  const sinAcceso = await sinPermiso("dashboard"); if (sinAcceso) return { error: sinAcceso };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const texto = String(fd.get("texto") ?? "").trim();
  if (!texto) return { error: "Escribe la nota." };
  const { data: perfil } = user ? await supabase.schema("public").from("perfiles").select("nombre, email").eq("id", user.id).maybeSingle() : { data: null };
  const { error } = await supabase.from("notas").insert({ texto, tipo: String(fd.get("tipo") ?? "semanal"), autor_id: user?.id ?? null, autor_nombre: perfil?.nombre || perfil?.email?.split("@")[0] || "—", fecha: String(fd.get("fecha") ?? "") || new Date().toISOString().slice(0, 10) });
  if (error) return { error: error.message };
  revalidar();
  return { ok: "Nota guardada." };
}

export async function eliminarNota(id: string): Promise<Result> {
  const sinAcceso = await sinPermiso("dashboard"); if (sinAcceso) return { error: sinAcceso };
  const supabase = await createClient();
  const { error } = await supabase.from("notas").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidar();
  return { ok: "Nota eliminada." };
}

export async function guardarWebDiario(_p: Result, fd: FormData): Promise<Result> {
  const sinAcceso = await sinPermiso("dashboard"); if (sinAcceso) return { error: sinAcceso };
  const supabase = await createClient();
  const fecha = String(fd.get("fecha") ?? "");
  if (!fecha) return { error: "Indica la fecha." };
  const num = (k: string) => { const v = String(fd.get(k) ?? "").trim(); return v === "" ? null : Number(v); };
  const { error } = await supabase.from("web_diario").upsert({ fecha, visitas: num("visitas"), conversion: num("conversion"), carritos_abandonados: num("carritos_abandonados"), pedidos: num("pedidos"), ventas: num("ventas"), fuente: "manual", actualizado_en: new Date().toISOString() }, { onConflict: "fecha" });
  if (error) return { error: error.message };
  revalidar();
  return { ok: "Datos web guardados." };
}

/** Guarda la escalera: fd trae meta[<YYYY-MM>][<canal>] */
export async function guardarMetasMensuales(_p: Result, fd: FormData): Promise<Result> {
  const sinAcceso = await sinPermiso("dashboard"); if (sinAcceso) return { error: sinAcceso };
  const supabase = await createClient();
  const filas: { mes: string; canal: string; monto: number }[] = [];
  const borrar: { mes: string; canal: string }[] = [];
  for (const [k, v] of fd.entries()) {
    const m = /^meta\[(\d{4}-\d{2})\]\[([a-z_]+)\]$/.exec(k);
    if (!m) continue;
    const val = String(v).trim();
    if (val === "" || Number(val) === 0) borrar.push({ mes: `${m[1]}-01`, canal: m[2] }); else filas.push({ mes: `${m[1]}-01`, canal: m[2], monto: Number(val) });
  }
  if (filas.length) { const { error } = await supabase.from("metas_mensuales").upsert(filas, { onConflict: "mes,canal" }); if (error) return { error: error.message }; }
  for (const b of borrar) await supabase.from("metas_mensuales").delete().eq("mes", b.mes).eq("canal", b.canal);
  revalidar();
  return { ok: "Metas guardadas." };
}

export async function guardarIndicadores(_p: Result, fd: FormData): Promise<Result> {
  const sinAcceso = await sinPermiso("dashboard"); if (sinAcceso) return { error: sinAcceso };
  const supabase = await createClient();
  const filas = ["margen_bruto_pct", "margen_neto_pct", "puntos_venta_activos", "ticket_promedio", "recompra_pct"].map((clave) => ({ clave, valor: Number(fd.get(clave) ?? 0) || 0 })).filter((f) => f.valor > 0);
  const { error } = await supabase.from("metas_indicadores").upsert(filas, { onConflict: "clave" });
  if (error) return { error: error.message };
  revalidar();
  return { ok: "Indicadores guardados." };
}

export async function guardarPresupuesto(_p: Result, fd: FormData): Promise<Result> {
  const sinAcceso = await sinPermiso("dashboard"); if (sinAcceso) return { error: sinAcceso };
  const supabase = await createClient();
  const categoria = String(fd.get("categoria") ?? "").trim();
  if (!categoria) return { error: "Indica la categoría." };
  const { error } = await supabase.from("presupuestos").upsert({ tipo: String(fd.get("tipo") ?? "gasto"), categoria, monto_mensual: Number(fd.get("monto_mensual") ?? 0) || 0, por_cliente_nuevo: Number(fd.get("por_cliente_nuevo") ?? 0) || 0, nota: String(fd.get("nota") ?? "").trim() || null }, { onConflict: "tipo,categoria" });
  if (error) return { error: error.message };
  revalidar();
  return { ok: "Presupuesto guardado." };
}

export async function eliminarPresupuesto(id: string): Promise<Result> {
  const sinAcceso = await sinPermiso("dashboard"); if (sinAcceso) return { error: sinAcceso };
  const supabase = await createClient();
  const { error } = await supabase.from("presupuestos").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidar();
  return { ok: "Presupuesto eliminado." };
}
