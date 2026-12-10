alter table whatsapp_conversaciones
  add column if not exists modo text not null default 'automatico' check (modo in ('automatico', 'manual')),
  add column if not exists necesita_revision boolean not null default false,
  add column if not exists estado_bot jsonb not null default '{}'::jsonb;
