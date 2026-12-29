-- Dashboard: KPI de "clientes recurrentes" (clientes leales). Es un total acumulado de todo el
-- historial (no cambia según el mes elegido en el dashboard, a diferencia de "Clientes nuevos"):
-- cuenta cuántos clientes han hecho 2 o más reservas alguna vez, y trae sus datos para poder
-- mostrar la lista completa al hacer clic en el número. Usa clientes.nombre (el nombre actual y
-- canónico del cliente) en vez de reservas.cliente_nombre (una copia congelada por reserva que
-- puede traer variantes viejas — ver bug_cliente_nombre_congelado_y_combinar.md en la memoria del
-- proyecto) para que la lista no muestre nombres desactualizados.
create or replace view public.vista_clientes_recurrentes
with (security_invoker = true)
as
select
  c.id as cliente_id,
  c.nombre,
  count(r.id) as num_reservas,
  min(r.fecha_entrada) as primera_reserva,
  max(r.fecha_entrada) as ultima_reserva
from reservas r
join clientes c on c.id = r.cliente_id
where r.cliente_id is not null and r.fecha_entrada is not null
group by c.id, c.nombre
having count(r.id) >= 2
order by count(r.id) desc, max(r.fecha_entrada) desc;

grant select on public.vista_clientes_recurrentes to authenticated;
