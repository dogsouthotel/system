-- Fotos de los perros: foto de llegada y fotos de la estancia, clasificadas a mano (sin IA).
-- Permiso nuevo "fotos". Los archivos viven en un bucket PRIVADO.

create table if not exists fotos (
  id uuid primary key default gen_random_uuid(),
  ruta text not null unique,
  fecha date not null,
  tipo text not null default 'estancia' check (tipo in ('llegada', 'estancia')),
  subida_por uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists fotos_fecha_idx on fotos (fecha);

create table if not exists foto_mascotas (
  foto_id uuid not null references fotos(id) on delete cascade,
  mascota_id uuid not null references mascotas(id) on delete cascade,
  primary key (foto_id, mascota_id)
);
create index if not exists foto_mascotas_mascota_idx on foto_mascotas (mascota_id);

alter table fotos enable row level security;
alter table foto_mascotas enable row level security;
create policy acceso_pagina on fotos for all
  using (tiene_pagina('fotos')) with check (tiene_pagina('fotos'));
create policy acceso_pagina on foto_mascotas for all
  using (tiene_pagina('fotos')) with check (tiene_pagina('fotos'));
grant select, insert, update, delete on fotos, foto_mascotas to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos-perros', 'fotos-perros', false, 5242880, array['image/jpeg'])
on conflict (id) do nothing;

create policy fotos_perros_acceso on storage.objects for all to authenticated
  using (bucket_id = 'fotos-perros' and tiene_pagina('fotos'))
  with check (bucket_id = 'fotos-perros' and tiene_pagina('fotos'));

-- Perros hospedados en un día, sin dar acceso a montos ni datos de la reserva.
create or replace function perros_del_dia(dia date)
returns table (mascota_id uuid, nombre text, cliente_nombre text)
language sql security definer stable set search_path = public as $$
  select distinct m.id, m.nombre, c.nombre
  from reservas r
  join mascotas m on m.cliente_id = r.cliente_id
  join clientes c on c.id = m.cliente_id
  where tiene_pagina('fotos')
    and r.fecha_entrada <= dia and r.fecha_salida >= dia
    and (m.id = r.mascota_id or quitar_acentos(m.nombre) in (
      select quitar_acentos(parte) from regexp_split_to_table(
        regexp_replace(coalesce(r.mascota_nombre, ''), '\s+y\s+', ',', 'gi'), ',') as parte))
  order by 2
$$;
revoke all on function perros_del_dia(date) from public, anon;
grant execute on function perros_del_dia(date) to authenticated;

-- Al combinar clientes duplicados se borra un perro repetido: sus fotos pasan al que se queda.
create or replace function mover_fotos_mascota(de uuid, a uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (tiene_pagina('reservas') or tiene_pagina('fotos')) then
    raise exception 'Sin permiso';
  end if;
  insert into foto_mascotas (foto_id, mascota_id)
    select foto_id, a from foto_mascotas where mascota_id = de
    on conflict do nothing;
  delete from foto_mascotas where mascota_id = de;
end $$;
revoke all on function mover_fotos_mascota(uuid, uuid) from public, anon;
grant execute on function mover_fotos_mascota(uuid, uuid) to authenticated;
