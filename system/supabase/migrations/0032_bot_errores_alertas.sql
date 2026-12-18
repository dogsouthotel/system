-- Registro de fallos del bot de WhatsApp (la IA no contesta, o un envío a WhatsApp falla), más el
-- número de WhatsApp al que se le avisa cuando eso pasa. Antes de esto no había ninguna forma de
-- enterarse si el bot dejaba de funcionar: nadie se daba cuenta hasta que alguien revisaba
-- Solicitudes por su cuenta.

create table if not exists bot_errores (
  id uuid primary key default gen_random_uuid(),
  tipo text not null, -- 'ia' (la IA falló o no contestó) | 'envio' (no se pudo mandar el mensaje a WhatsApp)
  detalle text,
  telefono text,
  creado_en timestamptz not null default now(),
  revisado boolean not null default false
);

create index if not exists bot_errores_revisado_idx on bot_errores (revisado, creado_en desc);

alter table bot_errores enable row level security;

-- Solo lectura y marcar-como-revisado desde la app (Solicitudes y Ajustes); el Edge Function usa
-- el service_role, que no pasa por RLS, para insertar los errores.
create policy "acceso_pagina_select" on bot_errores
  for select using (tiene_pagina('solicitudes') or tiene_pagina('ajustes'));
create policy "acceso_pagina_escritura_u" on bot_errores
  for update using (tiene_pagina('solicitudes') or tiene_pagina('ajustes')) with check (tiene_pagina('solicitudes') or tiene_pagina('ajustes'));

-- Número de WhatsApp (dueño/administrador) al que se le manda un aviso cuando el bot falla.
-- Prellenado con el número de prueba ya usado en todo el desarrollo — editable desde
-- Ajustes → Bot de WhatsApp sin necesitar un despliegue.
insert into configuracion_bot (clave, nombre, descripcion, valor) values (
  'numero_alertas',
  'Número para avisos de error del bot',
  'A este número de WhatsApp se le manda un aviso cuando el bot falla de verdad (la IA no contesta, o no se pudo mandar un mensaje). Debe ser un número que ya pueda recibir mensajes de tu número de WhatsApp Business (en fase de prueba, el mismo que usas para probar). Déjalo vacío para no recibir avisos por WhatsApp.',
  '5218120360445'
) on conflict (clave) do nothing;
