// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SupabaseClient = import("@supabase/supabase-js").SupabaseClient<any, string, string, any, any>;

export type Disponibilidad = { almacen: number; comprometido: number; disponible: number; conHistorial: boolean };

/**
 * Inventario de almacén por producto: lo que hay físicamente, lo comprometido en pedidos
 * pendientes que salen del almacén (no los de consignación) y el disponible para vender.
 */
export async function disponibilidadAlmacen(sb: SupabaseClient): Promise<Map<string, Disponibilidad>> {
  const [{ data: ubic }, { data: ex }, { data: pend }, { data: mov }] = await Promise.all([
    sb.from("ubicaciones").select("id, tipo"),
    sb.from("existencias").select("producto_id, ubicacion_id, cantidad"),
    sb.from("pedido_lineas").select("producto_id, cantidad, pedidos!inner(estado, ubicacion_id)").eq("pedidos.estado", "pendiente"),
    sb.from("movimientos_inv").select("producto_id").limit(10000),
  ]);
  const almacenes = new Set((ubic ?? []).filter((u) => u.tipo === "almacen").map((u) => u.id as string));
  const r = new Map<string, Disponibilidad>();
  const de = (id: string) => { let d = r.get(id); if (!d) { d = { almacen: 0, comprometido: 0, disponible: 0, conHistorial: false }; r.set(id, d); } return d; };
  for (const m of mov ?? []) de(m.producto_id).conHistorial = true;
  for (const e of ex ?? []) if (almacenes.has(e.ubicacion_id)) de(e.producto_id).almacen += e.cantidad;
  for (const l of pend ?? []) {
    const ub = (l.pedidos as unknown as { ubicacion_id: string | null } | null)?.ubicacion_id ?? null;
    if (ub === null || almacenes.has(ub)) de(l.producto_id).comprometido += l.cantidad;
  }
  for (const d of r.values()) d.disponible = d.almacen - d.comprometido;
  return r;
}
