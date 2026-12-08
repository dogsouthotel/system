-- La búsqueda de clientes/perros (buscador global del nav y el filtro de "Cliente" en reservas)
-- usaba ilike directo sobre el nombre guardado, que SÍ distingue acentos: buscar "monica" no
-- encontraba a "Mónica". Se agregan columnas generadas sin acentos/minúsculas y se busca sobre
-- esas (con el texto de búsqueda también normalizado en JS, ver normalizarNombre en
-- supabase-client.js), para que la búsqueda ignore acentos igual que la detección de duplicados.
create extension if not exists unaccent;

create or replace function public.quitar_acentos(texto text)
returns text
language sql
immutable
as $$ select lower(public.unaccent(texto)) $$;

alter table public.clientes add column if not exists nombre_norm text generated always as (public.quitar_acentos(nombre)) stored;
alter table public.mascotas add column if not exists nombre_norm text generated always as (public.quitar_acentos(nombre)) stored;
alter table public.reservas add column if not exists cliente_nombre_norm text generated always as (public.quitar_acentos(cliente_nombre)) stored;
alter table public.reservas add column if not exists mascota_nombre_norm text generated always as (public.quitar_acentos(mascota_nombre)) stored;
