-- Correcciones encontradas en la auditoría profunda de toda la app (dic 2026).

-- 1. tarifas: un perfil con acceso SOLO a "dashboard" no podía leer la capacidad del hotel
-- (index.html la usa para el calendario de ocupación), porque la política de SELECT solo
-- consideraba 'ajustes' o 'reservas'. Como RLS bloquea sin dar error, el dashboard mostraba
-- "Sin límite de capacidad configurado" aunque sí hubiera uno — información incorrecta sin aviso.
drop policy if exists "acceso_pagina_select" on tarifas;
create policy "acceso_pagina_select" on tarifas
  for select using (tiene_pagina('ajustes') or tiene_pagina('reservas') or tiene_pagina('dashboard'));

-- 2. gastos: "Generar gastos de este mes" lee cuáles recurrentes ya se generaron y luego inserta
-- los que faltan (leer-y-escribir sin nada atómico). Si dos personas lo usan casi al mismo tiempo
-- al inicio de mes, ambas pueden ver "falta" antes de que la otra inserte, duplicando el mismo
-- gasto recurrente ese mes. Este índice único lo evita a nivel de base de datos sin afectar los
-- gastos manuales (recurrente_id null, excluidos por el "where").
create unique index if not exists gastos_recurrente_mes_unico
  on gastos (recurrente_id, fecha) where recurrente_id is not null;
