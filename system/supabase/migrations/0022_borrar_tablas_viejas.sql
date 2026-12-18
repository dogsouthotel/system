-- Limpieza de dos tablas que quedaron sin usar tras rediseños anteriores, con confirmación
-- explícita del usuario para borrar ambas:
-- - invitaciones: del sistema de registro anterior (auto-registro por invitación), reemplazado
--   por cuentas creadas directo por el admin (usuario + contraseña). Estaba vacía.
-- - ajustes_campos_importantes: del sistema binario "dato importante sí/no", reemplazado por
--   ajustes_campos_reserva (3 niveles: apagado/aviso/obligatorio). Sus 7 filas ya están
--   reproducidas en la tabla nueva.
drop table if exists invitaciones;
drop table if exists ajustes_campos_importantes;
