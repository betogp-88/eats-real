// Roles y módulos de la app. Sin dependencias de servidor: se usa también en componentes cliente.

export type Nivel = "ninguno" | "ver" | "editar";
export type Rol = "maestro" | "socio" | "operador" | "marketing" | "rutas";
export type Permisos = Record<string, Nivel>;

export const ROLES: { key: Rol; label: string; descripcion: string }[] = [
  { key: "maestro", label: "Administrador maestro", descripcion: "Todo, incluidos usuarios, permisos y borrado de datos." },
  { key: "socio", label: "Socio", descripcion: "Ve y edita casi todo; consulta usuarios." },
  { key: "operador", label: "Operador", descripcion: "Pedidos, clientes, puntos de venta, rutas, producción, inventario y gastos." },
  { key: "marketing", label: "Marketing", descripcion: "Campañas y gasto de marketing; consulta ventas y clientes." },
  { key: "rutas", label: "Rutas", descripcion: "Sus rutas y visitas a tiendas." },
];
export const nombreRol = (r: string | null | undefined) => ROLES.find((x) => x.key === r)?.label ?? r ?? "—";

export const MODULOS: { key: string; label: string; grupo: string; rutas: string[] }[] = [
  { key: "inicio", label: "Inicio", grupo: "Operación", rutas: ["/"] },
  { key: "pedidos", label: "Pedidos", grupo: "Operación", rutas: ["/pedidos"] },
  { key: "clientes", label: "Clientes", grupo: "Operación", rutas: ["/clientes"] },
  { key: "puntos_venta", label: "Puntos de venta", grupo: "Operación", rutas: ["/puntos-venta"] },
  { key: "rutas", label: "Rutas y visitas", grupo: "Operación", rutas: ["/rutas", "/visitas"] },
  { key: "tareas", label: "Tareas", grupo: "Operación", rutas: ["/tareas"] },
  { key: "produccion", label: "Producción (lotes)", grupo: "Producto", rutas: ["/lotes", "/maquiladores"] },
  { key: "inventario", label: "Inventario", grupo: "Producto", rutas: ["/inventario"] },
  { key: "productos", label: "Productos y almacén", grupo: "Producto", rutas: ["/productos"] },
  { key: "gastos", label: "Gastos", grupo: "Finanzas", rutas: ["/gastos"] },
  { key: "marketing", label: "Marketing", grupo: "Finanzas", rutas: ["/marketing"] },
  { key: "resultados", label: "Resultados", grupo: "Finanzas", rutas: ["/resultados"] },
  { key: "dashboard", label: "Dashboard", grupo: "Dirección", rutas: ["/resumen"] },
  { key: "consejo", label: "Consejo", grupo: "Dirección", rutas: ["/consejo"] },
  { key: "legal", label: "Legal", grupo: "Dirección", rutas: ["/legal"] },
  { key: "usuarios", label: "Usuarios", grupo: "Configuración", rutas: ["/usuarios"] },
  { key: "integraciones", label: "Integraciones", grupo: "Configuración", rutas: ["/integraciones"] },
];

/** Módulo al que pertenece una ruta de la app (null si no aplica, p. ej. /perfil). */
export function moduloDeRuta(path: string): string | null {
  if (path === "/" || path === "") return "inicio";
  const m = MODULOS.find((x) => x.rutas.some((r) => r !== "/" && (path === r || path.startsWith(r + "/") || path.startsWith(r + "?"))));
  return m?.key ?? null;
}

export const puedeVer = (p: Permisos, modulo: string) => p[modulo] === "ver" || p[modulo] === "editar";
export const puedeEditar = (p: Permisos, modulo: string) => p[modulo] === "editar";

/** Primera pantalla que el usuario puede ver (para mandarlo ahí si entra a algo sin permiso). */
export function inicioPara(p: Permisos) {
  const m = MODULOS.find((x) => puedeVer(p, x.key));
  return m ? m.rutas[0] : null;
}

export const todoEditar = (): Permisos => Object.fromEntries(MODULOS.map((m) => [m.key, "editar" as Nivel]));
