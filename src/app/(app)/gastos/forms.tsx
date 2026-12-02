"use client";

import { useState } from "react";
import { ActionForm } from "@/components/ui/client";
import { Field, MoneyInput } from "@/components/ui";
import { crearGasto, crearCategoria, renombrarCategoria, guardarProveedor } from "./actions";
import { hoy } from "@/lib/utils";

export type Categoria = { id: string; nombre: string; padre_id: string | null; activo: boolean };
export type Proveedor = { id: string; nombre: string; rfc: string | null; contacto: string | null; telefono: string | null; email: string | null; categoria_id: string | null; subcategoria_id: string | null; notas: string | null; activo: boolean };

export const METODOS_PAGO = ["Transferencia", "Tarjeta", "Efectivo", "Domiciliado"];

/** Registro rápido: al elegir un proveedor conocido se llenan su categoría y subcategoría. */
export function GastoForm({ categorias, proveedores }: { categorias: Categoria[]; proveedores: Proveedor[] }) {
  const padres = categorias.filter((c) => !c.padre_id && c.activo);
  const [catId, setCatId] = useState("");
  const [subId, setSubId] = useState("");
  const [provTexto, setProvTexto] = useState("");
  const subs = categorias.filter((c) => c.padre_id === catId && c.activo);
  const prov = proveedores.find((p) => p.nombre.toLowerCase() === provTexto.trim().toLowerCase());

  const elegirProveedor = (t: string) => {
    setProvTexto(t);
    const p = proveedores.find((x) => x.nombre.toLowerCase() === t.trim().toLowerCase());
    if (p?.categoria_id) { setCatId(p.categoria_id); setSubId(p.subcategoria_id ?? ""); }
  };

  return (
    <ActionForm action={crearGasto} submit="Registrar gasto">
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <Field label="Fecha"><input name="fecha" type="date" required defaultValue={hoy()} /></Field>
        <Field label="Monto"><MoneyInput name="monto" required placeholder="0.00" /></Field>
        <Field label="Proveedor" hint={provTexto && !prov ? "Proveedor nuevo: se da de alta al guardar" : "Escribe para buscar"}>
          <input list="lista-proveedores" value={provTexto} onChange={(e) => elegirProveedor(e.target.value)} placeholder="Opcional" autoComplete="off" />
          <datalist id="lista-proveedores">{proveedores.filter((p) => p.activo).map((p) => <option key={p.id} value={p.nombre} />)}</datalist>
          <input type="hidden" name="proveedor_id" value={prov?.id ?? ""} />
          <input type="hidden" name="proveedor_nuevo" value={prov ? "" : provTexto} />
        </Field>
        <Field label="Método de pago">
          <select name="metodo_pago" defaultValue=""><option value="">—</option>{METODOS_PAGO.map((m) => <option key={m}>{m}</option>)}</select>
        </Field>
        <Field label="Categoría">
          <select name="categoria_id" required value={catId} onChange={(e) => { setCatId(e.target.value); setSubId(""); }}>
            <option value="" disabled>Elige…</option>
            {padres.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        </Field>
        <Field label="Subcategoría">
          <select name="subcategoria_id" value={subId} onChange={(e) => setSubId(e.target.value)} disabled={!subs.length}>
            <option value="">{subs.length ? "—" : "Sin subcategorías"}</option>
            {subs.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        </Field>
        <Field label="Nota" className="lg:col-span-2"><input name="nota" placeholder="Concepto, folio de factura…" /></Field>
      </div>
    </ActionForm>
  );
}

export function NuevaCategoriaForm({ padreId, placeholder }: { padreId: string | null; placeholder: string }) {
  return (
    <ActionForm action={crearCategoria.bind(null, padreId)} submit="Agregar" variant="secondary" className="flex items-start gap-2 [&>div:last-child]:mt-0">
      <input name="nombre" required placeholder={placeholder} className="flex-1" />
    </ActionForm>
  );
}

export function RenombrarForm({ id, nombre }: { id: string; nombre: string }) {
  return (
    <ActionForm action={renombrarCategoria.bind(null, id)} submit="Guardar" variant="secondary" className="flex items-start gap-2 [&>div:last-child]:mt-0">
      <input name="nombre" required defaultValue={nombre} className="flex-1" aria-label="Nombre" />
    </ActionForm>
  );
}

export function ProveedorForm({ proveedor, categorias }: { proveedor?: Proveedor; categorias: Categoria[] }) {
  const padres = categorias.filter((c) => !c.padre_id);
  const [catId, setCatId] = useState(proveedor?.categoria_id ?? "");
  const subs = categorias.filter((c) => c.padre_id === catId);
  return (
    <ActionForm action={guardarProveedor.bind(null, proveedor?.id ?? null)} submit={proveedor ? "Guardar cambios" : "Agregar proveedor"}>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Nombre"><input name="nombre" required defaultValue={proveedor?.nombre} /></Field>
        <Field label="RFC"><input name="rfc" defaultValue={proveedor?.rfc ?? ""} className="uppercase" /></Field>
        <Field label="Contacto"><input name="contacto" defaultValue={proveedor?.contacto ?? ""} /></Field>
        <Field label="Teléfono"><input name="telefono" type="tel" defaultValue={proveedor?.telefono ?? ""} /></Field>
        <Field label="Correo"><input name="email" type="email" defaultValue={proveedor?.email ?? ""} /></Field>
        <Field label="Categoría habitual" hint="Se llena sola al registrar un gasto de este proveedor">
          <select name="categoria_id" value={catId} onChange={(e) => setCatId(e.target.value)}><option value="">—</option>{padres.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select>
        </Field>
        <Field label="Subcategoría habitual">
          <select name="subcategoria_id" defaultValue={proveedor?.subcategoria_id ?? ""} key={catId} disabled={!subs.length}><option value="">—</option>{subs.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select>
        </Field>
        <Field label="Notas"><input name="notas" defaultValue={proveedor?.notas ?? ""} /></Field>
      </div>
    </ActionForm>
  );
}
