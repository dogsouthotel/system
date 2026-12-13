-- El upsert de "Generar gastos de este mes" (gastos.html) usa
-- .upsert(filas, { onConflict: 'recurrente_id,fecha', ignoreDuplicates: true }).
-- PostgREST genera un ON CONFLICT (recurrente_id, fecha) DO NOTHING sin predicado WHERE, y
-- Postgres exige que el predicado del índice se repita literalmente en la cláusula ON CONFLICT
-- para poder usarlo como destino de inferencia de un índice PARCIAL. Como el índice único creado
-- en 0034 era parcial (where recurrente_id is not null), cualquier conflicto real fallaba con
-- "there is no unique or exclusion constraint matching the ON CONFLICT specification" en vez de
-- ignorarse como se pretendía (se puede dar si dos personas hacen clic en el botón casi a la vez).
--
-- La solución es un índice único normal (sin where): en Postgres, NULL nunca se considera igual
-- a otro NULL en una restricción/índice único, así que los gastos manuales (recurrente_id null)
-- siguen sin límite, exactamente igual que antes, y ya no se necesita el predicado parcial.
drop index if exists gastos_recurrente_mes_unico;
create unique index if not exists gastos_recurrente_mes_unico
  on gastos (recurrente_id, fecha);
