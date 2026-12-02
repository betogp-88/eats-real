"use client";

import { useState } from "react";
import { Button, WhatsApp } from "@/components/ui";
import { CANALES } from "@/lib/utils";
import { ClienteForm, type Cliente } from "./form";

const ORIGEN: Record<string, string> = { ...CANALES, referido: "Referido", redes: "Redes sociales" };

function Dato({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <div className="py-2.5 border-b border-line/50 last:border-0 grid grid-cols-[8rem_1fr] gap-3 text-sm">
      <dt className="text-ink-soft">{etiqueta}</dt>
      <dd className="text-ink break-words">{children || <span className="text-ink-soft">—</span>}</dd>
    </div>
  );
}

/** Datos del cliente en modo lectura (con WhatsApp, correo y mapa) y botón para editarlos. */
export function DatosCliente({ cliente }: { cliente: Cliente }) {
  const [editando, setEditando] = useState(false);
  if (editando) {
    return <ClienteForm cliente={cliente} alGuardar={() => setEditando(false)} extra={<Button type="button" variant="ghost" onClick={() => setEditando(false)}>Cancelar</Button>} />;
  }
  return (
    <div>
      <dl>
        <Dato etiqueta="Nombre">{cliente.nombre}</Dato>
        <Dato etiqueta="Celular">{cliente.telefono && (
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <WhatsApp telefono={cliente.telefono}><span className="font-medium">{cliente.telefono}</span><span className="rounded-full bg-[#25D366]/15 text-[#128C7E] px-2 py-0.5 text-xs font-medium">WhatsApp</span></WhatsApp>
            <a href={`tel:${cliente.telefono.replace(/\D/g, "")}`} className="text-xs text-ink-soft hover:underline">Llamar</a>
          </span>
        )}</Dato>
        <Dato etiqueta="Correo">{cliente.email && <a href={`mailto:${cliente.email}`} className="text-brand hover:underline">{cliente.email}</a>}</Dato>
        <Dato etiqueta="Llegó por">{cliente.canal_origen ? ORIGEN[cliente.canal_origen] ?? cliente.canal_origen : null}</Dato>
        <Dato etiqueta="Dirección">{cliente.direccion && <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(cliente.direccion)}`} target="_blank" rel="noreferrer" className="text-brand hover:underline">{cliente.direccion}</a>}</Dato>
        <Dato etiqueta="Notas">{cliente.notas && <span className="whitespace-pre-line">{cliente.notas}</span>}</Dato>
      </dl>
      <Button type="button" variant="secondary" className="mt-4" onClick={() => setEditando(true)}>Editar datos</Button>
    </div>
  );
}
