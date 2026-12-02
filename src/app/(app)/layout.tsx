import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Shell } from "@/components/shell";
import { Logo } from "@/components/logo";
import { empresa } from "@/lib/empresa";
import { logout } from "@/app/(auth)/login/actions";
import { sesion } from "@/lib/sesion";
import { moduloDeRuta, puedeVer, inicioPara, MODULOS } from "@/lib/permisos";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const { user, rol, permisos } = await sesion();

  if (!rol) {
    return (
      <main className="flex-1 flex items-center justify-center p-6">
        <div className="max-w-md rounded-2xl bg-card border border-line shadow-sm p-8 text-center space-y-4">
          <Logo size={72} className="mx-auto" />
          <h1 className="text-xl font-bold text-brand">Sin acceso a {empresa.nombre}</h1>
          <p className="text-sm text-ink-soft">Tu usuario <strong>{user?.email}</strong> existe, pero no tiene acceso a esta empresa. Pide a un administrador que te agregue en Usuarios.</p>
          <form action={logout}><button className="text-sm text-brand hover:underline">Cerrar sesión</button></form>
        </div>
      </main>
    );
  }

  // Cada pantalla pertenece a un módulo; sin permiso de ver se manda a la primera que sí puede ver
  const path = (await headers()).get("x-ruta-actual") ?? "";
  const modulo = moduloDeRuta(path);
  if (modulo && !puedeVer(permisos, modulo)) {
    const destino = inicioPara(permisos);
    if (destino && destino !== path) redirect(destino);
  }
  const soloLectura = modulo ? permisos[modulo] === "ver" : false;

  return (
    <Shell email={user?.email} rol={rol} permisos={permisos} nombre={empresa.nombre} logo={<Logo size={44} className="bg-white/10 p-0.5 shrink-0" />}>
      {soloLectura && (
        <div className="print:hidden mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800">
          Estás en modo consulta en {MODULOS.find((m) => m.key === modulo)?.label}: puedes ver la información, pero no guardar cambios.
        </div>
      )}
      {children}
    </Shell>
  );
}
