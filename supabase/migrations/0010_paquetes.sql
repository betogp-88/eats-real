-- Paquetes de Shopify: un SKU de paquete se descompone en productos al sincronizar.
-- Ejecutar COMPLETO después de 0009. Aplica a public (Eats Real) y a maix.
-- También da permisos a la clave de servicio (conector de Claude, Shopify, cron).

-- ===== Paquetes de Shopify (surtidos que se descomponen en productos) — bloque por esquema =====
set search_path to public, public;

create table if not exists paquetes (
  id          uuid primary key default gen_random_uuid(),
  nombre      text not null,
  shopify_sku text not null unique,
  piezas      integer not null check (piezas > 0),
  precio      numeric(12,2),
  activo      boolean not null default true,
  creado_en   timestamptz not null default now()
);

-- Composición fija opcional. Sin renglones, el paquete se reparte parejo entre las frutas activas.
create table if not exists paquete_componentes (
  paquete_id  uuid not null references paquetes(id) on delete cascade,
  producto_id uuid not null references productos(id),
  cantidad    integer not null check (cantidad > 0),
  primary key (paquete_id, producto_id)
);

do $$
declare t text;
begin
  for t in select unnest(array['paquetes','paquete_componentes']) loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "miembros_todo" on public.%I', t);
    execute format('create policy "miembros_todo" on public.%I for all to authenticated using (public.es_miembro(''eats_real'')) with check (public.es_miembro(''eats_real''))', t);
  end loop;
end $$;
grant select, insert, update, delete on paquetes, paquete_componentes to authenticated;

reset search_path;

-- Catálogo de Eats Real en Shopify (eatsreal.com.mx): SKU de cada fruta y paquetes surtidos
update public.productos set shopify_sku = 'Fr12' where sku = 'ER-FRESA'   and coalesce(shopify_sku, '') = '';
update public.productos set shopify_sku = 'Mz12' where sku = 'ER-MANZANA' and coalesce(shopify_sku, '') = '';
update public.productos set shopify_sku = 'Ma12' where sku = 'ER-MANGO'   and coalesce(shopify_sku, '') = '';
update public.productos set shopify_sku = 'Pl12' where sku = 'ER-PLATANO' and coalesce(shopify_sku, '') = '';
update public.productos set shopify_sku = 'Pi12' where sku = 'ER-PINA'    and coalesce(shopify_sku, '') = '';
insert into public.paquetes (nombre, shopify_sku, piezas, precio) values
  ('Paquete de 10 snacks', 'PAQ10', 10, 470),
  ('Paquete de 20 snacks', 'PAQ20', 20, 860),
  ('Paquete de 50 snacks', 'PAQ50', 50, 2050)
on conflict (shopify_sku) do nothing;

-- ===== Paquetes de Shopify (surtidos que se descomponen en productos) — bloque por esquema =====
set search_path to maix, public;

create table if not exists paquetes (
  id          uuid primary key default gen_random_uuid(),
  nombre      text not null,
  shopify_sku text not null unique,
  piezas      integer not null check (piezas > 0),
  precio      numeric(12,2),
  activo      boolean not null default true,
  creado_en   timestamptz not null default now()
);

-- Composición fija opcional. Sin renglones, el paquete se reparte parejo entre las frutas activas.
create table if not exists paquete_componentes (
  paquete_id  uuid not null references paquetes(id) on delete cascade,
  producto_id uuid not null references productos(id),
  cantidad    integer not null check (cantidad > 0),
  primary key (paquete_id, producto_id)
);

do $$
declare t text;
begin
  for t in select unnest(array['paquetes','paquete_componentes']) loop
    execute format('alter table maix.%I enable row level security', t);
    execute format('drop policy if exists "miembros_todo" on maix.%I', t);
    execute format('create policy "miembros_todo" on maix.%I for all to authenticated using (public.es_miembro(''maix'')) with check (public.es_miembro(''maix''))', t);
  end loop;
end $$;
grant select, insert, update, delete on paquetes, paquete_componentes to authenticated;

reset search_path;

-- ===== Clave de servicio (service_role): solo la usan las rutas /api del servidor =====
-- Supabase ya no otorga permisos automáticos en tablas nuevas; sin esto el conector y la
-- sincronización reciben «permission denied».
do $$
declare esq text;
begin
  for esq in select unnest(array['public','maix']) loop
    if exists (select 1 from pg_namespace where nspname = esq) then
      execute format('grant usage on schema %I to service_role', esq);
      execute format('grant all on all tables in schema %I to service_role', esq);
      execute format('grant all on all sequences in schema %I to service_role', esq);
      execute format('grant execute on all functions in schema %I to service_role', esq);
      execute format('alter default privileges in schema %I grant all on tables to service_role', esq);
      execute format('alter default privileges in schema %I grant all on sequences to service_role', esq);
      execute format('alter default privileges in schema %I grant execute on functions to service_role', esq);
    end if;
  end loop;
end $$;
