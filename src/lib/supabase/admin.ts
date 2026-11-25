import { createClient } from "@supabase/supabase-js";
import { supabaseEnv } from "./env";
import { empresa } from "@/lib/empresa";

/**
 * Cliente con la clave de servicio (solo en el servidor): salta RLS.
 * Úsalo únicamente después de validar al usuario por otra vía (token del conector, cron).
 */
export function createAdminClient(schema = empresa.schema) {
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  if (!key) throw new Error("Falta SUPABASE_SERVICE_ROLE_KEY en las variables de entorno.");
  return createClient(supabaseEnv().url, key, { db: { schema }, auth: { persistSession: false, autoRefreshToken: false } });
}
