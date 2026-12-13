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

// Rareza conocida de la Graph API con números de México: los mensajes ENTRANTES traen el wa_id
// con un "1" extra después del 52 (ej. "5218120360445"), pero para ENVIAR hay que quitarlo (ej.
// "528120360445") o la API responde "Recipient phone number not in allowed list" aunque el número
// sí esté autorizado. Confirmado en vivo (dic 2026) comparando contra el número tal como lo
// muestra el propio dashboard de Meta. En la base de datos siempre se usa el wa_id tal cual llega
// (con el "1"), para que coincida con lo que manda Meta — este ajuste es solo para el envío.
function telefonoParaEnviar(telefono: string): string {
  return telefono.startsWith('521') && telefono.length === 13 ? '52' + telefono.slice(3) : telefono;
}

// Llama a la API de WhatsApp (Graph API de Meta) para mandar un mensaje de texto. El token y el
// id del número de teléfono son secretos del lado del servidor, nunca se exponen al navegador.
async function enviarMensajeWhatsapp(telefono: string, texto: string): Promise<{ ok: boolean; error?: string }> {
  return llamarGraphMensajes(telefono, { messaging_product: 'whatsapp', to: telefonoParaEnviar(telefono), type: 'text', text: { body: texto } });
}

// Manda hasta 3 botones de respuesta rápida (menú principal del bot). WhatsApp limita el título
// de cada botón a 20 caracteres y permite máximo 3 botones por mensaje.
async function enviarBotonesWhatsapp(telefono: string, texto: string, botones: { id: string; title: string }[]): Promise<{ ok: boolean; error?: string }> {
  return llamarGraphMensajes(telefono, {
    messaging_product: 'whatsapp', to: telefonoParaEnviar(telefono), type: 'interactive',
    interactive: {
      type: 'button', body: { text: texto },
      action: { buttons: botones.map(b => ({ type: 'reply', reply: { id: b.id, title: b.title } })) },
    },
  });
}

async function llamarGraphMensajes(telefono: string, cuerpo: Record<string, unknown>): Promise<{ ok: boolean; error?: string }> {
  if (!WHATSAPP_TOKEN || !PHONE_NUMBER_ID) return { ok: false, error: 'WhatsApp todavía no está conectado (faltan WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID).' };
  try {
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
  } catch (e) {
    // Un fallo de red real (no solo una respuesta con error) también debe tratarse como fallo de
    // envío, nunca dejar que se propague y tumbe a quien llamó (que podría estar a mitad de
    // escalar a humano o de registrar el error).
    console.error('Error de red llamando a la API de WhatsApp:', e);
    return { ok: false, error: 'No se pudo conectar con WhatsApp: ' + String(e) };
  }
}

// --- Bot de IA ----------------------------------------------------------------------------

const BOTONES_MENU_PRINCIPAL = [
  { id: 'menu_precios', title: 'Precios y info' },
  { id: 'menu_reservar', title: 'Hacer una reserva' },
  { id: 'menu_humano', title: 'Hablar con alguien' },
];

// Texto por si la tabla configuracion_bot no tiene todavía la fila 'info_negocio' (no debería
// pasar en producción, ya que la migración la siembra, pero evita que el bot se quede sin nada
// que decir si alguien la borra por accidente).
const INFO_NEGOCIO_RESPALDO = 'No hay información del negocio configurada todavía (ve a Ajustes → Bot de WhatsApp).';

// Trae las tarifas vigentes (Ajustes) como mapa clave→valor, para que el bot nunca invente
// precios y siempre use los números reales configurados en la app.
async function obtenerTarifas(): Promise<Record<string, string>> {
  const { data: tarifas } = await admin.from('tarifas').select('clave, valor');
  return Object.fromEntries((tarifas || []).map((t: any) => [t.clave, String(t.valor)]));
}

// Trae un valor de configuracion_bot por su clave (null si no existe o está vacío).
async function obtenerConfigBot(clave: string): Promise<string | null> {
  const { data } = await admin.from('configuracion_bot').select('valor').eq('clave', clave).maybeSingle();
  return data?.valor?.trim() || null;
}

// Trae los números configurados en Ajustes → Bot de WhatsApp para avisos (hasta 3, separados por
// coma) — se usan tanto para fallas del bot como para cuando una conversación necesita que una
// persona la atienda.
async function obtenerNumerosAlerta(): Promise<string[]> {
  const crudo = await obtenerConfigBot('numero_alertas');
  return (crudo || '').split(',').map((n) => n.trim()).filter((n) => !!n).slice(0, 3);
}

// Trae el texto de información del negocio (ubicación, qué incluye, transporte, anticipo, etc.)
// desde Ajustes → Bot de WhatsApp, en vez de tenerlo fijo en el código — así el equipo lo puede
// editar sin necesitar un despliegue.
async function obtenerInfoNegocio(): Promise<string> {
  return (await obtenerConfigBot('info_negocio')) || INFO_NEGOCIO_RESPALDO;
}

// Busca si el número que escribe ya es cliente registrado (tabla telefonos, la misma que usa
// Reservas), para saludarlo por su nombre y pasarle a la IA sus perros ya guardados — así no se
// los vuelve a preguntar si ya se sabían de antes (ej. reservas hechas por teléfono o en persona,
// no solo por WhatsApp). telefonos.telefono se guarda como "+52 8111234567" y el wa_id de Meta
// llega como "5218111234567" (con un "1" extra en México) — primero se busca una coincidencia
// exacta del número completo, y solo si no hay ninguna se cae al respaldo de comparar los
// últimos 10 dígitos (el número local), y solo cuando ese respaldo da un único resultado.
async function buscarClienteExistente(telefono: string): Promise<{ nombre: string; perros: Record<string, unknown>[] } | null> {
  const soloDigitos = telefono.replace(/\D/g, '');
  if (soloDigitos.length < 8) return null;
  const { data: tels } = await admin.from('telefonos').select('cliente_id, telefono');
  // Primero se busca una coincidencia EXACTA del número completo (con código de país), comparando
  // solo dígitos para no depender del formato exacto ("+52 8111234567" vs "528111234567").
  let clienteId: string | null = (tels || []).find((t) => t.telefono.replace(/\D/g, '') === soloDigitos)?.cliente_id || null;
  if (!clienteId) {
    // Sin coincidencia exacta (ej. el "1" extra que Meta agrega a los números de México, ver
    // comentario arriba), se cae al respaldo de comparar solo los últimos 10 dígitos — pero SOLO
    // si hay exactamente un cliente con esos 10 dígitos al final. Antes se tomaba el primero que
    // apareciera sin fijarse si había más de uno, lo que podía confundir a dos clientes de países
    // distintos (ej. México y España) que coincidieran en esos 10 dígitos por pura casualidad,
    // saludando o atribuyendo una reserva al cliente equivocado.
    const ultimosDiez = soloDigitos.slice(-10);
    if (ultimosDiez.length === 10) {
      const coincidencias = (tels || []).filter((t) => t.telefono.replace(/\D/g, '').endsWith(ultimosDiez));
      if (coincidencias.length === 1) clienteId = coincidencias[0].cliente_id;
    }
  }
  if (!clienteId) return null;
  const { data: cliente } = await admin.from('clientes').select('nombre').eq('id', clienteId).maybeSingle();
  if (!cliente?.nombre) return null;
  const { data: mascotas } = await admin.from('mascotas').select('nombre, sexo, raza, esterilizado, temperamento').eq('cliente_id', clienteId);
  const perros = (mascotas || []).filter((m) => !!m.nombre).map((m) => ({
    nombre: m.nombre,
    sexo: m.sexo || null,
    raza: m.raza || null,
    edad: null,
    esterilizado: m.esterilizado ?? null,
    descripcion_fisica: null,
    caracter: Array.isArray(m.temperamento) && m.temperamento.length > 0 ? m.temperamento.join(', ') : null,
  }));
  return { nombre: cliente.nombre, perros };
}

// --- Alertas de fallo del bot --------------------------------------------------------------

// No se avisa dos veces del mismo tipo de fallo en esta ventana de tiempo — si algo como el
// WHATSAPP_TOKEN expira, cada mensaje de cliente que llegue mientras nadie lo arregla fallaría
// igual, y no tiene caso llenar bot_errores ni mandar un WhatsApp de aviso por cada uno.
const VENTANA_SIN_REPETIR_ALERTA_MIN = 30;

// Registra un fallo del bot (la IA no contestó, o no se pudo mandar un mensaje a WhatsApp) y, si
// no se avisó ya de lo mismo recientemente, intenta avisar por WhatsApp al número de Ajustes →
// Bot de WhatsApp. El registro en bot_errores SIEMPRE se guarda (para que se vea en el banner de
// Solicitudes), aunque no se repita el aviso de WhatsApp — si no, un segundo cliente afectado por
// el mismo tipo de fallo (ej. otro mensaje que no se pudo mandar) dentro de la misma ventana
// quedaría sin ningún rastro, como si nunca hubiera pasado. Todo esto es "best effort": si algo
// aquí falla, solo se deja en el log — nunca debe tumbar la respuesta real al cliente.
async function registrarError(tipo: 'ia' | 'envio', detalle: string, telefono?: string) {
  try {
    const desde = new Date(Date.now() - VENTANA_SIN_REPETIR_ALERTA_MIN * 60 * 1000).toISOString();
    const { data: reciente } = await admin.from('bot_errores').select('id').eq('tipo', tipo).eq('revisado', false).gte('creado_en', desde).limit(1).maybeSingle();

    await admin.from('bot_errores').insert({ tipo, detalle, telefono: telefono || null });
    if (reciente) return; // ya se avisó por WhatsApp de este mismo tipo de fallo hace poco, no se repite el aviso.

    const numeros = await obtenerNumerosAlerta();
    const etiqueta = tipo === 'ia' ? 'la IA no contestó' : 'no se pudo mandar un mensaje de WhatsApp';
    for (const numero of numeros) {
      await enviarMensajeWhatsapp(numero, `⚠️ Bot de WhatsApp — ${etiqueta}.\n${detalle}`.slice(0, 1000));
    }
  } catch (e) {
    console.error('No se pudo registrar/avisar un error del bot:', e);
  }
}

function construirSystemPrompt(tarifas: Record<string, string>, infoNegocio: string): string {
  const tarifasTexto = Object.keys(tarifas).length > 0
    ? `- Precio por noche (1er perro): $${tarifas.precio_noche_base ?? '—'}\n- Precio por noche (perro adicional): $${tarifas.precio_noche_adicional ?? '—'}\n- Transporte (por tramo, ida o vuelta): $${tarifas.costo_transporte_tramo ?? '—'}`
    : 'No hay tarifas configuradas todavía.';
  return `Eres el asistente de WhatsApp de DogsOut Hotel, un hotel para perros. Respondes en español, de forma breve, cálida y profesional (estilo WhatsApp: mensajes cortos, sin markdown).

Precios vigentes (nunca inventes precios distintos a estos):
${tarifasTexto}

Información del negocio (tal cual, no inventes datos distintos a estos):
${infoNegocio}

Tu trabajo:
1. Contestar preguntas del cliente sobre precios, ubicación, qué incluye, qué se necesita llevar, transporte y la política de anticipo, usando SOLO los datos de arriba.
2. Ayudar a juntar los datos de una posible reserva cuando el cliente quiera reservar: fechas de entrada/salida, cuántos perros, si necesita transporte, nombre del dueño, y — si la conversación ya va avanzada — los datos de cada perro (nombre, sexo, raza, edad, esterilizado, descripción física, carácter).
3. NUNCA confirmas una reserva ni prometes un lugar disponible — eso siempre lo decide una persona del equipo. Como mucho dices que vas a pasar la solicitud para que la confirmen.
4. Si el cliente pregunta algo puntual que NO sabes con los datos de arriba (ej. una frecuencia, un detalle que no está escrito), dilo con honestidad — nunca inventes — y dile que le preguntas al equipo; pon un resumen corto de esa pregunta en "pregunta_sin_resolver". Esto NO es necesita_humano: sigue ayudando con el resto de la conversación con total normalidad (otras preguntas, juntar los datos de la reserva, etc.) — no te quedes callado ni dejes de contestar lo demás solo porque una cosa puntual no la sabías.
IMPORTANTE: "pregunta_sin_resolver" es la ÚNICA forma en que el equipo se entera de que quedó algo pendiente por contestar — si en tus "mensajes" le dices al cliente, con cualquier frase, que vas a preguntarle algo al equipo, que no tienes esa información, o que te confirman después, SIEMPRE tienes que llenar "pregunta_sin_resolver" con esa misma pregunta en la misma respuesta. Nunca lo dejes en null si tu mensaje promete consultarlo — si no, nadie se entera y esa pregunta se pierde para siempre.
5. Resérvate necesita_humano en true solo para que una persona TOME el control de la conversación entera: el cliente pide hablar con una persona, hay una queja, una urgencia, o algo delicado o fuera de lo común. Ahí no intentes resolverlo tú.
6. Si ya tienes fechas y número de perros razonablemente claros, dilo en tu mensaje y marca necesita_humano en true para que una persona confirme — no sigas la conversación tú solo una vez que tengas lo esencial.

Cómo mandar tu respuesta (muy importante): en vez de un solo mensaje largo con todo junto, divide lo que vas a decir en VARIOS mensajes cortos, como mandaría una persona real por WhatsApp — uno o dos por idea (ej. un mensaje para el saludo/respuesta principal, otro para la siguiente pregunta o dato, otro para un dato suelto). Cada mensaje del arreglo debe ser corto, de 1 a 3 líneas. Si solo tienes una cosa breve que decir, un solo mensaje en el arreglo está bien. Usa emojis con naturalidad y variedad (🐾 🐶 😊 ✅ 📅 🚐 💰, etc.) para que se sienta amigable, sin exagerar ni poner uno en cada frase.

Casi SIEMPRE que preguntes algo de opción cerrada (sí/no, hembra/macho, esterilizado sí/no, con/sin transporte, etc.) úsalo en "pregunta_opciones" en vez de escribirlo como texto en "mensajes" — así el cliente solo toca un botón en vez de escribir. Esto aplica aunque también estés pidiendo otra cosa de texto libre al mismo tiempo: en ese caso, pide lo de texto libre en "mensajes" (ej. "¿me compartes tu nombre y el de cada perro?") y deja la pregunta cerrada (ej. "¿necesitas transporte?") para "pregunta_opciones", nunca repitas la misma pregunta en los dos lugares. Ejemplo: si te falta el nombre del cliente y si necesita transporte, en "mensajes" pregunta solo el nombre, y en "pregunta_opciones" pon {"texto": "¿Necesitas transporte?", "opciones": ["Sí", "No"]}. Resérvalo solo para preguntas de texto libre (un nombre, una fecha, una descripción) dentro de "mensajes".

Siempre respondes usando la herramienta responder_cliente, nunca con texto suelto.`;
}

const HERRAMIENTA_RESPONDER = {
  name: 'responder_cliente',
  description: 'Da la respuesta para el cliente de WhatsApp y el estado de la solicitud.',
  strict: true,
  input_schema: {
    type: 'object' as const,
    properties: {
      mensajes: {
        type: 'array',
        description: 'Uno o varios mensajes separados (máximo 6) para mandar al cliente por WhatsApp, en el orden en que se deben mandar. Cada uno corto (1-3 líneas), en español, sin markdown, como mensajes seguidos de una persona real, no un solo bloque largo.',
        items: { type: 'string' },
      },
      datos_reserva: {
        type: 'object',
        description: 'Datos de la posible reserva que se sepan hasta ahora (deja en null lo que no se sepa).',
        properties: {
          fecha_entrada: { type: ['string', 'null'], description: 'Fecha de entrada que mencionó el cliente, como texto libre (ej. "15 de diciembre").' },
          fecha_salida: { type: ['string', 'null'], description: 'Fecha de salida que mencionó el cliente, como texto libre.' },
          numero_perros: { type: ['integer', 'null'] },
          necesita_transporte: { type: ['boolean', 'null'] },
          nombre_cliente: { type: ['string', 'null'], description: 'Nombre del dueño.' },
          perros: {
            type: ['array', 'null'],
            description: 'Datos de cada perro que el cliente haya mencionado, uno por perro (deja en null lo que no se sepa de cada uno).',
            items: {
              type: 'object',
              properties: {
                nombre: { type: ['string', 'null'] },
                sexo: { type: ['string', 'null'] },
                raza: { type: ['string', 'null'] },
                edad: { type: ['string', 'null'] },
                esterilizado: { type: ['boolean', 'null'] },
                descripcion_fisica: { type: ['string', 'null'] },
                caracter: { type: ['string', 'null'], description: 'Cómo es con la gente y con otros perros.' },
              },
              required: ['nombre', 'sexo', 'raza', 'edad', 'esterilizado', 'descripcion_fisica', 'caracter'],
              additionalProperties: false,
            },
          },
          notas: { type: ['string', 'null'], description: 'Cualquier otro detalle relevante que no entre en los demás campos.' },
        },
        required: ['fecha_entrada', 'fecha_salida', 'numero_perros', 'necesita_transporte', 'nombre_cliente', 'perros', 'notas'],
        additionalProperties: false,
      },
      pregunta_opciones: {
        type: ['object', 'null'],
        description: 'Si tu última pregunta es corta y de opción cerrada (ej. sí/no, hembra/macho), ponla aquí para mandarla como botones en vez de texto — no la repitas en "mensajes". Deja null si no aplica (pregunta de texto libre, o no hay pregunta).',
        properties: {
          texto: { type: 'string', description: 'La pregunta, corta (se muestra arriba de los botones).' },
          opciones: { type: 'array', description: '2 o 3 opciones cortas (máximo ~20 caracteres cada una) para los botones.', items: { type: 'string' } },
        },
        required: ['texto', 'opciones'],
        additionalProperties: false,
      },
      necesita_humano: { type: 'boolean', description: 'true SOLO si una persona del equipo debe tomar el control de esta conversación completa ahora (no por una simple pregunta que no sabías).' },
      motivo_escalar: { type: ['string', 'null'], description: 'Si necesita_humano es true, una nota corta interna (no se manda al cliente) de por qué.' },
      pregunta_sin_resolver: { type: ['string', 'null'], description: 'Si el cliente preguntó algo puntual que no sabes con los datos de arriba, un resumen corto de esa pregunta (nota interna, no se manda al cliente) para avisarle al equipo — sin marcar necesita_humano ni dejar de ayudar con el resto. Deja null si no aplica.' },
    },
    required: ['mensajes', 'pregunta_opciones', 'datos_reserva', 'necesita_humano', 'motivo_escalar', 'pregunta_sin_resolver'],
    additionalProperties: false,
  },
};

type RespuestaBot = {
  mensajes: string[];
  pregunta_opciones: { texto: string; opciones: string[] } | null;
  datos_reserva: Record<string, unknown>;
  necesita_humano: boolean;
  motivo_escalar: string | null;
  pregunta_sin_resolver: string | null;
};

// Llama a Claude con el historial reciente de la conversación y le pide decidir qué contestar.
// Si la IA falla por cualquier motivo (sin crédito, red, etc.), se escala a humano en vez de
// dejar al cliente sin respuesta o tronar la función.
// Valida la pregunta con opciones que regresa la IA: 2 o 3 opciones no vacías, tituladas a máximo
// 20 caracteres (límite de WhatsApp para el texto de un botón). Si no cumple, se descarta (null)
// en vez de mandar botones rotos — la pregunta simplemente no se manda como botones esa vez.
function sanearPreguntaOpciones(po: { texto: string; opciones: string[] } | null | undefined): { texto: string; opciones: string[] } | null {
  if (!po || !po.texto?.trim()) return null;
  const opciones = (po.opciones || []).map((o) => o?.trim()).filter((o) => !!o).slice(0, 3);
  if (opciones.length < 2) return null;
  return { texto: po.texto.trim(), opciones: opciones.map((o) => (o.length > 20 ? o.slice(0, 19) + '…' : o)) };
}

async function pedirRespuestaIA(telefono: string, historial: { direccion: string; texto: string }[], estadoBotPrevio: Record<string, unknown>): Promise<RespuestaBot> {
  if (!anthropic) {
    await registrarError('ia', 'ANTHROPIC_API_KEY no configurada.', telefono);
    return { mensajes: [], pregunta_opciones: null, datos_reserva: {}, necesita_humano: true, motivo_escalar: 'ANTHROPIC_API_KEY no configurada.', pregunta_sin_resolver: null };
  }
  try {
    const [tarifas, infoNegocio] = await Promise.all([obtenerTarifas(), obtenerInfoNegocio()]);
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
      output_config: { effort: 'medium' },
      system: construirSystemPrompt(tarifas, infoNegocio),
      tools: [HERRAMIENTA_RESPONDER as Anthropic.Tool],
      messages: mensajes,
    });
    const bloqueHerramienta = respuesta.content.find((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use' && b.name === 'responder_cliente');
    if (bloqueHerramienta) {
      const entrada = bloqueHerramienta.input as RespuestaBot;
      const mensajesLimpios = (entrada.mensajes || []).filter((m) => !!m && m.trim() !== '').slice(0, 6);
      let preguntaSinResolver = entrada.pregunta_sin_resolver || null;
      // Red de seguridad: a veces la IA promete en el texto "le pregunto al equipo" pero no llena
      // pregunta_sin_resolver (el prompt se lo pide, pero no es 100% confiable) — en vez de perder
      // ese aviso en silencio, si el mensaje suena a que prometió consultar algo, se arma la nota
      // con la última pregunta del cliente. Mejor avisar de más que dejar algo sin que nadie se
      // entere.
      if (!preguntaSinResolver && !entrada.necesita_humano) {
        const prometioConsultar = mensajesLimpios.some((m) => /pregunto al equipo|le pregunto|no tengo esa informaci[oó]n|te confirmo|consulto con el equipo|lo averiguo|no tengo confirmad[oa]/i.test(m));
        if (prometioConsultar) {
          const ultimoMensajeCliente = historial.filter((h) => h.direccion === 'entrante').slice(-1)[0]?.texto;
          preguntaSinResolver = ultimoMensajeCliente || 'El bot dijo que iba a consultar algo con el equipo, pero no se guardó la pregunta exacta.';
        }
      }
      return {
        mensajes: mensajesLimpios,
        pregunta_opciones: sanearPreguntaOpciones(entrada.pregunta_opciones),
        datos_reserva: entrada.datos_reserva || {},
        necesita_humano: !!entrada.necesita_humano,
        motivo_escalar: entrada.motivo_escalar || null,
        pregunta_sin_resolver: preguntaSinResolver,
      };
    }
    // La IA no usó la herramienta (no debería pasar, pero por si acaso no se deja sin respuesta).
    const bloqueTexto = respuesta.content.find((b): b is Anthropic.TextBlock => b.type === 'text');
    await registrarError('ia', 'Respuesta de la IA sin formato esperado.', telefono);
    return { mensajes: [bloqueTexto?.text || 'Gracias por tu mensaje, en un momento te contestamos.'], pregunta_opciones: null, datos_reserva: {}, necesita_humano: true, motivo_escalar: 'Respuesta de la IA sin formato esperado.', pregunta_sin_resolver: null };
  } catch (err) {
    console.error('Error llamando a la IA:', err);
    await registrarError('ia', 'Error llamando a la IA: ' + String(err), telefono);
    return { mensajes: [], pregunta_opciones: null, datos_reserva: {}, necesita_humano: true, motivo_escalar: 'Error llamando a la IA: ' + String(err), pregunta_sin_resolver: null };
  }
}

// Junta los datos de un mismo perro mencionado en dos momentos distintos (ej. ya lo trajo
// buscarClienteExistente con raza/esterilizado, y ahora la IA solo menciona su nombre y carácter):
// se combina por nombre (sin distinguir mayúsculas/acentos simples) en vez de tratarlos como
// perros distintos o perder los datos que ya se tenían de él.
function combinarPerros(previos: Record<string, unknown>[], nuevos: Record<string, unknown>[]): Record<string, unknown>[] {
  const clavePerro = (p: Record<string, unknown>) => String(p?.nombre || '').trim().toLowerCase();
  const porNombre = new Map(previos.filter((p) => clavePerro(p)).map((p) => [clavePerro(p), { ...p }]));
  for (const p of nuevos) {
    const clave = clavePerro(p);
    if (!clave) continue; // perro sin nombre todavía: no hay con qué combinarlo, se ignora para no crear un duplicado vacío.
    const combinado = { ...(porNombre.get(clave) || {}) };
    for (const [k, v] of Object.entries(p)) if (v !== null && v !== undefined) combinado[k] = v;
    porNombre.set(clave, combinado);
  }
  return Array.from(porNombre.values());
}

// Junta lo nuevo que extrajo la IA con lo que ya se sabía, sin perder datos que el cliente ya
// había dado antes y que esta vuelta no volvió a mencionar. El arreglo "perros" se combina perro
// por perro (ver combinarPerros) en vez de reemplazarse completo — si no, bastaba con que la IA
// mencionara un solo perro en su respuesta para que el resto de los perros ya conocidos (de un
// cliente registrado, o de una vuelta anterior de la conversación) desaparecieran del estado.
function combinarDatosReserva(previo: Record<string, unknown>, nuevo: Record<string, unknown>): Record<string, unknown> {
  const combinado = { ...(previo || {}) };
  for (const [clave, valor] of Object.entries(nuevo || {})) {
    if (valor === null || valor === undefined) continue;
    if (clave === 'perros' && Array.isArray(valor) && Array.isArray(combinado.perros)) {
      combinado.perros = combinarPerros(combinado.perros as Record<string, unknown>[], valor as Record<string, unknown>[]);
    } else {
      combinado[clave] = valor;
    }
  }
  return combinado;
}

// Pone la conversación en modo manual, marca que necesita revisión de una persona, y avisa por
// WhatsApp a los números configurados en Ajustes — así no depende de que alguien tenga Solicitudes
// abierto para enterarse. Solo se llama una vez por escalación (despacharBot deja de contestar en
// cuanto modo pasa a 'manual'), así que no hace falta la misma ventana anti-spam de registrarError.
async function escalarAHumano(telefono: string, motivo?: string | null) {
  const { data: conv } = await admin.from('whatsapp_conversaciones')
    .update({ modo: 'manual', necesita_revision: true }).eq('telefono', telefono)
    .select('nombre_whatsapp').maybeSingle();
  try {
    const numeros = await obtenerNumerosAlerta();
    const quien = conv?.nombre_whatsapp ? `${conv.nombre_whatsapp} (${telefono})` : telefono;
    const texto = `🙋 Un cliente necesita que lo atienda una persona.\n${quien}${motivo ? `\nMotivo: ${motivo}` : ''}\n\nAtiéndelo en Solicitudes.`;
    for (const numero of numeros) {
      await enviarMensajeWhatsapp(numero, texto.slice(0, 1000));
    }
  } catch (e) {
    console.error('No se pudo avisar la escalación a humano:', e);
  }
}

// A diferencia de escalarAHumano, esto NO pone la conversación en modo manual — el bot sigue
// contestando con normalidad todo lo demás; solo deja un registro (banner de bot_errores) y un
// aviso de WhatsApp de que hubo una pregunta puntual sin resolver, para que el equipo la conteste
// por su cuenta o la agregue a Ajustes → Bot de WhatsApp y la IA la sepa la próxima vez. Se
// dedupea por teléfono (no globalmente, como registrarError) para no repetir el aviso si el mismo
// cliente insiste varias veces con dudas que no se saben, pero sí avisar de clientes distintos.
async function avisarPreguntaSinResolver(telefono: string, pregunta: string) {
  try {
    const desde = new Date(Date.now() - VENTANA_SIN_REPETIR_ALERTA_MIN * 60 * 1000).toISOString();
    const { data: reciente } = await admin.from('bot_errores').select('id')
      .eq('tipo', 'pregunta').eq('telefono', telefono).eq('revisado', false).gte('creado_en', desde).limit(1).maybeSingle();
    await admin.from('bot_errores').insert({ tipo: 'pregunta', detalle: pregunta, telefono });
    if (reciente) return;
    const numeros = await obtenerNumerosAlerta();
    const texto = `❓ Un cliente preguntó algo que la IA no supo contestar.\n📱 ${telefono}\n"${pregunta}"\n\nSi hace falta, agrega la respuesta en Ajustes → Bot de WhatsApp.`;
    for (const numero of numeros) {
      await enviarMensajeWhatsapp(numero, texto.slice(0, 1000));
    }
  } catch (e) {
    console.error('No se pudo avisar la pregunta sin resolver:', e);
  }
}

async function enviarYGuardar(telefono: string, texto: string) {
  const envio = await enviarMensajeWhatsapp(telefono, texto);
  if (envio.ok) {
    await admin.from('whatsapp_mensajes').insert({ telefono, direccion: 'saliente', texto });
    await admin.from('whatsapp_conversaciones').update({ ultimo_mensaje_en: new Date().toISOString(), ultimo_mensaje_texto: texto }).eq('telefono', telefono);
  } else {
    await registrarError('envio', envio.error || 'No se pudo mandar el mensaje.', telefono);
  }
  return envio;
}

// Igual que enviarYGuardar pero para varios mensajes seguidos: los manda uno por uno, en orden,
// con una pequeña pausa entre cada uno (para que lleguen en orden y se sientan como mensajes
// naturales de alguien escribiendo, en vez de todos de golpe).
const ESPERA_ENTRE_MENSAJES_MS = 700;

// Manda una pregunta de opción cerrada como botones (en vez de texto), para que el cliente solo
// toque una opción en lugar de escribir — igual que los botones del menú principal, pero
// generados por la IA según la pregunta del momento. Se guarda como si fuera un mensaje de texto
// normal (con el texto de la pregunta) para que se vea bien en el historial y en Solicitudes.
async function enviarBotonesYGuardar(telefono: string, pregunta: { texto: string; opciones: string[] }) {
  const botones = pregunta.opciones.map((opcion, i) => ({ id: `opt_${i + 1}_${opcion}`.slice(0, 256), title: opcion }));
  const envio = await enviarBotonesWhatsapp(telefono, pregunta.texto, botones);
  if (envio.ok) {
    await admin.from('whatsapp_mensajes').insert({ telefono, direccion: 'saliente', texto: pregunta.texto });
    await admin.from('whatsapp_conversaciones').update({ ultimo_mensaje_en: new Date().toISOString(), ultimo_mensaje_texto: pregunta.texto }).eq('telefono', telefono);
  } else {
    await registrarError('envio', envio.error || 'No se pudo mandar los botones de la pregunta.', telefono);
  }
  return envio;
}

async function enviarVariosYGuardar(telefono: string, textos: string[]) {
  for (const texto of textos) {
    if (!texto) continue;
    await enviarYGuardar(telefono, texto);
    await new Promise(resolve => setTimeout(resolve, ESPERA_ENTRE_MENSAJES_MS));
  }
}

// Atiende la respuesta a uno de los 3 botones del menú principal sin gastar una llamada a la IA
// (son casos fijos y muy comunes: ahorra costo y es instantáneo).
async function atenderBotonMenu(telefono: string, idBoton: string) {
  if (idBoton === 'menu_precios') {
    const tarifas = await obtenerTarifas();
    const mensajes = [
      `🐾 Dogs Out está rodeado de naturaleza: más de 1000 m² enrejados para que tu perro conviva con otros de su tamaño, y 10 hectáreas para explorar. Duermen cómodos adentro (con A/C) o afuera si lo prefieren.`,
      `📍 Estamos en Santiago, Nuevo León, a 30 min de Monterrey. El transporte tiene costo aparte.`,
      `💰 $${tarifas.precio_noche_base ?? '—'} por noche (1er perro), $${tarifas.precio_noche_adicional ?? '—'} por cada hermanito adicional.`,
      `🧸 Incluye: platos, camas, juguetes, dos paseos diarios, videos si los piden, y un baño al final de la estancia.`,
      `📋 Lo que necesitamos: su alimento, cartilla de vacunación al día, y la pastilla Bravecto (antipulgas).`,
      `🚐 Transporte: $${tarifas.costo_transporte_tramo ?? '—'} por vuelta. Recogemos 8-11am y regresamos 4-7pm (fuera de ese horario se cobra una noche extra, o nos ayudan a recogerlos). No hay transporte los domingos.`,
      `💳 Para apartar fecha: 50% de anticipo cuando gusten, y el otro 50% el primer día.`,
      `¿Te gustaría hacer una reserva? 😊`,
    ];
    await enviarVariosYGuardar(telefono, mensajes);
    return;
  }
  if (idBoton === 'menu_reservar') {
    // Se combina con lo que ya hubiera en estado_bot (en vez de sobrescribirlo) — si este botón se
    // vuelve a tocar más adelante en la misma conversación (los botones de WhatsApp no se
    // desactivan después de usarse una vez), no debe borrar datos_reserva que ya se hubieran
    // juntado por texto libre.
    const { data: convPrevia } = await admin.from('whatsapp_conversaciones').select('estado_bot').eq('telefono', telefono).maybeSingle();
    const estadoPrevio = (convPrevia?.estado_bot as Record<string, unknown>) || {};
    await admin.from('whatsapp_conversaciones').update({ estado_bot: { ...estadoPrevio, flujo: 'reservando' } }).eq('telefono', telefono);
    await enviarYGuardar(telefono, '¡Perfecto! Cuéntame: ¿qué fechas de entrada y salida, cuántos perros, y necesitas que pasemos por tu perro (transporte)?');
    return;
  }
  if (idBoton === 'menu_humano') {
    await escalarAHumano(telefono, 'El cliente pidió hablar con una persona.');
    await enviarYGuardar(telefono, 'Claro, en un momento alguien del equipo te atiende por aquí mismo. 🐾');
    return;
  }
}

// --- Guardado de mensajes entrantes -----------------------------------------------------------

// Cuando alguien manda varios mensajes seguidos muy rápido (normal al escribir por WhatsApp), se
// espera este tiempo antes de dejar que la IA conteste — así los junta en una sola respuesta en
// vez de contestar cada uno por separado (lo que antes hacía que, por ejemplo, volviera a pedir
// un dato que el cliente ya acababa de mandar en el mensaje siguiente).
const ESPERA_AGRUPAR_MS = 4000;

// Guarda un mensaje entrante y actualiza (o crea) la conversación de ese teléfono. Regresa rápido
// (para que Meta reciba su 200 OK sin esperar a que el bot conteste) y deja todo lo que decide la
// respuesta — saludo, botón, o IA con su posible espera para agrupar mensajes — corriendo en
// segundo plano con EdgeRuntime.waitUntil (así una respuesta lenta nunca hace que Meta reintente
// la entrega del mismo mensaje, lo cual generaría una respuesta duplicada).
async function guardarMensajeEntrante(telefono: string, nombreWhatsapp: string | undefined, texto: string, waMessageId: string, idBoton: string | null) {
  const { data: existente } = await admin.from('whatsapp_conversaciones').select('telefono').eq('telefono', telefono).maybeSingle();
  let esPrimeraVez = !existente;

  if (esPrimeraVez) {
    const { error: errInsertConv } = await admin.from('whatsapp_conversaciones').insert({
      telefono, nombre_whatsapp: nombreWhatsapp || null, estatus: 'nueva',
      ultimo_mensaje_en: new Date().toISOString(), ultimo_mensaje_texto: texto,
    });
    if (errInsertConv) {
      // Dos mensajes casi al mismo tiempo de un número nuevo (dos invocaciones de esta función en
      // paralelo) pueden leer "no existe" los dos antes de que cualquiera inserte — telefono es la
      // llave primaria, así que el segundo insert choca con el índice único. No es un error real:
      // solo significa que la otra invocación ya creó la conversación, así que esta ya NO es la
      // primera vez (si no, se mandaría el saludo con botones dos veces).
      if (String(errInsertConv.message).includes('duplicate key')) esPrimeraVez = false;
      else console.error('Error creando conversación de WhatsApp:', errInsertConv);
    }
  }
  if (!esPrimeraVez) {
    await admin.from('whatsapp_conversaciones').update({
      nombre_whatsapp: nombreWhatsapp || undefined, estatus: 'nueva',
      ultimo_mensaje_en: new Date().toISOString(), ultimo_mensaje_texto: texto,
    }).eq('telefono', telefono);
  }

  const { error: errMsg } = await admin.from('whatsapp_mensajes').insert({
    telefono, direccion: 'entrante', texto, wa_message_id: waMessageId,
  });
  if (errMsg) {
    // Un mismo wamid llegando dos veces (reintento de Meta) choca con el índice único — no es un
    // error real, solo significa que ya lo habíamos guardado y ya se contestó la primera vez.
    if (String(errMsg.message).includes('duplicate key')) return;
    // Cualquier otro error sí es real: el mensaje no quedó guardado. Mejor no dejar que el bot
    // conteste de todos modos — leería el historial sin este mensaje y podría repetir una
    // pregunta que el cliente ya acababa de contestar, o contestar algo que no viene a cuento.
    console.error('Error guardando mensaje entrante:', errMsg);
    return;
  }

  const tarea = despacharBot(telefono, esPrimeraVez, waMessageId, idBoton);
  // @ts-ignore EdgeRuntime es global en el runtime de Supabase Edge Functions, no en Deno estándar
  // (así que no hay tipos para él) — si no está disponible (ej. corriendo fuera de ese runtime),
  // simplemente se espera aquí mismo en vez de en segundo plano.
  if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(tarea); else await tarea;
}

// Decide y manda la respuesta del bot: saludo con botones (primera vez), respuesta fija de un
// botón del menú, o IA para texto libre — en ese último caso, agrupando mensajes seguidos.
async function despacharBot(telefono: string, esPrimeraVez: boolean, waMessageId: string, idBoton: string | null) {
  if (esPrimeraVez) {
    const clienteExistente = await buscarClienteExistente(telefono);
    const saludo = clienteExistente
      ? `¡Hola ${clienteExistente.nombre}! 🐾 Qué bueno verte de nuevo por aquí. ¿En qué te podemos ayudar?`
      : '¡Hola! 🐾 Gracias por escribirle a DogsOut Hotel. ¿En qué te podemos ayudar?';
    const envio = await enviarBotonesWhatsapp(telefono, saludo, BOTONES_MENU_PRINCIPAL);
    if (envio.ok) await admin.from('whatsapp_mensajes').insert({ telefono, direccion: 'saliente', texto: saludo });
    else await registrarError('envio', envio.error || 'No se pudo mandar el saludo inicial.', telefono);
    return;
  }

  const { data: conv } = await admin.from('whatsapp_conversaciones').select('modo').eq('telefono', telefono).maybeSingle();
  if ((conv?.modo || 'automatico') !== 'automatico') return; // en modo manual, el bot no contesta — lo ve una persona en Solicitudes.

  if (idBoton && ['menu_precios', 'menu_reservar', 'menu_humano'].includes(idBoton)) {
    await atenderBotonMenu(telefono, idBoton);
    return;
  }

  await new Promise(resolve => setTimeout(resolve, ESPERA_AGRUPAR_MS));

  // Si mientras esperábamos llegó un mensaje más nuevo de este mismo cliente, se cede el turno:
  // el despacho de ESE mensaje ya va a ver este en su historial y contestará por los dos juntos.
  const { data: ultimoMensaje } = await admin.from('whatsapp_mensajes')
    .select('wa_message_id').eq('telefono', telefono).eq('direccion', 'entrante')
    .order('creado_en', { ascending: false }).limit(1).maybeSingle();
  if (ultimoMensaje && ultimoMensaje.wa_message_id !== waMessageId) return;

  // Se vuelve a checar el modo (pudo haber cambiado durante la espera, si alguien del equipo tomó
  // el control justo en ese momento) y se trae el estado_bot ya actualizado, no el de antes de
  // esperar.
  const { data: convActual } = await admin.from('whatsapp_conversaciones').select('modo, estado_bot').eq('telefono', telefono).maybeSingle();
  if ((convActual?.modo || 'automatico') !== 'automatico') return;

  const { data: historialCrudo } = await admin.from('whatsapp_mensajes')
    .select('direccion, texto').eq('telefono', telefono).order('creado_en', { ascending: false }).limit(12);
  const historial = (historialCrudo || []).slice().reverse();
  const estadoBotPrevio = (convActual?.estado_bot as Record<string, unknown>) || {};
  let datosReservaPrevios = (estadoBotPrevio.datos_reserva as Record<string, unknown>) || {};

  // Si todavía no se sabe el nombre del cliente en esta conversación, se busca si ya es cliente
  // registrado (reservas hechas por teléfono o en persona, no solo por WhatsApp) y se le pasan a
  // la IA su nombre y sus perros ya guardados como si ya se los hubiera dicho en el chat — así no
  // se los vuelve a preguntar. Si el cliente da datos distintos en esta conversación, esos ganan
  // (combinarDatosReserva solo rellena lo que faltaba, nunca pisa lo ya dicho).
  if (!datosReservaPrevios.nombre_cliente) {
    const clienteExistente = await buscarClienteExistente(telefono);
    if (clienteExistente) {
      datosReservaPrevios = combinarDatosReserva({ nombre_cliente: clienteExistente.nombre, perros: clienteExistente.perros }, datosReservaPrevios);
    }
  }

  const respuesta = await pedirRespuestaIA(telefono, historial, datosReservaPrevios);
  const estadoNuevo = { ...estadoBotPrevio, datos_reserva: combinarDatosReserva(datosReservaPrevios, respuesta.datos_reserva) };
  await admin.from('whatsapp_conversaciones').update({ estado_bot: estadoNuevo }).eq('telefono', telefono);

  if (respuesta.mensajes.length > 0) await enviarVariosYGuardar(telefono, respuesta.mensajes);
  if (respuesta.pregunta_opciones) await enviarBotonesYGuardar(telefono, respuesta.pregunta_opciones);
  if (respuesta.necesita_humano) await escalarAHumano(telefono, respuesta.motivo_escalar);
  else if (respuesta.pregunta_sin_resolver) await avisarPreguntaSinResolver(telefono, respuesta.pregunta_sin_resolver);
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
  if (!cuerpo || typeof cuerpo !== 'object') return jsonResponse({ error: 'Cuerpo inválido.' }, 400);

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
  const esAdmin = perfil?.rol === 'admin';
  const paginas = perfil?.paginas_permitidas || [];

  // Probar un número de alerta se pide desde Ajustes, no desde Solicitudes, así que necesita acceso
  // a esa página en vez de a 'solicitudes' (el chequeo genérico de abajo).
  if (cuerpo.accion === 'probar_numero_alerta') {
    if (!esAdmin && !paginas.includes('ajustes')) return jsonResponse({ error: 'No tienes acceso a Ajustes.' }, 403);
    const telefono = String(cuerpo.telefono || '').trim();
    if (!telefono) return jsonResponse({ error: 'Falta el teléfono.' }, 400);
    const resultado = await enviarMensajeWhatsapp(telefono, '✅ Prueba desde DogsOut Admin — este número sí recibe avisos del bot de WhatsApp.');
    if (!resultado.ok) return jsonResponse({ error: resultado.error }, 502);
    return jsonResponse({ ok: true });
  }

  const tieneAcceso = esAdmin || paginas.includes('solicitudes');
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
