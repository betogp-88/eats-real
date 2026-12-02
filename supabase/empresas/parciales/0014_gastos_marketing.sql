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
    execute format('create policy "modulo_ver" on __SCHEMA__.%I for select to authenticated using (public.puede(''__EMPRESA__'', %L, ''ver''))', r.tabla, r.modulo);
    execute format('create policy "modulo_alta" on __SCHEMA__.%I for insert to authenticated with check (public.puede(''__EMPRESA__'', %L, ''editar''))', r.tabla, r.modulo);
    execute format('create policy "modulo_cambio" on __SCHEMA__.%I for update to authenticated using (public.puede(''__EMPRESA__'', %L, ''editar'')) with check (public.puede(''__EMPRESA__'', %L, ''editar''))', r.tabla, r.modulo, r.modulo);
    execute format('create policy "modulo_baja" on __SCHEMA__.%I for delete to authenticated using (public.puede(''__EMPRESA__'', %L, ''editar''))', r.tabla, r.modulo);
  end loop;
end $$;
-- Los lotes los leen todos los miembros (el despacho y las visitas usan su costo y caducidad)
drop policy if exists "miembros_leen" on lotes;
create policy "miembros_leen" on lotes for select to authenticated using (public.es_miembro('__EMPRESA__'));
-- Presupuestos: los ve y edita quien tiene dashboard o marketing
drop policy if exists "admins_todo" on presupuestos;
drop policy if exists "presupuestos_ver" on presupuestos;
drop policy if exists "presupuestos_editar" on presupuestos;
create policy "presupuestos_ver" on presupuestos for select to authenticated using (public.puede('__EMPRESA__', 'dashboard', 'ver') or public.puede('__EMPRESA__', 'marketing', 'ver'));
create policy "presupuestos_editar" on presupuestos for all to authenticated using (public.puede('__EMPRESA__', 'dashboard', 'editar') or public.puede('__EMPRESA__', 'marketing', 'editar')) with check (public.puede('__EMPRESA__', 'dashboard', 'editar') or public.puede('__EMPRESA__', 'marketing', 'editar'));

reset search_path;
