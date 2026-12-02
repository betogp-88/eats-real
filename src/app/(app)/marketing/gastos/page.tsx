import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, Card, Empty, Stat, Tabs } from "@/components/ui";
import { ConfirmButton } from "@/components/ui/client";
import { SelectorMes } from "@/components/selector-mes";
import { money, fecha, mesActual } from "@/lib/utils";
import { nombreMes } from "@/lib/consejo";
import { ultimoDia, esMes } from "@/lib/meses";
import { tabsMarketing } from "@/lib/nav";
import { metricas, fmtNum, type Registro } from "@/lib/marketing";
import { ResultadosForm } from "../forms";
import { eliminarRegistro } from "../actions";

export default async function GastoMarketingPage({ searchParams }: PageProps<"/marketing/gastos">) {
  const sp = await searchParams;
  const mes = esMes(sp.mes) ? sp.mes : mesActual();
  const supabase = await createClient();
  const [{ data: regs }, { data: presupuestos }] = await Promise.all([
    supabase.from("gastos_marketing").select("*").gte("fecha_inicio", `${mes}-01`).lte("fecha_inicio", ultimoDia(mes)).order("fecha_inicio", { ascending: false }).limit(5000),
    supabase.from("presupuestos").select("categoria, monto_mensual, por_cliente_nuevo").eq("tipo", "marketing"),
  ]);
  const registros = (regs ?? []) as Registro[];
  const total = metricas(registros);
  const porCanal = new Map<string, number>();
  for (const r of registros) porCanal.set(r.canal, (porCanal.get(r.canal) ?? 0) + Number(r.monto));
  const canales = [...new Set([...(presupuestos ?? []).map((p) => p.categoria), ...porCanal.keys()])];
  const presupuestoDe = (c: string) => Number((presupuestos ?? []).find((p) => p.categoria === c)?.monto_mensual ?? 0);
  const presupuestoTotal = canales.reduce((s, c) => s + presupuestoDe(c), 0);
  const sinCampana = registros.filter((r) => !r.campana_id).reduce((s, r) => s + Number(r.monto), 0);

  return (
    <>
      <PageHeader title="Marketing" subtitle="Toda la inversión del mes por canal contra su presupuesto, con o sin campaña" actions={<SelectorMes mes={mes} base="/marketing/gastos" />} />
      <Tabs items={tabsMarketing} current="gastos" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <Stat label={`Inversión de ${nombreMes(mes, true)}`} value={money(total.gasto)} hint={presupuestoTotal ? `Presupuesto ${money(presupuestoTotal)}` : undefined} color={presupuestoTotal && total.gasto > presupuestoTotal ? "red" : "brand"} />
        <Stat label="En campañas" value={money(total.gasto - sinCampana)} color="ink" />
        <Stat label="Sin campaña" value={money(sinCampana)} hint="Community manager, fotos, etc." color="ink" />
        <Stat label="Clics del mes" value={fmtNum(total.clics)} color="ink" />
      </div>

      <div className="grid lg:grid-cols-3 gap-4 mb-4">
        <Card title="Por canal contra presupuesto" padded={false}>
          {!canales.length ? <Empty>Sin gasto ni presupuesto. Los presupuestos se definen en Dashboard → Configuración.</Empty> : (
            <div className="divide-y divide-line/60">
              {canales.sort((a, b) => (porCanal.get(b) ?? 0) - (porCanal.get(a) ?? 0)).map((c) => {
                const g = porCanal.get(c) ?? 0, p = presupuestoDe(c);
                const avance = p ? Math.min(100, (g / p) * 100) : 0;
                return (
                  <div key={c} className="px-4 py-3">
                    <div className="flex justify-between text-sm"><span className="font-medium">{c}</span><span><strong>{money(g)}</strong>{p ? <span className="text-ink-soft"> de {money(p)}</span> : null}</span></div>
                    {p > 0 && <div className="mt-1.5 h-1.5 rounded-full bg-muted overflow-hidden"><div className={`h-full ${g > p ? "bg-red-500" : "bg-brand"}`} style={{ width: `${avance}%` }} /></div>}
                  </div>
                );
              })}
            </div>
          )}
        </Card>
        <Card title="Registrar gasto sin campaña" className="lg:col-span-2">
          <p className="text-sm text-ink-soft mb-3">Para pagos que no son pauta: community manager, sesiones de fotos, muestras, diseño. La pauta se registra dentro de cada campaña.</p>
          <ResultadosForm campanaId={null} />
        </Card>
      </div>

      <Card title={`Registros de ${nombreMes(mes)}`} padded={false}>
        {!registros.length ? <Empty>Sin registros este mes.</Empty> : (
          <div className="overflow-x-auto">
            <table>
              <thead><tr><th>Periodo</th><th>Canal</th><th>Campaña o concepto</th><th className="text-right">Gasto</th><th className="text-right">Clics</th><th className="text-right">Conv.</th><th></th></tr></thead>
              <tbody>{registros.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap">{fecha(r.fecha_inicio)}{r.fecha_fin !== r.fecha_inicio && ` – ${fecha(r.fecha_fin)}`}</td>
                  <td>{r.canal}</td>
                  <td>{r.campana_id ? <Link href={`/marketing/campanas/${r.campana_id}`} className="text-brand hover:underline">{r.campana}</Link> : r.campana ?? <span className="text-ink-soft">—</span>}{r.nota && <span className="block text-xs text-ink-soft">{r.nota}</span>}</td>
                  <td className="text-right font-medium">{money(r.monto)}</td>
                  <td className="text-right">{fmtNum(r.clics)}</td>
                  <td className="text-right">{fmtNum(r.conversiones)}</td>
                  <td className="text-right"><ConfirmButton action={async () => { "use server"; return eliminarRegistro(r.id, r.campana_id ?? undefined); }} confirmText="¿Eliminar este registro?" variant="ghost">Eliminar</ConfirmButton></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
