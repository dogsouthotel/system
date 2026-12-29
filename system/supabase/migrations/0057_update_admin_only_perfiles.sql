-- Captura en las migraciones versionadas una política RLS que ya existe en la base de datos
-- real pero que nunca quedó en ningún archivo del repo (detectado en una auditoría previa,
-- consultando pg_policies vía la Management API, no los archivos — ver memoria
-- "rls_update_admin_only_no_esta_en_migraciones"). Sin esta política, un usuario no-admin podría
-- escalar su propio rol o darse paginas_permitidas extra escribiendo directo a la tabla desde el
-- navegador: usuarios.html (dentro de ajustes.html) hace `supabase.from('perfiles').update(...)`
-- directo desde el cliente para asignar permisos, sin pasar por la Edge Function
-- admin-usuarios (que sí valida que quien llama sea admin — ver index.ts); esta política es lo
-- único que protege ese update directo contra que alguien se autoasigne 'admin' o páginas que
-- no le corresponden.
--
-- OJO: este archivo documenta lo que ya debería existir en la base real (no se aplicó
-- automáticamente desde esta sesión); si al aplicarlo la política ya existe con esta misma
-- definición, el "drop policy if exists" de abajo lo deja igual de protegido, sin duplicar nada.
drop policy if exists "update_admin_only" on perfiles;
create policy "update_admin_only" on perfiles
  for update using (current_user_is_admin()) with check (current_user_is_admin());
