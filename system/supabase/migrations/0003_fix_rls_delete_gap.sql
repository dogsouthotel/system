-- Corrige un hueco de seguridad en las políticas "acceso_pagina" creadas en
-- 0002_permisos_usuarios.sql: al usar una sola política FOR ALL con un
-- "using" más amplio que el "with_check" (para que, por ejemplo, alguien con
-- la pestaña "dashboard" pudiera LEER reservas/gastos/capital para las
-- gráficas, pero no escribirlos), Postgres solo valida DELETE contra
-- "using" — nunca contra "with_check". Eso dejaba que alguien con una
-- pestaña de solo lectura pudiera borrar filas de esas tablas por API
-- directa, aunque la interfaz nunca ofrezca esa opción.
--
-- Se separa cada política en una de SELECT (con el alcance amplio de
-- lectura) y otra de INSERT/UPDATE/DELETE (con el alcance real de edición).

drop policy if exists acceso_pagina on reservas;
create policy acceso_pagina_select on reservas for select
  using (tiene_pagina('reservas') or tiene_pagina('dashboard'));
create policy acceso_pagina_escritura on reservas for insert
  with check (tiene_pagina('reservas'));
create policy acceso_pagina_escritura_u on reservas for update
  using (tiene_pagina('reservas')) with check (tiene_pagina('reservas'));
create policy acceso_pagina_escritura_d on reservas for delete
  using (tiene_pagina('reservas'));

drop policy if exists acceso_pagina on tarifas;
create policy acceso_pagina_select on tarifas for select
  using (tiene_pagina('tarifas') or tiene_pagina('reservas'));
create policy acceso_pagina_escritura on tarifas for insert
  with check (tiene_pagina('tarifas'));
create policy acceso_pagina_escritura_u on tarifas for update
  using (tiene_pagina('tarifas')) with check (tiene_pagina('tarifas'));
create policy acceso_pagina_escritura_d on tarifas for delete
  using (tiene_pagina('tarifas'));

drop policy if exists acceso_pagina on gastos;
create policy acceso_pagina_select on gastos for select
  using (tiene_pagina('gastos') or tiene_pagina('dashboard'));
create policy acceso_pagina_escritura on gastos for insert
  with check (tiene_pagina('gastos'));
create policy acceso_pagina_escritura_u on gastos for update
  using (tiene_pagina('gastos')) with check (tiene_pagina('gastos'));
create policy acceso_pagina_escritura_d on gastos for delete
  using (tiene_pagina('gastos'));

drop policy if exists acceso_pagina on categorias_gasto;
create policy acceso_pagina_select on categorias_gasto for select
  using (tiene_pagina('gastos') or tiene_pagina('dashboard'));
create policy acceso_pagina_escritura on categorias_gasto for insert
  with check (tiene_pagina('gastos'));
create policy acceso_pagina_escritura_u on categorias_gasto for update
  using (tiene_pagina('gastos')) with check (tiene_pagina('gastos'));
create policy acceso_pagina_escritura_d on categorias_gasto for delete
  using (tiene_pagina('gastos'));

drop policy if exists acceso_pagina on movimientos_capital;
create policy acceso_pagina_select on movimientos_capital for select
  using (tiene_pagina('gastos') or tiene_pagina('dashboard'));
create policy acceso_pagina_escritura on movimientos_capital for insert
  with check (tiene_pagina('gastos'));
create policy acceso_pagina_escritura_u on movimientos_capital for update
  using (tiene_pagina('gastos')) with check (tiene_pagina('gastos'));
create policy acceso_pagina_escritura_d on movimientos_capital for delete
  using (tiene_pagina('gastos'));

-- clientes, mascotas, gastos_recurrentes y empleados ya tenían el mismo
-- alcance en "using" y "with_check" (una sola pestaña concede todo el CRUD),
-- así que no tenían este hueco y se quedan igual.
