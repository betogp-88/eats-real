import { createClient } from "@/lib/supabase/server";
import { PageHeader, Card, Empty, Badge } from "@/components/ui";
import { ConfirmButton } from "@/components/ui/client";
import { money, mesActual } from "@/lib/utils";
import { EscaleraForm, IndicadoresForm, PresupuestoForm } from "./forms";
import { eliminarPresupuesto } from "../actions";

export default async function ConfiguracionDashboardPage() {
  const supabase = await createClient();
  const [{ data: metas }, { data: ind }, { data: presupuestos }] = await Promise.all([
    supabase.from("metas_mensuales").select("mes, canal, monto").order("mes"),
    supabase.from("metas_indicadores").select("clave, valor"),
    supabase.from("presupuestos").select("*").order("tipo").order("categoria"),
  ]);
  const valores: Record<string, Record<string, number>> = {};
  for (const m of metas ?? []) { const k = String(m.mes).slice(0, 7); (valores[k] ??= {})[m.canal] = Number(m.monto); }
  // Meses: desde el actual (o el primero con meta) hasta 14 meses adelante
  const inicio = [mesActual(), ...Object.keys(valores)].sort()[0];
  const meses: string[] = []; let y = Number(inicio.slice(0, 4)), mm = Number(inicio.slice(5, 7));
  for (let i = 0; i < 15; i++) { meses.push(`${y}-${String(mm).padStart(2, "0")}`); mm++; if (mm > 12) { mm = 1; y++; } }

  return (
    <>
      <PageHeader title="Metas y presupuestos" subtitle="La escalera mensual, las metas de indicadores y los presupuestos que usa el dashboard" back={{ href: "/resumen", label: "Dashboard" }} />
      <Card title="Escalera de ventas por mes" className="mb-5"><EscaleraForm meses={meses} valores={valores} /></Card>
      <Card title="Metas de indicadores" className="mb-5"><IndicadoresForm valores={Object.fromEntries((ind ?? []).map((i) => [i.clave, Number(i.valor)]))} /></Card>
      <div className="grid lg:grid-cols-2 gap-5">
        <Card title="Presupuestos mensuales" padded={false}>
          {!presupuestos?.length ? <Empty>Sin presupuestos.</Empty> : (
            <table>
              <thead><tr><th>Tipo</th><th>Categoría</th><th className="text-right">Mensual</th><th className="text-right">+ por cliente nuevo</th><th></th></tr></thead>
              <tbody>{presupuestos.map((p) => <tr key={p.id}><td><Badge color={p.tipo === "marketing" ? "orange" : "gray"}>{p.tipo}</Badge></td><td className="font-medium">{p.categoria}{p.nota && <p className="text-xs text-ink-soft font-normal">{p.nota}</p>}</td><td className="text-right">{money(p.monto_mensual, 0)}</td><td className="text-right">{Number(p.por_cliente_nuevo) ? money(p.por_cliente_nuevo) : "—"}</td><td className="text-right"><ConfirmButton action={async () => { "use server"; return eliminarPresupuesto(p.id); }} confirmText="¿Eliminar?" variant="ghost">Eliminar</ConfirmButton></td></tr>)}</tbody>
            </table>
          )}
        </Card>
        <Card title="Agregar o actualizar presupuesto"><PresupuestoForm /></Card>
      </div>
    </>
  );
}
