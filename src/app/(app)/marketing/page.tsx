import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, Card, Empty, Stat, Tabs, Badge, Chip } from "@/components/ui";
import { BotonModal } from "@/components/ui/client";
import { SelectorMes } from "@/components/selector-mes";
import { money, fecha, mesActual } from "@/lib/utils";
import { nombreMes } from "@/lib/consejo";
import { ultimoDia, esMes } from "@/lib/meses";
import { tabsMarketing } from "@/lib/nav";
import { metricas, fmtPct, fmtNum, fmtX, ESTADOS_CAMPANA, type Registro } from "@/lib/marketing";
import { CampanaForm, type Campana } from "./forms";

export default async function MarketingPage({ searchParams }: PageProps<"/marketing">) {
  const sp = await searchParams;
  const mes = esMes(sp.mes) ? sp.mes : mesActual();
  const filtro = typeof sp.f === "string" ? sp.f : "vigentes";
  const supabase = await createClient();
  const [{ data: camps, error }, { data: regCamp }, { data: regMes }, { data: presupuestos }] = await Promise.all([
    supabase.from("campanas").select("*").order("fecha_inicio", { ascending: false }),
    supabase.from("gastos_marketing").select("*").not("campana_id", "is", null).limit(5000),
    supabase.from("gastos_marketing").select("*").gte("fecha_inicio", `${mes}-01`).lte("fecha_inicio", ultimoDia(mes)).limit(5000),
    supabase.from("presupuestos").select("monto_mensual").eq("tipo", "marketing"),
  ]);
  const campanas = (camps ?? []) as Campana[];
  const delMes = metricas((regMes ?? []) as Registro[]);
  const presupuesto = (presupuestos ?? []).reduce((s, p) => s + Number(p.monto_mensual), 0);
  const porCampana = new Map<string, Registro[]>();
  for (const r of (regCamp ?? []) as Registro[]) porCampana.set(r.campana_id!, [...(porCampana.get(r.campana_id!) ?? []), r]);

  const visibles = campanas.filter((c) => filtro === "todas" ? true : filtro === "terminadas" ? c.estado === "terminada" : c.estado !== "terminada");
  const link = (f: string) => `/marketing?${new URLSearchParams({ mes, f })}`;

  return (
    <>
      <PageHeader title="Marketing" subtitle="Campañas, inversión y resultados: impresiones, clics, conversiones y retorno"
        actions={<><SelectorMes mes={mes} base="/marketing" />{!error && <BotonModal label="Nueva campaña" titulo="Nueva campaña"><CampanaForm /></BotonModal>}</>} />
      <Tabs items={tabsMarketing} current="campanas" />
      {error && <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">Falta correr la migración <code>0014_roles_gastos_marketing.sql</code> en Supabase para usar campañas.</div>}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <Stat label={`Inversión de ${nombreMes(mes, true)}`} value={money(delMes.gasto)} hint={presupuesto ? `de ${money(presupuesto)} de presupuesto (${fmtPct(delMes.gasto / presupuesto, 0)})` : "Sin presupuesto definido"} color={presupuesto && delMes.gasto > presupuesto ? "red" : "brand"} />
        <Stat label="Clics" value={fmtNum(delMes.clics)} hint={`CTR ${fmtPct(delMes.ctr, 2)} · CPC ${delMes.cpc == null ? "—" : money(delMes.cpc)}`} color="ink" />
        <Stat label="Conversiones" value={fmtNum(delMes.conversiones)} hint={`Costo por conversión ${delMes.cpa == null ? "—" : money(delMes.cpa)}`} color="ink" />
        <Stat label="Retorno (ROAS)" value={fmtX(delMes.roas)} hint={delMes.ingresos ? `${money(delMes.ingresos)} en ventas atribuidas` : "Captura ventas atribuidas"} color={delMes.roas != null && delMes.roas < 1 ? "red" : "brand"} />
      </div>

      <div className="flex flex-wrap gap-2 mb-3">
        <Chip href={link("vigentes")} active={filtro === "vigentes"}>Activas, planeadas y pausadas</Chip>
        <Chip href={link("terminadas")} active={filtro === "terminadas"}>Terminadas</Chip>
        <Chip href={link("todas")} active={filtro === "todas"}>Todas</Chip>
      </div>
      <Card padded={false}>
        {!visibles.length ? <Empty>{campanas.length ? "Ninguna campaña con ese filtro." : "Aún no hay campañas. Crea la primera con «Nueva campaña»."}</Empty> : (
          <div className="overflow-x-auto">
            <table className="min-w-[60rem]">
              <thead><tr><th>Campaña</th><th>Periodo</th><th className="text-right">Gasto</th><th className="text-right">Impresiones</th><th className="text-right">Clics</th><th className="text-right">CTR</th><th className="text-right">Conv.</th><th className="text-right">Costo / conv.</th><th className="text-right">ROAS</th></tr></thead>
              <tbody>
                {visibles.map((c) => {
                  const m = metricas(porCampana.get(c.id) ?? []);
                  const avance = c.presupuesto ? Math.min(100, (m.gasto / Number(c.presupuesto)) * 100) : null;
                  return (
                    <tr key={c.id}>
                      <td>
                        <Link href={`/marketing/campanas/${c.id}`} className="font-medium text-brand hover:underline">{c.nombre}</Link>
                        <span className="block text-xs text-ink-soft">{c.canal}{c.objetivo ? ` · ${c.objetivo}` : ""}</span>
                        <Badge color={ESTADOS_CAMPANA[c.estado]?.color ?? "gray"}>{ESTADOS_CAMPANA[c.estado]?.label ?? c.estado}</Badge>
                      </td>
                      <td className="whitespace-nowrap text-sm">{fecha(c.fecha_inicio)}{c.fecha_fin ? ` – ${fecha(c.fecha_fin)}` : " – hoy"}</td>
                      <td className="text-right whitespace-nowrap">
                        <span className="font-medium">{money(m.gasto)}</span>
                        {avance != null && <><div className="mt-1 h-1.5 w-24 ml-auto rounded-full bg-muted overflow-hidden"><div className={`h-full ${avance >= 100 ? "bg-red-500" : "bg-brand"}`} style={{ width: `${avance}%` }} /></div><span className="text-[11px] text-ink-soft">de {money(c.presupuesto)}</span></>}
                      </td>
                      <td className="text-right">{fmtNum(m.impresiones)}</td>
                      <td className="text-right">{fmtNum(m.clics)}</td>
                      <td className="text-right">{fmtPct(m.ctr, 2)}</td>
                      <td className="text-right">{fmtNum(m.conversiones)}</td>
                      <td className="text-right">{m.cpa == null ? "—" : money(m.cpa)}</td>
                      <td className={`text-right font-semibold ${m.roas != null && m.roas < 1 ? "text-red-600" : ""}`}>{fmtX(m.roas)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <p className="text-xs text-ink-soft mt-3">CTR: clics ÷ impresiones. Costo por conversión: gasto ÷ conversiones. ROAS: ventas atribuidas ÷ gasto. Los resultados se capturan en cada campaña; la conexión con Meta Ads los traerá solos.</p>
    </>
  );
}
