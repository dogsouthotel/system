-- Mejora pedida por Roberto (PDF 31 dic, mejora 6): antes la única forma de quitarle el acceso a
-- alguien que ya no trabaja ahí era borrar su cuenta (se perdía su nombre en la bitácora y en el
-- historial de reservas/gastos que haya registrado) o cambiarle la contraseña a algo que nadie
-- sepa (ni siquiera aparecía como "dado de baja" en ningún lado). Esta columna es solo para
-- mostrar el estado en Ajustes — lo que de verdad bloquea el login es el "ban" de Supabase Auth,
-- que pone la Edge Function admin-usuarios al dar de baja.
alter table public.perfiles add column if not exists activo boolean not null default true;

comment on column public.perfiles.activo is 'false si se dio de baja desde Ajustes — la cuenta sigue existiendo (con su historial), pero no puede iniciar sesión (ver admin-usuarios, acción dar_de_baja, que también banea la cuenta en Supabase Auth).';
