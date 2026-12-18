-- Hasta ahora el texto que usa el bot de WhatsApp para contestar preguntas del negocio
-- (ubicación, qué incluye, qué se necesita llevar, transporte, anticipo, datos que se piden de
-- cada perro) estaba fijo en el código de la Edge Function (INFO_NEGOCIO_ESTATICA) — cambiarlo
-- necesitaba que un desarrollador editara código y desplegara. Esta tabla lo mueve a la base de
-- datos (mismo patrón que "tarifas") para que se pueda editar desde Ajustes, sin tocar código.
create table if not exists configuracion_bot (
  id uuid primary key default gen_random_uuid(),
  clave text not null unique,
  nombre text not null,
  descripcion text,
  valor text not null default '',
  updated_at timestamptz not null default now()
);

alter table configuracion_bot enable row level security;

create policy "acceso_pagina_select" on configuracion_bot
  for select using (tiene_pagina('ajustes'));
create policy "acceso_pagina_escritura" on configuracion_bot
  for insert with check (tiene_pagina('ajustes'));
create policy "acceso_pagina_escritura_u" on configuracion_bot
  for update using (tiene_pagina('ajustes')) with check (tiene_pagina('ajustes'));
create policy "acceso_pagina_escritura_d" on configuracion_bot
  for delete using (tiene_pagina('ajustes'));

-- Mismo texto que ya estaba fijo en el código, para que no cambie nada hasta que alguien lo
-- edite desde la app.
insert into configuracion_bot (clave, nombre, descripcion, valor) values (
  'info_negocio',
  'Información del negocio (bot de WhatsApp)',
  'Lo que la IA de WhatsApp usa para contestar preguntas del hotel: ubicación, qué incluye, qué se necesita llevar, transporte, política de anticipo y qué datos se piden de cada perro. Los precios no van aquí — esos siempre se jalan de Tarifas.',
  'Dogs Out está rodeado por naturaleza y aire limpio: más de 1000 metros cuadrados enrejados para que los perros convivan con otros de su tamaño, y 10 hectáreas para explorar. Duermen cómodos adentro con aire acondicionado, o afuera si lo prefieren.

Ubicación: Santiago, Nuevo León, a 30 minutos de Monterrey. El servicio de transporte (recoger/entregar al perro) tiene costo adicional (ver tarifas).

Incluido en la estancia: platos, camas, juguetes, dos paseos diarios (en grupo o individual), videos si los piden, y un baño al final de la estancia (se ensucian por el área natural).

Lo que necesitamos que el cliente traiga o tenga al día: el alimento del perro, la cartilla de vacunación actualizada, y la pastilla Bravecto (tratamiento antipulgas).

Transporte: horario de ida 8-11am, horario de regreso 4-7pm. Si el cliente no puede en esos horarios, se cobra una noche adicional o el cliente pasa por el perro. No hay servicio de transporte los domingos.

Para apartar fecha (política de anticipo): 50% de anticipo (cuando gusten, lo antes posible) y el otro 50% el primer día de la estancia.

Datos que se piden para anotar a cada perro cuando ya se va a hacer una reserva: nombre del dueño, nombre(s) del/los perro(s), sexo, raza, edad, si está esterilizado (sí/no), descripción física, y carácter (cómo es con la gente y con otros perros).'
) on conflict (clave) do nothing;
