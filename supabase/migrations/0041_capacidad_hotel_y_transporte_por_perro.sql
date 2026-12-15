-- La capacidad de transporte (resuelta en reservas.html, sin este archivo) y la capacidad del
-- hotel contaban por RESERVA, no por perro: una reserva con 3 perros ocupaba lo mismo que una con
-- 1 solo. A pedido del usuario, ambas deben contar perros individuales.
--
-- contar_mascotas() es el equivalente SQL de contarMascotas() en reservas.html (misma lógica,
-- palabra por palabra, para que el conteo en el servidor y en el cliente coincidan): separa
-- mascota_nombre por comas/paréntesis y por la palabra "y"/"e", y cuenta las partes que quedan.
create or replace function public.contar_mascotas(texto text)
returns integer
language sql
immutable
as $$
  select case
    when texto is null or btrim(texto) = '' then 1
    else greatest(1, coalesce(
      (select count(*) from unnest(
        regexp_split_to_array(
          btrim(regexp_replace(regexp_replace(texto, '[,()]+', ' ', 'g'), '\y(y|e)\y', ' ', 'gi')),
          '\s+'
        )
      ) as t(palabra) where palabra <> ''), 0
    ))
  end
$$;

-- pico_ocupacion_hotel ahora suma perros por día (contar_mascotas de cada reserva que cubre ese
-- día), en vez de contar cuántas reservas se traslapan.
create or replace function public.pico_ocupacion_hotel(p_entrada date, p_salida date, p_excluir_id uuid default null)
returns integer
language sql
stable
as $$
  select coalesce(max(ocupados), 0)::integer
  from (
    select sum(public.contar_mascotas(r.mascota_nombre)) as ocupados
    from generate_series(p_entrada, p_salida, interval '1 day') as dia
    join reservas r
      on r.fecha_entrada <= dia::date
     and r.fecha_salida >= dia::date
     and (p_excluir_id is null or r.id <> p_excluir_id)
    group by dia
  ) sub;
$$;
