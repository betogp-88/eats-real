import { createClient } from "@/lib/supabase/server";
import { PageHeader, Card, Badge, Field, Empty } from "@/components/ui";
import { ActionForm, ConfirmButton } from "@/components/ui/client";
import { empresa } from "@/lib/empresa";
import { sesion } from "@/lib/sesion";
import { ROLES, MODULOS, nombreRol, type Nivel } from "@/lib/permisos";
import { agregarUsuario, quitarUsuario } from "./actions";
import { RolForm, MatrizPermisos } from "./forms";

const colorRol: Record<string, "green" | "orange" | "gray" | "red"> = { maestro: "red", socio: "green", operador: "orange", marketing: "orange", rutas: "gray" };

export default async function UsuariosPage() {
  const supabase = await createClient();
  const { user, rol: miRol } = await sesion();
  const esMaestro = miRol === "maestro";
  const [{ data: miembros }, { data: permisos, error: errPermisos }] = await Promise.all([
    supabase.schema("public").from("membresias").select("user_id, rol, perfiles(email, nombre)").eq("empresa", empresa.slug),
    supabase.schema("public").from("permisos_rol").select("rol, modulo, nivel").eq("empresa", empresa.slug),
  ]);
  type M = { user_id: string; rol: string; perfiles: { email: string; nombre: string | null } | null };
  const orden = ROLES.map((r) => r.key as string);
  const lista = ((miembros ?? []) as unknown as M[]).sort((a, b) => orden.indexOf(a.rol) - orden.indexOf(b.rol) || (a.perfiles?.email ?? "").localeCompare(b.perfiles?.email ?? ""));
  const matriz: Record<string, Record<string, Nivel>> = {};
  for (const r of ROLES) matriz[r.key] = Object.fromEntries(MODULOS.map((m) => [m.key, "ninguno" as Nivel]));
  for (const p of permisos ?? []) if (matriz[p.rol]) matriz[p.rol][p.modulo] = p.nivel as Nivel;

  return (
    <>
      <PageHeader title="Usuarios y permisos" subtitle={`Quién entra a ${empresa.nombre}, con qué rol y qué puede ver o editar cada rol`} />
      {errPermisos && <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">Falta correr la migración <code>0014_roles_gastos_marketing.sql</code> en Supabase para activar los roles nuevos y la tabla de permisos.</div>}
      <div className="grid lg:grid-cols-3 gap-4 mb-4">
        <Card title="Con acceso" className="lg:col-span-2" padded={false}>
          {!lista.length ? <Empty>Nadie todavía.</Empty> : (
            <table>
              <thead><tr><th>Usuario</th><th>Rol</th><th></th></tr></thead>
              <tbody>
                {lista.map((m) => (
                  <tr key={m.user_id} className="[&>td]:align-middle">
                    <td><span className="font-medium">{m.perfiles?.nombre ?? m.perfiles?.email?.split("@")[0]}</span> {m.user_id === user?.id && <Badge>Tú</Badge>}<br /><span className="text-xs text-ink-soft">{m.perfiles?.email}</span></td>
                    <td>{esMaestro ? <RolForm userId={m.user_id} rol={m.rol === "admin" ? "maestro" : m.rol} /> : <Badge color={colorRol[m.rol] ?? "gray"}>{nombreRol(m.rol === "admin" ? "maestro" : m.rol)}</Badge>}</td>
                    <td className="text-right">{esMaestro && m.user_id !== user?.id && <ConfirmButton action={async () => { "use server"; return quitarUsuario(m.user_id); }} confirmText="¿Quitar el acceso a esta empresa?">Quitar</ConfirmButton>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
        <div className="space-y-4">
          {esMaestro && (
            <Card title="Dar acceso">
              <p className="text-sm text-ink-soft mb-3">El usuario debe existir primero en Supabase (Authentication → Users). Aquí le das acceso a esta empresa.</p>
              <ActionForm action={agregarUsuario} submit="Agregar">
                <div className="space-y-3">
                  <Field label="Correo"><input name="email" type="email" required /></Field>
                  <Field label="Rol"><select name="rol" defaultValue="operador">{ROLES.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}</select></Field>
                </div>
              </ActionForm>
            </Card>
          )}
          <Card title="Roles">
            <ul className="space-y-2 text-sm">{ROLES.map((r) => <li key={r.key}><Badge color={colorRol[r.key]}>{r.label}</Badge> <span className="text-ink-soft">{r.descripcion}</span></li>)}</ul>
          </Card>
        </div>
      </div>
      <Card title="Permisos por rol">
        <p className="text-sm text-ink-soft mb-3">{esMaestro ? "Elige qué puede ver o editar cada rol. El administrador maestro siempre puede todo y es el único que administra usuarios." : "Solo el administrador maestro puede cambiar los permisos."}</p>
        <MatrizPermisos matriz={matriz} editable={esMaestro && !errPermisos} />
      </Card>
    </>
  );
}
