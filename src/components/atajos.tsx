"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Atajos de teclado: una tecla abre una ruta, salvo cuando se está escribiendo en un campo. */
export function Atajos({ teclas }: { teclas: Record<string, string> }) {
  const router = useRouter();
  useEffect(() => {
    const alPresionar = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return;
      if (document.querySelector("dialog[open]")) return;
      const destino = teclas[e.key.toLowerCase()];
      if (destino) { e.preventDefault(); router.push(destino); }
    };
    window.addEventListener("keydown", alPresionar);
    return () => window.removeEventListener("keydown", alPresionar);
  }, [teclas, router]);
  return null;
}

/** Tecla visible junto a un botón. */
export function Tecla({ children }: { children: string }) {
  return <kbd className="hidden md:inline-block ml-1.5 rounded border border-current/30 px-1 text-[10px] leading-4 opacity-70 font-sans">{children}</kbd>;
}
