-- Complemento de vista_clientes_recurrentes (0048): da, por mes, cuántos clientes CRUZARON el
-- umbral de "recurrente" ese mes (su 2a reserva, por fecha_entrada, cayó en ese mes). El dashboard
-- suma esto acumulado mes a mes para mostrar una gráfica de crecimiento de la base de clientes
-- leales, consistente con cómo vista_clientes_recurrentes ya cuenta el total actual (clientes con
-- 2+ reservas en todo el historial).
create or replace view public.vista_clientes_recurrentes_mensual
with (security_invoker = true)
as
with ranked as (
  select cliente_id, fecha_entrada,
         row_number() over (partition by cliente_id order by fecha_entrada, id) as rn
  from reservas
  where cliente_id is not null and fecha_entrada is not null
)
select
  date_trunc('month', fecha_entrada::timestamptz)::date as mes,
  count(*) as nuevos_recurrentes
from ranked
where rn = 2
group by date_trunc('month', fecha_entrada::timestamptz)::date
order by mes;

grant select on public.vista_clientes_recurrentes_mensual to authenticated;
