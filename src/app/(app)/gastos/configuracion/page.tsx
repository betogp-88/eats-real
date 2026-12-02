import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, Card, Empty, Tabs, Badge, WhatsApp } from "@/components/ui";
import { ConfirmButton } from "@/components/ui/client";
import { tabsGastos } from "@/lib/nav";
import { NuevaCategoriaForm, RenombrarForm, ProveedorForm, type Categoria, type Proveedor } from "../forms";
import { activarCategoria, eliminarCategoria, activarProveedor } from "../actions";

export default async function ConfiguracionGastosPage({ searchParams }: PageProps<"/gastos/configuracion">) {
  const sp = await searchParams;
  const editarCat = typeof sp.cat === "string" ? sp.cat : "";
  const editarProv = typeof sp.prov === "string" ? sp.prov : "";
  const supabase = await createClient();
  const [{ data: cats, error }, { data: provs }] = await Promise.all([
    supabase.from("gasto_categorias").select("id, nombre, padre_id, activo").order("orden").order("nombre"),
    supabase.from("proveedores").select("*").order("nombre"),
  ]);
  const categorias = (cats ?? []) as Categoria[];
  const proveedores = (provs ?? []) as Proveedor[];
  const nombreCat = new Map(categorias.map((c) => [c.id, c.nombre]));
  const padres = categorias.filter((c) => !c.padre_id);
  const proveedorEditando = proveedores.find((p) => p.id === editarProv);

  return (
    <>
      <PageHeader title="Gastos" subtitle="Categorías, subcategorías y proveedores para registrar gastos más rápido" />
      <Tabs items={tabsGastos} current="configuracion" />
      {error && <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">Falta correr la migración <code>0014_roles_gastos_marketing.sql</code> en Supabase.</div>}
      <div className="grid xl:grid-cols-2 gap-4">
        <Card title="Categorías y subcategorías">
          <div className="mb-4"><NuevaCategoriaForm padreId={null} placeholder="Nueva categoría, p. ej. Publicidad impresa" /></div>
          {!padres.length ? <Empty>Sin categorías.</Empty> : (
            <div className="space-y-3">
              {padres.map((c) => {
                const subs = categorias.filter((s) => s.padre_id === c.id);
                return (
                  <details key={c.id} className={`rounded-xl border border-line ${!c.activo ? "opacity-60" : ""}`} open={editarCat === c.id || subs.some((s) => s.id === editarCat)}>
                    <summary className="cursor-pointer list-none flex items-center justify-between gap-2 px-4 py-3">
                      <span className="font-semibold">{c.nombre} {!c.activo && <Badge>Oculta</Badge>}</span>
                      <span className="text-xs text-ink-soft">{subs.length} subcategorías ▾</span>
                    </summary>
                    <div className="border-t border-line px-4 py-3 space-y-3">
                      {editarCat === c.id ? <RenombrarForm id={c.id} nombre={c.nombre} /> : (
                        <div className="flex flex-wrap gap-2 text-sm">
                          <Link href={`/gastos/configuracion?cat=${c.id}`} className="text-brand hover:underline">Renombrar</Link>
                          <ConfirmButton action={async () => { "use server"; return activarCategoria(c.id, !c.activo); }} confirmText={c.activo ? "¿Ocultar esta categoría al registrar gastos?" : "¿Volver a mostrar esta categoría?"} variant="ghost">{c.activo ? "Ocultar" : "Mostrar"}</ConfirmButton>
                          <ConfirmButton action={async () => { "use server"; return eliminarCategoria(c.id); }} confirmText="¿Eliminar la categoría y sus subcategorías?" variant="ghost">Eliminar</ConfirmButton>
                        </div>
                      )}
                      <ul className="divide-y divide-line/50">
                        {subs.map((s) => (
                          <li key={s.id} className={`py-2 flex flex-wrap items-center justify-between gap-2 text-sm ${!s.activo ? "opacity-60" : ""}`}>
                            {editarCat === s.id ? <div className="flex-1"><RenombrarForm id={s.id} nombre={s.nombre} /></div> : <span>{s.nombre} {!s.activo && <Badge>Oculta</Badge>}</span>}
                            {editarCat !== s.id && (
                              <span className="flex gap-1">
                                <Link href={`/gastos/configuracion?cat=${s.id}`} className="text-xs text-brand hover:underline px-2 py-1">Renombrar</Link>
                                <ConfirmButton action={async () => { "use server"; return activarCategoria(s.id, !s.activo); }} confirmText={s.activo ? "¿Ocultar esta subcategoría?" : "¿Mostrarla de nuevo?"} variant="ghost">{s.activo ? "Ocultar" : "Mostrar"}</ConfirmButton>
                                <ConfirmButton action={async () => { "use server"; return eliminarCategoria(s.id); }} confirmText="¿Eliminar esta subcategoría?" variant="ghost">Eliminar</ConfirmButton>
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                      <NuevaCategoriaForm padreId={c.id} placeholder={`Nueva subcategoría de ${c.nombre}`} />
                    </div>
                  </details>
                );
              })}
            </div>
          )}
        </Card>

        <div className="space-y-4">
          <Card title={proveedorEditando ? `Editar ${proveedorEditando.nombre}` : "Nuevo proveedor"} actions={proveedorEditando && <Link href="/gastos/configuracion" className="text-sm text-brand hover:underline">Cancelar</Link>}>
            <ProveedorForm key={proveedorEditando?.id ?? "nuevo"} proveedor={proveedorEditando} categorias={categorias} />
          </Card>
          <Card title={`Proveedores (${proveedores.length})`} padded={false}>
            {!proveedores.length ? <Empty>Sin proveedores. También se crean solos al registrar un gasto con un proveedor nuevo.</Empty> : (
              <div className="overflow-x-auto">
                <table>
                  <thead><tr><th>Proveedor</th><th>Categoría habitual</th><th>Contacto</th><th></th></tr></thead>
                  <tbody>{proveedores.map((p) => (
                    <tr key={p.id} className={!p.activo ? "opacity-50" : ""}>
                      <td><span className="font-medium">{p.nombre}</span>{p.rfc && <span className="block text-xs text-ink-soft font-mono">{p.rfc}</span>}</td>
                      <td className="text-ink-soft">{p.categoria_id ? nombreCat.get(p.categoria_id) : "—"}{p.subcategoria_id && <span className="block text-xs">{nombreCat.get(p.subcategoria_id)}</span>}</td>
                      <td>{p.contacto && <span className="block text-sm">{p.contacto}</span>}<WhatsApp telefono={p.telefono} /></td>
                      <td className="text-right whitespace-nowrap">
                        <Link href={`/gastos/configuracion?prov=${p.id}`} className="text-sm text-brand hover:underline mr-2">Editar</Link>
                        <ConfirmButton action={async () => { "use server"; return activarProveedor(p.id, !p.activo); }} confirmText={p.activo ? "¿Desactivar este proveedor?" : "¿Activar este proveedor?"} variant="ghost">{p.activo ? "Desactivar" : "Activar"}</ConfirmButton>
                      </td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
