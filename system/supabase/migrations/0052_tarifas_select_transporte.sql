-- transporte.html agregó un resumen por día que cuenta cuántos perros hay que recoger/llevar y
-- alerta si se pasa de un máximo — pero ese máximo estaba hardcodeado en el código (8, sumando
-- recogida+llevada) en vez de usar el límite real configurado en Ajustes > capacidad de
-- transporte (capacidad_transporte_dia, hoy 6), que además se aplica POR SEPARADO a cada
-- dirección (recogida y llevada son viajes distintos de la camioneta — ver validarTransporte() en
-- reservas.html), no combinado. La tabla tarifas solo se podía leer con
-- 'ajustes'/'reservas'/'dashboard'/'calendario' (ver 0002_permisos_usuarios.sql, 0034, 0042) —
-- RLS bloquea sin dar ningún error, así que un usuario con SOLO el permiso 'transporte' no podía
-- leer capacidad_transporte_dia. Se agrega 'transporte' a esa misma política, mismo patrón ya
-- usado antes para 'dashboard' (0034) y 'calendario' (0042) cuando necesitaron un valor de esta
-- tabla.
drop policy if exists "acceso_pagina_select" on tarifas;
create policy "acceso_pagina_select" on tarifas
  for select using (
    tiene_pagina('ajustes') or tiene_pagina('reservas') or tiene_pagina('dashboard')
    or tiene_pagina('calendario') or tiene_pagina('transporte')
  );
