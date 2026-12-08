-- Mismo problema que 0023 (tablas creadas con SQL directo vía Management API, rol "postgres",
-- con default privileges propios que no coinciden con los de fábrica de Supabase), pero para
-- secuencias: ninguna tenía USAGE para anon/authenticated (ni siquiera service_role antes de
-- 0023). Se detectó cuando un usuario normal (no admin) intentó crear una reserva y tronó con
-- "permission denied for sequence reservas_numero_orden_seq" — el INSERT usa esa secuencia para
-- el número de orden, y el rol "authenticated" (con el que corre cualquier usuario logueado) no
-- tenía permiso de usarla.

grant usage, select, update on all sequences in schema public to anon, authenticated;
alter default privileges for role postgres in schema public grant usage, select, update on sequences to anon, authenticated;
