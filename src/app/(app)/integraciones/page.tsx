import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, Card, Badge, Empty, Panel } from "@/components/ui";
import { ConfirmButton } from "@/components/ui/client";
import { fecha, nombreDe } from "@/lib/utils";
import { empresa } from "@/lib/empresa";
import { TokenForm, SincronizarForm, PublicarInventarioForm, ReiniciarForm } from "./forms";
import { escrituraShopifyActiva } from "@/lib/ajustes";
import { sesion } from "@/lib/sesion";
import { revocarToken, cambiarEscrituraShopify } from "./actions";

export const maxDuration = 60;

export default async function IntegracionesPage() {
  const supabase = await createClient();
  const h = await headers();
  const origen = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const [{ data: tokens }, { data: logs }, { data: miembros }] = await Promise.all([
    supabase.from("api_tokens").select("id, nombre, user_id, creado_en, ultimo_uso, activo").order("creado_en", { ascending: false }),
    supabase.from("sync_log").select("*").order("ejecutado_en", { ascending: false }).limit(15),
    supabase.schema("public").from("membresias").select("user_id, perfiles(nombre, email)").eq("empresa", empresa.slug),
  ]);
  const nombre = new Map((miembros ?? []).map((m) => [m.user_id, nombreDe(m.perfiles as unknown as { nombre: string | null; email: string } | null)]));
  const shopifyListo = !!process.env.SHOPIFY_SHOP && (!!process.env.SHOPIFY_ADMIN_TOKEN || (!!process.env.SHOPIFY_CLIENT_ID && !!process.env.SHOPIFY_CLIENT_SECRET));
  const servicioListo = !!process.env.SUPABASE_SERVICE_ROLE_KEY;
  const escritura = servicioListo && (await escrituraShopifyActiva());
  const { rol } = await sesion();

  return (
    <>
      <PageHeader title="Integraciones" subtitle="Conector de Claude, sincronización con Shopify y bitácora" />
      <div className="grid lg:grid-cols-2 gap-5 mb-5">
        <Card title="Conector de Claude (MCP)" actions={<Badge color={servicioListo ? "green" : "red"}>{servicioListo ? "Servidor listo" : "Falta SUPABASE_SERVICE_ROLE_KEY"}</Badge>}>
          <p className="text-sm text-ink-soft mb-4">Con la URL del conector, Claude puede consultar el dashboard, registrar ventas, costos, gastos, tareas y notas en {empresa.nombre} desde cualquier conversación. Cada persona crea su propio token; se revoca aquí si se filtra.</p>
          <TokenForm origen={origen} />
          <Panel title="Cómo agregarlo en Claude">
            <ol className="list-decimal pl-5 text-sm text-ink-soft space-y-1.5">
              <li>En claude.ai: <strong>Configuración → Conectores → Agregar conector personalizado</strong>.</li>
              <li>Nombre: <code>{empresa.nombre} Admin</code>. URL: la del token. Sin OAuth (la URL ya lleva la llave).</li>
              <li>Activa el conector en la conversación y prueba: «dame el resumen de este mes contra meta».</li>
              <li>Para la rutina de los lunes, crea una tarea programada en Claude con ese conector y la instrucción: «consulta get_resumen, revisa metas, marketing y web, y guarda con agregar_nota 3 hallazgos y 3 acciones».</li>
            </ol>
            <p className="text-xs text-ink-soft mt-3">La URL es una llave: no la compartas por chat ni la pegues en documentos. Quien la tenga puede escribir en el sistema como tú.</p>
          </Panel>
        </Card>
        <div className="space-y-5">
          <Card title="Tokens activos" padded={false}>
            {!tokens?.filter((t) => t.activo).length ? <Empty>Sin tokens.</Empty> : (
              <table><thead><tr><th>Nombre</th><th>Usuario</th><th>Creado</th><th>Último uso</th><th></th></tr></thead>
                <tbody>{tokens.filter((t) => t.activo).map((t) => <tr key={t.id}><td className="font-medium">{t.nombre}</td><td className="text-ink-soft">{nombre.get(t.user_id)}</td><td>{fecha(t.creado_en)}</td><td className="text-ink-soft">{t.ultimo_uso ? fecha(t.ultimo_uso) : "nunca"}</td><td className="text-right"><ConfirmButton action={async () => { "use server"; return revocarToken(t.id); }} confirmText="¿Revocar este token? Claude dejará de poder conectarse con él.">Revocar</ConfirmButton></td></tr>)}</tbody>
              </table>
            )}
          </Card>
          <Card title="Shopify" actions={<Badge color={shopifyListo ? "green" : "gray"}>{shopifyListo ? "Configurado" : "Sin configurar"}</Badge>}>
            {shopifyListo ? (
              <>
                <p className="text-sm text-ink-soft mb-3">Trae pedidos nuevos (con cliente y productos por SKU), los despacha del inventario cuando ya están enviados, y actualiza pedidos y carritos abandonados por día en el dashboard. Corre solo cada madrugada.</p>
                <SincronizarForm />
                <div className="mt-4 pt-4 border-t border-line">
                  <p className="text-sm text-ink-soft mb-2">El inventario disponible de la app (almacén menos pedidos sin despachar) se publica en Shopify en cada sincronización. Los paquetes muestran cuántos se pueden armar. Productos sin lotes registrados no se tocan.</p>
                  <PublicarInventarioForm />
                </div>
              </>
            ) : (
              <ol className="list-decimal pl-5 text-sm text-ink-soft space-y-1.5">
                <li>En <strong>dev.shopify.com → Apps → Crear una app</strong>: nombre «Eats Real Admin», desmarca «Incrustar app», alcances <code className="break-all">read_orders,read_customers,read_products,read_checkouts,write_inventory,read_locations,read_merchant_managed_fulfillment_orders,write_merchant_managed_fulfillment_orders</code>. Crea la app y publica la versión.</li>
                <li>Instálala en la tienda (pestaña <strong>Tiendas</strong> de la app) y copia el <strong>Client ID</strong> y el <strong>Client secret</strong> de su configuración.</li>
                <li>En Vercel, variables del proyecto: <code>SHOPIFY_SHOP</code> = <code>tutienda.myshopify.com</code>, <code>SHOPIFY_CLIENT_ID</code> y <code>SHOPIFY_CLIENT_SECRET</code> (secreto). Redeploy.</li>
                <li>Tiendas con el esquema anterior (Configuración → Apps → Desarrollar apps) pueden usar en su lugar <code>SHOPIFY_ADMIN_TOKEN</code> = token <code>shpat_…</code>.</li>
                <li>Revisa que cada producto tenga su «SKU en Shopify» en el catálogo.</li>
              </ol>
            )}
          </Card>
        </div>
      </div>
      {rol === "maestro" && <Card title="Modo pruebas" className="mb-5" actions={<Badge color={escritura ? "green" : "orange"}>{escritura ? "Escribe en Shopify" : "Solo lee de Shopify"}</Badge>}>
        <div className="grid lg:grid-cols-2 gap-6">
          <div>
            <p className="font-semibold text-sm mb-1">1. Cambios hacia Shopify</p>
            <p className="text-sm text-ink-soft mb-3">{escritura
              ? "La app publica el inventario disponible y marca los pedidos como enviados con su guía. Apágalo mientras haces pruebas."
              : "La app sigue trayendo pedidos de Shopify, pero no publica inventario ni marca envíos. Úsalo para probar sin afectar la tienda."}</p>
            {escritura
              ? <ConfirmButton action={async () => { "use server"; return cambiarEscrituraShopify(false); }} confirmText="¿Apagar el envío de cambios a Shopify?" variant="secondary" showOk>Apagar (modo pruebas)</ConfirmButton>
              : <ConfirmButton action={async () => { "use server"; return cambiarEscrituraShopify(true); }} confirmText="¿Activar? La app publicará el inventario disponible en Shopify en la siguiente sincronización. Hazlo cuando los lotes reales estén cargados." variant="accent" showOk>Activar envío a Shopify</ConfirmButton>}
          </div>
          <div>
            <p className="font-semibold text-sm mb-1">2. Borrar datos de prueba</p>
            <ReiniciarForm />
          </div>
        </div>
      </Card>}
      <Card title="Bitácora de sincronizaciones" padded={false}>
        {!logs?.length ? <Empty>Sin sincronizaciones todavía.</Empty> : (
          <table><thead><tr><th>Fecha</th><th>Fuente</th><th>Resultado</th></tr></thead>
            <tbody>{logs.map((l) => <tr key={l.id}><td className="whitespace-nowrap">{fecha(l.ejecutado_en)} {String(l.ejecutado_en).slice(11, 16)}</td><td><Badge>{l.fuente}</Badge></td><td className="text-sm">{l.resultado}{Array.isArray((l.detalle as { errores?: string[] } | null)?.errores) && (l.detalle as { errores: string[] }).errores.length > 0 && <p className="text-xs text-red-600 mt-1">{(l.detalle as { errores: string[] }).errores.slice(0, 5).join(" · ")}</p>}</td></tr>)}</tbody>
          </table>
        )}
      </Card>
    </>
  );
}
