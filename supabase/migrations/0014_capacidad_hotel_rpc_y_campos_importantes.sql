-- Calcula el pico de ocupación (cuántas reservas se traslapan al mismo tiempo) en un rango de
-- fechas, para avisar o bloquear si una reserva nueva dejaría al hotel por encima de su capacidad.
-- Cuenta por reserva/estancia, no por perro individual (igual que la capacidad de transporte, que
-- tampoco distingue cuántos perros trae cada viaje).
create or replace function public.pico_ocupacion_hotel(p_entrada date, p_salida date, p_excluir_id uuid default null)
returns integer
language sql
stable
as $$
  select coalesce(max(ocupados), 0)::integer
  from (
    select count(*) as ocupados
    from generate_series(p_entrada, p_salida, interval '1 day') as dia
    join reservas r
      on r.fecha_entrada <= dia::date
     and r.fecha_salida >= dia::date
     and (p_excluir_id is null or r.id <> p_excluir_id)
    group by dia
  ) sub;
$$;

grant execute on function public.pico_ocupacion_hotel(date, date, uuid) to authenticated;

-- Datos importantes que se avisan si faltan en una reserva (sin impedir guardarla, solo se marca
-- en la lista de Reservas). El admin elige en Ajustes cuáles activar. La dirección no está aquí
-- porque tiene su propia regla: solo cuenta como faltante si la reserva usa transporte.
create table if not exists ajustes_campos_importantes (
  clave text primary key,
  etiqueta text not null,
  activo boolean not null default false
);

alter table ajustes_campos_importantes enable row level security;

create policy "admin_all" on ajustes_campos_importantes
  for all using (current_user_is_admin()) with check (current_user_is_admin());
create policy "acceso_pagina_select" on ajustes_campos_importantes
  for select using (tiene_pagina('ajustes') or tiene_pagina('reservas'));
create policy "acceso_pagina_escritura_u" on ajustes_campos_importantes
  for update using (tiene_pagina('ajustes')) with check (tiene_pagina('ajustes'));

grant select, update on ajustes_campos_importantes to authenticated;

insert into ajustes_campos_importantes (clave, etiqueta, activo) values
('telefono_cliente', 'Teléfono del cliente', true),
('fecha_salida', 'Fecha de salida', true),
('mascota_alergias', 'Alergias del perro', true),
('mascota_raza', 'Raza del perro', false)
on conflict (clave) do nothing;
