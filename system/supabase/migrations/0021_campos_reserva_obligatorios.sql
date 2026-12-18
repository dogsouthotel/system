-- A petición del usuario, el control de "qué es obligatorio" deja de estar repartido entre
-- atributos HTML fijos (required) y la tabla ajustes_campos_importantes (que solo avisaba, nunca
-- bloqueaba). Ahora TODO campo de una reserva, incluyendo los que antes eran siempre obligatorios
-- (Cliente, Perros, Fecha entrada, Total), tiene un nivel configurable en Ajustes:
--   apagado:     no se revisa.
--   aviso:       se puede guardar sin él, pero queda marcado "faltan datos" en la lista.
--   obligatorio: no deja guardar la reserva si falta.
-- Esta tabla reemplaza a ajustes_campos_importantes (que queda sin usarse, pendiente de borrar
-- una vez el admin confirme que ya no la necesita).
create table if not exists ajustes_campos_reserva (
  clave text primary key,
  etiqueta text not null,
  nivel text not null default 'aviso' check (nivel in ('apagado', 'aviso', 'obligatorio')),
  orden integer not null default 0
);

alter table ajustes_campos_reserva enable row level security;

create policy "admin_all" on ajustes_campos_reserva
  for all using (current_user_is_admin()) with check (current_user_is_admin());
create policy "acceso_pagina_select" on ajustes_campos_reserva
  for select using (tiene_pagina('ajustes') or tiene_pagina('reservas'));
create policy "acceso_pagina_escritura_u" on ajustes_campos_reserva
  for update using (tiene_pagina('ajustes')) with check (tiene_pagina('ajustes'));

grant select, update on ajustes_campos_reserva to authenticated;

-- Se siembra para reproducir exactamente el comportamiento actual: nada cambia hasta que el
-- admin entre a Ajustes y mueva algo. telefono_cliente/fecha_salida/mascota_sexo/
-- mascota_esterilizado/mascota_temperamento ya estaban en "aviso" (activo=true en la tabla
-- vieja); mascota_alergias/mascota_raza ya estaban apagados (el admin los apagó antes); cliente,
-- perros, fecha_entrada y total eran obligatorios fijos en el HTML/JS, ahora igual pero
-- configurable.
insert into ajustes_campos_reserva (clave, etiqueta, nivel, orden) values
('cliente', 'Cliente', 'obligatorio', 1),
('perros', 'Perros de este cliente (marca al menos uno)', 'obligatorio', 2),
('fecha_entrada', 'Fecha entrada', 'obligatorio', 3),
('fecha_salida', 'Fecha salida', 'obligatorio', 4),
('total', 'Total', 'obligatorio', 5),
('telefono_cliente', 'Teléfono del cliente', 'aviso', 6),
('direccion', 'Dirección (solo si hay transporte)', 'aviso', 7),
('mascota_sexo', 'Sexo del perro', 'aviso', 8),
('mascota_esterilizado', 'Esterilizado (perro)', 'aviso', 9),
('mascota_temperamento', 'Temperamento del perro', 'aviso', 10),
('mascota_alergias', 'Alergias del perro', 'apagado', 11),
('mascota_raza', 'Raza del perro', 'apagado', 12)
on conflict (clave) do nothing;

-- Para que se pueda guardar una reserva sin cliente o sin total cuando el admin los apague como
-- obligatorios. La app sigue bloqueando por JS mientras estén en "obligatorio"; esto solo quita
-- el candado a nivel de base de datos para cuando el admin decida que no lo sean.
alter table reservas alter column cliente_nombre drop not null;
alter table reservas alter column total drop not null;
