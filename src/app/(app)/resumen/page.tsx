import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, Card, Badge, Empty, LinkButton, Panel, Chip } from "@/components/ui";
import { ConfirmButton } from "@/components/ui/client";
import { money, num, fecha, mesActual, nombreDe } from "@/lib/utils";
import { empresa } from "@/lib/empresa";
import { nombreMes, mesAnterior } from "@/lib/consejo";
import { resumenDelMes, marketingDelMes, webDelMes } from "@/lib/dashboard";
import { Anillo, BarraMeta } from "@/components/graficas";
import { NotaForm, WebDiarioForm } from "./forms";
import { eliminarNota } from "./actions";
import { estadoCompromiso } from "../consejo/actions";

const pctTxt = (n: number) => `${(n * 100).toFixed(n < 0.1 ? 1 : 0)}%`;
const mesSiguiente = (m: string) => { const y = Number(m.slice(0, 4)), mm = Number(m.slice(5, 7)); return mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, "0")}`; };

export default async function ResumenPage({ searchParams }: PageProps<"/resumen">) {
  const sp = await searchParams;
  const mes = typeof sp.mes === "string" && /^\d{4}-\d{2}$/.test(sp.mes) ? sp.mes : mesActual();
  const supabase = await createClient();
  const r = await resumenDelMes(supabase, mes);
  const [mk, web, { data: productos }, { data: existencias }, { data: lotes }, { data: puntos }, { data: ventasPv }, { data: compromisos }, { data: notas }, { data: escalera }, { data: miembros }] = await Promise.all([
    marketingDelMes(supabase, mes, r.clientes_nuevos, r.ventas_netas),
    webDelMes(supabase, mes),
    supabase.from("productos").select("id, nombre, categoria, precio_lista, precio_web, precio_amazon, minimo, activo").eq("activo", true).order("categoria").order("nombre"),
    supabase.from("existencias").select("producto_id, cantidad, ubicaciones(tipo)"),
    supabase.from("lotes").select("producto_id, costo_unitario, fecha_produccion").neq("estado", "borrador").order("fecha_produccion", { ascending: false }),
    supabase.from("puntos_venta").select("id, nombre, ciudad, fecha_alta, activo, modalidad").order("nombre").limit(1000),
    supabase.from("ventas_detalle").select("punto_venta_id, venta").gte("fecha", `${mes}-01`).lte("fecha", `${mes}-31`).not("punto_venta_id", "is", null),
    supabase.from("compromisos").select("id, descripcion, area, responsable_id, fecha_limite").eq("estado", "pendiente").order("fecha_limite", { ascending: true, nullsFirst: false }).limit(12),
    supabase.from("notas").select("*").order("fecha", { ascending: false }).order("creado_en", { ascending: false }).limit(6),
    supabase.from("metas_mensuales").select("mes, monto").eq("canal", "total").order("mes"),
    supabase.schema("public").from("membresias").select("perfiles(id, nombre, email)").eq("empresa", empresa.slug),
  ]);
  const perfiles = new Map(((miembros ?? []) as unknown as { perfiles: { id: string; nombre: string | null; email: string } | null }[]).filter((m) => m.perfiles).map((m) => [m.perfiles!.id, nombreDe(m.perfiles)]));
  const stock = new Map<string, number>();
  for (const e of existencias ?? []) if ((e.ubicaciones as unknown as { tipo: string } | null)?.tipo === "almacen") stock.set(e.producto_id, (stock.get(e.producto_id) ?? 0) + e.cantidad);
  const costo = new Map<string, number>();
  for (const l of lotes ?? []) if (!costo.has(l.producto_id)) costo.set(l.producto_id, Number(l.costo_unitario));
  const activos = (puntos ?? []).filter((p) => p.activo);
  const ventaPv = new Map<string, number>();
  for (const v of ventasPv ?? []) ventaPv.set(v.punto_venta_id as string, (ventaPv.get(v.punto_venta_id as string) ?? 0) + Number(v.venta));
  const topPv = activos.map((p) => ({ ...p, venta: ventaPv.get(p.id) ?? 0 })).sort((a, b) => b.venta - a.venta).slice(0, 8);
  const metaPv = r.metas_indicadores.puntos_venta_activos ?? 0;
  const metaMB = (r.metas_indicadores.margen_bruto_pct ?? 50) / 100, metaMN = (r.metas_indicadores.margen_neto_pct ?? 20) / 100;
  const hoyStr = new Date().toISOString().slice(0, 10);
  const notaSemanal = (notas ?? [])[0];
  const deltaVentas = r.mes_anterior.ventas_netas ? (r.ventas_netas - r.mes_anterior.ventas_netas) / r.mes_anterior.ventas_netas : null;
  const proximos = (escalera ?? []).filter((e) => String(e.mes).slice(0, 7) >= mes).slice(0, 6);

  return (
    <>
      <PageHeader title="Dashboard" subtitle={`${empresa.nombre} · lo que se revisa cada miércoles`}
        actions={<><Chip href={`/resumen?mes=${mesAnterior(mes)}`} active={false}>‹ {nombreMes(mesAnterior(mes), true)}</Chip><Chip href={`/resumen?mes=${mes}`} active>{nombreMes(mes)}</Chip><Chip href={`/resumen?mes=${mesSiguiente(mes)}`} active={false}>{nombreMes(mesSiguiente(mes), true)} ›</Chip><LinkButton href="/resumen/configuracion" variant="secondary">Metas y presupuestos</LinkButton></>} />

      {/* Hero */}
      <section className="hero-gradient rounded-[1.5rem] text-white p-6 md:p-8 mb-6 shadow-card-lg fade-up relative overflow-hidden">
        <div className="absolute -right-20 -top-24 w-80 h-80 rounded-full bg-white/5" /><div className="absolute right-24 -bottom-32 w-64 h-64 rounded-full bg-white/5" />
        <div className="relative flex flex-col md:flex-row md:items-center gap-6 md:gap-10">
          <Anillo pct={r.avance_pct} size={170}>
            <span className="text-3xl font-bold leading-none">{pctTxt(r.avance_pct)}</span>
            <span className="text-[11px] uppercase tracking-wider text-white/70 mt-1">de la meta</span>
          </Anillo>
          <div className="flex-1 min-w-0">
            <p className="text-[11px] uppercase tracking-[0.2em] text-white/70 font-semibold">Ventas netas · {nombreMes(mes)}</p>
            <p className="text-4xl md:text-5xl font-bold tracking-tight mt-1">{money(r.ventas_netas, 0)}</p>
            <p className="text-white/80 mt-2">
              {r.meta_mes > 0 ? <>Meta del mes <strong className="text-white">{money(r.meta_mes, 0)}</strong>{r.dia_mes > 0 && r.dia_mes < r.dias_mes && <> · día {r.dia_mes} de {r.dias_mes}, ritmo <strong className="text-white">{pctTxt(r.ritmo)}</strong> · proyección <strong className="text-white">{money(r.proyeccion, 0)}</strong></>}</> : <>Sin meta definida para este mes. <Link href="/resumen/configuracion" className="underline">Definir escalera</Link></>}
              {deltaVentas != null && <> · <span className={deltaVentas >= 0 ? "text-white" : "text-accent-soft"}>{deltaVentas >= 0 ? "+" : ""}{(deltaVentas * 100).toFixed(0)}% vs {nombreMes(mesAnterior(mes), true)}</span></>}
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5">
              {[
                { l: "Margen bruto", v: pctTxt(r.margen_bruto), ok: r.margen_bruto >= metaMB, meta: `meta ${pctTxt(metaMB)}` },
                { l: "Margen neto", v: pctTxt(r.margen_neto), ok: r.margen_neto >= metaMN, meta: `meta ${pctTxt(metaMN)}` },
                { l: "Pedidos", v: num(r.pedidos), ok: true, meta: `${num(r.unidades)} unidades` },
                { l: "Ticket promedio", v: money(r.ticket_promedio, 0), ok: true, meta: `${r.clientes_nuevos} clientes nuevos` },
              ].map((k) => (
                <div key={k.l} className="rounded-2xl bg-white/10 backdrop-blur px-4 py-3">
                  <p className="text-[11px] uppercase tracking-wider text-white/70">{k.l}</p>
                  <p className={`text-xl font-bold ${k.ok ? "" : "text-accent-soft"}`}>{k.v}</p>
                  <p className="text-[11px] text-white/60">{k.meta}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <div className="grid lg:grid-cols-3 gap-5 mb-5">
        <Card title="Canales contra meta" className="lg:col-span-2">
          {!r.por_canal.length ? <Empty>Sin ventas ni metas por canal este mes. <Link href="/resumen/configuracion" className="text-brand underline">Definir metas por canal</Link>.</Empty> : (
            <div className="space-y-4">{r.por_canal.map((c) => <BarraMeta key={c.key} label={c.label} valor={c.venta} meta={c.meta} formato={(n) => money(n, 0)} />)}</div>
          )}
        </Card>
        <Card title="Escalera de metas">
          {!proximos.length ? <Empty>Sin escalera. <Link href="/resumen/configuracion" className="text-brand underline">Definirla</Link>.</Empty> : (
            <ul className="space-y-2">{proximos.map((e) => { const m = String(e.mes).slice(0, 7); const es = m === mes; return (
              <li key={m} className={`flex justify-between items-center rounded-xl px-3 py-2 ${es ? "bg-brand text-white" : "bg-muted/60"}`}><span className="text-sm font-medium">{nombreMes(m)}</span><span className="font-bold">{money(e.monto, 0)}</span></li>
            ); })}</ul>
          )}
        </Card>
      </div>

      <div className="grid lg:grid-cols-2 gap-5 mb-5">
        <Card title="Marketing" actions={<span className="text-xs text-ink-soft">{money(mk.gasto_total, 0)} de {money(mk.presupuesto_total, 0)}</span>}>
          <div className="grid grid-cols-3 gap-3 mb-4">
            <div><p className="text-[11px] uppercase tracking-wider text-ink-soft">Costo / cliente nuevo</p><p className="text-xl font-bold text-brand">{money(mk.costo_por_cliente_nuevo, 0)}</p></div>
            <div><p className="text-[11px] uppercase tracking-wider text-ink-soft">ROAS</p><p className="text-xl font-bold text-brand">{mk.roas ? `${mk.roas.toFixed(1)}x` : "—"}</p></div>
            <div><p className="text-[11px] uppercase tracking-wider text-ink-soft">Recompra</p><p className="text-xl font-bold text-brand">{pctTxt(r.recompra_pct)}</p><p className="text-[11px] text-ink-soft">{r.clientes_recurrentes} de {r.clientes_nuevos + r.clientes_recurrentes} clientes</p></div>
          </div>
          {!mk.filas.length ? <Empty>Sin gasto ni presupuesto de marketing.</Empty> : <div className="space-y-3">{mk.filas.map((f) => <BarraMeta key={f.categoria} label={f.categoria} valor={f.gasto} meta={f.presupuesto} formato={(n) => money(n, 0)} />)}</div>}
        </Card>
        <Card title="Web" actions={web.ultima ? <span className="text-xs text-ink-soft">último dato {fecha(web.ultima)}</span> : null}>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
            {[["Visitas", num(web.visitas)], ["Conversión", `${web.conversion.toFixed(1)}%`], ["Carritos abandonados", num(web.carritos_abandonados)], ["Pedidos web", num(web.pedidos)]].map(([l, v]) => (
              <div key={l}><p className="text-[11px] uppercase tracking-wider text-ink-soft">{l}</p><p className="text-xl font-bold text-brand">{v}</p></div>
            ))}
          </div>
          <Panel title="Capturar datos web"><WebDiarioForm /></Panel>
        </Card>
      </div>

      <Card title="Productos" className="mb-5" padded={false} actions={<span className="text-xs text-ink-soft">costo real = último lote</span>}>
        <table>
          <thead><tr><th>Producto</th><th>Categoría</th><th className="text-right">Costo</th><th className="text-right">Precio web</th><th className="text-right">Margen web</th><th className="text-right">Precio Amazon</th><th className="text-right">Margen Amazon</th><th className="text-right">Inventario</th></tr></thead>
          <tbody>{(productos ?? []).map((p) => {
            const c = costo.get(p.id); const inv = stock.get(p.id) ?? 0;
            const pw = Number(p.precio_web ?? p.precio_lista), pa = Number(p.precio_amazon ?? 0);
            const mg = (precio: number) => c != null && precio > 0 ? (precio - c) / precio : null;
            const mw = mg(pw), ma = mg(pa);
            return (
              <tr key={p.id}>
                <td className="font-medium"><Link href={`/productos/${p.id}`} className="hover:text-brand">{p.nombre}</Link></td>
                <td><Badge>{p.categoria}</Badge></td>
                <td className="text-right">{c != null ? money(c) : <span className="text-ink-soft">sin lote</span>}</td>
                <td className="text-right">{money(pw)}</td>
                <td className={`text-right font-medium ${mw != null && mw < metaMB ? "text-accent" : "text-brand"}`}>{mw != null ? pctTxt(mw) : "—"}</td>
                <td className="text-right">{pa ? money(pa) : "—"}</td>
                <td className={`text-right font-medium ${ma != null && ma < metaMB ? "text-accent" : "text-brand"}`}>{ma != null ? pctTxt(ma) : "—"}</td>
                <td className="text-right">{num(inv)} {inv <= p.minimo && <Badge color="red">mínimo {p.minimo}</Badge>}</td>
              </tr>
            );
          })}</tbody>
        </table>
      </Card>

      <div className="grid lg:grid-cols-3 gap-5 mb-5">
        <Card title="Puntos de venta" className="lg:col-span-2" padded={false} actions={<span className="text-xs text-ink-soft"><strong className={activos.length >= metaPv ? "text-brand" : "text-ink"}>{activos.length}</strong> activos{metaPv ? ` · meta ${metaPv}` : ""}</span>}>
          {!topPv.length ? <Empty>Sin puntos de venta activos.</Empty> : (
            <table>
              <thead><tr><th>Tienda</th><th>Ciudad</th><th>Alta</th><th className="text-right">Ventas del mes</th></tr></thead>
              <tbody>{topPv.map((p) => <tr key={p.id}><td><Link href={`/puntos-venta/${p.id}`} className="font-medium hover:text-brand">{p.nombre}</Link></td><td className="text-ink-soft">{p.ciudad ?? "—"}</td><td className="text-ink-soft">{fecha(p.fecha_alta) || "—"}</td><td className="text-right font-medium">{p.venta ? money(p.venta, 0) : <span className="text-ink-soft">—</span>}</td></tr>)}</tbody>
            </table>
          )}
        </Card>
        <Card title="Tareas de la junta" padded={false} actions={<Link href="/consejo" className="text-xs text-brand hover:underline">Consejo</Link>}>
          {!compromisos?.length ? <Empty>Sin compromisos abiertos.</Empty> : (
            <ul>{compromisos.map((c) => (
              <li key={c.id} className="flex gap-2.5 px-4 py-2.5 border-b border-line/50 last:border-b-0">
                <ConfirmButton action={async () => { "use server"; return estadoCompromiso(c.id, "hecho"); }} confirmText="¿Marcar como cumplido?" variant="ghost" className="!p-0 w-5 h-5 rounded-full border-2 border-line hover:border-brand shrink-0 mt-0.5"> </ConfirmButton>
                <div className="min-w-0"><p className="text-sm">{c.descripcion}</p><p className="text-xs text-ink-soft">{[c.responsable_id ? perfiles.get(c.responsable_id) : null, c.area].filter(Boolean).join(" · ")}{c.fecha_limite && <> · <span className={c.fecha_limite < hoyStr ? "text-red-600 font-medium" : ""}>{fecha(c.fecha_limite)}</span></>}</p></div>
              </li>
            ))}</ul>
          )}
        </Card>
      </div>

      <div className="grid lg:grid-cols-2 gap-5">
        <Card title="Nota de la semana" actions={notaSemanal && <span className="text-xs text-ink-soft">{fecha(notaSemanal.fecha)} · {notaSemanal.autor_nombre}</span>}>
          {!notaSemanal ? <Empty>Sin notas todavía. La rutina de los lunes o cualquiera de los socios puede dejarlas aquí.</Empty> : (
            <div className="space-y-4">
              <p className="text-sm whitespace-pre-line leading-relaxed">{notaSemanal.texto}</p>
              {(notas ?? []).length > 1 && <Panel title="Notas anteriores"><ul className="space-y-3">{(notas ?? []).slice(1).map((n) => <li key={n.id} className="text-sm"><p className="text-xs text-ink-soft mb-0.5">{fecha(n.fecha)} · {n.autor_nombre} · {n.tipo} <ConfirmButton action={async () => { "use server"; return eliminarNota(n.id); }} confirmText="¿Eliminar nota?" variant="ghost" className="!px-1 !py-0 text-xs">×</ConfirmButton></p><p className="whitespace-pre-line">{n.texto}</p></li>)}</ul></Panel>}
            </div>
          )}
        </Card>
        <Card title="Agregar nota"><NotaForm /></Card>
      </div>
    </>
  );
}
