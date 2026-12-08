-- El Dashboard mostraba primero, en "Clientes con saldo pendiente", la reserva con la fecha de
-- entrada más lejana en el futuro. El usuario pidió ver primero a quien lleva más tiempo debiendo
-- (fecha de entrada más antigua), para que sea más fácil ver a quién darle seguimiento.
create or replace view vista_pagos_pendientes
with (security_invoker = true)
as
select
  id,
  cliente_nombre,
  mascota_nombre,
  fecha_entrada,
  fecha_salida,
  total,
  coalesce(anticipo, 0) + coalesce(liquidacion, 0) as pagado,
  total - (coalesce(anticipo, 0) + coalesce(liquidacion, 0)) as saldo,
  estatus_pago
from reservas
where estatus_pago <> 'pagado'
order by fecha_entrada asc nulls last;
