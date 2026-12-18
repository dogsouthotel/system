-- A petición del usuario: ya no se crean cuentas por auto-registro con correo (se quita ese
-- flujo de login.html); ahora el admin crea cada cuenta directo desde Usuarios, con un
-- "usuario" simple (no un correo real) y una contraseña que el admin elige. Por dentro sigue
-- usando Supabase Auth (que requiere un correo), así que se genera uno sintético a partir del
-- usuario (usuario@dogsout.local) que nunca se le muestra ni se le pide a nadie.
alter table perfiles add column if not exists username text;
create unique index if not exists perfiles_username_unico on perfiles (lower(username)) where username is not null;
comment on column perfiles.username is 'Usuario simple para iniciar sesión (no es un correo real). El correo guardado en la columna email es sintético (usuario@dogsout.local), generado solo para que Supabase Auth funcione.';

-- La cuenta del admin que ya existía (creada antes de este cambio, con correo real) se queda
-- con el usuario "admin" para que pueda seguir entrando. Puede pedir que se lo cambie después.
update perfiles set username = 'admin' where email = 'dogsout.hotel@gmail.com' and username is null;

-- Ya no hay auto-registro, así que las invitaciones (que solo tenían sentido para pre-asignar
-- permisos antes de que alguien se registrara solo) ya no se usan: ahora el admin crea la
-- cuenta completa de una vez (usuario, contraseña, permisos) desde Usuarios.
drop table if exists invitaciones;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  insert into public.perfiles (id, email)
  values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$function$;
