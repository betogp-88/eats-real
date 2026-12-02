"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { empresa } from "@/lib/empresa";
import { soloMaestro } from "@/lib/sesion";
import { MODULOS, ROLES } from "@/lib/permisos";
import type { Result } from "@/components/ui/client";

const ROLES_VALIDOS = ROLES.map((r) => r.key as string);
const ERROR_MIGRACION = "Falta correr la migración 0014_roles_gastos_marketing.sql en Supabase.";
const traducir = (m: string) => (m.includes("membresias_rol_check") || m.includes("permisos_rol") ? ERROR_MIGRACION : m);

export async function agregarUsuario(_p: Result, fd: FormData): Promise<Result> {
  const sinAcceso = await soloMaestro(); if (sinAcceso) return { error: sinAcceso };
  const supabase = await createClient();
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const rol = String(fd.get("rol") ?? "operador");
  if (!email) return { error: "Escribe el correo." };
  if (!ROLES_VALIDOS.includes(rol)) return { error: "Rol no válido." };
  const { data: perfil } = await supabase.schema("public").from("perfiles").select("id").ilike("email", email).maybeSingle();
  if (!perfil) return { error: "Ese correo no existe como usuario. Primero créalo en Supabase → Authentication → Users." };
  const { error } = await supabase.schema("public").from("membresias").upsert({ user_id: perfil.id, empresa: empresa.slug, rol }, { onConflict: "user_id,empresa" });
  if (error) return { error: traducir(error.message) };
  revalidatePath("/usuarios");
  return { ok: "Usuario agregado." };
}

export async function cambiarRol(userId: string, _p: Result, fd: FormData): Promise<Result> {
  const sinAcceso = await soloMaestro(); if (sinAcceso) return { error: sinAcceso };
  const rol = String(fd.get("rol") ?? "");
  if (!ROLES_VALIDOS.includes(rol)) return { error: "Rol no válido." };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user?.id === userId && rol !== "maestro") {
    const { count } = await supabase.schema("public").from("membresias").select("user_id", { count: "exact", head: true }).eq("empresa", empresa.slug).eq("rol", "maestro");
    if ((count ?? 0) <= 1) return { error: "Eres el único administrador maestro; nombra a otro antes de cambiar tu rol." };
  }
  const { error } = await supabase.schema("public").from("membresias").update({ rol }).eq("user_id", userId).eq("empresa", empresa.slug);
  if (error) return { error: traducir(error.message) };
  revalidatePath("/usuarios");
  return { ok: "Rol actualizado." };
}

export async function quitarUsuario(userId: string): Promise<Result> {
  const sinAcceso = await soloMaestro(); if (sinAcceso) return { error: sinAcceso };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user?.id === userId) return { error: "No puedes quitarte a ti mismo." };
  const { error } = await supabase.schema("public").from("membresias").delete().eq("user_id", userId).eq("empresa", empresa.slug);
  if (error) return { error: error.message };
  revalidatePath("/usuarios");
  return { ok: "Acceso retirado." };
}

/** Guarda la matriz completa de permisos (campos p:rol:modulo = ninguno | ver | editar). */
export async function guardarPermisos(_p: Result, fd: FormData): Promise<Result> {
  const sinAcceso = await soloMaestro(); if (sinAcceso) return { error: sinAcceso };
  const filas: { empresa: string; rol: string; modulo: string; nivel: string }[] = [];
  for (const r of ROLES.filter((x) => x.key !== "maestro")) {
    for (const m of MODULOS) {
      const nivel = String(fd.get(`p:${r.key}:${m.key}`) ?? "ninguno");
      if (!["ninguno", "ver", "editar"].includes(nivel)) continue;
      filas.push({ empresa: empresa.slug, rol: r.key, modulo: m.key, nivel });
    }
  }
  // Nadie más que el maestro administra usuarios
  for (const f of filas) if (f.modulo === "usuarios" && f.nivel === "editar") f.nivel = "ver";
  const supabase = await createClient();
  const { error } = await supabase.schema("public").from("permisos_rol").upsert(filas, { onConflict: "empresa,rol,modulo" });
  if (error) return { error: traducir(error.message) };
  revalidatePath("/", "layout");
  return { ok: "Permisos guardados. Aplican desde la siguiente pantalla que abra cada usuario." };
}
