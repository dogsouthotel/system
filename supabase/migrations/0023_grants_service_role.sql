-- Las tablas de este proyecto se crearon ejecutando SQL directo (vía la Management API), que
-- corre como el rol "postgres". Ese rol tiene sus propios "default privileges" para tablas
-- nuevas, y a diferencia de los defaults estándar de Supabase (dueños por "supabase_admin"),
-- los suyos NO le dan permisos de lectura/escritura a service_role (solo REFERENCES/TRIGGER/
-- TRUNCATE) — así que cualquier código que usara la llave de service role (como la Edge
-- Function admin-usuarios) se topaba con "permission denied for table X" al intentar leer
-- cualquier tabla, aunque esa llave sí tiene bypass de RLS (es el rol de confianza del backend,
-- nunca sale al navegador). Esto arregla las tablas que ya existen y las que se creen después.

grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
alter default privileges for role postgres in schema public grant all on tables to service_role;
alter default privileges for role postgres in schema public grant all on sequences to service_role;
