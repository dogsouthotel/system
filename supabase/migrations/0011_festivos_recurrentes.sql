-- Hay días festivos que siempre caen en la misma fecha (Año Nuevo, Día del Trabajo, Día de la
-- Independencia, Navidad) y otros que cambian de fecha cada año porque la ley los recorre al
-- lunes más cercano (Día de la Constitución, Natalicio de Benito Juárez, Día de la Revolución).
-- Antes había que agregar una fila por cada año para los dos tipos. Ahora los de fecha fija se
-- marcan como "recurrente" y basta una sola fila: se aplican automáticamente todos los años sin
-- volver a registrarlos.
alter table dias_festivos add column if not exists recurrente boolean not null default false;

-- Los 4 festivos de fecha fija ya estaban repetidos idénticos cada año desde 2026 hasta 2030.
-- Se deja solo la fila de 2026 (marcada como recurrente) y se borran las copias de 2027-2030.
update dias_festivos set recurrente = true
where extract(year from fecha) = 2026
  and nombre in ('Año Nuevo', 'Día del Trabajo', 'Día de la Independencia', 'Navidad');

delete from dias_festivos
where extract(year from fecha) > 2026
  and nombre in ('Año Nuevo', 'Día del Trabajo', 'Día de la Independencia', 'Navidad');

-- Los que cambian de fecha cada año (Constitución, Juárez, Revolución) se quedan igual que antes,
-- con una fila por año, porque sí hay que calcular su fecha cada vez.
