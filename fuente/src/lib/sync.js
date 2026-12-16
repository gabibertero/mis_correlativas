// Una fila por cuenta. Entre dispositivos sigue ganando la última escritura.
import { supabase, SUPABASE_URL, SUPABASE_ANON } from './supabase.js';
import { armarExport, validarImport, aplicarImport, onCambio, leer, guardar, limpiarLocal, resguardarSinCuenta, leerPendiente, conservarPendiente, quitarPendiente } from './progreso.js';
import { mismosDatos } from './comparar.js';

const avisar = (detail) => dispatchEvent(new CustomEvent('corr:sync', { detail }));
let sesion = null;
let turno = 0; // invalida las respuestas tardías, incluso al salir y volver a la misma cuenta
let habilitado = false;
let pendiente = false;
let timer;
let enCurso = null;
let fallo = false;

supabase.auth.onAuthStateChange((ev, s) => {
  if (ev === 'SIGNED_OUT' || sesion?.user.id !== s?.user.id) {
    turno++;
    clearTimeout(timer);
    habilitado = pendiente = fallo = false;
    enCurso = null;
  }
  sesion = s;
});

const vigente = (id, t) => t === turno && id && sesion?.user.id === id;
const propia = () => sesion && leer('uid') === sesion.user.id;

export function habilitarPush() {
  if (!propia()) return false;
  habilitado = true;
  fallo = !!leerPendiente(sesion.user.id);
  avisar(fallo ? 'error' : 'guardado');
  return true;
}

function push() {
  if (!habilitado || !propia()) return;
  pendiente = true;
  try {
    conservarPendiente(sesion.user.id, JSON.stringify(armarExport()));
    avisar('pendiente');
  } catch { avisar('error'); }
  clearTimeout(timer);
  timer = setTimeout(() => enviar(), 1000);
}
onCambio(push);

async function escribir(fila, keepalive) {
  if (!keepalive) {
    const { error } = await supabase.from('progreso').upsert(fila);
    if (error) throw error;
    return;
  }
  const respuesta = await fetch(`${SUPABASE_URL}/rest/v1/progreso`, {
    method: 'POST', keepalive: true,
    headers: { apikey: SUPABASE_ANON, Authorization: `Bearer ${sesion.access_token}`, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify([fila]),
  });
  if (!respuesta.ok) throw new Error('No se pudo guardar el progreso.');
}

// También se espera antes de cerrar sesión. Nunca armar una fila con datos de otra cuenta.
export async function enviar(keepalive = false) {
  const t = turno;
  if (enCurso) await enCurso;
  if (t !== turno) return false;
  if (!pendiente) return !fallo;
  if (!habilitado || !propia()) return false;
  clearTimeout(timer);
  pendiente = false;
  const copia = leerPendiente(sesion.user.id);
  const fila = { user_id: sesion.user.id, datos: armarExport(), actualizado: new Date().toISOString() };
  enCurso = escribir(fila, keepalive).then(() => true, () => false);
  const ok = await enCurso;
  if (!vigente(fila.user_id, t) || !propia()) return false;
  enCurso = null;
  if (ok && copia) quitarPendiente(fila.user_id, copia);
  fallo = !ok;
  if (!pendiente) avisar(ok ? 'guardado' : 'error');
  return ok && !pendiente;
}

addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') enviar(true); });
addEventListener('pagehide', () => enviar(true));

/** Devuelve true si hay que recargar la vista. Una lectura fallida nunca habilita escrituras. */
export async function pull() {
  const id = sesion?.user.id;
  if (!id) throw new Error('Sin sesión.');
  const t = turno;
  const anterior = leer('uid');
  avisar('cargando');
  const { data: row, error } = await supabase.from('progreso').select('datos').eq('user_id', id).maybeSingle();
  if (!vigente(id, t) || anterior !== leer('uid')) throw new Error('Cambió la sesión.');
  if (error) throw error;
  const remoto = row && validarImport(JSON.stringify(row.datos));
  if (row && !remoto.ok) throw new Error('Datos de la nube inválidos.');

  // Una cuenta nueva nunca hereda locales sin dueño ni genera una escritura automática.
  const otra = anterior !== id;
  const local = validarImport(JSON.stringify(armarExport()));
  const copia = leerPendiente(id);
  const previo = copia && validarImport(copia);
  if (copia && !previo.ok) throw new Error('Hay cambios sin confirmar que no se pudieron leer.');
  if (previo && remoto && mismosDatos(previo.datos, remoto.datos)) quitarPendiente(id, copia);
  const destino = previo || remoto; // conservar lo pendiente sin volver a escribir en la nube
  const cambio = destino && !(local.ok && mismosDatos(local.datos, destino.datos));
  let recargar = cambio;
  if (otra) {
    recargar = anterior != null || resguardarSinCuenta() || cambio;
    if (!limpiarLocal()) throw new Error('No se pudo separar el progreso local.');
  }
  if (!guardar('uid', id)) throw new Error('No se pudo guardar la sesión.');
  if (otra && !destino && !guardar('temaColor', 'violeta')) throw new Error('No hay espacio local.');
  if (destino && (otra || cambio) && !aplicarImport(destino.datos)) throw new Error('No hay espacio local.');
  habilitarPush();
  return Boolean(recargar);
}
