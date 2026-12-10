// Puente entre WhatsApp Business (API de Meta) y la app, con un bot de IA (Opción A, dic 2026).
//
// Tres usos distintos comparten esta función, distinguidos por quién llama:
// 1. Meta llama aquí directo (sin sesión de Supabase) cuando alguien le escribe al número de
//    WhatsApp del negocio: GET para el "handshake" de verificación al configurar el webhook,
//    POST con el mensaje para guardarlo y, si la conversación está en modo automático, dejar que
//    el bot conteste.
// 2. La app (solicitudes.html, con la sesión de quien esté conectado) llama aquí con
//    Authorization para pedir que se MANDE una respuesta por WhatsApp, o para tomar/soltar el
//    control de una conversación.
//
// Diseño del bot (a petición del usuario, dic 2026, "opción A"): contesta preguntas con datos
// reales de Ajustes y puede ir juntando los datos de una reserva, pero NUNCA la confirma por su
// cuenta — eso siempre lo hace una persona desde Solicitudes. El bot se aparta solo (pasa la
// conversación a modo manual) en cuanto detecta que no puede resolver algo con confianza, y el
// equipo también puede tomar el control manualmente en cualquier momento.
import { createClient } from 'npm:@supabase/supabase-js@2';
import Anthropic from 'npm:@anthropic-ai/sdk';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
// Los secretos de WhatsApp e IA se configuran aparte (ver checklist para el usuario); mientras no
// estén puestos, lo que dependa de ellos avisa con un error claro en vez de tronar.
const VERIFY_TOKEN = Deno.env.get('WHATSAPP_VERIFY_TOKEN');
const WHATSAPP_TOKEN = Deno.env.get('WHATSAPP_TOKEN');
const PHONE_NUMBER_ID = Deno.env.get('WHATSAPP_PHONE_NUMBER_ID');
const APP_SECRET = Deno.env.get('WHATSAPP_APP_SECRET');
const ANTHROPIC_API_KEY = Deno.env.get('ANTHROPIC_API_KEY');
const GRAPH_VERSION = 'v21.0';
const MODELO_IA = 'claude-haiku-5-5';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS_HEADERS } });
}

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
const anthropic = ANTHROPIC_API_KEY ? new Anthropic({ apiKey: ANTHROPIC_API_KEY }) : null;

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

// Si el mensaje es la respuesta a uno de los botones que manda el bot, regresa su id fijo
// (ej. "menu_precios"); si no, null — es texto libre o cualquier otra cosa.
function extraerIdBoton(msg: any): string | null {
  return msg.type === 'interactive' && msg.interactive?.type === 'button_reply' ? msg.interactive.button_reply.id : null;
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

// --- Envío de mensajes de WhatsApp (texto y botones) ------------------------------------------

// Llama a la API de WhatsApp (Graph API de Meta) para mandar un mensaje de texto. El token y el
// id del número de teléfono son secretos del lado del servidor, nunca se exponen al navegador.
async function enviarMensajeWhatsapp(telefono: string, texto: string): Promise<{ ok: boolean; error?: string }> {
  return llamarGraphMensajes(telefono, { messaging_product: 'whatsapp', to: telefono, type: 'text', text: { body: texto } });
}

// Manda hasta 3 botones de respuesta rápida (menú principal del bot). WhatsApp limita el título
// de cada botón a 20 caracteres y permite máximo 3 botones por mensaje.
async function enviarBotonesWhatsapp(telefono: string, texto: string, botones: { id: string; title: string }[]): Promise<{ ok: boolean; error?: string }> {
  return llamarGraphMensajes(telefono, {
    messaging_product: 'whatsapp', to: telefono, type: 'interactive',
    interactive: {
      type: 'button', body: { text: texto },
      action: { buttons: botones.map(b => ({ type: 'reply', reply: { id: b.id, title: b.title } })) },
    },
  });
}

async function llamarGraphMensajes(telefono: string, cuerpo: Record<string, unknown>): Promise<{ ok: boolean; error?: string }> {
  if (!WHATSAPP_TOKEN || !PHONE_NUMBER_ID) return { ok: false, error: 'WhatsApp todavía no está conectado (faltan WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID).' };
  const resp = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cuerpo),
  });
  if (!resp.ok) {
    const detalle = await resp.text().catch(() => '');
    console.error('Error de la API de WhatsApp:', resp.status, detalle);
    return { ok: false, error: `WhatsApp rechazó el envío (${resp.status}).` };
  }
  return { ok: true };
}

// --- Bot de IA ----------------------------------------------------------------------------

const BOTONES_MENU_PRINCIPAL = [
  { id: 'menu_precios', title: 'Precios y info' },
  { id: 'menu_reservar', title: 'Hacer una reserva' },
  { id: 'menu_humano', title: 'Hablar con alguien' },
];

// Trae las tarifas y reglas de negocio vigentes (Ajustes) para que el bot nunca invente precios.
async function obtenerContextoNegocio(): Promise<string> {
  const { data: tarifas } = await admin.from('tarifas').select('clave, nombre, valor, descripcion');
  if (!tarifas || tarifas.length === 0) return 'No hay tarifas configuradas todavía.';
  return tarifas.map((t: any) => `- ${t.nombre} (${t.clave}): ${t.valor}. ${t.descripcion || ''}`.trim()).join('\n');
}

function construirSystemPrompt(contextoNegocio: string): string {
  return `Eres el asistente de WhatsApp de DogsOut Hotel, un hotel para perros. Respondes en español, de forma breve, cálida y profesional (estilo WhatsApp: mensajes cortos, sin markdown).

Datos reales del negocio (tarifas y reglas vigentes — nunca inventes precios ni reglas distintas a estas):
${contextoNegocio}

Tu trabajo:
1. Contestar preguntas del cliente sobre precios, transporte y cómo funciona el servicio, usando SOLO los datos de arriba.
2. Ayudar a juntar los datos de una posible reserva (fechas de entrada/salida, cuántos perros, si necesita transporte, nombre del cliente) cuando el cliente quiera reservar.
3. NUNCA confirmas una reserva ni prometes un lugar disponible — eso siempre lo decide una persona del equipo. Como mucho dices que vas a pasar la solicitud para que la confirmen.
4. Si el cliente pide hablar con una persona, si preguntas algo que no sabes con los datos de arriba, si hay una queja, una urgencia, o cualquier cosa delicada o fuera de lo común, marca necesita_humano en true y no intentes resolverlo tú.
5. Si ya tienes fechas y número de perros razonablemente claros, dilo en tu mensaje y marca necesita_humano en true para que una persona confirme — no sigas la conversación tú solo una vez que tengas lo esencial.

Siempre respondes usando la herramienta responder_cliente, nunca con texto suelto.`;
}

const HERRAMIENTA_RESPONDER = {
  name: 'responder_cliente',
  description: 'Da la respuesta para el cliente de WhatsApp y el estado de la solicitud.',
  strict: true,
  input_schema: {
    type: 'object' as const,
    properties: {
      mensaje: { type: 'string', description: 'Texto a mandar al cliente por WhatsApp. Breve, en español, sin markdown.' },
      datos_reserva: {
        type: 'object',
        description: 'Datos de la posible reserva que se sepan hasta ahora (deja en null lo que no se sepa).',
        properties: {
          fecha_entrada: { type: ['string', 'null'], description: 'Fecha de entrada que mencionó el cliente, como texto libre (ej. "15 de diciembre").' },
          fecha_salida: { type: ['string', 'null'], description: 'Fecha de salida que mencionó el cliente, como texto libre.' },
          numero_perros: { type: ['integer', 'null'] },
          necesita_transporte: { type: ['boolean', 'null'] },
          nombre_cliente: { type: ['string', 'null'] },
          notas: { type: ['string', 'null'], description: 'Cualquier otro detalle relevante (raza, alergias, preferencias, etc.).' },
        },
        required: ['fecha_entrada', 'fecha_salida', 'numero_perros', 'necesita_transporte', 'nombre_cliente', 'notas'],
        additionalProperties: false,
      },
      necesita_humano: { type: 'boolean', description: 'true si una persona del equipo debe tomar el control de esta conversación ahora.' },
      motivo_escalar: { type: ['string', 'null'], description: 'Si necesita_humano es true, una nota corta interna (no se manda al cliente) de por qué.' },
    },
    required: ['mensaje', 'datos_reserva', 'necesita_humano', 'motivo_escalar'],
    additionalProperties: false,
  },
};

type RespuestaBot = {
  mensaje: string;
  datos_reserva: Record<string, unknown>;
  necesita_humano: boolean;
  motivo_escalar: string | null;
};

// Llama a Claude con el historial reciente de la conversación y le pide decidir qué contestar.
// Si la IA falla por cualquier motivo (sin crédito, red, etc.), se escala a humano en vez de
// dejar al cliente sin respuesta o tronar la función.
async function pedirRespuestaIA(historial: { direccion: string; texto: string }[], estadoBotPrevio: Record<string, unknown>): Promise<RespuestaBot> {
  if (!anthropic) {
    return { mensaje: '', datos_reserva: {}, necesita_humano: true, motivo_escalar: 'ANTHROPIC_API_KEY no configurada.' };
  }
  try {
    const contextoNegocio = await obtenerContextoNegocio();
    const mensajes: Anthropic.MessageParam[] = historial.map(m => ({
      role: m.direccion === 'entrante' ? 'user' : 'assistant',
      content: m.texto,
    }));
    if (Object.keys(estadoBotPrevio || {}).length > 0) {
      mensajes.push({ role: 'user', content: `[Nota interna, no visible para el cliente: datos de la reserva ya juntados hasta ahora: ${JSON.stringify(estadoBotPrevio)}]` });
    }
    const respuesta = await anthropic.messages.create({
      model: MODELO_IA,
      max_tokens: 1024,
      output_config: { effort: 'low' },
      system: construirSystemPrompt(contextoNegocio),
      tools: [HERRAMIENTA_RESPONDER as Anthropic.Tool],
      messages: mensajes,
    });
    const bloqueHerramienta = respuesta.content.find((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use' && b.name === 'responder_cliente');
    if (bloqueHerramienta) {
      const entrada = bloqueHerramienta.input as RespuestaBot;
      return {
        mensaje: entrada.mensaje || '',
        datos_reserva: entrada.datos_reserva || {},
        necesita_humano: !!entrada.necesita_humano,
        motivo_escalar: entrada.motivo_escalar || null,
      };
    }
    // La IA no usó la herramienta (no debería pasar, pero por si acaso no se deja sin respuesta).
    const bloqueTexto = respuesta.content.find((b): b is Anthropic.TextBlock => b.type === 'text');
    return { mensaje: bloqueTexto?.text || 'Gracias por tu mensaje, en un momento te contestamos.', datos_reserva: {}, necesita_humano: true, motivo_escalar: 'Respuesta de la IA sin formato esperado.' };
  } catch (err) {
    console.error('Error llamando a la IA:', err);
    return { mensaje: '', datos_reserva: {}, necesita_humano: true, motivo_escalar: 'Error llamando a la IA: ' + String(err) };
  }
}

// Junta lo nuevo que extrajo la IA con lo que ya se sabía, sin perder datos que el cliente ya
// había dado antes y que esta vuelta no volvió a mencionar.
function combinarDatosReserva(previo: Record<string, unknown>, nuevo: Record<string, unknown>): Record<string, unknown> {
  const combinado = { ...(previo || {}) };
  for (const [clave, valor] of Object.entries(nuevo || {})) {
    if (valor !== null && valor !== undefined) combinado[clave] = valor;
  }
  return combinado;
}

// Pone la conversación en modo manual y marca que necesita revisión de una persona.
async function escalarAHumano(telefono: string) {
  await admin.from('whatsapp_conversaciones').update({ modo: 'manual', necesita_revision: true }).eq('telefono', telefono);
}

async function enviarYGuardar(telefono: string, texto: string) {
  const envio = await enviarMensajeWhatsapp(telefono, texto);
  if (envio.ok) {
    await admin.from('whatsapp_mensajes').insert({ telefono, direccion: 'saliente', texto });
    await admin.from('whatsapp_conversaciones').update({ ultimo_mensaje_en: new Date().toISOString(), ultimo_mensaje_texto: texto }).eq('telefono', telefono);
  }
  return envio;
}

// Atiende la respuesta a uno de los 3 botones del menú principal sin gastar una llamada a la IA
// (son casos fijos y muy comunes: ahorra costo y es instantáneo).
async function atenderBotonMenu(telefono: string, idBoton: string) {
  if (idBoton === 'menu_precios') {
    const contexto = await obtenerContextoNegocio();
    const base = contexto.match(/Precio por noche \(1er perro\)[^:]*:\s*(\d+)/)?.[1];
    const adicional = contexto.match(/Precio por noche \(perro adicional\)[^:]*:\s*(\d+)/)?.[1];
    const transporte = contexto.match(/Costo de transporte \(por tramo\)[^:]*:\s*(\d+)/)?.[1];
    const texto = `Nuestros precios:\n` +
      `• $${base || '—'} por noche (1er perro)\n` +
      `• $${adicional || '—'} por noche por cada perro adicional\n` +
      `• Transporte: $${transporte || '—'} por tramo (ida o vuelta)\n\n` +
      `¿Te gustaría hacer una reserva?`;
    await enviarYGuardar(telefono, texto);
    return;
  }
  if (idBoton === 'menu_reservar') {
    await admin.from('whatsapp_conversaciones').update({ estado_bot: { flujo: 'reservando' } }).eq('telefono', telefono);
    await enviarYGuardar(telefono, '¡Perfecto! Cuéntame: ¿qué fechas de entrada y salida, cuántos perros, y necesitas que pasemos por tu perro (transporte)?');
    return;
  }
  if (idBoton === 'menu_humano') {
    await escalarAHumano(telefono);
    await enviarYGuardar(telefono, 'Claro, en un momento alguien del equipo te atiende por aquí mismo. 🐾');
    return;
  }
}

// --- Guardado de mensajes entrantes -----------------------------------------------------------

// Guarda un mensaje entrante y actualiza (o crea) la conversación de ese teléfono. La primera vez
// que escribe un número se manda el saludo + menú de botones; de ahí en adelante, si la
// conversación está en modo automático, el bot responde (por botón o con IA para texto libre).
async function guardarMensajeEntrante(telefono: string, nombreWhatsapp: string | undefined, texto: string, waMessageId: string, idBoton: string | null) {
  const { data: existente } = await admin.from('whatsapp_conversaciones').select('telefono, modo, estado_bot').eq('telefono', telefono).maybeSingle();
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

  if (esPrimeraVez) {
    const saludo = '¡Hola! 🐾 Gracias por escribirle a DogsOut Hotel. ¿En qué te podemos ayudar?';
    const envio = await enviarBotonesWhatsapp(telefono, saludo, BOTONES_MENU_PRINCIPAL);
    if (envio.ok) await admin.from('whatsapp_mensajes').insert({ telefono, direccion: 'saliente', texto: saludo });
    return;
  }

  const modo = existente?.modo || 'automatico';
  if (modo !== 'automatico') return; // en modo manual, el bot no contesta — lo ve una persona en Solicitudes.

  if (idBoton && ['menu_precios', 'menu_reservar', 'menu_humano'].includes(idBoton)) {
    await atenderBotonMenu(telefono, idBoton);
    return;
  }

  const { data: historialCrudo } = await admin.from('whatsapp_mensajes')
    .select('direccion, texto').eq('telefono', telefono).order('creado_en', { ascending: false }).limit(12);
  const historial = (historialCrudo || []).slice().reverse();
  const estadoBotPrevio = (existente?.estado_bot as Record<string, unknown>) || {};

  const respuesta = await pedirRespuestaIA(historial, estadoBotPrevio.datos_reserva as Record<string, unknown> || {});
  const estadoNuevo = { ...estadoBotPrevio, datos_reserva: combinarDatosReserva(estadoBotPrevio.datos_reserva as Record<string, unknown> || {}, respuesta.datos_reserva) };
  await admin.from('whatsapp_conversaciones').update({ estado_bot: estadoNuevo }).eq('telefono', telefono);

  if (respuesta.mensaje) await enviarYGuardar(telefono, respuesta.mensaje);
  if (respuesta.necesita_humano) await escalarAHumano(telefono);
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
          const idBoton = extraerIdBoton(msg);
          await guardarMensajeEntrante(msg.from, perfilPorTelefono.get(msg.from), texto, msg.id, idBoton);
        }
        // valor.statuses trae acuses de entrega/lectura de mensajes que NOSOTROS mandamos — no
        // son mensajes nuevos de un cliente, así que no se guardan (solo los ignoramos).
      }
    }
    // Meta reintenta la entrega si no respondemos 200 rápido — siempre se le contesta OK aquí,
    // incluso si algo salió mal guardando o contestando (ya quedó en los logs), para no generarle
    // una tormenta de reintentos del mismo mensaje.
    return jsonResponse({ ok: true });
  }

  // 3. Acción desde la app (alguien del equipo, con sesión, pide mandar una respuesta o
  // tomar/soltar el control de una conversación): esto sí necesita autenticación — igual que
  // admin-usuarios, se verifica la sesión y el permiso antes de gastar nada.
  const authHeader = req.headers.get('Authorization') || '';
  if (!authHeader) return jsonResponse({ error: 'No autenticado.' }, 401);
  const clienteLlamante = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: authHeader } } });
  const { data: { user }, error: errUser } = await clienteLlamante.auth.getUser();
  if (errUser || !user) return jsonResponse({ error: 'No autenticado.' }, 401);

  const { data: perfil, error: errPerfil } = await admin.from('perfiles').select('rol, paginas_permitidas').eq('id', user.id).maybeSingle();
  if (errPerfil) return jsonResponse({ error: 'No se pudo verificar el permiso: ' + errPerfil.message }, 500);
  const tieneAcceso = perfil?.rol === 'admin' || (perfil?.paginas_permitidas || []).includes('solicitudes');
  if (!tieneAcceso) return jsonResponse({ error: 'No tienes acceso a Solicitudes.' }, 403);

  if (cuerpo.accion === 'enviar') {
    const telefono = String(cuerpo.telefono || '').trim();
    const texto = String(cuerpo.texto || '').trim();
    if (!telefono || !texto) return jsonResponse({ error: 'Faltan teléfono o texto.' }, 400);

    const resultado = await enviarMensajeWhatsapp(telefono, texto);
    if (!resultado.ok) return jsonResponse({ error: resultado.error }, 502);

    await admin.from('whatsapp_mensajes').insert({ telefono, direccion: 'saliente', texto, enviado_por: user.id });
    await admin.from('whatsapp_conversaciones').update({ ultimo_mensaje_en: new Date().toISOString(), ultimo_mensaje_texto: texto }).eq('telefono', telefono);
    return jsonResponse({ ok: true });
  }

  if (cuerpo.accion === 'cambiar_modo') {
    const telefono = String(cuerpo.telefono || '').trim();
    const nuevoModo = cuerpo.modo === 'manual' ? 'manual' : 'automatico';
    if (!telefono) return jsonResponse({ error: 'Falta teléfono.' }, 400);
    const actualizacion: Record<string, unknown> = { modo: nuevoModo };
    if (nuevoModo === 'automatico') actualizacion.necesita_revision = false; // al regresarla a automático, ya no necesita revisión pendiente.
    const { error: errModo } = await admin.from('whatsapp_conversaciones').update(actualizacion).eq('telefono', telefono);
    if (errModo) return jsonResponse({ error: errModo.message }, 500);
    return jsonResponse({ ok: true });
  }

  return jsonResponse({ error: 'Acción no reconocida.' }, 400);
});
