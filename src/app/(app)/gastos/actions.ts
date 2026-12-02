"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { sinPermiso } from "@/lib/sesion";
import type { Result } from "@/components/ui/client";

function revalidar() { ["/gastos", "/gastos/configuracion", "/resultados", "/resumen", "/"].forEach((p) => revalidatePath(p)); }
const txt = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim() || null;
const MIGRACION = "Falta correr la migración 0014_roles_gastos_marketing.sql en Supabase.";
const traducir = (m: string) => (/gasto_categorias|proveedores|categoria_id|subcategoria_id|proveedor_id|metodo_pago/.test(m) ? MIGRACION : m.includes("duplicate") ? "Ya existe uno con ese nombre." : m);

export async function crearGasto(_p: Result, fd: FormData): Promise<Result> {
  const sinAcceso = await sinPermiso("gastos"); if (sinAcceso) return { error: sinAcceso };
  const supabase = await createClient();
  const monto = Number(fd.get("monto") ?? 0);
  if (!(monto > 0)) return { error: "Indica el monto." };
  const categoria_id = txt(fd, "categoria_id");
  if (!categoria_id) return { error: "Elige la categoría." };
  const { data: cat } = await supabase.from("gasto_categorias").select("nombre").eq("id", categoria_id).maybeSingle();
  if (!cat) return { error: "Categoría no encontrada." };
  const subcategoria_id = txt(fd, "subcategoria_id");

  // Proveedor existente o nuevo (se da de alta con la categoría elegida)
  let proveedor_id = txt(fd, "proveedor_id");
  let proveedor = null as string | null;
  const nuevo = txt(fd, "proveedor_nuevo");
  if (proveedor_id) {
    const { data: pr } = await supabase.from("proveedores").select("nombre").eq("id", proveedor_id).maybeSingle();
    proveedor = pr?.nombre ?? null;
  } else if (nuevo) {
    const { data: existente } = await supabase.from("proveedores").select("id, nombre").ilike("nombre", nuevo).maybeSingle();
    if (existente) { proveedor_id = existente.id; proveedor = existente.nombre; }
    else {
      const { data: pr, error } = await supabase.from("proveedores").insert({ nombre: nuevo, categoria_id, subcategoria_id }).select("id, nombre").single();
      if (error) return { error: traducir(error.message) };
      proveedor_id = pr.id; proveedor = pr.nombre;
    }
  }

  const { error } = await supabase.from("gastos").insert({
    fecha: String(fd.get("fecha")), monto, categoria: cat.nombre, categoria_id, subcategoria_id,
    proveedor_id, proveedor, metodo_pago: txt(fd, "metodo_pago"), nota: txt(fd, "nota"),
  });
  if (error) return { error: traducir(error.message) };
  revalidar();
  return { ok: `Gasto de ${cat.nombre} registrado.` };
}

export async function eliminarGasto(id: string): Promise<Result> {
  const sinAcceso = await sinPermiso("gastos"); if (sinAcceso) return { error: sinAcceso };
  const supabase = await createClient();
  const { error } = await supabase.from("gastos").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidar();
  return { ok: "Gasto eliminado." };
}

// ---------- Categorías y subcategorías ----------
export async function crearCategoria(padreId: string | null, _p: Result, fd: FormData): Promise<Result> {
  const sinAcceso = await sinPermiso("gastos"); if (sinAcceso) return { error: sinAcceso };
  const nombre = txt(fd, "nombre");
  if (!nombre) return { error: "Escribe el nombre." };
  const supabase = await createClient();
  const { error } = await supabase.from("gasto_categorias").insert({ nombre, padre_id: padreId, orden: 50 });
  if (error) return { error: traducir(error.message) };
  revalidar();
  return { ok: padreId ? "Subcategoría agregada." : "Categoría agregada." };
}

export async function renombrarCategoria(id: string, _p: Result, fd: FormData): Promise<Result> {
  const sinAcceso = await sinPermiso("gastos"); if (sinAcceso) return { error: sinAcceso };
  const nombre = txt(fd, "nombre");
  if (!nombre) return { error: "Escribe el nombre." };
  const supabase = await createClient();
  const { error } = await supabase.from("gasto_categorias").update({ nombre }).eq("id", id);
  if (error) return { error: traducir(error.message) };
  // El texto de categoría en los gastos ya registrados sigue el nombre nuevo
  await supabase.from("gastos").update({ categoria: nombre }).eq("categoria_id", id);
  revalidar();
  redirect("/gastos/configuracion?ok=Nombre+actualizado");
}

export async function activarCategoria(id: string, activo: boolean): Promise<Result> {
  const sinAcceso = await sinPermiso("gastos"); if (sinAcceso) return { error: sinAcceso };
  const supabase = await createClient();
  const { error } = await supabase.from("gasto_categorias").update({ activo }).eq("id", id);
  if (error) return { error: error.message };
  revalidar();
  return { ok: activo ? "Activada." : "Oculta: ya no aparece al registrar gastos." };
}

export async function eliminarCategoria(id: string): Promise<Result> {
  const sinAcceso = await sinPermiso("gastos"); if (sinAcceso) return { error: sinAcceso };
  const supabase = await createClient();
  const { count } = await supabase.from("gastos").select("id", { count: "exact", head: true }).or(`categoria_id.eq.${id},subcategoria_id.eq.${id}`);
  if (count) return { error: `Tiene ${count} gastos registrados; mejor ocúltala.` };
  const { error } = await supabase.from("gasto_categorias").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidar();
  return { ok: "Eliminada." };
}

// ---------- Proveedores ----------
export async function guardarProveedor(id: string | null, _p: Result, fd: FormData): Promise<Result> {
  const sinAcceso = await sinPermiso("gastos"); if (sinAcceso) return { error: sinAcceso };
  const datos = {
    nombre: txt(fd, "nombre"), rfc: txt(fd, "rfc")?.toUpperCase() ?? null, contacto: txt(fd, "contacto"),
    telefono: txt(fd, "telefono"), email: txt(fd, "email"), categoria_id: txt(fd, "categoria_id"),
    subcategoria_id: txt(fd, "subcategoria_id"), notas: txt(fd, "notas"),
  };
  if (!datos.nombre) return { error: "Escribe el nombre del proveedor." };
  const supabase = await createClient();
  const { error } = id ? await supabase.from("proveedores").update(datos).eq("id", id) : await supabase.from("proveedores").insert(datos);
  if (error) return { error: traducir(error.message) };
  if (id) await supabase.from("gastos").update({ proveedor: datos.nombre }).eq("proveedor_id", id);
  revalidar();
  if (id) redirect("/gastos/configuracion?ok=Proveedor+actualizado");
  return { ok: "Proveedor agregado." };
}

export async function activarProveedor(id: string, activo: boolean): Promise<Result> {
  const sinAcceso = await sinPermiso("gastos"); if (sinAcceso) return { error: sinAcceso };
  const supabase = await createClient();
  const { error } = await supabase.from("proveedores").update({ activo }).eq("id", id);
  if (error) return { error: error.message };
  revalidar();
  return { ok: activo ? "Proveedor activado." : "Proveedor desactivado." };
}
