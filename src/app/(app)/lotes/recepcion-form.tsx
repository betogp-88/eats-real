"use client";

import { useActionState, useState } from "react";
import { Field, MoneyInput, Button, LinkButton, Switch, Alert } from "@/components/ui";
import { SelectBuscable } from "@/components/ui/select-buscable";
import { crearRecepcion } from "./actions";
import { hoy, money, num } from "@/lib/utils";

type Producto = { id: string; nombre: string; sku: string };
type Opcion = { id: string; nombre: string };

// Columnas de costo por producto (montos totales del renglón, no por bolsa)
const COLUMNAS = [
  { key: "maquila", concepto: "Maquila" },
  { key: "empaque", concepto: "Empaque" },
  { key: "envio", concepto: "Envío / guía" },
  { key: "otros", concepto: "Otros" },
] as const;
type Clave = (typeof COLUMNAS)[number]["key"];
type Linea = { producto_id: string; bolsas: number } & Record<Clave, number>;
type Compartido = { concepto: string; monto: number };

const lineaVacia = (): Linea => ({ producto_id: "", bolsas: 0, maquila: 0, empaque: 0, envio: 0, otros: 0 });
const r2 = (n: number) => Math.round(n * 100) / 100;

export function RecepcionForm({ productos, maquiladores, codigoSugerido }: { productos: Producto[]; maquiladores: Opcion[]; codigoSugerido: string }) {
  const [state, action, pending] = useActionState(crearRecepcion, undefined);
  const [lineas, setLineas] = useState<Linea[]>([lineaVacia(), lineaVacia()]);
  const [compartidos, setCompartidos] = useState<Compartido[]>([{ concepto: "Flete del envío", monto: 0 }]);
  const set = (i: number, patch: Partial<Linea>) => setLineas((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const opciones = productos.map((p) => ({ id: p.id, label: `${p.nombre} · ${p.sku}` }));

  // Costos compartidos se reparten según las bolsas de cada producto
  const validas = lineas.filter((l) => l.producto_id && l.bolsas > 0);
  const totalBolsas = validas.reduce((s, l) => s + l.bolsas, 0);
  const totalCompartido = compartidos.reduce((s, c) => s + (c.monto || 0), 0);
  const parteCompartida = (l: Linea) => (totalBolsas > 0 && l.producto_id && l.bolsas > 0 ? (totalCompartido * l.bolsas) / totalBolsas : 0);
  const costoLinea = (l: Linea) => COLUMNAS.reduce((s, c) => s + (l[c.key] || 0), 0) + parteCompartida(l);
  const costoTotal = validas.reduce((s, l) => s + costoLinea(l), 0);

  // Lo que se manda al servidor: costos por lote, con el reparto redondeado a centavos sin perder pesos
  const datosLineas = () => {
    let repartido = 0;
    return validas.map((l, idx) => {
      const parte = idx === validas.length - 1 ? r2(totalCompartido - repartido) : r2(parteCompartida(l));
      repartido += parte;
      const costos: { concepto: string; monto: number }[] = COLUMNAS.map((c) => ({ concepto: c.concepto, monto: l[c.key] || 0 }));
      if (parte > 0) costos.push({ concepto: compartidos.filter((c) => c.monto > 0).map((c) => c.concepto).join(" + ") + " (prorrateo)", monto: parte });
      return { producto_id: l.producto_id, bolsas: l.bolsas, costos };
    });
  };

  return (
    <form action={action} className="space-y-6">
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Field label="Código del envío" hint="Cada producto queda como lote CÓDIGO-SKU"><input name="codigo" required defaultValue={codigoSugerido} /></Field>
        <Field label="Maquilador">
          <select name="maquilador_id" defaultValue={maquiladores.length === 1 ? maquiladores[0].id : ""}><option value="">—</option>{maquiladores.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}</select>
        </Field>
        <Field label="Fecha de producción"><input name="fecha_produccion" type="date" required defaultValue={hoy()} /></Field>
        <Field label="Caducidad"><input name="fecha_caducidad" type="date" /></Field>
      </div>

      <div>
        <p className="text-sm font-semibold mb-1">Productos del envío</p>
        <p className="text-xs text-ink-soft mb-2">Montos totales de cada producto, no por bolsa. El costo por bolsa se calcula solo.</p>
        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="min-w-[56rem]">
            <thead><tr><th className="w-64">Producto</th><th className="w-24 text-right">Bolsas</th>{COLUMNAS.map((c) => <th key={c.key} className="w-32 text-right">{c.concepto}</th>)}<th className="text-right">Total</th><th className="text-right">Por bolsa</th><th className="w-8"></th></tr></thead>
            <tbody>
              {lineas.map((l, i) => {
                const total = costoLinea(l);
                return (
                  <tr key={i} className="[&>td]:py-1.5 [&>td]:align-middle">
                    <td><SelectBuscable key={`${i}-${lineas.length}`} name="_producto" opciones={opciones} valorInicial={l.producto_id} placeholder="Nombre o SKU…" onChange={(id) => set(i, { producto_id: id })} /></td>
                    <td><input type="number" min="0" inputMode="numeric" value={l.bolsas || ""} placeholder="0" onChange={(e) => set(i, { bolsas: Math.max(0, Number(e.target.value)) })} className="text-right" aria-label="Bolsas" /></td>
                    {COLUMNAS.map((c) => <td key={c.key}><MoneyInput value={l[c.key] || ""} placeholder="0" onChange={(e) => set(i, { [c.key]: Number(e.target.value) } as Partial<Linea>)} aria-label={c.concepto} /></td>)}
                    <td className="text-right whitespace-nowrap">{total ? money(total) : "—"}</td>
                    <td className="text-right whitespace-nowrap font-semibold text-brand">{l.bolsas > 0 && total ? money(total / l.bolsas) : "—"}</td>
                    <td><button type="button" onClick={() => setLineas((ls) => ls.filter((_, j) => j !== i))} disabled={lineas.length === 1} className="text-red-600 text-lg leading-none" aria-label="Quitar">×</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Button type="button" variant="secondary" className="mt-3" onClick={() => setLineas((ls) => [...ls, lineaVacia()])}>+ Agregar producto</Button>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <div className="rounded-lg border border-line p-3">
          <p className="text-sm font-semibold mb-1">Costos de todo el envío</p>
          <p className="text-xs text-ink-soft mb-2">Por ejemplo una sola guía o flete. Se reparte entre los productos según sus bolsas.</p>
          <div className="space-y-2">
            {compartidos.map((c, i) => (
              <div key={i} className="flex gap-2 items-center">
                <input value={c.concepto} onChange={(e) => setCompartidos((cs) => cs.map((x, j) => (j === i ? { ...x, concepto: e.target.value } : x)))} placeholder="Concepto" className="flex-1" />
                <div className="w-36"><MoneyInput value={c.monto || ""} placeholder="0" onChange={(e) => setCompartidos((cs) => cs.map((x, j) => (j === i ? { ...x, monto: Number(e.target.value) } : x)))} /></div>
                <button type="button" onClick={() => setCompartidos((cs) => cs.filter((_, j) => j !== i))} className="text-red-600 text-lg leading-none px-1" aria-label="Quitar">×</button>
              </div>
            ))}
          </div>
          <button type="button" onClick={() => setCompartidos((cs) => [...cs, { concepto: "", monto: 0 }])} className="text-sm text-brand hover:underline mt-2">+ Agregar costo del envío</button>
        </div>
        <div className="rounded-lg bg-brand-light/10 border border-brand-light/40 p-4 grid grid-cols-3 gap-3 text-center self-start">
          <div><p className="text-xs text-ink-soft">Bolsas</p><p className="text-xl font-semibold">{num(totalBolsas)}</p></div>
          <div><p className="text-xs text-ink-soft">Costo del envío</p><p className="text-xl font-semibold">{money(costoTotal)}</p></div>
          <div><p className="text-xs text-ink-soft">Promedio por bolsa</p><p className="text-xl font-semibold text-brand">{totalBolsas ? money(costoTotal / totalBolsas) : "—"}</p></div>
        </div>
      </div>

      <Field label="Notas"><textarea name="notas" rows={2} /></Field>
      <div className="rounded-lg border border-line bg-muted/40 p-3">
        <Switch name="recibir" defaultChecked label={<span><strong>El producto ya está en el almacén.</strong><br /><span className="text-ink-soft text-xs">Da entrada a inventario a todos los productos. Si aún no llega, apágalo y quedan en borrador.</span></span>} className="items-start" />
      </div>
      <input type="hidden" name="lineas" value={JSON.stringify(datosLineas())} />

      {state?.error && <Alert>{state.error}</Alert>}
      <div className="flex flex-wrap gap-2 items-center">
        <Button type="submit" disabled={pending || !validas.length}>{pending ? "Guardando…" : `Guardar envío (${validas.length} producto${validas.length === 1 ? "" : "s"})`}</Button>
        <LinkButton href="/lotes" variant="ghost">Cancelar</LinkButton>
      </div>
    </form>
  );
}
