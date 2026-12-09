// Puente entre WhatsApp Business (API de Meta) y la app.
//
// Dos usos muy distintos comparten esta función, distinguidos por quién llama:
// 1. Meta llama aquí directo (sin sesión de Supabase) cuando alguien le escribe al número de
//    WhatsApp del negocio: GET para el "handshake" de verificación al configurar el webhook,
//    POST con el mensaje para guardarlo en whatsapp_mensajes/whatsapp_conversaciones.
// 2. La app (solicitudes.html, con la sesión de quien esté conectado) llama aquí con
//    Authorization para pedir que se MANDE una respuesta por WhatsApp — eso necesita el token de
//    acceso de Meta, que nunca debe llegar al navegador, así que tiene que pasar por aquí.
//
// Por diseño (a petición del usuario, dic 2026, "opción B"): esta función nunca crea una reserva
// por sí sola ni contesta de forma inteligente — solo guarda el mensaje y, cuando mucho, manda un
// acuse de recibo automático. Que decida qué hacer con cada solicitud lo hace una persona desde
// solicitudes.html.
import { createClient } from 'npm:@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
// Los 4 secretos específicos de WhatsApp se configuran aparte (ver checklist para el usuario);
// mientras no estén puestos, el webhook de Meta no puede verificarse ni enviar nada, pero la
// función no se cae por eso — cada uso avisa con un error claro en vez de tronar.
const VERIFY_TOKEN = Deno.env.get('WHATSAPP_VERIFY_TOKEN');
const WHATSAPP_TOKEN = Deno.env.get('WHATSAPP_TOKEN');
const PHONE_NUMBER_ID = Deno.env.get('WHATSAPP_PHONE_NUMBER_ID');
const APP_SECRET = Deno.env.get('WHATSAPP_APP_SECRET');
const GRAPH_VERSION = 'v21.0';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS_HEADERS } });
}

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

// Convierte cada tipo de mensaje de WhatsApp a un texto legible para la bandeja. No todos los
// mensajes son texto plano (fotos, audios, ubicación...) y queremos ver algo razonable de todos.
function extraerTexto(msg: any): string {
  switch (msg.type) {
    case 'text': return msg.text?.body || '';
    case 'image': return '📷 Imagen' + (msg.image?.caption ? ': ' + msg.image.caption : '');
    case 'video': return '🎥 Video' + (msg.video?.caption ? ': ' + msg.video.caption : '');
    case 'audio': return '🎤 Audio / nota de voz';
    case 'document': return '📄 Documento' + (msg.document?.filename ? ': ' + msg.document.filename : '');
    case 'location': return '📍 Ubicación compartida';
    case 'sticker': return '🩹 Sticker';
    case 'button': return msg.button?.text || '[botón]';
    case 'interactive': return msg.interactive?.button_reply?.title || msg.interactive?.list_reply?.title || '[respuesta interactiva]';
    default: return `[mensaje no compatible: ${msg.type}]`;
  }
}

// Verifica que el POST realmente venga de Meta (y no de alguien que adivinó la URL), comparando
// la firma HMAC-SHA256 que manda en el encabezado contra una calculada aquí con el App Secret.
// Si todavía no se configuró el App Secret (primeros pasos de la conexión), se deja pasar sin
// verificar para no bloquear las pruebas iniciales — ver checklist para el usuario.
async function firmaValida(cuerpoCrudo: string, firmaHeader: string | null): Promise<boolean> {
  if (!APP_SECRET) return true;
  if (!firmaHeader || !firmaHeader.startsWith('sha256=')) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(APP_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const firma = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(cuerpoCrudo));
  const firmaHex = Array.from(new Uint8Array(firma)).map(b => b.toString(16).padStart(2, '0')).join('');
  return firmaHeader === `sha256=${firmaHex}`;
}

// Guarda un mensaje entrante y actualiza (o crea) la conversación de ese teléfono. Si es la
// primera vez que escribe ese número, manda un acuse de recibo automático — un solo mensaje, no
// una respuesta a cada línea, para no sentirse como un bot insistente.
async function guardarMensajeEntrante(telefono: string, nombreWhatsapp: string | undefined, texto: string, waMessageId: string) {
  const { data: existente } = await admin.from('whatsapp_conversaciones').select('telefono').eq('telefono', telefono).maybeSingle();
  const esPrimeraVez = !existente;

  if (esPrimeraVez) {
    await admin.from('whatsapp_conversaciones').insert({
      telefono, nombre_whatsapp: nombreWhatsapp || null, estatus: 'nueva',
      ultimo_mensaje_en: new Date().toISOString(), ultimo_mensaje_texto: texto,
    });
  } else {
    await admin.from('whatsapp_conversaciones').update({
      nombre_whatsapp: nombreWhatsapp || undefined, estatus: 'nueva',
      ultimo_mensaje_en: new Date().toISOString(), ultimo_mensaje_texto: texto,
    }).eq('telefono', telefono);
  }

  const { error: errMsg } = await admin.from('whatsapp_mensajes').insert({
    telefono, direccion: 'entrante', texto, wa_message_id: waMessageId,
  });
  // Un mismo wamid llegando dos veces (reintento de Meta) choca con el índice único — no es un
  // error real, solo significa que ya lo habíamos guardado.
  if (errMsg && !String(errMsg.message).includes('duplicate key')) console.error('Error guardando mensaje entrante:', errMsg);

  if (esPrimeraVez && WHATSAPP_TOKEN && PHONE_NUMBER_ID) {
    const saludo = '¡Hola! 🐾 Gracias por escribirle a DogsOut Hotel. En breve alguien del equipo te contesta para confirmar tu reserva.';
    const envio = await enviarMensajeWhatsapp(telefono, saludo);
    if (envio.ok) await admin.from('whatsapp_mensajes').insert({ telefono, direccion: 'saliente', texto: saludo });
  }
}

// Llama a la API de WhatsApp (Graph API de Meta) para mandar un mensaje de texto. El token y el
// id del número de teléfono son secretos del lado del servidor, nunca se exponen al navegador.
async function enviarMensajeWhatsapp(telefono: string, texto: string): Promise<{ ok: boolean; error?: string }> {
  if (!WHATSAPP_TOKEN || !PHONE_NUMBER_ID) return { ok: false, error: 'WhatsApp todavía no está conectado (faltan WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID).' };
  const resp = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to: telefono, type: 'text', text: { body: texto } }),
  });
  if (!resp.ok) {
    const detalle = await resp.text().catch(() => '');
    console.error('Error de la API de WhatsApp:', resp.status, detalle);
    return { ok: false, error: `WhatsApp rechazó el envío (${resp.status}).` };
  }
  return { ok: true };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });

  // 1. Handshake de verificación: Meta lo llama una sola vez, al configurar la URL del webhook.
  if (req.method === 'GET') {
    const url = new URL(req.url);
    const modo = url.searchParams.get('hub.mode');
    const token = url.searchParams.get('hub.verify_token');
    const challenge = url.searchParams.get('hub.challenge');
    if (modo === 'subscribe' && VERIFY_TOKEN && token === VERIFY_TOKEN) {
      return new Response(challenge || '', { status: 200 });
    }
    return new Response('Token de verificación inválido.', { status: 403 });
  }

  if (req.method !== 'POST') return jsonResponse({ error: 'Método no permitido.' }, 405);

  const cuerpoCrudo = await req.text();
  let cuerpo: any;
  try { cuerpo = JSON.parse(cuerpoCrudo); } catch { return jsonResponse({ error: 'JSON inválido.' }, 400); }

  // 2. Mensaje entrante de Meta: se distingue porque trae la forma fija de su webhook ("entry"),
  // y Meta nunca manda nuestro Authorization de Supabase.
  if (cuerpo && cuerpo.object === 'whatsapp_business_account' && Array.isArray(cuerpo.entry)) {
    if (!(await firmaValida(cuerpoCrudo, req.headers.get('x-hub-signature-256')))) {
      return jsonResponse({ error: 'Firma inválida.' }, 401);
    }
    for (const entrada of cuerpo.entry) {
      for (const cambio of entrada.changes || []) {
        const valor = cambio.value || {};
        const perfilPorTelefono = new Map((valor.contacts || []).map((c: any) => [c.wa_id, c.profile?.name]));
        for (const msg of valor.messages || []) {
          const texto = extraerTexto(msg);
          await guardarMensajeEntrante(msg.from, perfilPorTelefono.get(msg.from), texto, msg.id);
        }
        // valor.statuses trae acuses de entrega/lectura de mensajes que NOSOTROS mandamos — no
        // son mensajes nuevos de un cliente, así que no se guardan (solo los ignoramos).
      }
    }
    // Meta reintenta la entrega si no respondemos 200 rápido — siempre se le contesta OK aquí,
    // incluso si algo salió mal guardando (ya quedó en los logs), para no generarle una tormenta
    // de reintentos del mismo mensaje.
    return jsonResponse({ ok: true });
  }

  // 3. Acción desde la app (alguien del equipo, con sesión, pide mandar una respuesta): esto sí
  // necesita autenticación — igual que admin-usuarios, se verifica la sesión y el permiso antes
  // de gastar el token de WhatsApp en nada.
  const authHeader = req.headers.get('Authorization') || '';
  if (!authHeader) return jsonResponse({ error: 'No autenticado.' }, 401);
  const clienteLlamante = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: authHeader } } });
  const { data: { user }, error: errUser } = await clienteLlamante.auth.getUser();
  if (errUser || !user) return jsonResponse({ error: 'No autenticado.' }, 401);

  const { data: perfil, error: errPerfil } = await admin.from('perfiles').select('rol, paginas_permitidas').eq('id', user.id).maybeSingle();
  if (errPerfil) return jsonResponse({ error: 'No se pudo verificar el permiso: ' + errPerfil.message }, 500);
  const tieneAcceso = perfil?.rol === 'admin' || (perfil?.paginas_permitidas || []).includes('solicitudes');
  if (!tieneAcceso) return jsonResponse({ error: 'No tienes acceso a Solicitudes.' }, 403);

  if (cuerpo.accion !== 'enviar') return jsonResponse({ error: 'Acción no reconocida.' }, 400);
  const telefono = String(cuerpo.telefono || '').trim();
  const texto = String(cuerpo.texto || '').trim();
  if (!telefono || !texto) return jsonResponse({ error: 'Faltan teléfono o texto.' }, 400);

  const resultado = await enviarMensajeWhatsapp(telefono, texto);
  if (!resultado.ok) return jsonResponse({ error: resultado.error }, 502);

  await admin.from('whatsapp_mensajes').insert({ telefono, direccion: 'saliente', texto, enviado_por: user.id });
  await admin.from('whatsapp_conversaciones').update({ ultimo_mensaje_en: new Date().toISOString(), ultimo_mensaje_texto: texto }).eq('telefono', telefono);

  return jsonResponse({ ok: true });
});
