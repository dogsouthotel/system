-- Horario de comida (mañana y/o noche, se pueden marcar ambas): uno habitual en el perfil del
-- perro, y otro aparte por reserva (puede diferir del habitual durante esa estancia en concreto).
alter table mascotas
  add column if not exists comida_horario text[] not null default '{}';
alter table mascotas
  drop constraint if exists mascotas_comida_horario_valido;
alter table mascotas
  add constraint mascotas_comida_horario_valido check (comida_horario <@ array['manana','noche']::text[]);
comment on column mascotas.comida_horario is 'Horario habitual de comida del perro: manana, noche, o ambos (array, puede estar vacío si no se sabe).';

alter table reservas
  add column if not exists comida_horario text[] not null default '{}';
alter table reservas
  drop constraint if exists reservas_comida_horario_valido;
alter table reservas
  add constraint reservas_comida_horario_valido check (comida_horario <@ array['manana','noche']::text[]);
comment on column reservas.comida_horario is 'Horario de comida para esta estancia en particular (puede diferir del habitual en el perfil del perro).';
