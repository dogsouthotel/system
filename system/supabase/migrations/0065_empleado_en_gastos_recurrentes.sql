-- Los gastos recurrentes (nómina, renta, etc.) no tenían a qué persona se le paga — a diferencia
-- de un gasto suelto (gastos.empleado_id), así que un recurrente de nómina no quedaba ligado a
-- nadie en particular, y los gastos que se generaban cada mes a partir de él tampoco.
--
-- NOTA: esta migración está escrita y lista, pero NO se aplica a la base de datos en producción
-- hasta que Roberto la revise y dé el visto bueno (instrucción explícita del PDF "Sistema DogsOut:
-- errores por corregir", 31 dic).
alter table public.gastos_recurrentes
  add column if not exists empleado_id uuid references public.empleados(id) on delete set null;

comment on column public.gastos_recurrentes.empleado_id is 'Persona a quien se le paga este gasto recurrente (opcional) — se copia a gastos.empleado_id cada vez que se genera el gasto del mes.';
