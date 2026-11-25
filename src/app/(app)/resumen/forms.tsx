"use client";

import { ActionForm } from "@/components/ui/client";
import { Field, MoneyInput, PercentInput } from "@/components/ui";
import { agregarNota, guardarWebDiario } from "./actions";
import { hoy } from "@/lib/utils";

export function NotaForm() {
  return (
    <ActionForm action={agregarNota} submit="Guardar nota" variant="secondary">
      <div className="grid sm:grid-cols-[1fr_10rem_10rem] gap-3">
        <Field label="Nota" className="sm:col-span-3"><textarea name="texto" rows={4} required placeholder={"Hallazgos:\n1. …\n2. …\n3. …\n\nAcciones:\n1. …"} /></Field>
        <Field label="Tipo"><select name="tipo" defaultValue="semanal"><option value="semanal">Semanal</option><option value="junta">De la junta</option><option value="general">General</option></select></Field>
        <Field label="Fecha"><input name="fecha" type="date" defaultValue={hoy()} /></Field>
      </div>
    </ActionForm>
  );
}

export function WebDiarioForm() {
  return (
    <ActionForm action={guardarWebDiario} submit="Guardar" variant="secondary">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <Field label="Fecha"><input name="fecha" type="date" required defaultValue={hoy()} /></Field>
        <Field label="Visitas"><input name="visitas" type="number" min={0} inputMode="numeric" /></Field>
        <Field label="Conversión"><PercentInput name="conversion" placeholder="1.8" /></Field>
        <Field label="Carritos abandonados"><input name="carritos_abandonados" type="number" min={0} inputMode="numeric" /></Field>
        <Field label="Pedidos"><input name="pedidos" type="number" min={0} inputMode="numeric" /></Field>
        <Field label="Ventas"><MoneyInput name="ventas" placeholder="0.00" /></Field>
      </div>
      <p className="text-xs text-ink-soft mt-2">Puedes capturar el día o la semana completa en una sola fecha. Si Shopify está conectado, los pedidos y carritos se llenan solos.</p>
    </ActionForm>
  );
}
