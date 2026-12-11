-- La bandera de "el bot falló" en solicitudes.html se suscribe a cambios en bot_errores por
-- Realtime, pero esta tabla nunca se agregó a la publicación (a diferencia de
-- whatsapp_conversaciones/whatsapp_mensajes en 0029_realtime_whatsapp.sql) — por eso el aviso
-- solo aparecía al recargar la página, nunca en vivo.
alter publication supabase_realtime add table bot_errores;
