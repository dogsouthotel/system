-- quitar_acentos() (SQL, usada en las columnas generadas *_norm para buscar sin acentos) no
-- recortaba ni colapsaba espacios, a diferencia de su equivalente en JS normalizarNombre()
-- (supabase-client.js), que sí hace trim() y colapsa espacios repetidos a uno solo. Un nombre
-- guardado con un espacio de más (ej. "Juan  Pérez" o " Juan Pérez") podía no encontrarse al
-- buscar "Juan Perez" escrito sin esos espacios extra, porque un lado se normalizaba y el otro no.
create or replace function public.quitar_acentos(texto text)
returns text
language sql
immutable
as $$ select trim(regexp_replace(lower(public.unaccent(texto)), '\s+', ' ', 'g')) $$;

-- Las columnas generadas STORED no se recalculan solas cuando cambia la función: se fuerza
-- reescribiendo cada fila (un update sin cambiar nada vuelve a aplicar la función ya corregida).
update public.clientes set nombre = nombre;
update public.mascotas set nombre = nombre;
update public.reservas set cliente_nombre = cliente_nombre, mascota_nombre = mascota_nombre;
