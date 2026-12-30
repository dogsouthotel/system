-- Agrega el total de noches hospedadas (suma de fecha_salida - fecha_entrada de todas sus
-- reservas) a la lista de "Clientes recurrentes" del dashboard, para ver de un vistazo cuánto
-- tiempo ha pasado cada cliente en el hotel, no solo cuántas reservas ha hecho.
create or replace view public.vista_clientes_recurrentes
with (security_invoker = true)
as
select
  c.id as cliente_id,
  c.nombre,
  count(r.id) as num_reservas,
  min(r.fecha_entrada) as primera_reserva,
  max(r.fecha_entrada) as ultima_reserva,
  coalesce(sum(case when r.fecha_salida is not null then r.fecha_salida - r.fecha_entrada else 0 end), 0) as total_noches
from reservas r
join clientes c on c.id = r.cliente_id
where r.cliente_id is not null and r.fecha_entrada is not null
group by c.id, c.nombre
having count(r.id) >= 2
order by count(r.id) desc, max(r.fecha_entrada) desc;

grant select on public.vista_clientes_recurrentes to authenticated;
