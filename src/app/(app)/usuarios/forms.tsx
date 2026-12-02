"use client";

import { ActionForm } from "@/components/ui/client";
import { ROLES, MODULOS, type Nivel } from "@/lib/permisos";
import { cambiarRol, guardarPermisos } from "./actions";

/** Cambia el rol de un usuario con un select y botón. */
export function RolForm({ userId, rol }: { userId: string; rol: string }) {
  return (
    <ActionForm action={cambiarRol.bind(null, userId)} submit="Cambiar" variant="secondary" className="flex flex-wrap items-center gap-2 [&>div:last-child]:mt-0">
      <select name="rol" defaultValue={rol} className="w-auto min-w-44" aria-label="Rol">
        {ROLES.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
      </select>
    </ActionForm>
  );
}

const NIVELES: { v: Nivel; label: string }[] = [{ v: "ninguno", label: "Sin acceso" }, { v: "ver", label: "Ver" }, { v: "editar", label: "Ver y editar" }];
const colorNivel = (n: Nivel) => (n === "editar" ? "bg-emerald-50 border-emerald-200 text-emerald-800" : n === "ver" ? "bg-sky-50 border-sky-200 text-sky-800" : "bg-white text-ink-soft");

/** Matriz de permisos por rol y módulo. El maestro siempre tiene todo. */
export function MatrizPermisos({ matriz, editable }: { matriz: Record<string, Record<string, Nivel>>; editable: boolean }) {
  const roles = ROLES.filter((r) => r.key !== "maestro");
  const grupos = [...new Set(MODULOS.map((m) => m.grupo))];
  const tabla = (
    <div className="overflow-x-auto">
      <table className="min-w-[44rem]">
        <thead><tr><th>Módulo</th><th className="text-center">Maestro</th>{roles.map((r) => <th key={r.key}>{r.label}</th>)}</tr></thead>
        <tbody>
          {grupos.map((g) => [
            <tr key={g} className="hover:bg-transparent"><td colSpan={roles.length + 2} className="pt-4 pb-1 text-[11px] uppercase tracking-wider text-ink-soft font-semibold">{g}</td></tr>,
            ...MODULOS.filter((m) => m.grupo === g).map((m) => (
              <tr key={m.key} className="[&>td]:py-1.5 [&>td]:align-middle">
                <td className="font-medium">{m.label}</td>
                <td className="text-center text-xs text-ink-soft">Todo</td>
                {roles.map((r) => {
                  const n = matriz[r.key]?.[m.key] ?? "ninguno";
                  return (
                    <td key={r.key}>
                      {editable ? (
                        <select name={`p:${r.key}:${m.key}`} defaultValue={n} className={`!min-h-9 !py-1.5 text-xs ${colorNivel(n)}`} aria-label={`${m.label} para ${r.label}`}
                          onChange={(e) => { e.currentTarget.className = e.currentTarget.className.replace(/bg-\S+ border-\S+ text-\S+|bg-white text-ink-soft/, colorNivel(e.currentTarget.value as Nivel)); }}>
                          {NIVELES.filter((x) => m.key !== "usuarios" || x.v !== "editar").map((x) => <option key={x.v} value={x.v}>{x.label}</option>)}
                        </select>
                      ) : <span className={`inline-block rounded-lg border px-2 py-1 text-xs ${colorNivel(n)}`}>{NIVELES.find((x) => x.v === n)?.label}</span>}
                    </td>
                  );
                })}
              </tr>
            )),
          ])}
        </tbody>
      </table>
    </div>
  );
  if (!editable) return tabla;
  return <ActionForm action={guardarPermisos} submit="Guardar permisos">{tabla}</ActionForm>;
}
