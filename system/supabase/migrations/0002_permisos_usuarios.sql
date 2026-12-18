-- Permisos de acceso por pagina, controlados por el admin desde usuarios.html
-- Reemplaza el modelo rígido de roles (admin/transporte) por un modelo de
-- permisos por pagina: cada perfil tiene una lista de "pestañas" a las que
-- puede entrar. rol = 'admin' sigue viendo y pudiendo todo, sin excepcion.

alter table perfiles
  add column if not exists paginas_permitidas text[] not null default '{}';

-- Migra cualquier usuario que ya tuviera rol 'transporte' al nuevo modelo,
-- para que no pierda el acceso que ya tenia.
update perfiles
set paginas_permitidas = array['transporte']
where rol = 'transporte' and paginas_permitidas = '{}';

create or replace function tiene_pagina(pagina text)
returns boolean
language sql
security definer
stable
as $$
  select current_user_is_admin() or exists (
    select 1 from perfiles
    where id = auth.uid() and pagina = any(paginas_permitidas)
  );
$$;

-- Reservas / clientes / mascotas: pagina "reservas", o "dashboard" para las
-- vistas de finanzas (vista_ingresos_mensuales, vista_pagos_pendientes) que
-- leen reservas directamente con security_invoker.
create policy acceso_pagina on reservas for all
  using (tiene_pagina('reservas') or tiene_pagina('dashboard'))
  with check (tiene_pagina('reservas') or tiene_pagina('dashboard'));

create policy acceso_pagina on clientes for all
  using (tiene_pagina('reservas'))
  with check (tiene_pagina('reservas'));

create policy acceso_pagina on mascotas for all
  using (tiene_pagina('reservas'))
  with check (tiene_pagina('reservas'));

-- Tarifas: la usa tanto la pagina de Tarifas como el formulario de Reservas.
create policy acceso_pagina on tarifas for all
  using (tiene_pagina('tarifas') or tiene_pagina('reservas'))
  with check (tiene_pagina('tarifas'));

-- Gastos / categorias / movimientos de capital: pagina "gastos", o
-- "dashboard" para el balance general y las graficas de gastos por categoria.
create policy acceso_pagina on gastos for all
  using (tiene_pagina('gastos') or tiene_pagina('dashboard'))
  with check (tiene_pagina('gastos'));

create policy acceso_pagina on categorias_gasto for all
  using (tiene_pagina('gastos') or tiene_pagina('dashboard'))
  with check (tiene_pagina('gastos'));

create policy acceso_pagina on gastos_recurrentes for all
  using (tiene_pagina('gastos'))
  with check (tiene_pagina('gastos'));

create policy acceso_pagina on movimientos_capital for all
  using (tiene_pagina('gastos') or tiene_pagina('dashboard'))
  with check (tiene_pagina('gastos'));

create policy acceso_pagina on empleados for all
  using (tiene_pagina('gastos'))
  with check (tiene_pagina('gastos'));
