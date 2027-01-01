-- "Cancelar reserva" (0067) ya no borra la fila — así que todo lo que antes confiaba en que una
-- reserva eliminada simplemente desaparecía de reservas (ocupación, transporte, ingresos, KPIs de
-- clientes, fotos de hoy) necesita ahora excluir explícitamente las canceladas, o se seguirían
-- contando/mostrando como si siguieran vigentes.

-- Ocupación del hotel (usada al validar cupo en reservas.html): una reserva cancelada no debe
-- seguir ocupando cupo.
create or replace function public.pico_ocupacion_hotel(p_entrada date, p_salida date, p_excluir_id uuid DEFAULT NULL::uuid)
 returns integer
 language sql
 stable
as $function$
  select coalesce(max(ocupados), 0)::integer
  from (
    select sum(public.contar_mascotas(r.mascota_nombre)) as ocupados
    from generate_series(p_entrada, p_salida, interval '1 day') as dia
    join reservas r
      on r.fecha_entrada <= dia::date
     and r.fecha_salida >= dia::date
     and not r.cancelada
     and (p_excluir_id is null or r.id <> p_excluir_id)
    group by dia
  ) sub;
$function$;

-- Vista de transporte (transporte.html): no mostrar perros de una reserva cancelada en el
-- calendario de transporte.
create or replace view public.vista_transporte_calendario as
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
where tiene_pagina('transporte'::text) and not r.cancelada;

-- Fotos de perros (página "fotos", si está activa): ya no se le pide foto a un perro de una
-- reserva cancelada.
create or replace function public.perros_del_dia(dia date)
 returns table(mascota_id uuid, nombre text, cliente_nombre text, desde date)
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select m.id, m.nombre, c.nombre, min(r.fecha_entrada)
  from reservas r
  join mascotas m on m.cliente_id = r.cliente_id
  join clientes c on c.id = m.cliente_id
  where tiene_pagina('fotos')
    and not r.cancelada
    and r.fecha_entrada <= dia and r.fecha_salida >= dia
    and (m.id = r.mascota_id or quitar_acentos(m.nombre) in (
      select quitar_acentos(parte) from regexp_split_to_table(
        regexp_replace(coalesce(r.mascota_nombre, ''), '\s+y\s+', ',', 'gi'), ',') as parte))
  group by m.id, m.nombre, c.nombre
  order by 2
$function$;

create or replace function public.perros_sin_perfil(dia date)
 returns table(nombre text, cliente_nombre text)
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select distinct trim(parte), r.cliente_nombre
  from reservas r,
       regexp_split_to_table(regexp_replace(coalesce(r.mascota_nombre, ''), '\s+y\s+', ',', 'gi'), ',') as parte
  where tiene_pagina('fotos')
    and not r.cancelada
    and r.fecha_entrada <= dia and r.fecha_salida >= dia
    and trim(parte) <> ''
    and not exists (select 1 from mascotas m
                    where m.cliente_id = r.cliente_id and quitar_acentos(m.nombre) = quitar_acentos(parte))
  order by 1
$function$;

-- Finanzas/KPIs del dashboard: una reserva cancelada no generó ingreso real (si se le cobró algo
-- y se quedó, eso se registra aparte como gasto/ajuste, no disfrazado de ingreso de una reserva
-- que ya no existe como tal).
create or replace view public.vista_ingresos_mensuales as
select date_trunc('month', fecha_entrada::timestamptz)::date as mes,
       sum(total) as ingresos,
       count(*) as num_reservas
from reservas
where fecha_entrada is not null and not cancelada
group by date_trunc('month', fecha_entrada::timestamptz)::date;

create or replace view public.vista_pagos_pendientes as
select id, cliente_nombre, mascota_nombre, fecha_entrada, fecha_salida, total,
       coalesce(anticipo, 0) + coalesce(liquidacion, 0) as pagado,
       total - (coalesce(anticipo, 0) + coalesce(liquidacion, 0)) as saldo,
       estatus_pago
from reservas
where estatus_pago <> 'pagado' and not cancelada
order by fecha_entrada;

create or replace view public.vista_clientes_nuevos_mensual as
with primera_reserva as (
  select cliente_id, min(fecha_entrada) as primera_fecha
  from reservas
  where cliente_id is not null and fecha_entrada is not null and not cancelada
  group by cliente_id
)
select date_trunc('month', primera_fecha::timestamptz)::date as mes, count(*) as cantidad
from primera_reserva
group by date_trunc('month', primera_fecha::timestamptz)::date
order by date_trunc('month', primera_fecha::timestamptz)::date;

create or replace view public.vista_clientes_recurrentes_mensual as
with ranked as (
  select cliente_id, fecha_entrada,
         row_number() over (partition by cliente_id order by fecha_entrada, id) as rn
  from reservas
  where cliente_id is not null and fecha_entrada is not null and not cancelada
)
select date_trunc('month', fecha_entrada::timestamptz)::date as mes, count(*) as nuevos_recurrentes
from ranked
where rn = 2
group by date_trunc('month', fecha_entrada::timestamptz)::date
order by date_trunc('month', fecha_entrada::timestamptz)::date;

create or replace view public.vista_clientes_por_mes as
select date_trunc('month', fecha_entrada::timestamptz)::date as mes, count(distinct cliente_id) as cantidad
from reservas
where cliente_id is not null and fecha_entrada is not null and not cancelada
group by date_trunc('month', fecha_entrada::timestamptz)::date
order by date_trunc('month', fecha_entrada::timestamptz)::date;

create or replace view public.vista_clientes_recurrentes as
select c.id as cliente_id, c.nombre,
       count(r.id) as num_reservas,
       min(r.fecha_entrada) as primera_reserva,
       max(r.fecha_entrada) as ultima_reserva,
       coalesce(sum(case when r.fecha_salida is not null then r.fecha_salida - r.fecha_entrada else 0 end), 0) as total_noches
from reservas r
join clientes c on c.id = r.cliente_id
where r.cliente_id is not null and r.fecha_entrada is not null and not r.cancelada
group by c.id, c.nombre
having count(r.id) >= 2
order by count(r.id) desc, max(r.fecha_entrada) desc;
