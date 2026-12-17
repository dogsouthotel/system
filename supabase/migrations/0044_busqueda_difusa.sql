-- El buscador (el del menú azul y el filtro "Cliente" de Reservas) solo encontraba nombres con
-- ilike exacto sobre nombre_norm: si se escribía una sola letra distinta (ej. "Migel" en vez de
-- "Miguel") no salía nada. Se agrega pg_trgm (similitud de trigramas) para tolerar una letra
-- equivocada, y una función buscar_nombres() que junta clientes y perros en una sola llamada,
-- con los resultados exactos primero y los "parecidos" después.
create extension if not exists pg_trgm;

create index if not exists clientes_nombre_norm_trgm_idx on public.clientes using gin (nombre_norm gin_trgm_ops);
create index if not exists mascotas_nombre_norm_trgm_idx on public.mascotas using gin (nombre_norm gin_trgm_ops);

create or replace function public.buscar_nombres(q text, p_limite integer default 8)
returns table (tipo text, texto text, detalle text, relevancia real)
language sql
stable
as $$
  select tipo, texto, detalle, max(relevancia) as relevancia
  from (
    select 'cliente'::text as tipo, c.nombre as texto, 'Cliente'::text as detalle,
      case when c.nombre_norm ilike '%' || public.quitar_acentos(q) || '%' then 1.0
           else similarity(c.nombre_norm, public.quitar_acentos(q)) end as relevancia
    from public.clientes c
    where public.quitar_acentos(q) <> ''
      and (c.nombre_norm ilike '%' || public.quitar_acentos(q) || '%'
           or similarity(c.nombre_norm, public.quitar_acentos(q)) >= 0.25)
    union all
    select 'mascota'::text, coalesce(cl.nombre, m.nombre), 'Perro: ' || m.nombre,
      case when m.nombre_norm ilike '%' || public.quitar_acentos(q) || '%' then 1.0
           else similarity(m.nombre_norm, public.quitar_acentos(q)) end
    from public.mascotas m
    left join public.clientes cl on cl.id = m.cliente_id
    where public.quitar_acentos(q) <> ''
      and (m.nombre_norm ilike '%' || public.quitar_acentos(q) || '%'
           or similarity(m.nombre_norm, public.quitar_acentos(q)) >= 0.25)
  ) sub
  group by tipo, texto, detalle
  order by relevancia desc, texto asc
  limit p_limite;
$$;

-- RLS de clientes/mascotas sigue aplicando normalmente (la función no es security definer):
-- solo ve resultados quien ya podía ver esas tablas (admin o permiso 'reservas').
grant execute on function public.buscar_nombres(text, integer) to authenticated;
