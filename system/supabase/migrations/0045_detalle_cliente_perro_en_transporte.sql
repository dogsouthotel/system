-- Transporte quería poder ver, de un vistazo, los detalles de la reserva + del cliente + del
-- perro (un "mini resumen") sin salirse de Transporte. Quien solo tiene acceso a la página
-- 'transporte' (no 'reservas') no puede leer clientes/mascotas/telefonos directo: esas tablas
-- exigen tiene_pagina('reservas') (ver 0002_permisos_usuarios.sql y 0005_telefonos_cliente.sql).
-- Por eso los datos se traen aquí, dentro de la vista (que decide su propio acceso con
-- tiene_pagina('transporte')), en vez de que transporte.html los pida directo a esas tablas.
--
-- Los teléfonos son uno-a-muchos (tabla telefonos): se agregan en un arreglo con una subconsulta
-- correlacionada para no duplicar la fila de la reserva por cada teléfono que tenga el cliente.
create or replace view public.vista_transporte_calendario as
select
  r.id, r.cliente_nombre, r.mascota_nombre, r.fecha_entrada, r.fecha_salida, r.transporte_entrada,
  r.transporte_salida, r.direccion, r.telefono_cliente, r.notas, r.total, r.anticipo, r.liquidacion,
  r.estatus_pago, r.link_maps,
  c.notas as cliente_notas,
  (select array_agg(t.telefono order by t.created_at) from telefonos t where t.cliente_id = r.cliente_id) as cliente_telefonos,
  m.raza as mascota_raza, m.sexo as mascota_sexo, m.esterilizado as mascota_esterilizado,
  m.fecha_nacimiento_aprox as mascota_fecha_nacimiento_aprox, m.peso_aprox_kg as mascota_peso_aprox_kg,
  m.temperamento as mascota_temperamento, m.alergias as mascota_alergias, m.notas as mascota_notas,
  m.vacunas_fecha as mascota_vacunas_fecha, m.vacunas_frecuencia_meses as mascota_vacunas_frecuencia_meses
from reservas r
left join clientes c on c.id = r.cliente_id
left join mascotas m on m.id = r.mascota_id
where tiene_pagina('transporte'::text);
