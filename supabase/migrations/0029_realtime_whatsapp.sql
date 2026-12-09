-- Para que solicitudes.html se actualice sola cuando llega un mensaje nuevo (sin que el staff
-- tenga que recargar la página a mano), estas dos tablas necesitan estar en la publicación que
-- usa Supabase Realtime para mandar cambios al navegador.
alter publication supabase_realtime add table whatsapp_conversaciones, whatsapp_mensajes;
