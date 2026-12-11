-- Corrige el mismo bug ya documentado en 0023/0024: las tablas creadas por SQL directo (Management
-- API, rol postgres) no heredan privilegios por default para authenticated/anon — solo las políticas
-- RLS, que no sirven de nada sin el GRANT de tabla correspondiente (Postgres revisa el permiso de
-- tabla antes de RLS). configuracion_bot (migración 0031) y bot_errores (migración 0032) se crearon
-- sin ese grant explícito, a diferencia del resto de tablas de Ajustes (ej. dias_festivos), y por
-- eso la pestaña "Bot de WhatsApp" no cargaba ("permission denied for table configuracion_bot").

grant select, insert, update, delete on configuracion_bot to authenticated;
grant select, update on bot_errores to authenticated;
