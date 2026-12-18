-- Bug real encontrado (dic 2026): las tablas "telefonos" (migración 0005) y "dias_festivos"
-- (migración 0006) nunca recibieron el GRANT de tabla hacia el rol "authenticated" que Supabase
-- sí le da automáticamente a las tablas creadas en 0001_init.sql. Las políticas de RLS estaban
-- bien, pero sin ese GRANT, Postgres rechaza la consulta ANTES de evaluar RLS — le pasaba a
-- cualquier usuario, siempre, sin importar su rol o permisos. Esto dejaba "Días festivos" de
-- Ajustes sin poder cargar nunca, y los teléfonos adicionales de un cliente (agregar/ver/borrar
-- en Reservas) sin funcionar de forma silenciosa (el código no mostraba error en ese caso).
grant select, insert, update, delete on telefonos to authenticated;
grant select, insert, update, delete on dias_festivos to authenticated;
