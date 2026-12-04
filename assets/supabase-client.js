import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

export const SUPABASE_URL = 'https://zhfqlqazvxtgbkripmyv.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_T03vK5482Ml69jnpa3Ywdw_4PySYUAL';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

export async function requireSession() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) {
    window.location.href = 'login.html';
    return null;
  }
  return session;
}

export async function signOut() {
  await supabase.auth.signOut();
  window.location.href = 'login.html';
}

export async function getPerfil() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase.from('perfiles').select('*').eq('id', user.id).maybeSingle();
  return data || { id: user.id, email: user.email, rol: 'sin_asignar' };
}

// Exige sesión + que el rol del usuario esté en rolesPermitidos.
// Si no tiene sesión, manda a login. Si tiene sesión pero el rol no alcanza,
// lo manda a su pantalla por defecto (o a sin-acceso.html si no tiene rol).
export async function requireAccess(rolesPermitidos) {
  const session = await requireSession();
  if (!session) return null;
  const perfil = await getPerfil();
  if (perfil && rolesPermitidos.includes(perfil.rol)) {
    return { session, perfil };
  }
  if (perfil && perfil.rol === 'transporte') {
    window.location.href = 'transporte.html';
  } else {
    window.location.href = 'sin-acceso.html';
  }
  return null;
}

export function money(n) {
  const v = Number(n || 0);
  return v.toLocaleString('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 });
}

export function fmtDate(d) {
  if (!d) return '—';
  const dt = new Date(d + 'T00:00:00');
  return dt.toLocaleDateString('es-MX', { year: 'numeric', month: 'short', day: 'numeric' });
}

const MES_NOMBRES = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
export function fmtMes(d) {
  const dt = new Date(d + 'T00:00:00');
  return MES_NOMBRES[dt.getMonth()] + ' ' + dt.getFullYear();
}
