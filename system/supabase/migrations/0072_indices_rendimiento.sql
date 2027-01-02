-- Pase de rendimiento (pedido por Roberto, ene 2027): estas tablas son chicas ahora (cientos de
-- filas) así que hoy no se nota diferencia, pero cliente_id/fecha son exactamente las columnas que
-- la app filtra todo el tiempo (historial de un cliente en clientes.html, perrosActivosEnFecha,
-- reasignar/combinar clientes, etc.) — se agregan de una vez para que no haga falta otra migración
-- urgente el día que la base ya tenga miles de reservas.

create index if not exists mascotas_cliente_id_idx on public.mascotas (cliente_id);
create index if not exists telefonos_cliente_id_idx on public.telefonos (cliente_id);
create index if not exists reservas_cliente_id_idx on public.reservas (cliente_id);

-- perrosActivosEnFecha() y el widget de "días con tareas sin completar" filtran por el traslape
-- fecha_entrada <= X AND fecha_salida >= X; el índice existente en reservas solo cubre
-- fecha_entrada, así que se agrega uno que cubra ambas columnas juntas.
create index if not exists reservas_fecha_entrada_salida_idx on public.reservas (fecha_entrada, fecha_salida);
