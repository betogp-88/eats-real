"use server";

import { sinPermiso } from "@/lib/sesion";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Result } from "@/components/ui/client";

function productoDe(fd: FormData) {
  return {
    sku: String(fd.get("sku") ?? "").trim().toUpperCase(),
    nombre: String(fd.get("nombre") ?? "").trim(),
    presentacion: String(fd.get("presentacion") ?? "").trim() || null,
    precio_lista: Number(fd.get("precio_lista") ?? 0),
    shopify_sku: String(fd.get("shopify_sku") ?? "").trim() || null,
    amazon_sku: String(fd.get("amazon_sku") ?? "").trim() || null,
    color: String(fd.get("color") ?? "").trim() || null,
    categoria: String(fd.get("categoria") ?? "fruta"),
    precio_web: Number(fd.get("precio_web") ?? "") || null,
    precio_amazon: Number(fd.get("precio_amazon") ?? "") || null,
    minimo: Number(fd.get("minimo") ?? 0) || 0,
    activo: fd.get("activo") === "on",
  };
}

export async function crearProducto(_p: Result, fd: FormData): Promise<Result> {
  const sinAcceso = await sinPermiso("productos"); if (sinAcceso) return { error: sinAcceso };
  const supabase = await createClient();
  const p = productoDe(fd);
  if (!p.sku || !p.nombre) return { error: "SKU y nombre son obligatorios." };
  const { error } = await supabase.from("productos").insert(p);
  if (error) return { error: error.message.includes("duplicate") ? "Ya existe un producto con ese SKU." : error.message };
  revalidatePath("/productos");
  redirect("/productos?ok=Producto creado");
}

export async function actualizarProducto(id: string, _p: Result, fd: FormData): Promise<Result> {
  const sinAcceso = await sinPermiso("productos"); if (sinAcceso) return { error: sinAcceso };
  const supabase = await createClient();
  const p = productoDe(fd);
  if (!p.sku || !p.nombre) return { error: "SKU y nombre son obligatorios." };
  const { error } = await supabase.from("productos").update(p).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/productos");
  redirect("/productos?ok=Producto guardado");
}

export async function crearUbicacion(_p: Result, fd: FormData): Promise<Result> {
  const sinAcceso = await sinPermiso("productos"); if (sinAcceso) return { error: sinAcceso };
  const supabase = await createClient();
  const nombre = String(fd.get("nombre") ?? "").trim();
  if (!nombre) return { error: "El nombre es obligatorio." };
  const { error } = await supabase.from("ubicaciones").insert({ nombre, tipo: String(fd.get("tipo") ?? "almacen") });
  if (error) return { error: error.message.includes("duplicate") ? "Ya existe una ubicación con ese nombre." : error.message };
  revalidatePath("/productos"); revalidatePath("/inventario");
  return { ok: "Ubicación agregada." };
}

export async function toggleUbicacion(id: string, activo: boolean): Promise<Result> {
  const sinAcceso = await sinPermiso("productos"); if (sinAcceso) return { error: sinAcceso };
  const supabase = await createClient();
  const { error } = await supabase.from("ubicaciones").update({ activo }).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/productos"); revalidatePath("/inventario");
  return { ok: activo ? "Ubicación activada." : "Ubicación desactivada." };
}

/** Crea o actualiza un paquete de Shopify y su composición (vacía = surtido parejo). */
export async function guardarPaquete(id: string | null, _p: Result, fd: FormData): Promise<Result> {
  const sinAcceso = await sinPermiso("productos"); if (sinAcceso) return { error: sinAcceso };
  const supabase = await createClient();
  const datos = {
    nombre: String(fd.get("nombre") ?? "").trim(),
    shopify_sku: String(fd.get("shopify_sku") ?? "").trim(),
    piezas: Number(fd.get("piezas") ?? 0),
    precio: Number(fd.get("precio") ?? "") || null,
    activo: fd.get("activo") === "on",
  };
  if (!datos.nombre || !datos.shopify_sku || !(datos.piezas > 0)) return { error: "Nombre, SKU de Shopify y piezas son obligatorios." };
  const componentes = [...fd.entries()]
    .filter(([k]) => k.startsWith("comp_"))
    .map(([k, v]) => ({ producto_id: k.slice(5), cantidad: Number(v) || 0 }))
    .filter((c) => c.cantidad > 0);
  const suma = componentes.reduce((a, c) => a + c.cantidad, 0);
  if (componentes.length && suma !== datos.piezas) return { error: `La composición suma ${suma} piezas y el paquete tiene ${datos.piezas}. Ajusta las cantidades o déjalas en cero para repartir parejo.` };

  let paqueteId = id;
  if (id) {
    const { error } = await supabase.from("paquetes").update(datos).eq("id", id);
    if (error) return { error: error.message.includes("duplicate") ? "Ya existe un paquete con ese SKU." : error.message };
  } else {
    const { data, error } = await supabase.from("paquetes").insert(datos).select("id").single();
    if (error) return { error: error.message.includes("duplicate") ? "Ya existe un paquete con ese SKU." : error.message };
    paqueteId = data.id;
  }
  const { error: e1 } = await supabase.from("paquete_componentes").delete().eq("paquete_id", paqueteId!);
  if (e1) return { error: e1.message };
  if (componentes.length) {
    const { error: e2 } = await supabase.from("paquete_componentes").insert(componentes.map((c) => ({ ...c, paquete_id: paqueteId })));
    if (e2) return { error: e2.message };
  }
  revalidatePath("/productos");
  redirect("/productos?ok=Paquete+guardado");
}
