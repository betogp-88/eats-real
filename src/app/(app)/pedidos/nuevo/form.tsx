"use client";

import { useActionState, useState } from "react";
import { Button, Field, Alert, LinkButton, MoneyInput } from "@/components/ui";
import { crearPedido } from "../actions";
import { hoy, money, MODALIDADES } from "@/lib/utils";
import { ClienteSelector } from "@/app/(app)/clientes/selector";
import { SelectBuscable } from "@/components/ui/select-buscable";

type Producto = { id: string; nombre: string; sku: string; precio_lista: number };
type PV = { id: string; nombre: string; modalidad: string; ruta: string | null };
type Cliente = { id: string; nombre: string; telefono: string | null };

const CANALES_FORM = [
  { value: "directa", label: "Venta directa" },
  { value: "punto_venta", label: "Punto de venta" },
  { value: "shopify", label: "Shopify (captura manual)" },
  { value: "amazon", label: "Amazon (captura manual)" },
  { value: "evento", label: "Carrito o evento" },
];

export function PedidoForm({ productos, puntosVenta, clienteInicial, puntoVentaInicial, canalInicial, fechaInicial }: { productos: Producto[]; puntosVenta: PV[]; clienteInicial?: Cliente | null; puntoVentaInicial?: string; canalInicial?: string; fechaInicial?: string }) {
  const [state, action, pending] = useActionState(crearPedido, undefined);
  const [canal, setCanalState] = useState(puntoVentaInicial ? "punto_venta" : canalInicial && CANALES_FORM.some((c) => c.value === canalInicial) ? canalInicial : "directa");
  // Captura rápida: todos los productos con su cantidad (ideal para puntos de venta)
  const [modo, setModo] = useState<"rapida" | "lineas">(canal === "punto_venta" ? "rapida" : "lineas");
  const setCanal = (c: string) => { setCanalState(c); setModo(c === "punto_venta" ? "rapida" : "lineas"); };
  const [rapida, setRapida] = useState<Record<string, { cantidad: number; precio: number }>>(() => Object.fromEntries(productos.map((p) => [p.id, { cantidad: 0, precio: p.precio_lista }])));
  const [filtro, setFiltro] = useState("");
  const [pvId, setPvId] = useState(puntoVentaInicial ?? "");
  const [lineas, setLineas] = useState([{ producto_id: "", cantidad: 1, precio: 0 }]);
  const [descuento, setDescuento] = useState(0);
  const [envio, setEnvio] = useState(0);
  const pv = puntosVenta.find((p) => p.id === pvId);
  const setLinea = (i: number, patch: Partial<(typeof lineas)[number]>) => setLineas((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const filasRapidas = productos.map((p) => ({ ...p, ...rapida[p.id] }));
  const subtotal = modo === "rapida" ? filasRapidas.reduce((s, l) => s + l.cantidad * l.precio, 0) : lineas.reduce((s, l) => s + l.cantidad * l.precio, 0);
  const bolsas = modo === "rapida" ? filasRapidas.reduce((s, l) => s + l.cantidad, 0) : lineas.reduce((s, l) => s + l.cantidad, 0);
  const opcionesProducto = productos.map((p) => ({ id: p.id, label: `${p.nombre} · ${p.sku}`, hint: money(p.precio_lista) }));
  const visibles = filtro.trim() ? filasRapidas.filter((p) => `${p.nombre} ${p.sku}`.toLowerCase().includes(filtro.trim().toLowerCase())) : filasRapidas;
  const total = subtotal - descuento + envio;

  return (
    <form action={action} className="space-y-6">
      <div className="grid sm:grid-cols-3 gap-4">
        <Field label="Canal">
          <select name="canal" value={canal} onChange={(e) => setCanal(e.target.value)}>{CANALES_FORM.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
        </Field>
        <Field label="Fecha"><input name="fecha" type="date" required defaultValue={fechaInicial || hoy()} /></Field>
        <Field label="Referencia" hint={canal === "shopify" || canal === "amazon" ? "Número de pedido en la plataforma" : "Opcional"}><input name="ref_externa" placeholder={canal === "shopify" ? "#1234" : ""} /></Field>
      </div>

      {canal === "punto_venta" ? (
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Punto de venta" hint={!puntosVenta.length ? "Primero crea un punto de venta" : "Escribe el nombre de la tienda"}>
            <SelectBuscable name="punto_venta_id" opciones={puntosVenta.map((p) => ({ id: p.id, label: p.nombre, hint: [p.ruta, MODALIDADES[p.modalidad]].filter(Boolean).join(" · ") }))} valorInicial={puntoVentaInicial} onChange={setPvId} required />
          </Field>
          {pv && (
            <div className="rounded-lg bg-muted/60 px-3 py-2 text-sm text-ink-soft self-end">
              <strong className="text-ink">{MODALIDADES[pv.modalidad]}.</strong> {pv.modalidad === "consignacion" ? "Registras lo que la tienda reportó vendido; sale del inventario que tiene en tienda." : "La tienda te compra; sale del almacén."}
            </div>
          )}
        </div>
      ) : canal === "directa" ? (
        clienteInicial ? (
          <div className="rounded-lg border border-brand-light/60 bg-brand-light/10 px-3 py-2 text-sm"><span className="font-medium">{clienteInicial.nombre}</span>{clienteInicial.telefono && <span className="text-ink-soft"> · {clienteInicial.telefono}</span>}<input type="hidden" name="cliente_id" value={clienteInicial.id} /></div>
        ) : <ClienteSelector />
      ) : (
        <Field label="Nombre del cliente" hint="Opcional; en Shopify y Amazon el dato vive en la plataforma"><input name="cliente_nombre_libre" /></Field>
      )}

      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <p className="text-sm font-semibold">Productos</p>
          <div className="inline-flex rounded-lg border border-line p-0.5 text-xs">
            <button type="button" onClick={() => setModo("rapida")} className={`px-3 py-1 rounded-md ${modo === "rapida" ? "bg-brand text-white" : "text-ink-soft"}`}>Captura rápida</button>
            <button type="button" onClick={() => setModo("lineas")} className={`px-3 py-1 rounded-md ${modo === "lineas" ? "bg-brand text-white" : "text-ink-soft"}`}>Por producto</button>
          </div>
        </div>
        {modo === "rapida" ? (
          <div className="rounded-lg border border-line">
            <div className="p-2 border-b border-line"><input value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Filtrar por nombre o SKU…" aria-label="Filtrar productos" /></div>
            <div className="max-h-[26rem] overflow-y-auto">
              <table>
                <thead><tr><th>Producto</th><th className="w-24 text-right">Cantidad</th><th className="w-36 text-right">Precio</th><th className="w-28 text-right">Importe</th></tr></thead>
                <tbody>
                  {filasRapidas.map((p) => {
                    const oculto = !visibles.includes(p);
                    return (
                      <tr key={p.id} className={`[&>td]:py-1.5 [&>td]:align-middle ${oculto ? "hidden" : ""} ${p.cantidad > 0 ? "bg-brand-light/10" : ""}`}>
                        <td><span className="font-medium">{p.nombre}</span> <span className="text-xs text-ink-soft font-mono">{p.sku}</span><input type="hidden" name="producto_id" value={p.id} /></td>
                        <td><input name="cantidad" type="number" min="0" inputMode="numeric" value={p.cantidad || ""} placeholder="0" onChange={(e) => setRapida((r) => ({ ...r, [p.id]: { ...r[p.id], cantidad: Math.max(0, Number(e.target.value)) } }))} className="text-right" aria-label={`Cantidad de ${p.nombre}`} /></td>
                        <td><MoneyInput name="precio_unitario" value={p.precio} onChange={(e) => setRapida((r) => ({ ...r, [p.id]: { ...r[p.id], precio: Number(e.target.value) } }))} aria-label={`Precio de ${p.nombre}`} /></td>
                        <td className="text-right text-ink-soft">{p.cantidad ? money(p.cantidad * p.precio) : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <>
            <div className="space-y-2">
              {lineas.map((l, i) => (
                <div key={i} className="grid grid-cols-[1fr_5rem_8rem_2rem] gap-2 items-start">
                  <div><SelectBuscable key={`${i}-${lineas.length}`} name="producto_id" opciones={opcionesProducto} valorInicial={l.producto_id} placeholder="Escribe nombre o SKU…" onChange={(id) => { const p = productos.find((x) => x.id === id); setLinea(i, { producto_id: id, precio: p?.precio_lista ?? l.precio }); }} /></div>
                  <input name="cantidad" type="number" min="1" value={l.cantidad} onChange={(e) => setLinea(i, { cantidad: Number(e.target.value) })} aria-label="Cantidad" />
                  <MoneyInput name="precio_unitario" value={l.precio} onChange={(e) => setLinea(i, { precio: Number(e.target.value) })} aria-label="Precio unitario" />
                  <button type="button" onClick={() => setLineas((ls) => ls.filter((_, j) => j !== i))} className="text-red-600 text-lg leading-none mt-2" disabled={lineas.length === 1} aria-label="Quitar">×</button>
                </div>
              ))}
            </div>
            <Button type="button" variant="secondary" className="mt-3" onClick={() => setLineas((ls) => [...ls, { producto_id: "", cantidad: 1, precio: 0 }])}>+ Agregar producto</Button>
          </>
        )}
        <p className="text-sm text-ink-soft text-right mt-2">{bolsas} piezas · subtotal <strong className="text-ink">{money(subtotal)}</strong></p>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Field label="Descuento"><MoneyInput name="descuento" value={descuento || ""} onChange={(e) => setDescuento(Number(e.target.value))} placeholder="0.00" /></Field>
        <Field label="Envío cobrado al cliente"><MoneyInput name="envio_cobrado" value={envio || ""} onChange={(e) => setEnvio(Number(e.target.value))} placeholder="0.00" /></Field>
        <Field label="Comisión de plataforma" hint="Lo que cobra Shopify, Amazon o la tienda"><MoneyInput name="comision_plataforma" placeholder="0.00" /></Field>
        <Field label="Costo real del envío" hint="Lo que pagaste a la paquetería"><MoneyInput name="costo_envio" placeholder="0.00" /></Field>
        <Field label="Pago">
          <select name="pago_estado" defaultValue="pagado"><option value="pagado">Pagado</option><option value="pendiente">Por cobrar</option></select>
        </Field>
        <Field label="Forma de pago">
          <select name="pago_metodo" defaultValue=""><option value="">—</option><option value="efectivo">Efectivo</option><option value="transferencia">Transferencia</option><option value="tarjeta">Tarjeta</option><option value="plataforma">Plataforma (Shopify/Amazon)</option></select>
        </Field>
        <Field label="Notas" className="sm:col-span-2"><input name="notas" /></Field>
      </div>

      {state?.error && <Alert>{state.error}</Alert>}
      <div className="flex flex-wrap gap-2 items-center justify-between border-t border-line pt-4">
        <p className="text-lg">Total <strong className="text-brand">{money(total)}</strong></p>
        <div className="flex flex-wrap gap-2">
          <LinkButton href="/pedidos" variant="ghost">Cancelar</LinkButton>
          {canal === "punto_venta" && <Button type="submit" name="accion" value="otro" variant="secondary" disabled={pending} title="Guarda pendiente y abre otro pedido de punto de venta con la misma fecha">Guardar y capturar otro</Button>}
          <Button type="submit" name="accion" value="guardar" variant="secondary" disabled={pending}>Guardar pendiente</Button>
          <Button type="submit" name="accion" value="despachar" variant="accent" disabled={pending}>{pending ? "Guardando…" : "Guardar y despachar"}</Button>
        </div>
      </div>
      <p className="text-xs text-ink-soft">«Guardar y despachar» descuenta inventario del lote más próximo a caducar. «Guardar pendiente» lo deja para asignar el lote después.</p>
    </form>
  );
}
