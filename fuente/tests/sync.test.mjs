import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, copyFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as P from '../src/lib/progreso.js';

// Importar sync sin cargar el cliente real, con soporte desde Node 20.
const directorio = await mkdtemp(join(tmpdir(), 'correlativas-prueba-'));
const eventos = new EventTarget();
globalThis.addEventListener = eventos.addEventListener.bind(eventos);
globalThis.dispatchEvent = eventos.dispatchEvent.bind(eventos);
const estados = [];
addEventListener('corr:sync', e => estados.push(e.detail));
const escrituras = [];
let autenticar, consultar, fallo;
globalThis.fetch = async (_, { body }) => {
  escrituras.push(...JSON.parse(body));
  return { ok: !fallo };
};
globalThis.clienteFalso = {
  auth: { onAuthStateChange: fn => { autenticar = fn; } },
  from: () => ({
    select: () => ({ eq: (_, id) => ({ maybeSingle: () => consultar(id) }) }),
    upsert: async fila => { escrituras.push(fila); return { error: fallo }; },
  }),
};

async function importarSync() {
  try {
    const lib = new URL('../src/lib/', import.meta.url);
    await copyFile(new URL('sync.js', lib), join(directorio, 'sync.mjs'));
    await writeFile(join(directorio, 'package.json'), '{"type":"module"}');
    for (const nombre of ['progreso.js', 'comparar.js']) {
      await writeFile(join(directorio, nombre), `export * from '${new URL(nombre, lib)}';`);
    }
    await writeFile(join(directorio, 'supabase.js'),
      "export const supabase = globalThis.clienteFalso, SUPABASE_URL = 'https://local.invalid', SUPABASE_ANON = 'prueba';");
    return await import(pathToFileURL(join(directorio, 'sync.mjs')));
  } finally {
    await rm(directorio, { recursive: true, force: true });
  }
}
const { pull, habilitarPush, enviar } = await importarSync();
const entrar = id => autenticar('SIGNED_IN', { user: { id }, access_token: 'ficticio' });
const salir = () => autenticar('SIGNED_OUT', null);
const fila = nombre => ({ data: { datos: { app: 'correlativas', version: 1, nombre, estado: {} } } });
let almacen;
beforeEach(() => {
  salir();
  estados.length = escrituras.length = 0;
  fallo = false;
  consultar = async () => ({ data: null });
  const mapa = new Map();
  almacen = {
    get length() { return mapa.size; }, key: i => [...mapa.keys()][i],
    getItem: k => mapa.get(k) ?? null, setItem: (k, v) => mapa.set(k, v), removeItem: k => mapa.delete(k),
  };
  P.usarAlmacen(almacen);
});

test('salir cancela la subida demorada y la siguiente cuenta empieza vacía', async () => {
  entrar('A');
  await pull();
  P.guardarNombre('Perfil A');
  assert.equal(estados.at(-1), 'pendiente');
  salir();
  entrar('B');
  assert.equal(habilitarPush(), false);
  await enviar(true);
  assert.equal(await pull(), true);
  assert.equal(P.leer('uid'), 'B');
  assert.equal(P.cargarNombre(), '');
  assert.deepEqual(escrituras, []);
  P.guardarNombre('Perfil B');
  await enviar();
  assert.deepEqual(escrituras.map(f => [f.user_id, f.datos.nombre]), [['B', 'Perfil B']]);
  assert.equal(estados.at(-1), 'guardado');
});

test('una descarga anterior que llega tarde no reemplaza los datos de B', async () => {
  let completar;
  consultar = id => id === 'A' ? new Promise(resolve => { completar = resolve; }) : fila('Perfil B');
  entrar('A');
  const anterior = pull();
  entrar('B');
  await pull();
  completar(fila('Perfil A'));
  await assert.rejects(anterior, /sesión/);
  assert.equal(P.leer('uid'), 'B');
  assert.equal(P.cargarNombre(), 'Perfil B');
  assert.deepEqual(escrituras, []);
});

test('si otra pestaña reemplaza al dueño, no se sube su avance al ocultarse', async () => {
  entrar('A');
  await pull();
  P.guardarNombre('Perfil A');
  almacen.setItem('corr:v1:uid', '"B"');
  almacen.setItem('corr:v1:nombre', '"Perfil B"');
  assert.equal(await enviar(true), false);
  assert.deepEqual(escrituras, []);
});

test('fallos de red o datos remotos inválidos no borran locales ni habilitan subidas', async () => {
  P.guardar('uid', 'A');
  P.guardarNombre('Perfil A');
  entrar('B');
  for (const respuesta of [{ error: new Error('sin conexión') }, { data: { datos: {} } }]) {
    consultar = () => respuesta;
    await assert.rejects(pull());
    assert.equal(P.cargarNombre(), 'Perfil A');
    assert.equal(P.leer('uid'), 'A');
    await enviar();
    assert.deepEqual(escrituras, []);
  }
});

test('datos históricos sin cuenta quedan separados, sin asociar ni subir', async () => {
  P.guardarNombre('Anterior');
  entrar('B');
  assert.equal(await pull(), true);
  assert.equal(P.cargarNombre(), '');
  assert.equal(JSON.parse(almacen.getItem('corr:resguardo-sin-uid'))['corr:v1:nombre'], '"Anterior"');
  P.guardarEstado({ 7: { estado: 'regular' } });
  await enviar();
  assert.equal(escrituras[0].datos.nombre, '');
});

test('si no hay espacio para el resguardo se conserva el original sin asignarlo', async () => {
  P.guardarNombre('Anterior');
  almacen.setItem = () => { throw new Error('cuota'); };
  entrar('B');
  await assert.rejects(pull(), /cuota/);
  assert.equal(P.leer('uid'), null);
  assert.equal(P.cargarNombre(), 'Anterior');
  assert.deepEqual(escrituras, []);
});

test('el envío al ocultar la página detecta errores HTTP y no reintenta a ciegas', async () => {
  entrar('A');
  await pull();
  P.guardarNombre('Perfil A');
  fallo = true;
  assert.equal(await enviar(true), false);
  assert.equal(estados.at(-1), 'error');
  assert.equal(await enviar(), false);
  assert.equal(escrituras.length, 1);
});

test('al navegar, recargar o alternar cuentas, un error de subida conserva la edición sin subirla', async () => {
  entrar('A');
  await pull();
  fallo = true;
  P.guardarNombre('Cambio pendiente');
  assert.equal(await enviar(), false);
  salir();
  entrar('A');
  assert.equal(habilitarPush(), true);
  assert.equal(estados.at(-1), 'error');
  salir();
  entrar('B');
  await pull();
  assert.equal(P.cargarNombre(), '');
  entrar('A');
  consultar = () => fila('Versión remota anterior');
  await pull();
  assert.equal(P.cargarNombre(), 'Cambio pendiente');
  assert.equal(estados.at(-1), 'error');
  assert.equal(escrituras.length, 1);
  salir();
  entrar('A');
  // La cuenta nueva usa violeta. La confirmación debe coincidir también en el tema.
  consultar = () => ({ data: { datos: escrituras[0].datos } });
  await pull();
  assert.equal(estados.at(-1), 'guardado');
  assert.equal(P.leerPendiente('A'), null);
  assert.equal(escrituras.length, 1);
});
