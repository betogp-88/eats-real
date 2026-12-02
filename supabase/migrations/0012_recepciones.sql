-- Recepciones: un envío del maquilador con varios productos (un lote por producto).
-- Ejecutar COMPLETO después de 0011. Aplica a public (Eats Real) y a maix.

-- ===== Recepciones (envíos del maquilador con varios productos; cada producto es un lote) — bloque por esquema =====
set search_path to public, public;

create table if not exists recepciones (
  id              uuid primary key default gen_random_uuid(),
  codigo          text not null unique,
  maquilador_id   uuid references maquiladores(id),
  fecha           date not null default current_date,
  notas           text,
  creado_en       timestamptz not null default now()
);
alter table lotes add column if not exists recepcion_id uuid references recepciones(id) on delete set null;
create index if not exists lotes_recepcion_idx on lotes (recepcion_id);

alter table recepciones enable row level security;
drop policy if exists "admins_todo" on recepciones;
create policy "admins_todo" on recepciones for all to authenticated using (public.es_admin('eats_real')) with check (public.es_admin('eats_real'));
drop policy if exists "miembros_leen" on recepciones;
create policy "miembros_leen" on recepciones for select to authenticated using (public.es_miembro('eats_real'));
grant select, insert, update, delete on recepciones to authenticated;
grant all on recepciones to service_role;

-- Crea la recepción y un lote por producto con sus costos; opcionalmente les da entrada al almacén.
-- p: {codigo, maquilador_id, fecha_produccion, fecha_caducidad, notas, recibir,
--     lineas: [{producto_id, bolsas, fecha_caducidad, costos: [{concepto, monto}]}]}
create or replace function crear_recepcion(p jsonb) returns uuid language plpgsql set search_path = public, public as $$
declare v_rec uuid; v_lote uuid; l jsonb; c jsonb; v_sku text; v_codigo text;
begin
  if coalesce(trim(p->>'codigo'), '') = '' then raise exception 'Falta el código del envío'; end if;
  if jsonb_array_length(coalesce(p->'lineas', '[]'::jsonb)) = 0 then raise exception 'Agrega al menos un producto'; end if;
  insert into recepciones (codigo, maquilador_id, fecha, notas)
  values (upper(trim(p->>'codigo')), nullif(p->>'maquilador_id', '')::uuid, coalesce(nullif(p->>'fecha_produccion', '')::date, current_date), nullif(trim(p->>'notas'), ''))
  returning id into v_rec;
  for l in select * from jsonb_array_elements(p->'lineas') loop
    if coalesce((l->>'bolsas')::integer, 0) <= 0 then raise exception 'Cada producto necesita bolsas'; end if;
    select sku into v_sku from productos where id = (l->>'producto_id')::uuid;
    if v_sku is null then raise exception 'Producto no encontrado'; end if;
    v_codigo := upper(trim(p->>'codigo')) || '-' || v_sku;
    insert into lotes (codigo, producto_id, maquilador_id, fecha_produccion, fecha_caducidad, bolsas_finales, notas, recepcion_id)
    values (v_codigo, (l->>'producto_id')::uuid, nullif(p->>'maquilador_id', '')::uuid,
            coalesce(nullif(p->>'fecha_produccion', '')::date, current_date),
            coalesce(nullif(l->>'fecha_caducidad', '')::date, nullif(p->>'fecha_caducidad', '')::date),
            (l->>'bolsas')::integer, nullif(trim(p->>'notas'), ''), v_rec)
    returning id into v_lote;
    for c in select * from jsonb_array_elements(coalesce(l->'costos', '[]'::jsonb)) loop
      if coalesce((c->>'monto')::numeric, 0) > 0 then
        insert into lote_costos (lote_id, concepto, monto) values (v_lote, c->>'concepto', (c->>'monto')::numeric);
      end if;
    end loop;
    if coalesce((p->>'recibir')::boolean, false) then perform recibir_lote(v_lote); end if;
  end loop;
  return v_rec;
exception when unique_violation then
  raise exception 'Ya existe un envío o lote con ese código';
end $$;
revoke execute on function crear_recepcion(jsonb) from public, anon;
grant execute on function crear_recepcion(jsonb) to authenticated, service_role;

reset search_path;

-- ===== Recepciones (envíos del maquilador con varios productos; cada producto es un lote) — bloque por esquema =====
set search_path to maix, public;

create table if not exists recepciones (
  id              uuid primary key default gen_random_uuid(),
  codigo          text not null unique,
  maquilador_id   uuid references maquiladores(id),
  fecha           date not null default current_date,
  notas           text,
  creado_en       timestamptz not null default now()
);
alter table lotes add column if not exists recepcion_id uuid references recepciones(id) on delete set null;
create index if not exists lotes_recepcion_idx on lotes (recepcion_id);

alter table recepciones enable row level security;
drop policy if exists "admins_todo" on recepciones;
create policy "admins_todo" on recepciones for all to authenticated using (public.es_admin('maix')) with check (public.es_admin('maix'));
drop policy if exists "miembros_leen" on recepciones;
create policy "miembros_leen" on recepciones for select to authenticated using (public.es_miembro('maix'));
grant select, insert, update, delete on recepciones to authenticated;
grant all on recepciones to service_role;

-- Crea la recepción y un lote por producto con sus costos; opcionalmente les da entrada al almacén.
-- p: {codigo, maquilador_id, fecha_produccion, fecha_caducidad, notas, recibir,
--     lineas: [{producto_id, bolsas, fecha_caducidad, costos: [{concepto, monto}]}]}
create or replace function crear_recepcion(p jsonb) returns uuid language plpgsql set search_path = maix, public as $$
declare v_rec uuid; v_lote uuid; l jsonb; c jsonb; v_sku text; v_codigo text;
begin
  if coalesce(trim(p->>'codigo'), '') = '' then raise exception 'Falta el código del envío'; end if;
  if jsonb_array_length(coalesce(p->'lineas', '[]'::jsonb)) = 0 then raise exception 'Agrega al menos un producto'; end if;
  insert into recepciones (codigo, maquilador_id, fecha, notas)
  values (upper(trim(p->>'codigo')), nullif(p->>'maquilador_id', '')::uuid, coalesce(nullif(p->>'fecha_produccion', '')::date, current_date), nullif(trim(p->>'notas'), ''))
  returning id into v_rec;
  for l in select * from jsonb_array_elements(p->'lineas') loop
    if coalesce((l->>'bolsas')::integer, 0) <= 0 then raise exception 'Cada producto necesita bolsas'; end if;
    select sku into v_sku from productos where id = (l->>'producto_id')::uuid;
    if v_sku is null then raise exception 'Producto no encontrado'; end if;
    v_codigo := upper(trim(p->>'codigo')) || '-' || v_sku;
    insert into lotes (codigo, producto_id, maquilador_id, fecha_produccion, fecha_caducidad, bolsas_finales, notas, recepcion_id)
    values (v_codigo, (l->>'producto_id')::uuid, nullif(p->>'maquilador_id', '')::uuid,
            coalesce(nullif(p->>'fecha_produccion', '')::date, current_date),
            coalesce(nullif(l->>'fecha_caducidad', '')::date, nullif(p->>'fecha_caducidad', '')::date),
            (l->>'bolsas')::integer, nullif(trim(p->>'notas'), ''), v_rec)
    returning id into v_lote;
    for c in select * from jsonb_array_elements(coalesce(l->'costos', '[]'::jsonb)) loop
      if coalesce((c->>'monto')::numeric, 0) > 0 then
        insert into lote_costos (lote_id, concepto, monto) values (v_lote, c->>'concepto', (c->>'monto')::numeric);
      end if;
    end loop;
    if coalesce((p->>'recibir')::boolean, false) then perform recibir_lote(v_lote); end if;
  end loop;
  return v_rec;
exception when unique_violation then
  raise exception 'Ya existe un envío o lote con ese código';
end $$;
revoke execute on function crear_recepcion(jsonb) from public, anon;
grant execute on function crear_recepcion(jsonb) to authenticated, service_role;

reset search_path;
