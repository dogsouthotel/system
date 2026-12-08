-- A petición del usuario: sexo, esterilizado y temperamento del perro se agregan a la lista de
-- "datos importantes" (el aviso que no bloquea guardar, solo avisa) en Ajustes > Datos
-- importantes. Igual que los demás, el admin puede apagarlos ahí si no le interesan.
insert into ajustes_campos_importantes (clave, etiqueta, activo) values
('mascota_sexo', 'Sexo del perro', true),
('mascota_esterilizado', 'Esterilizado (perro)', true),
('mascota_temperamento', 'Temperamento del perro', true)
on conflict (clave) do nothing;
