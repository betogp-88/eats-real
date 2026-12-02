import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, Card, Empty, Stat, Badge, Panel } from "@/components/ui";
import { ConfirmButton } from "@/components/ui/client";
import { money, fecha } from "@/lib/utils";
import { metricas, fmtPct, fmtNum, fmtX, ESTADOS_CAMPANA, type Registro } from "@/lib/marketing";
import { CampanaForm, ResultadosForm, type Campana } from "../../forms";
import { estadoCampana, eliminarCampana, eliminarRegistro } from "../../actions";

export default async function CampanaPage({ params }: PageProps<"/marketing/campanas/[id]">) {
  const { id } = await params;
  const supabase = await createClient();
  const [{ data: c }, { data: regs }] = await Promise.all([
    supabase.from("campanas").select("*").eq("id", id).maybeSingle(),
    supabase.from("gastos_marketing").select("*").eq("campana_id", id).order("fecha_inicio", { ascending: false }),
  ]);
  if (!c) notFound();
  const campana = c as Campana;
  const registros = (regs ?? []) as Registro[];
  const m = metricas(registros);
  const est = ESTADOS_CAMPANA[campana.estado] ?? { label: campana.estado, color: "gray" as const };
  const avance = campana.presupuesto ? m.gasto / Number(campana.presupuesto) : null;

  return (
    <>
      <PageHeader title={campana.nombre} subtitle={`${campana.canal}${campana.objetivo ? ` · ${campana.objetivo}` : ""} · ${fecha(campana.fecha_inicio)}${campana.fecha_fin ? ` – ${fecha(campana.fecha_fin)}` : ""}`} back={{ href: "/marketing", label: "Marketing" }}
        actions={<>
          <Badge color={est.color}>{est.label}</Badge>
          {campana.estado === "activa" && <ConfirmButton action={async () => { "use server"; return estadoCampana(id, "pausada"); }} confirmText="¿Pausar la campaña?" variant="secondary">Pausar</ConfirmButton>}
          {(campana.estado === "pausada" || campana.estado === "planeada") && <ConfirmButton action={async () => { "use server"; return estadoCampana(id, "activa"); }} confirmText="¿Activar la campaña?" variant="accent">Activar</ConfirmButton>}
          {campana.estado !== "terminada" && <ConfirmButton action={async () => { "use server"; return estadoCampana(id, "terminada"); }} confirmText="¿Terminar la campaña? Se pone hoy como fecha de fin." variant="secondary">Terminar</ConfirmButton>}
          {!registros.length && <ConfirmButton action={async () => { "use server"; return eliminarCampana(id); }} confirmText="¿Eliminar esta campaña?">Eliminar</ConfirmButton>}
          {campana.enlace && <a href={campana.enlace} target="_blank" rel="noreferrer" className="text-sm text-brand hover:underline">Ver anuncio</a>}
        </>} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
        <Stat label="Gasto" value={money(m.gasto)} hint={campana.presupuesto ? `${fmtPct(avance, 0)} de ${money(campana.presupuesto)}` : "Sin presupuesto"} color={avance != null && avance > 1 ? "red" : "brand"} />
        <Stat label="Impresiones" value={fmtNum(m.impresiones)} hint={`Alcance ${fmtNum(m.alcance)} · CPM ${m.cpm == null ? "—" : money(m.cpm)}`} color="ink" />
        <Stat label="Clics" value={fmtNum(m.clics)} hint={`CTR ${fmtPct(m.ctr, 2)} · CPC ${m.cpc == null ? "—" : money(m.cpc)}`} color="ink" />
        <Stat label="Conversiones" value={fmtNum(m.conversiones)} hint={`${fmtPct(m.conversion)} de los clics · ${m.cpa == null ? "—" : money(m.cpa)} c/u`} color="ink" />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <Stat label="Ventas atribuidas" value={money(m.ingresos)} color="ink" />
        <Stat label="ROAS" value={fmtX(m.roas)} hint="Ventas ÷ gasto" color={m.roas != null && m.roas < 1 ? "red" : "brand"} />
      </div>

      <Card title="Registrar resultados" className="mb-4">
        <p className="text-sm text-ink-soft mb-3">Copia los números del administrador de anuncios para el periodo (un día, una semana o el mes). Se suman en el total de la campaña y el gasto entra al estado de resultados.</p>
        <ResultadosForm campanaId={id} />
      </Card>

      <Card title="Historial" padded={false} className="mb-4">
        {!registros.length ? <Empty>Sin registros todavía.</Empty> : (
          <div className="overflow-x-auto">
            <table className="min-w-[52rem]">
              <thead><tr><th>Periodo</th><th className="text-right">Gasto</th><th className="text-right">Impresiones</th><th className="text-right">Alcance</th><th className="text-right">Clics</th><th className="text-right">CTR</th><th className="text-right">Conv.</th><th className="text-right">Ventas</th><th></th></tr></thead>
              <tbody>{registros.map((r) => {
                const x = metricas([r]);
                return (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap">{fecha(r.fecha_inicio)}{r.fecha_fin !== r.fecha_inicio && ` – ${fecha(r.fecha_fin)}`}{r.nota && <span className="block text-xs text-ink-soft">{r.nota}</span>}</td>
                    <td className="text-right font-medium">{money(r.monto)}</td>
                    <td className="text-right">{fmtNum(r.impresiones)}</td>
                    <td className="text-right">{fmtNum(r.alcance)}</td>
                    <td className="text-right">{fmtNum(r.clics)}</td>
                    <td className="text-right">{fmtPct(x.ctr, 2)}</td>
                    <td className="text-right">{fmtNum(r.conversiones)}</td>
                    <td className="text-right">{r.ingresos ? money(r.ingresos) : "—"}</td>
                    <td className="text-right"><ConfirmButton action={async () => { "use server"; return eliminarRegistro(r.id, id); }} confirmText="¿Eliminar este registro?" variant="ghost">Eliminar</ConfirmButton></td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        )}
      </Card>

      <Panel title="Editar datos de la campaña"><CampanaForm campana={campana} /></Panel>
      {campana.notas && <p className="text-sm text-ink-soft mt-4 whitespace-pre-line">{campana.notas}</p>}
    </>
  );
}
