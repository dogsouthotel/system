-- contar_mascotas() (SQL) separaba mascota_nombre por PALABRA suelta, así que un perro con
-- nombre compuesto de más de una palabra (ej. "María Antonieta") se contaba como 2 perros en vez
-- de 1 — esto ya se había corregido del lado de JS (contarMascotas() en reservas.html,
-- calendario.html, transporte.html, index.html: cuentan por segmento separado por coma o "y"/"e",
-- no por palabra), pero la función del lado de la base de datos (usada por
-- pico_ocupacion_hotel()) seguía con el error.
--
-- NOTA: esta migración está escrita y lista, pero NO se aplica a la base de datos en producción
-- hasta que Roberto la revise y dé el visto bueno (instrucción explícita del PDF "Sistema DogsOut:
-- errores por corregir", 31 dic).
create or replace function public.contar_mascotas(texto text)
returns integer language sql immutable as $$
 select greatest(1, (
 select count(*) from regexp_split_to_table(
   regexp_replace(coalesce(texto, ''), '\s+(y|e)\s+', ', ', 'gi'), ','
 ) as t(nombre) where btrim(nombre) <> ''
 ))::integer
$$;

comment on function public.contar_mascotas is 'Cuenta perros por segmento separado por coma o "y"/"e" entre nombres (no por palabra suelta) — igual regla que contarMascotas() en JS, para que un nombre compuesto como "María Antonieta" cuente como 1 perro, no 2.';

-- Las columnas/funciones que dependen de contar_mascotas() no necesitan recalcularse: es
-- IMMUTABLE pero se evalúa en cada consulta (no hay columna generada que la use STORED), así que
-- el cambio aplica de inmediato a partir de aquí para pico_ocupacion_hotel() y cualquier otro uso.
