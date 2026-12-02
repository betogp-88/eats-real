import Link from "next/link";
import { nombreMes } from "@/lib/consejo";
import { sumarMeses } from "@/lib/meses";

/** Selector de mes con flechas; navega con ?mes=YYYY-MM sobre la ruta base. */
export function SelectorMes({ mes, base }: { mes: string; base: string }) {
  const link = (m: string) => `${base}?mes=${m}`;
  return (
    <div className="flex items-center gap-1 rounded-xl border border-line bg-white p-1">
      <Link href={link(sumarMeses(mes, -1))} className="px-2.5 py-1.5 rounded-lg hover:bg-muted text-sm" aria-label="Mes anterior">‹</Link>
      <span className="px-2 text-sm font-semibold min-w-32 text-center">{nombreMes(mes)}</span>
      <Link href={link(sumarMeses(mes, 1))} className="px-2.5 py-1.5 rounded-lg hover:bg-muted text-sm" aria-label="Mes siguiente">›</Link>
    </div>
  );
}
