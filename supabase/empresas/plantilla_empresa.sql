-- ============================================================================
-- PLANTILLA: esquema completo de una empresa nueva en el mismo proyecto.
-- Reemplaza __SCHEMA__ por el slug de la empresa (minúsculas, sin espacios),
-- ejecuta el resultado COMPLETO en el SQL Editor, y luego en
-- Settings → Data API → Exposed schemas agrega ese esquema.
-- Requiere que 0001–0004 ya estén aplicadas (perfiles y membresías en public).
-- ============================================================================

create schema if not exists __SCHEMA__;
set search_path to __SCHEMA__, public;

-- ---------------------------------------------------------------
-- Catálogo
-- ---------------------------------------------------------------
create table if not exists productos (
  id uuid primary key default gen_random_uuid(), sku text not null unique, nombre text not null, presentacion text,
  precio_lista numeric(12,2) not null default 0, shopify_sku text, amazon_sku text, color text,
  activo boolean not null default true, creado_en timestamptz not null default now()
);
create table if not exists maquiladores (id uuid primary key default gen_random_uuid(), nombre text not null, contacto text, activo boolean not null default true);
create table if not exists ubicaciones (
  id uuid primary key default gen_random_uuid(), nombre text not null unique,
  tipo text not null check (tipo in ('almacen','consignacion','merma')), activo boolean not null default true
);

-- ---------------------------------------------------------------
-- Producción
-- ---------------------------------------------------------------
create table if not exists lotes (
  id uuid primary key default gen_random_uuid(), codigo text not null unique, producto_id uuid not null references productos(id),
  maquilador_id uuid references maquiladores(id), fecha_produccion date not null default current_date, fecha_caducidad date,
  bolsas_finales integer not null default 0 check (bolsas_finales >= 0),
  estado text not null default 'borrador' check (estado in ('borrador','recibido','cerrado')),
  costo_total numeric(12,2) not null default 0, costo_unitario numeric(12,4) not null default 0, notas text,
  creado_en timestamptz not null default now()
);
create table if not exists lote_costos (id uuid primary key default gen_random_uuid(), lote_id uuid not null references lotes(id) on delete cascade, concepto text not null, monto numeric(12,2) not null default 0);

create or replace function recalcular_costo_lote(p_lote uuid) returns void language plpgsql set search_path = __SCHEMA__, public as $$
declare v_total numeric(12,2); v_bolsas integer;
begin
  select coalesce(sum(monto),0) into v_total from lote_costos where lote_id = p_lote;
  select bolsas_finales into v_bolsas from lotes where id = p_lote;
  update lotes set costo_total = v_total, costo_unitario = case when v_bolsas > 0 then round(v_total / v_bolsas, 4) else 0 end where id = p_lote;
end $$;
create or replace function trg_lote_costos() returns trigger language plpgsql set search_path = __SCHEMA__, public as $$
begin perform recalcular_costo_lote(coalesce(new.lote_id, old.lote_id)); return null; end $$;
drop trigger if exists lote_costos_recalc on lote_costos;
create trigger lote_costos_recalc after insert or update or delete on lote_costos for each row execute function trg_lote_costos();
create or replace function trg_lotes_bolsas() returns trigger language plpgsql set search_path = __SCHEMA__, public as $$
begin if new.bolsas_finales is distinct from old.bolsas_finales then perform recalcular_costo_lote(new.id); end if; return null; end $$;
drop trigger if exists lotes_recalc on lotes;
create trigger lotes_recalc after update on lotes for each row execute function trg_lotes_bolsas();

-- ---------------------------------------------------------------
-- Inventario
-- ---------------------------------------------------------------
create table if not exists movimientos_inv (
  id uuid primary key default gen_random_uuid(), fecha timestamptz not null default now(),
  tipo text not null check (tipo in ('entrada_lote','salida_venta','traslado','ajuste','merma')),
  producto_id uuid not null references productos(id), lote_id uuid not null references lotes(id), ubicacion_id uuid not null references ubicaciones(id),
  cantidad integer not null, referencia_tipo text, referencia_id uuid, nota text
);
create index if not exists movimientos_inv_idx on movimientos_inv (producto_id, lote_id, ubicacion_id);
create or replace view existencias with (security_invoker = true) as
  select m.producto_id, m.lote_id, m.ubicacion_id, sum(m.cantidad)::integer as cantidad
  from movimientos_inv m group by m.producto_id, m.lote_id, m.ubicacion_id having sum(m.cantidad) <> 0;

create or replace function recibir_lote(p_lote uuid) returns void language plpgsql set search_path = __SCHEMA__, public as $$
declare v_lote lotes%rowtype; v_almacen uuid;
begin
  select * into v_lote from lotes where id = p_lote for update;
  if v_lote.estado <> 'borrador' then raise exception 'El lote ya fue recibido'; end if;
  if v_lote.bolsas_finales <= 0 then raise exception 'El lote no tiene bolsas finales'; end if;
  select id into v_almacen from ubicaciones where tipo = 'almacen' and activo order by nombre limit 1;
  if v_almacen is null then raise exception 'No existe una ubicación de tipo almacén'; end if;
  insert into movimientos_inv (tipo, producto_id, lote_id, ubicacion_id, cantidad, referencia_tipo, referencia_id, nota)
  values ('entrada_lote', v_lote.producto_id, p_lote, v_almacen, v_lote.bolsas_finales, 'lote', p_lote, 'Recepción de lote ' || v_lote.codigo);
  update lotes set estado = 'recibido' where id = p_lote;
end $$;

create or replace function trasladar_inventario(p_lote uuid, p_origen uuid, p_destino uuid, p_cantidad integer, p_nota text default null)
returns void language plpgsql set search_path = __SCHEMA__, public as $$
declare v_prod uuid; v_disp integer; v_ref uuid := gen_random_uuid();
begin
  if p_cantidad <= 0 then raise exception 'La cantidad debe ser positiva'; end if;
  select producto_id into v_prod from lotes where id = p_lote;
  select coalesce(sum(cantidad),0) into v_disp from movimientos_inv where lote_id = p_lote and ubicacion_id = p_origen;
  if v_disp < p_cantidad then raise exception 'Existencias insuficientes en origen (% disponibles)', v_disp; end if;
  insert into movimientos_inv (tipo, producto_id, lote_id, ubicacion_id, cantidad, referencia_tipo, referencia_id, nota)
  values ('traslado', v_prod, p_lote, p_origen, -p_cantidad, 'traslado', v_ref, p_nota), ('traslado', v_prod, p_lote, p_destino, p_cantidad, 'traslado', v_ref, p_nota);
end $$;

-- ---------------------------------------------------------------
-- Clientes, puntos de venta, ventas
-- ---------------------------------------------------------------
create table if not exists clientes (
  id uuid primary key default gen_random_uuid(), nombre text not null, telefono text, email text, direccion text,
  canal_origen text, notas text, creado_en timestamptz not null default now()
);
create index if not exists clientes_nombre_idx on clientes (lower(nombre));
create index if not exists clientes_telefono_idx on clientes (telefono);

create table if not exists puntos_venta (
  id uuid primary key default gen_random_uuid(), nombre text not null unique, contacto text, telefono text, email text, direccion text,
  modalidad text not null default 'consignacion' check (modalidad in ('consignacion','directa')),
  ubicacion_id uuid references ubicaciones(id), zona text, notas text, activo boolean not null default true, creado_en timestamptz not null default now()
);
create index if not exists puntos_venta_zona_idx on puntos_venta (zona);
create or replace function crear_punto_venta(p_datos jsonb) returns uuid language plpgsql set search_path = __SCHEMA__, public as $$
declare v_ubic uuid; v_id uuid; v_nombre text := p_datos->>'nombre';
begin
  if coalesce(p_datos->>'modalidad','consignacion') = 'consignacion' then
    insert into ubicaciones (nombre, tipo) values (v_nombre, 'consignacion')
    on conflict (nombre) do update set activo = true, tipo = 'consignacion' returning id into v_ubic;
  end if;
  insert into puntos_venta (nombre, contacto, telefono, email, direccion, modalidad, ubicacion_id, zona, notas)
  values (v_nombre, p_datos->>'contacto', p_datos->>'telefono', p_datos->>'email', p_datos->>'direccion', coalesce(p_datos->>'modalidad','consignacion'), v_ubic, p_datos->>'zona', p_datos->>'notas')
  returning id into v_id;
  return v_id;
end $$;

create table if not exists pedidos (
  id uuid primary key default gen_random_uuid(),
  canal text not null check (canal in ('shopify','amazon','directa','consignacion','punto_venta')),
  ref_externa text, fecha date not null default current_date, cliente_nombre text, cliente_email text,
  cliente_id uuid references clientes(id), punto_venta_id uuid references puntos_venta(id), ubicacion_id uuid references ubicaciones(id),
  descuento numeric(12,2) not null default 0, envio_cobrado numeric(12,2) not null default 0,
  comision_plataforma numeric(12,2) not null default 0, costo_envio numeric(12,2) not null default 0,
  estado text not null default 'pendiente' check (estado in ('pendiente','despachado','cancelado')),
  notas text, creado_en timestamptz not null default now(), unique (canal, ref_externa)
);
create index if not exists pedidos_cliente_idx on pedidos (cliente_id);
create index if not exists pedidos_punto_venta_idx on pedidos (punto_venta_id);
create table if not exists pedido_lineas (
  id uuid primary key default gen_random_uuid(), pedido_id uuid not null references pedidos(id) on delete cascade,
  producto_id uuid not null references productos(id), cantidad integer not null check (cantidad > 0), precio_unitario numeric(12,2) not null default 0
);
create table if not exists despachos (
  id uuid primary key default gen_random_uuid(), pedido_linea_id uuid not null references pedido_lineas(id) on delete cascade,
  lote_id uuid not null references lotes(id), cantidad integer not null check (cantidad > 0), costo_unitario numeric(12,4) not null
);

create or replace function despachar_pedido(p_pedido uuid, p_asignaciones jsonb) returns void language plpgsql set search_path = __SCHEMA__, public as $$
declare v_pedido pedidos%rowtype; v_ubic uuid; a record; v_linea pedido_lineas%rowtype; v_lote lotes%rowtype; v_disp integer; v_total integer;
begin
  select * into v_pedido from pedidos where id = p_pedido for update;
  if v_pedido.estado <> 'pendiente' then raise exception 'El pedido no está pendiente'; end if;
  v_ubic := v_pedido.ubicacion_id;
  if v_ubic is null then select id into v_ubic from ubicaciones where tipo = 'almacen' and activo order by nombre limit 1; end if;
  for a in select (x->>'linea_id')::uuid as linea_id, (x->>'lote_id')::uuid as lote_id, (x->>'cantidad')::int as cantidad from jsonb_array_elements(p_asignaciones) x loop
    if a.cantidad <= 0 then continue; end if;
    select * into v_linea from pedido_lineas where id = a.linea_id and pedido_id = p_pedido;
    if v_linea.id is null then raise exception 'Línea % no pertenece al pedido', a.linea_id; end if;
    select * into v_lote from lotes where id = a.lote_id;
    if v_lote.producto_id <> v_linea.producto_id then raise exception 'El lote % no es del producto de la línea', v_lote.codigo; end if;
    select coalesce(sum(cantidad),0) into v_disp from movimientos_inv where lote_id = a.lote_id and ubicacion_id = v_ubic;
    if v_disp < a.cantidad then raise exception 'Existencias insuficientes del lote % (% disponibles)', v_lote.codigo, v_disp; end if;
    insert into despachos (pedido_linea_id, lote_id, cantidad, costo_unitario) values (a.linea_id, a.lote_id, a.cantidad, v_lote.costo_unitario);
    insert into movimientos_inv (tipo, producto_id, lote_id, ubicacion_id, cantidad, referencia_tipo, referencia_id, nota)
    values ('salida_venta', v_linea.producto_id, a.lote_id, v_ubic, -a.cantidad, 'pedido', p_pedido, 'Despacho pedido ' || coalesce(v_pedido.ref_externa, p_pedido::text));
  end loop;
  for v_linea in select * from pedido_lineas where pedido_id = p_pedido loop
    select coalesce(sum(cantidad),0) into v_total from despachos where pedido_linea_id = v_linea.id;
    if v_total <> v_linea.cantidad then raise exception 'La línea del producto no quedó cubierta (% de %)', v_total, v_linea.cantidad; end if;
  end loop;
  update pedidos set estado = 'despachado' where id = p_pedido;
end $$;

create or replace function cancelar_pedido(p_pedido uuid) returns void language plpgsql set search_path = __SCHEMA__, public as $$
declare v_pedido pedidos%rowtype; d record; v_ubic uuid;
begin
  select * into v_pedido from pedidos where id = p_pedido for update;
  if v_pedido.estado = 'cancelado' then return; end if;
  if v_pedido.estado = 'despachado' then
    v_ubic := coalesce(v_pedido.ubicacion_id, (select id from ubicaciones where tipo='almacen' and activo order by nombre limit 1));
    for d in select ds.*, pl.producto_id from despachos ds join pedido_lineas pl on pl.id = ds.pedido_linea_id where pl.pedido_id = p_pedido loop
      insert into movimientos_inv (tipo, producto_id, lote_id, ubicacion_id, cantidad, referencia_tipo, referencia_id, nota)
      values ('ajuste', d.producto_id, d.lote_id, v_ubic, d.cantidad, 'pedido', p_pedido, 'Cancelación de pedido');
    end loop;
    delete from despachos where pedido_linea_id in (select id from pedido_lineas where pedido_id = p_pedido);
  end if;
  update pedidos set estado = 'cancelado' where id = p_pedido;
end $$;

-- ---------------------------------------------------------------
-- Gastos, marketing, tareas
-- ---------------------------------------------------------------
create table if not exists gastos_marketing (
  id uuid primary key default gen_random_uuid(), fecha_inicio date not null, fecha_fin date not null, canal text not null,
  campana text, monto numeric(12,2) not null default 0, nota text, creado_en timestamptz not null default now()
);
create table if not exists gastos (
  id uuid primary key default gen_random_uuid(), fecha date not null default current_date, categoria text not null,
  proveedor text, monto numeric(12,2) not null default 0, nota text, creado_en timestamptz not null default now()
);
create table if not exists sync_log (id uuid primary key default gen_random_uuid(), fuente text not null, ejecutado_en timestamptz not null default now(), resultado text not null, detalle jsonb);
create table if not exists tareas (
  id uuid primary key default gen_random_uuid(), titulo text not null, descripcion text,
  creado_por uuid not null references public.perfiles(id), asignado_a uuid references public.perfiles(id),
  prioridad text not null default 'media' check (prioridad in ('baja','media','alta')),
  estado text not null default 'pendiente' check (estado in ('pendiente','hecha')),
  fecha_limite date, completada_en timestamptz, creado_en timestamptz not null default now()
);

-- ---------------------------------------------------------------
-- Vistas de reporte
-- ---------------------------------------------------------------
drop view if exists __SCHEMA__.resultados_mensuales; drop view if exists __SCHEMA__.ventas_detalle;
create view ventas_detalle with (security_invoker = true) as
  select p.id as pedido_id, p.canal, p.fecha, p.estado, p.ref_externa, p.cliente_id, p.punto_venta_id,
         pl.id as linea_id, pl.producto_id, pr.nombre as producto, pl.cantidad, pl.precio_unitario,
         (pl.cantidad * pl.precio_unitario)::numeric(12,2) as venta,
         coalesce((select sum(d.cantidad * d.costo_unitario) from despachos d where d.pedido_linea_id = pl.id), 0)::numeric(12,2) as costo
  from pedidos p join pedido_lineas pl on pl.pedido_id = p.id join productos pr on pr.id = pl.producto_id
  where p.estado <> 'cancelado';
create view resultados_mensuales with (security_invoker = true) as
  with v as (select date_trunc('month', fecha)::date as mes, sum(venta) as ventas_brutas, sum(costo) as costo_venta from ventas_detalle group by 1),
  pd as (select date_trunc('month', fecha)::date as mes, sum(descuento) as descuentos, sum(comision_plataforma) as comisiones, sum(envio_cobrado) as envio_cobrado, sum(costo_envio) as costo_envio from pedidos where estado <> 'cancelado' group by 1),
  mk as (select date_trunc('month', fecha_inicio)::date as mes, sum(monto) as marketing from gastos_marketing group by 1),
  g as (select date_trunc('month', fecha)::date as mes, sum(monto) as gastos from gastos group by 1),
  meses as (select mes from v union select mes from pd union select mes from mk union select mes from g)
  select m.mes, coalesce(v.ventas_brutas,0)::numeric(12,2) as ventas_brutas, coalesce(pd.descuentos,0)::numeric(12,2) as descuentos,
         coalesce(pd.envio_cobrado,0)::numeric(12,2) as envio_cobrado,
         (coalesce(v.ventas_brutas,0) - coalesce(pd.descuentos,0) + coalesce(pd.envio_cobrado,0))::numeric(12,2) as ventas_netas,
         coalesce(v.costo_venta,0)::numeric(12,2) as costo_venta, coalesce(pd.comisiones,0)::numeric(12,2) as comisiones,
         coalesce(pd.costo_envio,0)::numeric(12,2) as costo_envio, coalesce(mk.marketing,0)::numeric(12,2) as marketing, coalesce(g.gastos,0)::numeric(12,2) as gastos
  from meses m left join v on v.mes = m.mes left join pd on pd.mes = m.mes left join mk on mk.mes = m.mes left join g on g.mes = m.mes
  order by m.mes desc;
create or replace view clientes_resumen with (security_invoker = true) as
  select c.id as cliente_id, count(p.id)::integer as pedidos, coalesce(sum(t.total),0)::numeric(12,2) as total_comprado,
         max(p.fecha) as ultima_compra, min(p.fecha) as primera_compra,
         case when max(p.fecha) is null then null else (current_date - max(p.fecha)) end as dias_sin_comprar
  from clientes c left join pedidos p on p.cliente_id = c.id and p.estado <> 'cancelado'
  left join lateral (select sum(pl.cantidad * pl.precio_unitario) - p.descuento + p.envio_cobrado as total from pedido_lineas pl where pl.pedido_id = p.id) t on true
  group by c.id;
create or replace view puntos_venta_resumen as
  select pv.id as punto_venta_id, count(p.id)::integer as pedidos, coalesce(sum(t.total),0)::numeric(12,2) as total_vendido, max(p.fecha) as ultimo_pedido,
         case when count(p.id) > 1 then round((max(p.fecha) - min(p.fecha))::numeric / (count(p.id) - 1)) end as dias_entre_pedidos,
         case when max(p.fecha) is null then null else (current_date - max(p.fecha)) end as dias_sin_pedir,
         coalesce((select sum(e.cantidad) from existencias e where e.ubicacion_id = pv.ubicacion_id), 0)::integer as inventario
  from puntos_venta pv left join pedidos p on p.punto_venta_id = pv.id and p.estado <> 'cancelado'
  left join lateral (select sum(pl.cantidad * pl.precio_unitario) - p.descuento + p.envio_cobrado as total from pedido_lineas pl where pl.pedido_id = p.id) t on true
  group by pv.id;

-- ---------------------------------------------------------------
-- Seguridad: solo miembros de la empresa
-- ---------------------------------------------------------------
do $$
declare t text;
begin
  for t in select unnest(array['productos','maquiladores','ubicaciones','lotes','lote_costos','movimientos_inv','pedidos','pedido_lineas','despachos',
                               'gastos_marketing','gastos','sync_log','clientes','puntos_venta','tareas']) loop
    execute format('alter table __SCHEMA__.%I enable row level security', t);
    execute format('drop policy if exists "miembros_todo" on __SCHEMA__.%I', t);
    execute format('create policy "miembros_todo" on __SCHEMA__.%I for all to authenticated using (public.es_miembro(''__SCHEMA__'')) with check (public.es_miembro(''__SCHEMA__''))', t);
  end loop;
end $$;

grant usage on schema __SCHEMA__ to authenticated, anon;
grant select, insert, update, delete on all tables in schema __SCHEMA__ to authenticated;
grant select on existencias, ventas_detalle, resultados_mensuales, clientes_resumen, puntos_venta_resumen to authenticated;
revoke execute on all functions in schema __SCHEMA__ from public, anon;
grant execute on function recibir_lote(uuid), trasladar_inventario(uuid,uuid,uuid,integer,text), despachar_pedido(uuid,jsonb), cancelar_pedido(uuid), recalcular_costo_lote(uuid), crear_punto_venta(jsonb) to authenticated;

-- Ubicaciones iniciales
insert into ubicaciones (nombre, tipo) values ('Almacén', 'almacen'), ('Merma', 'merma') on conflict (nombre) do nothing;


-- Rutas, visitas y cobros
-- ===== Rutas, visitas y cobros (bloque por esquema; __SCHEMA__ = public | maix | ...) =====
set search_path to __SCHEMA__, public;

-- Rutas
create table if not exists rutas (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique,
  dia_semana smallint check (dia_semana between 0 and 6),   -- 0 domingo … 6 sábado; null = sin día fijo
  cada_semanas smallint not null default 1 check (cada_semanas between 1 and 8),
  responsable_id uuid references public.perfiles(id),
  notas text,
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);
alter table puntos_venta add column if not exists ruta_id uuid references rutas(id);
alter table puntos_venta add column if not exists orden integer;
create index if not exists puntos_venta_ruta_idx on puntos_venta (ruta_id, orden);

-- Migra "zona" (texto) a rutas y elimina la columna
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = '__SCHEMA__' and table_name = 'puntos_venta' and column_name = 'zona') then
    insert into rutas (nombre) select distinct zona from puntos_venta where zona is not null and zona <> '' on conflict (nombre) do nothing;
    update puntos_venta pv set ruta_id = r.id from rutas r where pv.zona = r.nombre and pv.ruta_id is null;
    alter table puntos_venta drop column zona;
  end if;
end $$;

-- Alta de punto de venta con ruta (sustituye a la versión con "zona")
create or replace function crear_punto_venta(p_datos jsonb) returns uuid language plpgsql set search_path = __SCHEMA__, public as $$
declare v_ubic uuid; v_id uuid; v_nombre text := p_datos->>'nombre';
begin
  if coalesce(p_datos->>'modalidad','consignacion') = 'consignacion' then
    insert into ubicaciones (nombre, tipo) values (v_nombre, 'consignacion')
    on conflict (nombre) do update set activo = true, tipo = 'consignacion' returning id into v_ubic;
  end if;
  insert into puntos_venta (nombre, contacto, telefono, email, direccion, modalidad, ubicacion_id, ruta_id, orden, notas)
  values (v_nombre, p_datos->>'contacto', p_datos->>'telefono', p_datos->>'email', p_datos->>'direccion', coalesce(p_datos->>'modalidad','consignacion'), v_ubic,
          nullif(p_datos->>'ruta_id','')::uuid, nullif(p_datos->>'orden','')::int, p_datos->>'notas')
  returning id into v_id;
  return v_id;
end $$;

-- Pago de pedidos (cuentas por cobrar por tienda)
alter table pedidos add column if not exists pago_estado text not null default 'pagado' check (pago_estado in ('pagado','pendiente'));
alter table pedidos add column if not exists pago_metodo text check (pago_metodo in ('efectivo','transferencia','tarjeta','plataforma','otro'));
alter table pedidos add column if not exists pagado_en timestamptz;

-- Visitas
create table if not exists visitas (
  id uuid primary key default gen_random_uuid(),
  punto_venta_id uuid not null references puntos_venta(id),
  ruta_id uuid references rutas(id),
  fecha timestamptz not null default now(),
  usuario_id uuid references public.perfiles(id),
  resultado text not null default 'venta' check (resultado in ('venta','sin_pedido','cerrada','no_encontrada','ya_no_vende')),
  pedido_id uuid references pedidos(id),
  cobro_monto numeric(12,2) not null default 0,
  cobro_metodo text check (cobro_metodo in ('efectivo','transferencia','pendiente')),
  repuesto integer not null default 0,
  vendido integer not null default 0,
  fotos text[] not null default '{}',
  notas text,
  creado_en timestamptz not null default now()
);
create index if not exists visitas_pv_idx on visitas (punto_venta_id, fecha desc);
create index if not exists visitas_fecha_idx on visitas (fecha desc);

-- FIFO: reparte una cantidad de un producto entre los lotes de una ubicación (caducidad más próxima primero)
create or replace function asignar_fifo(p_producto uuid, p_ubic uuid, p_cantidad integer)
returns jsonb language plpgsql set search_path = __SCHEMA__, public as $$
declare r record; v_falta integer := p_cantidad; v_out jsonb := '[]'::jsonb; v_q integer;
begin
  for r in select e.lote_id, e.cantidad from existencias e join lotes l on l.id = e.lote_id
           where e.producto_id = p_producto and e.ubicacion_id = p_ubic and e.cantidad > 0
           order by l.fecha_caducidad nulls last, l.fecha_produccion loop
    exit when v_falta <= 0;
    v_q := least(v_falta, r.cantidad);
    v_out := v_out || jsonb_build_object('lote_id', r.lote_id, 'cantidad', v_q);
    v_falta := v_falta - v_q;
  end loop;
  if v_falta > 0 then
    raise exception 'Existencias insuficientes: faltan % de %', v_falta, (select nombre from productos where id = p_producto);
  end if;
  return v_out;
end $$;

-- Registra una visita completa: conteo → venta, ajuste, reposición, cobro y fotos.
-- p: { punto_venta_id, ruta_id?, resultado, notas?, fotos?: [], cobro_monto?, cobro_metodo?,
--      lineas: [{ producto_id, contadas?: n, dejo?: n, precio?: n }] }
create or replace function registrar_visita(p jsonb) returns uuid language plpgsql set search_path = __SCHEMA__, public as $$
declare
  v_pv puntos_venta%rowtype; v_visita uuid; v_pedido uuid; v_almacen uuid; l record;
  v_stock integer; v_vendido integer; v_tot_vendido integer := 0; v_tot_repuesto integer := 0;
  v_lote uuid; a jsonb; v_asig jsonb := '[]'::jsonb; v_linea uuid; v_precio numeric(12,2); v_metodo text;
begin
  select * into v_pv from puntos_venta where id = (p->>'punto_venta_id')::uuid;
  if v_pv.id is null then raise exception 'Punto de venta no encontrado'; end if;
  select id into v_almacen from ubicaciones where tipo = 'almacen' and activo order by nombre limit 1;
  v_metodo := nullif(p->>'cobro_metodo','');

  insert into visitas (punto_venta_id, ruta_id, usuario_id, resultado, cobro_monto, cobro_metodo, fotos, notas)
  values (v_pv.id, nullif(p->>'ruta_id','')::uuid, auth.uid(), coalesce(p->>'resultado','venta'),
          coalesce((p->>'cobro_monto')::numeric, 0), v_metodo,
          coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(p->'fotos','[]'::jsonb)) x), '{}'),
          nullif(p->>'notas',''))
  returning id into v_visita;

  -- 1) Venta: consignación = lo que faltó contra el conteo; directa = lo que se entrega
  for l in select (x->>'producto_id')::uuid as producto_id, (x->>'contadas')::int as contadas, coalesce((x->>'dejo')::int, 0) as dejo,
                  (x->>'precio')::numeric as precio
           from jsonb_array_elements(coalesce(p->'lineas','[]'::jsonb)) x loop
    if v_pv.modalidad = 'consignacion' then
      if l.contadas is null then continue; end if;
      select coalesce(sum(cantidad),0) into v_stock from existencias where producto_id = l.producto_id and ubicacion_id = v_pv.ubicacion_id;
      v_vendido := greatest(v_stock - l.contadas, 0);
      if l.contadas > v_stock then
        -- Había más de lo registrado: ajuste positivo sobre el último lote conocido del producto en la tienda
        select lote_id into v_lote from movimientos_inv where producto_id = l.producto_id and ubicacion_id = v_pv.ubicacion_id order by fecha desc limit 1;
        if v_lote is null then select id into v_lote from lotes where producto_id = l.producto_id order by fecha_produccion desc limit 1; end if;
        if v_lote is not null then
          insert into movimientos_inv (tipo, producto_id, lote_id, ubicacion_id, cantidad, referencia_tipo, referencia_id, nota)
          values ('ajuste', l.producto_id, v_lote, v_pv.ubicacion_id, l.contadas - v_stock, 'visita', v_visita, 'Conteo en visita: había más de lo registrado');
        end if;
      end if;
    else
      v_vendido := l.dejo;
    end if;

    if v_vendido > 0 then
      if v_pedido is null then
        insert into pedidos (canal, punto_venta_id, ubicacion_id, cliente_nombre, fecha, pago_estado, pago_metodo, notas)
        values ('punto_venta', v_pv.id, case when v_pv.modalidad = 'consignacion' then v_pv.ubicacion_id else null end, v_pv.nombre, current_date,
                case when v_metodo = 'pendiente' or v_metodo is null then 'pendiente' else 'pagado' end,
                case when v_metodo in ('efectivo','transferencia') then v_metodo else null end,
                'Registrado en visita')
        returning id into v_pedido;
      end if;
      select coalesce(l.precio, precio_lista) into v_precio from productos where id = l.producto_id;
      insert into pedido_lineas (pedido_id, producto_id, cantidad, precio_unitario) values (v_pedido, l.producto_id, v_vendido, v_precio) returning id into v_linea;
      for a in select * from jsonb_array_elements(asignar_fifo(l.producto_id, case when v_pv.modalidad = 'consignacion' then v_pv.ubicacion_id else v_almacen end, v_vendido)) loop
        v_asig := v_asig || jsonb_build_object('linea_id', v_linea, 'lote_id', a->>'lote_id', 'cantidad', (a->>'cantidad')::int);
      end loop;
      v_tot_vendido := v_tot_vendido + v_vendido;
    end if;
  end loop;
  if v_pedido is not null then
    perform despachar_pedido(v_pedido, v_asig);
    update pedidos set pagado_en = case when pago_estado = 'pagado' then now() end where id = v_pedido;
  end if;

  -- 2) Reposición (solo consignación): traslado almacén → tienda, FIFO
  if v_pv.modalidad = 'consignacion' then
    for l in select (x->>'producto_id')::uuid as producto_id, coalesce((x->>'dejo')::int, 0) as dejo
             from jsonb_array_elements(coalesce(p->'lineas','[]'::jsonb)) x where coalesce((x->>'dejo')::int, 0) > 0 loop
      for a in select * from jsonb_array_elements(asignar_fifo(l.producto_id, v_almacen, l.dejo)) loop
        perform trasladar_inventario((a->>'lote_id')::uuid, v_almacen, v_pv.ubicacion_id, (a->>'cantidad')::int, 'Reposición en visita');
      end loop;
      v_tot_repuesto := v_tot_repuesto + l.dejo;
    end loop;
  end if;

  update visitas set pedido_id = v_pedido, vendido = v_tot_vendido, repuesto = v_tot_repuesto where id = v_visita;
  return v_visita;
end $$;

-- Marcar pedido como pagado / pendiente
create or replace function marcar_pago(p_pedido uuid, p_estado text, p_metodo text default null) returns void
language plpgsql set search_path = __SCHEMA__, public as $$
begin
  update pedidos set pago_estado = p_estado, pago_metodo = coalesce(p_metodo, pago_metodo), pagado_en = case when p_estado = 'pagado' then now() else null end where id = p_pedido;
end $$;

-- Vistas (todas con security_invoker para que respeten membresías)
drop view if exists __SCHEMA__.puntos_venta_resumen;
create view __SCHEMA__.puntos_venta_resumen with (security_invoker = true) as
  select pv.id as punto_venta_id,
         count(p.id)::integer as pedidos,
         coalesce(sum(t.total),0)::numeric(12,2) as total_vendido,
         coalesce(sum(t.total) filter (where p.pago_estado = 'pendiente'),0)::numeric(12,2) as saldo_pendiente,
         max(p.fecha) as ultimo_pedido,
         case when count(p.id) > 1 then round((max(p.fecha) - min(p.fecha))::numeric / (count(p.id) - 1)) end as dias_entre_pedidos,
         case when max(p.fecha) is null then null else (current_date - max(p.fecha)) end as dias_sin_pedir,
         (select max(v.fecha) from visitas v where v.punto_venta_id = pv.id) as ultima_visita,
         coalesce((select sum(e.cantidad) from existencias e where e.ubicacion_id = pv.ubicacion_id), 0)::integer as inventario
  from puntos_venta pv
  left join pedidos p on p.punto_venta_id = pv.id and p.estado <> 'cancelado'
  left join lateral (select sum(pl.cantidad * pl.precio_unitario) - p.descuento + p.envio_cobrado as total from pedido_lineas pl where pl.pedido_id = p.id) t on true
  group by pv.id;

create or replace view rutas_resumen with (security_invoker = true) as
  select r.id as ruta_id,
         (select count(*) from puntos_venta pv where pv.ruta_id = r.id and pv.activo)::integer as tiendas,
         (select count(distinct v.punto_venta_id) from visitas v join puntos_venta pv on pv.id = v.punto_venta_id
            where pv.ruta_id = r.id and v.fecha::date = current_date)::integer as visitadas_hoy,
         (select max(v.fecha) from visitas v where v.ruta_id = r.id) as ultima_salida
  from rutas r;

alter view __SCHEMA__.existencias set (security_invoker = true);
alter view __SCHEMA__.clientes_resumen set (security_invoker = true);
-- Se recrean (una versión anterior de la plantilla las borraba de public por accidente)
drop view if exists __SCHEMA__.resultados_mensuales; drop view if exists __SCHEMA__.ventas_detalle;
create view __SCHEMA__.ventas_detalle with (security_invoker = true) as
  select p.id as pedido_id, p.canal, p.fecha, p.estado, p.ref_externa, p.cliente_id, p.punto_venta_id,
         pl.id as linea_id, pl.producto_id, pr.nombre as producto, pl.cantidad, pl.precio_unitario,
         (pl.cantidad * pl.precio_unitario)::numeric(12,2) as venta,
         coalesce((select sum(d.cantidad * d.costo_unitario) from despachos d where d.pedido_linea_id = pl.id), 0)::numeric(12,2) as costo
  from pedidos p join pedido_lineas pl on pl.pedido_id = p.id join productos pr on pr.id = pl.producto_id
  where p.estado <> 'cancelado';
create view __SCHEMA__.resultados_mensuales with (security_invoker = true) as
  with v as (select date_trunc('month', fecha)::date as mes, sum(venta) as ventas_brutas, sum(costo) as costo_venta from ventas_detalle group by 1),
  pd as (select date_trunc('month', fecha)::date as mes, sum(descuento) as descuentos, sum(comision_plataforma) as comisiones, sum(envio_cobrado) as envio_cobrado, sum(costo_envio) as costo_envio from pedidos where estado <> 'cancelado' group by 1),
  mk as (select date_trunc('month', fecha_inicio)::date as mes, sum(monto) as marketing from gastos_marketing group by 1),
  g as (select date_trunc('month', fecha)::date as mes, sum(monto) as gastos from gastos group by 1),
  meses as (select mes from v union select mes from pd union select mes from mk union select mes from g)
  select m.mes, coalesce(v.ventas_brutas,0)::numeric(12,2) as ventas_brutas, coalesce(pd.descuentos,0)::numeric(12,2) as descuentos,
         coalesce(pd.envio_cobrado,0)::numeric(12,2) as envio_cobrado,
         (coalesce(v.ventas_brutas,0) - coalesce(pd.descuentos,0) + coalesce(pd.envio_cobrado,0))::numeric(12,2) as ventas_netas,
         coalesce(v.costo_venta,0)::numeric(12,2) as costo_venta, coalesce(pd.comisiones,0)::numeric(12,2) as comisiones,
         coalesce(pd.costo_envio,0)::numeric(12,2) as costo_envio, coalesce(mk.marketing,0)::numeric(12,2) as marketing, coalesce(g.gastos,0)::numeric(12,2) as gastos
  from meses m left join v on v.mes = m.mes left join pd on pd.mes = m.mes left join mk on mk.mes = m.mes left join g on g.mes = m.mes
  order by m.mes desc;
grant select on __SCHEMA__.ventas_detalle, __SCHEMA__.resultados_mensuales to authenticated;

-- Seguridad
alter table rutas enable row level security;
alter table visitas enable row level security;
drop policy if exists "miembros_todo" on rutas;   create policy "miembros_todo" on rutas   for all to authenticated using (public.es_miembro('__SCHEMA__')) with check (public.es_miembro('__SCHEMA__'));
drop policy if exists "miembros_todo" on visitas; create policy "miembros_todo" on visitas for all to authenticated using (public.es_miembro('__SCHEMA__')) with check (public.es_miembro('__SCHEMA__'));
-- Finanzas y producción: solo administradores
do $$
declare t text;
begin
  for t in select unnest(array['gastos','gastos_marketing','lote_costos','lotes','maquiladores','sync_log']) loop
    execute format('drop policy if exists "miembros_todo" on __SCHEMA__.%I', t);
    execute format('drop policy if exists "admins_todo" on __SCHEMA__.%I', t);
    execute format('create policy "admins_todo" on __SCHEMA__.%I for all to authenticated using (public.es_admin(''__SCHEMA__'')) with check (public.es_admin(''__SCHEMA__''))', t);
  end loop;
  -- Rutas puede leer lotes (para despachar) pero no escribirlos
  execute 'drop policy if exists "miembros_leen" on __SCHEMA__.lotes';
  execute 'create policy "miembros_leen" on __SCHEMA__.lotes for select to authenticated using (public.es_miembro(''__SCHEMA__''))';
end $$;
grant select, insert, update, delete on rutas, visitas to authenticated;
grant select on rutas_resumen, puntos_venta_resumen to authenticated;
revoke execute on function asignar_fifo(uuid,uuid,integer), registrar_visita(jsonb), marcar_pago(uuid,text,text) from public, anon;
grant execute on function asignar_fifo(uuid,uuid,integer), registrar_visita(jsonb), marcar_pago(uuid,text,text) to authenticated;

reset search_path;

-- Consejo y legal
-- ===== Consejo (metas, juntas, compromisos) y Legal (documentos) — bloque por esquema =====
set search_path to __SCHEMA__, public;

-- Metas anuales. tipo 'ventas' se calcula del sistema (ventas netas acumuladas del año);
-- tipo 'manual' se actualiza en cada junta con un avance.
create table if not exists metas (
  id uuid primary key default gen_random_uuid(),
  anio integer not null,
  tipo text not null default 'manual' check (tipo in ('ventas','manual')),
  nombre text not null,
  descripcion text,
  valor_meta numeric(14,2) not null default 0,
  unidad text not null default 'MXN',          -- MXN, bolsas, tiendas, %, clientes, texto libre
  responsable_id uuid references public.perfiles(id),
  orden integer not null default 0,
  creado_en timestamptz not null default now()
);
create index if not exists metas_anio_idx on metas (anio, orden);

create table if not exists metas_avances (
  id uuid primary key default gen_random_uuid(),
  meta_id uuid not null references metas(id) on delete cascade,
  mes date not null,                            -- primer día del mes
  valor numeric(14,2) not null default 0,       -- valor acumulado al cierre del mes
  nota text,
  creado_en timestamptz not null default now(),
  unique (meta_id, mes)
);

-- Juntas mensuales de consejo
create table if not exists juntas (
  id uuid primary key default gen_random_uuid(),
  mes date not null unique,                     -- mes que se revisa (primer día)
  fecha timestamptz,                            -- cuándo se celebró
  asistentes text,
  minuta jsonb not null default '{}'::jsonb,    -- { ventas, canales, gastos, marketing, operaciones, rh, otros }
  acuerdos text,
  estado text not null default 'borrador' check (estado in ('borrador','cerrada')),
  creado_por uuid references public.perfiles(id),
  cerrada_en timestamptz,
  creado_en timestamptz not null default now()
);

create table if not exists compromisos (
  id uuid primary key default gen_random_uuid(),
  junta_id uuid references juntas(id) on delete set null,
  descripcion text not null,
  area text,
  responsable_id uuid references public.perfiles(id),
  fecha_limite date,
  estado text not null default 'pendiente' check (estado in ('pendiente','hecho','cancelado')),
  completado_en timestamptz,
  nota_cierre text,
  creado_en timestamptz not null default now()
);
create index if not exists compromisos_estado_idx on compromisos (estado, fecha_limite);

-- Legal: documentos y datos fijos
create table if not exists documentos_legales (
  id uuid primary key default gen_random_uuid(),
  categoria text not null check (categoria in ('constitutivo','asamblea','fiscal','bancario','contrato','permiso','otro')),
  titulo text not null,
  descripcion text,
  archivo text,                                 -- ruta en Storage (bucket "legal")
  archivo_nombre text,
  contraparte text,                             -- con quién es el contrato (tienda, retailer, proveedor)
  punto_venta_id uuid references puntos_venta(id),
  fecha_documento date,
  vigencia_hasta date,
  creado_por uuid references public.perfiles(id),
  creado_en timestamptz not null default now()
);
create index if not exists documentos_legales_cat_idx on documentos_legales (categoria, fecha_documento desc);

create table if not exists datos_empresa (
  clave text primary key,                       -- razon_social, rfc, domicilio_fiscal, regimen, representante, notario, ...
  valor text,
  actualizado_en timestamptz not null default now()
);

create table if not exists cuentas_bancarias (
  id uuid primary key default gen_random_uuid(),
  banco text not null,
  titular text,
  clabe text,
  cuenta text,
  uso text,                                     -- operación, nómina, ahorro...
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);

-- Seguridad: consejo y legal solo para administradores
do $$
declare t text;
begin
  for t in select unnest(array['metas','metas_avances','juntas','compromisos','documentos_legales','datos_empresa','cuentas_bancarias']) loop
    execute format('alter table __SCHEMA__.%I enable row level security', t);
    execute format('drop policy if exists "admins_todo" on __SCHEMA__.%I', t);
    execute format('create policy "admins_todo" on __SCHEMA__.%I for all to authenticated using (public.es_admin(''__SCHEMA__'')) with check (public.es_admin(''__SCHEMA__''))', t);
  end loop;
end $$;
grant select, insert, update, delete on metas, metas_avances, juntas, compromisos, documentos_legales, datos_empresa, cuentas_bancarias to authenticated;

reset search_path;

-- Dashboard, metas mensuales, presupuestos, web, notas, tokens
-- ===== Dashboard semanal, metas mensuales por canal, presupuestos, web, notas y tokens — bloque por esquema =====
set search_path to __SCHEMA__, public;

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
    execute format('alter table __SCHEMA__.%I enable row level security', t);
    execute format('drop policy if exists "admins_todo" on __SCHEMA__.%I', t);
    execute format('create policy "admins_todo" on __SCHEMA__.%I for all to authenticated using (public.es_admin(''__SCHEMA__'')) with check (public.es_admin(''__SCHEMA__''))', t);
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
    execute format('create policy "miembros_todo" on __SCHEMA__.%I for all to authenticated using (public.es_miembro(''__SCHEMA__'')) with check (public.es_miembro(''__SCHEMA__''))', t);
  end loop;
end $$;
grant select, insert, update, delete on paquetes, paquete_componentes to authenticated;

reset search_path;

-- Clave de servicio (conector de Claude, sincronizaciones)
grant usage on schema __SCHEMA__ to service_role;
grant all on all tables in schema __SCHEMA__ to service_role;
grant all on all sequences in schema __SCHEMA__ to service_role;
grant execute on all functions in schema __SCHEMA__ to service_role;
alter default privileges in schema __SCHEMA__ grant all on tables to service_role;
alter default privileges in schema __SCHEMA__ grant all on sequences to service_role;
alter default privileges in schema __SCHEMA__ grant execute on functions to service_role;

-- ===== Envíos: paquetería y guía del pedido (se envían a Shopify al despachar) — bloque por esquema =====
set search_path to __SCHEMA__, public;
alter table pedidos add column if not exists paqueteria text;
alter table pedidos add column if not exists guia text;
alter table pedidos add column if not exists guia_url text;
alter table pedidos add column if not exists enviado_shopify_en timestamptz;
reset search_path;

-- ===== Recepciones (envíos del maquilador con varios productos; cada producto es un lote) — bloque por esquema =====
set search_path to __SCHEMA__, public;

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
create policy "admins_todo" on recepciones for all to authenticated using (public.es_admin('__SCHEMA__')) with check (public.es_admin('__SCHEMA__'));
drop policy if exists "miembros_leen" on recepciones;
create policy "miembros_leen" on recepciones for select to authenticated using (public.es_miembro('__SCHEMA__'));
grant select, insert, update, delete on recepciones to authenticated;
grant all on recepciones to service_role;

-- Crea la recepción y un lote por producto con sus costos; opcionalmente les da entrada al almacén.
-- p: {codigo, maquilador_id, fecha_produccion, fecha_caducidad, notas, recibir,
--     lineas: [{producto_id, bolsas, fecha_caducidad, costos: [{concepto, monto}]}]}
create or replace function crear_recepcion(p jsonb) returns uuid language plpgsql set search_path = __SCHEMA__, public as $$
declare v_rec uuid; v_lote uuid; l jsonb; c jsonb; v_sku text; v_codigo text;
begin
  if coalesce(trim(p->>'codigo'), '') = '' then raise exception 'Falta el código del lote'; end if;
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
  raise exception 'Ya existe un lote con ese código';
end $$;
revoke execute on function crear_recepcion(jsonb) from public, anon;
grant execute on function crear_recepcion(jsonb) to authenticated, service_role;

reset search_path;

-- ===== Ajustes (interruptor de escritura a Shopify) y reinicio de datos de prueba — bloque por esquema =====
set search_path to __SCHEMA__, public;

create table if not exists ajustes (
  clave           text primary key,
  valor           jsonb not null,
  actualizado_en  timestamptz not null default now()
);
alter table ajustes enable row level security;
drop policy if exists "admins_todo" on ajustes;
create policy "admins_todo" on ajustes for all to authenticated using (public.es_admin('__SCHEMA__')) with check (public.es_admin('__SCHEMA__'));
grant select, insert, update, delete on ajustes to authenticated;
grant all on ajustes to service_role;
-- Arranca apagado: la app solo lee de Shopify hasta que se active en Integraciones.
insert into ajustes (clave, valor) values ('shopify_escritura', 'false') on conflict (clave) do nothing;

-- Borra datos para empezar de cero. Siempre borra la operación (pedidos, lotes, inventario, visitas, gastos,
-- métricas web y bitácora). Grupos opcionales: clientes, puntos_venta (y rutas), maquiladores, direccion
-- (tareas, notas, juntas y compromisos, avances de metas). Nunca toca productos, paquetes, almacenes, metas,
-- presupuestos, legal, usuarios ni tokens. Devuelve cuántos registros borró por tabla.
create or replace function reiniciar_datos(p_grupos text[]) returns jsonb
language plpgsql security definer set search_path = __SCHEMA__, public as $$
declare r jsonb := '{}'::jsonb; n integer;
begin
  if not public.es_admin('__SCHEMA__') then raise exception 'Solo un administrador puede borrar datos'; end if;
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

-- ===== Gastos con categorías, subcategorías y proveedores; campañas de marketing; permisos por módulo — bloque por esquema =====
set search_path to __SCHEMA__, public;

-- Categorías (padre_id nulo) y subcategorías (padre_id = categoría)
create table if not exists gasto_categorias (
  id         uuid primary key default gen_random_uuid(),
  nombre     text not null,
  padre_id   uuid references gasto_categorias(id) on delete cascade,
  orden      integer not null default 0,
  activo     boolean not null default true,
  creado_en  timestamptz not null default now()
);
create unique index if not exists gasto_categorias_nombre_uq on gasto_categorias (coalesce(padre_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(nombre));

create table if not exists proveedores (
  id               uuid primary key default gen_random_uuid(),
  nombre           text not null,
  rfc              text,
  contacto         text,
  telefono         text,
  email            text,
  categoria_id     uuid references gasto_categorias(id) on delete set null,
  subcategoria_id  uuid references gasto_categorias(id) on delete set null,
  notas            text,
  activo           boolean not null default true,
  creado_en        timestamptz not null default now()
);
create unique index if not exists proveedores_nombre_uq on proveedores (lower(nombre));

alter table gastos add column if not exists categoria_id uuid references gasto_categorias(id) on delete set null;
alter table gastos add column if not exists subcategoria_id uuid references gasto_categorias(id) on delete set null;
alter table gastos add column if not exists proveedor_id uuid references proveedores(id) on delete set null;
alter table gastos add column if not exists metodo_pago text;
create index if not exists gastos_fecha_idx on gastos (fecha);

-- Categorías iniciales
insert into gasto_categorias (nombre, orden)
select v.nombre, v.orden from (values
  ('Renta y servicios', 1), ('Nómina y honorarios', 2), ('Logística', 3), ('Administración', 4),
  ('Impuestos y trámites', 5), ('Equipo y mantenimiento', 6), ('Otros', 99)
) as v(nombre, orden)
where not exists (select 1 from gasto_categorias c where c.padre_id is null and lower(c.nombre) = lower(v.nombre));
insert into gasto_categorias (nombre, padre_id, orden)
select v.sub, c.id, v.orden from (values
  ('Renta y servicios','Renta',1), ('Renta y servicios','Luz',2), ('Renta y servicios','Agua',3), ('Renta y servicios','Internet y teléfono',4),
  ('Nómina y honorarios','Sueldos',1), ('Nómina y honorarios','Honorarios',2), ('Nómina y honorarios','IMSS e impuestos de nómina',3),
  ('Logística','Paquetería',1), ('Logística','Gasolina',2), ('Logística','Fletes',3), ('Logística','Casetas y estacionamiento',4),
  ('Administración','Contabilidad',1), ('Administración','Software y suscripciones',2), ('Administración','Comisiones bancarias',3), ('Administración','Papelería',4),
  ('Impuestos y trámites','Impuestos',1), ('Impuestos y trámites','Permisos y trámites',2),
  ('Equipo y mantenimiento','Equipo',1), ('Equipo y mantenimiento','Mantenimiento',2)
) as v(cat, sub, orden)
join gasto_categorias c on c.padre_id is null and lower(c.nombre) = lower(v.cat)
where not exists (select 1 from gasto_categorias s where s.padre_id = c.id and lower(s.nombre) = lower(v.sub));
-- Categorías que ya se usaban en gastos anteriores
insert into gasto_categorias (nombre, orden)
select distinct g.categoria, 50 from gastos g
where g.categoria is not null and trim(g.categoria) <> ''
  and not exists (select 1 from gasto_categorias c where c.padre_id is null and lower(c.nombre) = lower(g.categoria));
update gastos g set categoria_id = c.id from gasto_categorias c
where g.categoria_id is null and c.padre_id is null and lower(c.nombre) = lower(g.categoria);

-- Campañas de marketing (externo_id: id de la campaña en Meta u otra plataforma)
create table if not exists campanas (
  id             uuid primary key default gen_random_uuid(),
  nombre         text not null,
  canal          text not null default 'meta',
  objetivo       text,
  estado         text not null default 'activa' check (estado in ('planeada','activa','pausada','terminada')),
  fecha_inicio   date not null default current_date,
  fecha_fin      date,
  presupuesto    numeric(12,2),
  enlace         text,
  externo_id     text,
  notas          text,
  creado_en      timestamptz not null default now()
);
-- Cada registro de gasto de marketing puede ligarse a una campaña y traer sus resultados del periodo
alter table gastos_marketing add column if not exists campana_id uuid references campanas(id) on delete set null;
alter table gastos_marketing add column if not exists impresiones integer;
alter table gastos_marketing add column if not exists alcance integer;
alter table gastos_marketing add column if not exists clics integer;
alter table gastos_marketing add column if not exists conversiones integer;
alter table gastos_marketing add column if not exists ingresos numeric(12,2);
create index if not exists gastos_marketing_campana_idx on gastos_marketing (campana_id);

grant select, insert, update, delete on gasto_categorias, proveedores, campanas to authenticated;
grant all on gasto_categorias, proveedores, campanas to service_role;

-- Permisos por módulo: ver para leer, editar para escribir
do $$
declare r record;
begin
  for r in select * from (values
    ('gastos','gastos'), ('gasto_categorias','gastos'), ('proveedores','gastos'),
    ('gastos_marketing','marketing'), ('campanas','marketing'),
    ('lote_costos','produccion'), ('maquiladores','produccion'), ('recepciones','produccion'), ('lotes','produccion'),
    ('metas_mensuales','dashboard'), ('metas_indicadores','dashboard'), ('web_diario','dashboard'), ('notas','dashboard')
  ) as t(tabla, modulo) loop
    execute format('alter table __SCHEMA__.%I enable row level security', r.tabla);
    execute format('drop policy if exists "admins_todo" on __SCHEMA__.%I', r.tabla);
    execute format('drop policy if exists "miembros_todo" on __SCHEMA__.%I', r.tabla);
    execute format('drop policy if exists "modulo_ver" on __SCHEMA__.%I', r.tabla);
    execute format('drop policy if exists "modulo_alta" on __SCHEMA__.%I', r.tabla);
    execute format('drop policy if exists "modulo_cambio" on __SCHEMA__.%I', r.tabla);
    execute format('drop policy if exists "modulo_baja" on __SCHEMA__.%I', r.tabla);
    execute format('create policy "modulo_ver" on __SCHEMA__.%I for select to authenticated using (public.puede(''__SCHEMA__'', %L, ''ver''))', r.tabla, r.modulo);
    execute format('create policy "modulo_alta" on __SCHEMA__.%I for insert to authenticated with check (public.puede(''__SCHEMA__'', %L, ''editar''))', r.tabla, r.modulo);
    execute format('create policy "modulo_cambio" on __SCHEMA__.%I for update to authenticated using (public.puede(''__SCHEMA__'', %L, ''editar'')) with check (public.puede(''__SCHEMA__'', %L, ''editar''))', r.tabla, r.modulo, r.modulo);
    execute format('create policy "modulo_baja" on __SCHEMA__.%I for delete to authenticated using (public.puede(''__SCHEMA__'', %L, ''editar''))', r.tabla, r.modulo);
  end loop;
end $$;
-- Los lotes los leen todos los miembros (el despacho y las visitas usan su costo y caducidad)
drop policy if exists "miembros_leen" on lotes;
create policy "miembros_leen" on lotes for select to authenticated using (public.es_miembro('__SCHEMA__'));
-- Presupuestos: los ve y edita quien tiene dashboard o marketing
drop policy if exists "admins_todo" on presupuestos;
drop policy if exists "presupuestos_ver" on presupuestos;
drop policy if exists "presupuestos_editar" on presupuestos;
create policy "presupuestos_ver" on presupuestos for select to authenticated using (public.puede('__SCHEMA__', 'dashboard', 'ver') or public.puede('__SCHEMA__', 'marketing', 'ver'));
create policy "presupuestos_editar" on presupuestos for all to authenticated using (public.puede('__SCHEMA__', 'dashboard', 'editar') or public.puede('__SCHEMA__', 'marketing', 'editar')) with check (public.puede('__SCHEMA__', 'dashboard', 'editar') or public.puede('__SCHEMA__', 'marketing', 'editar'));

reset search_path;
