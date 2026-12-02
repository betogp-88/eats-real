"use client";

import { useActionState, useState } from "react";
import { Button, Field, Alert } from "@/components/ui";
import { crearToken, sincronizarAhora, publicarInventario, reiniciarDatos } from "./actions";
import { ActionForm, ConfirmButton } from "@/components/ui/client";

export function TokenForm({ origen }: { origen: string }) {
  const [state, action, pending] = useActionState(crearToken, undefined);
  const [copiado, setCopiado] = useState(false);
  const url = state?.token ? `${origen}/api/mcp/${state.token}` : null;
  return (
    <form action={action} className="space-y-3">
      <Field label="Nombre del token" hint="Para saber de quién es o dónde se usa"><input name="nombre" placeholder="Claude de Humberto" /></Field>
      {state?.error && <Alert>{state.error}</Alert>}
      {url && (
        <div className="rounded-xl border border-brand-light/50 bg-brand-light/10 p-4 space-y-2">
          <p className="text-sm font-semibold text-brand">Tu URL del conector (guárdala, no se vuelve a mostrar):</p>
          <code className="block text-xs break-all bg-white rounded-lg p-3 border border-line select-all">{url}</code>
          <Button type="button" variant="secondary" onClick={async () => { await navigator.clipboard.writeText(url); setCopiado(true); }}>{copiado ? "Copiada" : "Copiar URL"}</Button>
        </div>
      )}
      <Button type="submit" disabled={pending}>{pending ? "Creando…" : "Crear token"}</Button>
    </form>
  );
}

/** Sincronización manual de Shopify con periodo a elegir. */
export function SincronizarForm() {
  return (
    <ActionForm action={sincronizarAhora} submit="Sincronizar ahora" variant="accent" pendingLabel="Sincronizando… (puede tardar un minuto)" confirmText="¿Sincronizar Shopify ahora?">
      <Field label="Periodo">
        <select name="dias" defaultValue="7" className="max-w-48">
          <option value="7">Últimos 7 días</option>
          <option value="15">Últimos 15 días</option>
          <option value="30">Último mes (30 días)</option>
        </select>
      </Field>
    </ActionForm>
  );
}

/** Publica en Shopify el disponible de la app. */
export function PublicarInventarioForm() {
  return (
    <ConfirmButton action={async () => publicarInventario()} confirmText="¿Publicar en Shopify el inventario disponible de la app? Solo se actualizan productos con lotes registrados." variant="secondary" pendingText="Publicando…" showOk>
      Publicar inventario en Shopify
    </ConfirmButton>
  );
}

const OPCIONALES = [
  { name: "clientes", label: "Clientes", hint: "Se vuelven a crear al sincronizar Shopify" },
  { name: "puntos_venta", label: "Puntos de venta y rutas" },
  { name: "maquiladores", label: "Maquiladores" },
  { name: "direccion", label: "Tareas, notas y juntas" },
];

/** Borra la operación (y lo que se marque) para empezar de cero. Pide escribir BORRAR. */
export function ReiniciarForm() {
  return (
    <ActionForm action={reiniciarDatos} submit="Borrar datos" variant="danger" pendingLabel="Borrando…" confirmText="Se borrarán los datos marcados y no se pueden recuperar. ¿Continuar?">
      <p className="text-sm text-ink-soft mb-3">Siempre se borran pedidos, lotes, inventario, visitas, cobros, gastos y marketing. Se conservan productos, paquetes, almacenes, metas, presupuestos, legal y usuarios.</p>
      <div className="grid sm:grid-cols-2 gap-2 mb-3">
        {OPCIONALES.map((o) => (
          <label key={o.name} className="flex items-start gap-2 text-sm text-ink mb-0 font-normal">
            <input type="checkbox" name={o.name} defaultChecked className="mt-0.5" />
            <span>{o.label}{o.hint && <span className="block text-xs text-ink-soft">{o.hint}</span>}</span>
          </label>
        ))}
      </div>
      <Field label="Escribe BORRAR para confirmar"><input name="confirmacion" autoComplete="off" placeholder="BORRAR" className="max-w-48" /></Field>
    </ActionForm>
  );
}
