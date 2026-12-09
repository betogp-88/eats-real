# Eats Real Admin

Administrador interno de Eats Real: producción por lotes, inventario, ventas por canal, despacho con costo por lote, marketing, gastos y estado de resultados.

Diseño completo en [`docs/DISENO.md`](docs/DISENO.md). Identidad visual en [`docs/brand/`](docs/brand/README.md).

## Stack

Next.js (App Router) · TypeScript · Tailwind · Supabase (Postgres + Auth) · Vercel.

## Puesta en marcha

### 1. Base de datos (Supabase)

1. Crea un proyecto en [supabase.com](https://supabase.com).
2. En **SQL Editor**, ejecuta en orden `supabase/migrations/0001_init.sql`, `supabase/seed.sql`, `supabase/migrations/0002_clientes_puntos_venta.sql`, `supabase/migrations/0003_tareas.sql`, `supabase/migrations/0004_membresias.sql`, `supabase/migrations/0006_zona_puntos_venta.sql`, `supabase/migrations/0007_rutas_visitas.sql`, `supabase/migrations/0008_consejo_legal.sql`, `supabase/migrations/0009_dashboard.sql`, `supabase/migrations/0010_paquetes.sql`, `supabase/migrations/0011_envios.sql`, `supabase/migrations/0012_recepciones.sql`, `supabase/migrations/0013_pruebas.sql`, `supabase/migrations/0014_roles_gastos_marketing.sql` y `supabase/migrations/0015_reinicio_where.sql`.
3. En **Authentication → Users**, crea los usuarios de los socios (correo y contraseña). No hay registro público.
4. En **Settings → API** copia la URL del proyecto y la clave `anon`.

### 2. App

```bash
cp .env.example .env.local   # pon la URL y la clave anon
npm install
npm run dev                  # http://localhost:3000
```

### 3. Vercel

Importa el repo en Vercel y define las mismas dos variables de entorno (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`) como tipo **Config**.

Para que cada push despliegue solo aunque el commit no sea de un miembro del equipo de Vercel: crea un **Deploy Hook** en cada proyecto de Vercel (Settings → Git → Deploy Hooks) y guárdalos en GitHub como secretos `VERCEL_DEPLOY_HOOK_EATS_REAL` y `VERCEL_DEPLOY_HOOK_MAIX` (Settings → Secrets and variables → Actions). El workflow `.github/workflows/deploy.yml` los llama en cada push y también se puede lanzar a mano desde la pestaña Actions.

## Flujo de uso

1. **Producción**: registra cada lote con sus costos y márcalo como recibido en almacén. Eso da entrada al inventario y fija el costo por bolsa.
2. **Pedidos**: captura ventas directas (el cliente se busca por nombre o celular y se crea si no existe), ventas a puntos de venta, o importa el reporte de Amazon. «Guardar y despachar» descuenta inventario del lote más próximo a caducar.
3. **Clientes**: lista ordenada por días sin comprar, con enlace a WhatsApp para dar seguimiento.
4. **Puntos de venta y rutas**: tiendas agrupadas en rutas con día y frecuencia de visita. En cada visita se cuenta lo que queda, se registra la venta, se cobra (efectivo, transferencia o pendiente), se repone y se toman fotos. Importación masiva desde CSV.
5. **Gastos y marketing**: captura mensual que alimenta el estado de resultados.
6. **Resultados**: estado de resultados mensual y margen por producto y canal.
7. **Tareas**: pendientes personales o asignados a otro socio, con prioridad y fecha límite.
8. **Consejo**: metas del año (ventas medidas por el sistema y metas manuales), junta mensual con números automáticos del mes, minuta por área (ventas, canales, gastos, marketing, operaciones, RH), compromisos con responsable y fecha, e imprimible.
9. **Dashboard**: la pantalla del miércoles. Ventas del mes contra la escalera de metas, ritmo y proyección, márgenes contra meta, canales contra meta, productos (costo real, precios por canal, margen, inventario con alerta), marketing contra presupuesto (costo por cliente nuevo, ROAS, recompra), web, puntos de venta, tareas de la junta y la nota semanal.
10. **Integraciones**: conector de Claude (MCP) con tokens por usuario, y sincronización diaria con Shopify.
11. **Legal**: actas constitutivas y de asamblea, fiscal, bancario, contratos con tiendas y retailers, permisos; datos de la empresa y cuentas bancarias. Avisa contratos por vencer.

## Conector de Claude y Shopify

Variables de servidor en Vercel (sin `NEXT_PUBLIC_`): `SUPABASE_SERVICE_ROLE_KEY` (obligatoria para el conector y la sincronización), `CRON_SECRET` (cron de Vercel), `SHOPIFY_SHOP` más `SHOPIFY_CLIENT_ID`/`SHOPIFY_CLIENT_SECRET` (app del Dev Dashboard) o `SHOPIFY_ADMIN_TOKEN` (token fijo), opcionales. En la app, **Configuración → Integraciones** crea tokens del conector y muestra cómo agregarlo en Claude; la URL del conector es `https://<tu-app>/api/mcp/<token>`. Herramientas disponibles: `get_resumen`, `get_metas`, `get_productos`, `get_puntos_venta`, `get_tareas`, `get_notas`, `get_pedidos`, `set_meta`, `registrar_ventas`, `registrar_costo`, `registrar_gasto`, `registrar_marketing`, `registrar_web`, `upsert_punto_venta`, `sincronizar_shopify`, `publicar_inventario_shopify`, `crear_tarea`, `actualizar_tarea`, `agregar_nota`.

## Varias empresas (Maix, etc.)

El mismo código sirve a varias empresas: cada una con su esquema en el mismo proyecto de Supabase, su proyecto de Vercel y sus variables de marca. Guía completa en [`supabase/empresas/README.md`](supabase/empresas/README.md).

## Estructura

```
supabase/migrations/   esquema SQL (tablas, vistas, funciones de negocio, RLS)
supabase/seed.sql      ubicaciones y productos iniciales
src/app/(auth)/login   inicio de sesión
src/app/(app)/         módulos: productos, lotes, inventario, pedidos, marketing, gastos, resultados
src/lib/supabase/      clientes de Supabase (server y browser)
src/lib/amazon.ts      parser del reporte de pedidos de Amazon
src/proxy.ts           protección de rutas (redirige a /login sin sesión)
```

## Comandos

```bash
npm run dev     # desarrollo
npm run build   # build de producción
npm run lint    # eslint
```
Deploy inicial
