-- Algunas direcciones (apodos, referencias, zonas rurales) no se encuentran bien al buscarlas
-- como texto en Google Maps. Este campo guarda, opcionalmente, el link exacto que el cliente
-- comparte desde su propia app de Maps (con pin/coordenadas), para usarlo en vez de la búsqueda
-- por texto cuando esté disponible. Mismo patrón que "direccion": congelado por reserva y
-- también guardado en clientes para reutilizarse en reservas futuras.
alter table public.clientes add column if not exists link_maps text;
alter table public.reservas add column if not exists link_maps text;

-- vista_transporte_calendario necesita exponer la columna nueva para que transporte.html pueda
-- usarla. Se agrega al final (no se puede insertar a la mitad: create or replace view no permite
-- renombrar/reordenar columnas existentes).
create or replace view public.vista_transporte_calendario as
select id, cliente_nombre, mascota_nombre, fecha_entrada, fecha_salida, transporte_entrada,
       transporte_salida, direccion, telefono_cliente, notas, total, anticipo, liquidacion,
       estatus_pago, link_maps
from reservas
where tiene_pagina('transporte'::text);
