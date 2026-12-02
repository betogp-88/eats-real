import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, Card } from "@/components/ui";
import { PaqueteForm } from "../../paquete-form";

export default async function PaquetePage({ params }: PageProps<"/productos/paquetes/[id]">) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: productos } = await supabase.from("productos").select("id, nombre").eq("activo", true).order("nombre");
  if (id === "nuevo") {
    return (<><PageHeader title="Nuevo paquete" back={{ href: "/productos", label: "Productos" }} /><Card><PaqueteForm productos={productos ?? []} composicion={{}} /></Card></>);
  }
  const [{ data: paquete }, { data: comp }] = await Promise.all([
    supabase.from("paquetes").select("id, nombre, shopify_sku, piezas, precio, activo").eq("id", id).maybeSingle(),
    supabase.from("paquete_componentes").select("producto_id, cantidad").eq("paquete_id", id),
  ]);
  if (!paquete) notFound();
  const composicion = Object.fromEntries((comp ?? []).map((c) => [c.producto_id, c.cantidad]));
  return (<><PageHeader title={paquete.nombre} subtitle={`SKU Shopify ${paquete.shopify_sku}`} back={{ href: "/productos", label: "Productos" }} /><Card><PaqueteForm paquete={paquete} productos={productos ?? []} composicion={composicion} /></Card></>);
}
