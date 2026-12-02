import { createClient } from "@/lib/supabase/server";
import { empresa } from "@/lib/empresa";

const COLUMNAS = ["nombre", "ruta", "modalidad", "contacto", "telefono", "email", "direccion", "orden", "notas"] as const;

function celda(v: unknown) {
  const t = v == null ? "" : String(v);
  return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

/** Descarga los puntos de venta en el mismo formato que la plantilla de importación. */
export async function GET() {
  const supabase = await createClient();
  const { data, error } = await supabase.from("puntos_venta").select("nombre, modalidad, contacto, telefono, email, direccion, orden, notas, activo, rutas(nombre)").order("nombre").limit(5000);
  if (error) return new Response(`Error: ${error.message}`, { status: 500 });
  const filas = (data ?? []).filter((p) => p.activo).map((p) => ({ ...p, ruta: (p.rutas as unknown as { nombre: string } | null)?.nombre ?? "" }));
  const csv = [COLUMNAS.join(","), ...filas.map((f) => COLUMNAS.map((c) => celda((f as Record<string, unknown>)[c])).join(","))].join("\n");
  // BOM para que Excel abra bien los acentos
  return new Response("﻿" + csv, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="puntos_venta_${empresa.slug}.csv"` },
  });
}
