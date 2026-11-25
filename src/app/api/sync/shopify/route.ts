import { NextResponse, type NextRequest } from "next/server";
import { sincronizarShopify } from "@/lib/shopify";

export const maxDuration = 60;

/** Lo llama el cron de Vercel (Authorization: Bearer CRON_SECRET). */
export async function GET(req: NextRequest) {
  const secreto = (process.env.CRON_SECRET ?? "").trim();
  const auth = req.headers.get("authorization") ?? "";
  if (!secreto || auth !== `Bearer ${secreto}`) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  try {
    const r = await sincronizarShopify();
    return NextResponse.json({ ok: true, ...r, errores: r.errores.slice(0, 20) });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "Error" }, { status: 500 });
  }
}
