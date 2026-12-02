import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hashToken } from "@/lib/tokens";
import { crearHandlerMcp } from "@/lib/mcp";
import { empresa } from "@/lib/empresa";

export const maxDuration = 60;

type Fallo = { fallo: string; status: number };

async function autenticar(token: string) {
  const supabase = createAdminClient();
  const publico = createAdminClient("public");
  const { data: t, error } = await supabase.from("api_tokens").select("id, user_id, activo").eq("token_hash", hashToken(token)).maybeSingle();
  if (error) return { fallo: `No se pudo leer la base (${error.message}). Revisa SUPABASE_SERVICE_ROLE_KEY en Vercel.`, status: 500 } as Fallo;
  if (!t) return { fallo: "Token no encontrado: copia la URL completa o crea uno nuevo en Integraciones.", status: 401 } as Fallo;
  if (!t.activo) return { fallo: "Token revocado: crea uno nuevo en Integraciones.", status: 401 } as Fallo;
  const { data: m, error: e2 } = await publico.from("membresias").select("rol, perfiles(nombre, email)").eq("user_id", t.user_id).eq("empresa", empresa.slug).maybeSingle();
  if (e2) return { fallo: `No se pudo leer membresías (${e2.message}).`, status: 500 } as Fallo;
  if (!m || !["maestro", "socio", "admin"].includes(m.rol)) return { fallo: `El dueño del token no es administrador maestro ni socio de ${empresa.nombre}.`, status: 403 } as Fallo;
  await supabase.from("api_tokens").update({ ultimo_uso: new Date().toISOString() }).eq("id", t.id);
  const p = m.perfiles as unknown as { nombre: string | null; email: string } | null;
  return { supabase, publico, userId: t.user_id as string, userNombre: p?.nombre || p?.email?.split("@")[0] || "usuario" };
}

async function manejar(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let ctx;
  try { ctx = await autenticar(decodeURIComponent(token).trim()); } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : "Error de configuración" }, { status: 500 }); }
  if ("fallo" in ctx) return NextResponse.json({ error: ctx.fallo }, { status: ctx.status });
  return crearHandlerMcp(ctx)(req);
}

export { manejar as GET, manejar as POST, manejar as DELETE };
