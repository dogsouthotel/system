-- Notas internas por cliente (no por reserva): preferencias, cuidados especiales, cómo
-- contactarlo mejor, etc. Separado de reservas.notas, que es específico de cada estancia.
alter table clientes add column if not exists notas text;
comment on column clientes.notas is 'Notas internas del cliente (no de una reserva en particular): preferencias, cuidados, forma de contacto, etc.';

-- Seguimiento de vacunas por perro: fecha del último refuerzo conocido + cada cuántos meses
-- se debe repetir, para poder avisar cuando ya esté por vencer o vencida.
alter table mascotas
  add column if not exists vacunas_fecha date,
  add column if not exists vacunas_frecuencia_meses integer;
comment on column mascotas.vacunas_fecha is 'Fecha del último refuerzo de vacunas conocido.';
comment on column mascotas.vacunas_frecuencia_meses is 'Cada cuántos meses se debe repetir el refuerzo (ej. 12). Si es NULL, no se calcula vencimiento.';
