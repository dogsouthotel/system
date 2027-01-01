-- Nueva idea de Roberto: reemplazar el botón "Eliminar reserva" por "Cancelar reserva" — ya no
-- se borra la fila (se perdía para siempre, sin forma de revisarla ni deshacerlo), se marca como
-- cancelada y se puede ver/restaurar después desde una vista "Canceladas" en reservas.html.
alter table public.reservas
  add column if not exists cancelada boolean not null default false,
  add column if not exists cancelada_en timestamptz;

-- La lista normal (Todas/Activas/Próximas) siempre filtra por cancelada = false — este índice
-- parcial acelera justo esa consulta, que es la que se hace en cada carga de la página.
create index if not exists idx_reservas_no_canceladas on public.reservas (fecha_entrada) where not cancelada;

comment on column public.reservas.cancelada is 'true si se "eliminó" desde la app — ya no se borra la fila, se marca así y queda visible en la vista Canceladas (restaurable).';
comment on column public.reservas.cancelada_en is 'Cuándo se canceló (null si nunca se ha cancelado, o si se restauró).';
