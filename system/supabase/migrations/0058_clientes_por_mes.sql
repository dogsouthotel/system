-- Dashboard: KPI de "clientes atendidos por mes" (total, no solo nuevos). Complementa
-- vista_clientes_nuevos_mensual (0047, solo primera reserva) y vista_clientes_recurrentes*
-- (0048/0049, acumulado de todo el historial, no por mes) con un tercer número: cuántos
-- clientes DISTINTOS tuvieron al menos una reserva ese mes (nuevos + que regresan), por
-- fecha_entrada igual que el resto de los KPIs "del mes" del dashboard. Se agrupa por
-- cliente_id, no por nombre (ver bug_cliente_nombre_congelado_y_combinar.md en la memoria
-- del proyecto).
create or replace view public.vista_clientes_por_mes
with (security_invoker = true)
as
select
  date_trunc('month', fecha_entrada::timestamptz)::date as mes,
  count(distinct cliente_id) as cantidad
from reservas
where cliente_id is not null and fecha_entrada is not null
group by date_trunc('month', fecha_entrada::timestamptz)::date
order by mes;

grant select on public.vista_clientes_por_mes to authenticated;
