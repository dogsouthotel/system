-- Bitácora de cambios: a petición del usuario, un registro de quién hizo qué en las tablas más
-- sensibles (dinero: reservas, gastos, movimientos de capital), para poder revisar después quién
-- editó o borró algo y qué valores tenía antes. Solo el trigger puede escribir aquí (no hay grant
-- de insert/update/delete para 'authenticated'), así que nadie puede alterar ni borrar el
-- historial desde la app, ni siquiera el admin.
create table if not exists bitacora_cambios (
  id bigint generated always as identity primary key,
  tabla text not null,
  registro_id uuid,
  accion text not null check (accion in ('insert', 'update', 'delete')),
  usuario_id uuid,
  usuario_email text,
  datos_anteriores jsonb,
  datos_nuevos jsonb,
  created_at timestamptz not null default now()
);

create index on bitacora_cambios (tabla, registro_id);
create index on bitacora_cambios (created_at desc);

alter table bitacora_cambios enable row level security;

-- Solo el admin puede consultarla (es un historial de auditoría, no un dato operativo del día a día).
create policy "admin_select" on bitacora_cambios for select using (current_user_is_admin());

grant select on bitacora_cambios to authenticated;

create or replace function public.registrar_cambio()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_email text;
begin
  select email into v_email from perfiles where id = auth.uid();
  insert into bitacora_cambios (tabla, registro_id, accion, usuario_id, usuario_email, datos_anteriores, datos_nuevos)
  values (
    tg_table_name,
    coalesce(new.id, old.id),
    lower(tg_op),
    auth.uid(),
    v_email,
    case when tg_op in ('update', 'delete') then to_jsonb(old) else null end,
    case when tg_op in ('insert', 'update') then to_jsonb(new) else null end
  );
  return coalesce(new, old);
end;
$function$;

create trigger trg_bitacora_reservas
  after insert or update or delete on reservas
  for each row execute function registrar_cambio();

create trigger trg_bitacora_gastos
  after insert or update or delete on gastos
  for each row execute function registrar_cambio();

create trigger trg_bitacora_movimientos_capital
  after insert or update or delete on movimientos_capital
  for each row execute function registrar_cambio();
