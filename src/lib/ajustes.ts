import { createAdminClient } from "@/lib/supabase/admin";

/**
 * ¿La app puede escribir en Shopify (inventario y envíos)? Se controla en Integraciones.
 * Si no hay ajuste o falla la lectura, se considera apagado: leer de Shopify siempre es seguro, escribir no.
 */
export async function escrituraShopifyActiva(): Promise<boolean> {
  try {
    const { data, error } = await createAdminClient().from("ajustes").select("valor").eq("clave", "shopify_escritura").maybeSingle();
    return !error && data?.valor === true;
  } catch {
    return false;
  }
}

export const AVISO_PRUEBAS = "Modo pruebas: el envío de cambios a Shopify está apagado (actívalo en Integraciones).";
