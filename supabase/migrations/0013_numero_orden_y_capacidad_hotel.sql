-- Número de orden interno (folio), para poder referirse a una reserva por un número corto en vez
-- de buscarla por nombre. Se numeran también las reservas que ya existen, en el orden en que se
-- crearon (created_at), y de ahí en adelante cada reserva nueva recibe el siguiente número
-- automáticamente. Nunca se repite ni se vuelve a usar un número, aunque se borre una reserva.
alter table reservas add column if not exists numero_orden integer;

update reservas r
set numero_orden = sub.rn
from (
  select id, row_number() over (order by created_at, id) as rn
  from reservas
  where numero_orden is null
) sub
where r.id = sub.id;

alter table reservas alter column numero_orden set not null;
alter table reservas add constraint reservas_numero_orden_key unique (numero_orden);

create sequence if not exists reservas_numero_orden_seq owned by reservas.numero_orden;
select setval('reservas_numero_orden_seq', (select max(numero_orden) from reservas));
alter table reservas alter column numero_orden set default nextval('reservas_numero_orden_seq');

-- Capacidad del hotel: cuántos perros caben hospedados al mismo tiempo. Antes solo se validaba la
-- capacidad de transporte por día; esto faltaba — se podía aceptar una reserva aunque el hotel ya
-- estuviera lleno ese rango de fechas. Usa el mismo patrón (clave/valor en tarifas) que la
-- capacidad de transporte. 0 significa sin límite (no se valida).
insert into tarifas (clave, nombre, valor, descripcion) values
('capacidad_hotel_perros', 'Capacidad del hotel (perros)', 0,
 'Máximo de perros que pueden estar hospedados al mismo tiempo. 0 significa sin límite (no se valida).'),
('capacidad_hotel_solo_aviso', 'Capacidad del hotel: solo avisar', 0,
 'Si está en 1 (encendido), al llegar al máximo de perros hospedados solo se muestra una advertencia pero se puede seguir guardando la reserva. Si está en 0 (apagado), no deja guardar una reserva nueva que exceda el máximo ese rango de fechas.')
on conflict (clave) do nothing;
