import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../src/lib/progreso.js';

const datos = {
  estado: { 1: { estado: 'aprobada', nota: 9 }, 2: { estado: 'promocion', nota: 8 },
    3: { estado: 'regular' }, 4: { estado: 'libre' }, 5: { estado: 'abandono' },
    6: { estado: 'cursando' }, 7: { estado: 'recursando' }, 8: { estado: 'pendiente' } },
  plan: { '2026-2C': [6, 7], '2027-VER': [4], '2033-2C': ['e:green-software', 36] },
  recursar: [4, 'e:green-software'],
  fechas: { 'jul-2027': '2027-07-15', 'feb-mar-2027': '2027-02-21' },
  finales: { 3: '2027-03-01' },
  electivas: { 'green-software': 'libre' },
  licenciatura: 'ia',
  opcionesPlan: {
    incluirVerano: true, veranos: ['2027', '2029'], veranoExtras: [4],
    veranoExtrasPorAnio: { 2027: [4], 2029: [5, 10] }, resultado: 'aprobada',
    resultados: { 4: 'regular', 'e:green-software': 'regular' }, finalesPrevistos: [3, 'e:green-software'],
  },
  nombre: 'Perfil de prueba', temaColor: 'violeta', temaModo: 'oscuro',
};

function almacen() {
  const m = new Map();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
}

test('respaldo v1 conserva todos los campos al importar, recargar y volver a exportar', () => {
  P.usarAlmacen(almacen());
  for (const [k, v] of Object.entries(datos)) P.guardar(k, v);
  P.guardar('uid', 'origen');
  const { exportado, ...resto } = P.armarExport();
  assert.ok(Number.isFinite(Date.parse(exportado)));
  assert.deepEqual(resto, { app: 'correlativas', version: 1, ...datos });
  const copia = P.validarImport(JSON.stringify({ exportado, ...resto }));
  assert.deepEqual(copia, { ok: true, datos });

  const destino = almacen();
  P.usarAlmacen(destino);
  P.guardar('uid', 'destino');
  P.guardarEstado({ 9: { estado: 'regular' } });
  P.aplicarImport(copia.datos);
  P.usarAlmacen(destino); // descartar la caché de memoria
  assert.equal(P.leer('uid'), 'destino');
  const segunda = P.armarExport();
  delete segunda.exportado;
  assert.deepEqual(segunda, resto);
});

test('importar revierte cada posible corte por cuota y sólo notifica la copia completa', (t) => {
  const cambios = [];
  P.onCambio(() => cambios.push(P.validarImport(JSON.stringify(P.armarExport())).datos));
  t.after(() => P.onCambio(null));
  const original = new Map([['corr:v1:uid', '"A"'], ['corr:v1:estado', '{ "9": {"estado":"regular"} }'],
    ['corr:v1:nombre', '"Anterior"'], ['ajena', 'valor']]);
  for (let corte = 1; corte <= Object.keys(datos).length; corte++) {
    const mapa = new Map(original);
    let intento = 0;
    const a = {
      getItem: k => mapa.get(k) ?? null, removeItem: k => mapa.delete(k),
      setItem(k, v) {
        if (++intento === corte) throw new Error('cuota');
        mapa.set(k, v);
      },
    };
    P.usarAlmacen(a);
    assert.equal(P.aplicarImport(datos), false);
    assert.deepEqual(mapa, original);
    assert.deepEqual(P.cargarEstado(), { 9: { estado: 'regular' } });
    assert.equal(P.cargarPlan(), null);
    assert.deepEqual(cambios, []);
  }
  assert.equal(P.aplicarImport(datos), true);
  assert.deepEqual(cambios, [datos]);
});

test('guardar sin almacenamiento o con cuota no confirma ni notifica un cambio', (t) => {
  let cambios = 0;
  P.onCambio(() => cambios++);
  t.after(() => P.onCambio(null));
  P.usarAlmacen(null);
  assert.equal(P.guardarNombre('Sólo memoria'), false);
  assert.equal(P.cargarNombre(), 'Sólo memoria');
  assert.equal(P.aplicarImport(datos), false);
  assert.equal(P.cargarNombre(), 'Sólo memoria');
  P.usarAlmacen({ getItem: () => null, setItem() { throw new Error('cuota'); } });
  assert.equal(P.guardarNombre('Sin espacio'), false);
  assert.equal(P.cargarNombre(), '');
  assert.equal(cambios, 0);
});
