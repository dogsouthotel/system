// Función con privilegios de administrador (service role) para que, desde Usuarios, el admin
// pueda crear una cuenta nueva directo (usuario + contraseña, sin correo real ni auto-registro)
// o cambiar la contraseña de alguien que ya existe. La llave de service role nunca sale de aquí;
// el navegador solo manda el token de sesión de quien hace la llamada, y aquí se verifica que
// esa persona sea admin antes de hacer nada.
import { createClient } from 'npm:@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const DOMINIO_USUARIO = 'dogsout.local';

// Mismas claves que PAGINAS en ajustes.html (el único lugar donde el admin elige páginas para un
// usuario) y que los nombres que tiene_pagina()/las políticas RLS reconocen (ver
// 0002_permisos_usuarios.sql, 0034, 0042, 0052). Si el frontend mandara un typo (ej. "ajuste" en
// vez de "ajustes") o un valor inventado, antes se guardaba tal cual sin dar ningún acceso real y
// sin ningún aviso — el admin creía haber dado un permiso que en realidad no sirve para nada.
// 'operaciones' faltaba aquí — la página y el permiso existen desde hace tiempo (ajustes.html ya
// deja marcarlo), pero como esta lista no lo incluía, crear o editar un usuario con ese permiso
// marcado fallaba con un error 400 ("página desconocida") sin llegar a guardar nada.
const PAGINAS_VALIDAS = ['dashboard', 'reservas', 'calendario', 'gastos', 'transporte', 'ajustes', 'operaciones', 'clientes'];

// El navegador manda esta función desde otro origen (dogsouthotel.com, antes dogsouthotel.github.io),
// así que el preflight OPTIONS y estos encabezados CORS son necesarios o el navegador bloquea la
// llamada antes de que llegue aquí. Se restringe a los orígenes reales de la app (en vez de '*')
// porque esta función crea cuentas y cambia contraseñas con privilegios de admin.
const ORIGENES_PERMITIDOS = ['https://dogsouthotel.com', 'https://www.dogsouthotel.com', 'https://dogsouthotel.github.io'];

function corsHeaders(req) {
  const origin = req.headers.get('Origin') || '';
  const allowOrigin = ORIGENES_PERMITIDOS.includes(origin) ? origin : ORIGENES_PERMITIDOS[0];
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

Deno.serve(async (req) => {
  const CORS_HEADERS = corsHeaders(req);
  function jsonResponse(body, status = 200) {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS_HEADERS } });
  }

  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (req.method !== 'POST') return jsonResponse({ error: 'Método no permitido.' }, 405);

  // Todo lo de abajo queda envuelto en un try/catch: sin esto, una excepción no prevista (ej. un
  // error de red al llamar a la Auth Admin API, o cualquier otra falla inesperada) se escapaba del
  // handler y Deno.serve respondía un 500 genérico SIN los encabezados CORS de arriba — el
  // navegador entonces bloqueaba la respuesta como error de CORS, y quien administra solo veía un
  // error de red opaco en vez de un mensaje real. Atrapar el error aquí garantiza que la respuesta
  // siempre lleve CORS_HEADERS y un mensaje utilizable, pase lo que pase adentro.
  try {
    return await manejarPeticion(req, jsonResponse);
  } catch (err) {
    console.error('admin-usuarios: error no manejado', err);
    return jsonResponse({ error: 'Error interno inesperado. Intenta de nuevo.' }, 500);
  }
});

async function manejarPeticion(req, jsonResponse) {
  const authHeader = req.headers.get('Authorization') || '';
  if (!authHeader) return jsonResponse({ error: 'No autenticado.' }, 401);

  const clienteLlamante = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: authHeader } } });
  const { data: { user }, error: errUser } = await clienteLlamante.auth.getUser();
  if (errUser || !user) return jsonResponse({ error: 'No autenticado.' }, 401);

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const { data: perfilLlamante, error: errPerfil } = await admin.from('perfiles').select('rol').eq('id', user.id).maybeSingle();
  // Si errPerfil existe, el problema es de conexión/llave (p.ej. SERVICE_ROLE_KEY vencida), no de
  // permisos — se distingue para no mostrar "Solo un administrador" cuando en realidad sí lo es.
  if (errPerfil) {
    return jsonResponse({ error: `Error interno al verificar permisos: ${errPerfil.message}` }, 500);
  }
  if (!perfilLlamante || perfilLlamante.rol !== 'admin') {
    return jsonResponse({ error: 'Solo un administrador puede hacer esto.' }, 403);
  }

  let body;
  try { body = await req.json(); } catch { return jsonResponse({ error: 'Datos inválidos.' }, 400); }

  if (body.accion === 'crear') {
    const username = String(body.username || '').trim().toLowerCase();
    const password = String(body.password || '');
    const nombre = body.nombre ? String(body.nombre).trim() || null : null;

    if (!/^[a-z0-9_]{3,20}$/.test(username)) {
      return jsonResponse({ error: 'El usuario debe tener entre 3 y 20 letras/números/guión bajo, sin espacios ni acentos.' }, 400);
    }
    if (password.length < 6) {
      return jsonResponse({ error: 'La contraseña debe tener al menos 6 caracteres.' }, 400);
    }

    // paginas_permitidas es opcional (algunos llamadores no lo mandan, ej. si alguien más integra
    // esta función); solo se valida/guarda cuando sí viene en el body, para no pisar ese campo con
    // un valor que nadie pidió. No se confía ciegamente en lo que mande el frontend: si viene, debe
    // ser un arreglo y cada elemento debe ser texto, o se rechaza la petición entera.
    let paginasPermitidas;
    if (body.paginas_permitidas !== undefined) {
      if (!Array.isArray(body.paginas_permitidas) || !body.paginas_permitidas.every((p) => typeof p === 'string')) {
        return jsonResponse({ error: 'paginas_permitidas debe ser un arreglo de texto.' }, 400);
      }
      const desconocidas = body.paginas_permitidas.filter((p) => !PAGINAS_VALIDAS.includes(p));
      if (desconocidas.length > 0) {
        return jsonResponse({ error: `paginas_permitidas incluye valores que no son páginas reales: ${desconocidas.join(', ')}.` }, 400);
      }
      paginasPermitidas = body.paginas_permitidas;
    }

    // eq (no ilike): username ya viene en minúsculas arriba, e ilike trataría un "_" literal
    // del nombre de usuario como wildcard de SQL ("coincide con cualquier caracter"), dando
    // falsos "ya existe" para usuarios con guión bajo que en realidad están libres.
    const { data: existente } = await admin.from('perfiles').select('id').eq('username', username).maybeSingle();
    if (existente) return jsonResponse({ error: 'Ese usuario ya existe. Elige otro.' }, 400);

    const email = `${username}@${DOMINIO_USUARIO}`;
    const { data: nuevo, error: errCrear } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (errCrear) return jsonResponse({ error: errCrear.message }, 400);

    const datosPerfil: { username: string; nombre: string | null; paginas_permitidas?: string[] } = { username, nombre };
    if (paginasPermitidas !== undefined) datosPerfil.paginas_permitidas = paginasPermitidas;
    const { error: errActualizar } = await admin.from('perfiles').update(datosPerfil).eq('id', nuevo.user.id);
    if (errActualizar) {
      // Si esto falla (ej. carrera rara con el mismo username), no dejamos un usuario de auth
      // huérfano sin username: se deshace la creación para que la persona pueda reintentar limpio.
      // Si el propio borrado también falla, no hay forma de deshacerlo desde aquí — se deja
      // constancia en los logs de la función para que no quede un usuario huérfano sin rastro.
      const { error: errBorrar } = await admin.auth.admin.deleteUser(nuevo.user.id);
      if (errBorrar) console.error(`admin-usuarios: no se pudo deshacer el usuario de auth ${nuevo.user.id} tras un fallo al guardar el perfil`, errBorrar);
      return jsonResponse({ error: errActualizar.message }, 400);
    }

    return jsonResponse({ ok: true, id: nuevo.user.id });
  }

  if (body.accion === 'cambiar_password') {
    const userId = String(body.user_id || '');
    const password = String(body.password || '');
    if (!userId) return jsonResponse({ error: 'Falta el usuario.' }, 400);
    if (password.length < 6) return jsonResponse({ error: 'La contraseña debe tener al menos 6 caracteres.' }, 400);

    const { error: errCambiar } = await admin.auth.admin.updateUserById(userId, { password });
    if (errCambiar) return jsonResponse({ error: errCambiar.message }, 400);

    return jsonResponse({ ok: true });
  }

  // Mejora pedida por Roberto (PDF 31 dic, mejora 6): "dar de baja" a alguien que ya no trabaja
  // ahí, sin borrar su cuenta (se perdería su nombre del historial/bitácora). Se banea en Supabase
  // Auth (eso es lo que de verdad le impide volver a iniciar sesión — '876000h' es ~100 años, el
  // máximo práctico que acepta GoTrue para un "indefinido") y se marca perfiles.activo = false
  // nada más para que Ajustes pueda mostrar su estado sin tener que consultar Auth cada vez.
  if (body.accion === 'dar_de_baja' || body.accion === 'reactivar') {
    const userId = String(body.user_id || '');
    if (!userId) return jsonResponse({ error: 'Falta el usuario.' }, 400);
    const darDeBaja = body.accion === 'dar_de_baja';

    const { error: errBan } = await admin.auth.admin.updateUserById(userId, { ban_duration: darDeBaja ? '876000h' : 'none' });
    if (errBan) return jsonResponse({ error: errBan.message }, 400);

    const { error: errPerfil2 } = await admin.from('perfiles').update({ activo: !darDeBaja }).eq('id', userId);
    if (errPerfil2) return jsonResponse({ error: errPerfil2.message }, 400);

    return jsonResponse({ ok: true });
  }

  return jsonResponse({ error: 'Acción desconocida.' }, 400);
}
