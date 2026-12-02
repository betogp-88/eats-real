import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { empresa } from "@/lib/empresa";
import { MODULOS, todoEditar, type Nivel, type Permisos, type Rol } from "@/lib/permisos";

export type { Rol } from "@/lib/permisos";

/** Usuario actual, su rol en esta empresa y sus permisos por módulo (una sola consulta por petición). */
export const sesion = cache(async () => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { supabase, user: null, rol: null as Rol | null, permisos: {} as Permisos };
  const { data } = await supabase.schema("public").from("membresias").select("rol").eq("empresa", empresa.slug).eq("user_id", user.id).maybeSingle();
  // Compatibilidad: antes de la migración 0014 el rol de administrador se llamaba «admin»
  const rol = ((data?.rol === "admin" ? "maestro" : data?.rol) as Rol | undefined) ?? null;
  let permisos: Permisos = {};
  if (rol === "maestro") permisos = todoEditar();
  else if (rol) {
    const { data: filas, error } = await supabase.schema("public").from("permisos_rol").select("modulo, nivel").eq("empresa", empresa.slug).eq("rol", rol);
    permisos = Object.fromEntries(MODULOS.map((m) => [m.key, "ninguno" as Nivel]));
    if (!error) for (const f of filas ?? []) permisos[f.modulo] = f.nivel as Nivel;
    // Sin la migración 0014, el rol «rutas» conserva su acceso de siempre
    if (error && rol === "rutas") Object.assign(permisos, { rutas: "editar", puntos_venta: "ver", tareas: "editar" });
  }
  return { supabase, user, rol, permisos };
});

/** Para acciones: mensaje de error si el usuario no tiene el nivel pedido en el módulo, o null si sí. */
export async function sinPermiso(modulo: string, nivel: "ver" | "editar" = "editar"): Promise<string | null> {
  const { user, permisos } = await sesion();
  if (!user) return "Tu sesión expiró. Vuelve a entrar.";
  const n = permisos[modulo];
  const ok = nivel === "ver" ? n === "ver" || n === "editar" : n === "editar";
  const etiqueta = MODULOS.find((m) => m.key === modulo)?.label ?? modulo;
  return ok ? null : `No tienes permiso para ${nivel === "ver" ? "ver" : "editar"} ${etiqueta}. Pídelo al administrador maestro.`;
}

/** Para acciones exclusivas del administrador maestro. */
export async function soloMaestro(): Promise<string | null> {
  const { rol } = await sesion();
  return rol === "maestro" ? null : "Solo el administrador maestro puede hacer esto.";
}
