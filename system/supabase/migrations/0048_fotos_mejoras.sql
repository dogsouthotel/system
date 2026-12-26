-- Fotos: evitar duplicados, miniaturas, foto de llegada por estancia, avisos y espacio usado.
alter table fotos add column if not exists huella text, add column if not exists ruta_mini text;
create unique index if not exists fotos_fecha_huella_idx on fotos (fecha, huella);

drop function if exists perros_del_dia(date);
create function perros_del_dia(dia date)
returns table (mascota_id uuid, nombre text, cliente_nombre text, desde date)
language sql security definer stable set search_path = public as $$
  select m.id, m.nombre, c.nombre, min(r.fecha_entrada)
  from reservas r
  join mascotas m on m.cliente_id = r.cliente_id
  join clientes c on c.id = m.cliente_id
  where tiene_pagina('fotos')
    and r.fecha_entrada <= dia and r.fecha_salida >= dia
    and (m.id = r.mascota_id or quitar_acentos(m.nombre) in (
      select quitar_acentos(parte) from regexp_split_to_table(
        regexp_replace(coalesce(r.mascota_nombre, ''), '\s+y\s+', ',', 'gi'), ',') as parte))
  group by m.id, m.nombre, c.nombre
  order by 2
$$;
revoke all on function perros_del_dia(date) from public, anon;
grant execute on function perros_del_dia(date) to authenticated;

-- Nombres escritos en una reserva del día que no tienen perfil de perro (no saldrían en Fotos).
create or replace function perros_sin_perfil(dia date)
returns table (nombre text, cliente_nombre text)
language sql security definer stable set search_path = public as $$
  select distinct trim(parte), r.cliente_nombre
  from reservas r,
       regexp_split_to_table(regexp_replace(coalesce(r.mascota_nombre, ''), '\s+y\s+', ',', 'gi'), ',') as parte
  where tiene_pagina('fotos')
    and r.fecha_entrada <= dia and r.fecha_salida >= dia
    and trim(parte) <> ''
    and not exists (select 1 from mascotas m
                    where m.cliente_id = r.cliente_id and quitar_acentos(m.nombre) = quitar_acentos(parte))
  order by 1
$$;
revoke all on function perros_sin_perfil(date) from public, anon;
grant execute on function perros_sin_perfil(date) to authenticated;

create or replace function uso_fotos()
returns bigint language sql security definer stable set search_path = public as $$
  select coalesce(sum((metadata->>'size')::bigint), 0)::bigint
  from storage.objects where bucket_id = 'fotos-perros' and tiene_pagina('fotos')
$$;
revoke all on function uso_fotos() from public, anon;
grant execute on function uso_fotos() to authenticated;
