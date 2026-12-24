-- Auditoría de migraciones (ronda 4, dic 2026): igual que ya pasó una vez antes (ver
-- 0009_auditoria_drift_y_consistencia.sql), estas 4 vistas existen en la base de datos en vivo
-- desde el inicio del proyecto pero NUNCA quedaron en un archivo de migración — se crearon a mano
-- (o junto con 0001_init.sql, fuera del repo) antes de que el historial de migraciones empezara a
-- reflejar fielmente el esquema real. index.html (dashboard) y gastos.html las usan para KPIs,
-- gráficas y el balance mensual. Se documentan aquí tal cual existen hoy en producción (mismo
-- texto exacto, confirmado con pg_get_viewdef), sin cambiar nada, para que una restauración desde
-- cero de las migraciones reproduzca el esquema real completo.
create or replace view public.vista_ingresos_mensuales
with (security_invoker = true)
as
select
  date_trunc('month', fecha_entrada::timestamptz)::date as mes,
  sum(total) as ingresos,
  count(*) as num_reservas
from reservas
where fecha_entrada is not null
group by date_trunc('month', fecha_entrada::timestamptz)::date;

create or replace view public.vista_gastos_mensuales
with (security_invoker = true)
as
select
  date_trunc('month', fecha::timestamptz)::date as mes,
  sum(monto) as gastos
from gastos
group by date_trunc('month', fecha::timestamptz)::date;

create or replace view public.vista_finanzas_mensual
with (security_invoker = true)
as
select
  coalesce(i.mes, g.mes) as mes,
  coalesce(i.ingresos, 0::numeric) as ingresos,
  coalesce(g.gastos, 0::numeric) as gastos,
  coalesce(i.ingresos, 0::numeric) - coalesce(g.gastos, 0::numeric) as utilidad,
  coalesce(i.num_reservas, 0::bigint) as num_reservas
from vista_ingresos_mensuales i
full join vista_gastos_mensuales g on i.mes = g.mes
order by coalesce(i.mes, g.mes);

create or replace view public.vista_gastos_por_categoria
with (security_invoker = true)
as
select
  coalesce(c.nombre, 'Sin categoria') as categoria,
  sum(g.monto) as total
from gastos g
left join categorias_gasto c on c.id = g.categoria_id
group by coalesce(c.nombre, 'Sin categoria')
order by sum(g.monto) desc;
