import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseEnv } from "@/lib/supabase/env";

function fallo(msg: string) {
  return new NextResponse(`Error de configuración: ${msg}`, {
    status: 500,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}

// Rutas de descubrimiento OAuth que consultan clientes MCP (claude.ai). La app no ofrece OAuth:
// el conector se autentica con el token en su URL, así que respondemos 404 en lugar de mandar al login.
const RUTAS_OAUTH = /^\/(\.well-known\/|register$|authorize$|token$|oauth\/)/;

export async function proxy(request: NextRequest) {
  if (RUTAS_OAUTH.test(request.nextUrl.pathname)) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  const { url, key } = supabaseEnv();
  if (!url || !key) {
    return fallo("faltan NEXT_PUBLIC_SUPABASE_URL y/o NEXT_PUBLIC_SUPABASE_ANON_KEY en Vercel (Settings → Environment Variables). Después de agregarlas hay que redesplegar.");
  }
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url)) {
    return fallo(`NEXT_PUBLIC_SUPABASE_URL no parece una URL de Supabase válida (valor actual: "${url}"). Debe ser como https://abcdefgh.supabase.co`);
  }

  try {
    const reqHeaders = new Headers(request.headers);
    reqHeaders.set("x-ruta-actual", request.nextUrl.pathname);
    let response = NextResponse.next({ request: { headers: reqHeaders } });

    const supabase = createServerClient(url, key, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request: { headers: reqHeaders } });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    });

    const {
      data: { user },
    } = await supabase.auth.getUser();

    const isLogin = request.nextUrl.pathname.startsWith("/login");
    if (!user && !isLogin) {
      const dest = request.nextUrl.clone();
      dest.pathname = "/login";
      return NextResponse.redirect(dest);
    }
    if (user && isLogin) {
      const dest = request.nextUrl.clone();
      dest.pathname = "/";
      return NextResponse.redirect(dest);
    }
    return response;
  } catch (e) {
    return fallo(e instanceof Error ? `${e.name}: ${e.message}` : String(e));
  }
}

export const config = {
  matcher: ["/((?!api/|_next/static|_next/image|favicon.ico|logos/|plantillas/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
