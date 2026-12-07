-- La vista "vista_transporte_calendario" seguía filtrando por
-- current_user_rol() = 'transporte', un valor de "rol" que ya no existe desde
-- que los permisos pasaron a ser por página (paginas_permitidas). Esto hacía
-- que cualquier usuario sin rol admin, aunque tuviera la pestaña "transporte"
-- asignada, no viera ninguna fila en la vista (la página cargaba pero la
-- lista salía siempre vacía). Se corrige para usar tiene_pagina('transporte'),
-- igual que el resto de las políticas por página.

create or replace view vista_transporte_calendario as
select id, cliente_nombre, mascota_nombre, fecha_entrada, fecha_salida,
       transporte_entrada, transporte_salida, direccion, telefono_cliente, notas,
       total, anticipo, liquidacion, estatus_pago
from reservas
where tiene_pagina('transporte');
