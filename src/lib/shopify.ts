import { createAdminClient } from "@/lib/supabase/admin";
import { sugerirDespacho, asignacionesDe } from "@/lib/fifo";
import { disponibilidadAlmacen } from "@/lib/inventario";
import { escrituraShopifyActiva, AVISO_PRUEBAS } from "@/lib/ajustes";

const API = "2026-10";

function tienda() {
  const shop = (process.env.SHOPIFY_SHOP ?? "").trim().replace(/^https?:\/\//, "").replace(/\/+$/, "");
  if (!shop) throw new Error("Falta SHOPIFY_SHOP (tutienda.myshopify.com).");
  return shop;
}

// Token de acceso: fijo (apps antiguas, shpat_...) o temporal vía client credentials (apps del Dev Dashboard, dura 24 h).
let cacheToken: { valor: string; expira: number } | null = null;
async function tokenAcceso(shop: string): Promise<string> {
  const fijo = (process.env.SHOPIFY_ADMIN_TOKEN ?? "").trim();
  if (fijo) return fijo;
  const id = (process.env.SHOPIFY_CLIENT_ID ?? "").trim(), secreto = (process.env.SHOPIFY_CLIENT_SECRET ?? "").trim();
  if (!id || !secreto) throw new Error("Faltan credenciales de Shopify: SHOPIFY_ADMIN_TOKEN, o bien SHOPIFY_CLIENT_ID y SHOPIFY_CLIENT_SECRET.");
  if (cacheToken && cacheToken.expira > Date.now() + 60_000) return cacheToken.valor;
  const res = await fetch(`https://${shop}/admin/oauth/access_token`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ client_id: id, client_secret: secreto, grant_type: "client_credentials" }),
  });
  if (!res.ok) throw new Error(`Shopify no entregó token (${res.status}): ${(await res.text()).slice(0, 200)}. Revisa que la app esté instalada en la tienda y las credenciales sean correctas.`);
  const json = (await res.json()) as { access_token: string; expires_in?: number };
  cacheToken = { valor: json.access_token, expira: Date.now() + (json.expires_in ?? 86_000) * 1000 };
  return cacheToken.valor;
}

async function gql<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  try { return await gqlUnaVez<T>(query, variables); } catch (e) {
    // Tras cambiar permisos de la app, el token en memoria puede ser viejo: se pide otro y se reintenta.
    if (cacheToken && e instanceof Error && /access denied|403|scope/i.test(e.message)) { cacheToken = null; return gqlUnaVez<T>(query, variables); }
    throw e;
  }
}

async function gqlUnaVez<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const shop = tienda(), token = await tokenAcceso(shop);
  const res = await fetch(`https://${shop}/admin/api/${API}/graphql.json`, { method: "POST", headers: { "content-type": "application/json", "X-Shopify-Access-Token": token }, body: JSON.stringify({ query, variables }) });
  if (!res.ok) throw new Error(`Shopify respondió ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const json = await res.json();
  if (json.errors?.length) throw new Error(`Shopify: ${json.errors.map((e: { message: string }) => e.message).join("; ")}`);
  return json.data as T;
}

type Orden = {
  id: string; name: string; createdAt: string; displayFinancialStatus: string; displayFulfillmentStatus: string; cancelledAt: string | null;
  customer?: { email: string | null; displayName: string | null; phone: string | null } | null;
  currentSubtotalPriceSet: { shopMoney: { amount: string } };
  currentTotalDiscountsSet: { shopMoney: { amount: string } };
  totalShippingPriceSet: { shopMoney: { amount: string } };
  lineItems: { nodes: { sku: string | null; title: string; quantity: number; originalUnitPriceSet: { shopMoney: { amount: string } }; variant: { sku: string | null } | null }[] };
};

/** Sincroniza pedidos y métricas de Shopify hacia la base de la empresa. Si falla, lo deja en la bitácora. */
export async function sincronizarShopify(dias = 7) {
  try {
    return await sincronizar(dias);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Error al sincronizar";
    try { await createAdminClient().from("sync_log").insert({ fuente: "shopify", resultado: "Falló la sincronización", detalle: { errores: [msg] } }); } catch { /* sin bitácora */ }
    throw e;
  }
}

export type Paquete = { nombre: string; componentes: { producto_id: string; cantidad: number }[] };

/** Paquetes por SKU de Shopify. Sin composición fija, se reparten parejo entre las frutas activas. */
export async function cargarPaquetes(sb: ReturnType<typeof createAdminClient>) {
  const mapa = new Map<string, Paquete>();
  const { data: paqs, error } = await sb.from("paquetes").select("nombre, shopify_sku, piezas, activo, paquete_componentes(producto_id, cantidad)").eq("activo", true);
  if (error) return mapa; // migración 0010 aún no aplicada
  const { data: frutas } = await sb.from("productos").select("id").eq("activo", true).eq("categoria", "fruta").order("nombre");
  for (const p of paqs ?? []) {
    let componentes = (p.paquete_componentes ?? []) as { producto_id: string; cantidad: number }[];
    if (!componentes.length) componentes = repartirParejo(p.piezas, (frutas ?? []).map((f) => f.id));
    mapa.set(p.shopify_sku.trim().toLowerCase(), { nombre: p.nombre, componentes });
  }
  return mapa;
}

export function repartirParejo(piezas: number, productos: string[]) {
  if (!productos.length) return [];
  const base = Math.floor(piezas / productos.length), resto = piezas % productos.length;
  return productos.map((producto_id, i) => ({ producto_id, cantidad: base + (i < resto ? 1 : 0) })).filter((c) => c.cantidad > 0);
}

const CAMPOS_CLIENTE = "customer { email displayName phone }";

async function sincronizar(dias: number) {
  const sb = createAdminClient();
  // Despacha un pedido del almacén por FIFO; devuelve el error o null.
  const despachar = async (pedidoId: string): Promise<string | null> => {
    const { data: pl } = await sb.from("pedido_lineas").select("id, producto_id, cantidad").eq("pedido_id", pedidoId);
    const asig = asignacionesDe(await sugerirDespacho(sb, pl ?? [], null));
    if (!asig) return "enviado en Shopify pero sin inventario suficiente para despachar (queda comprometido)";
    const { error } = await sb.rpc("despachar_pedido", { p_pedido: pedidoId, p_asignaciones: asig });
    return error ? error.message : null;
  };
  const publico = createAdminClient("public");
  void publico;
  const errores: string[] = [];
  const hoy0 = new Date(); hoy0.setUTCHours(0, 0, 0, 0);
  const desde = new Date(hoy0.getTime() - dias * 86400000).toISOString(); // desde el inicio del día, para no dejar días a medias

  // Productos por SKU
  const { data: productos } = await sb.from("productos").select("id, sku, shopify_sku, precio_web, precio_lista");
  const porSku = new Map<string, { id: string }>();
  for (const p of productos ?? []) { if (p.shopify_sku) porSku.set(p.shopify_sku.trim().toLowerCase(), p); porSku.set(p.sku.trim().toLowerCase(), p); }
  const paquetes = await cargarPaquetes(sb);

  // Pedidos
  let cursor: string | null = null, nuevos = 0, existentes = 0, despachados = 0;
  const porDia = new Map<string, { pedidos: number; ventas: number }>();
  // Apps nuevas sin aprobación de «datos protegidos de clientes» no pueden leer al cliente: se sigue sin él.
  let conCliente = true;
  type Pagina = { orders: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: Orden[] } };
  const pedirPagina = async (after: string | null): Promise<Pagina> => {
    const consulta = (cliente: boolean) => gql<Pagina>(`
      query($q: String!, $after: String) { orders(first: 50, query: $q, after: $after, sortKey: CREATED_AT) {
        pageInfo { hasNextPage endCursor }
        nodes { id name createdAt displayFinancialStatus displayFulfillmentStatus cancelledAt
          ${cliente ? CAMPOS_CLIENTE : ""}
          currentSubtotalPriceSet { shopMoney { amount } } currentTotalDiscountsSet { shopMoney { amount } } totalShippingPriceSet { shopMoney { amount } }
          lineItems(first: 50) { nodes { sku title quantity originalUnitPriceSet { shopMoney { amount } } variant { sku } } } } } }`,
      { q: `updated_at:>='${desde}'`, after });
    if (!conCliente) return consulta(false);
    try { return await consulta(true); } catch (e) {
      if (!(e instanceof Error) || !/customer|protected|access denied/i.test(e.message)) throw e;
      conCliente = false;
      errores.push("Shopify no autorizó leer datos de clientes: los pedidos entran sin cliente. Actívalo en dev.shopify.com → app → Datos protegidos de clientes.");
      return consulta(false);
    }
  };
  do {
    const data = await pedirPagina(cursor);
    for (const o of data.orders.nodes) {
      const fecha = o.createdAt.slice(0, 10);
      if (!o.cancelledAt && o.createdAt >= desde) { const d = porDia.get(fecha) ?? { pedidos: 0, ventas: 0 }; d.pedidos++; d.ventas += Number(o.currentSubtotalPriceSet.shopMoney.amount) - Number(o.currentTotalDiscountsSet.shopMoney.amount); porDia.set(fecha, d); }
      const { data: ya } = await sb.from("pedidos").select("id, estado").eq("canal", "shopify").eq("ref_externa", o.name).maybeSingle();
      if (ya) {
        existentes++;
        if (o.cancelledAt && ya.estado !== "cancelado") await sb.rpc("cancelar_pedido", { p_pedido: ya.id });
        else if (!o.cancelledAt && ya.estado === "pendiente" && o.displayFulfillmentStatus === "FULFILLED") {
          const e = await despachar(ya.id);
          if (e) errores.push(`${o.name}: ${e}`); else despachados++;
        }
        continue;
      }
      if (o.cancelledAt) continue;
      // Cliente
      let cliente_id: string | null = null;
      const email = o.customer?.email?.toLowerCase() ?? null;
      if (email) {
        const { data: c } = await sb.from("clientes").select("id").ilike("email", email).maybeSingle();
        if (c) cliente_id = c.id;
        else { const { data: n } = await sb.from("clientes").insert({ nombre: o.customer?.displayName || email, email, telefono: o.customer?.phone ?? null, canal_origen: "shopify" }).select("id").single(); cliente_id = n?.id ?? null; }
      }
      const porProducto = new Map<string, { cantidad: number; importe: number }>();
      const sumar = (producto_id: string, cantidad: number, importe: number) => {
        const l = porProducto.get(producto_id) ?? { cantidad: 0, importe: 0 };
        l.cantidad += cantidad; l.importe += importe; porProducto.set(producto_id, l);
      };
      for (const li of o.lineItems.nodes) {
        const skuOriginal = li.variant?.sku ?? li.sku ?? "";
        const sku = skuOriginal.trim().toLowerCase();
        const importe = Number(li.originalUnitPriceSet.shopMoney.amount) * li.quantity;
        const paquete = sku ? paquetes.get(sku) : undefined;
        if (paquete) {
          const piezas = paquete.componentes.reduce((a, c) => a + c.cantidad, 0) * li.quantity;
          if (!piezas) { errores.push(`${o.name}: el paquete «${paquete.nombre}» no tiene productos activos para repartir`); continue; }
          for (const c of paquete.componentes) sumar(c.producto_id, c.cantidad * li.quantity, importe * (c.cantidad * li.quantity) / piezas);
          continue;
        }
        const p = sku ? porSku.get(sku) : undefined;
        if (!p) { errores.push(`${o.name}: «${li.title}» (SKU «${skuOriginal || "sin SKU"}») no coincide con ningún producto ni paquete; ponle ese SKU en el catálogo`); continue; }
        sumar(p.id, li.quantity, importe);
      }
      const lineas = [...porProducto].map(([producto_id, l]) => ({ producto_id, cantidad: l.cantidad, precio_unitario: Math.round((l.importe / l.cantidad) * 100) / 100 }));
      if (!lineas.length) continue;
      const { data: ped, error } = await sb.from("pedidos").insert({
        canal: "shopify", ref_externa: o.name, fecha, cliente_id, cliente_nombre: o.customer?.displayName ?? null, cliente_email: email,
        descuento: Number(o.currentTotalDiscountsSet.shopMoney.amount), envio_cobrado: Number(o.totalShippingPriceSet.shopMoney.amount),
        pago_estado: o.displayFinancialStatus === "PAID" ? "pagado" : "pendiente", pago_metodo: "plataforma", notas: "Sincronizado de Shopify",
      }).select("id").single();
      if (error) { errores.push(`${o.name}: ${error.message}`); continue; }
      await sb.from("pedido_lineas").insert(lineas.map((l) => ({ ...l, pedido_id: ped.id })));
      nuevos++;
      if (o.displayFulfillmentStatus === "FULFILLED") {
        const e = await despachar(ped.id);
        if (e) errores.push(`${o.name}: ${e}`); else despachados++;
      }
    }
    cursor = data.orders.pageInfo.hasNextPage ? data.orders.pageInfo.endCursor : null;
  } while (cursor);

  // Carritos abandonados por día
  const carritos = new Map<string, number>();
  try {
    const data: { abandonedCheckouts: { nodes: { createdAt: string }[] } } = await gql(`query($q: String!) { abandonedCheckouts(first: 250, query: $q) { nodes { createdAt } } }`, { q: `created_at:>='${desde}'` });
    for (const c of data.abandonedCheckouts.nodes) { const f = c.createdAt.slice(0, 10); carritos.set(f, (carritos.get(f) ?? 0) + 1); }
  } catch (e) { errores.push(`Carritos abandonados: ${e instanceof Error ? e.message : "error"}`); }

  // web_diario (sin pisar visitas/conversión capturadas a mano)
  const fechas = new Set([...porDia.keys(), ...carritos.keys()]);
  for (const f of fechas) {
    const d = porDia.get(f);
    const { data: ex } = await sb.from("web_diario").select("visitas, conversion").eq("fecha", f).maybeSingle();
    await sb.from("web_diario").upsert({ fecha: f, pedidos: d?.pedidos ?? 0, ventas: d?.ventas ?? 0, carritos_abandonados: carritos.get(f) ?? 0, visitas: ex?.visitas ?? null, conversion: ex?.conversion ?? null, fuente: "shopify", actualizado_en: new Date().toISOString() }, { onConflict: "fecha" });
  }

  const inv = await publicarInventarioShopify();
  errores.push(...inv.avisos);
  const resumen = `${nuevos} pedidos nuevos (${despachados} despachados), ${existentes} ya existían, ${fechas.size} días de métricas, ${inv.actualizados} inventarios actualizados en Shopify`
    + (errores.length ? `. ${errores.length} aviso(s): ${errores.slice(0, 3).join(" · ")}` : "");
  await sb.from("sync_log").insert({ fuente: "shopify", resultado: resumen, detalle: { errores: errores.slice(0, 50) } });
  return { nuevos, existentes, despachados, errores, resumen };
}

export function shopifyConfigurado() {
  return !!process.env.SHOPIFY_SHOP && (!!process.env.SHOPIFY_ADMIN_TOKEN || (!!process.env.SHOPIFY_CLIENT_ID && !!process.env.SHOPIFY_CLIENT_SECRET));
}

const PERMISOS = "Revisa que la app de Shopify tenga los permisos write_merchant_managed_fulfillment_orders, write_inventory y read_locations, publicada e instalada de nuevo.";

/** Marca el pedido como enviado en Shopify con la guía. Devuelve el error o null. */
export async function enviarGuiaShopify(pedidoShopify: string, envio: { paqueteria: string | null; guia: string | null; url: string | null; notificar: boolean }): Promise<string | null> {
  if (!(await escrituraShopifyActiva())) return AVISO_PRUEBAS;
  try {
    const nombre = pedidoShopify.startsWith("#") ? pedidoShopify : `#${pedidoShopify}`;
    type R = { orders: { nodes: { id: string; displayFulfillmentStatus: string; fulfillmentOrders: { nodes: { id: string; status: string }[] } }[] } };
    const data = await gql<R>(`query($q: String!) { orders(first: 1, query: $q) { nodes { id displayFulfillmentStatus fulfillmentOrders(first: 10) { nodes { id status } } } } }`, { q: `name:${nombre}` });
    const orden = data.orders.nodes[0];
    if (!orden) return `No encontré el pedido ${nombre} en Shopify.`;
    const abiertas = orden.fulfillmentOrders.nodes.filter((f) => ["OPEN", "IN_PROGRESS", "SCHEDULED"].includes(f.status));
    if (!abiertas.length) return orden.displayFulfillmentStatus === "FULFILLED" ? null : `El pedido ${nombre} no tiene envíos pendientes en Shopify.`;
    const trackingInfo = envio.guia ? { number: envio.guia, ...(envio.paqueteria ? { company: envio.paqueteria } : {}), ...(envio.url ? { url: envio.url } : {}) } : undefined;
    type M = { fulfillmentCreate: { fulfillment: { id: string } | null; userErrors: { message: string }[] } };
    const r = await gql<M>(`mutation($f: FulfillmentInput!) { fulfillmentCreate(fulfillment: $f) { fulfillment { id } userErrors { field message } } }`, {
      f: { lineItemsByFulfillmentOrder: abiertas.map((f) => ({ fulfillmentOrderId: f.id })), notifyCustomer: envio.notificar, ...(trackingInfo ? { trackingInfo } : {}) },
    });
    if (r.fulfillmentCreate.userErrors.length) return r.fulfillmentCreate.userErrors.map((e) => e.message).join("; ");
    return null;
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Error con Shopify";
    return /access denied|scope/i.test(msg) ? `Shopify negó el permiso para marcar envíos. ${PERMISOS}` : msg;
  }
}

/**
 * Publica en Shopify el inventario disponible de la app (almacén menos comprometido).
 * Solo toca productos con historial de inventario en la app, para no dejar en cero lo que aún no se registra.
 * Los paquetes publican cuántos se pueden armar con lo disponible de sus frutas.
 */
export async function publicarInventarioShopify(): Promise<{ actualizados: number; sinCambio: number; avisos: string[] }> {
  if (!(await escrituraShopifyActiva())) return { actualizados: 0, sinCambio: 0, avisos: [AVISO_PRUEBAS] };
  const sb = createAdminClient();
  const avisos: string[] = [];
  const [{ data: productos }, disp, paquetes] = await Promise.all([
    sb.from("productos").select("id, nombre, sku, shopify_sku"),
    disponibilidadAlmacen(sb),
    cargarPaquetes(sb),
  ]);
  // SKU de Shopify → cantidad objetivo
  const objetivo = new Map<string, { nombre: string; cantidad: number }>();
  for (const p of productos ?? []) {
    const d = disp.get(p.id);
    if (!d?.conHistorial) continue;
    objetivo.set((p.shopify_sku || p.sku).trim().toLowerCase(), { nombre: p.nombre, cantidad: Math.max(0, d.disponible) });
  }
  for (const [sku, q] of paquetes) {
    if (!q.componentes.length || !q.componentes.every((c) => disp.get(c.producto_id)?.conHistorial)) continue;
    const armables = Math.min(...q.componentes.map((c) => Math.floor(Math.max(0, disp.get(c.producto_id)!.disponible) / c.cantidad)));
    objetivo.set(sku, { nombre: q.nombre, cantidad: armables });
  }
  if (!objetivo.size) return { actualizados: 0, sinCambio: 0, avisos: ["Inventario: ningún producto tiene lotes registrados en la app; no se modificó Shopify."] };

  type V = { productVariants: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: { sku: string | null; inventoryItem: { id: string; tracked: boolean; inventoryLevels: { nodes: { location: { id: string }; quantities: { name: string; quantity: number }[] }[] } } }[] } };
  const cambios: { inventoryItemId: string; locationId: string; quantity: number; changeFromQuantity: number }[] = [];
  let sinCambio = 0, cursor: string | null = null;
  try {
    do {
      const data: V = await gql<V>(`query($after: String) { productVariants(first: 100, after: $after) { pageInfo { hasNextPage endCursor }
        nodes { sku inventoryItem { id tracked inventoryLevels(first: 5) { nodes { location { id } quantities(names: ["available"]) { name quantity } } } } } } }`, { after: cursor });
      for (const v of data.productVariants.nodes) {
        const meta = v.sku ? objetivo.get(v.sku.trim().toLowerCase()) : undefined;
        if (!meta) continue;
        if (!v.inventoryItem.tracked) { avisos.push(`Inventario: «${meta.nombre}» no tiene activado el seguimiento de inventario en Shopify.`); continue; }
        const nivel = v.inventoryItem.inventoryLevels.nodes[0];
        if (!nivel) { avisos.push(`Inventario: «${meta.nombre}» no tiene ubicación en Shopify.`); continue; }
        const actual = nivel.quantities.find((q) => q.name === "available")?.quantity ?? 0;
        if (actual === meta.cantidad) { sinCambio++; continue; }
        cambios.push({ inventoryItemId: v.inventoryItem.id, locationId: nivel.location.id, quantity: meta.cantidad, changeFromQuantity: actual });
      }
      cursor = data.productVariants.pageInfo.hasNextPage ? data.productVariants.pageInfo.endCursor : null;
    } while (cursor);
    if (cambios.length) {
      type M = { inventorySetQuantities: { userErrors: { message: string }[] } };
      const r = await gql<M>(`mutation($input: InventorySetQuantitiesInput!, $key: String!) { inventorySetQuantities(input: $input) @idempotent(key: $key) { userErrors { code field message } } }`, {
        input: { name: "available", reason: "correction", referenceDocumentUri: "eats-real://inventario", quantities: cambios }, key: crypto.randomUUID(),
      });
      if (r.inventorySetQuantities.userErrors.length) { avisos.push(`Inventario: ${r.inventorySetQuantities.userErrors.map((e) => e.message).join("; ")}`); return { actualizados: 0, sinCambio, avisos }; }
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : "error";
    avisos.push(/access denied|scope/i.test(msg) ? `Inventario: Shopify negó el permiso. ${PERMISOS}` : `Inventario: ${msg}`);
    return { actualizados: 0, sinCambio, avisos };
  }
  return { actualizados: cambios.length, sinCambio, avisos };
}

/**
 * Análisis de solo lectura del historial de pedidos de Shopify entre dos fechas (YYYY-MM-DD).
 * No escribe nada en la app ni en Shopify. Agrega por mes, producto, día de la semana y clientes.
 */
export async function analizarShopify(desde: string, hasta: string) {
  type O = {
    name: string; createdAt: string; cancelledAt: string | null; displayFinancialStatus: string; sourceName: string | null;
    customer?: { id: string } | null;
    currentSubtotalPriceSet: { shopMoney: { amount: string } }; currentTotalDiscountsSet: { shopMoney: { amount: string } };
    totalShippingPriceSet: { shopMoney: { amount: string } }; totalRefundedSet: { shopMoney: { amount: string } };
    discountCodes: string[];
    lineItems: { nodes: { title: string; quantity: number; sku: string | null; originalUnitPriceSet: { shopMoney: { amount: string } } }[] };
  };
  type P = { orders: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: O[] } };
  const campos = (cliente: boolean) => `query($q: String!, $after: String) { orders(first: 100, query: $q, after: $after, sortKey: CREATED_AT) {
    pageInfo { hasNextPage endCursor }
    nodes { name createdAt cancelledAt displayFinancialStatus sourceName ${cliente ? "customer { id }" : ""} discountCodes
      currentSubtotalPriceSet { shopMoney { amount } } currentTotalDiscountsSet { shopMoney { amount } }
      totalShippingPriceSet { shopMoney { amount } } totalRefundedSet { shopMoney { amount } }
      lineItems(first: 50) { nodes { title quantity sku originalUnitPriceSet { shopMoney { amount } } } } } } }`;
  const q = `created_at:>='${desde}' created_at:<='${hasta}T23:59:59'`;
  let conCliente = true, cursor: string | null = null;
  const ordenes: O[] = [];
  do {
    let data: P;
    try { data = await gql<P>(campos(conCliente), { q, after: cursor }); }
    catch (e) { if (conCliente && e instanceof Error && /customer|protected|access/i.test(e.message)) { conCliente = false; continue; } throw e; }
    ordenes.push(...data.orders.nodes);
    cursor = data.orders.pageInfo.hasNextPage ? data.orders.pageInfo.endCursor : null;
  } while (cursor && ordenes.length < 5000);

  const n = (m: { shopMoney: { amount: string } }) => Number(m.shopMoney.amount);
  const validas = ordenes.filter((o) => !o.cancelledAt);
  const porMes = new Map<string, { pedidos: number; ventas: number; descuentos: number; envio: number; reembolsos: number; unidades: number; clientes: Set<string> }>();
  const porProducto = new Map<string, { unidades: number; ventas: number; pedidos: number }>();
  const porDia = Array.from({ length: 7 }, () => ({ pedidos: 0, ventas: 0 }));
  const porCanal = new Map<string, number>();
  const cupones = new Map<string, { usos: number; descuento: number }>();
  const pedidosPorCliente = new Map<string, number>();
  for (const o of validas) {
    const mes = o.createdAt.slice(0, 7);
    const m = porMes.get(mes) ?? { pedidos: 0, ventas: 0, descuentos: 0, envio: 0, reembolsos: 0, unidades: 0, clientes: new Set<string>() };
    const neto = n(o.currentSubtotalPriceSet) - n(o.currentTotalDiscountsSet);
    m.pedidos++; m.ventas += neto; m.descuentos += n(o.currentTotalDiscountsSet); m.envio += n(o.totalShippingPriceSet); m.reembolsos += n(o.totalRefundedSet);
    if (o.customer?.id) { m.clientes.add(o.customer.id); pedidosPorCliente.set(o.customer.id, (pedidosPorCliente.get(o.customer.id) ?? 0) + 1); }
    for (const li of o.lineItems.nodes) {
      m.unidades += li.quantity;
      const p = porProducto.get(li.title) ?? { unidades: 0, ventas: 0, pedidos: 0 };
      p.unidades += li.quantity; p.ventas += li.quantity * n(li.originalUnitPriceSet); p.pedidos++;
      porProducto.set(li.title, p);
    }
    porMes.set(mes, m);
    const d = porDia[new Date(o.createdAt).getUTCDay()]; d.pedidos++; d.ventas += neto;
    porCanal.set(o.sourceName ?? "otro", (porCanal.get(o.sourceName ?? "otro") ?? 0) + 1);
    for (const c of o.discountCodes ?? []) { const x = cupones.get(c) ?? { usos: 0, descuento: 0 }; x.usos++; x.descuento += n(o.currentTotalDiscountsSet); cupones.set(c, x); }
  }
  const recurrentes = [...pedidosPorCliente.values()].filter((v) => v > 1).length;
  return {
    periodo: { desde, hasta }, pedidos: validas.length, cancelados: ordenes.length - validas.length, datos_de_cliente: conCliente,
    por_mes: [...porMes.entries()].sort().map(([mes, m]) => ({ mes, pedidos: m.pedidos, ventas_netas: Math.round(m.ventas), descuentos: Math.round(m.descuentos), envio_cobrado: Math.round(m.envio), reembolsos: Math.round(m.reembolsos), unidades: m.unidades, clientes: m.clientes.size, ticket: m.pedidos ? Math.round(m.ventas / m.pedidos) : 0 })),
    por_producto: [...porProducto.entries()].sort((a, b) => b[1].ventas - a[1].ventas).map(([titulo, p]) => ({ titulo, ...p, ventas: Math.round(p.ventas) })),
    por_dia_semana: ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"].map((dia, i) => ({ dia, ...porDia[i], ventas: Math.round(porDia[i].ventas) })),
    por_origen: Object.fromEntries(porCanal),
    cupones: [...cupones.entries()].sort((a, b) => b[1].usos - a[1].usos).slice(0, 15).map(([codigo, c]) => ({ codigo, ...c, descuento: Math.round(c.descuento) })),
    clientes: conCliente ? { unicos: pedidosPorCliente.size, recurrentes, tasa_recompra: pedidosPorCliente.size ? Math.round((recurrentes / pedidosPorCliente.size) * 1000) / 10 : 0 } : null,
  };
}
