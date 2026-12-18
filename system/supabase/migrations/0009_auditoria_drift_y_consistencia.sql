-- Auditoría general de la app (diciembre 2026): esto documenta un cambio que ya estaba
-- aplicado directamente en la base de datos en vivo pero que nunca quedó en un archivo de
-- migración, para que el historial de migraciones sí refleje el esquema real.
--
-- "retiro_capital" se usa desde hace tiempo en Gastos → Capital de socios, pero el constraint
-- original de 0001_init.sql solo permitía ('aportacion_capital','activo','pasivo','ingreso','gasto').
-- Se vuelve a aplicar aquí (ya estaba así en producción) para que quede documentado.
alter table movimientos_capital drop constraint if exists movimientos_capital_tipo_check;
alter table movimientos_capital add constraint movimientos_capital_tipo_check
  check (tipo in ('aportacion_capital','retiro_capital','activo','pasivo','ingreso','gasto'));
