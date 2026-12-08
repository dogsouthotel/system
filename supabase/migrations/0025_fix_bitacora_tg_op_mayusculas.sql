-- registrar_cambio() comparaba tg_op (que Postgres entrega en MAYÚSCULAS: 'INSERT'/'UPDATE'/
-- 'DELETE') contra los literales en minúsculas 'update'/'insert'/'delete', así que las dos
-- condiciones nunca eran verdaderas y datos_anteriores/datos_nuevos quedaban siempre en NULL
-- desde que se creó la bitácora (migración 0017). La columna "accion" sí estaba bien porque esa
-- sí usaba lower(tg_op). Se corrige comparando lower(tg_op) en ambos casos.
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
    case when lower(tg_op) in ('update', 'delete') then to_jsonb(old) else null end,
    case when lower(tg_op) in ('insert', 'update') then to_jsonb(new) else null end
  );
  return coalesce(new, old);
end;
$function$;
