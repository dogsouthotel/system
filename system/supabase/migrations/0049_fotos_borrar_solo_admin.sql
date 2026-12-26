-- Solo un admin puede borrar fotos. El equipo con permiso "fotos" ve, sube y clasifica.
drop policy if exists acceso_pagina on fotos;
create policy fotos_ver on fotos for select using (tiene_pagina('fotos'));
create policy fotos_subir on fotos for insert with check (tiene_pagina('fotos'));
create policy fotos_marcar on fotos for update using (tiene_pagina('fotos')) with check (tiene_pagina('fotos'));
create policy fotos_borrar on fotos for delete using (current_user_is_admin());
-- Lo único que se puede cambiar de una foto ya guardada es si es de llegada.
revoke update on fotos from authenticated;
grant update (tipo) on fotos to authenticated;

drop policy if exists fotos_perros_acceso on storage.objects;
create policy fotos_perros_ver on storage.objects for select to authenticated
  using (bucket_id = 'fotos-perros' and tiene_pagina('fotos'));
create policy fotos_perros_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos-perros' and tiene_pagina('fotos'));
-- Borrar archivos: el admin; los demás solo restos de una subida fallida (sin foto registrada).
create policy fotos_perros_borrar on storage.objects for delete to authenticated
  using (bucket_id = 'fotos-perros' and (current_user_is_admin() or (tiene_pagina('fotos')
    and not exists (select 1 from public.fotos f where f.ruta = objects.name or f.ruta_mini = objects.name))));
