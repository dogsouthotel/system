-- Nueva página "Calendario" (calendario.html): quien tenga ese permiso necesita leer reservas
-- (para listar quién está cada día) y tarifas (capacidad del hotel). RLS bloquea sin dar error,
-- así que sin esto un usuario con SOLO "calendario" vería el calendario vacío.
-- Solo SELECT: la página no escribe nada.
drop policy if exists acceso_pagina_select on reservas;
create policy acceso_pagina_select on reservas for select
  using (tiene_pagina('reservas') or tiene_pagina('dashboard') or tiene_pagina('calendario'));

drop policy if exists "acceso_pagina_select" on tarifas;
create policy "acceso_pagina_select" on tarifas
  for select using (tiene_pagina('ajustes') or tiene_pagina('reservas') or tiene_pagina('dashboard') or tiene_pagina('calendario'));
