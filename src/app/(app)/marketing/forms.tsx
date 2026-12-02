"use client";

import { ActionForm } from "@/components/ui/client";
import { Field, MoneyInput } from "@/components/ui";
import { CANALES_MARKETING, hoy } from "@/lib/utils";
import { OBJETIVOS, ESTADOS_CAMPANA } from "@/lib/marketing";
import { crearCampana, actualizarCampana, registrarResultados } from "./actions";

export type Campana = { id: string; nombre: string; canal: string; objetivo: string | null; estado: string; fecha_inicio: string; fecha_fin: string | null; presupuesto: number | null; enlace: string | null; externo_id: string | null; notas: string | null };

export function CampanaForm({ campana }: { campana?: Campana }) {
  return (
    <ActionForm action={campana ? actualizarCampana.bind(null, campana.id) : crearCampana} submit={campana ? "Guardar cambios" : "Crear campaña"}>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Nombre" className="sm:col-span-2"><input name="nombre" required defaultValue={campana?.nombre} placeholder="Navidad 2026 · paquetes" autoFocus={!campana} /></Field>
        <Field label="Canal"><select name="canal" defaultValue={campana?.canal ?? "Meta"}>{CANALES_MARKETING.map((c) => <option key={c}>{c}</option>)}</select></Field>
        <Field label="Objetivo"><input name="objetivo" list="objetivos" defaultValue={campana?.objetivo ?? ""} placeholder="Ventas, tráfico…" /><datalist id="objetivos">{OBJETIVOS.map((o) => <option key={o} value={o} />)}</datalist></Field>
        <Field label="Inicio"><input name="fecha_inicio" type="date" required defaultValue={campana?.fecha_inicio ?? hoy()} /></Field>
        <Field label="Fin" hint="Opcional"><input name="fecha_fin" type="date" defaultValue={campana?.fecha_fin ?? ""} /></Field>
        <Field label="Presupuesto total"><MoneyInput name="presupuesto" defaultValue={campana?.presupuesto ?? ""} placeholder="0.00" /></Field>
        <Field label="Estado"><select name="estado" defaultValue={campana?.estado ?? "activa"}>{Object.entries(ESTADOS_CAMPANA).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></Field>
        <Field label="Enlace del anuncio o landing"><input name="enlace" type="url" defaultValue={campana?.enlace ?? ""} placeholder="https://…" /></Field>
        <Field label="ID en Meta Ads" hint="Para la integración con Meta"><input name="externo_id" defaultValue={campana?.externo_id ?? ""} placeholder="Opcional" /></Field>
        <Field label="Notas" className="sm:col-span-2"><input name="notas" defaultValue={campana?.notas ?? ""} placeholder="Público, creativos, oferta…" /></Field>
      </div>
    </ActionForm>
  );
}

/** Gasto y resultados de un periodo. Con campaña toma su canal; sin campaña se elige canal y concepto. */
export function ResultadosForm({ campanaId }: { campanaId: string | null }) {
  const primero = hoy().slice(0, 8) + "01";
  return (
    <ActionForm action={registrarResultados.bind(null, campanaId)} submit="Guardar registro">
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {!campanaId && <>
          <Field label="Canal"><select name="canal" defaultValue="Community manager">{CANALES_MARKETING.map((c) => <option key={c}>{c}</option>)}</select></Field>
          <Field label="Concepto"><input name="concepto" placeholder="Pago mensual, sesión de fotos…" /></Field>
        </>}
        <Field label="Desde"><input name="fecha_inicio" type="date" required defaultValue={campanaId ? hoy() : primero} /></Field>
        <Field label="Hasta"><input name="fecha_fin" type="date" defaultValue={hoy()} /></Field>
        <Field label="Gasto"><MoneyInput name="monto" placeholder="0.00" /></Field>
        {campanaId && <>
          <Field label="Impresiones"><input name="impresiones" type="number" min="0" inputMode="numeric" placeholder="0" /></Field>
          <Field label="Alcance" hint="Personas únicas"><input name="alcance" type="number" min="0" inputMode="numeric" placeholder="0" /></Field>
          <Field label="Clics"><input name="clics" type="number" min="0" inputMode="numeric" placeholder="0" /></Field>
          <Field label="Conversiones" hint="Compras, mensajes o registros"><input name="conversiones" type="number" min="0" inputMode="numeric" placeholder="0" /></Field>
          <Field label="Ventas atribuidas"><MoneyInput name="ingresos" placeholder="0.00" /></Field>
        </>}
        <Field label="Nota" className={campanaId ? "lg:col-span-2" : "sm:col-span-2"}><input name="nota" /></Field>
      </div>
    </ActionForm>
  );
}
