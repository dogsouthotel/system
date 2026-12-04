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
    <nav class="bg-slate-900 text-white">
      <div class="max-w-6xl mx-auto px-4 sm:px-6 flex items-center justify-between h-14">
        <div class="font-semibold tracking-tight flex items-center gap-2">
          <span class="text-amber-400">🐾</span> DogsOut Admin
        </div>
        <div class="flex items-center gap-1 sm:gap-2">
          ${links.map(l => `
            <a href="${l.href}" class="px-3 py-2 rounded-md text-sm font-medium ${active === l.key ? 'bg-slate-700 text-white' : 'text-slate-300 hover:bg-slate-800 hover:text-white'}">${l.label}</a>
          `).join('')}
          <button id="btn-signout" class="ml-2 px-3 py-2 rounded-md text-sm font-medium text-slate-300 hover:bg-slate-800 hover:text-white">Salir</button>
        </div>
      </div>
    </nav>
  `;
  document.getElementById('btn-signout').addEventListener('click', signOut);
}

export async function getUserEmail() {
  const { data: { user } } = await supabase.auth.getUser();
  return user ? user.email : '';
}
