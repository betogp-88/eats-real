-- ===== Paquetes de Shopify (surtidos que se descomponen en productos) — bloque por esquema =====
set search_path to __SCHEMA__, public;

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
    execute format('alter table __SCHEMA__.%I enable row level security', t);
    execute format('drop policy if exists "miembros_todo" on __SCHEMA__.%I', t);
    execute format('create policy "miembros_todo" on __SCHEMA__.%I for all to authenticated using (public.es_miembro(''__EMPRESA__'')) with check (public.es_miembro(''__EMPRESA__''))', t);
  end loop;
end $$;
grant select, insert, update, delete on paquetes, paquete_componentes to authenticated;

reset search_path;
