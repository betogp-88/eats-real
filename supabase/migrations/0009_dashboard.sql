-- Dashboard semanal: metas mensuales por canal, presupuestos, web, notas y tokens del conector.
-- Ejecutar COMPLETO después de 0008. Aplica a public (Eats Real) y a maix.

-- ===== Dashboard semanal, metas mensuales por canal, presupuestos, web, notas y tokens — bloque por esquema =====
set search_path to public, public;

-- Productos: categoría, precios por canal y mínimo de inventario
alter table productos add column if not exists categoria text not null default 'fruta' check (categoria in ('fruta','polvo','otro'));
alter table productos add column if not exists precio_web numeric(12,2);
alter table productos add column if not exists precio_amazon numeric(12,2);
alter table productos add column if not exists minimo integer not null default 0;

-- Canal nuevo: eventos y carritos
alter table pedidos drop constraint if exists pedidos_canal_check;
alter table pedidos add constraint pedidos_canal_check
  check (canal in ('shopify','amazon','directa','consignacion','punto_venta','evento'));

-- Puntos de venta: ciudad y fecha de alta
alter table puntos_venta add column if not exists ciudad text;
alter table puntos_venta add column if not exists fecha_alta date default current_date;
update puntos_venta set fecha_alta = creado_en::date where fecha_alta is null;

-- Metas mensuales por canal (la escalera). canal: 'total' | shopify | amazon | punto_venta | directa | evento | 'polvo' (categoría)
create table if not exists metas_mensuales (
  mes date not null,
  canal text not null,
  monto numeric(14,2) not null default 0,
  primary key (mes, canal)
);

-- Metas de indicadores (margen bruto, margen neto, puntos de venta activos, etc.)
create table if not exists metas_indicadores (
  clave text primary key,              -- margen_bruto_pct, margen_neto_pct, puntos_venta_activos, ticket_promedio, recompra_pct
  valor numeric(14,2) not null,
  nota text
);

-- Presupuestos mensuales por categoría de gasto o canal de marketing
create table if not exists presupuestos (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('gasto','marketing')),
  categoria text not null,             -- misma etiqueta que en gastos.categoria o gastos_marketing.canal
  monto_mensual numeric(12,2) not null default 0,
  por_cliente_nuevo numeric(12,2) not null default 0,   -- p. ej. pauta: 2000 + 5 por cliente nuevo
  nota text,
  unique (tipo, categoria)
);

-- Métricas diarias de la tienda en línea
create table if not exists web_diario (
  fecha date primary key,
  visitas integer,
  conversion numeric(6,3),             -- porcentaje, p. ej. 1.8
  carritos_abandonados integer,
  pedidos integer,
  ventas numeric(12,2),
  fuente text not null default 'manual' check (fuente in ('manual','shopify')),
  actualizado_en timestamptz not null default now()
);

-- Notas semanales (de Claude o de las personas)
create table if not exists notas (
  id uuid primary key default gen_random_uuid(),
  fecha date not null default current_date,
  autor_id uuid references public.perfiles(id),
  autor_nombre text not null default 'Claude',
  tipo text not null default 'semanal' check (tipo in ('semanal','junta','general')),
  texto text not null,
  creado_en timestamptz not null default now()
);
create index if not exists notas_fecha_idx on notas (fecha desc);

-- Tokens del conector (MCP). Se guarda el hash, nunca el token.
create table if not exists api_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.perfiles(id) on delete cascade,
  nombre text not null,
  token_hash text not null unique,
  creado_en timestamptz not null default now(),
  ultimo_uso timestamptz,
  activo boolean not null default true
);

-- Bitácora de sincronizaciones ya existe (sync_log).

-- Seguridad
do $$
declare t text;
begin
  for t in select unnest(array['metas_mensuales','metas_indicadores','presupuestos','web_diario','notas','api_tokens']) loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "admins_todo" on public.%I', t);
    execute format('create policy "admins_todo" on public.%I for all to authenticated using (public.es_admin(''eats_real'')) with check (public.es_admin(''eats_real''))', t);
  end loop;
end $$;
grant select, insert, update, delete on metas_mensuales, metas_indicadores, presupuestos, web_diario, notas, api_tokens to authenticated;

-- Valores iniciales de indicadores (se editan en la app)
insert into metas_indicadores (clave, valor, nota) values
  ('margen_bruto_pct', 50, 'Utilidad bruta / ventas netas'),
  ('margen_neto_pct', 20, 'Utilidad operativa / ventas netas'),
  ('puntos_venta_activos', 20, 'Puntos de venta activos al cierre')
on conflict (clave) do nothing;

reset search_path;

-- Escalera de metas de Eats Real (dic 2026 → jul 2027) y reparto por canal de julio
insert into public.metas_mensuales (mes, canal, monto) values
  ('2026-12-01','total',10000),('2027-01-01','total',15000),('2027-02-01','total',20000),('2027-03-01','total',27000),
  ('2027-04-01','total',35000),('2027-05-01','total',42000),('2027-06-01','total',50000),('2027-07-01','total',60000),
  ('2027-07-01','amazon',25000),('2027-07-01','punto_venta',15000),('2027-07-01','shopify',10000),('2027-07-01','evento',6000),('2027-07-01','polvo',4000)
on conflict (mes, canal) do nothing;
insert into public.presupuestos (tipo, categoria, monto_mensual, por_cliente_nuevo, nota) values
  ('marketing','Meta',2000,5,'Pauta: 2,000 fijos + 5 por cliente nuevo'),
  ('marketing','Amazon Ads',3000,0,null),
  ('marketing','Community manager',2000,0,null)
on conflict (tipo, categoria) do nothing;

-- ===== Dashboard semanal, metas mensuales por canal, presupuestos, web, notas y tokens — bloque por esquema =====
set search_path to maix, public;

-- Productos: categoría, precios por canal y mínimo de inventario
alter table productos add column if not exists categoria text not null default 'fruta' check (categoria in ('fruta','polvo','otro'));
alter table productos add column if not exists precio_web numeric(12,2);
alter table productos add column if not exists precio_amazon numeric(12,2);
alter table productos add column if not exists minimo integer not null default 0;

-- Canal nuevo: eventos y carritos
alter table pedidos drop constraint if exists pedidos_canal_check;
alter table pedidos add constraint pedidos_canal_check
  check (canal in ('shopify','amazon','directa','consignacion','punto_venta','evento'));

-- Puntos de venta: ciudad y fecha de alta
alter table puntos_venta add column if not exists ciudad text;
alter table puntos_venta add column if not exists fecha_alta date default current_date;
update puntos_venta set fecha_alta = creado_en::date where fecha_alta is null;

-- Metas mensuales por canal (la escalera). canal: 'total' | shopify | amazon | punto_venta | directa | evento | 'polvo' (categoría)
create table if not exists metas_mensuales (
  mes date not null,
  canal text not null,
  monto numeric(14,2) not null default 0,
  primary key (mes, canal)
);

-- Metas de indicadores (margen bruto, margen neto, puntos de venta activos, etc.)
create table if not exists metas_indicadores (
  clave text primary key,              -- margen_bruto_pct, margen_neto_pct, puntos_venta_activos, ticket_promedio, recompra_pct
  valor numeric(14,2) not null,
  nota text
);

-- Presupuestos mensuales por categoría de gasto o canal de marketing
create table if not exists presupuestos (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('gasto','marketing')),
  categoria text not null,             -- misma etiqueta que en gastos.categoria o gastos_marketing.canal
  monto_mensual numeric(12,2) not null default 0,
  por_cliente_nuevo numeric(12,2) not null default 0,   -- p. ej. pauta: 2000 + 5 por cliente nuevo
  nota text,
  unique (tipo, categoria)
);

-- Métricas diarias de la tienda en línea
create table if not exists web_diario (
  fecha date primary key,
  visitas integer,
  conversion numeric(6,3),             -- porcentaje, p. ej. 1.8
  carritos_abandonados integer,
  pedidos integer,
  ventas numeric(12,2),
  fuente text not null default 'manual' check (fuente in ('manual','shopify')),
  actualizado_en timestamptz not null default now()
);

-- Notas semanales (de Claude o de las personas)
create table if not exists notas (
  id uuid primary key default gen_random_uuid(),
  fecha date not null default current_date,
  autor_id uuid references public.perfiles(id),
  autor_nombre text not null default 'Claude',
  tipo text not null default 'semanal' check (tipo in ('semanal','junta','general')),
  texto text not null,
  creado_en timestamptz not null default now()
);
create index if not exists notas_fecha_idx on notas (fecha desc);

-- Tokens del conector (MCP). Se guarda el hash, nunca el token.
create table if not exists api_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.perfiles(id) on delete cascade,
  nombre text not null,
  token_hash text not null unique,
  creado_en timestamptz not null default now(),
  ultimo_uso timestamptz,
  activo boolean not null default true
);

-- Bitácora de sincronizaciones ya existe (sync_log).

-- Seguridad
do $$
declare t text;
begin
  for t in select unnest(array['metas_mensuales','metas_indicadores','presupuestos','web_diario','notas','api_tokens']) loop
    execute format('alter table maix.%I enable row level security', t);
    execute format('drop policy if exists "admins_todo" on maix.%I', t);
    execute format('create policy "admins_todo" on maix.%I for all to authenticated using (public.es_admin(''maix'')) with check (public.es_admin(''maix''))', t);
  end loop;
end $$;
grant select, insert, update, delete on metas_mensuales, metas_indicadores, presupuestos, web_diario, notas, api_tokens to authenticated;

-- Valores iniciales de indicadores (se editan en la app)
insert into metas_indicadores (clave, valor, nota) values
  ('margen_bruto_pct', 50, 'Utilidad bruta / ventas netas'),
  ('margen_neto_pct', 20, 'Utilidad operativa / ventas netas'),
  ('puntos_venta_activos', 20, 'Puntos de venta activos al cierre')
on conflict (clave) do nothing;

reset search_path;
