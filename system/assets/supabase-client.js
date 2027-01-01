import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

export const SUPABASE_URL = 'https://zhfqlqazvxtgbkripmyv.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_T03vK5482Ml69jnpa3Ywdw_4PySYUAL';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

export async function requireSession() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) {
    window.location.href = '/system/login/';
    return null;
  }
  return session;
}

export async function signOut() {
  await supabase.auth.signOut();
  window.location.href = '/system/login/';
}

// El perfil se pide una sola vez por carga de página (antes se pedía en requireAccess y otra vez en
// renderNav) y el usuario sale de la sesión local en vez de supabase.auth.getUser(), que hace una ida
// extra a la red en cada llamada. La seguridad no cambia: el perfil se lee con el JWT y lo protege RLS.
let _perfilCache = null; // { id, promesa }
supabase.auth.onAuthStateChange(() => { _perfilCache = null; });

export async function getPerfil() {
  const { data: { session } } = await supabase.auth.getSession();
  const user = session?.user;
  if (!user) return null;
  if (_perfilCache && _perfilCache.id === user.id) return _perfilCache.promesa;
  const promesa = _leerPerfil(user);
  _perfilCache = { id: user.id, promesa };
  const perfil = await promesa;
  // Si falló la lectura (perfil de respaldo por error de red), no lo dejes en caché.
  if (perfil?._error && _perfilCache?.promesa === promesa) _perfilCache = null;
  return perfil;
}

async function _leerPerfil(user) {
  const { data, error } = await supabase.from('perfiles').select('*').eq('id', user.id).maybeSingle();
  // Antes, un error transitorio de red/BD (no "no existe el perfil") se trataba igual que si de
  // verdad no hubiera perfil: un admin real podía acabar mandado a sin-acceso.html por un fallo
  // pasajero, sin ningún rastro en consola para saber que fue un error y no falta de permisos.
  if (error) console.error('getPerfil: no se pudo leer el perfil', error);
  if (error) return { id: user.id, email: user.email, rol: 'sin_asignar', paginas_permitidas: [], _error: true };
  return data || { id: user.id, email: user.email, rol: 'sin_asignar', paginas_permitidas: [] };
}

export function esAdmin(perfil) {
  return perfil?.rol === 'admin';
}

export function tienePagina(perfil, pagina) {
  return esAdmin(perfil) || (perfil?.paginas_permitidas || []).includes(pagina);
}

// Mapa de cada pagina a su URL (absoluta: estas funciones se llaman desde paginas a distinta
// profundidad, como /system/login/, y una ruta relativa resolvería distinto segun desde donde
// se llame). Usado para mandar al usuario a algo que sí pueda ver.
// 'usuarios' no es una página aparte (nunca se otorga como permiso): esa gestión vive dentro de
// Ajustes, como pestaña solo para admin.
const URL_PAGINA = {
  dashboard: '/system/', reservas: '/system/reservas.html', calendario: '/system/calendario.html',
  gastos: '/system/gastos.html', transporte: '/system/transporte.html', ajustes: '/system/ajustes.html',
  operaciones: '/system/operaciones.html', clientes: '/system/clientes.html',
};

// Primera página de la lista que sigue siendo válida (existe en URL_PAGINA). Si alguien tiene en
// paginas_permitidas una clave que ya no existe (ej. una página que se quitó de la app), no se
// debe quedar atorado ahí: se salta esa y usa la siguiente que sí sirva.
function primeraPaginaValida(paginasPermitidas) {
  return (paginasPermitidas || []).find(p => URL_PAGINA[p]) || null;
}

// A qué página mandar a este perfil al iniciar sesión (o si intenta entrar a una que no puede
// ver): admin siempre va al Dashboard; si no, a la primera página que sí tenga permitida.
// Se exporta de aquí (no se duplica en login.html) para que nunca queden desincronizados.
export function destinoPorPerfil(perfil) {
  if (esAdmin(perfil)) return URL_PAGINA.dashboard;
  const primera = primeraPaginaValida(perfil?.paginas_permitidas);
  return primera ? URL_PAGINA[primera] : '/system/sin-acceso.html';
}

// Exige sesión + que el perfil tenga acceso a esta pagina (admin siempre pasa).
// Si no tiene sesión, manda a login. Si no tiene acceso a esta pagina pero sí a
// otra, lo manda ahí; si no tiene acceso a ninguna, a sin-acceso.html.
export async function requireAccess(pagina) {
  const session = await requireSession();
  if (!session) return null;
  const perfil = await getPerfil();
  if (perfil && tienePagina(perfil, pagina)) {
    return { session, perfil };
  }
  const otraPagina = primeraPaginaValida(perfil?.paginas_permitidas);
  window.location.href = otraPagina ? URL_PAGINA[otraPagina] : '/system/sin-acceso.html';
  return null;
}

// Exige sesión + rol admin exacto. Para pantallas que solo el admin controla
// (como Usuarios), sin importar qué paginas tenga asignadas un no-admin.
export async function requireAdmin() {
  const session = await requireSession();
  if (!session) return null;
  const perfil = await getPerfil();
  if (perfil && esAdmin(perfil)) {
    return { session, perfil };
  }
  const otraPagina = primeraPaginaValida(perfil?.paginas_permitidas);
  window.location.href = otraPagina ? URL_PAGINA[otraPagina] : '/system/sin-acceso.html';
  return null;
}

// Escapa texto antes de meterlo en innerHTML (nombres de clientes/perros/socios,
// descripciones, notas, direcciones...), para que un dato guardado como texto
// nunca se interprete como HTML/JS al mostrarlo en una lista o tarjeta.
export function escapeHtml(valor) {
  if (valor === null || valor === undefined) return '';
  return String(valor)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Quita acentos/mayúsculas/espacios extra para comparar o buscar nombres sin que acentos o
// mayúsculas distintas (ej. "Mónica" vs "monica") hagan fallar la comparación o la búsqueda.
export function normalizarNombre(texto) {
  // La "ñ" es una letra propia del español, no una "n" con acento — normalize('NFD') la
  // descompone igual que a una vocal acentuada, y el paso de abajo que quita marcas combinantes
  // la convertía en "n" sin querer (ver quitar_acentos() en SQL, con el mismo problema de fondo),
  // haciendo que "Peña" y "Pena" parecieran el mismo nombre al buscar o detectar duplicados. Se
  // protege con un marcador antes de quitar acentos, y se restaura ya en minúsculas al final.
  return (texto || '')
    .replace(/[ñÑ]/g, '\u0001')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().trim().replace(/\s+/g, ' ')
    .replace(/\u0001/g, 'ñ');
}

// Separa el texto guardado en reservas.mascota_nombre ("Rex, Fido y Luna") de vuelta en los
// nombres individuales de cada perro. Copiada de reservas.html (donde se usa para detectar
// alergias/raza faltante) porque Operaciones y el Dashboard también necesitan resolver qué
// perros trae una reserva — reservas.mascota_id nunca se llena, así que este es el único dato
// que existe para saber cuáles perros son.
export function parsearNombresMascotas(texto) {
  if (!texto) return [];
  return texto.replace(/\s+y\s+/gi, ', ').split(',').map(s => s.trim()).filter(Boolean);
}

// Las 5 tareas fijas del checklist diario de Operaciones (panel operaciones.html + tarjetas del
// Dashboard) — el id de cada una es también el nombre de su columna en operaciones_diarias.
export const TAREAS_OPERACIONES = [
  { id: 'lista_am', label: 'Lista AM', icon: '📋' },
  { id: 'comida_am', label: 'Comida AM', icon: '🍽️' },
  { id: 'paseo', label: 'Paseo', icon: '🚶' },
  { id: 'comida_pm', label: 'Comida PM', icon: '🍽️' },
  { id: 'lista_pm', label: 'Lista PM', icon: '📋' },
];

// Mejora pedida por Roberto (PDF 31 dic 2026, mejora 1): la reserva no guarda hora de llegada ni
// de salida, así que antes se le pedían las 5 tareas del día igual al perro que acaba de llegar
// en la tarde (Lista/Comida AM, que nunca le tocaron) como al que se va en la mañana (Comida/Lista
// PM, que tampoco le tocan). Roberto confirmó cuáles saltar: el día de LLEGADA no se piden Lista
// AM ni Comida AM; el día de SALIDA no se piden Comida PM ni Lista PM. El Paseo nunca se salta.
export function tareasRequeridasEnFecha(fechaEntrada, fechaSalida, fecha) {
  return TAREAS_OPERACIONES.filter(t => {
    if (fecha === fechaEntrada && (t.id === 'lista_am' || t.id === 'comida_am')) return false;
    if (fecha === fechaSalida && (t.id === 'comida_pm' || t.id === 'lista_pm')) return false;
    return true;
  });
}

// Perros "activos" en una fecha (fecha_entrada <= fecha <= fecha_salida), resueltos a su fila
// real de mascotas por nombre (reservas.mascota_id nunca se llena). Usado por operaciones.html
// (checklist del día) y por el dashboard (tarjeta de avance + "días con tareas sin completar").
// Un perro puede salir en `sinPerfil` en vez de `perros` si su nombre en mascota_nombre no
// coincide con ningún registro de mascotas de ese cliente (dato inconsistente, ej. error de
// dedo al escribirlo en la reserva) — se avisa en vez de ocultarlo, pero no se puede marcar
// porque no hay mascota_id al cual asociar el checklist.
export async function perrosActivosEnFecha(fecha) {
  const { data: reservas, error: errReservas } = await supabase
    .from('reservas')
    .select('id, cliente_id, cliente_nombre, mascota_nombre, fecha_entrada, fecha_salida')
    .eq('cancelada', false)
    .lte('fecha_entrada', fecha)
    .gte('fecha_salida', fecha);
  if (errReservas) throw errReservas;

  const clienteIds = [...new Set((reservas || []).map(r => r.cliente_id).filter(Boolean))];
  const mascotasPorCliente = {};
  if (clienteIds.length) {
    const { data: mascotas, error: errMascotas } = await supabase
      .from('mascotas')
      .select('id, cliente_id, nombre')
      .in('cliente_id', clienteIds);
    if (errMascotas) throw errMascotas;
    (mascotas || []).forEach(m => {
      if (!mascotasPorCliente[m.cliente_id]) mascotasPorCliente[m.cliente_id] = [];
      mascotasPorCliente[m.cliente_id].push(m);
    });
  }

  const porId = new Map();
  const sinPerfil = [];
  (reservas || []).forEach(r => {
    const candidatos = mascotasPorCliente[r.cliente_id] || [];
    parsearNombresMascotas(r.mascota_nombre).forEach(nombre => {
      const match = candidatos.find(m => normalizarNombre(m.nombre) === normalizarNombre(nombre));
      if (match) {
        if (!porId.has(match.id)) porId.set(match.id, { mascota_id: match.id, nombre: match.nombre, cliente_nombre: r.cliente_nombre || '', reserva_id: r.id, fecha_entrada: r.fecha_entrada, fecha_salida: r.fecha_salida });
      } else {
        sinPerfil.push({ nombre, cliente_nombre: r.cliente_nombre || '', reserva_id: r.id });
      }
    });
  });

  const perros = [...porId.values()].sort((a, b) => normalizarNombre(a.nombre).localeCompare(normalizarNombre(b.nombre)));
  return { perros, sinPerfil };
}

// El teléfono se guarda como "+52 8181234567" (código + espacio + número, ver telefonoCompleto()
// en reservas.html); wa.me necesita solo dígitos, sin "+" ni espacios. Regresa null si no hay
// teléfono o si, tras quitar lo que no sea dígito, no queda nada usable.
export function linkWhatsapp(telefono) {
  const digitos = String(telefono || '').replace(/\D/g, '');
  return digitos ? `https://wa.me/${digitos}` : null;
}

export function money(n) {
  // Number('abc' || 0) da NaN (un string no vacío ya es "truthy", así que no cae al 0), y
  // NaN.toLocaleString(...) muestra literalmente "NaN" en la UI en vez de un monto.
  const v = Number(n);
  return (Number.isFinite(v) ? v : 0).toLocaleString('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 });
}

// Pone un valor dentro de comillas si hace falta (si tiene coma, comilla o salto de línea),
// para que el CSV se abra bien en Excel/Sheets aunque el texto tenga esos caracteres. También
// neutraliza un valor que empiece con =, +, - o @: Excel/Sheets lo interpretaría como el inicio
// de una fórmula al abrir el CSV (ej. "=WEBSERVICE(...)" filtrando datos a un sitio externo), y
// varios campos exportados (nombre de cliente, notas) pueden venir de texto libre de WhatsApp.
export function celdaCsv(valor) {
  let texto = valor === null || valor === undefined ? '' : String(valor);
  if (/^[=+\-@]/.test(texto)) texto = "'" + texto;
  if (/[",\n]/.test(texto)) return '"' + texto.replace(/"/g, '""') + '"';
  return texto;
}

// Arma un CSV (con BOM para que Excel detecte bien los acentos) y dispara su descarga.
// filas: arreglo de arreglos de valores, en el mismo orden que encabezados.
export function descargarCSV(nombreArchivo, encabezados, filas) {
  const csv = '﻿' + [encabezados.join(','), ...filas.map(fila => fila.map(celdaCsv).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombreArchivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function fmtDate(d) {
  if (!d) return '—';
  const dt = new Date(d + 'T00:00:00');
  return dt.toLocaleDateString('es-MX', { year: 'numeric', month: 'short', day: 'numeric' });
}

const MES_NOMBRES = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
export function fmtMes(d) {
  if (!d) return '—';
  const dt = new Date(d + 'T00:00:00');
  return MES_NOMBRES[dt.getMonth()] + ' ' + dt.getFullYear();
}

// Reintenta una función async hasta `intentos` veces si truena, con una pequeña espera entre
// cada intento. Pensado para el arranque de cada página: en una red de datos móviles inestable
// (señal débil, cambio entre WiFi y datos, etc.) una consulta puede fallar una vez y funcionar
// perfecto medio segundo después — así la mayoría de esos casos se resuelven solos, sin que el
// usuario vea ningún aviso ni tenga que recargar la página a mano.
export async function conReintento(fn, intentos = 3, delayMs = 1000) {
  let ultimoError;
  for (let i = 0; i < intentos; i++) {
    try { return await fn(); }
    catch (err) {
      ultimoError = err;
      if (i < intentos - 1) await new Promise(r => setTimeout(r, delayMs));
    }
  }
  throw ultimoError;
}

// Si algo falla durante la carga inicial de una página (ej. una consulta de red cae por un
// problema pasajero de conexión y los reintentos de conReintento() tampoco lo resuelven), antes
// la página se quedaba viéndose normal pero con botones que no hacían nada — porque el error
// truncaba en silencio el resto del script y nunca se llegaba a los addEventListener de más
// abajo. Esto muestra un aviso visible y fijo arriba de la pantalla en vez de fallar callado,
// con un botón para recargar. `detalle` (el mensaje técnico del error) se muestra chiquito abajo
// para poder diagnosticar un caso real con solo una captura de pantalla.
export function mostrarErrorCritico(mensaje, detalle) {
  if (document.getElementById('banner-error-critico')) return;
  const banner = document.createElement('div');
  banner.id = 'banner-error-critico';
  banner.className = 'fixed top-0 inset-x-0 z-[100] bg-rose-600 text-white text-sm px-4 py-3 flex items-center justify-between gap-3 shadow-lg';
  banner.innerHTML = `
    <span>⚠️ ${escapeHtml(mensaje || 'Algo no cargó bien.')} Intenta recargar la página.${detalle ? `<br><span class="text-rose-200 text-xs">${escapeHtml(String(detalle)).slice(0, 200)}</span>` : ''}</span>
    <button type="button" class="bg-white text-rose-600 font-medium rounded-lg px-3 py-1 shrink-0 hover:bg-rose-50">Recargar</button>
  `;
  banner.querySelector('button').addEventListener('click', () => location.reload());
  document.body.prepend(banner);
  // El banner es "fixed" (para que siga visible aunque la persona haga scroll), así que no empuja
  // el contenido hacia abajo por sí solo: sin esto, queda flotando ENCIMA del nav (que también
  // arranca en y:0), tapando los links y el botón de menú — quedaba una página con botones que no
  // se podían picar. Empujamos el <body> hacia abajo exactamente la altura real del banner (puede
  // variar: una o dos líneas según si hay `detalle`) para que nada quede debajo de él.
  document.body.style.paddingTop = banner.offsetHeight + 'px';
}

// Los errores de Supabase/Postgres salen en inglés y con jerga técnica ("duplicate key value
// violates unique constraint...") que no le dice nada a quien usa la app — antes cada pantalla
// hacía alert(error.message) tal cual. Esto traduce los casos más comunes a algo entendible;
// si no reconoce el error, regresa el mensaje original (mejor eso que inventar una traducción).
export function mensajeError(error) {
  if (!error) return 'Ocurrió un error desconocido.';
  const msg = String(error.message || error);
  const codigo = error.code;
  if (codigo === '23505' || /duplicate key value/i.test(msg)) {
    return 'Ya existe un registro con ese mismo valor (ej. un nombre o código que no se puede repetir).';
  }
  if (codigo === '23503' || /violates foreign key constraint/i.test(msg)) {
    return 'No se puede completar: este registro está relacionado con otro que todavía existe (o que ya no existe y hace falta primero).';
  }
  if (codigo === '23502' || /null value in column/i.test(msg)) {
    return 'Falta un dato obligatorio para poder guardar.';
  }
  if (codigo === '23514' || /violates check constraint/i.test(msg)) {
    return 'Uno de los valores no es válido para este campo.';
  }
  if (codigo === 'PGRST301' || /JWT expired/i.test(msg)) {
    return 'Tu sesión expiró. Vuelve a iniciar sesión e intenta de nuevo.';
  }
  if (/permission denied|row-level security/i.test(msg)) {
    return 'No tienes permiso para hacer esto.';
  }
  if (/Failed to fetch|NetworkError|network request failed/i.test(msg)) {
    return 'No se pudo conectar. Revisa tu conexión a internet e intenta de nuevo.';
  }
  return msg;
}
