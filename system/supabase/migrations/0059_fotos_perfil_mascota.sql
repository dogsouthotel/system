-- Hasta 3 fotos de identificación por perro, en su perfil (reservas.html) — distinto de la
-- tabla "fotos" (fotos.html, bulk de fotos/videos etiquetados por perro): esto es nada más 2-3
-- fotos fijas para reconocer de un vistazo cuál perro es cuál, guardadas directo en el perro.
alter table mascotas
  add column if not exists fotos_perfil text[] not null default '{}';

alter table mascotas
  drop constraint if exists fotos_perfil_max_3;
alter table mascotas
  add constraint fotos_perfil_max_3 check (array_length(fotos_perfil, 1) is null or array_length(fotos_perfil, 1) <= 3);

comment on column mascotas.fotos_perfil is 'Rutas (dentro del bucket fotos-perfil-mascota) de hasta 3 fotos para identificar al perro.';

-- Bucket privado aparte del de fotos.html (fotos-perros): mismo permiso que edita el perfil del
-- perro (reservas), no el de fotos.html, y sin relación con la tabla fotos/foto_mascotas.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos-perfil-mascota', 'fotos-perfil-mascota', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

drop policy if exists fotos_perfil_mascota_ver on storage.objects;
create policy fotos_perfil_mascota_ver on storage.objects for select
  using (bucket_id = 'fotos-perfil-mascota' and tiene_pagina('reservas'));

drop policy if exists fotos_perfil_mascota_subir on storage.objects;
create policy fotos_perfil_mascota_subir on storage.objects for insert
  with check (bucket_id = 'fotos-perfil-mascota' and tiene_pagina('reservas'));

drop policy if exists fotos_perfil_mascota_actualizar on storage.objects;
create policy fotos_perfil_mascota_actualizar on storage.objects for update
  using (bucket_id = 'fotos-perfil-mascota' and tiene_pagina('reservas'))
  with check (bucket_id = 'fotos-perfil-mascota' and tiene_pagina('reservas'));

drop policy if exists fotos_perfil_mascota_borrar on storage.objects;
create policy fotos_perfil_mascota_borrar on storage.objects for delete
  using (bucket_id = 'fotos-perfil-mascota' and tiene_pagina('reservas'));
