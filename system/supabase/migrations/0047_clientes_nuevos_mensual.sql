-- Dashboard: KPI de "clientes nuevos" por mes. Un cliente cuenta como nuevo en el mes de su
-- primera reserva (por fecha_entrada, igual que el resto de los KPIs "del mes" del dashboard,
-- que ya usan fecha_entrada como ancla en vez de created_at). Se agrupa por cliente_id, no por
-- nombre, para no duplicar un mismo cliente que aparezca con variantes de nombre en reservas
-- viejas (ver bug_cliente_nombre_congelado_y_combinar.md en la memoria del proyecto).
create or replace view public.vista_clientes_nuevos_mensual
with (security_invoker = true)
as
with primera_reserva as (
  select cliente_id, min(fecha_entrada) as primera_fecha
  from reservas
  where cliente_id is not null and fecha_entrada is not null
  group by cliente_id
)
select
  date_trunc('month', primera_fecha::timestamptz)::date as mes,
  count(*) as cantidad
from primera_reserva
group by date_trunc('month', primera_fecha::timestamptz)::date
order by mes;

grant select on public.vista_clientes_nuevos_mensual to authenticated;
