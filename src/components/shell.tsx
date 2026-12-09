"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { Menu, X, LayoutDashboard, CheckSquare, Factory, Warehouse, ShoppingCart, Receipt, BarChart3, Users, Store, Settings, Route, UserCog, Landmark, Scale, Gauge, Plug, Megaphone } from "lucide-react";
import { moduloDeRuta, puedeVer, nombreRol, type Permisos } from "@/lib/permisos";
import { cn } from "@/lib/utils";
import { logout } from "@/app/(auth)/login/actions";
import { Toast } from "@/components/ui/client";

type Item = { href: string; label: string; icon: typeof Menu; also?: string[] };
const grupos: { titulo: string; items: Item[] }[] = [
  { titulo: "Operación", items: [
    { href: "/", label: "Inicio", icon: LayoutDashboard },
    { href: "/rutas", label: "Rutas y visitas", icon: Route, also: ["/visitas"] },
    { href: "/puntos-venta", label: "Puntos de venta", icon: Store },
    { href: "/pedidos", label: "Pedidos", icon: ShoppingCart },
    { href: "/clientes", label: "Clientes", icon: Users },
    { href: "/tareas", label: "Tareas", icon: CheckSquare },
  ]},
  { titulo: "Producto", items: [
    { href: "/lotes", label: "Producción", icon: Factory, also: ["/maquiladores"] },
    { href: "/inventario", label: "Inventario", icon: Warehouse },
  ]},
  { titulo: "Finanzas", items: [
    { href: "/gastos", label: "Gastos", icon: Receipt },
    { href: "/marketing", label: "Marketing", icon: Megaphone },
    { href: "/resultados", label: "Resultados", icon: BarChart3 },
  ]},
  { titulo: "Dirección", items: [
    { href: "/resumen", label: "Dashboard", icon: Gauge },
    { href: "/consejo", label: "Consejo", icon: Landmark },
    { href: "/legal", label: "Legal", icon: Scale },
  ]},
  { titulo: "Configuración", items: [
    { href: "/productos", label: "Productos y almacén", icon: Settings },
    { href: "/usuarios", label: "Usuarios", icon: UserCog },
    { href: "/integraciones", label: "Integraciones", icon: Plug },
  ]},
];

/** Primer botón visible «Nuevo…» o «Nueva…» del contenido (el que activa la tecla N). */
function botonNuevo() {
  return [...document.querySelectorAll<HTMLElement>("main a, main button")]
    .find((el) => /^\s*\+?\s*nuev[oa]\b/i.test(el.textContent ?? "") && el.offsetParent !== null && !(el as HTMLButtonElement).disabled) ?? null;
}

export function Shell({ email, rol, permisos, nombre, logo, children }: { email?: string; rol: string; permisos: Permisos; nombre: string; logo: ReactNode; children: ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);

  // Tecla N: en cualquier pantalla aprieta el primer botón «Nuevo…» o «Nueva…» del contenido
  useEffect(() => {
    const alPresionar = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "n" || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return;
      if (document.querySelector("dialog[open]")) return;
      const boton = botonNuevo();
      if (boton) { e.preventDefault(); boton.click(); }
    };
    // Marca con «N» el botón que se apretaría; se recalcula cuando cambia el contenido
    let pendiente = 0;
    const marcar = () => {
      cancelAnimationFrame(pendiente);
      pendiente = requestAnimationFrame(() => {
        const boton = botonNuevo();
        document.querySelectorAll("[data-atajo-n]").forEach((el) => { if (el !== boton) el.removeAttribute("data-atajo-n"); });
        if (boton && !boton.hasAttribute("data-atajo-n")) boton.setAttribute("data-atajo-n", "");
      });
    };
    const main = document.querySelector("main");
    const mo = new MutationObserver(marcar);
    if (main) mo.observe(main, { childList: true, subtree: true });
    marcar();
    window.addEventListener("keydown", alPresionar);
    return () => { window.removeEventListener("keydown", alPresionar); mo.disconnect(); cancelAnimationFrame(pendiente); };
  }, []);
  const activo = (href: string, also?: string[]) => href === "/" ? path === "/" : [href, ...(also ?? [])].some((h) => path.startsWith(h));

  return (
    <div className="flex-1 flex min-h-screen">
      <header className="print:hidden md:hidden fixed top-0 inset-x-0 z-30 h-14 sidebar-gradient text-white flex items-center gap-3 px-4 shadow-md">
        <button onClick={() => setOpen(true)} aria-label="Abrir menú" className="p-1 -ml-1"><Menu size={24} /></button>
        {logo}
        <span className="font-bold">{nombre} Admin</span>
      </header>

      {open && <div className="md:hidden fixed inset-0 z-40 bg-black/40" onClick={() => setOpen(false)} />}

      <aside className={cn(
        "print:hidden fixed md:sticky md:top-0 md:h-screen inset-y-0 left-0 z-50 w-64 md:w-[15.5rem] shrink-0 sidebar-gradient text-white flex flex-col transition-transform md:transition-none overflow-y-auto",
        open ? "translate-x-0" : "-translate-x-full md:translate-x-0",
      )}>
        <div className="flex items-center gap-3 px-5 py-5">
          {logo}
          <div className="flex-1">
            <p className="font-bold leading-tight tracking-tight">{nombre}</p>
            <p className="text-xs text-white/60">Admin</p>
          </div>
          <button onClick={() => setOpen(false)} aria-label="Cerrar menú" className="md:hidden p-1"><X size={22} /></button>
        </div>
        <nav className="px-3 space-y-4">
          {grupos.map((g) => ({ ...g, items: g.items.filter((i) => { const m = moduloDeRuta(i.href); return !m || puedeVer(permisos, m); }) })).filter((g) => g.items.length).map((g) => (
            <div key={g.titulo}>
              <p className="px-3 mb-1 text-[11px] uppercase tracking-wider text-white/40">{g.titulo}</p>
              <div className="space-y-0.5">
                {g.items.map(({ href, label, icon: Icon, also }) => (
                  <Link key={href} href={href} onClick={() => setOpen(false)} className={cn(
                    "flex items-center gap-3 rounded-xl px-3 py-2.5 md:py-2 text-sm transition-all",
                    activo(href, also) ? "bg-white/15 text-white font-semibold shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]" : "text-white/70 hover:bg-white/8 hover:text-white hover:translate-x-0.5",
                  )}>
                    <Icon size={18} />{label}
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </nav>
        <div className="mt-auto px-5 py-4 border-t border-white/10">
          <p className="text-xs text-white/60 truncate">{email}</p>
          <p className="text-[11px] text-white/40">{nombreRol(rol)}</p>
          <form action={logout}><button className="text-xs text-white/80 hover:text-white mt-1">Cerrar sesión</button></form>
        </div>
      </aside>

      <main className="flex-1 min-w-0 p-4 pt-18 md:p-8 lg:p-10 max-w-[1500px]">{children}</main>
      <Suspense><Toast /></Suspense>
    </div>
  );
}
