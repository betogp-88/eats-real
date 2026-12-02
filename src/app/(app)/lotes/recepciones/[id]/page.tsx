import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, Card, Badge, Stat, LinkButton } from "@/components/ui";
import { money, num, fecha, ESTADOS_LOTE } from "@/lib/utils";

const colorEstado = { borrador: "gray", recibido: "green", cerrado: "orange" } as const;

export default async function RecepcionPage({ params }: PageProps<"/lotes/recepciones/[id]">) {
  const { id } = await params;
  const supabase = await createClient();
  const [{ data: rec }, { data: lotes }] = await Promise.all([
    supabase.from("recepciones").select("id, codigo, fecha, notas, maquiladores(nombre)").eq("id", id).maybeSingle(),
    supabase.from("lotes").select("id, codigo, bolsas_finales, costo_total, costo_unitario, estado, fecha_caducidad, productos(nombre), lote_costos(concepto, monto)").eq("recepcion_id", id).order("codigo"),
  ]);
  if (!rec) notFound();
  type L = NonNullable<typeof lotes>[number] & { productos: { nombre: string } | null; lote_costos: { concepto: string; monto: number }[] };
  const lista = (lotes ?? []) as unknown as L[];
  const bolsas = lista.reduce((s, l) => s + l.bolsas_finales, 0);
  const total = lista.reduce((s, l) => s + Number(l.costo_total), 0);
  const conceptos = [...new Set(lista.flatMap((l) => l.lote_costos.map((c) => c.concepto)))];
  const porConcepto = (l: L, c: string) => l.lote_costos.filter((x) => x.concepto === c).reduce((s, x) => s + Number(x.monto), 0);
  const maquilador = (rec.maquiladores as unknown as { nombre: string } | null)?.nombre;

  return (
    <>
      <PageHeader title={`Envío ${rec.codigo}`} subtitle={[maquilador, fecha(rec.fecha)].filter(Boolean).join(" · ")} back={{ href: "/lotes", label: "Producción" }} actions={<LinkButton href="/lotes/nuevo" variant="secondary">Nuevo envío</LinkButton>} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <Stat label="Productos" value={num(lista.length)} />
        <Stat label="Bolsas" value={num(bolsas)} />
        <Stat label="Costo del envío" value={money(total)} />
        <Stat label="Promedio por bolsa" value={bolsas ? money(total / bolsas) : "—"} hint="Ponderado por bolsas" />
      </div>
      <Card title="Costo por producto" padded={false}>
        <div className="overflow-x-auto">
          <table>
            <thead><tr><th>Lote</th><th>Producto</th><th className="text-right">Bolsas</th>{conceptos.map((c) => <th key={c} className="text-right">{c}</th>)}<th className="text-right">Total</th><th className="text-right">Por bolsa</th><th>Estado</th></tr></thead>
            <tbody>
              {lista.map((l) => (
                <tr key={l.id}>
                  <td><Link href={`/lotes/${l.id}`} className="font-medium text-brand hover:underline">{l.codigo}</Link></td>
                  <td>{l.productos?.nombre}</td>
                  <td className="text-right">{num(l.bolsas_finales)}</td>
                  {conceptos.map((c) => <td key={c} className="text-right text-ink-soft">{porConcepto(l, c) ? money(porConcepto(l, c)) : "—"}</td>)}
                  <td className="text-right">{money(l.costo_total)}</td>
                  <td className="text-right font-semibold text-brand">{money(l.costo_unitario)}</td>
                  <td><Badge color={colorEstado[l.estado as keyof typeof colorEstado]}>{ESTADOS_LOTE[l.estado]}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      {rec.notas && <p className="text-sm text-ink-soft mt-4">{rec.notas}</p>}
    </>
  );
}
