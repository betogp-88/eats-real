"use client";

import { ActionForm } from "@/components/ui/client";
import { Field, LinkButton, MoneyInput, Switch } from "@/components/ui";
import { guardarPaquete } from "./actions";

export type Paquete = { id: string; nombre: string; shopify_sku: string; piezas: number; precio: number | null; activo: boolean };

export function PaqueteForm({ paquete, productos, composicion }: {
  paquete?: Paquete; productos: { id: string; nombre: string }[]; composicion: Record<string, number>;
}) {
  return (
    <ActionForm action={guardarPaquete.bind(null, paquete?.id ?? null)} submit={paquete ? "Guardar cambios" : "Crear paquete"} extra={<LinkButton href="/productos" variant="ghost">Cancelar</LinkButton>}>
      <div className="grid sm:grid-cols-2 gap-4 max-w-2xl">
        <Field label="Nombre"><input name="nombre" required defaultValue={paquete?.nombre} placeholder="Paquete de 20 snacks" /></Field>
        <Field label="SKU en Shopify" hint="Exactamente como está en la tienda"><input name="shopify_sku" required defaultValue={paquete?.shopify_sku} placeholder="PAQ20" /></Field>
        <Field label="Piezas"><input name="piezas" type="number" min={1} required defaultValue={paquete?.piezas ?? 10} /></Field>
        <Field label="Precio en la tienda"><MoneyInput name="precio" defaultValue={paquete?.precio ?? ""} /></Field>
        <Switch name="activo" defaultChecked={paquete?.activo ?? true} label="Activo" className="self-end pb-2" />
      </div>
      <h3 className="font-semibold mt-6 mb-1">Composición</h3>
      <p className="text-sm text-ink-soft mb-3">Cuántas bolsas de cada fruta lleva. Deja todo en cero para repartir parejo entre las frutas activas.</p>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-w-2xl">
        {productos.map((p) => (
          <Field key={p.id} label={p.nombre}><input name={`comp_${p.id}`} type="number" min={0} defaultValue={composicion[p.id] ?? 0} /></Field>
        ))}
      </div>
    </ActionForm>
  );
}
