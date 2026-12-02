// Indicadores de marketing a partir de los registros de gasto y resultados (tabla gastos_marketing).

export type Registro = {
  id: string; fecha_inicio: string; fecha_fin: string; canal: string; campana: string | null; campana_id?: string | null;
  monto: number; impresiones?: number | null; alcance?: number | null; clics?: number | null; conversiones?: number | null; ingresos?: number | null; nota?: string | null;
};

export const ESTADOS_CAMPANA: Record<string, { label: string; color: "green" | "orange" | "gray" | "red" }> = {
  planeada: { label: "Planeada", color: "gray" },
  activa: { label: "Activa", color: "green" },
  pausada: { label: "Pausada", color: "orange" },
  terminada: { label: "Terminada", color: "gray" },
};

export const OBJETIVOS = ["Ventas en tienda en línea", "Tráfico al sitio", "Mensajes de WhatsApp", "Reconocimiento de marca", "Seguidores", "Clientes potenciales"];

export function metricas(rs: Registro[]) {
  const suma = (k: keyof Registro) => rs.reduce((s, r) => s + Number(r[k] ?? 0), 0);
  const gasto = suma("monto"), impresiones = suma("impresiones"), alcance = suma("alcance"), clics = suma("clics"), conversiones = suma("conversiones"), ingresos = suma("ingresos");
  return {
    gasto, impresiones, alcance, clics, conversiones, ingresos,
    ctr: impresiones > 0 ? clics / impresiones : null,          // clics ÷ impresiones
    cpc: clics > 0 ? gasto / clics : null,                       // costo por clic
    cpm: impresiones > 0 ? (gasto / impresiones) * 1000 : null,  // costo por mil impresiones
    conversion: clics > 0 ? conversiones / clics : null,         // conversiones ÷ clics
    cpa: conversiones > 0 ? gasto / conversiones : null,         // costo por conversión
    roas: gasto > 0 && ingresos > 0 ? ingresos / gasto : null,   // ingresos ÷ gasto
  };
}

export const fmtPct = (v: number | null, dec = 1) => (v == null ? "—" : `${(v * 100).toFixed(dec)}%`);
export const fmtNum = (v: number | null | undefined) => (v == null || v === 0 ? "—" : new Intl.NumberFormat("es-MX").format(v));
export const fmtX = (v: number | null) => (v == null ? "—" : `${v.toFixed(2)}x`);
