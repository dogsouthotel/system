-- Mejora pedida por Roberto (PDF 31 dic, mejora 2): para poder mandarle un WhatsApp directo a
-- quien debe y ya se fue (o sale pronto) hace falta su teléfono en esta vista — antes no lo traía
-- y había que ir a buscarlo a mano en Reservas. Solo se agrega una columna al final: no hace falta
-- dropear la vista (CREATE OR REPLACE sí permite agregar columnas, solo no quitar/reordenar las
-- que ya existen), así que conserva los grants que ya tenía.
create or replace view public.vista_pagos_pendientes as
select
  id,
  cliente_nombre,
  mascota_nombre,
  fecha_entrada,
  fecha_salida,
  total,
  coalesce(anticipo, 0) + coalesce(liquidacion, 0) as pagado,
  total - (coalesce(anticipo, 0) + coalesce(liquidacion, 0)) as saldo,
  estatus_pago,
  telefono_cliente
from public.reservas
where estatus_pago <> 'pagado' and not cancelada
order by fecha_entrada;
