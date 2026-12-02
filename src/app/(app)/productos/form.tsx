"use client";

import { ActionForm } from "@/components/ui/client";
import { Field, LinkButton, MoneyInput, Switch } from "@/components/ui";
import { crearProducto, actualizarProducto } from "./actions";

export type Producto = { id: string; sku: string; nombre: string; presentacion: string | null; precio_lista: number; shopify_sku: string | null; amazon_sku: string | null; color: string | null; activo: boolean; categoria?: string; precio_web?: number | null; precio_amazon?: number | null; minimo?: number };

export function ProductoForm({ producto }: { producto?: Producto }) {
  const action = producto ? actualizarProducto.bind(null, producto.id) : crearProducto;
  return (
    <ActionForm action={action} submit={producto ? "Guardar cambios" : "Crear producto"} extra={<LinkButton href="/productos" variant="ghost">Cancelar</LinkButton>}>
      <div className="grid sm:grid-cols-2 gap-4 max-w-2xl">
        <Field label="SKU interno"><input name="sku" required defaultValue={producto?.sku} placeholder="ER-FRESA" /></Field>
        <Field label="Nombre"><input name="nombre" required defaultValue={producto?.nombre} /></Field>
        <Field label="Presentación"><input name="presentacion" defaultValue={producto?.presentacion ?? ""} placeholder="Bolsa 12 g" /></Field>
        <Field label="Categoría"><select name="categoria" defaultValue={producto?.categoria ?? "fruta"}><option value="fruta">Fruta</option><option value="polvo">Polvo</option><option value="otro">Otro</option></select></Field>
        <Field label="Precio de lista" hint="Directo y puntos de venta"><MoneyInput name="precio_lista" defaultValue={producto?.precio_lista ?? 49} /></Field>
        <Field label="Precio web"><MoneyInput name="precio_web" defaultValue={producto?.precio_web ?? ""} placeholder="igual al de lista" /></Field>
        <Field label="Precio Amazon"><MoneyInput name="precio_amazon" defaultValue={producto?.precio_amazon ?? ""} /></Field>
        <Field label="Inventario mínimo" hint="Alerta en el dashboard al llegar aquí"><input name="minimo" type="number" min={0} defaultValue={producto?.minimo ?? 0} /></Field>
        <Field label="SKU en Shopify" hint="Tal como está en la tienda (p. ej. Fr12)"><input name="shopify_sku" defaultValue={producto?.shopify_sku ?? ""} /></Field>
        <Field label="SKU en Amazon" hint="Tal como aparece en el reporte de pedidos"><input name="amazon_sku" defaultValue={producto?.amazon_sku ?? ""} /></Field>
        <Field label="Color de etiqueta"><input name="color" type="color" defaultValue={producto?.color ?? "#0e4138"} /></Field>
        <Switch name="activo" defaultChecked={producto?.activo ?? true} label="Activo (aparece en pedidos y lotes)" className="self-end pb-2" />
      </div>
    </ActionForm>
  );
}
