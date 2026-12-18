-- Hasta ahora, para que alguien nuevo pudiera entrar a la app, esa persona tenía que crear su
-- cuenta ella misma en la página de inicio de sesión, y solo hasta que lo hacía aparecía en
-- Usuarios para que el admin le diera permisos. El admin quiere poder "invitar" a alguien de
-- una vez, dejando listos sus permisos, para que en cuanto esa persona cree su cuenta con ese
-- correo ya le queden puestos automáticamente (sin exponer ninguna llave de administrador del
-- lado del navegador: todo pasa por un trigger dentro de la base de datos).

create table if not exists invitaciones (
  email text primary key,
  rol text not null default 'sin_asignar' check (rol in ('admin', 'sin_asignar')),
  paginas_permitidas text[] not null default '{}',
  created_at timestamptz not null default now()
);

alter table invitaciones enable row level security;

create policy "admin_all" on invitaciones
  for all using (current_user_is_admin()) with check (current_user_is_admin());

grant select, insert, update, delete on invitaciones to authenticated;

-- Al crear su perfil (como ya hacía esta función), si su correo coincide con una invitación
-- pendiente, le aplica de una vez el rol y las páginas que el admin ya le había dejado listas,
-- y borra la invitación (ya se usó).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  inv record;
begin
  insert into public.perfiles (id, email)
  values (new.id, new.email)
  on conflict (id) do nothing;

  select * into inv from invitaciones where lower(email) = lower(new.email) limit 1;
  if found then
    update perfiles set rol = inv.rol, paginas_permitidas = inv.paginas_permitidas where id = new.id;
    delete from invitaciones where email = inv.email;
  end if;

  return new;
end;
$function$;
