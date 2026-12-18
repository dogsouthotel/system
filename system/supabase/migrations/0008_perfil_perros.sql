-- Perfil más completo por perro (ya existían raza, sexo, esterilizado y notas).
alter table mascotas
  add column if not exists fecha_nacimiento_aprox date,
  add column if not exists peso_aprox_kg numeric,
  add column if not exists temperamento text[],
  add column if not exists alergias text;

comment on column mascotas.fecha_nacimiento_aprox is 'Fecha de nacimiento aproximada (no exacta), para saber la edad del perro.';
comment on column mascotas.peso_aprox_kg is 'Peso aproximado en kilogramos.';
comment on column mascotas.temperamento is 'Etiquetas de temperamento, ej. {amigable_perros, amigable_personas, ansioso, agresivo, tranquilo}.';
comment on column mascotas.alergias is 'Alergias o restricciones alimenticias/medicas conocidas.';
