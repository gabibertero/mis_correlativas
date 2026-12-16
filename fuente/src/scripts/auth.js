// Login con Supabase: botón en el header + <dialog> (ambos viven en Layout). Sincroniza vía lib/sync.js.
import { leer, leerPendiente, quitarPendiente, limpiarLocal, cargarNombre, guardarNombre, cargarTemaColor, guardarTemaColor, cargarTemaModo } from '../lib/progreso.js';
import { supabase } from '../lib/supabase.js';
import { pull, habilitarPush, enviar as guardarPendientes } from '../lib/sync.js';

const BANDERA = 'corr:pulled'; // sessionStorage: una sola bajada por sesión del navegador, evita bucles de recarga
const $ = (s) => document.querySelector(s);
const btn = $('[data-accion="sesion"]');
const dlg = $('[data-sesion-dialogo]');
if (btn && dlg) iniciar();

const MENSAJES = [
  [/already registered|already been registered/i, 'Ese mail ya está registrado. Probá entrar.'],
  [/invalid login|invalid credentials/i, 'Mail o contraseña incorrectos.'],
  [/at least 6|weak password|should be at least/i, 'La contraseña debe tener al menos 6 caracteres.'],
  [/invalid.*email|unable to validate email|email.*invalid/i, 'El mail no es válido.'],
  [/^Confirmá el mail/, 'Confirmá el mail para entrar.'],
  [/rate limit|too many/i, 'Demasiados intentos. Esperá un rato.'],
  [/fetch|network/i, 'Sin conexión. Revisá internet.'],
];
const traducir = (e) => MENSAJES.find(([re]) => re.test(e?.message ?? ''))?.[1] ?? 'No se pudo completar. Probá de nuevo.';

function iniciar() {
  const form = dlg.querySelector('form');
  const aviso = dlg.querySelector('[role="status"]');
  const vistaForm = dlg.querySelector('[data-vista="form"]');
  const vistaCuenta = dlg.querySelector('[data-vista="cuenta"]');
  const titulo = dlg.querySelector('[data-titulo]');
  const alternar = dlg.querySelector('[data-alternar]');
  const enviar = dlg.querySelector('[data-enviar]');
  const mail = form.elements.email;
  const clave = form.elements.password;
  let registro = false;
  let sesion = null;
  let turno = 0;
  let falloLectura = false;
  let propietarioVista = leer('uid');
  const lista = () => sesion && document.body.dataset.sesion === 'si' && leer('uid') === sesion.user.id;
  const reintentar = document.createElement('button');
  reintentar.type = 'button';
  reintentar.textContent = 'Reintentar';
  reintentar.hidden = true;
  aviso.after(reintentar);
  const raiz = document.documentElement;
  const nombreIn = dlg.querySelector('[data-perfil-nombre]');
  const radios = [...dlg.querySelectorAll('[data-tema-opcion]')];

  // Aplica el perfil guardado (nombre, color, modo) a header, panel, saludo del Home y <html>.
  const pintarPerfil = () => {
    const nombre = cargarNombre();
    const color = cargarTemaColor();
    const modo = cargarTemaModo();
    raiz.dataset.temaColor = color;
    radios.forEach((r) => { r.checked = r.value === color; });
    nombreIn.value = nombre;
    btn.querySelector('[data-texto]').textContent = nombre || sesion?.user?.email || 'Entrar';
    const saludo = $('[data-saludo]');
    if (saludo) { saludo.hidden = !nombre; saludo.textContent = nombre ? `Hola, ${nombre}` : ''; }
    if (modo) { // mismo mecanismo que el script de tema del Layout: data-theme + clave corr:v1:tema
      const t = modo === 'oscuro' ? 'dark' : 'light';
      raiz.dataset.theme = t;
      try { localStorage.setItem('corr:v1:tema', t); } catch { /* bloqueado */ }
      dispatchEvent(new Event('tema-cambio')); // el botón del Layout repinta aria-pressed
    }
  };

  const pintarModo = () => {
    titulo.textContent = registro ? 'Crear cuenta' : 'Entrar';
    enviar.textContent = registro ? 'Crear cuenta' : 'Entrar';
    alternar.textContent = registro ? 'Ya tengo cuenta' : 'Crear una cuenta';
    clave.autocomplete = registro ? 'new-password' : 'current-password';
  };
  const pintarSesion = () => {
    const email = sesion?.user?.email;
    btn.querySelector('[data-texto]').textContent = email ?? 'Entrar';
    if (sesion) pintarPerfil();
    btn.setAttribute('aria-label', email ? `Cuenta: ${email}` : 'Entrar o crear cuenta');
    vistaForm.hidden = !!sesion;
    vistaCuenta.hidden = !sesion;
    dlg.querySelector('[data-mail]').textContent = email ?? '';
    titulo.textContent = sesion ? 'Mi cuenta' : registro ? 'Crear cuenta' : 'Entrar';
    // Gate: sin sesión el contenido queda oculto (CSS en Layout según body[data-sesion]) y el modal no se puede cerrar.
    document.body.dataset.sesion = sesion ? 'si' : 'no';
    dlg.querySelector('[data-cerrar]').hidden = !sesion;
    if (!sesion && !dlg.open) { aviso.textContent = ''; dlg.showModal(); }
  };
  const sincronizar = async (t) => {
    if (!sesion || t !== turno) return;
    falloLectura = false;
    reintentar.hidden = true;
    aviso.textContent = '';
    const id = sesion.user.id;
    try {
      let bandera;
      try { bandera = sessionStorage.getItem(BANDERA); } catch { /* sin caché */ }
      const cambio = bandera === id && habilitarPush() ? false : await pull();
      if (t !== turno || leer('uid') !== id) return;
      try { sessionStorage.setItem(BANDERA, id); } catch { /* se volverá a leer */ }
      // Los scripts de cada página ya pudieron renderizar con los datos anteriores.
      if (cambio || (propietarioVista != null && propietarioVista !== id)) return location.reload();
      propietarioVista = id;
      dlg.querySelector('.cuenta-campos').hidden = false;
      dlg.querySelector('[data-perfil-guardar]').hidden = false;
      pintarSesion();
      if (dlg.open) dlg.close();
    } catch {
      if (t !== turno) return;
      falloLectura = true;
      dispatchEvent(new CustomEvent('corr:sync', { detail: 'error' }));
      aviso.textContent = 'No se pudo cargar tu progreso. Revisá la conexión y el espacio disponible.';
      reintentar.hidden = false;
      if (!dlg.open) dlg.showModal();
    }
  };
  reintentar.addEventListener('click', () => dispatchEvent(new Event('corr:reintentar')));
  addEventListener('corr:reintentar', () => { if (falloLectura) sincronizar(turno); });

  btn.hidden = false;
  pintarModo();
  btn.addEventListener('click', () => { aviso.textContent = ''; dlg.showModal(); (sesion ? dlg.querySelector('[data-salir]') : mail).focus(); });
  dlg.querySelector('[data-cerrar]').addEventListener('click', () => dlg.close());
  dlg.addEventListener('cancel', (e) => { if (!lista()) e.preventDefault(); }); // Esc no cierra el gate
  dlg.addEventListener('click', (e) => { if (e.target === dlg && lista()) dlg.close(); }); // click en el fondo
  dlg.addEventListener('close', () => { if (!sesion) setTimeout(() => { if (!sesion && !dlg.open) dlg.showModal(); }); }); // gate: si algo lo cierra sin sesión, reaparece
  // Preview en vivo del color; solo se persiste con Guardar. Al cerrar el panel sin guardar se revierte al color guardado.
  radios.forEach((r) => r.addEventListener('change', () => { raiz.dataset.temaColor = r.value; }));
  dlg.addEventListener('close', () => { if (lista()) pintarPerfil(); });
  dlg.querySelector('[data-perfil-guardar]').addEventListener('click', () => {
    if (!lista()) return;
    if (!guardarNombre(nombreIn.value) || !guardarTemaColor(radios.find((r) => r.checked)?.value ?? cargarTemaColor())) { aviso.textContent = 'No se pudo guardar todo el perfil. Revisá el espacio disponible.'; return; }
    pintarPerfil(); // header (nombre en vez del mail) y saludo del Home; sin reload para no cortar el push de 1 s
    dlg.close();
  });
  alternar.addEventListener('click', () => { registro = !registro; aviso.textContent = ''; pintarModo(); });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    enviar.disabled = true;
    aviso.textContent = '';
    const cred = { email: mail.value.trim(), password: clave.value };
    try {
      const { data, error } = registro ? await supabase.auth.signUp(cred) : await supabase.auth.signInWithPassword(cred);
      if (error) throw error;
      if (!data.session) throw new Error('Confirmá el mail para entrar.'); // solo si Confirm email sigue prendido
      clave.value = '';
    } catch (err) {
      aviso.textContent = traducir(err);
    } finally { enviar.disabled = false; }
  });

  dlg.querySelector('[data-salir]').addEventListener('click', async () => {
    const id = sesion?.user.id;
    if (!id) return;
    const guardado = await guardarPendientes();
    if (id !== sesion?.user.id) return;
    const copia = leerPendiente(id);
    if ((!guardado || copia) && !confirm('Quedan cambios sin sincronizar. Si salís se perderán. ¿Salir de todos modos?')) return;
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      if (copia) quitarPendiente(id, copia);
      if (leer('uid') === id) limpiarLocal();
      location.reload();
    } catch { aviso.textContent = 'No se pudo cerrar la sesión. Volvé a intentarlo.'; }
  });

  // Otra pestaña cambió el dueño de los datos mientras esta página estaba abierta o suspendida.
  const verificarPropietario = () => {
    if (document.body.dataset.sesion === 'si' && !lista()) {
      document.body.dataset.sesion = 'no';
      location.reload();
    }
  };
  addEventListener('storage', verificarPropietario);
  addEventListener('pageshow', verificarPropietario);

  supabase.auth.onAuthStateChange((_, s) => {
    const anterior = sesion?.user.id;
    sesion = s;
    if (s && anterior === s.user.id) return; // renovación de la misma sesión
    const t = ++turno;
    document.body.dataset.sesion = 'no';
    falloLectura = false;
    reintentar.hidden = true;
    dlg.querySelector('.cuenta-campos').hidden = !!s;
    dlg.querySelector('[data-perfil-guardar]').hidden = !!s;
    if (!s) {
      try { sessionStorage.removeItem(BANDERA); } catch { /* sin caché */ }
      pintarSesion();
      return;
    }
    if (!dlg.open) dlg.showModal();
    titulo.textContent = 'Cargando tu progreso';
    btn.querySelector('[data-texto]').textContent = '';
    vistaForm.hidden = true;
    vistaCuenta.hidden = false;
    dlg.querySelector('[data-mail]').textContent = s.user.email ?? '';
    dlg.querySelector('[data-cerrar]').hidden = true;
    setTimeout(() => sincronizar(t)); // no esperar a Supabase dentro de su callback
  });
}
