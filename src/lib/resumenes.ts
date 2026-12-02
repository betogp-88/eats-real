// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SupabaseClient = import("@supabase/supabase-js").SupabaseClient<any, string, string, any, any>;

const LLAVE = { puntos_venta_resumen: "punto_venta_id", rutas_resumen: "ruta_id", clientes_resumen: "cliente_id" } as const;

/**
 * Une a cada fila su renglón de la vista de resumen (por id). Se consulta aparte porque la API
 * de Supabase no siempre reconoce la relación entre una tabla y una vista para incrustarla.
 */
export async function conResumen<T extends { id: string }>(sb: SupabaseClient, filas: T[] | null | undefined, vista: keyof typeof LLAVE, campos: string): Promise<T[]> {
  const lista = filas ?? [];
  if (!lista.length) return lista;
  const llave = LLAVE[vista];
  // En grupos de 150 ids para no exceder el largo de la URL.
  const ids = lista.map((f) => f.id), grupos: string[][] = [];
  for (let i = 0; i < ids.length; i += 150) grupos.push(ids.slice(i, i + 150));
  const partes = await Promise.all(grupos.map((g) => sb.from(vista).select(`${llave}, ${campos}`).in(llave, g)));
  const filasVista = partes.flatMap((r) => (r.data ?? []) as unknown as Record<string, unknown>[]);
  const porId = new Map(filasVista.map((r) => [r[llave] as string, r]));
  return lista.map((f) => ({ ...f, [vista]: porId.get(f.id) ?? null }));
}
