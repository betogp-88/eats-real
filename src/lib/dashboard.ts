import type { SupabaseClient } from "@supabase/supabase-js";
import { mesInicio, mesFin, mesAnterior } from "@/lib/consejo";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SB = SupabaseClient<any, string, string, any, any>;

export const CANALES_META: { key: string; label: string }[] = [
  { key: "amazon", label: "Amazon" },
  { key: "punto_venta", label: "Puntos de venta" },
  { key: "shopify", label: "Web" },
  { key: "evento", label: "Carritos y eventos" },
  { key: "directa", label: "Directa (WhatsApp)" },
  { key: "polvo", label: "Polvo (categoría)" },
];

export type Resumen = {
  mes: string;
  ventas_netas: number; meta_mes: number; avance_pct: number; dia_mes: number; dias_mes: number; ritmo: number; proyeccion: number;
  costo_venta: number; utilidad_bruta: number; margen_bruto: number; utilidad_operativa: number; margen_neto: number;
  gastos: number; marketing: number; comisiones: number; costo_envio: number;
  por_canal: { key: string; label: string; venta: number; meta: number; unidades: number }[];
  pedidos: number; unidades: number; ticket_promedio: number;
  clientes_nuevos: number; clientes_recurrentes: number; recompra_pct: number;
  mes_anterior: { ventas_netas: number; pedidos: number; margen_bruto: number; utilidad_operativa: number };
  metas_indicadores: Record<string, number>;
};

export async function resumenDelMes(supabase: SB, mes: string): Promise<Resumen> {
  const ini = mesInicio(mes), fin = mesFin(mes);
  const ant = mesAnterior(mes);
  const [{ data: r }, { data: rAnt }, { data: metas }, { data: ind }, { data: ventas }, { data: pedidos }, { data: productos }, { count: pedidosAnt }] = await Promise.all([
    supabase.from("resultados_mensuales").select("*").eq("mes", ini).maybeSingle(),
    supabase.from("resultados_mensuales").select("*").eq("mes", mesInicio(ant)).maybeSingle(),
    supabase.from("metas_mensuales").select("canal, monto").eq("mes", ini),
    supabase.from("metas_indicadores").select("clave, valor"),
    supabase.from("ventas_detalle").select("canal, producto_id, cantidad, venta").gte("fecha", ini).lte("fecha", fin),
    supabase.from("pedidos").select("id, cliente_id, fecha, descuento, envio_cobrado, pedido_lineas(cantidad, precio_unitario)").gte("fecha", ini).lte("fecha", fin).neq("estado", "cancelado"),
    supabase.from("productos").select("id, categoria"),
    supabase.from("pedidos").select("id", { count: "exact", head: true }).gte("fecha", mesInicio(ant)).lte("fecha", mesFin(ant)).neq("estado", "cancelado"),
  ]);
  const metaDe = Object.fromEntries((metas ?? []).map((m) => [m.canal, Number(m.monto)]));
  const categoria = new Map((productos ?? []).map((p) => [p.id, p.categoria as string]));
  const vn = Number(r?.ventas_netas ?? 0), cv = Number(r?.costo_venta ?? 0), com = Number(r?.comisiones ?? 0), env = Number(r?.costo_envio ?? 0), mk = Number(r?.marketing ?? 0), g = Number(r?.gastos ?? 0);
  const ub = vn - cv, uo = ub - com - env - mk - g;

  const porCanal = new Map<string, { venta: number; unidades: number }>();
  const polvo = { venta: 0, unidades: 0 }; let unidades = 0;
  for (const v of ventas ?? []) {
    const c = porCanal.get(v.canal) ?? { venta: 0, unidades: 0 };
    c.venta += Number(v.venta); c.unidades += v.cantidad; porCanal.set(v.canal, c); unidades += v.cantidad;
    if (categoria.get(v.producto_id) === "polvo") { polvo.venta += Number(v.venta); polvo.unidades += v.cantidad; }
  }
  const por_canal = CANALES_META.map((c) => {
    const d = c.key === "polvo" ? polvo : porCanal.get(c.key) ?? { venta: 0, unidades: 0 };
    return { key: c.key, label: c.label, venta: d.venta, meta: metaDe[c.key] ?? 0, unidades: d.unidades };
  }).filter((c) => c.venta > 0 || c.meta > 0);

  // Clientes nuevos vs recurrentes (según si tenían pedidos antes del mes)
  const ids = [...new Set((pedidos ?? []).map((p) => p.cliente_id).filter(Boolean) as string[])];
  let recurrentes = 0;
  if (ids.length) {
    const { data: previos } = await supabase.from("pedidos").select("cliente_id").in("cliente_id", ids).lt("fecha", ini).neq("estado", "cancelado");
    recurrentes = new Set((previos ?? []).map((p) => p.cliente_id)).size;
  }
  const nPedidos = (pedidos ?? []).length;
  const totalPedidos = (pedidos ?? []).reduce((s, p) => s + (p.pedido_lineas as unknown as { cantidad: number; precio_unitario: number }[]).reduce((t, l) => t + l.cantidad * Number(l.precio_unitario), 0) - Number(p.descuento) + Number(p.envio_cobrado), 0);

  const hoy = new Date();
  const esMesActual = hoy.toISOString().slice(0, 7) === mes.slice(0, 7);
  const diasMes = Number(fin.slice(8, 10));
  const diaMes = esMesActual ? hoy.getDate() : mes.slice(0, 7) < hoy.toISOString().slice(0, 7) ? diasMes : 0;
  const metaMes = metaDe.total ?? 0;
  const metas_indicadores = Object.fromEntries((ind ?? []).map((i) => [i.clave, Number(i.valor)]));

  return {
    mes, ventas_netas: vn, meta_mes: metaMes, avance_pct: metaMes > 0 ? vn / metaMes : 0, dia_mes: diaMes, dias_mes: diasMes,
    ritmo: metaMes > 0 && diaMes > 0 ? vn / (metaMes * diaMes / diasMes) : 0, proyeccion: diaMes > 0 ? (vn / diaMes) * diasMes : 0,
    costo_venta: cv, utilidad_bruta: ub, margen_bruto: vn > 0 ? ub / vn : 0, utilidad_operativa: uo, margen_neto: vn > 0 ? uo / vn : 0,
    gastos: g, marketing: mk, comisiones: com, costo_envio: env,
    por_canal, pedidos: nPedidos, unidades, ticket_promedio: nPedidos ? totalPedidos / nPedidos : 0,
    clientes_nuevos: ids.length - recurrentes, clientes_recurrentes: recurrentes, recompra_pct: ids.length ? recurrentes / ids.length : 0,
    mes_anterior: { ventas_netas: Number(rAnt?.ventas_netas ?? 0), pedidos: pedidosAnt ?? 0, margen_bruto: Number(rAnt?.ventas_netas) > 0 ? (Number(rAnt?.ventas_netas) - Number(rAnt?.costo_venta)) / Number(rAnt?.ventas_netas) : 0, utilidad_operativa: Number(rAnt?.ventas_netas ?? 0) - Number(rAnt?.costo_venta ?? 0) - Number(rAnt?.comisiones ?? 0) - Number(rAnt?.costo_envio ?? 0) - Number(rAnt?.marketing ?? 0) - Number(rAnt?.gastos ?? 0) },
    metas_indicadores,
  };
}

export type MarketingResumen = { filas: { categoria: string; gasto: number; presupuesto: number }[]; gasto_total: number; presupuesto_total: number; costo_por_cliente_nuevo: number; roas: number };

export async function marketingDelMes(supabase: SB, mes: string, clientesNuevos: number, ventasNetas: number): Promise<MarketingResumen> {
  const ini = mesInicio(mes), fin = mesFin(mes);
  const [{ data: gastos }, { data: presupuestos }] = await Promise.all([
    supabase.from("gastos_marketing").select("canal, monto").gte("fecha_inicio", ini).lte("fecha_inicio", fin),
    supabase.from("presupuestos").select("categoria, monto_mensual, por_cliente_nuevo").eq("tipo", "marketing"),
  ]);
  const porCanal = new Map<string, number>();
  for (const g of gastos ?? []) porCanal.set(g.canal, (porCanal.get(g.canal) ?? 0) + Number(g.monto));
  const cats = new Set([...(presupuestos ?? []).map((p) => p.categoria), ...porCanal.keys()]);
  const filas = [...cats].map((c) => {
    const p = (presupuestos ?? []).find((x) => x.categoria === c);
    return { categoria: c, gasto: porCanal.get(c) ?? 0, presupuesto: p ? Number(p.monto_mensual) + Number(p.por_cliente_nuevo) * clientesNuevos : 0 };
  }).sort((a, b) => b.presupuesto - a.presupuesto);
  const gasto_total = filas.reduce((s, f) => s + f.gasto, 0), presupuesto_total = filas.reduce((s, f) => s + f.presupuesto, 0);
  return { filas, gasto_total, presupuesto_total, costo_por_cliente_nuevo: clientesNuevos ? gasto_total / clientesNuevos : 0, roas: gasto_total ? ventasNetas / gasto_total : 0 };
}

export async function webDelMes(supabase: SB, mes: string) {
  const { data } = await supabase.from("web_diario").select("*").gte("fecha", mesInicio(mes)).lte("fecha", mesFin(mes)).order("fecha");
  const dias = data ?? [];
  const sum = (k: "visitas" | "carritos_abandonados" | "pedidos" | "ventas") => dias.reduce((s, d) => s + Number(d[k] ?? 0), 0);
  const visitas = sum("visitas"), pedidos = sum("pedidos"), ventas = sum("ventas");
  const convCapturadas = dias.filter((d) => d.conversion != null);
  return { dias: dias.length, visitas, pedidos, ventas, carritos_abandonados: sum("carritos_abandonados"),
    conversion: convCapturadas.length ? convCapturadas.reduce((s, d) => s + Number(d.conversion), 0) / convCapturadas.length : visitas ? (pedidos / visitas) * 100 : 0,
    ticket: pedidos ? ventas / pedidos : 0, ultima: dias[dias.length - 1]?.fecha as string | undefined };
}
