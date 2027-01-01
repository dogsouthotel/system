import { supabase, signOut, getPerfil, escapeHtml } from './supabase-client.js';

export async function renderNav(active) {
  const el = document.getElementById('nav');
  if (!el) return;

  const perfil = await getPerfil();
  const esAdmin = perfil?.rol === 'admin';
  const permitidas = perfil?.paginas_permitidas || [];

  // Usuarios (crear cuentas, permisos, bitácora) ya no es un link aparte: vive como pestaña
  // dentro de Ajustes, visible solo para admin (ajustes.html la quita del todo si no lo es).
  // Calendario tampoco es pestaña propia: para reducir el número de pestañas, ahora se llega a
  // calendario.html con un botón dentro de Dashboard y dentro de Transporte (ambos lo muestran
  // solo si la persona también tiene el permiso 'calendario' — ver tienePagina() en esas páginas).
  // El permiso 'calendario' en sí no se tocó: sigue existiendo en Ajustes → Usuarios y sigue
  // protegiendo calendario.html con requireAccess('calendario').
  const TODOS_LINKS = [
    { href: './', label: 'Dashboard', key: 'dashboard' },
    { href: 'reservas.html', label: 'Reservas', key: 'reservas' },
    { href: 'clientes.html', label: 'Clientes', key: 'clientes' },
    { href: 'operaciones.html', label: 'Operaciones', key: 'operaciones' },
    { href: 'gastos.html', label: 'Gastos', key: 'gastos' },
    { href: 'transporte.html', label: 'Transporte', key: 'transporte' },
    { href: 'ajustes.html', label: 'Ajustes', key: 'ajustes' },
  ];
  const links = esAdmin ? TODOS_LINKS : TODOS_LINKS.filter(l => permitidas.includes(l.key));
  // El buscador global solo tiene sentido si esta persona puede ver Reservas (admin, o con esa
  // página asignada), porque ahí es donde manda los resultados.
  const puedeBuscar = esAdmin || permitidas.includes('reservas');

  el.innerHTML = `
    <nav class="bg-[#3B5998] text-white relative">
      <div class="max-w-6xl mx-auto px-4 sm:px-6 flex items-center justify-between h-14 gap-3">
        <div class="font-display font-extrabold tracking-tight flex items-center gap-2 shrink-0">
          <img src="assets/img/logo.png" alt="DogsOut" class="h-8 w-8 rounded-full bg-white/90 p-0.5">
          <span class="hidden sm:inline">DogsOut <span class="text-[#F5E06B]">Admin</span></span>
        </div>
        ${puedeBuscar ? `
          <div class="relative flex-1 max-w-xs hidden sm:block">
            <input id="nav-buscar" type="text" autocomplete="off" placeholder="🔍 Buscar cliente o perro..."
              class="w-full bg-white/15 text-white placeholder-blue-100 text-sm rounded-lg px-3 py-1.5 focus:outline-none focus:bg-white focus:text-slate-900 focus:placeholder-slate-400">
            <div id="nav-buscar-resultados" class="hidden absolute z-50 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-72 overflow-y-auto text-slate-800"></div>
          </div>
        ` : '<div class="flex-1"></div>'}
        <div class="hidden lg:flex items-center gap-1 shrink-0">
          ${links.map(l => `
            <a href="${l.href}" class="px-3 py-2 rounded-md text-sm font-medium ${active === l.key ? 'bg-[#2D4373] text-white' : 'text-blue-100 hover:bg-[#2D4373] hover:text-white'}">${l.label}</a>
          `).join('')}
          <button id="btn-signout" class="ml-2 px-3 py-2 rounded-md text-sm font-medium text-blue-100 hover:bg-[#2D4373] hover:text-white">Salir</button>
        </div>
        <button id="btn-menu" class="lg:hidden p-2 rounded-md text-blue-100 hover:bg-[#2D4373] shrink-0" aria-label="Menú">
          <svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
      </div>
      ${puedeBuscar ? `
        <div class="sm:hidden px-4 pb-2 relative">
          <input id="nav-buscar-movil" type="text" autocomplete="off" placeholder="🔍 Buscar cliente o perro..."
            class="w-full bg-white/15 text-white placeholder-blue-100 text-sm rounded-lg px-3 py-1.5 focus:outline-none focus:bg-white focus:text-slate-900 focus:placeholder-slate-400">
          <div id="nav-buscar-resultados-movil" class="hidden absolute z-50 left-4 right-4 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-72 overflow-y-auto text-slate-800"></div>
        </div>
      ` : ''}
      <div id="menu-movil" class="hidden lg:hidden border-t border-white/10 px-4 pb-3 space-y-1">
        ${links.map(l => `
          <a href="${l.href}" class="block px-3 py-2 rounded-md text-sm font-medium ${active === l.key ? 'bg-[#2D4373] text-white' : 'text-blue-100 hover:bg-[#2D4373] hover:text-white'}">${l.label}</a>
        `).join('')}
        <button id="btn-signout-movil" class="w-full text-left px-3 py-2 rounded-md text-sm font-medium text-blue-100 hover:bg-[#2D4373] hover:text-white">Salir</button>
      </div>
    </nav>
  `;
  document.getElementById('btn-signout').addEventListener('click', signOut);
  document.getElementById('btn-signout-movil').addEventListener('click', signOut);
  document.getElementById('btn-menu').addEventListener('click', () => {
    document.getElementById('menu-movil').classList.toggle('hidden');
  });
  if (puedeBuscar) {
    activarBuscadorGlobal('nav-buscar', 'nav-buscar-resultados');
    activarBuscadorGlobal('nav-buscar-movil', 'nav-buscar-resultados-movil');
  }
}

// Busca por nombre de cliente o de perro (en cualquier página) y manda a Reservas ya filtrado
// por ese nombre. No busca en Gastos: ahí el filtro es por mes/categoría, no por texto.
function activarBuscadorGlobal(idInput, idResultados) {
  const input = document.getElementById(idInput);
  const cont = document.getElementById(idResultados);
  if (!input || !cont) return;
  let timeoutBusqueda;
  // Si el usuario sigue escribiendo, una respuesta vieja que llega tarde (la red no garantiza el
  // orden) no debe pisar en pantalla los resultados de una búsqueda más nueva que ya se disparó.
  let busquedaActualId = 0;

  function ir(nombre) {
    window.location.href = `reservas.html?buscar=${encodeURIComponent(nombre)}`;
  }

  async function buscar(texto) {
    if (!texto || texto.trim().length < 2) { cont.classList.add('hidden'); cont.innerHTML = ''; return; }
    const miBusquedaId = ++busquedaActualId;
    // buscar_nombres() (RPC) ya normaliza acentos y, si no hay coincidencia exacta, tolera una
    // letra equivocada (similitud de trigramas) — así "Migel" también encuentra a "Miguel".
    const { data } = await supabase.rpc('buscar_nombres', { q: texto.trim(), p_limite: 8 });
    if (miBusquedaId !== busquedaActualId) return; // ya hay una búsqueda más reciente en curso
    const resultados = (data || []).map(r => ({ texto: r.texto, sub: r.detalle }));
    if (resultados.length === 0) {
      cont.innerHTML = '<p class="px-3 py-2 text-sm text-slate-400">Sin resultados</p>';
      cont.classList.remove('hidden');
      return;
    }
    cont.innerHTML = resultados.map(r => `
      <button type="button" data-nombre="${escapeHtml(r.texto)}" class="w-full text-left px-3 py-2 text-sm hover:bg-slate-50 border-b border-slate-50 last:border-0">
        <span class="font-medium text-slate-800">${escapeHtml(r.texto)}</span>
        <span class="text-slate-400"> — ${escapeHtml(r.sub)}</span>
      </button>
    `).join('');
    cont.classList.remove('hidden');
    cont.querySelectorAll('button[data-nombre]').forEach(btn => {
      btn.addEventListener('click', () => ir(btn.dataset.nombre));
    });
  }

  input.addEventListener('input', () => {
    clearTimeout(timeoutBusqueda);
    timeoutBusqueda = setTimeout(() => buscar(input.value), 200);
  });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && input.value.trim()) ir(input.value.trim()); });
  input.addEventListener('blur', () => setTimeout(() => cont.classList.add('hidden'), 150));
  input.addEventListener('focus', () => { if (input.value.trim().length >= 2) buscar(input.value); });
}

export async function getUserEmail() {
  const { data: { user } } = await supabase.auth.getUser();
  return user ? user.email : '';
}
