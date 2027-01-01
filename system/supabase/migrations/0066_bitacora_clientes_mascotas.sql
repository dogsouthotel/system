-- Mejora pedida por Roberto (PDF 31 dic 2026, mejora 7): la bitácora de cambios solo registraba
-- reservas/gastos/capital — crear o eliminar un cliente o un perro no quedaba registrado en
-- ningún lado. Se usa la misma función genérica registrar_cambio() (0017) en estas dos tablas,
-- igual que ya se hace con reservas/gastos/movimientos_capital.
create trigger trg_bitacora_clientes
  after insert or update or delete on clientes
  for each row execute function registrar_cambio();

create trigger trg_bitacora_mascotas
  after insert or update or delete on mascotas
  for each row execute function registrar_cambio();
