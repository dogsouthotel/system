-- Monto de descuento dado en una reserva (en pesos, no porcentaje), capturado a mano por el staff
-- en Reservas cuando de verdad se le baja el precio a un cliente. Es solo informativo: no se usa
-- para calcular Total/saldo/estatus_pago (esos siguen siendo anticipo+liquidacion vs. Total, igual
-- que antes) — su único uso es sumarlo en el dashboard para ver cuánto dinero se ha dado de
-- descuento en total.
alter table reservas add column if not exists descuento numeric not null default 0 check (descuento >= 0);
