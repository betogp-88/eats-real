"use client";

import { useActionState, useState } from "react";
import { Button, Field, Alert } from "@/components/ui";
import { crearToken } from "./actions";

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
