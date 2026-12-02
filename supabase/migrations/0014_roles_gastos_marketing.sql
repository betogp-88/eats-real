-- Roles (maestro, socio, operador, marketing, rutas) con permisos por módulo; gastos con categorías,
-- subcategorías y proveedores; campañas de marketing con resultados.
-- Ejecutar COMPLETO después de 0013. Aplica a public (global y Eats Real) y a maix.

-- ===== Roles y permisos (global, en public) =====
-- Roles: maestro (todo, incluye usuarios y permisos), socio, operador, marketing, rutas.
-- Los administradores actuales pasan a maestro para no perder acceso; el maestro ajusta a los demás en Usuarios.
alter table public.membresias drop constraint if exists membresias_rol_check;
update public.membresias set rol = 'maestro' where rol = 'admin';
alter table public.membresias alter column rol set default 'operador';
alter table public.membresias add constraint membresias_rol_check check (rol in ('maestro','socio','operador','marketing','rutas'));

-- Administración (finanzas, consejo, legal, integraciones): maestro y socio
create or replace function public.es_admin(p_empresa text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.membresias m where m.user_id = auth.uid() and m.empresa = p_empresa and m.rol in ('maestro','socio'));
$$;
create or replace function public.es_maestro(p_empresa text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.membresias m where m.user_id = auth.uid() and m.empresa = p_empresa and m.rol = 'maestro');
$$;
revoke execute on function public.es_maestro(text) from public, anon;
grant execute on function public.es_maestro(text) to authenticated;

-- Solo el maestro da de alta usuarios y cambia roles
drop policy if exists "admins_gestionan" on public.membresias;
drop policy if exists "maestro_gestiona" on public.membresias;
create policy "maestro_gestiona" on public.membresias for all to authenticated using (public.es_maestro(empresa)) with check (public.es_maestro(empresa));
drop policy if exists "miembros_ven_equipo" on public.membresias;
create policy "miembros_ven_equipo" on public.membresias for select to authenticated using (public.es_miembro(empresa));

-- Permisos por rol y módulo: ninguno, ver o editar (el maestro siempre puede todo)
create table if not exists public.permisos_rol (
  empresa  text not null,
  rol      text not null check (rol in ('socio','operador','marketing','rutas')),
  modulo   text not null,
  nivel    text not null check (nivel in ('ninguno','ver','editar')),
  primary key (empresa, rol, modulo)
);
alter table public.permisos_rol enable row level security;
drop policy if exists "miembros_leen" on public.permisos_rol;
create policy "miembros_leen" on public.permisos_rol for select to authenticated using (public.es_miembro(empresa));
drop policy if exists "maestro_edita" on public.permisos_rol;
create policy "maestro_edita" on public.permisos_rol for all to authenticated using (public.es_maestro(empresa)) with check (public.es_maestro(empresa));
grant select, insert, update, delete on public.permisos_rol to authenticated;
grant all on public.permisos_rol to service_role;

create or replace function public.puede(p_empresa text, p_modulo text, p_nivel text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case
      when m.rol = 'maestro' then true
      else coalesce((select case p.nivel when 'editar' then true when 'ver' then p_nivel = 'ver' else false end
                     from public.permisos_rol p where p.empresa = m.empresa and p.rol = m.rol and p.modulo = p_modulo), false)
    end
    from public.membresias m where m.user_id = auth.uid() and m.empresa = p_empresa), false);
$$;
revoke execute on function public.puede(text, text, text) from public, anon;
grant execute on function public.puede(text, text, text) to authenticated;

-- Permisos iniciales (el maestro los cambia en Usuarios)
insert into public.permisos_rol (empresa, rol, modulo, nivel)
select e.empresa, d.rol, d.modulo, d.nivel
from (values ('eats_real'), ('maix')) as e(empresa)
cross join (values
  ('socio','inicio','editar'),('socio','dashboard','editar'),('socio','consejo','editar'),('socio','legal','editar'),
  ('socio','pedidos','editar'),('socio','clientes','editar'),('socio','puntos_venta','editar'),('socio','rutas','editar'),
  ('socio','produccion','editar'),('socio','inventario','editar'),('socio','productos','editar'),('socio','gastos','editar'),
  ('socio','marketing','editar'),('socio','resultados','ver'),('socio','tareas','editar'),('socio','usuarios','ver'),('socio','integraciones','editar'),
  ('operador','inicio','ver'),('operador','pedidos','editar'),('operador','clientes','editar'),('operador','puntos_venta','editar'),
  ('operador','rutas','editar'),('operador','produccion','editar'),('operador','inventario','editar'),('operador','productos','ver'),
  ('operador','gastos','editar'),('operador','tareas','editar'),
  ('marketing','inicio','ver'),('marketing','dashboard','ver'),('marketing','marketing','editar'),('marketing','clientes','ver'),
  ('marketing','pedidos','ver'),('marketing','productos','ver'),('marketing','tareas','editar'),
  ('rutas','rutas','editar'),('rutas','puntos_venta','ver'),('rutas','tareas','editar')
) as d(rol, modulo, nivel)
on conflict do nothing;

-- ===== Gastos con categorías, subcategorías y proveedores; campañas de marketing; permisos por módulo — bloque por esquema =====
set search_path to public, public;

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
    execute format('alter table public.%I enable row level security', r.tabla);
    execute format('drop policy if exists "admins_todo" on public.%I', r.tabla);
    execute format('drop policy if exists "miembros_todo" on public.%I', r.tabla);
    execute format('drop policy if exists "modulo_ver" on public.%I', r.tabla);
    execute format('drop policy if exists "modulo_alta" on public.%I', r.tabla);
    execute format('drop policy if exists "modulo_cambio" on public.%I', r.tabla);
    execute format('drop policy if exists "modulo_baja" on public.%I', r.tabla);
    execute format('create policy "modulo_ver" on public.%I for select to authenticated using (public.puede(''eats_real'', %L, ''ver''))', r.tabla, r.modulo);
    execute format('create policy "modulo_alta" on public.%I for insert to authenticated with check (public.puede(''eats_real'', %L, ''editar''))', r.tabla, r.modulo);
    execute format('create policy "modulo_cambio" on public.%I for update to authenticated using (public.puede(''eats_real'', %L, ''editar'')) with check (public.puede(''eats_real'', %L, ''editar''))', r.tabla, r.modulo, r.modulo);
    execute format('create policy "modulo_baja" on public.%I for delete to authenticated using (public.puede(''eats_real'', %L, ''editar''))', r.tabla, r.modulo);
  end loop;
end $$;
-- Los lotes los leen todos los miembros (el despacho y las visitas usan su costo y caducidad)
drop policy if exists "miembros_leen" on lotes;
create policy "miembros_leen" on lotes for select to authenticated using (public.es_miembro('eats_real'));
-- Presupuestos: los ve y edita quien tiene dashboard o marketing
drop policy if exists "admins_todo" on presupuestos;
drop policy if exists "presupuestos_ver" on presupuestos;
drop policy if exists "presupuestos_editar" on presupuestos;
create policy "presupuestos_ver" on presupuestos for select to authenticated using (public.puede('eats_real', 'dashboard', 'ver') or public.puede('eats_real', 'marketing', 'ver'));
create policy "presupuestos_editar" on presupuestos for all to authenticated using (public.puede('eats_real', 'dashboard', 'editar') or public.puede('eats_real', 'marketing', 'editar')) with check (public.puede('eats_real', 'dashboard', 'editar') or public.puede('eats_real', 'marketing', 'editar'));

reset search_path;

-- ===== Gastos con categorías, subcategorías y proveedores; campañas de marketing; permisos por módulo — bloque por esquema =====
set search_path to maix, public;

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
    execute format('alter table maix.%I enable row level security', r.tabla);
    execute format('drop policy if exists "admins_todo" on maix.%I', r.tabla);
    execute format('drop policy if exists "miembros_todo" on maix.%I', r.tabla);
    execute format('drop policy if exists "modulo_ver" on maix.%I', r.tabla);
    execute format('drop policy if exists "modulo_alta" on maix.%I', r.tabla);
    execute format('drop policy if exists "modulo_cambio" on maix.%I', r.tabla);
    execute format('drop policy if exists "modulo_baja" on maix.%I', r.tabla);
    execute format('create policy "modulo_ver" on maix.%I for select to authenticated using (public.puede(''maix'', %L, ''ver''))', r.tabla, r.modulo);
    execute format('create policy "modulo_alta" on maix.%I for insert to authenticated with check (public.puede(''maix'', %L, ''editar''))', r.tabla, r.modulo);
    execute format('create policy "modulo_cambio" on maix.%I for update to authenticated using (public.puede(''maix'', %L, ''editar'')) with check (public.puede(''maix'', %L, ''editar''))', r.tabla, r.modulo, r.modulo);
    execute format('create policy "modulo_baja" on maix.%I for delete to authenticated using (public.puede(''maix'', %L, ''editar''))', r.tabla, r.modulo);
  end loop;
end $$;
-- Los lotes los leen todos los miembros (el despacho y las visitas usan su costo y caducidad)
drop policy if exists "miembros_leen" on lotes;
create policy "miembros_leen" on lotes for select to authenticated using (public.es_miembro('maix'));
-- Presupuestos: los ve y edita quien tiene dashboard o marketing
drop policy if exists "admins_todo" on presupuestos;
drop policy if exists "presupuestos_ver" on presupuestos;
drop policy if exists "presupuestos_editar" on presupuestos;
create policy "presupuestos_ver" on presupuestos for select to authenticated using (public.puede('maix', 'dashboard', 'ver') or public.puede('maix', 'marketing', 'ver'));
create policy "presupuestos_editar" on presupuestos for all to authenticated using (public.puede('maix', 'dashboard', 'editar') or public.puede('maix', 'marketing', 'editar')) with check (public.puede('maix', 'dashboard', 'editar') or public.puede('maix', 'marketing', 'editar'));

reset search_path;
