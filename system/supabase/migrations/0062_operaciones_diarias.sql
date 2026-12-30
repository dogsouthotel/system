-- Panel "Operaciones": checklist diario por perro (Lista AM, Comida AM, Paseo, Comida PM,
-- Lista PM), pensado para marcarse una tarea a la vez desde el celular. Una fila por
-- (fecha, perro) con 5 booleanos, en vez de una tabla "tareas" + "marcas" separada: el set de
-- tareas es fijo por ahora (igual que se acordó con el usuario), así que no hace falta
-- normalizarlo todavía — si algún día se vuelve configurable, se puede migrar a filas entonces.
create table if not exists operaciones_diarias (
  fecha date not null,
  mascota_id uuid not null references mascotas(id) on delete cascade,
  lista_am boolean not null default false,
  comida_am boolean not null default false,
  paseo boolean not null default false,
  comida_pm boolean not null default false,
  lista_pm boolean not null default false,
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid references perfiles(id) on delete set null,
  primary key (fecha, mascota_id)
);

comment on table operaciones_diarias is 'Checklist diario de tareas por perro hospedado (panel Operaciones). Una fila se crea la primera vez que se marca algo de ese perro ese día — si no existe fila, se asume que no se ha hecho nada.';

alter table operaciones_diarias enable row level security;

-- Igual que reservas/gastos: quien tiene 'operaciones' puede leer y escribir; dashboard
-- (para la tarjeta de avance del día + "días con tareas sin completar") solo necesita leer.
drop policy if exists acceso_operaciones on operaciones_diarias;
create policy acceso_operaciones on operaciones_diarias for all
  using (tiene_pagina('operaciones'))
  with check (tiene_pagina('operaciones'));

drop policy if exists acceso_operaciones_select_dashboard on operaciones_diarias;
create policy acceso_operaciones_select_dashboard on operaciones_diarias for select
  using (tiene_pagina('dashboard'));

-- El panel de Operaciones arma la lista de "perros que están hoy" leyendo reservas activas
-- (fecha_entrada <= hoy <= fecha_salida) y los perros del cliente de esa reserva — necesita
-- poder leer reservas y mascotas aunque esa persona no tenga también 'reservas'/'dashboard'.
-- Son políticas SELECT adicionales (se combinan con OR con la política existente de cada
-- tabla), no reemplazan nada de lo que ya podía hacer 'reservas'/'dashboard'.
drop policy if exists acceso_reservas_select_operaciones on reservas;
create policy acceso_reservas_select_operaciones on reservas for select
  using (tiene_pagina('operaciones'));

drop policy if exists acceso_mascotas_select_operaciones on mascotas;
create policy acceso_mascotas_select_operaciones on mascotas for select
  using (tiene_pagina('operaciones') or tiene_pagina('dashboard'));

-- service_role ya tiene privilegios por default (migración 0023) — falta el grant explícito
-- a authenticated que necesita toda tabla nueva (ver nota de bugs de grants: sin esto RLS no
-- importa, truena con "permission denied for table" antes de llegar a evaluar las políticas).
grant select, insert, update, delete on operaciones_diarias to authenticated;
