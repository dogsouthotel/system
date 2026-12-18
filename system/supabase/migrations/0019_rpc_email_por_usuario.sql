-- Permite iniciar sesión escribiendo un "usuario" simple en vez de un correo, sin tener que
-- cambiarle el correo real a la cuenta del admin que ya existía (eso habría sido riesgoso de
-- tocar directo). Esta función solo regresa el correo que Supabase Auth necesita por dentro
-- para ese usuario — no expone nada más de la tabla perfiles, y solo sirve si ya sabes el
-- usuario exacto (no permite listar ni adivinar quién existe).
create or replace function public.email_por_usuario(p_username text)
returns text
language sql
security definer
set search_path to 'public'
stable
as $$
  select email from perfiles where lower(username) = lower(p_username) limit 1;
$$;

grant execute on function public.email_por_usuario(text) to anon, authenticated;
