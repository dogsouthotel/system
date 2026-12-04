import { supabase, signOut, getPerfil } from './supabase-client.js';

export async function renderNav(active) {
  const el = document.getElementById('nav');
  if (!el) return;

  const perfil = await getPerfil();
  const rol = perfil?.rol || 'sin_asignar';

  const linksAdmin = [
    { href: 'index.html', label: 'Dashboard', key: 'dashboard' },
    { href: 'reservas.html', label: 'Reservas', key: 'reservas' },
    { href: 'gastos.html', label: 'Gastos', key: 'gastos' },
    { href: 'transporte.html', label: 'Transporte', key: 'transporte' },
    { href: 'tarifas.html', label: 'Tarifas', key: 'tarifas' },
    { href: 'usuarios.html', label: 'Usuarios', key: 'usuarios' },
  ];
  const linksTransporte = [
    { href: 'transporte.html', label: 'Transporte', key: 'transporte' },
  ];
  const links = rol === 'admin' ? linksAdmin : (rol === 'transporte' ? linksTransporte : []);

  el.innerHTML = `
    <nav class="bg-[#3B5998] text-white">
      <div class="max-w-6xl mx-auto px-4 sm:px-6 flex items-center justify-between h-14">
        <div class="font-display font-extrabold tracking-tight flex items-center gap-2">
          <img src="assets/img/logo.png" alt="DogsOut" class="h-8 w-8 rounded-full bg-white/90 p-0.5">
          <span>DogsOut <span class="text-[#F5E06B]">Admin</span></span>
        </div>
        <div class="hidden lg:flex items-center gap-1">
          ${links.map(l => `
            <a href="${l.href}" class="px-3 py-2 rounded-md text-sm font-medium ${active === l.key ? 'bg-[#2D4373] text-white' : 'text-blue-100 hover:bg-[#2D4373] hover:text-white'}">${l.label}</a>
          `).join('')}
          <button id="btn-signout" class="ml-2 px-3 py-2 rounded-md text-sm font-medium text-blue-100 hover:bg-[#2D4373] hover:text-white">Salir</button>
        </div>
        <button id="btn-menu" class="lg:hidden p-2 rounded-md text-blue-100 hover:bg-[#2D4373]" aria-label="Menú">
          <svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
      </div>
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
}

export async function getUserEmail() {
  const { data: { user } } = await supabase.auth.getUser();
  return user ? user.email : '';
}
