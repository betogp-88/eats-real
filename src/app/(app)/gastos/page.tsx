import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, Card, Empty, Stat, Tabs, Badge } from "@/components/ui";
import { ConfirmButton } from "@/components/ui/client";
import { money, fecha, mesActual } from "@/lib/utils";
import { nombreMes } from "@/lib/consejo";
import { sumarMeses, ultimoDia, esMes } from "@/lib/meses";
import { tabsGastos } from "@/lib/nav";
import { SelectorMes } from "@/components/selector-mes";
import { GastoForm, type Categoria, type Proveedor } from "./forms";
import { eliminarGasto } from "./actions";

type Gasto = { id: string; fecha: string; monto: number; categoria: string; categoria_id: string | null; subcategoria_id: string | null; proveedor: string | null; metodo_pago: string | null; nota: string | null };

export default async function GastosPage({ searchParams }: PageProps<"/gastos">) {
  const sp = await searchParams;
  const mes = esMes(sp.mes) ? sp.mes : mesActual();
  const desde = sumarMeses(mes, -5) + "-01";
  const supabase = await createClient();
  const [{ data: gastosRaw, error }, { data: cats }, { data: provs }] = await Promise.all([
    supabase.from("gastos").select("id, fecha, monto, categoria, categoria_id, subcategoria_id, proveedor, metodo_pago, nota").gte("fecha", desde).lte("fecha", ultimoDia(mes)).order("fecha", { ascending: false }).limit(3000),
    supabase.from("gasto_categorias").select("id, nombre, padre_id, activo").order("orden").order("nombre"),
    supabase.from("proveedores").select("*").order("nombre"),
  ]);
  const sinMigracion = !!error || cats === null;
  const gastos = (gastosRaw ?? []) as Gasto[];
  const categorias = (cats ?? []) as Categoria[];
  const nombreCat = new Map(categorias.map((c) => [c.id, c.nombre]));

  // Totales por mes (6 meses hasta el elegido)
  const meses = Array.from({ length: 6 }, (_, i) => sumarMeses(mes, i - 5));
  const porMes = new Map(meses.map((m) => [m, 0]));
  for (const g of gastos) { const m = g.fecha.slice(0, 7); if (porMes.has(m)) porMes.set(m, porMes.get(m)! + Number(g.monto)); }
  const maxMes = Math.max(1, ...porMes.values());
  const delMes = gastos.filter((g) => g.fecha.startsWith(mes));
  const total = porMes.get(mes) ?? 0;
  const anterior = porMes.get(sumarMeses(mes, -1)) ?? 0;
  const cambio = anterior > 0 ? (total - anterior) / anterior : null;
  const promedio = meses.slice(0, 5).reduce((s, m) => s + (porMes.get(m) ?? 0), 0) / 5;

  // Por categoría y subcategoría del mes
  type Grupo = { nombre: string; total: number; subs: Map<string, number> };
  const porCat = new Map<string, Grupo>();
  for (const g of delMes) {
    const clave = g.categoria_id ?? g.categoria;
    const grupo = porCat.get(clave) ?? { nombre: g.categoria_id ? nombreCat.get(g.categoria_id) ?? g.categoria : g.categoria, total: 0, subs: new Map<string, number>() };
    grupo.total += Number(g.monto);
    const sub = g.subcategoria_id ? nombreCat.get(g.subcategoria_id) ?? "Otra" : "Sin subcategoría";
    grupo.subs.set(sub, (grupo.subs.get(sub) ?? 0) + Number(g.monto));
    porCat.set(clave, grupo);
  }
  const grupos = [...porCat.values()].sort((a, b) => b.total - a.total);

  return (
    <>
      <PageHeader title="Gastos" subtitle="Gastos operativos por categoría y proveedor. Alimentan el estado de resultados." actions={<SelectorMes mes={mes} base="/gastos" />} />
      <Tabs items={tabsGastos} current="registro" />
      {sinMigracion && <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">Falta correr la migración <code>0014_roles_gastos_marketing.sql</code> en Supabase para usar categorías, subcategorías y proveedores.</div>}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <Stat label={`Gastos de ${nombreMes(mes, true)}`} value={money(total)} hint={`${delMes.length} registros`} />
        <Stat label="Contra mes anterior" value={cambio == null ? "—" : `${cambio > 0 ? "+" : ""}${(cambio * 100).toFixed(0)}%`} hint={`${nombreMes(sumarMeses(mes, -1), true)}: ${money(anterior)}`} color={cambio != null && cambio > 0.1 ? "red" : "brand"} />
        <Stat label="Promedio 5 meses previos" value={money(promedio)} color="ink" />
        <Stat label="Mayor categoría" value={grupos[0]?.nombre ?? "—"} hint={grupos[0] ? `${money(grupos[0].total)} · ${((grupos[0].total / (total || 1)) * 100).toFixed(0)}%` : undefined} color="ink" />
      </div>

      <div className="grid lg:grid-cols-3 gap-4 mb-4">
        <Card title="Registrar gasto" className="lg:col-span-2">
          {sinMigracion ? <Empty>Disponible al correr la migración 0014.</Empty> : <GastoForm categorias={categorias} proveedores={(provs ?? []) as Proveedor[]} />}
        </Card>
        <Card title="Últimos 6 meses">
          <div className="flex items-end gap-2 h-40">
            {meses.map((m) => {
              const v = porMes.get(m) ?? 0;
              return (
                <Link key={m} href={`/gastos?mes=${m}`} className="flex-1 flex flex-col items-center gap-1 group" title={`${nombreMes(m)}: ${money(v)}`}>
                  <span className="text-[10px] text-ink-soft">{v ? `$${(v / 1000).toFixed(v < 10000 ? 1 : 0)}k` : ""}</span>
                  <div className={`w-full rounded-t-md transition ${m === mes ? "bg-brand" : "bg-brand-light/60 group-hover:bg-brand-light"}`} style={{ height: `${Math.max(2, (v / maxMes) * 110)}px` }} />
                  <span className={`text-[11px] ${m === mes ? "font-semibold text-brand" : "text-ink-soft"}`}>{nombreMes(m, true).slice(0, 3)}</span>
                </Link>
              );
            })}
          </div>
        </Card>
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <Card title="Por categoría" padded={false}>
          {!grupos.length ? <Empty>Sin gastos este mes.</Empty> : (
            <div className="divide-y divide-line/60">
              {grupos.map((g) => (
                <details key={g.nombre} className="px-4 py-3">
                  <summary className="cursor-pointer list-none">
                    <div className="flex justify-between text-sm"><span className="font-medium">{g.nombre}</span><span className="font-semibold">{money(g.total)}</span></div>
                    <div className="mt-1.5 h-1.5 rounded-full bg-muted overflow-hidden"><div className="h-full bg-brand" style={{ width: `${(g.total / (total || 1)) * 100}%` }} /></div>
                  </summary>
                  <ul className="mt-2 space-y-1 text-xs text-ink-soft">
                    {[...g.subs.entries()].sort((a, b) => b[1] - a[1]).map(([n, v]) => <li key={n} className="flex justify-between"><span>{n}</span><span>{money(v)}</span></li>)}
                  </ul>
                </details>
              ))}
            </div>
          )}
        </Card>
        <Card title={`Gastos de ${nombreMes(mes)}`} className="lg:col-span-2" padded={false}>
          {!delMes.length ? <Empty>Sin gastos registrados en {nombreMes(mes)}.</Empty> : (
            <div className="overflow-x-auto">
              <table>
                <thead><tr><th>Fecha</th><th>Categoría</th><th>Proveedor</th><th>Nota</th><th className="text-right">Monto</th><th></th></tr></thead>
                <tbody>{delMes.map((g) => (
                  <tr key={g.id}>
                    <td className="whitespace-nowrap">{fecha(g.fecha)}</td>
                    <td>{g.categoria_id ? nombreCat.get(g.categoria_id) : g.categoria}{g.subcategoria_id && <span className="block text-xs text-ink-soft">{nombreCat.get(g.subcategoria_id)}</span>}</td>
                    <td>{g.proveedor ?? "—"}{g.metodo_pago && <span className="block mt-0.5"><Badge>{g.metodo_pago}</Badge></span>}</td>
                    <td className="text-ink-soft">{g.nota}</td>
                    <td className="text-right font-medium whitespace-nowrap">{money(g.monto)}</td>
                    <td className="text-right"><ConfirmButton action={async () => { "use server"; return eliminarGasto(g.id); }} confirmText="¿Eliminar este gasto?" variant="ghost">Eliminar</ConfirmButton></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
