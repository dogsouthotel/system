-- Hasta ahora el teléfono del cliente solo se guardaba una vez (clientes.telefono) y además
-- se repetía suelto en cada reserva. Si un cliente tenía más de un número de contacto (ej. el
-- suyo y el de su pareja) no había dónde guardar el segundo, y la dirección tampoco se
-- actualizaba en el cliente cuando se corregía desde una reserva ya existente.
-- Se agrega una tabla de teléfonos (uno a muchos, igual que "mascotas") y se migra el
-- teléfono único que ya tenía cada cliente antes de quitar esa columna.

create table if not exists telefonos (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references clientes(id) on delete cascade,
  telefono text not null,
  created_at timestamptz not null default now()
);

alter table telefonos enable row level security;

create policy "admin_all" on telefonos
  for all using (current_user_is_admin()) with check (current_user_is_admin());

create policy "acceso_pagina" on telefonos
  for all using (tiene_pagina('reservas')) with check (tiene_pagina('reservas'));

insert into telefonos (cliente_id, telefono)
select id, telefono from clientes where telefono is not null and trim(telefono) <> '';

alter table clientes drop column telefono;
