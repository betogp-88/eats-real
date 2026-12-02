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

-- Resto del catálogo de Shopify (no listado en la web). Entran inactivos con el precio de la tienda:
-- se activan en Productos cuando se vendan. El SKU de Shopify es el mismo que el interno, salvo Piña con chile (PiC12).
insert into public.productos (sku, nombre, presentacion, precio_lista, shopify_sku, categoria, activo) values
  ('ER-MANGO-G',         'Mango empaque grande',             'Empaque grande', 170, 'ER-MANGO-G',         'fruta', false),
  ('ER-PINA-G',          'Piña tamaño grande',               'Empaque grande', 170, 'ER-PINA-G',          'fruta', false),
  ('ER-FRESA-G',         'Fresa empaque grande',             'Empaque grande', 170, 'ER-FRESA-G',         'fruta', false),
  ('ER-PLATANO-G',       'Plátano tamaño grande',            'Empaque grande', 170, 'ER-PLATANO-G',       'fruta', false),
  ('ER-MANZANA-G',       'Manzana tamaño grande',            'Empaque grande', 170, 'ER-MANZANA-G',       'fruta', false),
  ('ER-MANGO-CH-G',      'Mango con chile tamaño grande',    'Empaque grande', 170, 'ER-MANGO-CH-G',      'fruta', false),
  ('ER-PINA-CH',         'Piña con chile',                   'Bolsa',          49, 'PiC12',         'fruta', false),
  ('ER-MANZANA-CH',      'Manzana con chile',                'Bolsa',          49, 'ER-MANZANA-CH',      'fruta', false),
  ('ER-MANGO-CH',        'Mango con chile',                  'Bolsa',          49, 'ER-MANGO-CH',        'fruta', false),
  ('ER-BAR-PINA-ZAN-CH', 'Barrita Piña Zanahoria Chilito',   'Barrita',        179, 'ER-BAR-PINA-ZAN-CH', 'otro',  false),
  ('ER-BAR-FRE-BET-CH',  'Barrita Fresa Betabel Chilito',    'Barrita',        179, 'ER-BAR-FRE-BET-CH',  'otro',  false),
  ('ER-BAR-MANGO-ZAN',   'Barrita Mango Zanahoria',          'Barrita',        179, 'ER-BAR-MANGO-ZAN',   'otro',  false),
  ('ER-BAR-FRE-ESP',     'Barrita Fresa Espinaca',           'Barrita',        179, 'ER-BAR-FRE-ESP',     'otro',  false),
  ('ER-BAR-FRE-BET',     'Barrita Fresa Betabel',            'Barrita',        179, 'ER-BAR-FRE-BET',     'otro',  false)
on conflict (sku) do nothing;

-- Composición inicial de los paquetes: surtido parejo de las 5 frutas clásicas (editable en Productos)
insert into public.paquete_componentes (paquete_id, producto_id, cantidad)
select q.id, p.id, q.piezas / 5
from public.paquetes q
cross join public.productos p
where q.shopify_sku in ('PAQ10','PAQ20','PAQ50')
  and p.sku in ('ER-FRESA','ER-MANZANA','ER-MANGO','ER-PLATANO','ER-PINA')
  and not exists (select 1 from public.paquete_componentes c where c.paquete_id = q.id)
on conflict do nothing;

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
