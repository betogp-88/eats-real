"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { sinPermiso } from "@/lib/sesion";
import type { Result } from "@/components/ui/client";

const txt = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim() || null;
const num = (fd: FormData, k: string) => { const v = String(fd.get(k) ?? "").replace(/,/g, "").trim(); return v === "" ? null : Number(v); };
const MIGRACION = "Falta correr la migración 0014_roles_gastos_marketing.sql en Supabase.";
const traducir = (m: string) => (/campanas|campana_id|impresiones|clics|conversiones|alcance|ingresos/.test(m) ? MIGRACION : m);
function revalidar(id?: string) {
  ["/marketing", "/marketing/gastos", "/resumen", "/resultados", "/"].forEach((p) => revalidatePath(p));
  if (id) revalidatePath(`/marketing/campanas/${id}`);
}

function campanaDe(fd: FormData) {
  return {
    nombre: txt(fd, "nombre"), canal: txt(fd, "canal") ?? "Meta", objetivo: txt(fd, "objetivo"),
    estado: txt(fd, "estado") ?? "activa", fecha_inicio: txt(fd, "fecha_inicio"), fecha_fin: txt(fd, "fecha_fin"),
    presupuesto: num(fd, "presupuesto"), enlace: txt(fd, "enlace"), externo_id: txt(fd, "externo_id"), notas: txt(fd, "notas"),
  };
}

export async function crearCampana(_p: Result, fd: FormData): Promise<Result> {
  const sinAcceso = await sinPermiso("marketing"); if (sinAcceso) return { error: sinAcceso };
  const c = campanaDe(fd);
  if (!c.nombre) return { error: "Ponle nombre a la campaña." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("campanas").insert({ ...c, fecha_inicio: c.fecha_inicio ?? undefined }).select("id").single();
  if (error) return { error: traducir(error.message) };
  revalidar();
  redirect(`/marketing/campanas/${data.id}?ok=Campaña+creada`);
}

export async function actualizarCampana(id: string, _p: Result, fd: FormData): Promise<Result> {
  const sinAcceso = await sinPermiso("marketing"); if (sinAcceso) return { error: sinAcceso };
  const c = campanaDe(fd);
  if (!c.nombre) return { error: "Ponle nombre a la campaña." };
  const supabase = await createClient();
  const { error } = await supabase.from("campanas").update({ ...c, fecha_inicio: c.fecha_inicio ?? undefined }).eq("id", id);
  if (error) return { error: traducir(error.message) };
  // Los registros de gasto de la campaña siguen su canal y nombre
  await supabase.from("gastos_marketing").update({ canal: c.canal, campana: c.nombre }).eq("campana_id", id);
  revalidar(id);
  return { ok: "Campaña guardada." };
}

export async function estadoCampana(id: string, estado: "planeada" | "activa" | "pausada" | "terminada"): Promise<Result> {
  const sinAcceso = await sinPermiso("marketing"); if (sinAcceso) return { error: sinAcceso };
  const supabase = await createClient();
  const { error } = await supabase.from("campanas").update({ estado, ...(estado === "terminada" ? { fecha_fin: new Date().toISOString().slice(0, 10) } : {}) }).eq("id", id);
  if (error) return { error: error.message };
  revalidar(id);
  return { ok: `Campaña ${estado}.` };
}

export async function eliminarCampana(id: string): Promise<Result> {
  const sinAcceso = await sinPermiso("marketing"); if (sinAcceso) return { error: sinAcceso };
  const supabase = await createClient();
  const { count } = await supabase.from("gastos_marketing").select("id", { count: "exact", head: true }).eq("campana_id", id);
  if (count) return { error: `Tiene ${count} registros de gasto; márcala como terminada en lugar de eliminarla.` };
  const { error } = await supabase.from("campanas").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidar();
  redirect("/marketing?ok=Campaña+eliminada");
}

/** Gasto y resultados de un periodo, de una campaña o suelto (sin campaña). */
export async function registrarResultados(campanaId: string | null, _p: Result, fd: FormData): Promise<Result> {
  const sinAcceso = await sinPermiso("marketing"); if (sinAcceso) return { error: sinAcceso };
  const supabase = await createClient();
  const monto = num(fd, "monto") ?? 0;
  const desde = txt(fd, "fecha_inicio"), hasta = txt(fd, "fecha_fin") ?? desde;
  if (!desde) return { error: "Indica el periodo." };
  let canal = txt(fd, "canal") ?? "Otro", campana = txt(fd, "concepto");
  if (campanaId) {
    const { data: c } = await supabase.from("campanas").select("nombre, canal").eq("id", campanaId).maybeSingle();
    if (!c) return { error: "Campaña no encontrada." };
    canal = c.canal; campana = c.nombre;
  }
  const metricas = { impresiones: num(fd, "impresiones"), alcance: num(fd, "alcance"), clics: num(fd, "clics"), conversiones: num(fd, "conversiones"), ingresos: num(fd, "ingresos") };
  if (!(monto > 0) && !Object.values(metricas).some((v) => v != null)) return { error: "Captura el gasto o algún resultado." };
  const { error } = await supabase.from("gastos_marketing").insert({
    fecha_inicio: desde, fecha_fin: hasta, canal, campana, monto, nota: txt(fd, "nota"),
    ...(campanaId ? { campana_id: campanaId } : {}),
    ...(Object.values(metricas).some((v) => v != null) || campanaId ? metricas : {}),
  });
  if (error) return { error: traducir(error.message) };
  revalidar(campanaId ?? undefined);
  return { ok: "Registro guardado." };
}

export async function eliminarRegistro(id: string, campanaId?: string): Promise<Result> {
  const sinAcceso = await sinPermiso("marketing"); if (sinAcceso) return { error: sinAcceso };
  const supabase = await createClient();
  const { error } = await supabase.from("gastos_marketing").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidar(campanaId);
  return { ok: "Registro eliminado." };
}
