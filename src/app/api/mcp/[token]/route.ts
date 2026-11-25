import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hashToken } from "@/lib/tokens";
import { crearHandlerMcp } from "@/lib/mcp";
import { empresa } from "@/lib/empresa";

export const maxDuration = 60;

async function autenticar(token: string) {
  const supabase = createAdminClient();
  const publico = createAdminClient("public");
  const { data: t } = await supabase.from("api_tokens").select("id, user_id, activo").eq("token_hash", hashToken(token)).maybeSingle();
  if (!t || !t.activo) return null;
  const { data: m } = await publico.from("membresias").select("rol, perfiles(nombre, email)").eq("user_id", t.user_id).eq("empresa", empresa.slug).maybeSingle();
  if (!m || m.rol !== "admin") return null;
  await supabase.from("api_tokens").update({ ultimo_uso: new Date().toISOString() }).eq("id", t.id);
  const p = m.perfiles as unknown as { nombre: string | null; email: string } | null;
  return { supabase, publico, userId: t.user_id as string, userNombre: p?.nombre || p?.email?.split("@")[0] || "usuario" };
}

async function manejar(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let ctx;
  try { ctx = await autenticar(token); } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : "Error de configuración" }, { status: 500 }); }
  if (!ctx) return NextResponse.json({ error: "Token inválido o sin permisos" }, { status: 401 });
  return crearHandlerMcp(ctx)(req);
}

export { manejar as GET, manejar as POST, manejar as DELETE };
