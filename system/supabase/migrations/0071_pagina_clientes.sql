-- Mejora pedida por Roberto (PDF 31 dic, mejora 4): nueva página "Clientes" (clientes.html) para
-- buscar un cliente y ver sus perros, teléfonos e historial de reservas en un solo lugar. Es de
-- solo lectura (no crea ni edita nada), así que solo hacen falta políticas SELECT nuevas — igual
-- que se hizo para "calendario" y "operaciones" en migraciones anteriores. RLS bloquea sin dar
-- error, así que sin esto alguien con SOLO el permiso "clientes" vería la página vacía.
drop policy if exists acceso_clientes_select_clientes on public.clientes;
create policy acceso_clientes_select_clientes on public.clientes for select
  using (tiene_pagina('clientes'));

drop policy if exists acceso_mascotas_select_clientes on public.mascotas;
create policy acceso_mascotas_select_clientes on public.mascotas for select
  using (tiene_pagina('clientes'));

drop policy if exists acceso_telefonos_select_clientes on public.telefonos;
create policy acceso_telefonos_select_clientes on public.telefonos for select
  using (tiene_pagina('clientes'));

drop policy if exists acceso_reservas_select_clientes on public.reservas;
create policy acceso_reservas_select_clientes on public.reservas for select
  using (tiene_pagina('clientes'));
