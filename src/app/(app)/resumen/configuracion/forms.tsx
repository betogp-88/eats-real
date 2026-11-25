"use client";

import { ActionForm } from "@/components/ui/client";
import { Field, MoneyInput, PercentInput } from "@/components/ui";
import { guardarMetasMensuales, guardarIndicadores, guardarPresupuesto } from "../actions";
import { CANALES_META } from "@/lib/dashboard";
import { CATEGORIAS_GASTO, CANALES_MARKETING } from "@/lib/utils";

export function EscaleraForm({ meses, valores }: { meses: string[]; valores: Record<string, Record<string, number>> }) {
  const cols = [{ key: "total", label: "Total" }, ...CANALES_META];
  return (
    <ActionForm action={guardarMetasMensuales} submit="Guardar escalera">
      <div className="overflow-x-auto -mx-5 px-5">
        <table className="min-w-[900px]">
          <thead><tr><th>Mes</th>{cols.map((c) => <th key={c.key} className="text-right">{c.label}</th>)}</tr></thead>
          <tbody>{meses.map((m) => (
            <tr key={m}>
              <td className="font-medium whitespace-nowrap">{m}</td>
              {cols.map((c) => <td key={c.key}><MoneyInput name={`meta[${m}][${c.key}]`} defaultValue={valores[m]?.[c.key] ?? ""} step="100" className="text-right min-w-[7rem]" placeholder="—" /></td>)}
            </tr>
          ))}</tbody>
        </table>
      </div>
      <p className="text-xs text-ink-soft mt-2">«Total» es la meta del mes que se compara en el dashboard. Las columnas por canal son opcionales; «Polvo» es por categoría de producto, no por canal.</p>
    </ActionForm>
  );
}

export function IndicadoresForm({ valores }: { valores: Record<string, number> }) {
  return (
    <ActionForm action={guardarIndicadores} submit="Guardar indicadores" variant="secondary">
      <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <Field label="Margen bruto"><PercentInput name="margen_bruto_pct" defaultValue={valores.margen_bruto_pct ?? 50} /></Field>
        <Field label="Margen neto"><PercentInput name="margen_neto_pct" defaultValue={valores.margen_neto_pct ?? 20} /></Field>
        <Field label="Puntos de venta activos"><input name="puntos_venta_activos" type="number" min={0} defaultValue={valores.puntos_venta_activos ?? 20} /></Field>
        <Field label="Ticket promedio"><MoneyInput name="ticket_promedio" defaultValue={valores.ticket_promedio ?? ""} /></Field>
        <Field label="Recompra"><PercentInput name="recompra_pct" defaultValue={valores.recompra_pct ?? ""} /></Field>
      </div>
    </ActionForm>
  );
}

export function PresupuestoForm() {
  return (
    <ActionForm action={guardarPresupuesto} submit="Guardar presupuesto" variant="secondary">
      <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <Field label="Tipo"><select name="tipo" defaultValue="marketing"><option value="marketing">Marketing</option><option value="gasto">Gasto operativo</option></select></Field>
        <Field label="Categoría o canal" hint="Mismo nombre que usas al capturar"><input name="categoria" list="cats" required /><datalist id="cats">{[...CANALES_MARKETING, ...CATEGORIAS_GASTO].map((c) => <option key={c} value={c} />)}</datalist></Field>
        <Field label="Monto mensual"><MoneyInput name="monto_mensual" required /></Field>
        <Field label="+ por cliente nuevo" hint="Opcional, p. ej. pauta"><MoneyInput name="por_cliente_nuevo" placeholder="0.00" /></Field>
        <Field label="Nota"><input name="nota" /></Field>
      </div>
    </ActionForm>
  );
}
