import Link from "next/link";
import { cn } from "@/lib/utils";
import type { ComponentProps, ReactNode } from "react";

type Variant = "primary" | "secondary" | "accent" | "ghost" | "danger";
const variants: Record<Variant, string> = {
  primary: "bg-brand text-white hover:bg-brand/90 shadow-sm hover:shadow-md",
  secondary: "bg-white border border-line text-ink hover:bg-muted hover:border-ink-soft/30",
  accent: "bg-accent text-white hover:bg-accent/90 shadow-[0_6px_20px_-6px_var(--brand-accent)] hover:-translate-y-px",
  ghost: "text-ink-soft hover:bg-muted hover:text-ink",
  danger: "bg-white border border-red-200 text-red-700 hover:bg-red-50",
};
const base = "inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all duration-150 disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap active:scale-[0.98]";

export function Button({ variant = "primary", className, ...props }: ComponentProps<"button"> & { variant?: Variant }) {
  return <button className={cn(base, variants[variant], className)} {...props} />;
}

export function LinkButton({ variant = "primary", className, ...props }: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link className={cn(base, variants[variant], className)} {...props} />;
}

export function Card({ className, children, title, actions, padded = true }: { className?: string; children: ReactNode; title?: ReactNode; actions?: ReactNode; padded?: boolean }) {
  return (
    <section className={cn("card fade-up", className)}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-line/70">
          <h2 className="font-semibold text-ink tracking-tight">{title}</h2>
          <div className="flex items-center gap-2">{actions}</div>
        </header>
      )}
      <div className={cn("overflow-x-auto", padded && "p-5")}>{children}</div>
    </section>
  );
}

export function PageHeader({ title, subtitle, actions, back }: { title: string; subtitle?: string; actions?: ReactNode; back?: { href: string; label: string } }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-6 md:mb-8 fade-up">
      <div className="min-w-0">
        {back && <Link href={back.href} className="text-xs font-medium text-ink-soft hover:text-brand">← {back.label}</Link>}
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-brand truncate">{title}</h1>
        {subtitle && <p className="text-sm text-ink-soft mt-1.5 max-w-3xl">{subtitle}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">{actions}</div>
    </div>
  );
}

const badgeColors: Record<string, string> = {
  green: "bg-brand-light/20 text-brand ring-1 ring-brand-light/30",
  orange: "bg-accent-soft/50 text-orange-800 ring-1 ring-accent/30",
  gray: "bg-muted text-ink-soft ring-1 ring-line",
  red: "bg-red-50 text-red-700 ring-1 ring-red-200",
};
export type BadgeColor = keyof typeof badgeColors;
export function Badge({ color = "gray", children }: { color?: BadgeColor; children: ReactNode }) {
  return <span className={cn("inline-block rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap", badgeColors[color])}>{children}</span>;
}

export function Field({ label, children, className, hint }: { label: string; children: ReactNode; className?: string; hint?: string }) {
  return (
    <div className={className}>
      <label>{label}</label>
      {children}
      {hint && <p className="text-xs text-ink-soft mt-1">{hint}</p>}
    </div>
  );
}

/** Interruptor sí/no (checkbox estilizado). */
export function Switch({ label, className, ...props }: ComponentProps<"input"> & { label: ReactNode }) {
  return (
    <label className={cn("inline-flex items-center gap-3 cursor-pointer select-none text-sm text-ink mb-0", className)}>
      <span className="relative inline-flex">
        <input type="checkbox" className="peer sr-only" {...props} />
        <span className="w-10 h-6 rounded-full bg-line transition peer-checked:bg-brand peer-focus-visible:ring-2 peer-focus-visible:ring-brand-light/50 peer-disabled:opacity-50" />
        <span className="absolute left-1 top-1 w-4 h-4 rounded-full bg-white shadow transition peer-checked:translate-x-4" />
      </span>
      <span>{label}</span>
    </label>
  );
}

/** Input de pesos: muestra el signo $ y acepta centavos. */
export function MoneyInput({ className, ...props }: ComponentProps<"input">) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-ink-soft">$</span>
      <input type="number" step="0.01" min="0" inputMode="decimal" className={cn("!pl-8", className)} {...props} />
    </div>
  );
}

/** Input de porcentaje: muestra el signo %. */
export function PercentInput({ className, ...props }: ComponentProps<"input">) {
  return (
    <div className="relative">
      <input type="number" step="0.1" min="0" max="100" inputMode="decimal" className={cn("!pr-9", className)} {...props} />
      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-ink-soft">%</span>
    </div>
  );
}

export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="text-sm text-ink-soft py-10 text-center">
      <p>{children}</p>
      {action && <div className="mt-3 flex justify-center">{action}</div>}
    </div>
  );
}

export function Stat({ label, value, hint, color }: { label: string; value: string; hint?: string; color?: "brand" | "red" | "ink" | "accent" }) {
  const bar = color === "red" ? "bg-red-500" : color === "accent" ? "bg-accent" : color === "ink" ? "bg-ink-soft/40" : "bg-brand-light";
  return (
    <div className="card card-hover fade-up p-4 md:p-5 relative overflow-hidden">
      <span className={cn("absolute left-0 top-4 bottom-4 w-1 rounded-r-full", bar)} />
      <p className="text-[11px] uppercase tracking-wider text-ink-soft font-semibold pl-2">{label}</p>
      <p className={cn("text-2xl md:text-[1.75rem] leading-tight font-bold mt-1.5 pl-2 tracking-tight", color === "red" ? "text-red-600" : color === "ink" ? "text-ink" : color === "accent" ? "text-accent" : "text-brand")}>{value}</p>
      {hint && <p className="text-xs text-ink-soft mt-1.5 pl-2">{hint}</p>}
    </div>
  );
}

export function Alert({ kind = "error", children }: { kind?: "error" | "ok"; children: ReactNode }) {
  return (
    <div className={cn("rounded-xl px-3.5 py-2.5 text-sm", kind === "error" ? "bg-red-50 text-red-700 border border-red-200" : "bg-brand-light/15 text-brand border border-brand-light/40")}>
      {children}
    </div>
  );
}

/** Pestañas por enlace (para sub-secciones y filtros). */
export function Tabs({ items, current }: { items: { href: string; label: string; key: string }[]; current: string }) {
  return (
    <div className="inline-flex gap-1 rounded-xl bg-muted/70 p-1 mb-5 overflow-x-auto max-w-full">
      {items.map((t) => (
        <Link key={t.key} href={t.href} className={cn("px-3.5 py-1.5 text-sm whitespace-nowrap rounded-lg transition", t.key === current ? "bg-white text-brand font-semibold shadow-sm" : "text-ink-soft hover:text-ink")}>
          {t.label}
        </Link>
      ))}
    </div>
  );
}

/** Chips de filtro por enlace. */
export function Chip({ href, active, children }: { href: string; active: boolean; children: ReactNode }) {
  return <Link href={href} className={cn("rounded-full px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition", active ? "bg-brand text-white shadow-sm" : "bg-white border border-line text-ink-soft hover:bg-muted hover:text-ink")}>{children}</Link>;
}

/** Panel desplegable para acciones secundarias. */
export function Panel({ title, children, open }: { title: string; children: ReactNode; open?: boolean }) {
  return (
    <details className="group card" open={open}>
      <summary className="cursor-pointer select-none px-5 py-3.5 font-semibold text-ink flex items-center justify-between tracking-tight">
        {title}<span className="text-ink-soft text-xs group-open:rotate-180 transition">▼</span>
      </summary>
      <div className="p-5 border-t border-line/70">{children}</div>
    </details>
  );
}

export function WhatsApp({ telefono, children }: { telefono: string | null | undefined; children?: ReactNode }) {
  if (!telefono) return null;
  const digits = telefono.replace(/\D/g, "");
  const num = digits.length === 10 ? "52" + digits : digits;
  return <a href={`https://wa.me/${num}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-brand hover:underline text-sm">{children ?? "WhatsApp"}</a>;
}
