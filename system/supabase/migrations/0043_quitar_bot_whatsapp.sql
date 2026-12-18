-- Se quita por completo la función de "Solicitudes" / bot de WhatsApp a pedido del usuario: ya no
-- se usa ni el código (whatsapp-webhook, solicitudes.html) ni los datos. La función desplegada
-- whatsapp-webhook también se borró de Supabase (fuera de esta migración, vía la API de Management).
drop table if exists whatsapp_mensajes;
drop table if exists whatsapp_conversaciones;
drop table if exists bot_errores;
drop table if exists configuracion_bot;
