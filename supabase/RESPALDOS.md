# Respaldos automáticos de la base de datos

El proyecto de Supabase está en el **plan gratuito**, que no incluye respaldos
automáticos propios (eso empieza en el plan Pro, 25 USD/mes). Para no depender
de eso, cada **domingo a las 9:00 UTC (~3am hora de México)** un workflow de
GitHub Actions (`.github/workflows/backup-supabase.yml`) hace un respaldo
completo de la base (`pg_dump`, con todas las tablas y sus datos) y lo sube
como un **Release** de este repositorio, en la pestaña "Releases" de GitHub.

Se conservan los últimos ~26 respaldos (alrededor de 6 meses); los más viejos
se borran solos para no acumular basura.

## Configuración necesaria (una sola vez)

El workflow necesita la contraseña de la base de datos, guardada como un
secreto de GitHub Actions — nunca en el código:

1. En supabase.com, entra al proyecto → ícono de engranaje ("Project
   Settings") → **Database**.
2. En "Connection string" elige **URI** y el modo **Direct connection** (no
   el "Pooler" / "Transaction pooler"). Si no recuerdas la contraseña, ahí
   mismo hay un botón **"Reset database password"** — resetearla es seguro,
   no afecta el login de empleados, el sitio público, ni nada que use la
   aplicación (esa usa las llaves `anon`/`service_role`, no esta contraseña).
3. Copia la URL completa (empieza con `postgresql://postgres:...`).
4. En GitHub: este repositorio → **Settings** → **Secrets and variables** →
   **Actions** → **"New repository secret"**.
   - Nombre: `SUPABASE_DB_URL`
   - Valor: pega la URL completa del paso 3.
5. Guardar.

A partir de ahí el respaldo corre solo cada semana. También se puede correr
a mano en cualquier momento: pestaña **Actions** de GitHub → "Respaldo
semanal de Supabase" → **"Run workflow"**.

## Si algo sale mal y hay que restaurar un respaldo

1. Descarga el archivo `.dump` del respaldo que necesites desde la pestaña
   **Releases** de este repositorio.
2. Con la misma URL de conexión que guardaste en el secreto `SUPABASE_DB_URL`
   (o la nueva, si cambiaste la contraseña), corre:
   ```
   pg_restore --clean --if-exists -d "<la URL de conexión directa de Supabase>" respaldo-2027-01-05.dump
   ```
3. `--clean` borra las tablas existentes antes de restaurar el respaldo, así
   que esto normalmente conviene hacerlo acompañado — si llega a pasar, avisa
   y lo hacemos juntos con cuidado en vez de correrlo a la ligera.

## Límites de esto (para que no sorprenda)

- Es un respaldo **semanal**, no continuo: en el peor caso (la base falla
  justo antes del siguiente respaldo) se podría perder hasta casi una semana
  de reservas/pagos nuevos. Si eso preocupa, las opciones son correr el
  workflow a mano más seguido, o pasar al plan Pro de Supabase, que sí da
  respaldos diarios y, en el plan Team, recuperación "a cualquier punto en
  el tiempo" (point-in-time recovery).
- El respaldo incluye los datos de clientes, mascotas, reservas y pagos tal
  cual están en la base — igual de sensible que la base en vivo, así que no
  hay que compartir el archivo `.dump` fuera de este repositorio.
