-- email_por_usuario es un oráculo de enumeración: cualquiera (incluso sin iniciar sesión) puede
-- llamarla con cualquier texto y, por si regresa un correo o null, saber si ese "usuario" existe
-- en el sistema — sin límite de velocidad, se podía probar una lista completa de usuarios
-- candidatos en segundos. Una limitación de velocidad real (por IP) necesitaría una tabla de
-- seguimiento y, para que el límite sea confiable, leer la IP real del llamador detrás de
-- PostgREST — más infraestructura de la que tiene sentido agregar en un solo paso. Como mitigación
-- inmediata y sin infraestructura nueva, se agrega una demora fija a cada llamada (igual que ya se
-- hizo en login.html para parejar el tiempo de respuesta): no detiene la enumeración por completo,
-- pero baja el máximo práctico a un puñado de intentos por segundo, encareciendo mucho una lista
-- grande de usuarios candidatos.
create or replace function public.email_por_usuario(p_username text)
returns text
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_email text;
begin
  perform pg_sleep(0.3);
  select email into v_email from perfiles where lower(username) = lower(p_username) limit 1;
  return v_email;
end;
$$;

grant execute on function public.email_por_usuario(text) to anon, authenticated;
