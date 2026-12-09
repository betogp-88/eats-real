-- Modo pruebas: interruptor de escritura a Shopify (arranca apagado) y reinicio de datos.
-- Ejecutar COMPLETO después de 0012. Aplica a public (Eats Real) y a maix.

-- ===== Ajustes (interruptor de escritura a Shopify) y reinicio de datos de prueba — bloque por esquema =====
set search_path to public, public;

create table if not exists ajustes (
  clave           text primary key,
  valor           jsonb not null,
  actualizado_en  timestamptz not null default now()
);
alter table ajustes enable row level security;
drop policy if exists "admins_todo" on ajustes;
create policy "admins_todo" on ajustes for all to authenticated using (public.es_admin('eats_real')) with check (public.es_admin('eats_real'));
grant select, insert, update, delete on ajustes to authenticated;
grant all on ajustes to service_role;
-- Arranca apagado: la app solo lee de Shopify hasta que se active en Integraciones.
insert into ajustes (clave, valor) values ('shopify_escritura', 'false') on conflict (clave) do nothing;

-- Borra datos para empezar de cero. Siempre borra la operación (pedidos, lotes, inventario, visitas, gastos,
-- métricas web y bitácora). Grupos opcionales: clientes, puntos_venta (y rutas), maquiladores, direccion
-- (tareas, notas, juntas y compromisos, avances de metas). Nunca toca productos, paquetes, almacenes, metas,
-- presupuestos, legal, usuarios ni tokens. Devuelve cuántos registros borró por tabla.
create or replace function reiniciar_datos(p_grupos text[]) returns jsonb
language plpgsql security definer set search_path = public, public as $$
declare r jsonb := '{}'::jsonb; n integer;
begin
  if not public.es_admin('eats_real') then raise exception 'Solo un administrador puede borrar datos'; end if;
  -- Operación
  delete from visitas where true;          get diagnostics n = row_count; r := r || jsonb_build_object('visitas', n);
  delete from despachos where true;        get diagnostics n = row_count; r := r || jsonb_build_object('despachos', n);
  delete from pedido_lineas where true;
  delete from pedidos where true;          get diagnostics n = row_count; r := r || jsonb_build_object('pedidos', n);
  delete from movimientos_inv where true;  get diagnostics n = row_count; r := r || jsonb_build_object('movimientos_inventario', n);
  delete from lote_costos where true;
  delete from lotes where true;            get diagnostics n = row_count; r := r || jsonb_build_object('lotes', n);
  delete from recepciones where true;
  delete from gastos where true;           get diagnostics n = row_count; r := r || jsonb_build_object('gastos', n);
  delete from gastos_marketing where true; get diagnostics n = row_count; r := r || jsonb_build_object('marketing', n);
  delete from web_diario where true;
  delete from sync_log where true;
  if 'clientes' = any(p_grupos) then
    delete from clientes where true; get diagnostics n = row_count; r := r || jsonb_build_object('clientes', n);
  end if;
  if 'puntos_venta' = any(p_grupos) then
    update documentos_legales set punto_venta_id = null where punto_venta_id is not null;
    delete from puntos_venta where true; get diagnostics n = row_count; r := r || jsonb_build_object('puntos_venta', n);
    delete from ubicaciones where tipo = 'consignacion';
    delete from rutas where true; get diagnostics n = row_count; r := r || jsonb_build_object('rutas', n);
  end if;
  if 'maquiladores' = any(p_grupos) then
    delete from maquiladores where true; get diagnostics n = row_count; r := r || jsonb_build_object('maquiladores', n);
  end if;
  if 'direccion' = any(p_grupos) then
    delete from compromisos where true;
    delete from juntas where true;        get diagnostics n = row_count; r := r || jsonb_build_object('juntas', n);
    delete from tareas where true;        get diagnostics n = row_count; r := r || jsonb_build_object('tareas', n);
    delete from notas where true;         get diagnostics n = row_count; r := r || jsonb_build_object('notas', n);
    delete from metas_avances where true;
  end if;
  return r;
end $$;
revoke execute on function reiniciar_datos(text[]) from public, anon;
grant execute on function reiniciar_datos(text[]) to authenticated;

reset search_path;

-- ===== Ajustes (interruptor de escritura a Shopify) y reinicio de datos de prueba — bloque por esquema =====
set search_path to maix, public;

create table if not exists ajustes (
  clave           text primary key,
  valor           jsonb not null,
  actualizado_en  timestamptz not null default now()
);
alter table ajustes enable row level security;
drop policy if exists "admins_todo" on ajustes;
create policy "admins_todo" on ajustes for all to authenticated using (public.es_admin('maix')) with check (public.es_admin('maix'));
grant select, insert, update, delete on ajustes to authenticated;
grant all on ajustes to service_role;
-- Arranca apagado: la app solo lee de Shopify hasta que se active en Integraciones.
insert into ajustes (clave, valor) values ('shopify_escritura', 'false') on conflict (clave) do nothing;

-- Borra datos para empezar de cero. Siempre borra la operación (pedidos, lotes, inventario, visitas, gastos,
-- métricas web y bitácora). Grupos opcionales: clientes, puntos_venta (y rutas), maquiladores, direccion
-- (tareas, notas, juntas y compromisos, avances de metas). Nunca toca productos, paquetes, almacenes, metas,
-- presupuestos, legal, usuarios ni tokens. Devuelve cuántos registros borró por tabla.
create or replace function reiniciar_datos(p_grupos text[]) returns jsonb
language plpgsql security definer set search_path = maix, public as $$
declare r jsonb := '{}'::jsonb; n integer;
begin
  if not public.es_admin('maix') then raise exception 'Solo un administrador puede borrar datos'; end if;
  -- Operación
  delete from visitas where true;          get diagnostics n = row_count; r := r || jsonb_build_object('visitas', n);
  delete from despachos where true;        get diagnostics n = row_count; r := r || jsonb_build_object('despachos', n);
  delete from pedido_lineas where true;
  delete from pedidos where true;          get diagnostics n = row_count; r := r || jsonb_build_object('pedidos', n);
  delete from movimientos_inv where true;  get diagnostics n = row_count; r := r || jsonb_build_object('movimientos_inventario', n);
  delete from lote_costos where true;
  delete from lotes where true;            get diagnostics n = row_count; r := r || jsonb_build_object('lotes', n);
  delete from recepciones where true;
  delete from gastos where true;           get diagnostics n = row_count; r := r || jsonb_build_object('gastos', n);
  delete from gastos_marketing where true; get diagnostics n = row_count; r := r || jsonb_build_object('marketing', n);
  delete from web_diario where true;
  delete from sync_log where true;
  if 'clientes' = any(p_grupos) then
    delete from clientes where true; get diagnostics n = row_count; r := r || jsonb_build_object('clientes', n);
  end if;
  if 'puntos_venta' = any(p_grupos) then
    update documentos_legales set punto_venta_id = null where punto_venta_id is not null;
    delete from puntos_venta where true; get diagnostics n = row_count; r := r || jsonb_build_object('puntos_venta', n);
    delete from ubicaciones where tipo = 'consignacion';
    delete from rutas where true; get diagnostics n = row_count; r := r || jsonb_build_object('rutas', n);
  end if;
  if 'maquiladores' = any(p_grupos) then
    delete from maquiladores where true; get diagnostics n = row_count; r := r || jsonb_build_object('maquiladores', n);
  end if;
  if 'direccion' = any(p_grupos) then
    delete from compromisos where true;
    delete from juntas where true;        get diagnostics n = row_count; r := r || jsonb_build_object('juntas', n);
    delete from tareas where true;        get diagnostics n = row_count; r := r || jsonb_build_object('tareas', n);
    delete from notas where true;         get diagnostics n = row_count; r := r || jsonb_build_object('notas', n);
    delete from metas_avances where true;
  end if;
  return r;
end $$;
revoke execute on function reiniciar_datos(text[]) from public, anon;
grant execute on function reiniciar_datos(text[]) to authenticated;

reset search_path;
