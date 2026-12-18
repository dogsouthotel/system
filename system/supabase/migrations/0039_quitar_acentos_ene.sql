-- quitar_acentos() usaba unaccent(), que trata la "ñ" como una "n" con acento (la descompone y le
-- quita la marca combinante igual que a una vocal acentuada) — pero en español la "ñ" es una letra
-- propia, no una variante de la "n". Eso hacía que, por ejemplo, "Peña" y "Pena" se vieran como el
-- mismo nombre al buscar o al detectar clientes/perros duplicados. Mismo problema que ya se
-- corrigió del lado de JS en normalizarNombre() (assets/supabase-client.js). Se protege la ñ/Ñ con
-- un marcador antes de pasar por unaccent(), y se restaura ya en minúsculas al final.
create or replace function public.quitar_acentos(texto text)
returns text
language sql
immutable
as $$
  select trim(regexp_replace(
    replace(lower(public.unaccent(replace(replace(texto, 'ñ', chr(1)), 'Ñ', chr(1)))), chr(1), 'ñ'),
    '\s+', ' ', 'g'
  ))
$$;

-- Las columnas generadas STORED no se recalculan solas cuando cambia la función: se fuerza
-- reescribiendo cada fila.
update public.clientes set nombre = nombre;
update public.mascotas set nombre = nombre;
update public.reservas set cliente_nombre = cliente_nombre, mascota_nombre = mascota_nombre;
