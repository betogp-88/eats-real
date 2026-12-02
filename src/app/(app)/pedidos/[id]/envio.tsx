import { Field } from "@/components/ui";

export const PAQUETERIAS = ["Estafeta", "DHL Express", "FedEx", "Paquetexpress", "99minutos", "Correos de México", "J&T Express", "Uber / mensajero", "Otra"];

/** Campos de envío (paquetería, guía, enlace) y opciones para Shopify. Se usan dentro de un formulario. */
export function CamposEnvio({ esShopify, paqueteria, guia, guiaUrl }: { esShopify: boolean; paqueteria?: string | null; guia?: string | null; guiaUrl?: string | null }) {
  return (
    <div className="rounded-lg border border-line p-3 space-y-3">
      <div className="grid sm:grid-cols-3 gap-3">
        <Field label="Paquetería">
          <select name="paqueteria" defaultValue={paqueteria ?? ""}>
            <option value="">—</option>
            {PAQUETERIAS.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </Field>
        <Field label="Número de guía"><input name="guia" defaultValue={guia ?? ""} placeholder="Opcional" /></Field>
        <Field label="Enlace de rastreo" hint="Solo si la paquetería no es conocida"><input name="guia_url" type="url" defaultValue={guiaUrl ?? ""} placeholder="https://…" /></Field>
      </div>
      {esShopify && (
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" name="a_shopify" defaultChecked className="w-4 h-4" /> Marcar como enviado en Shopify</label>
          <label className="flex items-center gap-2"><input type="checkbox" name="notificar" defaultChecked className="w-4 h-4" /> Avisar al cliente por correo con la guía</label>
        </div>
      )}
    </div>
  );
}
