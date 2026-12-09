import { z } from "zod";
import { createMcpHandler } from "mcp-handler";
import { disponibilidadAlmacen } from "@/lib/inventario";
import { conResumen } from "@/lib/resumenes";
import type { SupabaseClient } from "@supabase/supabase-js";
import { empresa } from "@/lib/empresa";
import { resumenDelMes, marketingDelMes, webDelMes, CANALES_META } from "@/lib/dashboard";
import { kpisDelMes, nombreMes } from "@/lib/consejo";
import { sugerirDespacho, asignacionesDe } from "@/lib/fifo";
import { mesActual } from "@/lib/utils";
import { sincronizarShopify, publicarInventarioShopify, shopifyConfigurado, analizarShopify } from "@/lib/shopify";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SB = SupabaseClient<any, string, string, any, any>;

export type Contexto = { supabase: SB; publico: SB; userId: string; userNombre: string };

const ok = (data: unknown) => ({ content: [{ type: "text" as const, text: typeof data === "string" ? data : JSON.stringify(data, null, 2) }] });
const fail = (msg: string) => ({ content: [{ type: "text" as const, text: `Error: ${msg}` }], isError: true });
const mesSchema = z.string().regex(/^\d{4}-\d{2}$/, "Formato YYYY-MM").optional().describe("Mes en formato YYYY-MM; por defecto el mes actual");

async function productoPorSku(sb: SB, sku: string) {
  const { data } = await sb.from("productos").select("id, nombre, sku, precio_lista, precio_web, precio_amazon").or(`sku.ilike.${sku},nombre.ilike.${sku},shopify_sku.ilike.${sku},amazon_sku.ilike.${sku}`).limit(1).maybeSingle();
  return data;
}
async function productoSinDesglose(sb: SB) {
  const { data } = await sb.from("productos").select("id").eq("sku", "SIN-DESGLOSE").maybeSingle();
  if (data) return data.id;
  const { data: n } = await sb.from("productos").insert({ sku: "SIN-DESGLOSE", nombre: "Venta sin desglose", categoria: "otro", precio_lista: 0, activo: false }).select("id").single();
  return n!.id;
}
async function perfilPorNombre(publico: SB, texto?: string) {
  if (!texto) return null;
  const { data: miembros } = await publico.from("membresias").select("user_id, perfiles(id, nombre, email)").eq("empresa", empresa.slug);
  const t = texto.toLowerCase();
  const m = (miembros ?? []).find((x) => { const p = x.perfiles as unknown as { nombre: string | null; email: string } | null; return p && ((p.nombre ?? "").toLowerCase().includes(t) || p.email.toLowerCase().includes(t)); });
  return m?.user_id ?? null;
}

/** Crea el servidor MCP de la empresa para un usuario ya validado. */
export function crearHandlerMcp(ctx: Contexto) {
  const { supabase: sb, publico } = ctx;
  return createMcpHandler((server) => {
    // ---------- Lectura ----------
    server.registerTool("get_resumen", {
      title: "Resumen del mes contra metas",
      description: `KPIs de ${empresa.nombre} de un mes: ventas netas vs meta, avance, ritmo, márgenes, canales vs meta, pedidos, ticket, clientes nuevos, recompra, marketing vs presupuesto, web. Úsalo como primer paso de cualquier análisis.`,
      inputSchema: z.object({ mes: mesSchema }),
    }, async ({ mes }) => {
      const m = mes ?? mesActual();
      const r = await resumenDelMes(sb, m);
      const [mk, web, k] = await Promise.all([marketingDelMes(sb, m, r.clientes_nuevos, r.ventas_netas), webDelMes(sb, m), kpisDelMes(sb, m)]);
      return ok({ empresa: empresa.nombre, mes: nombreMes(m), resumen: r, marketing: mk, web, operacion: { tiendas_activas: k.tiendas_activas, visitas_a_tiendas: k.visitas, saldo_por_cobrar: k.saldo_por_cobrar } });
    });

    server.registerTool("get_metas", {
      title: "Metas", description: "Escalera de metas mensuales (total y por canal), metas de indicadores y presupuestos.",
      inputSchema: z.object({ anio: z.number().int().optional().describe("Año; por defecto todos") }),
    }, async ({ anio }) => {
      let q = sb.from("metas_mensuales").select("mes, canal, monto").order("mes");
      if (anio) q = q.gte("mes", `${anio}-01-01`).lte("mes", `${anio}-12-31`);
      const [{ data: metas }, { data: ind }, { data: pres }] = await Promise.all([q, sb.from("metas_indicadores").select("*"), sb.from("presupuestos").select("tipo, categoria, monto_mensual, por_cliente_nuevo, nota")]);
      return ok({ metas_mensuales: metas, indicadores: ind, presupuestos: pres, canales_validos: ["total", ...CANALES_META.map((c) => c.key)] });
    });

    server.registerTool("get_productos", {
      title: "Productos", description: "Catálogo con costo real (último lote), precios por canal, inventario en almacén, comprometido en pedidos pendientes y disponible.",
      inputSchema: z.object({}),
    }, async () => {
      const [{ data: productos }, { data: lotes }, disp] = await Promise.all([
        sb.from("productos").select("id, sku, nombre, categoria, precio_lista, precio_web, precio_amazon, minimo, activo").order("nombre"),
        sb.from("lotes").select("producto_id, costo_unitario, fecha_produccion").neq("estado", "borrador").order("fecha_produccion", { ascending: false }),
        disponibilidadAlmacen(sb),
      ]);
      const costo = new Map<string, number>(); for (const l of lotes ?? []) if (!costo.has(l.producto_id)) costo.set(l.producto_id, Number(l.costo_unitario));
      return ok((productos ?? []).map((p) => {
        const d = disp.get(p.id) ?? { almacen: 0, comprometido: 0, disponible: 0 };
        return { ...p, costo_real: costo.get(p.id) ?? null, inventario_almacen: d.almacen, comprometido: d.comprometido, disponible: d.disponible, alerta_minimo: d.disponible <= p.minimo };
      }));
    });

    server.registerTool("get_puntos_venta", {
      title: "Puntos de venta", description: "Lista de tiendas con ciudad, ruta, modalidad, última visita, saldo pendiente y ventas.",
      inputSchema: z.object({ buscar: z.string().optional().describe("Texto para filtrar por nombre o ciudad"), solo_activos: z.boolean().default(true) }),
    }, async ({ buscar, solo_activos }) => {
      let q = sb.from("puntos_venta").select("id, nombre, ciudad, modalidad, activo, fecha_alta, telefono, contacto, rutas(nombre)").order("nombre").limit(500);
      if (solo_activos) q = q.eq("activo", true);
      if (buscar) q = q.or(`nombre.ilike.%${buscar}%,ciudad.ilike.%${buscar}%`);
      const { data, error } = await q;
      return error ? fail(error.message) : ok(await conResumen(sb, data, "puntos_venta_resumen", "pedidos, total_vendido, saldo_pendiente, ultimo_pedido, ultima_visita, inventario"));
    });

    server.registerTool("get_tareas", {
      title: "Tareas y compromisos de junta", description: "Compromisos de consejo (pendientes por defecto) con responsable y fecha límite.",
      inputSchema: z.object({ estado: z.enum(["pendiente", "hecho", "cancelado", "todos"]).default("pendiente") }),
    }, async ({ estado }) => {
      let q = sb.from("compromisos").select("id, descripcion, area, responsable_id, fecha_limite, estado, completado_en, creado_en").order("fecha_limite", { ascending: true, nullsFirst: false }).limit(200);
      if (estado !== "todos") q = q.eq("estado", estado);
      const { data } = await q;
      const { data: miembros } = await publico.from("membresias").select("user_id, perfiles(nombre, email)").eq("empresa", empresa.slug);
      const nombre = new Map((miembros ?? []).map((m) => { const p = m.perfiles as unknown as { nombre: string | null; email: string } | null; return [m.user_id, p?.nombre || p?.email?.split("@")[0]]; }));
      return ok((data ?? []).map((t) => ({ ...t, responsable: t.responsable_id ? nombre.get(t.responsable_id) ?? null : null })));
    });

    server.registerTool("get_notas", {
      title: "Notas semanales", description: "Últimas notas del dashboard (hallazgos y acciones).",
      inputSchema: z.object({ limite: z.number().int().min(1).max(50).default(5) }),
    }, async ({ limite }) => ok((await sb.from("notas").select("fecha, autor_nombre, tipo, texto").order("fecha", { ascending: false }).limit(limite)).data));

    server.registerTool("sincronizar_shopify", {
      title: "Sincronizar Shopify",
      description: "Trae de Shopify los pedidos creados o actualizados en el periodo, despacha los ya enviados, actualiza métricas web y publica el inventario disponible. Devuelve el resumen y los avisos.",
      inputSchema: z.object({ dias: z.union([z.literal(7), z.literal(15), z.literal(30)]).default(7) }),
    }, async ({ dias }) => {
      if (!shopifyConfigurado()) return fail("Shopify no está configurado en esta empresa.");
      try { const r = await sincronizarShopify(dias); return ok({ resumen: r.resumen, avisos: r.errores }); } catch (e) { return fail(e instanceof Error ? e.message : "Error al sincronizar"); }
    });

    server.registerTool("analizar_shopify", {
      title: "Analizar historial de Shopify",
      description: "Solo lectura: lee directo de Shopify los pedidos entre dos fechas y regresa ventas por mes, productos, día de la semana, origen, cupones y recompra. No guarda nada.",
      inputSchema: z.object({ desde: z.string().describe("YYYY-MM-DD"), hasta: z.string().describe("YYYY-MM-DD") }),
    }, async ({ desde, hasta }) => {
      if (!shopifyConfigurado()) return fail("Shopify no está configurado en esta empresa.");
      try { return ok(await analizarShopify(desde, hasta)); } catch (e) { return fail(e instanceof Error ? e.message : "Error al leer Shopify"); }
    });

    server.registerTool("publicar_inventario_shopify", {
      title: "Publicar inventario en Shopify",
      description: "Publica en Shopify el disponible de la app (almacén menos comprometido) de los productos con lotes registrados, y cuántos paquetes se pueden armar.",
      inputSchema: z.object({}),
    }, async () => {
      if (!shopifyConfigurado()) return fail("Shopify no está configurado en esta empresa.");
      return ok(await publicarInventarioShopify());
    });

    server.registerTool("get_pedidos", {
      title: "Pedidos", description: "Pedidos de un periodo con canal, cliente, total, estado y pago.",
      inputSchema: z.object({ desde: z.string().describe("YYYY-MM-DD"), hasta: z.string().describe("YYYY-MM-DD"), canal: z.string().optional() }),
    }, async ({ desde, hasta, canal }) => {
      let q = sb.from("pedidos").select("id, fecha, canal, ref_externa, cliente_nombre, estado, pago_estado, descuento, envio_cobrado, pedido_lineas(cantidad, precio_unitario, productos(nombre))").gte("fecha", desde).lte("fecha", hasta).order("fecha", { ascending: false }).limit(500);
      if (canal) q = q.eq("canal", canal);
      const { data } = await q;
      return ok((data ?? []).map((p) => { const ls = p.pedido_lineas as unknown as { cantidad: number; precio_unitario: number; productos: { nombre: string } | null }[]; return { ...p, total: ls.reduce((s, l) => s + l.cantidad * Number(l.precio_unitario), 0) - Number(p.descuento) + Number(p.envio_cobrado), lineas: ls.map((l) => `${l.productos?.nombre} x${l.cantidad} @ ${l.precio_unitario}`), pedido_lineas: undefined }; }));
    });

    // ---------- Escritura ----------
    server.registerTool("set_meta", {
      title: "Definir meta mensual", description: "Crea o actualiza la meta de un mes. canal 'total' es la meta del mes; también acepta amazon, punto_venta, shopify, evento, directa, polvo.",
      inputSchema: z.object({ mes: z.string().regex(/^\d{4}-\d{2}$/), canal: z.string().default("total"), monto: z.number().nonnegative() }),
    }, async ({ mes, canal, monto }) => {
      const { error } = await sb.from("metas_mensuales").upsert({ mes: `${mes}-01`, canal, monto }, { onConflict: "mes,canal" });
      return error ? fail(error.message) : ok(`Meta ${canal} de ${nombreMes(mes)} = ${monto}`);
    });

    server.registerTool("registrar_ventas", {
      title: "Registrar ventas", description: "Registra una venta o un consolidado (p. ej. Amazon del mes) como pedido. Si das líneas por producto se usan; si no, se crea una sola línea «sin desglose». Despacha del inventario (FIFO) cuando hay existencias.",
      inputSchema: z.object({
        canal: z.enum(["shopify", "amazon", "directa", "punto_venta", "evento"]),
        fecha: z.string().describe("YYYY-MM-DD; para consolidados usa el último día del periodo"),
        monto: z.number().nonnegative().describe("Total vendido (sin envío)"),
        unidades: z.number().int().nonnegative().default(0),
        lineas: z.array(z.object({ sku: z.string().describe("SKU o nombre del producto"), unidades: z.number().int().positive(), precio_unitario: z.number().nonnegative().optional() })).optional(),
        punto_venta: z.string().optional().describe("Nombre de la tienda (canal punto_venta)"),
        cliente: z.string().optional().describe("Nombre del cliente (canal directa)"),
        referencia: z.string().optional(), pagado: z.boolean().default(true), despachar: z.boolean().default(true), nota: z.string().optional(),
      }),
    }, async (a) => {
      let punto_venta_id: string | null = null, ubicacion_id: string | null = null, cliente_nombre = a.cliente ?? null;
      if (a.canal === "punto_venta") {
        if (!a.punto_venta) return fail("Indica punto_venta.");
        const { data: pv } = await sb.from("puntos_venta").select("id, nombre, modalidad, ubicacion_id").ilike("nombre", `%${a.punto_venta}%`).limit(1).maybeSingle();
        if (!pv) return fail(`No encontré la tienda «${a.punto_venta}».`);
        punto_venta_id = pv.id; ubicacion_id = pv.modalidad === "consignacion" ? pv.ubicacion_id : null; cliente_nombre = pv.nombre;
      }
      const lineas: { producto_id: string; cantidad: number; precio_unitario: number }[] = [];
      if (a.lineas?.length) {
        for (const l of a.lineas) {
          const p = await productoPorSku(sb, l.sku);
          if (!p) return fail(`Producto «${l.sku}» no existe.`);
          const precio = l.precio_unitario ?? (a.canal === "amazon" ? Number(p.precio_amazon ?? p.precio_lista) : a.canal === "shopify" ? Number(p.precio_web ?? p.precio_lista) : Number(p.precio_lista));
          lineas.push({ producto_id: p.id, cantidad: l.unidades, precio_unitario: precio });
        }
      } else {
        const u = Math.max(1, a.unidades || 1);
        lineas.push({ producto_id: await productoSinDesglose(sb), cantidad: u, precio_unitario: Math.round((a.monto / u) * 100) / 100 });
      }
      const { data: ped, error } = await sb.from("pedidos").insert({ canal: a.canal, fecha: a.fecha, ref_externa: a.referencia ?? null, cliente_nombre, punto_venta_id, ubicacion_id, pago_estado: a.pagado ? "pagado" : "pendiente", notas: a.nota ?? `Registrado por ${ctx.userNombre} vía Claude` }).select("id").single();
      if (error) return fail(error.message);
      const { error: e2 } = await sb.from("pedido_lineas").insert(lineas.map((l) => ({ ...l, pedido_id: ped.id })));
      if (e2) { await sb.from("pedidos").delete().eq("id", ped.id); return fail(e2.message); }
      let despacho = "pendiente de despacho";
      if (a.despachar && a.lineas?.length) {
        const { data: pl } = await sb.from("pedido_lineas").select("id, producto_id, cantidad").eq("pedido_id", ped.id);
        const sug = await sugerirDespacho(sb, pl ?? [], ubicacion_id);
        const asig = asignacionesDe(sug);
        if (asig) { const { error: e3 } = await sb.rpc("despachar_pedido", { p_pedido: ped.id, p_asignaciones: asig }); despacho = e3 ? `no despachado: ${e3.message}` : "despachado (inventario descontado)"; }
        else despacho = "no despachado: sin existencias suficientes";
      }
      return ok({ pedido_id: ped.id, total: lineas.reduce((s, l) => s + l.cantidad * l.precio_unitario, 0), despacho });
    });

    server.registerTool("registrar_costo", {
      title: "Registrar costo de producción (lote)", description: "Crea un lote de producción con su desglose de costos y lo da de alta en almacén. El costo por bolsa resultante se usa en márgenes.",
      inputSchema: z.object({ sku: z.string(), fecha: z.string().describe("YYYY-MM-DD"), bolsas: z.number().int().positive(), costos: z.record(z.string(), z.number().nonnegative()).describe("{ fruta: 1200, polvo: 300, empaque: 400, etiqueta: 100, otros: 50 }"), codigo: z.string().optional(), caducidad: z.string().optional(), en_almacen: z.boolean().default(true) }),
    }, async (a) => {
      const p = await productoPorSku(sb, a.sku);
      if (!p) return fail(`Producto «${a.sku}» no existe.`);
      const codigo = a.codigo ?? `L-${a.fecha.replace(/-/g, "")}-${p.sku}`;
      const { data: lote, error } = await sb.from("lotes").insert({ codigo, producto_id: p.id, fecha_produccion: a.fecha, fecha_caducidad: a.caducidad ?? null, bolsas_finales: a.bolsas, notas: `Registrado por ${ctx.userNombre} vía Claude` }).select("id").single();
      if (error) return fail(error.message);
      const costos = Object.entries(a.costos).filter(([, m]) => m > 0).map(([concepto, monto]) => ({ lote_id: lote.id, concepto: concepto[0].toUpperCase() + concepto.slice(1), monto }));
      if (costos.length) await sb.from("lote_costos").insert(costos);
      if (a.en_almacen) { const { error: e } = await sb.rpc("recibir_lote", { p_lote: lote.id }); if (e) return fail(`Lote creado pero no entró a inventario: ${e.message}`); }
      const { data: l } = await sb.from("lotes").select("costo_total, costo_unitario").eq("id", lote.id).single();
      return ok({ lote_id: lote.id, codigo, costo_total: l?.costo_total, costo_por_bolsa: l?.costo_unitario });
    });

    server.registerTool("registrar_gasto", {
      title: "Registrar gasto", description: "Gasto operativo. categoria y subcategoria por nombre (las de Gastos → Categorías; si no existe la categoría se crea). El proveedor se liga si ya existe.",
      inputSchema: z.object({ fecha: z.string(), categoria: z.string(), subcategoria: z.string().optional(), monto: z.number().positive(), proveedor: z.string().optional(), metodo_pago: z.string().optional(), nota: z.string().optional() }),
    }, async (a) => {
      // Liga categoría, subcategoría y proveedor por nombre (sin la migración 0014 se guarda solo el texto)
      let categoria_id: string | null = null, subcategoria_id: string | null = null, proveedor_id: string | null = null;
      const { data: cat, error: eCat } = await sb.from("gasto_categorias").select("id, nombre").is("padre_id", null).ilike("nombre", a.categoria).maybeSingle();
      if (!eCat) {
        categoria_id = cat?.id ?? (await sb.from("gasto_categorias").insert({ nombre: a.categoria, orden: 50 }).select("id").single()).data?.id ?? null;
        if (categoria_id && a.subcategoria) subcategoria_id = (await sb.from("gasto_categorias").select("id").eq("padre_id", categoria_id).ilike("nombre", a.subcategoria).maybeSingle()).data?.id ?? null;
        if (a.proveedor) proveedor_id = (await sb.from("proveedores").select("id").ilike("nombre", a.proveedor).maybeSingle()).data?.id ?? null;
      }
      const fila = { fecha: a.fecha, categoria: cat?.nombre ?? a.categoria, monto: a.monto, proveedor: a.proveedor ?? null, nota: a.nota ?? null,
        ...(eCat ? {} : { categoria_id, subcategoria_id, proveedor_id, metodo_pago: a.metodo_pago ?? null }) };
      const { error } = await sb.from("gastos").insert(fila);
      return error ? fail(error.message) : ok("Gasto registrado.");
    });

    server.registerTool("registrar_marketing", {
      title: "Registrar inversión en marketing", description: "Gasto de pauta por canal (Meta, Google, TikTok, Amazon Ads, Community manager, Influencers…) en un periodo.",
      inputSchema: z.object({ canal: z.string(), desde: z.string(), hasta: z.string(), monto: z.number().positive(), campana: z.string().optional(), nota: z.string().optional() }),
    }, async (a) => { const { error } = await sb.from("gastos_marketing").insert({ canal: a.canal, fecha_inicio: a.desde, fecha_fin: a.hasta, monto: a.monto, campana: a.campana ?? null, nota: a.nota ?? null }); return error ? fail(error.message) : ok("Inversión registrada."); });

    server.registerTool("registrar_web", {
      title: "Registrar métricas web", description: "Visitas, conversión (%), carritos abandonados, pedidos y ventas de la tienda en línea para una fecha (o un periodo resumido en una fecha).",
      inputSchema: z.object({ fecha: z.string(), visitas: z.number().int().optional(), conversion: z.number().optional(), carritos_abandonados: z.number().int().optional(), pedidos: z.number().int().optional(), ventas: z.number().optional() }),
    }, async (a) => { const { error } = await sb.from("web_diario").upsert({ ...a, fuente: "manual", actualizado_en: new Date().toISOString() }, { onConflict: "fecha" }); return error ? fail(error.message) : ok("Métricas web guardadas."); });

    server.registerTool("upsert_punto_venta", {
      title: "Crear o actualizar punto de venta", description: "Da de alta una tienda o actualiza sus datos por nombre.",
      inputSchema: z.object({ nombre: z.string(), ciudad: z.string().optional(), modalidad: z.enum(["consignacion", "directa"]).optional(), contacto: z.string().optional(), telefono: z.string().optional(), direccion: z.string().optional(), ruta: z.string().optional(), activo: z.boolean().optional(), notas: z.string().optional() }),
    }, async (a) => {
      const { data: ex } = await sb.from("puntos_venta").select("id").ilike("nombre", a.nombre).maybeSingle();
      let ruta_id: string | null | undefined;
      if (a.ruta) { const { data: r } = await sb.from("rutas").select("id").ilike("nombre", a.ruta).maybeSingle(); ruta_id = r?.id ?? null; if (!ruta_id) return fail(`La ruta «${a.ruta}» no existe.`); }
      if (ex) {
        const patch: Record<string, unknown> = {}; for (const k of ["ciudad", "contacto", "telefono", "direccion", "activo", "notas"] as const) if (a[k] !== undefined) patch[k] = a[k]; if (ruta_id !== undefined) patch.ruta_id = ruta_id;
        const { error } = await sb.from("puntos_venta").update(patch).eq("id", ex.id); return error ? fail(error.message) : ok({ id: ex.id, accion: "actualizado" });
      }
      const { data: id, error } = await sb.rpc("crear_punto_venta", { p_datos: { nombre: a.nombre, modalidad: a.modalidad ?? "consignacion", contacto: a.contacto, telefono: a.telefono, direccion: a.direccion, ruta_id: ruta_id ?? null, notas: a.notas } });
      if (error) return fail(error.message);
      await sb.from("puntos_venta").update({ ciudad: a.ciudad ?? null, fecha_alta: new Date().toISOString().slice(0, 10) }).eq("id", id);
      return ok({ id, accion: "creado" });
    });

    server.registerTool("crear_tarea", {
      title: "Crear compromiso de junta", description: "Agrega un compromiso al consejo con responsable (nombre o correo) y fecha límite.",
      inputSchema: z.object({ descripcion: z.string(), responsable: z.string().optional(), fecha_limite: z.string().optional(), area: z.string().optional() }),
    }, async (a) => {
      const responsable_id = await perfilPorNombre(publico, a.responsable);
      const { data, error } = await sb.from("compromisos").insert({ descripcion: a.descripcion, responsable_id, fecha_limite: a.fecha_limite ?? null, area: a.area ?? null }).select("id").single();
      return error ? fail(error.message) : ok({ id: data.id, responsable_asignado: !!responsable_id });
    });

    server.registerTool("actualizar_tarea", {
      title: "Actualizar compromiso", description: "Marca un compromiso como hecho, pendiente o cancelado, por id o por texto.",
      inputSchema: z.object({ id: z.string().optional(), buscar: z.string().optional().describe("Parte del texto si no tienes el id"), estado: z.enum(["pendiente", "hecho", "cancelado"]), nota: z.string().optional() }),
    }, async (a) => {
      let id = a.id;
      if (!id && a.buscar) { const { data } = await sb.from("compromisos").select("id").ilike("descripcion", `%${a.buscar}%`).eq("estado", "pendiente").limit(1).maybeSingle(); id = data?.id; }
      if (!id) return fail("No encontré el compromiso.");
      const { error } = await sb.from("compromisos").update({ estado: a.estado, completado_en: a.estado === "hecho" ? new Date().toISOString() : null, nota_cierre: a.nota ?? null }).eq("id", id);
      return error ? fail(error.message) : ok(`Compromiso ${a.estado}.`);
    });

    server.registerTool("agregar_nota", {
      title: "Agregar nota al dashboard", description: "Guarda la nota semanal (hallazgos y acciones) o una nota general. Aparece en el dashboard que se revisa en la junta.",
      inputSchema: z.object({ texto: z.string(), tipo: z.enum(["semanal", "junta", "general"]).default("semanal"), fecha: z.string().optional() }),
    }, async (a) => { const { error } = await sb.from("notas").insert({ texto: a.texto, tipo: a.tipo, fecha: a.fecha ?? new Date().toISOString().slice(0, 10), autor_id: ctx.userId, autor_nombre: `Claude (${ctx.userNombre})` }); return error ? fail(error.message) : ok("Nota guardada."); });
  }, { serverInfo: { name: `${empresa.nombre} Admin`, version: "1.0.0" } });
}
