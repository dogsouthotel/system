-- Bandeja de WhatsApp (a petición del usuario, dic 2026): cuando un cliente escribe al número
-- de WhatsApp Business del hotel, el mensaje llega aquí vía la Edge Function whatsapp-webhook y
-- se muestra en la página solicitudes.html para que el staff lo revise y, si aplica, lo convierta
-- en una reserva real. Por ahora (opción B) nadie reserva solo: una persona siempre confirma.

create table if not exists whatsapp_conversaciones (
  telefono text primary key,
  nombre_whatsapp text,
  estatus text not null default 'nueva' check (estatus in ('nueva', 'revisada', 'convertida', 'descartada')),
  cliente_id uuid references clientes(id) on delete set null,
  reserva_id uuid references reservas(id) on delete set null,
  ultimo_mensaje_en timestamptz not null default now(),
  ultimo_mensaje_texto text,
  creado_en timestamptz not null default now()
);

create table if not exists whatsapp_mensajes (
  id uuid primary key default gen_random_uuid(),
  telefono text not null references whatsapp_conversaciones(telefono) on delete cascade,
  direccion text not null check (direccion in ('entrante', 'saliente')),
  texto text,
  wa_message_id text,
  enviado_por uuid references perfiles(id) on delete set null,
  creado_en timestamptz not null default now()
);

create index on whatsapp_mensajes (telefono, creado_en);
-- Evita guardar el mismo mensaje entrante dos veces si Meta reintenta la entrega del webhook
-- (puede pasar si no respondemos a tiempo); los mensajes salientes no tienen wa_message_id propio
-- al momento de guardarlos, así que no deben chocar entre ellos.
create unique index on whatsapp_mensajes (wa_message_id) where wa_message_id is not null;

alter table whatsapp_conversaciones enable row level security;
alter table whatsapp_mensajes enable row level security;

create policy acceso_pagina on whatsapp_conversaciones for all
  using (tiene_pagina('solicitudes'))
  with check (tiene_pagina('solicitudes'));

create policy acceso_pagina on whatsapp_mensajes for all
  using (tiene_pagina('solicitudes'))
  with check (tiene_pagina('solicitudes'));

grant select, insert, update, delete on whatsapp_conversaciones to authenticated;
grant select, insert, update, delete on whatsapp_mensajes to authenticated;
