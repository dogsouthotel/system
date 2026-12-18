-- "Tarifas" se convierte en "Ajustes" (settings), una página más amplia donde además de las
-- tarifas va a vivir: la capacidad máxima de transportes por día, y los días en que no hay
-- transporte (domingos siempre, más los días festivos que se registren aquí). Esto es para que
-- a los empleados no se les pase pedir transporte en una fecha en la que no se puede.

-- Renombra la página 'tarifas' a 'ajustes' en todos lados donde ya se usaba ese nombre.
update perfiles set paginas_permitidas = array_replace(paginas_permitidas, 'tarifas', 'ajustes');

drop policy if exists "acceso_pagina_select" on tarifas;
drop policy if exists "acceso_pagina_escritura" on tarifas;
drop policy if exists "acceso_pagina_escritura_u" on tarifas;
drop policy if exists "acceso_pagina_escritura_d" on tarifas;

create policy "acceso_pagina_select" on tarifas
  for select using (tiene_pagina('ajustes') or tiene_pagina('reservas'));
create policy "acceso_pagina_escritura" on tarifas
  for insert with check (tiene_pagina('ajustes'));
create policy "acceso_pagina_escritura_u" on tarifas
  for update using (tiene_pagina('ajustes')) with check (tiene_pagina('ajustes'));
create policy "acceso_pagina_escritura_d" on tarifas
  for delete using (tiene_pagina('ajustes'));

-- Capacidad máxima de transportes (entrada o salida) que se pueden agendar el mismo día.
-- Se guarda junto con las demás tarifas porque usa exactamente la misma estructura
-- (clave/valor) y ya se carga en Reservas desde ahí.
insert into tarifas (clave, nombre, descripcion, valor)
values (
  'capacidad_transporte_dia',
  'Capacidad de transporte por día',
  'Máximo de viajes de transporte (entrada o salida) que se pueden agendar el mismo día. Ajusta este número según cuántos viajes puede hacer tu flotilla en un día.',
  6
)
on conflict (clave) do nothing;

create table if not exists dias_festivos (
  id uuid primary key default gen_random_uuid(),
  fecha date not null unique,
  nombre text not null,
  created_at timestamptz not null default now()
);

alter table dias_festivos enable row level security;

create policy "admin_all" on dias_festivos
  for all using (current_user_is_admin()) with check (current_user_is_admin());
create policy "acceso_pagina_select" on dias_festivos
  for select using (tiene_pagina('ajustes') or tiene_pagina('reservas'));
create policy "acceso_pagina_escritura" on dias_festivos
  for insert with check (tiene_pagina('ajustes'));
create policy "acceso_pagina_escritura_u" on dias_festivos
  for update using (tiene_pagina('ajustes')) with check (tiene_pagina('ajustes'));
create policy "acceso_pagina_escritura_d" on dias_festivos
  for delete using (tiene_pagina('ajustes'));

-- Días festivos oficiales de México (los que marca la Ley Federal del Trabajo), 2026 y 2027.
-- Los que "caen en lunes" (Constitución, Benito Juárez, Revolución) ya están calculados para
-- esos dos años específicos, no como regla recurrente.
insert into dias_festivos (fecha, nombre) values
  ('2026-01-01', 'Año Nuevo'),
  ('2026-02-02', 'Día de la Constitución'),
  ('2026-03-16', 'Natalicio de Benito Juárez'),
  ('2026-05-01', 'Día del Trabajo'),
  ('2026-09-16', 'Día de la Independencia'),
  ('2026-11-16', 'Día de la Revolución'),
  ('2026-12-25', 'Navidad'),
  ('2027-01-01', 'Año Nuevo'),
  ('2027-02-01', 'Día de la Constitución'),
  ('2027-03-15', 'Natalicio de Benito Juárez'),
  ('2027-05-01', 'Día del Trabajo'),
  ('2027-09-16', 'Día de la Independencia'),
  ('2027-11-15', 'Día de la Revolución'),
  ('2027-12-25', 'Navidad')
on conflict (fecha) do nothing;
