-- Festivos oficiales de México 2028-2030 (2026 y 2027 ya estaban completos, incluyendo diciembre).
insert into dias_festivos (fecha, nombre) values
('2028-01-01', 'Año Nuevo'),
('2028-02-07', 'Día de la Constitución'),
('2028-03-20', 'Natalicio de Benito Juárez'),
('2028-05-01', 'Día del Trabajo'),
('2028-09-16', 'Día de la Independencia'),
('2028-11-20', 'Día de la Revolución'),
('2028-12-25', 'Navidad'),
('2029-01-01', 'Año Nuevo'),
('2029-02-05', 'Día de la Constitución'),
('2029-03-19', 'Natalicio de Benito Juárez'),
('2029-05-01', 'Día del Trabajo'),
('2029-09-16', 'Día de la Independencia'),
('2029-11-19', 'Día de la Revolución'),
('2029-12-25', 'Navidad'),
('2030-01-01', 'Año Nuevo'),
('2030-02-04', 'Día de la Constitución'),
('2030-03-18', 'Natalicio de Benito Juárez'),
('2030-05-01', 'Día del Trabajo'),
('2030-09-16', 'Día de la Independencia'),
('2030-11-18', 'Día de la Revolución'),
('2030-12-25', 'Navidad');

-- Dos switches nuevos en tarifas: si la capacidad de transporte solo avisa (sin bloquear) y si
-- los domingos se bloquean para transporte (antes era fijo, ahora se puede apagar en Ajustes).
insert into tarifas (clave, nombre, valor, descripcion) values
('capacidad_solo_aviso', 'Capacidad de transporte: solo avisar', 0,
 'Si está en 1 (encendido), al llegar al máximo de transporte solo se muestra una advertencia pero se puede seguir marcando. Si está en 0 (apagado), no deja marcar transporte una vez llegado al máximo.'),
('bloquear_domingos', 'Bloquear domingos', 1,
 'Si está en 1 (encendido), no se puede marcar transporte en domingo. Si está en 0 (apagado), los domingos se tratan como un día normal.');
