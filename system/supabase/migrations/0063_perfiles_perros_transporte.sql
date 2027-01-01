-- Transporte mostraba el perfil del perro (raza, alergias, vacunas...) uniendo por
-- reservas.mascota_id — pero esa columna nunca se llena al guardar una reserva (reservas.html no
-- la escribe), así que esa unión casi siempre salía vacía: "Sin alergias registradas" aunque el
-- perro sí las tuviera. Además una reserva puede traer VARIOS perros en mascota_nombre ("Rex, Fido
-- y Luna") y el perfil antes solo alcanzaba para uno.
--
-- separar_nombres_mascotas() es el equivalente SQL de parsearNombresMascotas() (reservas.html):
-- separa mascota_nombre en los nombres individuales de cada perro, con la misma regla que ya usa
-- contar_mascotas() (separador "y"/"e" entre nombres, además de coma).
create or replace function public.separar_nombres_mascotas(texto text)
returns text[]
language sql
immutable
as $$
  select case
    when texto is null or btrim(texto) = '' then array[]::text[]
    else coalesce((
      select array_agg(nombre) from (
        select btrim(n) as nombre
        from unnest(string_to_array(regexp_replace(texto, '\s+(y|e)\s+', ',', 'gi'), ',')) as n
      ) t
      where nombre <> ''
    ), array[]::text[])
  end
$$;

comment on function public.separar_nombres_mascotas is 'Separa mascota_nombre ("Rex, Fido y Luna") en los nombres individuales de cada perro — igual regla que contar_mascotas(), para poder unir cada uno con su perfil en mascotas por cliente_id + nombre normalizado.';

-- Ahora cada perro de la reserva se busca en mascotas por cliente_id + nombre normalizado
-- (quitar_acentos, igual que normalizarNombre() en JS), no por mascota_id — y se agregan todos en
-- mascota_perfiles (un arreglo JSON, uno por perro, en el mismo orden en que aparecen en
-- mascota_nombre). Si un nombre no tiene perfil guardado, igual aparece en el arreglo con el
-- nombre y el resto de los campos en null, para poder avisar "sin perfil" en vez de que ese perro
-- desaparezca sin explicación.
--
-- "create or replace view" no alcanza aquí: Postgres lo rechaza con "cannot drop columns from
-- view" porque esta versión quita las columnas mascota_raza/mascota_sexo/etc. de un solo perro
-- (reemplazadas por mascota_perfiles). Hay que DROP + CREATE, y como un view nuevo no hereda los
-- grants del anterior (y no hay default privilege para "authenticated" en este proyecto — solo
-- para service_role, ver 0023), el grant a "authenticated" hay que repetirlo a mano al final.
drop view if exists public.vista_transporte_calendario;
create view public.vista_transporte_calendario as
select
  r.id, r.cliente_nombre, r.mascota_nombre, r.fecha_entrada, r.fecha_salida, r.transporte_entrada,
  r.transporte_salida, r.direccion, r.telefono_cliente, r.notas, r.total, r.anticipo, r.liquidacion,
  r.estatus_pago, r.link_maps,
  c.notas as cliente_notas,
  (select array_agg(t.telefono order by t.created_at) from telefonos t where t.cliente_id = r.cliente_id) as cliente_telefonos,
  (
    select coalesce(jsonb_agg(jsonb_build_object(
      'nombre', nombre_sep.nombre,
      'raza', m.raza,
      'sexo', m.sexo,
      'esterilizado', m.esterilizado,
      'fecha_nacimiento_aprox', m.fecha_nacimiento_aprox,
      'peso_aprox_kg', m.peso_aprox_kg,
      'temperamento', m.temperamento,
      'alergias', m.alergias,
      'notas', m.notas,
      'vacunas_fecha', m.vacunas_fecha,
      'vacunas_frecuencia_meses', m.vacunas_frecuencia_meses
    ) order by nombre_sep.ord), '[]'::jsonb)
    from unnest(public.separar_nombres_mascotas(r.mascota_nombre)) with ordinality as nombre_sep(nombre, ord)
    left join mascotas m on m.cliente_id = r.cliente_id and public.quitar_acentos(m.nombre) = public.quitar_acentos(nombre_sep.nombre)
  ) as mascota_perfiles
from reservas r
left join clientes c on c.id = r.cliente_id
where tiene_pagina('transporte'::text);

comment on column public.vista_transporte_calendario.mascota_perfiles is 'Un objeto por perro de la reserva (separado de mascota_nombre), con su perfil de mascotas si se encontró por cliente_id + nombre normalizado. Reemplaza a las columnas mascota_raza/mascota_sexo/etc. de un solo perro (unidas antes por mascota_id, que nunca se llenaba).';

-- Mismos permisos que tenía la vista anterior: authenticated puede leerla (la usa
-- transporte.html), anon no (igual que antes — no se le daba SELECT).
grant select on public.vista_transporte_calendario to authenticated;
